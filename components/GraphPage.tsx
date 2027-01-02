import {
  rankArtistsByWordPrefix,
  getCanonicalArtistSuggestionKey,
  stripFeaturedArtistCredit,
  hasDottedInitialism,
} from '../shared/artistWordPrefixMatch';
import { searchStaticArtistCatalog } from '../services/staticArtistCatalog';
import React, { useState, useMemo, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { GraphData, Node, ParsedArtist, View, NodeDetails, Link, ChatMessage, StackItem, DiscoveryFilters, UserTaste, CanvasNodeRef, ProjectScene, CrossSceneLink, ZineEditorialImageEntry, ERA_MIN_BOUND, ERA_MAX_BOUND, CANONICAL_COUNTRIES_22, CANONICAL_GENRE_TAXONOMY, CANONICAL_GENRES_FLAT } from '../types';
import type { EntityNotesMap } from '../shared/entityNotes';
import type { StickyNoteColorKey } from '../shared/stickyNoteColors';
import { User, db } from '../services/firebase';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { motion, AnimatePresence } from 'motion/react';
import {
  normalizeArtistId,
  normalizeArtistMatchKey,
  normalizeLabelId,
  titleCaseArtistId,
  cleanArtistDisplayName,
  cleanLabelDisplayName,
  searchGlobalArtistSuggestions,
  GlobalArtistSuggestion,
  getPrimaryGenreLabel,
  stripCountrySlug,
} from '../services/artistCacheService';
import { hasActiveDiscoveryFilters, sanitizeAnchorLabelInput } from '../services/cacheQualification';
import { toSeedArtistsArray, stripSceneNamespace, MAX_SCENES_PER_PROJECT, computeSceneSetSignature, parseOverarchingHistory, getAllProjectSeedArtistsList, computeSceneDuplicateNodeMap, computeLiveSceneDuplicateState, buildCompositeSceneDuplicateMap, computeBridgeSceneArtistCounts, computeDefaultDimmedCrossoverSceneIds, getSceneDisplayName, isSceneCuratedOrCompleted, computeVisualSceneNumberMap, isZeroNodeEditorialBridge, resolveCuratedSceneReorderOrder } from '../shared/multiSceneUtils';
import { countActiveDiscoveryAnchors, findDraftReorderTargetIndex, isDraftUntouchedBridgeAtIndex, isUntouchedBridgeScene } from '../utils/sceneUiUtils';
import { evaluateOnboardingStatus, buildRestartOnboardingProgress, OnboardingProgress } from '../utils/onboardingStatus';
import { INPUT_LIMITS, clampText } from '../shared/inputLimits';
import { OverarchingHistoryEntry } from '../types';
import Header from './Header';
import MusicGraph from './MusicGraph';
import { DetailsPanel } from './DetailsPanel';
import { LoadingSpinner, ZceneAbbreviatedLogo, FaviconLogo, SortControls, LegendSymbol, HelpIcon, Spinner, StackIcon, LibraryIcon } from './Icons';
import { analyticsService } from '../services/analyticsService';
import { trackCurationDraftStarted } from '../services/analyticsEvents';
import OnboardingTooltip from './OnboardingTooltip';
import * as d3 from 'd3';
import { Pill, Button, ContextualIndicator, Select, InputSizes, LayoutSizes, TypographyTokens, SurfaceBorderTokens, Checkbox, CanvasControlStyles, RailGhostButtonStyles, RailGhostButtonSelectedStyles, RailTooltip } from './ui/Primitives';
import { HairlineRow } from './ui/HairlineRow';
import { COMMON_COUNTRIES } from './SharedModals';
import { ModalBackdrop, ModalContainer, ModalHeader, ModalBody, ModalFooter, ModalCloseButton, MODAL_TITLE_CLASS } from './ui/Dialog';
import { nodeTypeColorMap } from '../utils/formatters';

// Inform TypeScript about the SpeechRecognition and WakeLock APIs
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
  }
  interface Navigator {
    readonly wakeLock: WakeLock;
  }
  interface WakeLock {
    request(type: 'screen'): Promise<WakeLockSentinel>;
  }
  interface WakeLockSentinel extends EventTarget {
    readonly released: boolean;
    release(): Promise<void>;
    onrelease: ((this: WakeLockSentinel, ev: Event) => any) | null;
  }
}

// --- Types and Constants ---

const MAX_SEED_ARTISTS = 5;
const NOOP_FN = () => {};

type FilterKeys = 'genre' | 'label' | 'country' | 'founded' | 'seed' | 'recommended';
type MobileTab = 'artists' | 'spiderweb' | 'details';
type SortKey = 'name' | 'dateAdded' | 'selected';

interface SelectedArtist {
  name: string;
  enabled: boolean;
}

interface GraphPageProps {
  data: GraphData;
  baseGraph: GraphData | null;
  libraryArtists: ParsedArtist[];
  seedArtists: string;
  onUpdateSeedArtists?: (newSeeds: string) => void;
  onRemoveRootArtistFromScenes?: (artistName: string) => void;
  onRegenerate: (newArtists: string) => void;
  onFork?: (newArtists: string) => void;
  isLoading: boolean;
  onCancelGeneration: () => void;
  onFileUpload: (file: File) => void;
  onNodeClick: (node: Node | null, forceActionState?: boolean, options?: { trackDeepCutOpen?: boolean }) => void;
  selectedNode: Node | null;
  peekedNode: Node | null;
  activeNodes: Node[];
  detailsCache: Map<string, NodeDetails>;
  onUpdateDetailsCache: (cache: Map<string, NodeDetails>) => void;
  loadingNodeIds: Set<string>;
  isHydrating?: boolean;
  isPreFlightChecking?: boolean;
  onTogglePinNode: (nodeId: string) => void;
  onReorderPinNode?: (nodeId: string, targetIndex: number) => void;
  pinnedNodes: Set<string>;
  onRefreshNode: (nodeId: string) => void;
  detailsError: string | null;
  systemError: string | null;
  onLogoClick: () => void;
  onNavigate: (view: View) => void;
  onClearLibrary: () => void;
  onClearZcene: () => void;
  isActive: boolean;
  chatHistories: Map<string, ChatMessage[]>;
  onUpdateChatHistories: (histories: Map<string, ChatMessage[]> | ((prev: Map<string, ChatMessage[]>) => Map<string, ChatMessage[]>)) => void;
  onShowToast: (message: string) => void;
  onRefreshUI: () => void;
  onAddToStack: (node: Node) => void;
  stackCount: number;
  lastViewedStackCount: number;
  onUpdateLastViewedStackCount: (count: number) => void;
  discoveryFilters: DiscoveryFilters;
  onUpdateDiscoveryFilters: (filters: DiscoveryFilters) => void;
  areFiltersChanged?: boolean;
  isMagazineViewOpen: boolean;
  onUpdateIsMagazineViewOpen: (isOpen: boolean) => void;

  onRemoveNode?: (node: Node) => void;
  user: User | null;
  profile: any;
  onUpdateProfile: (updates: any) => void;
  isAuthInitialized: boolean;
  onLogin: () => void;
  onLogout: () => void;
  onSaveToDashboard?: () => void;
  onDeleteAccount?: () => void;
  isAdmin?: boolean;
  onShareZcene?: () => Promise<string | null>;
  isSharingZcene?: boolean;
  isGuest?: boolean;
  projectName?: string;
  onProjectNameChange?: (name: string) => void;
  isProfileOpen: boolean;
  setIsProfileOpen: (open: boolean) => void;
  isDeleteAccountModalOpen: boolean;
  setIsDeleteAccountModalOpen: (open: boolean) => void;
  isStackDialogOpen: boolean;
  setIsStackDialogOpen: (open: boolean) => void;
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;
  onStashArtist?: (artistName: string) => void;
  projectId?: string;
  activeDeepWebSession?: { sessionId: string; remainingMessages: number } | null;
  /** Phase A — Coordinate Memory: passed through to MusicGraph, fired when
   * the D3 simulation settles with final artist/label node positions. */
  onCoordinatesSettled?: (layout: CanvasNodeRef[]) => void;
  /** V43 Multi-Scene Infinite Board & Layered Zine props */
  scenes?: ProjectScene[];
  activeSceneId?: string;
  onSelectScene?: (sceneId: string) => void;
  onAddScene?: () => void;
  onInsertCrossoverScene?: (afterSceneId: string, beforeSceneId: string) => void;
  pendingMiddleInsert?: { draftSceneId: string; targetIndex: number } | null;
  onRemoveScene?: (sceneId: string, action?: 'overwrite' | 'fork') => void;
  onRenameScene?: (sceneId: string, customName: string) => void;
  onReorderScene?: (sceneId: string, direction: 'left' | 'right') => boolean | void;
  overarchingRationale?: string;
  overarchingZineTitle?: string;
  overarchingZineIntro?: string;
  overarchingZineImages?: ZineEditorialImageEntry[];
  zineAutoImagesSeeded?: boolean;
  overarchingHistory?: Record<string, OverarchingHistoryEntry> | string | null;
  onUpdateZineImages?: (target: 'overarching' | string, slotIndex: number, entry: ZineEditorialImageEntry) => void;
  onApplyAutoSeededZineImages?: (
    updates: Array<{ target: 'overarching' | string; entry: ZineEditorialImageEntry }>,
    seededTargets: Array<'overarching' | string>
  ) => void;
  onSwapZineImages?: (target: 'overarching' | string, indexA: number, indexB: number) => void;
  onUpdateZineTitle?: (target: 'overarching' | string, title: string | null) => void;
  onUpdateZineIntro?: (target: 'overarching' | string, intro: string | null) => void;
  crossSceneLinks?: CrossSceneLink[];
  isPassiveSelection?: boolean;
  projectStatus?: string | null;
  expectedCurationSpeed?: 'instant' | 'partial' | 'deep';
  curationCompleteFocusSignal?: { sceneId: string; timestamp: number };
  gravityRootOverrides?: Record<string, string>;
  onSelectGravityRootOverride?: (artistCanonicalId: string, rootCanonicalId: string | null) => void;
  entityNotes?: EntityNotesMap;
  onSaveEntityNote?: (nodeId: string, text: string | null, color?: StickyNoteColorKey) => void;
  onSwapArtistArtwork?: (
    nodeId: string,
    canonicalId: string,
    selection: { imageUrl: string; heroItunesCollectionId: number } | null
  ) => void;
}

const DEFAULT_LEFT_PANEL_WIDTH = 320;
const DEFAULT_RIGHT_PANEL_WIDTH = 440;
const MIN_PANEL_WIDTH = 250;
const MIN_RIGHT_PANEL_WIDTH = 340;
const MAX_PANEL_WIDTH = 600;
const COLLAPSED_WIDTH = 64;
const MIN_GRAPH_WIDTH = 400;

// --- Components ---

const ALL_ORIGIN_COUNTRIES: readonly string[] = (() => {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const country of CANONICAL_COUNTRIES_22) {
    const key = country.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(country);
    }
  }
  const rest = COMMON_COUNTRIES
    .filter(c => !seen.has(c.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return [...ordered, ...rest];
})();

const DiscoveryFiltersPanel: React.FC<{
  filters: DiscoveryFilters;
  onUpdate: (filters: DiscoveryFilters) => void;
  isGuest?: boolean;
  onAuthRequest?: () => void;
  graphNodes?: Node[];
  compact?: boolean;
}> = ({ filters, onUpdate, isGuest, graphNodes, compact = false }) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [originMode, setOriginMode] = useState<'include' | 'exclude'>(() =>
    filters.excludeOrigins && filters.excludeOrigins.length > 0 ? 'exclude' : 'include'
  );
  const [originQuery, setOriginQuery] = useState('');
  const [genreQuery, setGenreQuery] = useState('');
  const [labelQuery, setLabelQuery] = useState('');
  const [activeDropdown, setActiveDropdown] = useState<'origin' | 'genre' | 'label' | null>(null);
  const [anchorDropdownStyle, setAnchorDropdownStyle] = useState<React.CSSProperties | null>(null);
  const [cachedLabelNames, setCachedLabelNames] = useState<string[]>([]);
  const hasLoadedLabelsRef = useRef(false);

  const originContainerRef = useRef<HTMLDivElement>(null);
  const genreContainerRef = useRef<HTMLDivElement>(null);
  const labelContainerRef = useRef<HTMLDivElement>(null);
  const originInputWrapRef = useRef<HTMLDivElement>(null);
  const genreInputWrapRef = useRef<HTMLDivElement>(null);
  const labelInputWrapRef = useRef<HTMLDivElement>(null);
  const anchorPopoverPortalRef = useRef<HTMLDivElement>(null);

  // Sync originMode if external filters change (e.g. project load or Reset)
  useEffect(() => {
    if (filters.excludeOrigins && filters.excludeOrigins.length > 0) {
      setOriginMode('exclude');
    } else if (filters.includeOrigins && filters.includeOrigins.length > 0) {
      setOriginMode('include');
    }
  }, [filters.includeOrigins, filters.excludeOrigins]);

  // Close open anchor popover if drawer collapses
  useEffect(() => {
    if (!isExpanded && activeDropdown) {
      setActiveDropdown(null);
    }
  }, [isExpanded, activeDropdown]);

  // Load global cached labels strictly from live Firestore /labels collection once when the drawer opens
  useEffect(() => {
    if (!isExpanded || hasLoadedLabelsRef.current) return;
    hasLoadedLabelsRef.current = true;
    const fetchCachedLabels = async () => {
      try {
        const snap = await getDocs(collection(db, 'labels'));
        const names: string[] = [];
        snap.forEach(docSnap => {
          const d = docSnap.data();
          const rawName = d?.detailsCache?.name || d?.detailsCache?.details?.artist || d?.seedArtists || d?.labelId || d?.artistId || docSnap.id;
          if (rawName && typeof rawName === 'string') {
            const display = cleanLabelDisplayName(rawName);
            if (display) {
              names.push(display);
            }
          }
        });
        setCachedLabelNames(names);
      } catch (err) {
        // Non-fatal fallback to active graph label nodes
      }
    };
    fetchCachedLabels();
  }, [isExpanded]);

  // Portal-aware outside-click dismissal
  useEffect(() => {
    if (!activeDropdown) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as globalThis.Node;
      if (anchorPopoverPortalRef.current?.contains(target)) return;
      if (originContainerRef.current?.contains(target)) return;
      if (genreContainerRef.current?.contains(target)) return;
      if (labelContainerRef.current?.contains(target)) return;
      setActiveDropdown(null);
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeDropdown]);

  // Viewport-aware portal positioning (auto flip-up above pinned CTA footer; stays synced or dismisses on ROOTS scroll / resize)
  useEffect(() => {
    if (!activeDropdown) {
      setAnchorDropdownStyle(null);
      return;
    }
    const updatePosition = () => {
      const el =
        activeDropdown === 'origin'
          ? originInputWrapRef.current
          : activeDropdown === 'genre'
            ? genreInputWrapRef.current
            : labelInputWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
      // Dismiss cleanly if input scrolled out of visible sidebar / behind pinned footer
      if (rect.height > 0 && (rect.bottom < 48 || rect.top > viewportH - 64)) {
        setActiveDropdown(null);
        return;
      }
      const spaceBelow = viewportH - rect.bottom;
      const shouldFlipUp = spaceBelow < 240 && rect.top > 240;
      setAnchorDropdownStyle({
        position: 'fixed',
        left: `${Math.max(8, rect.left)}px`,
        width: `${Math.max(rect.width, 200)}px`,
        ...(shouldFlipUp
          ? { bottom: `${Math.max(8, viewportH - rect.top + 4)}px` }
          : { top: `${rect.bottom + 4}px` }),
        zIndex: 90,
      });
    };
    const handleScroll = (e: Event) => {
      const target = e.target as globalThis.Node | null;
      if (target && anchorPopoverPortalRef.current?.contains(target)) return;
      updatePosition();
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [activeDropdown, filters.includeOrigins, filters.excludeOrigins, filters.includeGenres, filters.anchorLabels]);

  const allLabelSuggestions = useMemo(() => {
    const byNormId = new Map<string, string>();
    const registerLabel = (raw: string) => {
      const display = cleanLabelDisplayName(raw);
      if (!display) return;
      const normId = normalizeLabelId(display);
      if (!normId) return;
      if (!byNormId.has(normId)) {
        byNormId.set(normId, display);
      }
    };
    cachedLabelNames.forEach(registerLabel);
    if (Array.isArray(graphNodes)) {
      graphNodes.forEach(n => {
        if (n.type === 'label' && (n.label || n.id)) {
          registerLabel(n.label || n.id);
        }
      });
    }
    return Array.from(byNormId.values()).sort((a, b) => a.localeCompare(b));
  }, [cachedLabelNames, graphNodes]);

  if (isGuest) {
    return null;
  }

  // --- Tier 2: Era Range (1965 – Dynamic Rolling Horizon ERA_MAX_BOUND) ---
  const isEraActive = (filters.foundedAfter !== undefined && Number(filters.foundedAfter) > ERA_MIN_BOUND) ||
                      (filters.foundedBefore !== undefined && Number(filters.foundedBefore) < ERA_MAX_BOUND);
  const minEraVal = filters.foundedAfter !== undefined
    ? Math.max(ERA_MIN_BOUND, Math.min(ERA_MAX_BOUND, Number(filters.foundedAfter)))
    : ERA_MIN_BOUND;
  const maxEraVal = (filters.foundedBefore !== undefined && Number(filters.foundedBefore) < ERA_MAX_BOUND)
    ? Math.max(ERA_MIN_BOUND, Math.min(ERA_MAX_BOUND, Number(filters.foundedBefore)))
    : ERA_MAX_BOUND;

  const handleEraRangeChange = (nextMin: number, nextMax: number) => {
    const clampedMin = Math.max(ERA_MIN_BOUND, Math.min(nextMin, nextMax));
    const clampedMax = Math.min(ERA_MAX_BOUND, Math.max(nextMin, nextMax));

    // Horizon Normalization:
    // If the right thumb rests at or above ERA_MAX_BOUND, omit foundedBefore (unbounded upper horizon).
    // If the left thumb rests at or below ERA_MIN_BOUND, omit foundedAfter (unbounded lower bound).
    const nextFoundedAfter = clampedMin > ERA_MIN_BOUND ? clampedMin : undefined;
    const nextFoundedBefore = clampedMax < ERA_MAX_BOUND ? clampedMax : undefined;

    onUpdate({
      ...filters,
      foundedAfter: nextFoundedAfter,
      foundedBefore: nextFoundedBefore,
    });
  };

  const handleResetEra = () => {
    onUpdate({
      ...filters,
      foundedAfter: undefined,
      foundedBefore: undefined,
    });
  };

  const eraSpan = ERA_MAX_BOUND - ERA_MIN_BOUND;
  const minPercent = ((minEraVal - ERA_MIN_BOUND) / eraSpan) * 100;
  const maxPercent = ((maxEraVal - ERA_MIN_BOUND) / eraSpan) * 100;

  // --- Tier 2: Country Origins (Include | Exclude Toggle + Full 194-Country Registry, 22 Hubs Prioritized) ---
  const selectedOrigins = originMode === 'include'
    ? (filters.includeOrigins || [])
    : (filters.excludeOrigins || []);

  const handleOriginModeToggle = (nextMode: 'include' | 'exclude') => {
    if (nextMode === originMode) return;
    const currentList = originMode === 'include'
      ? (filters.includeOrigins || [])
      : (filters.excludeOrigins || []);
    setOriginMode(nextMode);
    if (nextMode === 'include') {
      onUpdate({
        ...filters,
        includeOrigins: currentList.length > 0 ? currentList : undefined,
        excludeOrigins: undefined,
      });
    } else {
      onUpdate({
        ...filters,
        excludeOrigins: currentList.length > 0 ? currentList : undefined,
        includeOrigins: undefined,
      });
    }
  };

  const handleAddOrigin = (country: string) => {
    if (selectedOrigins.some(c => c.toLowerCase() === country.toLowerCase())) return;
    const next = [...selectedOrigins, country];
    if (originMode === 'include') {
      onUpdate({ ...filters, includeOrigins: next, excludeOrigins: undefined });
    } else {
      onUpdate({ ...filters, excludeOrigins: next, includeOrigins: undefined });
    }
    setOriginQuery('');
  };

  const handleRemoveOrigin = (country: string) => {
    const next = selectedOrigins.filter(c => c !== country);
    if (originMode === 'include') {
      onUpdate({ ...filters, includeOrigins: next.length > 0 ? next : undefined, excludeOrigins: undefined });
    } else {
      onUpdate({ ...filters, excludeOrigins: next.length > 0 ? next : undefined, includeOrigins: undefined });
    }
  };

  const trimmedOriginQuery = originQuery.trim().toLowerCase();
  const filteredCountries = (() => {
    const available = ALL_ORIGIN_COUNTRIES.filter(
      c => !selectedOrigins.some(sel => sel.toLowerCase() === c.toLowerCase())
    );
    if (!trimmedOriginQuery) return available;
    const startsWith: string[] = [];
    const contains: string[] = [];
    for (const c of available) {
      const lower = c.toLowerCase();
      if (lower.startsWith(trimmedOriginQuery)) startsWith.push(c);
      else if (lower.includes(trimmedOriginQuery)) contains.push(c);
    }
    return [...startsWith, ...contains];
  })();

  // --- Tier 3: Genres (Canonical 9-Category Taxonomy + Creatable Custom Genre) ---
  const selectedGenres = filters.includeGenres || [];
  const trimmedGenreQuery = genreQuery.trim();
  const lowerGenreQuery = trimmedGenreQuery.toLowerCase();

  const handleAddGenre = (rawGenre: string) => {
    const clean = rawGenre.trim();
    if (!clean) return;
    if (selectedGenres.some(g => g.toLowerCase() === clean.toLowerCase())) {
      setGenreQuery('');
      return;
    }
    onUpdate({ ...filters, includeGenres: [...selectedGenres, clean] });
    setGenreQuery('');
  };

  const handleRemoveGenre = (genre: string) => {
    const next = selectedGenres.filter(g => g !== genre);
    onUpdate({ ...filters, includeGenres: next.length > 0 ? next : undefined });
  };

  const matchedGenreCategories = Object.entries(CANONICAL_GENRE_TAXONOMY)
    .map(([category, genres]) => ({
      category,
      matches: genres.filter(
        g =>
          !selectedGenres.some(sel => sel.toLowerCase() === g.toLowerCase()) &&
          (g.toLowerCase().includes(lowerGenreQuery) ||
            category.toLowerCase().includes(lowerGenreQuery))
      ),
    }))
    .filter(group => group.matches.length > 0);

  const canCreateCustomGenre =
    trimmedGenreQuery.length > 0 &&
    !selectedGenres.some(sel => sel.toLowerCase() === lowerGenreQuery) &&
    !CANONICAL_GENRES_FLAT.some(g => g.toLowerCase() === lowerGenreQuery);

  // --- Tier 3: Anchor Labels (Creatable Combobox) ---
  const selectedLabels = filters.anchorLabels || [];
  const sanitizedTypedLabel = sanitizeAnchorLabelInput(labelQuery);
  const cleanedTypedLabel = cleanLabelDisplayName(sanitizedTypedLabel) || sanitizedTypedLabel;

  const handleAddLabel = (rawLabel: string) => {
    const sanitized = sanitizeAnchorLabelInput(rawLabel);
    const clean = cleanLabelDisplayName(sanitized) || sanitized;
    if (!clean) return;
    const cleanNorm = normalizeLabelId(clean);
    if (selectedLabels.some(l => normalizeLabelId(l) === cleanNorm || l.toLowerCase() === clean.toLowerCase())) {
      setLabelQuery('');
      return;
    }
    onUpdate({ ...filters, anchorLabels: [...selectedLabels, clean] });
    setLabelQuery('');
    setActiveDropdown(null);
  };

  const handleRemoveLabel = (label: string) => {
    const next = selectedLabels.filter(l => l !== label);
    onUpdate({ ...filters, anchorLabels: next.length > 0 ? next : undefined });
  };

  const filteredLabelSuggestions = allLabelSuggestions.filter(l => {
    const lNorm = normalizeLabelId(l);
    if (selectedLabels.some(sel => normalizeLabelId(sel) === lNorm || sel.toLowerCase() === l.toLowerCase())) {
      return false;
    }
    return l.toLowerCase().includes(sanitizedTypedLabel.toLowerCase()) ||
      lNorm.includes(normalizeLabelId(sanitizedTypedLabel));
  }).slice(0, 25);

  const canCreateCustomLabel = cleanedTypedLabel.length > 0 &&
    !selectedLabels.some(sel => normalizeLabelId(sel) === normalizeLabelId(cleanedTypedLabel) || sel.toLowerCase() === cleanedTypedLabel.toLowerCase()) &&
    !allLabelSuggestions.some(s => normalizeLabelId(s) === normalizeLabelId(cleanedTypedLabel) || s.toLowerCase() === cleanedTypedLabel.toLowerCase());

  const hasActiveFilters = hasActiveDiscoveryFilters(filters);
  const activeAnchorCount = countActiveDiscoveryAnchors(filters);

  return (
    <div className={compact ? 'pt-2.5' : 'px-4 mb-2'}>
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center gap-2 text-[10px] font-medium text-zinc-400 hover:text-zinc-200 transition-colors uppercase tracking-widest group cursor-pointer"
      >
        <span className={`material-symbols-outlined !text-sm transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}>
          expand_more
        </span>
        <span>Anchors</span>
        {hasActiveFilters && (
          <ContextualIndicator
            size="md"
            state="action"
            data-testid="anchors-count-indicator"
          >
            {activeAnchorCount}
          </ContextualIndicator>
        )}
      </button>

      {isExpanded && (
        <div
          className={
            compact
              ? `mt-2.5 pt-3 ${SurfaceBorderTokens.menuDivider} space-y-5 animate-in fade-in slide-in-from-top-2 duration-300`
              : 'mt-3 p-4 rounded-xl bg-zinc-800/30 border border-zinc-700/50 space-y-5 animate-in fade-in slide-in-from-top-2 duration-300'
          }
        >
          {/* ── TIER 2: SPATIAL & TEMPORAL GUARDRAILS ────────────────────── */}
          <div className="space-y-4">
            <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">
              Hard Guardrails
            </span>

            {/* 1. Dual-Thumb Era Range Slider (1965 – Dynamic Horizon) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-medium text-zinc-400 uppercase tracking-widest">
                  Founded
                </label>
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] font-mono ${isEraActive ? 'text-primary font-semibold' : 'text-zinc-500'}`}>
                    {isEraActive ? `${minEraVal} – ${maxEraVal}` : `${ERA_MIN_BOUND} – ${ERA_MAX_BOUND}`}
                  </span>
                  {isEraActive && (
                    <button
                      type="button"
                      onClick={handleResetEra}
                      className="text-[9px] font-mono uppercase tracking-wider text-zinc-400 hover:text-white px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 transition-colors"
                      title={`Reset Founded range to ${ERA_MIN_BOUND} – ${ERA_MAX_BOUND}`}
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>

              <div className="relative h-6 flex items-center select-none">
                <div className="w-full h-1.5 bg-zinc-950 border border-zinc-800 rounded-full relative overflow-hidden">
                  <div
                    className={`absolute top-0 bottom-0 rounded-full transition-colors ${isEraActive ? 'bg-primary' : 'bg-zinc-600/50'}`}
                    style={{ left: `${minPercent}%`, width: `${Math.max(0, maxPercent - minPercent)}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={ERA_MIN_BOUND}
                  max={ERA_MAX_BOUND}
                  step={1}
                  value={minEraVal}
                  aria-label="Minimum Founded Year"
                  onChange={(e) => {
                    const val = Math.min(Number(e.target.value), maxEraVal);
                    handleEraRangeChange(val, maxEraVal);
                  }}
                  className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-none [&::-moz-range-thumb]:cursor-grab"
                  style={{ zIndex: minEraVal > ERA_MAX_BOUND - 5 ? 5 : 3 }}
                />
                <input
                  type="range"
                  min={ERA_MIN_BOUND}
                  max={ERA_MAX_BOUND}
                  step={1}
                  value={maxEraVal}
                  aria-label="Maximum Founded Year"
                  onChange={(e) => {
                    const val = Math.max(Number(e.target.value), minEraVal);
                    handleEraRangeChange(minEraVal, val);
                  }}
                  className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-none [&::-moz-range-thumb]:cursor-grab"
                  style={{ zIndex: 4 }}
                />
              </div>
              <div className="flex justify-between text-[9px] font-mono text-zinc-600">
                <span>{ERA_MIN_BOUND}</span>
                <span>1980</span>
                <span>1995</span>
                <span>2010</span>
                <span>{ERA_MAX_BOUND}</span>
              </div>
            </div>

            {/* 2. Origins (Include | Exclude Toggle + 194-Country Multi-Select) */}
            <div className="space-y-2" ref={originContainerRef}>
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-medium text-zinc-400 uppercase tracking-widest">
                  Origins
                </label>
                <div className="inline-flex rounded-lg bg-zinc-950 p-0.5 border border-zinc-800">
                  <button
                    type="button"
                    onClick={() => handleOriginModeToggle('include')}
                    className={`px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider rounded-md transition-colors ${
                      originMode === 'include'
                        ? 'bg-zinc-800 text-white font-semibold'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Include
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOriginModeToggle('exclude')}
                    className={`px-2 py-0.5 text-[9px] font-mono uppercase tracking-wider rounded-md transition-colors ${
                      originMode === 'exclude'
                        ? 'bg-red-950/80 text-red-300 font-semibold'
                        : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    Exclude
                  </button>
                </div>
              </div>

              {selectedOrigins.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedOrigins.map(country => (
                    <span
                      key={country}
                      className={`inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-lg text-[11px] font-medium ${
                        originMode === 'exclude'
                          ? 'border bg-red-950/40 border-red-800/50 text-red-200'
                          : `${SurfaceBorderTokens.interactiveChrome} text-zinc-200`
                      }`}
                    >
                      {originMode === 'exclude' && <span className="text-red-400 font-mono text-[10px] shrink-0">−</span>}
                      <span className="truncate">{country}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveOrigin(country)}
                        className="text-zinc-400 hover:text-white ml-0.5 leading-none shrink-0"
                        aria-label={`Remove ${country}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative" ref={originInputWrapRef}>
                <input
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  type="text"
                  maxLength={INPUT_LIMITS.FILTER_TERM}
                  placeholder="Select origins..."
                  value={originQuery}
                  onFocus={() => setActiveDropdown('origin')}
                  onChange={(e) => {
                    setOriginQuery(e.target.value);
                    setActiveDropdown('origin');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setActiveDropdown(null);
                    } else if (e.key === 'Enter' && trimmedOriginQuery && filteredCountries.length > 0) {
                      e.preventDefault();
                      handleAddOrigin(filteredCountries[0]);
                    }
                  }}
                  className={`w-full h-10 ${SurfaceBorderTokens.recessedInput} rounded-xl pl-4 ${originQuery ? 'pr-10' : 'pr-4'} py-2 text-sm font-normal text-white placeholder:text-zinc-500 transition-all`}
                />
                {originQuery && (
                  <button
                    type="button"
                    onClick={() => setOriginQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white transition-colors leading-none cursor-pointer"
                    aria-label="Clear origin search"
                  >
                    <span className="material-symbols-outlined !text-[18px]">close</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* ── TIER 3: SOFT SCENE GRAVITY (Rule 41) ────────────────────── */}
          <div className="space-y-4 pt-4 border-t border-zinc-800/60">
            <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">
              Scene Gravity
            </span>

            {/* 3. Genres (Canonical Taxonomy + Creatable Custom Genre) */}
            <div className="space-y-2" ref={genreContainerRef}>
              <label className="text-[10px] font-medium text-zinc-400 uppercase tracking-widest block">
                Genres
              </label>

              {selectedGenres.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedGenres.map(genre => (
                    <span
                      key={genre}
                      className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-lg text-[11px] font-medium bg-zinc-900 border border-zinc-700 text-zinc-200"
                    >
                      <span className="truncate">{genre}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveGenre(genre)}
                        className="text-zinc-400 hover:text-white ml-0.5 leading-none shrink-0"
                        aria-label={`Remove ${genre}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative" ref={genreInputWrapRef}>
                <input
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  type="text"
                  maxLength={INPUT_LIMITS.FILTER_TERM}
                  placeholder="Search genres..."
                  value={genreQuery}
                  onFocus={() => setActiveDropdown('genre')}
                  onChange={(e) => {
                    setGenreQuery(e.target.value);
                    setActiveDropdown('genre');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setActiveDropdown(null);
                    } else if (e.key === 'Enter' && trimmedGenreQuery) {
                      e.preventDefault();
                      const exactMatch = CANONICAL_GENRES_FLAT.find(g => g.toLowerCase() === lowerGenreQuery);
                      if (exactMatch) {
                        handleAddGenre(exactMatch);
                      } else if (canCreateCustomGenre) {
                        handleAddGenre(trimmedGenreQuery);
                      } else if (matchedGenreCategories[0]?.matches[0]) {
                        handleAddGenre(matchedGenreCategories[0].matches[0]);
                      }
                    }
                  }}
                  className={`w-full h-10 ${SurfaceBorderTokens.recessedInput} rounded-xl pl-4 ${genreQuery ? 'pr-10' : 'pr-4'} py-2 text-sm font-normal text-white placeholder:text-zinc-500 transition-all`}
                />
                {genreQuery && (
                  <button
                    type="button"
                    onClick={() => setGenreQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white transition-colors leading-none cursor-pointer"
                    aria-label="Clear genre search"
                  >
                    <span className="material-symbols-outlined !text-[18px]">close</span>
                  </button>
                )}
              </div>
            </div>

            {/* 4. Labels (Creatable Combobox) */}
            <div className="space-y-2" ref={labelContainerRef}>
              <label className="text-[10px] font-medium text-zinc-400 uppercase tracking-widest block">
                Labels
              </label>

              {selectedLabels.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedLabels.map(label => (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1 max-w-full px-2 py-0.5 rounded-lg text-[11px] font-medium bg-zinc-900 border border-zinc-700 text-zinc-200"
                    >
                      <span className="truncate">{label}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveLabel(label)}
                        className="text-zinc-400 hover:text-white ml-0.5 leading-none shrink-0"
                        aria-label={`Remove ${label}`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="relative" ref={labelInputWrapRef}>
                <input
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  type="text"
                  maxLength={INPUT_LIMITS.FILTER_TERM}
                  placeholder="Search or add label..."
                  value={labelQuery}
                  onFocus={() => setActiveDropdown('label')}
                  onChange={(e) => {
                    setLabelQuery(e.target.value);
                    setActiveDropdown('label');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setActiveDropdown(null);
                    } else if (e.key === 'Enter' && cleanedTypedLabel) {
                      e.preventDefault();
                      handleAddLabel(cleanedTypedLabel);
                    }
                  }}
                  className={`w-full h-10 ${SurfaceBorderTokens.recessedInput} rounded-xl pl-4 ${labelQuery ? 'pr-10' : 'pr-4'} py-2 text-sm font-normal text-white placeholder:text-zinc-500 transition-all`}
                />
                {labelQuery && (
                  <button
                    type="button"
                    onClick={() => setLabelQuery('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white transition-colors leading-none cursor-pointer"
                    aria-label="Clear label search"
                  >
                    <span className="material-symbols-outlined !text-[18px]">close</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setOriginMode('include');
                onUpdate({});
              }}
              className="text-[10px] font-bold text-primary/60 hover:text-primary uppercase tracking-wider transition-colors flex items-center gap-1 pt-1 cursor-pointer"
            >
              <span className="material-symbols-outlined !text-xs">restart_alt</span>
              Reset Anchors
            </button>
          )}
        </div>
      )}

      {/* Portaled Anchor Suggestion Popover (z-[90], auto flip-up above pinned CTA footer) */}
      {isExpanded && activeDropdown && anchorDropdownStyle && typeof document !== 'undefined' && (
        activeDropdown === 'origin' ||
        activeDropdown === 'genre' ||
        (activeDropdown === 'label' && (filteredLabelSuggestions.length > 0 || canCreateCustomLabel))
      ) && createPortal(
        <div
          ref={anchorPopoverPortalRef}
          data-testid={`anchor-popover-${activeDropdown}`}
          style={anchorDropdownStyle}
          className={`max-h-56 overflow-y-auto ${SurfaceBorderTokens.recessedWell} rounded-xl shadow-2xl shadow-black/80 py-1.5 space-y-0.5`}
        >
          {activeDropdown === 'origin' && (
            filteredCountries.length > 0 ? (
              filteredCountries.map(country => (
                <button
                  key={country}
                  type="button"
                  onClick={() => handleAddOrigin(country)}
                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors flex items-center justify-between cursor-pointer"
                >
                  <span>{country}</span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {originMode === 'include' ? '+ Include' : '− Exclude'}
                  </span>
                </button>
              ))
            ) : (
              <div className="px-3.5 py-2.5 text-xs text-zinc-500">No matching countries</div>
            )
          )}

          {activeDropdown === 'genre' && (
            <>
              {canCreateCustomGenre && (
                <button
                  type="button"
                  onClick={() => handleAddGenre(trimmedGenreQuery)}
                  className={`w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary hover:bg-zinc-800 transition-colors ${SurfaceBorderTokens.panelHeaderDivider} cursor-pointer`}
                >
                  <span className="break-words">Use custom genre &ldquo;{trimmedGenreQuery}&rdquo;</span>
                </button>
              )}
              {matchedGenreCategories.map(({ category, matches }) => (
                <div key={category} className="py-1">
                  <div className="px-3.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    {category}
                  </div>
                  {matches.map(genre => (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => handleAddGenre(genre)}
                      className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                    >
                      {genre}
                    </button>
                  ))}
                </div>
              ))}
              {matchedGenreCategories.length === 0 && !canCreateCustomGenre && (
                <div className="px-3.5 py-2.5 text-xs text-zinc-500">No matching genres</div>
              )}
            </>
          )}

          {activeDropdown === 'label' && (
            <>
              {canCreateCustomLabel && (
                <button
                  type="button"
                  onClick={() => handleAddLabel(cleanedTypedLabel)}
                  className={`w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary hover:bg-zinc-800 transition-colors ${SurfaceBorderTokens.panelHeaderDivider} cursor-pointer`}
                >
                  <span className="break-words">Use custom label &ldquo;{cleanedTypedLabel}&rdquo;</span>
                </button>
              )}
              {filteredLabelSuggestions.map(label => (
                <button
                  key={label}
                  type="button"
                  onClick={() => handleAddLabel(label)}
                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </>
          )}
        </div>,
        document.body
      )}
    </div>
  );
};

// Shared Empty State Component
const ZceneEmptyState: React.FC<{ onNavigate: (view: View) => void }> = ({ onNavigate }) => (
  <div className="max-w-md w-full pointer-events-auto">
    <div className="flex items-center justify-center mb-2 gap-1">
      <div className="w-10 shrink-0 invisible" aria-hidden="true" />
      <h3 className="text-xs font-medium text-white text-center">Create Your Zcene</h3>
      <button
        onClick={() => onNavigate(View.Help)}
        className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white transition-colors pointer-events-auto shrink-0 leading-none"
        title="View Zcene guide, keyboard shortcuts & rules"
      >
        <HelpIcon className="!text-[18px]" />
      </button>
    </div>
    <div className="mt-3 text-zinc-400 text-xs space-y-4">
      <p className="text-center px-4 leading-relaxed">Build a single-root map, or stack up to 5 scenes to blend artists across genres, labels, origins, and eras.</p>
      <div className="text-left bg-zinc-800/30 p-5 rounded-xl border border-zinc-700/50 mx-4 text-xs">
        <p className="font-medium text-zinc-200 mb-2">How it works</p>
        <ol className="list-decimal list-inside space-y-1.5 text-zinc-400 leading-normal">
          <li>Add a root artist to start Scene 1, or pick from your Library.</li>
          <li>Stack up to 5 scenes to auto-create a Bridge Scene between them (remove via ...).</li>
          <li>Create your Zcene to explore Connections, Deep Cuts, and the full Zine.</li>
        </ol>
      </div>
    </div>
  </div>
);

const UpdateInterceptModal: React.FC<{ 
    isOpen: boolean; 
    onClose: () => void; 
    onOverwrite: () => void;
    onSaveAsNew: () => void;
    confirmOverwrite: boolean;
    setConfirmOverwrite: (val: boolean) => void;
    title?: string;
    description?: React.ReactNode;
}> = ({ isOpen, onClose, onOverwrite, onSaveAsNew, confirmOverwrite, setConfirmOverwrite, title, description }) => {
    if (!isOpen) return null;
    return (
        <ModalBackdrop className="z-[110]" onClick={onClose}>
            <ModalContainer>
                <ModalHeader>
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">account_tree</span>
                        <h3 className={MODAL_TITLE_CLASS}>{title || "Update Zcene"}</h3>
                    </div>
                    <ModalCloseButton onClick={onClose} />
                </ModalHeader>
                <ModalBody>
                    <p className="text-zinc-300 text-sm mb-4">
                        {description || "You are about to generate new connections. Would you like to fork a new Zcene, or overwrite the existing one?"}
                    </p>
                    <div className="p-3 bg-zinc-900/50 border border-zinc-700/50 rounded-xl hover:bg-zinc-800/50 transition-colors">
                        <Checkbox 
                            checked={confirmOverwrite}
                            onChange={(e) => setConfirmOverwrite(e.target.checked)}
                            label="I understand that overwriting will replace my current connections."
                        />
                    </div>
                </ModalBody>
                <ModalFooter className="flex flex-col sm:flex-row gap-3 justify-end items-center">
                    <button
                        onClick={onOverwrite}
                        disabled={!confirmOverwrite}
                        className={`w-full sm:w-auto h-9 px-4 inline-flex items-center justify-center rounded-xl font-medium text-sm transition-all text-center relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none ${confirmOverwrite ? 'bg-zinc-800 text-red-400 border border-red-500/30 hover:bg-red-500/10' : 'bg-zinc-800/50 text-zinc-600 border border-zinc-800 cursor-not-allowed'}`}
                    >
                        Overwrite Existing
                    </button>
                    <Button
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={onSaveAsNew}
                        className="w-full sm:w-auto"
                    >
                        Save as New Zcene
                    </Button>
                </ModalFooter>
            </ModalContainer>
        </ModalBackdrop>
    );
};

const LimitReachedDialog: React.FC<{ isOpen: boolean; onClose: () => void; }> = ({ isOpen, onClose }) => {
    if (!isOpen) return null;
    return (
        <ModalBackdrop className="z-[110]" onClick={onClose}>
            <ModalContainer>
                <ModalHeader>
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="material-symbols-outlined text-yellow-400 !text-[18px] shrink-0">warning</span>
                        <h3 className={MODAL_TITLE_CLASS}>Artist Limit Reached</h3>
                    </div>
                    <ModalCloseButton onClick={onClose} />
                </ModalHeader>
                <ModalBody>
                    You can add up to 5 root artists per scene.
                </ModalBody>
                <ModalFooter>
                    <Button type="button" variant="primary" size="md" onClick={onClose}>
                        Got it
                    </Button>
                </ModalFooter>
            </ModalContainer>
        </ModalBackdrop>
    );
};



const LibraryDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  libraryArtists: ParsedArtist[];
  selectedArtistSceneLabels: Map<string, string[]>;
  activeSceneName?: string;
  showActiveSceneTarget?: boolean;
  onArtistToggle: (artistName: string) => void;
  uniqueGenres: string[];
  artistGenreMap: Map<string, Set<string>>;
  fileInputRef: React.RefObject<HTMLInputElement>;
  onTriggerClear: () => void;
}> = ({
  isOpen, onClose, libraryArtists, selectedArtistSceneLabels, activeSceneName, showActiveSceneTarget = false, onArtistToggle, uniqueGenres,
  artistGenreMap, fileInputRef, onTriggerClear
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [sortConfig, setSortConfig] = useState<{ key: SortKey; direction: 'asc' | 'desc' }>({ key: 'dateAdded', direction: 'desc' });
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [isGenreOpen, setIsGenreOpen] = useState(false);
  const genrePopoverRef = useRef<HTMLDivElement>(null);

  const handleSortChange = (key: SortKey) => {
    setSortConfig(prev => {
        if (prev.key === key) {
            return { key, direction: prev.direction === 'asc' ? 'desc' : 'asc' };
        }
        return { key, direction: key === 'name' ? 'asc' : 'desc' };
    });
  };

  const handleGenreToggle = (genre: string) => {
    setSelectedGenres(prev => prev.includes(genre) ? prev.filter(g => g !== genre) : [...prev, genre]);
  };

  useEffect(() => {
    if (!isGenreOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (genrePopoverRef.current && !genrePopoverRef.current.contains(e.target as HTMLElement)) {
        setIsGenreOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isGenreOpen]);

  const sortedAndFilteredLibraryArtists = useMemo(() => {
    const sorted = [...libraryArtists].sort((a, b) => {
        if (sortConfig.key === 'selected') {
            const aIsSelected = (selectedArtistSceneLabels.get(normalizeArtistMatchKey(a.name))?.length ?? 0) > 0;
            const bIsSelected = (selectedArtistSceneLabels.get(normalizeArtistMatchKey(b.name))?.length ?? 0) > 0;
            if (aIsSelected === bIsSelected) return a.name.localeCompare(b.name);
            return sortConfig.direction === 'asc' ? (aIsSelected ? 1 : -1) : (aIsSelected ? -1 : 1);
        }
        if (sortConfig.key === 'name') {
            return sortConfig.direction === 'asc' ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
        }
        if (a.dateAdded === null) return 1;
        if (b.dateAdded === null) return -1;
        return sortConfig.direction === 'desc' 
            ? b.dateAdded.getTime() - a.dateAdded.getTime()
            : a.dateAdded.getTime() - b.dateAdded.getTime();
    });
    
    const genreFiltered = selectedGenres.length === 0
        ? sorted
        : sorted.filter(artist => {
            const normalizedArtistId = normalizeArtistId(artist.name);
            const artistGenres = artistGenreMap.get(normalizedArtistId) || artistGenreMap.get(artist.name) || artistGenreMap.get(artist.name.trim());
            if (!artistGenres) return false;
            
            return selectedGenres.some(selected => {
                const selLower = selected.trim().toLowerCase();
                return Array.from(artistGenres).some(g => (g as string).trim().toLowerCase() === selLower);
            });
        });

    if (!searchTerm) return genreFiltered;
    
    return genreFiltered.filter(artist => artist.name.toLowerCase().includes(searchTerm.toLowerCase()));
  }, [libraryArtists, searchTerm, sortConfig, selectedGenres, artistGenreMap, selectedArtistSceneLabels]);

  if (!isOpen) return null;  return (
    <ModalBackdrop className="z-[110]" onClick={onClose}>
        <ModalContainer className="h-[90vh] max-h-[700px]">
            <ModalHeader>
                <div className="flex items-center gap-2 min-w-0">
                    <LibraryIcon className="text-primary !text-[18px] shrink-0" />
                    <h3 className={MODAL_TITLE_CLASS}>Your Music Library ({libraryArtists.length})</h3>
                </div>
                <ModalCloseButton onClick={onClose} />
            </ModalHeader>

            <div className="relative z-10 p-4 flex-shrink-0 border-b border-zinc-700 space-y-3">
                <div className="relative">
                    <span className={`material-symbols-outlined absolute top-1/2 -translate-y-1/2 text-zinc-500 ${InputSizes.md.leftIcon}`}>search</span>
                    <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                        type="search"
                        maxLength={INPUT_LIMITS.SEARCH_QUERY}
                        placeholder="Search your library..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        className={`w-full h-10 appearance-none rounded-xl ${SurfaceBorderTokens.recessedInput} text-white placeholder:text-zinc-500 font-normal ${InputSizes.md.magazineSearch}`}
                    />
                    {searchTerm && (
                        <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-0.5">
                            <button 
                                onClick={() => setSearchTerm('')} 
                                className={`flex items-center justify-center text-zinc-400 hover:text-white transition-colors leading-none ${InputSizes.md.iconBtn}`}
                                aria-label="Clear search"
                            >
                                <span className={`material-symbols-outlined ${InputSizes.md.icon}`}>close</span>
                            </button>
                        </div>
                    )}
                </div>
                <div className="flex flex-row items-center justify-between gap-3 w-full">
                    <SortControls sortConfig={sortConfig} onSortChange={handleSortChange} />
                    <div className="static sm:relative shrink-0" ref={genrePopoverRef}>
                        <button
                            onClick={() => setIsGenreOpen(v => !v)}
                            className={`flex items-center gap-2 rounded-xl px-3 ${LayoutSizes.controlBar} text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 ${
                                selectedGenres.length > 0
                                    ? 'border border-primary/60 bg-primary/10 text-primary'
                                    : isGenreOpen
                                      ? `${SurfaceBorderTokens.interactiveChromeOpen} text-white`
                                      : `${SurfaceBorderTokens.recessedWell} text-zinc-200`
                            }`}
                            aria-expanded={isGenreOpen}
                        >
                            <span className="material-symbols-outlined !text-[14px]">filter_list</span>
                            {selectedGenres.length > 0 ? `${selectedGenres.length} Genre${selectedGenres.length > 1 ? 's' : ''}` : 'All Genres'}
                            <span className="material-symbols-outlined !text-[14px] transition-transform duration-200" style={{ transform: isGenreOpen ? 'rotate(180deg)' : '' }}>expand_more</span>
                        </button>
                        {isGenreOpen && uniqueGenres.length > 0 && (
                            <div className={`absolute top-full left-4 right-4 sm:left-auto sm:right-0 mt-2 sm:mt-1.5 w-auto sm:w-60 max-w-none rounded-xl ${SurfaceBorderTokens.recessedWell} z-20 flex flex-col p-1.5`}>
                                <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-800 rounded-t-xl">
                                    <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Filter by Genre</span>
                                    {selectedGenres.length > 0 && (
                                        <button onClick={() => setSelectedGenres([])} className="text-[10px] font-semibold text-zinc-400 hover:text-primary transition-colors uppercase tracking-widest">
                                            Clear
                                        </button>
                                    )}
                                </div>
                                <div className="max-h-56 overflow-y-auto p-1 space-y-0.5 rounded-b-xl">
                                    {[...uniqueGenres].sort().map(genre => {
                                        const isChecked = selectedGenres.includes(genre);
                                        return (
                                            <label key={genre} className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${ isChecked ? SurfaceBorderTokens.dropdownOptionSelected : SurfaceBorderTokens.dropdownOptionIdle }`}>
                                                <span className={`material-symbols-outlined !text-[18px] flex-shrink-0 transition-colors ${ isChecked ? 'text-primary' : 'text-zinc-600' }`}>
                                                    {isChecked ? 'check_box' : 'check_box_outline_blank'}
                                                </span>
                                                <input type="checkbox" checked={isChecked} onChange={() => handleGenreToggle(genre)} className="sr-only" />
                                                <span className={`text-sm select-none truncate ${ isChecked ? 'font-medium' : '' }`}>{genre}</span>
                                            </label>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                {showActiveSceneTarget && activeSceneName && (
                    <p
                        data-testid="library-modal-target-scene"
                        className="text-[11px] text-zinc-400 leading-tight truncate"
                    >
                        Adding to <span className="text-zinc-200 font-medium">{activeSceneName}</span>
                    </p>
                )}
            </div>

            <div className="flex-grow overflow-y-auto p-4" style={{ overscrollBehaviorY: 'contain' }}>
                {sortedAndFilteredLibraryArtists.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-zinc-500 space-y-3 min-h-[200px]">
                        <span className="material-symbols-outlined !text-4xl text-zinc-700">search_off</span>
                        <p className="text-sm font-medium">No artists found matching selected filters.</p>
                    </div>
                ) : (
                    <div className="space-y-1">
                        {sortedAndFilteredLibraryArtists.map(artist => {
                            const sceneLabels = selectedArtistSceneLabels.get(normalizeArtistMatchKey(artist.name)) || [];
                            const isSelected = sceneLabels.length > 0;
                            return (
                            <button
                                key={artist.name}
                                onClick={() => onArtistToggle(artist.name)}
                                className={`w-full text-left rounded-xl px-4 py-3 text-base sm:py-2 sm:text-sm font-medium transition-colors flex items-center justify-between gap-3 ${
                                    isSelected
                                        ? 'text-white bg-zinc-700/80'
                                        : 'text-zinc-300 hover:bg-zinc-800/50'
                                }`}
                            >
                                <div className="min-w-0 flex-1 flex flex-col gap-1.5">
                                    <span className="truncate select-none">{artist.name}</span>
                                    {isSelected && sceneLabels.length > 0 && (
                                        <HairlineRow
                                            wrap
                                            data-testid="library-row-scene-tags"
                                            dividerClassName="border-zinc-500/80"
                                            className="text-xs font-normal text-zinc-200/90"
                                            items={sceneLabels.map((label, idx) => (
                                                <span key={`${label}-${idx}`} title={label}>
                                                    {label}
                                                </span>
                                            ))}
                                        />
                                    )}
                                </div>
                                <span className={`material-symbols-outlined shrink-0 transition-colors ${isSelected ? 'text-primary' : 'text-transparent'}`}>
                                    check_circle
                                </span>
                            </button>
                            );
                        })}
                    </div>
                )}
            </div>

            <ModalFooter className="justify-between">
                <button onClick={onTriggerClear} className="h-9 flex items-center gap-2 rounded-xl border border-red-500/50 bg-red-500/10 px-4 text-sm font-medium text-red-400 hover:bg-red-500/20 transition-colors relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none">
                    <span className="material-symbols-outlined !text-[18px]">delete_sweep</span>
                    Clear Library
                </button>
                <Button type="button" variant="primary" size="md" onClick={onClose}>Done</Button>
            </ModalFooter>
        </ModalContainer>
    </ModalBackdrop>
  );
};

const GraphPage: React.FC<GraphPageProps> = ({
  data, baseGraph, libraryArtists, seedArtists, onUpdateSeedArtists, onRemoveRootArtistFromScenes, onRegenerate, onFork, isLoading,
  onCancelGeneration, onFileUpload, onNodeClick, selectedNode, peekedNode,
  activeNodes, detailsCache, onUpdateDetailsCache, loadingNodeIds, onTogglePinNode, onReorderPinNode, pinnedNodes, onRefreshNode, detailsError, systemError, onLogoClick, onNavigate, onClearLibrary, onClearZcene, isActive,
  chatHistories, onUpdateChatHistories, onShowToast, onRefreshUI, onAddToStack,
  stackCount, lastViewedStackCount, onUpdateLastViewedStackCount,
  discoveryFilters, onUpdateDiscoveryFilters, areFiltersChanged = false,
  isMagazineViewOpen, onUpdateIsMagazineViewOpen,
  onRemoveNode,
  user, profile, onUpdateProfile, isAuthInitialized, onLogin, onLogout,
  onDeleteAccount,
  onSaveToDashboard,
  isAdmin,
  onShareZcene, isSharingZcene,
  isGuest = false,
  projectName = "",
  onProjectNameChange,
  isProfileOpen, setIsProfileOpen,
  isDeleteAccountModalOpen, setIsDeleteAccountModalOpen,
  isStackDialogOpen, setIsStackDialogOpen,
  isMenuOpen, setIsMenuOpen,
  onStashArtist,
  projectId,
  onCoordinatesSettled,
  isHydrating,
  isPreFlightChecking = false,
  activeDeepWebSession: propsActiveDeepWebSession,
  scenes = [],
  activeSceneId,
  onSelectScene,
  onAddScene,
  onInsertCrossoverScene,
  pendingMiddleInsert = null,
  onRemoveScene,
  onRenameScene,
  onReorderScene,
  overarchingRationale,
  overarchingZineTitle,
  overarchingZineIntro,
  overarchingZineImages,
  zineAutoImagesSeeded,
  overarchingHistory,
  onUpdateZineImages,
  onApplyAutoSeededZineImages,
  onSwapZineImages,
  onUpdateZineTitle,
  onUpdateZineIntro,
  crossSceneLinks,
  isPassiveSelection = false,
  projectStatus,
  expectedCurationSpeed,
  curationCompleteFocusSignal,
  gravityRootOverrides,
  onSelectGravityRootOverride,
  entityNotes,
  onSaveEntityNote,
  onSwapArtistArtwork,
}) => {
  const [isLeftPanelCollapsed, setIsLeftPanelCollapsed] = useState(() => {
    const seedCount = seedArtists.split('::').filter(Boolean).length;
    if (data.nodes.length > 0 && data.nodes.length !== seedCount) return true;
    if (scenes && scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 1)) return true;
    if (projectStatus === 'completed') return true;
    return false;
  });
  const [focusedSceneCluster, setFocusedSceneCluster] = useState<{ sceneId: string; timestamp: number } | undefined>(undefined);
  const [cameraFocusedSceneId, setCameraFocusedSceneId] = useState<string | null>(null);
  const [reorderCameraSignal, setReorderCameraSignal] = useState<{ nonce: number; fitAll: boolean } | undefined>(undefined);
  const reorderCameraNonceRef = useRef<number>(0);
  const hasInitializedPanelRef = useRef(isLeftPanelCollapsed);
  const [suppressLeftTransition, setSuppressLeftTransition] = useState(false);

  useLayoutEffect(() => {
      if (hasInitializedPanelRef.current || data.nodes.length === 0) return;
      hasInitializedPanelRef.current = true;
      const isFirst = data.nodes.length === seedArtists.split('::').filter(Boolean).length;
      if (!isFirst) {
          setSuppressLeftTransition(true);
          setIsLeftPanelCollapsed(true);
      } else {
          setIsLeftPanelCollapsed(false);
      }
  }, [data.nodes.length, seedArtists]);

  useEffect(() => {
      if (!suppressLeftTransition) return;
      const id = typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function'
          ? window.requestAnimationFrame(() => setSuppressLeftTransition(false))
          : window.setTimeout(() => setSuppressLeftTransition(false), 0);
      return () => {
          if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
              window.cancelAnimationFrame(id);
          } else {
              clearTimeout(id);
          }
      };
  }, [suppressLeftTransition]);

  const [isDetailsPanelCollapsed, setIsDetailsPanelCollapsed] = useState(() => {
    if (isLoading) return false;
    if (selectedNode && (selectedNode.type === 'artist' || selectedNode.type === 'label')) return false;
    return true;
  });
  const hasUserManuallyCollapsedDetailsRef = useRef(false);
  const suppressDetailsAutoExpandRef = useRef(false);
  const prevAutoExpandNodeIdRef = useRef<string | null>(null);
  const [deepWebSession, setDeepWebSession] = useState<{ sessionId: string; remainingMessages: number } | null>(null);
  const effectiveDeepWebSession = propsActiveDeepWebSession !== undefined ? propsActiveDeepWebSession : deepWebSession;

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [viewedRationale, setViewedRationale] = useState<string | null>(null);
  
  const parseSeedArtistsList = (raw: string): SelectedArtist[] =>
    raw.split('::').map(a => a.trim()).filter(Boolean).map(name => ({ name, enabled: true }));

  const [selectedSeedArtists, setSelectedSeedArtists] = useState<SelectedArtist[]>(() =>
    parseSeedArtistsList(seedArtists)
  );
  const selectedSeedArtistsRef = useRef<SelectedArtist[]>(selectedSeedArtists);
  selectedSeedArtistsRef.current = selectedSeedArtists;
  const [syncedSeedProps, setSyncedSeedProps] = useState<{
    activeSceneId: string | undefined;
    seedArtists: string;
  }>({ activeSceneId, seedArtists });

  const lastEmittedSeedsRef = useRef<string>(seedArtists);
  const hasLoggedDraftStartRef = useRef<boolean>(false);
  const prevActiveSceneIdRef = useRef<string | undefined>(activeSceneId);
  const isProgrammaticFocusRef = useRef<boolean>(false);
  const pendingExplicitAddSceneFocusRef = useRef<boolean>(false);
  const autoFocusedFreshProjectKeyRef = useRef<string | null>(null);

  useEffect(() => {
    hasLoggedDraftStartRef.current = false;
  }, [projectId]);

  if (
    syncedSeedProps.activeSceneId !== activeSceneId ||
    syncedSeedProps.seedArtists !== seedArtists
  ) {
    const sceneChanged = syncedSeedProps.activeSceneId !== activeSceneId;
    const seedPropChanged = syncedSeedProps.seedArtists !== seedArtists;
    setSyncedSeedProps({ activeSceneId, seedArtists });
    if (sceneChanged) {
      const targetSceneObj = scenes.find(s => (s.sceneId || s.id) === activeSceneId);
      const nextParsed =
        !seedPropChanged && targetSceneObj && typeof targetSceneObj.seedArtists === 'string'
          ? toSeedArtistsArray(targetSceneObj.seedArtists).map(name => ({ name, enabled: true }))
          : parseSeedArtistsList(seedArtists);
      lastEmittedSeedsRef.current = nextParsed.map(a => a.name).join('::');
      setSelectedSeedArtists(nextParsed);
    } else if (seedArtists !== lastEmittedSeedsRef.current) {
      lastEmittedSeedsRef.current = seedArtists;
      setSelectedSeedArtists(parseSeedArtistsList(seedArtists));
    }
  }

  const notifySeedArtistsChange = useCallback((artists: SelectedArtist[]) => {
    const prevEnabledCount = toSeedArtistsArray(lastEmittedSeedsRef.current).length;
    const enabledList = artists.filter(a => a.enabled && a.name.trim());
    const nextEnabledCount = enabledList.length;
    const seedString = enabledList.map(a => a.name.trim()).join('::');

    const hasCuratedAnyScene = data.nodes.length > 0 || scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 0);
    const otherScenesHaveSeeds = scenes.some(s => (s.sceneId || s.id) !== activeSceneId && toSeedArtistsArray(s.seedArtists).length > 0);

    if (nextEnabledCount === 0 && !otherScenesHaveSeeds) {
      hasLoggedDraftStartRef.current = false;
    } else if (!hasCuratedAnyScene && !otherScenesHaveSeeds && prevEnabledCount === 0 && nextEnabledCount > 0 && !hasLoggedDraftStartRef.current) {
      hasLoggedDraftStartRef.current = true;
      trackCurationDraftStarted();
    }

    lastEmittedSeedsRef.current = seedString;
    onUpdateSeedArtists?.(seedString);
  }, [onUpdateSeedArtists, data.nodes.length, scenes, activeSceneId]);

  const [searchTerm, setSearchTerm] = useState('');
  const [isSeedDropdownOpen, setIsSeedDropdownOpen] = useState(false);
  const [highlightedSeedIndex, setHighlightedSeedIndex] = useState(-1);
  const seedInputContainerRef = useRef<HTMLDivElement>(null);
  const seedDropdownPortalRef = useRef<HTMLDivElement>(null);
  const [seedDropdownStyle, setSeedDropdownStyle] = useState<React.CSSProperties | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [isSimulationSettling, setIsSimulationSettling] = useState(true);
  const hasFocusedInitialClusterRef = useRef(false);
  const lastCompletionFocusTimestampRef = useRef<number>(0);
  const pendingCompletionFocusSceneIdRef = useRef<string | null>(null);
  const prevProjectStatusRef = useRef(projectStatus);

  useEffect(() => {
    const prevStatus = prevProjectStatusRef.current;
    prevProjectStatusRef.current = projectStatus;
    if (curationCompleteFocusSignal && curationCompleteFocusSignal.timestamp > lastCompletionFocusTimestampRef.current) {
      lastCompletionFocusTimestampRef.current = curationCompleteFocusSignal.timestamp;
      pendingCompletionFocusSceneIdRef.current = curationCompleteFocusSignal.sceneId || activeSceneId || 'scene-1';
      hasFocusedInitialClusterRef.current = false;
    } else if (prevStatus === 'curating' && projectStatus === 'completed') {
      pendingCompletionFocusSceneIdRef.current = activeSceneId || 'scene-1';
      hasFocusedInitialClusterRef.current = false;
    }
  }, [curationCompleteFocusSignal, projectStatus, activeSceneId]);

  // V45.1 (Phase B2.4) + Pass 3: Automatically focus landing scene cluster on project load or live curation completion
  useEffect(() => {
    if (isLoading || isHydrating || data.nodes.length === 0) {
      hasFocusedInitialClusterRef.current = false;
      return;
    }
    const pendingCompletionSceneId = pendingCompletionFocusSceneIdRef.current;
    if (!hasFocusedInitialClusterRef.current || pendingCompletionSceneId) {
      const timer = setTimeout(() => {
        const targetScene = pendingCompletionFocusSceneIdRef.current || activeSceneId || 'scene-1';
        const hadCompletionPending = Boolean(pendingCompletionFocusSceneIdRef.current);
        pendingCompletionFocusSceneIdRef.current = null;
        hasFocusedInitialClusterRef.current = true;
        if (scenes.length > 1 || hadCompletionPending) {
          setFocusedSceneCluster({ sceneId: targetScene, timestamp: Date.now() });
          if (scenes.filter(s => (s.graphData?.nodes?.length ?? 0) > 0).length >= 2) {
            setCameraFocusedSceneId(targetScene);
          }
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isLoading, isHydrating, data.nodes.length, activeSceneId, scenes.length, curationCompleteFocusSignal]);

  // Simulation Settling Safety Timeout: If not loading, not hydrating, and nodes are present,
  // ensure the connections overlay blur/spinner never deadlocks longer than 2.5s.
  useEffect(() => {
    if (!isLoading && !isHydrating && data.nodes.length > 0 && isSimulationSettling) {
      const timer = setTimeout(() => {
        setIsSimulationSettling(false);
      }, 2500);
      return () => clearTimeout(timer);
    }
  }, [isLoading, isHydrating, data.nodes.length, isSimulationSettling]);

  useEffect(() => {
    if (isLoading || isHydrating) {
      setIsSimulationSettling(true);
    }
  }, [isLoading, isHydrating]);
  
  const [isSmallScreen, setIsSmallScreen] = useState(() => {
      if (typeof window !== 'undefined') {
          return !window.matchMedia('(min-width: 768px)').matches;
      }
      return false;
  });
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);
  const [showLimitDialog, setShowLimitDialog] = useState(false);

  // Tooltip Target Refs
  const artistInputRef = useRef<HTMLInputElement>(null);
  const createZceneBtnRef = useRef<HTMLButtonElement>(null);

  const canDesktopAutoFocus = useCallback((): boolean => {
    if (isSmallScreen) return false;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      if (window.matchMedia('(pointer: coarse)').matches) return false;
    }
    return true;
  }, [isSmallScreen]);

  const focusArtistInputProgrammatically = useCallback(() => {
    const el = artistInputRef.current;
    if (!el) return;
    isProgrammaticFocusRef.current = true;
    try {
      el.focus({ preventScroll: true });
    } finally {
      isProgrammaticFocusRef.current = false;
    }
  }, []);
  
  const mobileGraphAreaRef = useRef<HTMLDivElement>(null);
  const desktopGraphAreaRef = useRef<HTMLDivElement>(null);
  const mobileLegendAreaRef = useRef<HTMLDivElement>(null);
  const mobileFilterBtnRef = useRef<HTMLButtonElement>(null);
  const desktopFilterBtnRef = useRef<HTMLButtonElement>(null);
  const desktopLegendAreaRef = useRef<HTMLDivElement>(null);
  const [isDesktopLegendCompact, setIsDesktopLegendCompact] = useState(false);

  const deepCutTabRef = useRef<HTMLButtonElement>(null);
  const detailsCollapseBtnRef = useRef<HTMLButtonElement>(null);
  const detailsBodyAnchorRef = useRef<HTMLDivElement>(null);
  const zineBtnRef = useRef<HTMLButtonElement>(null);
  const mobileTabContainerRef = useRef<HTMLDivElement>(null);
  const [isZineButtonMounted, setIsZineButtonMounted] = useState(false);
  const [pendingZineSectionAnchor, setPendingZineSectionAnchor] = useState<{ sceneKey: string; timestamp: number } | null>(null);
  
  const centerColumnRef = useRef<HTMLDivElement>(null);
  const [adSize, setAdSize] = useState<'small' | 'large'>('small');

  const [activeTab, setActiveTab] = useState<MobileTab>(() => {
    if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const path = window.location.pathname;
        if (path.startsWith('/z/') || path.startsWith('/project/') || params.has('shareId') || params.has('id') || params.has('seeds')) return 'spiderweb';
        if (params.has('selected')) return 'details';
    }
    const seeds = seedArtists ? seedArtists.split('::').map(a => a.trim()).filter(Boolean) : [];
    if (seeds.length > 0) return 'spiderweb';
    return 'artists';
  });

  const [isMobileDetailsTabSettled, setIsMobileDetailsTabSettled] = useState<boolean>(
    () => !isSmallScreen || activeTab === 'details'
  );

  useEffect(() => {
    if (!isSmallScreen) {
      setIsMobileDetailsTabSettled(true);
      return;
    }
    if (activeTab !== 'details') {
      setIsMobileDetailsTabSettled(false);
      return;
    }
    setIsMobileDetailsTabSettled(false);
    const timer = setTimeout(() => {
      setIsMobileDetailsTabSettled(true);
    }, 320);
    return () => clearTimeout(timer);
  }, [isSmallScreen, activeTab]);

  const [isLibraryDialogOpen, setIsLibraryDialogOpen] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [sceneRemovalIntercept, setSceneRemovalIntercept] = useState<{
    sceneId: string;
    title: string;
    index: number;
    mode: 'case_a' | 'case_b' | 'case_c';
  } | null>(null);
  const [confirmRemoveOverwrite, setConfirmRemoveOverwrite] = useState(false);
  const [sceneToRename, setSceneToRename] = useState<{ sceneId: string; currentName: string; index: number } | null>(null);
  const [sceneRenameInput, setSceneRenameInput] = useState('');
  const [activeSceneMenuId, setActiveSceneMenuId] = useState<string | null>(null);
  const [sceneMenuPortalStyle, setSceneMenuPortalStyle] = useState<React.CSSProperties | null>(null);
  const [expandedSceneId, setExpandedSceneId] = useState<string | null>(() => {
    const initActive = scenes.find(s => (s.sceneId || s.id) === activeSceneId) || scenes[0] || null;
    if (!initActive) return 'scene-1';
    const isMapped = (initActive.graphData?.nodes?.length ?? 0) > 0;
    return isMapped ? null : (initActive.sceneId || initActive.id || 'scene-1');
  });
  const [overflowVisibleSceneId, setOverflowVisibleSceneId] = useState<string | null>(() => {
    const initActive = scenes.find(s => (s.sceneId || s.id) === activeSceneId) || scenes[0] || null;
    if (!initActive) return 'scene-1';
    const isMapped = (initActive.graphData?.nodes?.length ?? 0) > 0;
    return isMapped ? null : (initActive.sceneId || initActive.id || 'scene-1');
  });
  const prevHasAnyMappedRef = useRef<boolean>(
    data.nodes.length > 0 || scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 0)
  );
  const prevActiveSceneKeyRef = useRef<string>(
    activeSceneId || scenes[0]?.sceneId || scenes[0]?.id || 'scene-1'
  );
  const prevProjectIdRef = useRef<string | undefined>(projectId);
  const hasAutoTeasedScene2Ref = useRef<boolean>(
    data.nodes.length > 0 ||
      scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 0) ||
      scenes.length > 1 ||
      toSeedArtistsArray(seedArtists).length > 0
  );
  const prevAutoTeaseProjectIdRef = useRef<string | undefined>(projectId);
  const libraryOpenInitialSeedCountRef = useRef<number>(0);
  const suppressNextAutoExpandRef = useRef<boolean>(false);

  useEffect(() => {
    const projectChanged = projectId !== prevAutoTeaseProjectIdRef.current;
    prevAutoTeaseProjectIdRef.current = projectId;
    const anyMapped = data.nodes.length > 0 || scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 0);
    const hasRoots =
      toSeedArtistsArray(seedArtists).length > 0 ||
      scenes.some(s => toSeedArtistsArray(s.seedArtists).length > 0);
    if (projectChanged) {
      hasAutoTeasedScene2Ref.current = Boolean(anyMapped || scenes.length > 1 || hasRoots);
      return;
    }
    if (!anyMapped && scenes.length === 1 && !hasRoots) {
      hasAutoTeasedScene2Ref.current = false;
      return;
    }
    if (anyMapped || scenes.length > 1) {
      hasAutoTeasedScene2Ref.current = true;
    }
  }, [projectId, data.nodes.length, scenes, seedArtists]);

  const maybeAutoTeaseScene2 = useCallback((prevCount: number, nextCount: number): boolean => {
    const hasAnyMapped = data.nodes.length > 0 || scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 0);
    if (
      isGuest ||
      !onAddScene ||
      hasAnyMapped ||
      scenes.length > 1 ||
      hasAutoTeasedScene2Ref.current ||
      prevCount !== 0 ||
      nextCount !== 1
    ) {
      return false;
    }
    hasAutoTeasedScene2Ref.current = true;
    pendingExplicitAddSceneFocusRef.current = false;
    onAddScene();
    artistInputRef.current?.blur();
    return true;
  }, [isGuest, onAddScene, data.nodes.length, scenes]);

  const handlePostRootCommit = useCallback((prevCount: number, nextCount: number): boolean => {
    const didAutoTease = maybeAutoTeaseScene2(prevCount, nextCount);
    if (!didAutoTease && prevCount === 0 && nextCount >= 1) {
      suppressNextAutoExpandRef.current = true;
      setExpandedSceneId(null);
      artistInputRef.current?.blur();
    }
    return didAutoTease;
  }, [maybeAutoTeaseScene2]);

  const openLibraryDialog = useCallback(() => {
    libraryOpenInitialSeedCountRef.current = selectedSeedArtists.filter(a => a.enabled).length;
    setIsLibraryDialogOpen(true);
  }, [selectedSeedArtists]);

  useEffect(() => {
    if (!expandedSceneId) {
      setOverflowVisibleSceneId(null);
      return;
    }
    const timer = setTimeout(() => {
      setOverflowVisibleSceneId(expandedSceneId);
    }, 210);
    return () => clearTimeout(timer);
  }, [expandedSceneId]);

  useEffect(() => {
    if (!activeSceneMenuId) return;
    const handleClose = () => setActiveSceneMenuId(null);
    window.addEventListener('resize', handleClose);
    window.addEventListener('scroll', handleClose, true);
    return () => {
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('scroll', handleClose, true);
    };
  }, [activeSceneMenuId]);
  const [pendingUpdateSeed, setPendingUpdateSeed] = useState('');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [isExpectingUpload, setIsExpectingUpload] = useState(false);
  const [leftPanelWidth, setLeftPanelWidth] = useState(() =>
    isLeftPanelCollapsed ? COLLAPSED_WIDTH : DEFAULT_LEFT_PANEL_WIDTH
  );
  const [rightPanelWidth, setRightPanelWidth] = useState(() =>
    isDetailsPanelCollapsed ? COLLAPSED_WIDTH : DEFAULT_RIGHT_PANEL_WIDTH
  );
  const leftPanelPreCollapseWidth = useRef(DEFAULT_LEFT_PANEL_WIDTH);
  const rightPanelPreCollapseWidth = useRef(DEFAULT_RIGHT_PANEL_WIDTH);
  const resizingPanelRef = useRef<'left' | 'right' | null>(null);
  const startXRef = useRef<number>(0);
  const startWidthRef = useRef<number>(0);

  const [activeFilters, setActiveFilters] = useState<Record<FilterKeys, boolean>>({
      genre: true,
      label: true,
      country: true, 
      founded: true, 
      seed: true,
      recommended: true,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [dimmedSceneIds, setDimmedSceneIds] = useState<string[]>([]);
  const dimmedSceneIdSet = useMemo(() => new Set(dimmedSceneIds), [dimmedSceneIds]);
  const [dimmedDuplicateSceneIds, setDimmedDuplicateSceneIds] = useState<string[]>([]);
  const dimmedDuplicateSceneIdSet = useMemo(() => new Set(dimmedDuplicateSceneIds), [dimmedDuplicateSceneIds]);

  const sceneDuplicateMap = useMemo(
    () => computeSceneDuplicateNodeMap(data?.nodes || [], data?.links || []),
    [data?.nodes, data?.links]
  );
  const liveDuplicateState = useMemo(
    () => computeLiveSceneDuplicateState(data?.nodes || [], data?.links || [], dimmedSceneIds, dimmedDuplicateSceneIds),
    [data?.nodes, data?.links, dimmedSceneIds, dimmedDuplicateSceneIds]
  );
  const sceneDuplicateCounts = liveDuplicateState.displayDuplicateCounts;
  const rootsCompositeDuplicateMap = useMemo(() => buildCompositeSceneDuplicateMap(scenes), [scenes]);

  const boardIdentityKey = useMemo(
    () => projectId || `share::${projectName}::${scenes.map(s => s.seedArtists || '').join('|')}`,
    [projectId, projectName, scenes]
  );

  const prevBoardIdentityKeyRef = useRef<string>(boardIdentityKey);
  const autoInitializedCrossoverKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const isBoardSwitch = prevBoardIdentityKeyRef.current !== boardIdentityKey;
    if (isBoardSwitch) {
      prevBoardIdentityKeyRef.current = boardIdentityKey;
      autoInitializedCrossoverKeysRef.current = new Set();
    }

    const curatedIds = new Set(
      scenes
        .filter(s => (s.graphData?.nodes?.length ?? 0) > 0)
        .map((s, i) => s.sceneId || s.id || `scene-${i + 1}`)
    );

    autoInitializedCrossoverKeysRef.current.forEach((key) => {
      if (!curatedIds.has(key)) {
        autoInitializedCrossoverKeysRef.current.delete(key);
      }
    });

    const defaultCrossoverKeys = computeDefaultDimmedCrossoverSceneIds(scenes, sceneDuplicateMap);
    const newlyArrivedCrossoverKeys = defaultCrossoverKeys.filter(
      (key) => !autoInitializedCrossoverKeysRef.current.has(key)
    );
    newlyArrivedCrossoverKeys.forEach((key) => {
      autoInitializedCrossoverKeysRef.current.add(key);
    });

    setDimmedSceneIds(prev => {
      if (isBoardSwitch) return prev.length === 0 ? prev : [];
      if (prev.length === 0) return prev;
      if (curatedIds.size < 2) return [];
      const filtered = prev.filter(id => curatedIds.has(id));
      if (filtered.length >= curatedIds.size) return [];
      return filtered.length === prev.length ? prev : filtered;
    });

    setDimmedDuplicateSceneIds(prev => {
      const base = isBoardSwitch
        ? []
        : curatedIds.size < 2
          ? []
          : prev.filter(id => curatedIds.has(id));
      if (newlyArrivedCrossoverKeys.length === 0) {
        if (isBoardSwitch) return prev.length === 0 ? prev : [];
        return base.length === prev.length ? prev : base;
      }
      const nextSet = new Set(base);
      newlyArrivedCrossoverKeys.forEach((key) => nextSet.add(key));
      const next = Array.from(nextSet);
      if (!isBoardSwitch && next.length === prev.length && next.every((id, idx) => id === prev[idx])) {
        return prev;
      }
      return next;
    });
  }, [boardIdentityKey, scenes, sceneDuplicateMap]);

  const toggleDimScene = useCallback((targetSceneKey: string) => {
    const curatedKeys = scenes
      .filter(s => (s.graphData?.nodes?.length ?? 0) > 0)
      .map((s, i) => s.sceneId || s.id || `scene-${i + 1}`);
    if (curatedKeys.length < 2 || !curatedKeys.includes(targetSceneKey)) return;
    setDimmedSceneIds(prev => {
      if (prev.includes(targetSceneKey)) {
        return prev.filter(id => id !== targetSceneKey);
      }
      const visibleCount = curatedKeys.filter(k => !prev.includes(k)).length;
      if (visibleCount <= 1) return prev;
      return [...prev, targetSceneKey];
    });
  }, [scenes]);

  const toggleDimDuplicates = useCallback((targetSceneKey: string) => {
    const curatedKeys = scenes
      .filter(s => (s.graphData?.nodes?.length ?? 0) > 0)
      .map((s, i) => s.sceneId || s.id || `scene-${i + 1}`);
    if (curatedKeys.length < 2 || !curatedKeys.includes(targetSceneKey)) return;
    setDimmedDuplicateSceneIds(prev => {
      if (prev.includes(targetSceneKey)) {
        return prev.filter(id => id !== targetSceneKey);
      }
      if (dimmedSceneIdSet.has(targetSceneKey)) {
        return prev;
      }
      if ((liveDuplicateState.activeDuplicateCounts[targetSceneKey] ?? 0) <= 0) {
        return prev;
      }
      return [...prev, targetSceneKey];
    });
  }, [scenes, dimmedSceneIdSet, liveDuplicateState]);

  const [readNodeIds, setReadNodeIds] = useState<Set<string>>(new Set());

  // --- WAKE LOCK LOGIC ---
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    console.log('Current Auth User:', user);
    // Explicitly as requested:
    // @ts-ignore
    import('../services/firebase').then(({ auth }) => {
        console.log('Current Auth User (direct from auth):', auth.currentUser);
    });
  }, []);

  const requestWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLockRef.current = await navigator.wakeLock.request('screen');
    } catch (err: any) {
      if (err.name === 'NotAllowedError') {
        console.debug('Wake lock request was disallowed by permissions policy.');
      } else {
        console.error(`${err.name}, ${err.message}`);
      }
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      await wakeLockRef.current.release();
      wakeLockRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (isLoading) requestWakeLock();
    else releaseWakeLock();
    return () => { releaseWakeLock(); };
  }, [isLoading, requestWakeLock, releaseWakeLock]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && isLoading) requestWakeLock();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [isLoading, requestWakeLock]);

  // V45: Retain ROOTS tab on mobile when switching Scene pills (do not flip to spiderweb).

  useEffect(() => {
    if (isSmallScreen && mobileTabContainerRef.current) mobileTabContainerRef.current.scrollLeft = 0;
  }, [activeTab, isSmallScreen]);

  useEffect(() => {
    if (isSmallScreen && isMagazineViewOpen && activeTab !== 'details') {
      setActiveTab('details');
    }
  }, [isMagazineViewOpen, isSmallScreen, activeTab]);

  useEffect(() => {
    const handleSwitchToSpiderweb = () => {
      setIsLeftPanelCollapsed(true);
      if (isSmallScreen) {
        setActiveTab('spiderweb');
      }
    };
    window.addEventListener('switch-to-connections-tab', handleSwitchToSpiderweb);
    return () => window.removeEventListener('switch-to-connections-tab', handleSwitchToSpiderweb);
  }, [isSmallScreen]);



  // Local state for guest onboarding
  const [localOnboarding, setLocalOnboarding] = useState<{ [key: string]: boolean }>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('zcene_onboarding_progress');
        return stored ? JSON.parse(stored) : {};
      } catch (e) {
        console.error(e);
      }
    }
    return {};
  });

  const isShareIdActive = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const path = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    return path.startsWith('/z/') || path.startsWith('/project/') || params.has('shareId') || params.has('id');
  }, []);

  const onboardingProgress = useMemo(() => {
    if (user) {
      return profile?.onboardingProgress || {};
    }
    return localOnboarding;
  }, [user, profile?.onboardingProgress, localOnboarding]);

  const [visibleTooltips, setVisibleTooltips] = useState<{ [key: string]: boolean }>({
    step1: false,
    step2: false,
    step3: false,
    step4: false,
    step5: false,
    step6: false,
  });

  const visibleStep5Ref = useRef<boolean>(false);
  visibleStep5Ref.current = Boolean(visibleTooltips.step5);

  const applyOnboardingPatch = useCallback((patch: Record<string, boolean>) => {
    const merged: OnboardingProgress = { ...onboardingProgress, ...patch };
    const next: OnboardingProgress = evaluateOnboardingStatus(merged).isComplete
      ? { ...merged, everCompleted: true }
      : merged;
    if (user) {
      onUpdateProfile({ onboardingProgress: next });
    } else {
      setLocalOnboarding(next);
      try {
        localStorage.setItem('zcene_onboarding_progress', JSON.stringify(next));
      } catch (e) {
        console.error(e);
      }
    }
    setVisibleTooltips(prev => {
      const updated = { ...prev };
      Object.entries(patch).forEach(([key, value]) => {
        if (value) updated[key] = false;
      });
      return updated;
    });
  }, [onboardingProgress, user, onUpdateProfile]);

  const updateOnboarding = useCallback((step: string) => {
    if (step === 'step5') {
      applyOnboardingPatch(
        onboardingProgress.step6 === true
          ? { step5: true }
          : { step5: true, step6: false }
      );
      return;
    }
    applyOnboardingPatch({ [step]: true });
  }, [onboardingProgress.step6, applyOnboardingPatch]);

  const handleMagazineViewToggleInternal = useCallback((isOpen: boolean) => {
    if (isOpen && (!onboardingProgress.step5 || onboardingProgress.step6 === false)) {
      applyOnboardingPatch({ step5: true, step6: true });
    }
    if (!isOpen) {
      setPendingZineSectionAnchor(null);
    }
    onUpdateIsMagazineViewOpen(isOpen);
  }, [onboardingProgress.step5, onboardingProgress.step6, applyOnboardingPatch, onUpdateIsMagazineViewOpen]);

  const handleOpenZineToSection = useCallback((sceneKey: string) => {
    setPendingZineSectionAnchor({ sceneKey, timestamp: Date.now() });
    if (!isMagazineViewOpen) {
      handleMagazineViewToggleInternal(true);
    }
  }, [isMagazineViewOpen, handleMagazineViewToggleInternal]);

  useEffect(() => {
    if (!isActive) {
      setIsSeedDropdownOpen(false);
      setActiveSceneMenuId(null);
    }
  }, [isActive]);

  const handleRestartWalkthrough = useCallback(() => {
    const resetProgress = buildRestartOnboardingProgress(onboardingProgress);
    if (user) {
      onUpdateProfile({ onboardingProgress: resetProgress });
    } else {
      setLocalOnboarding(resetProgress);
      try {
        if (resetProgress.everCompleted) {
          localStorage.setItem('zcene_onboarding_progress', JSON.stringify(resetProgress));
        } else {
          localStorage.removeItem('zcene_onboarding_progress');
        }
      } catch (e) {
        console.error(e);
      }
    }
    // Clear read/visited node IDs
    setReadNodeIds(new Set());
    // Clear selection
    onNodeClick(null);
    // Reset tabs and collapse panels
    setActiveTab('artists');
    onUpdateIsMagazineViewOpen(false);
    hasUserManuallyCollapsedDetailsRef.current = false;
    setIsDetailsPanelCollapsed(true);
    setIsLeftPanelCollapsed(false);
    
    // Show a toast to notify user

  }, [user, onboardingProgress, onUpdateProfile, onNodeClick, onUpdateIsMagazineViewOpen, onShowToast]);

  useEffect(() => {
    if (!isActive || isMagazineViewOpen || Boolean(isHydrating)) {
        setVisibleTooltips({ step1: false, step2: false, step3: false, step4: false, step5: false, step6: false });
        return;
    }
    const isGraphVisible = isSmallScreen ? activeTab === 'spiderweb' : true;
    const isArtistsVisible = isSmallScreen ? activeTab === 'artists' : true;
    const isDetailsVisibleInEffect = isSmallScreen ? activeTab === 'details' : !isDetailsPanelCollapsed;
    const hasData = data.nodes.length > 0;
    const newVisibleTooltips = { step1: false, step2: false, step3: false, step4: false, step5: false, step6: false };
    const isStep6Eligible =
      onboardingProgress.step5 === true &&
      onboardingProgress.step6 === false &&
      isDetailsVisibleInEffect &&
      isZineButtonMounted &&
      (!isSmallScreen || isMobileDetailsTabSettled);
    
    if (isShareIdActive) {
        // Guest/Share onboarding: restrict to step3, step5, step6 (3-step tour)
        if (hasData && !isLoading) {
            if (!onboardingProgress.step3 && isGraphVisible) {
                newVisibleTooltips.step3 = true;
            } else if (!onboardingProgress.step5 && selectedNode && (!isSmallScreen || activeTab === 'spiderweb')) {
                newVisibleTooltips.step5 = true;
            } else if (isStep6Eligible) {
                newVisibleTooltips.step6 = true;
            }
        }
    } else {
        // Regular onboarding
        const hasAnyPendingSeed =
          selectedSeedArtists.some(a => a.enabled) ||
          scenes.some(s => toSeedArtistsArray(s.seedArtists).length > 0);
        if (!onboardingProgress.step1) {
            if (isArtistsVisible) newVisibleTooltips.step1 = true;
        } else if (hasAnyPendingSeed && !onboardingProgress.step2 && !isLoading && !hasData) {
            if (isArtistsVisible) newVisibleTooltips.step2 = true;
        } else if (hasData && !isLoading) {
            if (!onboardingProgress.step3 && isGraphVisible) newVisibleTooltips.step3 = true;
            else if (!onboardingProgress.step5 && selectedNode && (!isSmallScreen || activeTab === 'spiderweb')) newVisibleTooltips.step5 = true;
            else if (isStep6Eligible) newVisibleTooltips.step6 = true;
        }
    }
    setVisibleTooltips(newVisibleTooltips);
  }, [isActive, isMagazineViewOpen, isHydrating, data.nodes.length, onboardingProgress, isSmallScreen, activeTab, isDetailsPanelCollapsed, isLoading, selectedNode, selectedSeedArtists, scenes, isShareIdActive, isZineButtonMounted, isMobileDetailsTabSettled]);

  useEffect(() => {
    if (isExpectingUpload && libraryArtists.length > 0) {
        openLibraryDialog();
        setIsExpectingUpload(false);
    }
  }, [libraryArtists, isExpectingUpload]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(min-width: 768px)');
    const updateScreenSize = () => setIsSmallScreen(!mediaQuery.matches);
    updateScreenSize();
    mediaQuery.addEventListener('change', updateScreenSize);
    window.addEventListener('resize', updateScreenSize);
    return () => {
        mediaQuery.removeEventListener('change', updateScreenSize);
        window.removeEventListener('resize', updateScreenSize);
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const path = window.location.pathname;
    if (path.startsWith('/z/') || path.startsWith('/project/') || params.has('shareId') || params.has('id')) {
      setActiveTab('spiderweb');
    }
  }, []);

  // Close seed autocomplete dropdown on outside click (portal-aware)
  useEffect(() => {
    if (!isSeedDropdownOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as globalThis.Node;
      const inInput = seedInputContainerRef.current?.contains(target);
      const inPortal = seedDropdownPortalRef.current?.contains(target);
      if (!inInput && !inPortal) {
        setIsSeedDropdownOpen(false);
        setHighlightedSeedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isSeedDropdownOpen]);

  // Compute viewport-aware portal position for #seed-autocomplete-list (auto flip-up near pinned CTA footer)
  useEffect(() => {
    if (!isSeedDropdownOpen || searchTerm.trim().length < 2) {
      setSeedDropdownStyle(null);
      return;
    }
    const updatePosition = () => {
      const el = seedInputContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
      const spaceBelow = viewportH - rect.bottom;
      const shouldFlipUp = spaceBelow < 240 && rect.top > 240;
      setSeedDropdownStyle({
        position: 'fixed',
        left: `${Math.max(8, rect.left)}px`,
        width: `${Math.max(rect.width, 240)}px`,
        ...(shouldFlipUp
          ? { bottom: `${Math.max(8, viewportH - rect.top + 4)}px` }
          : { top: `${rect.bottom + 4}px` }),
        zIndex: 90,
      });
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isSeedDropdownOpen, searchTerm, expandedSceneId, activeSceneId]);

  useEffect(() => {
    if (isLeftPanelCollapsed) {
        if (leftPanelWidth > COLLAPSED_WIDTH) leftPanelPreCollapseWidth.current = leftPanelWidth;
        setLeftPanelWidth(COLLAPSED_WIDTH);
    } else setLeftPanelWidth(leftPanelPreCollapseWidth.current);
  }, [isLeftPanelCollapsed]);

  useEffect(() => {
    if (isDetailsPanelCollapsed) {
        if (rightPanelWidth > COLLAPSED_WIDTH) rightPanelPreCollapseWidth.current = rightPanelWidth;
        setRightPanelWidth(COLLAPSED_WIDTH);
    } else setRightPanelWidth(rightPanelPreCollapseWidth.current);
  }, [isDetailsPanelCollapsed]);

  const handleNodeClickInternal = useCallback((node: Node | null, forceActionState = false) => {
    if (node && node.type !== 'artist' && node.type !== 'label') {
      analyticsService.track('Node Clicked', { node_id: node.id, node_type: node.type });
      return;
    }
    onNodeClick(node, forceActionState);
    if (node) {
      analyticsService.track('Node Clicked', { node_id: node?.id, node_type: node?.type });
      
      const isEntityNode = node.type === 'artist' || node.type === 'label';
      
      if (isEntityNode) {
        if (!isSmallScreen) {
          if (visibleStep5Ref.current && !onboardingProgress.step5) {
            updateOnboarding('step5');
          }
          setIsLeftPanelCollapsed(true);
          hasUserManuallyCollapsedDetailsRef.current = false;
          setIsDetailsPanelCollapsed(false);
        } else {
          if (!onboardingProgress.step5) {
            updateOnboarding('step5');
          }
          setActiveTab('details');
        }
      }
    }
  }, [onNodeClick, isSmallScreen, onboardingProgress.step5, updateOnboarding]);

  const handleMobileBannerStep = useCallback((node: Node) => {
    onNodeClick(node, true, { trackDeepCutOpen: false });
  }, [onNodeClick]);

  const handleCollapsedStepNode = useCallback((node: Node) => {
    suppressDetailsAutoExpandRef.current = true;
    onNodeClick(node, true, { trackDeepCutOpen: false });
  }, [onNodeClick]);

  const isDetailsVisible = useMemo(() => isSmallScreen ? activeTab === 'details' : !isDetailsPanelCollapsed, [isSmallScreen, activeTab, isDetailsPanelCollapsed]);



  useEffect(() => {
    if (isLoading && isDetailsPanelCollapsed) {
      setIsDetailsPanelCollapsed(false);
    }
  }, [isLoading]);

  useEffect(() => {
    if (selectedNode && (selectedNode.type === 'artist' || selectedNode.type === 'label') && isDetailsVisible) {
        setReadNodeIds(prev => {
            const normalizedId = selectedNode.id.trim().toLowerCase();
            if (prev.has(normalizedId)) return prev;
            const next = new Set(prev);
            next.add(normalizedId);
            return next;
        });
    }
  }, [selectedNode, isDetailsVisible]);

  useEffect(() => {
    const currentNodeId = selectedNode?.id ?? null;
    if (suppressDetailsAutoExpandRef.current) {
      suppressDetailsAutoExpandRef.current = false;
      prevAutoExpandNodeIdRef.current = currentNodeId;
      return;
    }
    if (selectedNode && (selectedNode.type === 'artist' || selectedNode.type === 'label') && isDetailsPanelCollapsed) {
      const isSameNodeUpdate = prevAutoExpandNodeIdRef.current === currentNodeId;
      if (hasUserManuallyCollapsedDetailsRef.current && (isPassiveSelection || isSameNodeUpdate)) {
        prevAutoExpandNodeIdRef.current = currentNodeId;
        return;
      }
      hasUserManuallyCollapsedDetailsRef.current = false;
      setIsDetailsPanelCollapsed(false);
    }
    prevAutoExpandNodeIdRef.current = currentNodeId;
  }, [selectedNode]);

  useEffect(() => {
    if (isMagazineViewOpen && isDetailsPanelCollapsed) {
      hasUserManuallyCollapsedDetailsRef.current = false;
      setIsDetailsPanelCollapsed(false);
    }
  }, [isMagazineViewOpen, isDetailsPanelCollapsed]);

  useEffect(() => {
    if (isMagazineViewOpen && activeNodes.length > 0) {
      setReadNodeIds(prev => {
        const next = new Set(prev);
        let changed = false;
        activeNodes.forEach(node => {
          const id = node.id.trim().toLowerCase();
          if (!next.has(id)) {
            next.add(id);
            changed = true;
          }
        });
        return changed ? next : prev;
      });
    }
  }, [isMagazineViewOpen, activeNodes]);

  const { uniqueGenres, artistGenreMap } = useMemo(() => {
    const sourceGraph = baseGraph && baseGraph.nodes.length > 0 ? baseGraph : data;
    if (!sourceGraph) return { uniqueGenres: [], artistGenreMap: new Map() };
    const genres = new Set<string>();
    const map = new Map<string, Set<string>>();
    const artistNodes = new Map(sourceGraph.nodes.filter(n => n.type === 'artist').map(n => [n.id, n]));
    const genreNodes = new Map(sourceGraph.nodes.filter(n => n.type === 'genre').map(n => [n.id, n]));
    sourceGraph.links.forEach(link => {
        const sourceId = typeof link.source === 'string' ? link.source : (link.source as Node).id;
        const targetId = typeof link.target === 'string' ? link.target : (link.target as Node).id;
        let artistId: string | null = null;
        let genreId: string | null = null;
        if (artistNodes.has(sourceId) && genreNodes.has(targetId)) { artistId = sourceId; genreId = targetId; }
        else if (artistNodes.has(targetId) && genreNodes.has(sourceId)) { artistId = targetId; genreId = sourceId; }
        if (artistId && genreId) {
            genres.add(genreId);
            if (!map.has(artistId)) map.set(artistId, new Set());
            map.get(artistId)!.add(genreId);
        }
    });
    return { uniqueGenres: Array.from(genres).sort(), artistGenreMap: map };
  }, [data, baseGraph]);

  const handleShareZcene = useCallback(async () => {
    if (isSharing || isSharingZcene || !onShareZcene) return;
    
    const baseUrl = window.location.origin + window.location.pathname;
    analyticsService.track('Share Initiated', { type: 'global_zcene', seed_count: selectedSeedArtists.length });
    
    setIsSharing(true);
    try {
      await onShareZcene();
    } finally {
      setIsSharing(false);
    }
  }, [isSharing, isSharingZcene, onShareZcene, selectedSeedArtists, selectedNode]);

  const isOverLimit = selectedSeedArtists.length > MAX_SEED_ARTISTS;
  
  const activeScene = useMemo(
    () => scenes.find(s => (s.sceneId || s.id) === activeSceneId) || scenes[0] || null,
    [scenes, activeSceneId]
  );

  const activeSceneKeyResolved = activeScene?.sceneId || activeScene?.id || activeSceneId || 'scene-1';

  const isSceneCurated = useMemo(() => {
    return (activeScene?.graphData?.nodes?.length ?? 0) > 0;
  }, [activeScene?.graphData?.nodes?.length]);

  const baselineSeedArtists = useMemo(() => {
    if (!isSceneCurated) return '';
    if (activeScene?.curatedSeedArtists && activeScene.curatedSeedArtists.trim().length > 0) {
      return activeScene.curatedSeedArtists.trim();
    }

    // Guardrail 1 fallback: derive from root/seed artist nodes in activeScene.graphData.nodes
    const rootArtistNodes = (activeScene?.graphData?.nodes || []).filter(
      (n: any) => n && n.type === 'artist' && (Boolean(n.isSceneSeed || n.isSeed) || n.group === 0)
    );
    if (rootArtistNodes.length > 0) {
      const seenRoots = new Set<string>();
      const rootNames: string[] = [];
      for (const n of rootArtistNodes) {
        const name = String(n.label || stripSceneNamespace(n.canonicalId || n.id) || '').trim();
        const norm = normalizeArtistId(name);
        if (norm && !seenRoots.has(norm)) {
          seenRoots.add(norm);
          rootNames.push(name);
        }
      }
      return rootNames.join('::');
    }
    return activeScene?.seedArtists || seedArtists || '';
  }, [isSceneCurated, activeScene?.curatedSeedArtists, activeScene?.graphData?.nodes, activeScene?.seedArtists, seedArtists]);

  const isArtistPending = useMemo(() => {
    const currentEnabled = selectedSeedArtists
      .filter(a => a.enabled)
      .map(a => normalizeArtistMatchKey(a.name))
      .sort()
      .join('::');
    const baseline = baselineSeedArtists
      .split('::')
      .map(s => normalizeArtistMatchKey(s))
      .filter(Boolean)
      .sort()
      .join('::');
    const hasSearchTerm = searchTerm.trim().length > 0;

    const activeSceneDirty = !isSceneCurated
      ? (currentEnabled.length > 0 || hasSearchTerm)
      : ((currentEnabled !== baseline && currentEnabled.length > 0) || hasSearchTerm || areFiltersChanged);

    if (activeSceneDirty) return true;

    // Multi-Scene Upfront Batch Check: Is ANY other scene in scenes uncurated or dirty?
    if (scenes.length > 1) {
      return scenes.some(s => {
        const sId = s.sceneId || s.id;
        if (sId === activeSceneId) return false;
        const isCurated = isSceneCuratedOrCompleted(s);
        if (!isCurated) {
          return (s.seedArtists || '').trim().length > 0;
        }
        const curSeeds = (s.seedArtists || '').split('::').map(normalizeArtistMatchKey).filter(Boolean).sort().join('::');
        const baseSeeds = (s.curatedSeedArtists || '').split('::').map(normalizeArtistMatchKey).filter(Boolean).sort().join('::');
        return curSeeds !== baseSeeds && curSeeds.length > 0;
      });
    }

    return false;
  }, [selectedSeedArtists, baselineSeedArtists, isSceneCurated, searchTerm, areFiltersChanged, scenes, activeSceneId]);

  const memoizedLibraryArtists = useMemo(() => libraryArtists.map(a => a.name), [libraryArtists]);
  const memoizedSeedArtists = useMemo(() => selectedSeedArtists.filter(a => a.enabled).map(a => a.name), [selectedSeedArtists]);
  const memoizedAllSeedArtists = useMemo(() => selectedSeedArtists.map(a => a.name), [selectedSeedArtists]);

  // My Stack Action State logic: Action if stack size has grown since last visit to dialog
  const isStackNew = useMemo(() => stackCount > lastViewedStackCount, [stackCount, lastViewedStackCount]);
  const unreadDetailsCount = useMemo(() => activeNodes.filter(n => !readNodeIds.has(n.id.trim().toLowerCase())).length, [activeNodes, readNodeIds]);
  const artistIndicatorStyles = useMemo(() => isArtistPending ? 'bg-zinc-900 text-white border-white/20' : 'bg-zinc-800 text-zinc-500 border-zinc-700', [isArtistPending]);
  
  const isFirstGeneration = useMemo(() => data.nodes.length === 0, [data.nodes.length]);
  
  // V45.1 Upfront Multi-Scene: Allow adding up to 5 scenes upfront if every scene has at least 1 committed seed pill
  const hasSceneWithoutSeeds = useMemo(() => {
    // Check active scene live committed pills only (selectedSeedArtists, matching App.tsx handleAddScene 1:1)
    const activeSeedCount = selectedSeedArtists.filter(a => a.enabled).length;
    if (activeSeedCount === 0) return true;

    // Check all other scenes in scenes
    if (scenes.length > 0) {
      return scenes.some(s => {
        const sId = s.sceneId || s.id;
        if (sId === activeSceneId) return false;
        const sSeedCount = (s.seedArtists || '').split('::').map(a => a.trim()).filter(Boolean).length;
        return sSeedCount === 0;
      });
    }
    return false;
  }, [selectedSeedArtists, scenes, activeSceneId]);

  const isAddSceneDisabled = useMemo(() => {
    return isLoading || Boolean(isHydrating) || scenes.length >= MAX_SCENES_PER_PROJECT || hasSceneWithoutSeeds;
  }, [isLoading, isHydrating, scenes.length, hasSceneWithoutSeeds]);

  const addSceneTooltip = useMemo(() => {
    if (scenes.length >= MAX_SCENES_PER_PROJECT) {
      return "Maximum of 5 scenes reached for this Zcene";
    }
    if (hasSceneWithoutSeeds) {
      return "Add at least one root artist to each scene before adding another scene";
    }
    return "Add a new Scene cluster to this Zcene board";
  }, [scenes.length, hasSceneWithoutSeeds]);

  // Step 1: Button wording and Overwrite Intercept gate. Once ANY scene across the project is mapped on canvas,
  // the button wording becomes "Update Zcene" (or "Add & Update Zcene" / "Verifying...").
  // Curating any scene (whether updating an existing scene or adding a new scene to the project)
  // prompts the user with the Update Zcene modal to either fork ("Save as New Zcene") or modify the current project ("Overwrite Existing").
  const hasAnyMappedScene = useMemo(() => {
    return data.nodes.length > 0 || scenes.some(s => (s.graphData?.nodes?.length ?? 0) > 0);
  }, [data.nodes.length, scenes]);

  const hasExistingProjectGraph = useMemo(
    () => hasAnyMappedScene,
    [hasAnyMappedScene]
  );

  const handleApplyChanges = () => {
    if (!user) {
      onLogin();
      return;
    }
    let currentArtists = [...selectedSeedArtists];
    
    // Implicit Add: If there's text in the search term, add it first
    if (searchTerm.trim()) {
      const newArtists = searchTerm.split(';').map(a => a.trim()).filter(Boolean);
      if (newArtists.length > 0) {
        const uniqueNew = newArtists.filter(name => !currentArtists.some(s => normalizeArtistMatchKey(s.name) === normalizeArtistMatchKey(name)));
        
        if (currentArtists.length + uniqueNew.length > MAX_SEED_ARTISTS) {
          setShowLimitDialog(true);
          return;
        }

        const artistsToAdd = newArtists.map(artistName => {
          const libraryMatch = libraryArtists.find(a => normalizeArtistMatchKey(a.name) === normalizeArtistMatchKey(artistName));
          return libraryMatch ? libraryMatch.name : artistName;
        }).filter(name => !currentArtists.some(a => normalizeArtistMatchKey(a.name) === normalizeArtistMatchKey(name)));

        const newBatch = artistsToAdd.map(name => ({ name, enabled: true }));
        currentArtists = [...currentArtists, ...newBatch];
        
        // Update state so UI reflects addition
        setSelectedSeedArtists(currentArtists);
        notifySeedArtistsChange(currentArtists);
        setSearchTerm('');
        if (!onboardingProgress.step1) updateOnboarding('step1');
      }
    }

    const enabledArtists = currentArtists.filter(a => a.enabled).map(a => a.name);
    if (isOverLimit) return;
    const hasOtherPendingScenes =
      enabledArtists.length === 0 &&
      scenes.length > 1 &&
      scenes.some(s => {
        const sId = s.sceneId || s.id;
        if (sId === activeSceneId) return false;
        const isCurated = isSceneCuratedOrCompleted(s);
        if (!isCurated) {
          return (s.seedArtists || '').trim().length > 0;
        }
        const curSeeds = (s.seedArtists || '').split('::').map(normalizeArtistMatchKey).filter(Boolean).sort().join('::');
        const baseSeeds = (s.curatedSeedArtists || '').split('::').map(normalizeArtistMatchKey).filter(Boolean).sort().join('::');
        return curSeeds !== baseSeeds && curSeeds.length > 0;
      });
    if (enabledArtists.length === 0 && !hasOtherPendingScenes) return;

    const newSeed = enabledArtists.join('::');
    
    if (hasExistingProjectGraph) {
      setPendingUpdateSeed(newSeed);
      setConfirmOverwrite(false);
      setIsUpdateModalOpen(true);
      return;
    }

    onRegenerate(newSeed);
    if (!onboardingProgress.step2) updateOnboarding('step2');
  };
  
  const handleAddFromSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const newArtists = searchTerm.split(';').map(a => a.trim()).filter(Boolean);
    if (newArtists.length > 0) {
      const uniqueNew = newArtists.filter(name => !selectedSeedArtists.some(s => normalizeArtistMatchKey(s.name) === normalizeArtistMatchKey(name)));
      if (selectedSeedArtists.length + uniqueNew.length > MAX_SEED_ARTISTS) { setShowLimitDialog(true); return; }
      const existingNorms = new Set(selectedSeedArtists.map(a => normalizeArtistMatchKey(a.name)));
      const artistsToAdd = newArtists.map(artistName => {
        const libraryMatch = libraryArtists.find(a => normalizeArtistMatchKey(a.name) === normalizeArtistMatchKey(artistName));
        return libraryMatch ? libraryMatch.name : artistName;
      }).filter(name => !existingNorms.has(normalizeArtistMatchKey(name)));
      const prevEnabledCount = selectedSeedArtists.filter(a => a.enabled).length;
      const next = [...selectedSeedArtists, ...artistsToAdd.map(name => ({ name, enabled: true }))];
      setSelectedSeedArtists(next);
      notifySeedArtistsChange(next);
      const didAutoTease = handlePostRootCommit(prevEnabledCount, next.filter(a => a.enabled).length);
      setSearchTerm('');
      setIsSeedDropdownOpen(false);
      setHighlightedSeedIndex(-1);
      if (!onboardingProgress.step1) updateOnboarding('step1');
      if (didAutoTease) {
        artistInputRef.current?.blur();
      }
    }
  };

  const [globalSuggestions, setGlobalSuggestions] = useState<GlobalArtistSuggestion[]>([]);
  const [isSearchingGlobal, setIsSearchingGlobal] = useState(false);
  const [staticSuggestions, setStaticSuggestions] = useState<string[]>([]);

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 2) {
      setStaticSuggestions([]);
      return;
    }

    let isCancelled = false;
    searchStaticArtistCatalog(trimmed)
      .then(results => {
        if (!isCancelled) {
          setStaticSuggestions(results);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setStaticSuggestions([]);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [searchTerm]);

  useEffect(() => {
    const trimmed = searchTerm.trim();
    if (trimmed.length < 2) {
      setGlobalSuggestions([]);
      setIsSearchingGlobal(false);
      return;
    }

    setIsSearchingGlobal(true);
    let isCancelled = false;

    const timer = setTimeout(async () => {
      try {
        const results = await searchGlobalArtistSuggestions(trimmed);
        if (!isCancelled) {
          setGlobalSuggestions(results);
          setIsSearchingGlobal(false);
        }
      } catch (err) {
        if (!isCancelled) {
          setGlobalSuggestions([]);
          setIsSearchingGlobal(false);
        }
      }
    }, 200);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [searchTerm]);

  type UnifiedArtistSuggestion = {
    key: string;
    name: string;
    isInLibrary: boolean;
  };

  // V49.13: single unified, relevance-ranked list merging Library, Global Archive, and Static Catalog suggestions
  const unifiedArtistSuggestions = useMemo<UnifiedArtistSuggestion[]>(() => {
    const query = searchTerm.trim();
    if (!query) return [];

    const toCanonicalKey = (raw: string) => getCanonicalArtistSuggestionKey(stripCountrySlug(raw));
    const selectedKeys = new Set(selectedSeedArtists.map(s => toCanonicalKey(s.name)).filter(Boolean));
    const byCanonicalKey = new Map<string, UnifiedArtistSuggestion>();

    const mergeSuggestion = (displayName: string, isInLibrary: boolean) => {
      const trimmed = displayName.trim();
      if (!trimmed) return;
      const canonicalKey = toCanonicalKey(trimmed);
      if (!canonicalKey || selectedKeys.has(canonicalKey)) return;
      const existing = byCanonicalKey.get(canonicalKey);
      if (!existing) {
        byCanonicalKey.set(canonicalKey, { key: canonicalKey, name: trimmed, isInLibrary });
      } else {
        if (isInLibrary && !existing.isInLibrary) {
          existing.isInLibrary = true;
        }
        // When a canonical collision occurs and the incoming name carries dotted initialism
        // punctuation while the existing name does not (e.g. "REM" vs "R.E.M."), upgrade the
        // display name while preserving isInLibrary.
        if (!hasDottedInitialism(existing.name) && hasDottedInitialism(trimmed)) {
          existing.name = trimmed;
        }
      }
    };

    // Merge Library first so duplicates preserve isInLibrary: true
    for (const artist of libraryArtists || []) {
      if (!artist || !artist.name) continue;
      const cleanName = stripFeaturedArtistCredit(artist.name);
      if (cleanName) mergeSuggestion(cleanName, true);
    }

    // Merge Global Archive suggestions (upgrading dotted punctuation when applicable)
    for (const suggestion of globalSuggestions || []) {
      if (!suggestion || !suggestion.name) continue;
      mergeSuggestion(suggestion.name, false);
    }

    // Merge Static Wikidata Artist Directory hits (upgrading dotted punctuation when applicable)
    for (const name of staticSuggestions || []) {
      if (!name) continue;
      mergeSuggestion(name, false);
    }

    return rankArtistsByWordPrefix<UnifiedArtistSuggestion>(
      Array.from(byCanonicalKey.values()),
      searchTerm,
      item => item.name
    ).slice(0, 20);
  }, [libraryArtists, globalSuggestions, staticSuggestions, searchTerm, selectedSeedArtists]);

  type CombinedSuggestionItem =
    | { type: 'custom'; name: string }
    | { type: 'artist'; suggestion: UnifiedArtistSuggestion };

  // V49.13: pinned free-text "+ Add" row, hidden when the typed text exactly matches a suggestion or selected root
  const trimmedTypedArtist = searchTerm.trim();
  const canAddTypedArtist = useMemo(() => {
    if (!trimmedTypedArtist || trimmedTypedArtist.includes(';')) return false;
    const typedNorm = normalizeArtistMatchKey(trimmedTypedArtist);
    if (!typedNorm) return false;
    if (selectedSeedArtists.some(a => normalizeArtistMatchKey(a.name) === typedNorm)) return false;
    if (unifiedArtistSuggestions.some(item => normalizeArtistMatchKey(item.name) === typedNorm)) return false;
    return true;
  }, [trimmedTypedArtist, selectedSeedArtists, unifiedArtistSuggestions]);
  const customRowOffset = canAddTypedArtist ? 1 : 0;

  const combinedSuggestions: CombinedSuggestionItem[] = useMemo(() => {
    const items: CombinedSuggestionItem[] = [];
    if (canAddTypedArtist) {
      items.push({ type: 'custom', name: trimmedTypedArtist });
    }
    unifiedArtistSuggestions.forEach(suggestion => {
      items.push({ type: 'artist', suggestion });
    });
    return items;
  }, [canAddTypedArtist, trimmedTypedArtist, unifiedArtistSuggestions]);

  const handleSelectSeedArtist = (artistName: string) => {
    const normName = normalizeArtistMatchKey(artistName);
    const isAlreadySelected = selectedSeedArtists.some(a => normalizeArtistMatchKey(a.name) === normName);
    if (isAlreadySelected) {
      setSearchTerm('');
      setIsSeedDropdownOpen(false);
      setHighlightedSeedIndex(-1);
      return;
    }
    if (selectedSeedArtists.length >= MAX_SEED_ARTISTS) {
      setShowLimitDialog(true);
      return;
    }
    const prevEnabledCount = selectedSeedArtists.filter(a => a.enabled).length;
    const next = [...selectedSeedArtists, { name: artistName, enabled: true }];
    setSelectedSeedArtists(next);
    notifySeedArtistsChange(next);
    handlePostRootCommit(prevEnabledCount, next.filter(a => a.enabled).length);
    setSearchTerm('');
    setIsSeedDropdownOpen(false);
    setHighlightedSeedIndex(-1);
    if (!onboardingProgress.step1) updateOnboarding('step1');
    // Stop locking focus inside Add artist after selecting a root so the user's eye naturally moves to + Add Scene / Create Zcene
    artistInputRef.current?.blur();
  };

  const handleSeedInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isSeedDropdownOpen || searchTerm.trim().length < 2) return;

    if (e.key === 'ArrowDown') {
      if (combinedSuggestions.length === 0) return;
      e.preventDefault();
      setHighlightedSeedIndex(prev => 
        prev < combinedSuggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === 'ArrowUp') {
      if (combinedSuggestions.length === 0) return;
      e.preventDefault();
      setHighlightedSeedIndex(prev => 
        prev > 0 ? prev - 1 : combinedSuggestions.length - 1
      );
    } else if (e.key === 'Enter') {
      if (highlightedSeedIndex >= 0 && highlightedSeedIndex < combinedSuggestions.length) {
        e.preventDefault();
        e.stopPropagation();
        const item = combinedSuggestions[highlightedSeedIndex];
        handleSelectSeedArtist(item.type === 'custom' ? item.name : item.suggestion.name);
      }
      // If highlightedSeedIndex === -1, default form submission handleAddFromSearch handles custom seed
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsSeedDropdownOpen(false);
      setHighlightedSeedIndex(-1);
    }
  };

  const handleRemoveArtist = (artistToRemove: string) => {
    if (selectedNode && selectedNode.id === artistToRemove) onNodeClick(null);
    const next = selectedSeedArtists.filter(a => a.name !== artistToRemove);
    setSelectedSeedArtists(next);
    notifySeedArtistsChange(next);
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) { setIsExpectingUpload(true); onFileUpload(file); event.target.value = ''; }
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!resizingPanelRef.current) return;
    e.preventDefault();
    const dx = e.clientX - startXRef.current;
    if (resizingPanelRef.current === 'left') {
        const newWidth = startWidthRef.current + dx;
        const clampedWidth = Math.max(MIN_PANEL_WIDTH, Math.min(newWidth, MAX_PANEL_WIDTH));
        setLeftPanelWidth(clampedWidth);
        leftPanelPreCollapseWidth.current = clampedWidth;
    } else {
        const newWidth = startWidthRef.current - dx;
        const clampedWidth = Math.max(MIN_RIGHT_PANEL_WIDTH, Math.min(newWidth, MAX_PANEL_WIDTH));
        setRightPanelWidth(clampedWidth);
        rightPanelPreCollapseWidth.current = clampedWidth;
    }
  }, []);

  const handleMouseUp = useCallback(() => {
      resizingPanelRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
  }, [handleMouseMove]);

  const handleMouseDown = useCallback((panel: 'left' | 'right') => (e: React.MouseEvent) => {
      e.stopPropagation();
      resizingPanelRef.current = panel;
      startXRef.current = e.clientX;
      startWidthRef.current = panel === 'left' ? leftPanelWidth : rightPanelWidth;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
  }, [leftPanelWidth, rightPanelWidth, handleMouseMove, handleMouseUp]);

  useEffect(() => {
    return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [handleMouseMove, handleMouseUp]);

  const handleToggleLeftPanel = useCallback(() => {
    const isOpening = isLeftPanelCollapsed;
    if (isOpening && !isDetailsPanelCollapsed) {
        const totalWidth = window.innerWidth;
        const potentialCenterWidth = totalWidth - leftPanelPreCollapseWidth.current - rightPanelPreCollapseWidth.current - (16 * 4);
        if (potentialCenterWidth < MIN_GRAPH_WIDTH) {
            hasUserManuallyCollapsedDetailsRef.current = true;
            setIsDetailsPanelCollapsed(true);
        }
    }
    setIsLeftPanelCollapsed(prev => !prev);
  }, [isLeftPanelCollapsed, isDetailsPanelCollapsed]);

  const selectFirstUnread = useCallback(() => {
    if (isGuest) return;
    const firstUnread = activeNodes.find(n => !readNodeIds.has(n.id.trim().toLowerCase()));
    if (firstUnread) onNodeClick(firstUnread);
  }, [activeNodes, readNodeIds, onNodeClick, isGuest]);
  
  const toggleDetailsPanel = useCallback(() => {
    const isOpening = isDetailsPanelCollapsed;
    if (isOpening) {
        if (!onboardingProgress.step5) updateOnboarding('step5');
        if (!isLeftPanelCollapsed) {
            const totalWidth = window.innerWidth;
            const wouldBeCramped = (totalWidth - leftPanelWidth - rightPanelPreCollapseWidth.current - (16 * 4)) < MIN_GRAPH_WIDTH;
            if (wouldBeCramped) setIsLeftPanelCollapsed(true);
        }
    }
    hasUserManuallyCollapsedDetailsRef.current = !isOpening;
    setIsDetailsPanelCollapsed(prev => !prev);
  }, [isDetailsPanelCollapsed, isLeftPanelCollapsed, leftPanelWidth, onboardingProgress.step5, selectedNode, readNodeIds, selectFirstUnread]);

  const handleViewFromStack = useCallback((id: string) => {
    const node = data.nodes.find(n => n.id.toLowerCase() === id.toLowerCase());
    if (node) {
        onNodeClick(node);
        if (isSmallScreen) setActiveTab('details');
        else if (isDetailsPanelCollapsed) toggleDetailsPanel();
    } else {
        onShowToast(`"${id}" is not in your current map`);
    }
  }, [data.nodes, onNodeClick, isSmallScreen, isDetailsPanelCollapsed, toggleDetailsPanel, onShowToast]);

  const ConfirmDeleteModal = () => (
    <ModalBackdrop className="z-[120]" onClick={() => setShowConfirmDelete(false)}>
      <ModalContainer className="text-left">
        <ModalHeader>
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined text-red-400 !text-[18px] shrink-0">delete</span>
            <h3 className={MODAL_TITLE_CLASS}>Clear Library</h3>
          </div>
          <ModalCloseButton onClick={() => setShowConfirmDelete(false)} />
        </ModalHeader>

        <div className="p-4 sm:p-5 space-y-4 text-sm text-zinc-400">
          <p className="leading-relaxed">
            Remove all imported artists from your library? This cannot be undone.
          </p>
        </div>

        <ModalFooter>
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={() => setShowConfirmDelete(false)}
            className="!px-4"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            size="md"
            onClick={() => {
              onClearLibrary();
              setSelectedSeedArtists([]);
              notifySeedArtistsChange([]);
              setShowConfirmDelete(false);
              setIsLibraryDialogOpen(false);
            }}
          >
            Clear
          </Button>
        </ModalFooter>
      </ModalContainer>
    </ModalBackdrop>
  );

  // 1-frame scene-switch guard: on the synchronous frame where activeSceneId changes before
  // the sync effect refreshes selectedSeedArtists, read the incoming seedArtists prop so
  // board-wide root counts never momentarily blink across scene switches.
  const isSceneSwitchFrame = activeSceneId !== prevActiveSceneIdRef.current;

  const effectiveScenesForRootCount = useMemo(() => {
    const activeEnabledSeedString = isSceneSwitchFrame
      ? toSeedArtistsArray(seedArtists).join('::')
      : selectedSeedArtists
          .filter(a => a.enabled)
          .map(a => a.name.trim())
          .filter(Boolean)
          .join('::');

    if (scenes.length === 0) {
      return activeEnabledSeedString
        ? ([{ sceneIndex: 0, seedArtists: activeEnabledSeedString }] as ProjectScene[])
        : [];
    }

    return scenes.map((s, idx) => {
      const sKey = s.sceneId || s.id || `scene-${idx + 1}`;
      if (sKey === activeSceneKeyResolved) {
        return { ...s, seedArtists: activeEnabledSeedString };
      }
      return s;
    });
  }, [isSceneSwitchFrame, seedArtists, selectedSeedArtists, scenes, activeSceneKeyResolved]);

  const boardUniqueRootArtistsCount = useMemo(
    () => getAllProjectSeedArtistsList(effectiveScenesForRootCount).length,
    [effectiveScenesForRootCount]
  );

  const loadingSubtext =
    expectedCurationSpeed === 'instant'
      ? "Loading connections... Ready in a few seconds."
      : expectedCurationSpeed === 'partial'
      ? "Loading connections... Ready in 1–2 minutes."
      : expectedCurationSpeed === 'deep' || projectStatus === 'curating'
      ? "Mapping your Zcene connections... This usually takes 3–5 minutes to find the best musical paths."
      : isHydrating
      ? "Loading connections... Ready in a few seconds."
      : "Mapping your Zcene connections... This usually takes 3–5 minutes to find the best musical paths.";

  const createButtonLabel = useMemo(() => {
    if (isPreFlightChecking) {
      return hasAnyMappedScene ? 'Verifying...' : 'Checking...';
    }
    const hasSearch = searchTerm.trim().length > 0;
    if (hasSearch) {
        return hasAnyMappedScene ? 'Add & Update Zcene' : 'Add & Create Zcene';
    }
    return hasAnyMappedScene ? 'Update Zcene' : 'Create Zcene';
  }, [searchTerm, hasAnyMappedScene, isPreFlightChecking]);

  const effectiveScenesForList: ProjectScene[] = useMemo(() => {
    if (scenes.length > 0) return scenes;
    return [
      {
        id: 'scene-1',
        sceneId: 'scene-1',
        sceneIndex: 0,
        title: 'Scene 1',
        name: 'Scene 1',
        seedArtists,
        seedIds: [],
        discoveryFilters,
        graphData: { nodes: [], links: [] },
        synthesisRationale: '',
        status: 'idle',
        centerOffset: { x: 1000, y: 1000 },
        activeNodes: [],
        artistSnippets: {},
      } as ProjectScene,
    ];
  }, [scenes, seedArtists, discoveryFilters]);

  const orderedSceneEntries = useMemo(() => {
    const base = effectiveScenesForList.map((scene, canonicalIdx) => ({
      scene,
      sceneKey: scene.sceneId || scene.id || `scene-${canonicalIdx + 1}`,
      canonicalIdx,
      isPendingMiddleDraft: Boolean(
        pendingMiddleInsert &&
        (scene.sceneId || scene.id) === pendingMiddleInsert.draftSceneId
      ),
    }));

    if (pendingMiddleInsert) {
      const draftIdx = base.findIndex(e => e.sceneKey === pendingMiddleInsert.draftSceneId);
      if (draftIdx !== -1) {
        const clampedTarget = Math.max(0, Math.min(pendingMiddleInsert.targetIndex, base.length - 1));
        if (draftIdx !== clampedTarget) {
          const [draftEntry] = base.splice(draftIdx, 1);
          base.splice(clampedTarget, 0, draftEntry);
        }
      }
    }

    const visualNumberMap = computeVisualSceneNumberMap(base.map(e => e.scene));
    return base.map((entry, visualIdx) => ({
      ...entry,
      stopNumber: visualIdx + 1,
      visualStopNumber: visualNumberMap.get(entry.sceneKey) ?? null,
      isZeroNodeBridge: isZeroNodeEditorialBridge(entry.scene),
    }));
  }, [effectiveScenesForList, pendingMiddleInsert]);

  const curatedSceneEntries = useMemo(
    () => orderedSceneEntries.filter((entry) => (entry.scene.graphData?.nodes?.length ?? 0) > 0),
    [orderedSceneEntries]
  );
  const hasMultiCuratedScenes = curatedSceneEntries.length >= 2;
  const effectiveCameraFocusedSceneId = hasMultiCuratedScenes ? cameraFocusedSceneId : null;

  const sceneStopNumbers = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of orderedSceneEntries) {
      if (typeof entry.visualStopNumber === 'number') {
        map[entry.sceneKey] = entry.visualStopNumber;
      }
    }
    return map;
  }, [orderedSceneEntries]);

  useEffect(() => {
    setCameraFocusedSceneId(null);
  }, [projectId]);

  useEffect(() => {
    if (!hasMultiCuratedScenes) {
      if (cameraFocusedSceneId !== null) {
        setCameraFocusedSceneId(null);
      }
      return;
    }
    if (
      cameraFocusedSceneId &&
      !curatedSceneEntries.some((entry) => entry.sceneKey === cameraFocusedSceneId)
    ) {
      setCameraFocusedSceneId(null);
    }
  }, [hasMultiCuratedScenes, cameraFocusedSceneId, curatedSceneEntries]);

  const handleJumpToScene = useCallback((sceneKey: string) => {
    suppressNextAutoExpandRef.current = false;
    onSelectScene?.(sceneKey);
    setFocusedSceneCluster({ sceneId: sceneKey, timestamp: Date.now() });
    if (hasMultiCuratedScenes) {
      setCameraFocusedSceneId(sceneKey);
    }
    if (!isGuest) {
      setExpandedSceneId(null);
    }
  }, [onSelectScene, hasMultiCuratedScenes, isGuest]);

  // Option 1 ("Draft-Expanded, Curated-Compact"): auto-expand newly activated draft standalone scenes; keep untouched Bridge Scenes and curated scenes collapsed on activation
  useEffect(() => {
    const justCurated = !prevHasAnyMappedRef.current && hasAnyMappedScene;
    prevHasAnyMappedRef.current = hasAnyMappedScene;

    const activeKey = activeScene?.sceneId || activeScene?.id || activeSceneId || 'scene-1';
    const didActiveKeyChange = activeKey !== prevActiveSceneKeyRef.current;
    prevActiveSceneKeyRef.current = activeKey;
    const didProjectChange = projectId !== prevProjectIdRef.current;
    prevProjectIdRef.current = projectId;

    const activeEntryIdx = orderedSceneEntries.findIndex(e => e.sceneKey === activeKey);
    const activeEntryObj = activeEntryIdx !== -1 ? orderedSceneEntries[activeEntryIdx] : null;
    const prevEntryObj = activeEntryIdx > 0 ? orderedSceneEntries[activeEntryIdx - 1] : null;
    const nextEntryObj =
      activeEntryIdx !== -1 && activeEntryIdx < orderedSceneEntries.length - 1
        ? orderedSceneEntries[activeEntryIdx + 1]
        : null;
    const isActiveUntouchedBridge = activeEntryObj
      ? Boolean(activeEntryObj.scene.isAutoBridge === true) ||
        isUntouchedBridgeScene({
          scene: activeEntryObj.scene,
          sceneSeeds: toSeedArtistsArray(activeEntryObj.scene.seedArtists),
          leftSeeds: prevEntryObj ? toSeedArtistsArray(prevEntryObj.scene.seedArtists) : [],
          rightSeeds: nextEntryObj ? toSeedArtistsArray(nextEntryObj.scene.seedArtists) : [],
          activeAnchorCount: countActiveDiscoveryAnchors(activeEntryObj.scene.discoveryFilters),
        })
      : false;

    if (justCurated) {
      suppressNextAutoExpandRef.current = false;
      setExpandedSceneId(null);
      return;
    }

    if (didProjectChange) {
      suppressNextAutoExpandRef.current = false;
      const targetObj = scenes.find(s => (s.sceneId || s.id) === activeKey) || scenes[0];
      const isTargetMapped = (targetObj?.graphData?.nodes?.length ?? 0) > 0;
      setExpandedSceneId(isTargetMapped || hasAnyMappedScene || isActiveUntouchedBridge ? null : activeKey);
      return;
    }

    if (suppressNextAutoExpandRef.current) {
      const currentActiveObj = scenes.find(s => (s.sceneId || s.id) === activeKey) || scenes[0];
      const hasCommittedSeedOnActive = toSeedArtistsArray(currentActiveObj?.seedArtists).length > 0;
      if (didActiveKeyChange || hasCommittedSeedOnActive) {
        suppressNextAutoExpandRef.current = false;
      }
      setExpandedSceneId(null);
      return;
    }

    if (scenes.length === 0) {
      if (didActiveKeyChange) {
        setExpandedSceneId('scene-1');
      }
      return;
    }

    const activeObj = scenes.find(s => (s.sceneId || s.id) === activeKey) || scenes[0];
    const isActiveMapped = (activeObj?.graphData?.nodes?.length ?? 0) > 0;
    if (!isActiveMapped && didActiveKeyChange) {
      if (isActiveUntouchedBridge) {
        if (expandedSceneId && expandedSceneId !== activeKey) {
          setExpandedSceneId(null);
        }
      } else {
        setExpandedSceneId(activeKey);
      }
    } else if (isActiveMapped && didActiveKeyChange && expandedSceneId !== activeKey) {
      setExpandedSceneId(null);
    } else if (expandedSceneId && !scenes.some(s => (s.sceneId || s.id) === expandedSceneId)) {
      setExpandedSceneId(null);
    }
  }, [activeSceneId, activeScene, scenes, hasAnyMappedScene, expandedSceneId, projectId, orderedSceneEntries]);

  useEffect(() => {
    pendingExplicitAddSceneFocusRef.current = false;
  }, [projectId]);

  // Intentional desktop-only auto-focus after explicit "+ Add Scene" click once the new empty card is expanded
  useEffect(() => {
    const sceneChanged = activeSceneId !== prevActiveSceneIdRef.current;
    prevActiveSceneIdRef.current = activeSceneId;

    if (!pendingExplicitAddSceneFocusRef.current) return;
    if (!isActive || isGuest || isLeftPanelCollapsed || !canDesktopAutoFocus()) {
      if (sceneChanged) pendingExplicitAddSceneFocusRef.current = false;
      return;
    }
    if (expandedSceneId !== activeSceneKeyResolved) return;

    pendingExplicitAddSceneFocusRef.current = false;
    if (selectedSeedArtists.length > 0) return;

    const rafId = requestAnimationFrame(() => {
      focusArtistInputProgrammatically();
    });
    return () => cancelAnimationFrame(rafId);
  }, [
    activeSceneId,
    activeSceneKeyResolved,
    expandedSceneId,
    isActive,
    isGuest,
    isLeftPanelCollapsed,
    selectedSeedArtists.length,
    canDesktopAutoFocus,
    focusArtistInputProgrammatically,
  ]);

  // Intentional desktop-only auto-focus on fresh blank project arrival (one-shot per project, never steals focus on populated/curated/guest/mobile)
  useEffect(() => {
    const currentProjectKey = projectId || '__blank__';
    if (!isActive || isGuest) return;
    // Guard loading/hydrating BEFORE consuming the project key so transient project-switch frames never consume against stale nodes/scenes
    if (isLoading || isHydrating || isPreFlightChecking) return;

    const isPopulatedProject =
      hasAnyMappedScene ||
      data.nodes.length > 0 ||
      boardUniqueRootArtistsCount > 0 ||
      selectedSeedArtists.length > 0 ||
      scenes.length > 1;

    if (isPopulatedProject) {
      autoFocusedFreshProjectKeyRef.current = currentProjectKey;
      return;
    }

    if (autoFocusedFreshProjectKeyRef.current === currentProjectKey) return;
    if (!canDesktopAutoFocus() || isLeftPanelCollapsed) return;
    if (
      isLibraryDialogOpen ||
      isUpdateModalOpen ||
      showConfirmDelete ||
      showLimitDialog ||
      Boolean(sceneToRename) ||
      Boolean(sceneRemovalIntercept) ||
      isMagazineViewOpen
    ) {
      return;
    }
    if (expandedSceneId !== activeSceneKeyResolved) return;

    autoFocusedFreshProjectKeyRef.current = currentProjectKey;
    const rafId = requestAnimationFrame(() => {
      focusArtistInputProgrammatically();
    });
    return () => cancelAnimationFrame(rafId);
  }, [
    projectId,
    isActive,
    isGuest,
    isLoading,
    isHydrating,
    isPreFlightChecking,
    hasAnyMappedScene,
    data.nodes.length,
    boardUniqueRootArtistsCount,
    selectedSeedArtists.length,
    scenes.length,
    canDesktopAutoFocus,
    isLeftPanelCollapsed,
    isLibraryDialogOpen,
    isUpdateModalOpen,
    showConfirmDelete,
    showLimitDialog,
    sceneToRename,
    sceneRemovalIntercept,
    isMagazineViewOpen,
    expandedSceneId,
    activeSceneKeyResolved,
    focusArtistInputProgrammatically,
  ]);

  const getSceneSeedNames = useCallback((scene: ProjectScene, sceneKey: string): string[] => {
    if (sceneKey === activeSceneKeyResolved) {
      return selectedSeedArtists.filter(a => a.enabled).map(a => a.name);
    }
    return toSeedArtistsArray(scene.seedArtists);
  }, [activeSceneKeyResolved, selectedSeedArtists]);

  const projectArtistSceneLabelsMap = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const entry of orderedSceneEntries) {
      const displayName = getSceneDisplayName(entry.scene, entry.stopNumber - 1);
      const seeds = getSceneSeedNames(entry.scene, entry.sceneKey);
      for (const seed of seeds) {
        const key = normalizeArtistMatchKey(seed);
        if (!key) continue;
        const existing = map.get(key);
        if (!existing) {
          map.set(key, [displayName]);
        } else if (!existing.includes(displayName)) {
          existing.push(displayName);
        }
      }
    }
    return map;
  }, [orderedSceneEntries, getSceneSeedNames]);

  const activeSceneDisplayName = useMemo(() => {
    const activeEntry = orderedSceneEntries.find(e => e.sceneKey === activeSceneKeyResolved) || orderedSceneEntries[0];
    return activeEntry ? getSceneDisplayName(activeEntry.scene, activeEntry.stopNumber - 1) : 'Scene 1';
  }, [orderedSceneEntries, activeSceneKeyResolved]);

  const handleLibraryArtistToggle = (artistName: string) => {
    const normName = normalizeArtistMatchKey(artistName);
    if (!normName) return;
    const isSelectedAnywhere = (projectArtistSceneLabelsMap.get(normName)?.length ?? 0) > 0;
    const isInActiveScene = selectedSeedArtists.some(a => normalizeArtistMatchKey(a.name) === normName);

    if (isSelectedAnywhere) {
      if (onRemoveRootArtistFromScenes) {
        if (isInActiveScene) {
          const nextActive = selectedSeedArtists.filter(a => normalizeArtistMatchKey(a.name) !== normName);
          lastEmittedSeedsRef.current = nextActive.filter(a => a.enabled && a.name.trim()).map(a => a.name.trim()).join('::');
          setSelectedSeedArtists(nextActive);
        }
        onRemoveRootArtistFromScenes(artistName);
      } else if (isInActiveScene) {
        const next = selectedSeedArtists.filter(a => normalizeArtistMatchKey(a.name) !== normName);
        setSelectedSeedArtists(next);
        notifySeedArtistsChange(next);
      }
      if (!onboardingProgress.step1) updateOnboarding('step1');
      return;
    }

    if (selectedSeedArtists.length >= MAX_SEED_ARTISTS) {
      setShowLimitDialog(true);
      return;
    }
    const next = [...selectedSeedArtists, { name: artistName, enabled: true }];
    setSelectedSeedArtists(next);
    notifySeedArtistsChange(next);
    if (!onboardingProgress.step1) updateOnboarding('step1');
  };

  const computeAdjacentCrossoverSlot = useCallback((
    entryA: typeof orderedSceneEntries[number],
    entryB: typeof orderedSceneEntries[number]
  ): { tier: 'elevated' | 'standard'; subline: string; sharedCount: number | null } | null => {
    if (isGuest || !onInsertCrossoverScene) return null;
    if (scenes.length >= MAX_SCENES_PER_PROJECT) return null;
    if (pendingMiddleInsert) return null;

    const seedsA = getSceneSeedNames(entryA.scene, entryA.sceneKey);
    const seedsB = getSceneSeedNames(entryB.scene, entryB.sceneKey);
    if (seedsA.length === 0 || seedsB.length === 0) return null;

    // Suppress when adjacent scenes already share a root artist (keeps finished 3-scene triptychs completely uncluttered)
    const slugSetA = new Set(seedsA.map(s => normalizeArtistMatchKey(s)).filter(Boolean));
    for (const s of seedsB) {
      const slug = normalizeArtistMatchKey(s);
      if (slug && slugSetA.has(slug)) return null;
    }

    const isMappedA = (entryA.scene.graphData?.nodes?.length ?? 0) > 0;
    const isMappedB = (entryB.scene.graphData?.nodes?.length ?? 0) > 0;
    const labelA = getSceneDisplayName(entryA.scene, entryA.stopNumber - 1);
    const labelB = getSceneDisplayName(entryB.scene, entryB.stopNumber - 1);

    if (isMappedA && isMappedB) {
      const extractEntityKeys = (sc: ProjectScene): Set<string> => {
        const set = new Set<string>();
        for (const n of (sc.graphData?.nodes || [])) {
          if (!n || (n.type !== 'artist' && n.type !== 'label')) continue;
          const bare = stripSceneNamespace(n.canonicalId || n.id || '');
          const norm = n.type === 'label' ? normalizeLabelId(bare) : normalizeArtistMatchKey(bare);
          if (norm) set.add(`${n.type}:${norm}`);
        }
        return set;
      };
      const entitiesA = extractEntityKeys(entryA.scene);
      const entitiesB = extractEntityKeys(entryB.scene);
      let sharedCount = 0;
      entitiesA.forEach((key) => {
        if (entitiesB.has(key)) sharedCount += 1;
      });

      // Suppress when two curated scenes already share >= 4 artists/labels
      if (sharedCount >= 4) return null;

      if (sharedCount <= 1) {
        return {
          tier: 'elevated',
          subline: `Connect ${labelA} & ${labelB}`,
          sharedCount,
        };
      }
      return {
        tier: 'standard',
        subline: `Connect ${labelA} & ${labelB}`,
        sharedCount,
      };
    }

    const rootA = cleanArtistDisplayName(seedsA[0], data?.nodes);
    const rootB = cleanArtistDisplayName(seedsB[0], data?.nodes);
    return {
      tier: 'elevated',
      subline: `Connect ${rootA} & ${rootB}`,
      sharedCount: null,
    };
  }, [isGuest, onInsertCrossoverScene, scenes.length, pendingMiddleInsert, getSceneSeedNames, data?.nodes]);

  const activeSceneMenuContext = useMemo(() => {
    if (!activeSceneMenuId) return null;
    const entry = orderedSceneEntries.find(e => e.sceneKey === activeSceneMenuId);
    if (!entry) return null;
    const curatedSceneKeys = scenes
      .filter(s => (s.graphData?.nodes?.length ?? 0) > 0)
      .map((s, i) => s.sceneId || s.id || `scene-${i + 1}`);
    const curatedScenesCount = curatedSceneKeys.length;
    const draftScenesCount = scenes.filter(s => (s.graphData?.nodes?.length ?? 0) === 0).length;
    const visibleCuratedCount = curatedSceneKeys.filter(k => !dimmedSceneIdSet.has(k)).length;
    const isCurrentMapped = (entry.scene.graphData?.nodes?.length ?? 0) > 0;
    const isBridgeCompleted = isSceneCuratedOrCompleted(entry.scene);
    const prevEntryForMenu = entry.stopNumber > 1 ? orderedSceneEntries[entry.stopNumber - 2] : null;
    const nextEntryForMenu = entry.stopNumber < orderedSceneEntries.length ? orderedSceneEntries[entry.stopNumber] : null;
    const isLockedBridgeConnector =
      Boolean(entry.scene.isAutoBridge === true) ||
      isUntouchedBridgeScene({
        scene: entry.scene,
        sceneSeeds: getSceneSeedNames(entry.scene, entry.sceneKey),
        leftSeeds: prevEntryForMenu ? getSceneSeedNames(prevEntryForMenu.scene, prevEntryForMenu.sceneKey) : [],
        rightSeeds: nextEntryForMenu ? getSceneSeedNames(nextEntryForMenu.scene, nextEntryForMenu.sceneKey) : [],
        activeAnchorCount: countActiveDiscoveryAnchors(entry.scene.discoveryFilters),
      });
    const isSceneDimmed = isCurrentMapped && dimmedSceneIdSet.has(entry.sceneKey);
    const rawDuplicateCount = sceneDuplicateMap.get(entry.sceneKey)?.duplicateArtistIds.size ?? 0;
    const activeDuplicateCount = liveDuplicateState.activeDuplicateCounts[entry.sceneKey] ?? 0;
    const effectivelyDimmedCount = liveDuplicateState.effectivelyDimmedArtistCounts[entry.sceneKey] ?? 0;
    const isDuplicatesDimmed = isCurrentMapped && dimmedDuplicateSceneIdSet.has(entry.sceneKey);
    const displayName = getSceneDisplayName(entry.scene, entry.stopNumber - 1);
    return {
      ...entry,
      displayName,
      isCurrentMapped,
      isBridgeCompleted,
      isLockedBridgeConnector,
      isSceneDimmed,
      rawDuplicateCount,
      activeDuplicateCount,
      effectivelyDimmedCount,
      isDuplicatesDimmed,
      curatedScenesCount,
      draftScenesCount,
      visibleCuratedCount,
    };
  }, [activeSceneMenuId, orderedSceneEntries, scenes, dimmedSceneIdSet, dimmedDuplicateSceneIdSet, sceneDuplicateMap, liveDuplicateState]);

  const ArtistsPanelContent = (
    <div className="flex flex-col flex-1 bg-zinc-900 overflow-hidden relative min-h-0">
      {/* 1) Pinned Global Top Bar: SCENES header + Single Global Library / Import Library */}
      <div className={`shrink-0 px-4 py-2.5 ${SurfaceBorderTokens.panelHeaderDivider} flex items-center justify-between gap-2 bg-zinc-900 z-20`}>
        <h3 className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
          Scenes
        </h3>
        {!isGuest && (
          libraryArtists.length > 0 ? (
            <button
              type="button"
              onClick={() => { openLibraryDialog(); if (!onboardingProgress.step1) updateOnboarding('step1'); }}
              className={`h-7 flex items-center gap-1.5 px-2.5 rounded-xl ${SurfaceBorderTokens.interactiveChrome} text-zinc-300 hover:text-white transition-[color,background-color,border-color,transform] touch-manipulation text-[11px] font-medium leading-none cursor-pointer active:scale-95 group`}
              title="Open Music Library"
            >
              <span className="material-symbols-outlined !text-[14px]">queue_music</span>
              <span>Library</span>
              <span className="text-[10px] font-mono px-1 rounded bg-zinc-800 text-zinc-400 group-hover:text-zinc-200">
                {libraryArtists.length}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { fileInputRef.current?.click(); if (!onboardingProgress.step1) updateOnboarding('step1'); }}
              className={`h-7 flex items-center gap-1.5 px-2.5 rounded-xl ${SurfaceBorderTokens.interactiveChrome} text-zinc-300 hover:text-white transition-[color,background-color,border-color,transform] touch-manipulation text-[11px] font-medium leading-none cursor-pointer active:scale-95`}
              title="Import Music Library"
            >
              <span className="material-symbols-outlined !text-[14px]">upload</span>
              <span>Import Library</span>
            </button>
          )
        )}
      </div>

      {/* 2) Scrollable Vertical Route / Stops Scene Card Stack */}
      <div
        className={`flex-1 min-h-0 overflow-y-auto px-4 py-3 ${isGuest ? 'pb-[calc(env(safe-area-inset-bottom)+5.5rem)] md:pb-4' : ''}`}
        style={{ overscrollBehaviorY: 'contain' }}
      >
        <div className="flex flex-col min-w-0" role="tablist" aria-label="Project Scenes">
          {orderedSceneEntries.map((entry, visualIdx) => {
            const { scene, sceneKey, stopNumber } = entry;
            const isCurrent = sceneKey === activeSceneKeyResolved;
            const isCurrentMapped = (scene.graphData?.nodes?.length ?? 0) > 0;
            const isBridgeCompleted = isSceneCuratedOrCompleted(scene);
            const isSceneDimmed = isCurrentMapped && dimmedSceneIdSet.has(sceneKey);
            const isDuplicatesDimmed = isCurrentMapped && dimmedDuplicateSceneIdSet.has(sceneKey);
            const isZeroNodeEditorialBridgeCard = isZeroNodeEditorialBridge(scene);
            const displayNumber = entry.visualStopNumber ?? stopNumber;
            const displayName = isZeroNodeEditorialBridgeCard
              ? getSceneDisplayName(scene, stopNumber - 1)
              : getSceneDisplayName(scene, displayNumber - 1);
            const sceneSeeds = getSceneSeedNames(scene, sceneKey);
            const seedCount = sceneSeeds.length;
            const prevEntry = visualIdx > 0 ? orderedSceneEntries[visualIdx - 1] : null;
            const nextEntry = visualIdx < orderedSceneEntries.length - 1 ? orderedSceneEntries[visualIdx + 1] : null;
            const crossoverSlot = nextEntry ? computeAdjacentCrossoverSlot(entry, nextEntry) : null;

            const sceneFiltersForSummary = isCurrent ? discoveryFilters : scene.discoveryFilters;
            const sceneActiveAnchorCount = countActiveDiscoveryAnchors(sceneFiltersForSummary);
            const leftSeeds = prevEntry ? getSceneSeedNames(prevEntry.scene, prevEntry.sceneKey) : [];
            const rightSeeds = nextEntry ? getSceneSeedNames(nextEntry.scene, nextEntry.sceneKey) : [];
            const isUntouchedBridge =
              scene.isAutoBridge === true ||
              isUntouchedBridgeScene({
                scene,
                sceneSeeds,
                leftSeeds,
                rightSeeds,
                activeAnchorCount: sceneActiveAnchorCount,
              });
            const isLockedBridgeConnector = scene.isAutoBridge === true || isUntouchedBridge;
            const isCardExpanded = !isGuest && !isLockedBridgeConnector && isCurrent && expandedSceneId === sceneKey;
            const isCameraFocused = isCurrentMapped && effectiveCameraFocusedSceneId === sceneKey;
            const isCardEmphasized = isCardExpanded || isCameraFocused;
            const isOverflowOpen = overflowVisibleSceneId === sceneKey;
            const isMenuOpen = activeSceneMenuId === sceneKey;
            const effectivelyDimmedCount = liveDuplicateState.effectivelyDimmedArtistCounts[sceneKey] ?? 0;
            const bridgeArtistCounts = isCurrentMapped
              ? computeBridgeSceneArtistCounts({
                  scene,
                  sceneKey,
                  scenes,
                  sceneDuplicateMap: rootsCompositeDuplicateMap,
                  extraSeedCandidates: sceneSeeds,
                })
              : null;
            const uniqueBridgeArtistsCount = bridgeArtistCounts?.uniqueArtistsCount ?? 0;
            const totalSceneArtistsCount = bridgeArtistCounts?.totalArtistsCount ?? 0;
            const showBridgeUniqueArtists = Boolean(
              isCurrentMapped &&
              bridgeArtistCounts?.isStructuralBridge &&
              uniqueBridgeArtistsCount > 0
            );
            const showAnchorArtistsCount = Boolean(
              isCurrentMapped &&
              !bridgeArtistCounts?.isStructuralBridge &&
              totalSceneArtistsCount > 0
            );
            const hasPaidDraftPeer =
              !isBridgeCompleted &&
              isLockedBridgeConnector &&
              orderedSceneEntries.some(
                (other) =>
                  other.sceneKey !== sceneKey &&
                  !isSceneCuratedOrCompleted(other.scene) &&
                  other.scene.isAutoBridge !== true &&
                  getSceneSeedNames(other.scene, other.sceneKey).length > 0
              );
            const bridgeOutcomeLabel =
              !isCurrentMapped && isBridgeCompleted
                ? scene.bridgeOutcome === 'degraded'
                  ? 'Bridge Skipped'
                  : scene.bridgeOutcome === 'no_bridge'
                    ? 'No Direct Bridge'
                    : 'Direct Connection'
                : null;
            const bridgeDraftPricingLabel =
              !isBridgeCompleted && isLockedBridgeConnector
                ? hasPaidDraftPeer
                  ? '0T Bundled'
                  : '5T Solo'
                : null;
            const isUncommittedEmptyScene =
              !isGuest &&
              !isCurrentMapped &&
              !isUntouchedBridge &&
              seedCount === 0;
            const isOptionalEmptyDraftScene =
              isUncommittedEmptyScene &&
              !hasAnyMappedScene &&
              stopNumber >= 2 &&
              boardUniqueRootArtistsCount > 0;
            const emptyDraftPlaceholder = isOptionalEmptyDraftScene
              ? (stopNumber === 2 ? 'Add 2nd artist (optional)' : 'Add artist (optional)')
              : 'Add root artist';
            const collapsedRootsSubtitle =
              isLockedBridgeConnector && prevEntry && nextEntry
                ? `Bridges ${getSceneDisplayName(prevEntry.scene, (prevEntry.visualStopNumber ?? prevEntry.stopNumber) - 1)} & ${getSceneDisplayName(nextEntry.scene, (nextEntry.visualStopNumber ?? nextEntry.stopNumber) - 1)}`
                : seedCount > 0
                  ? sceneSeeds.map(s => cleanArtistDisplayName(s, data?.nodes)).join(' · ')
                  : isOptionalEmptyDraftScene
                    ? emptyDraftPlaceholder
                    : 'Add a root artist';

            const handleSceneCardToggle = () => {
              suppressNextAutoExpandRef.current = false;
              if (isZeroNodeEditorialBridgeCard) {
                handleOpenZineToSection(sceneKey);
                if (!isGuest) {
                  setExpandedSceneId(null);
                }
                return;
              }
              if (isLockedBridgeConnector) {
                if (!isCurrent) {
                  onSelectScene?.(sceneKey);
                }
                if (isCurrentMapped) {
                  setFocusedSceneCluster({ sceneId: sceneKey, timestamp: Date.now() });
                  if (hasMultiCuratedScenes) {
                    setCameraFocusedSceneId(sceneKey);
                  }
                }
                if (!isGuest) {
                  setExpandedSceneId(null);
                }
                return;
              }
              if (!isCurrent) {
                onSelectScene?.(sceneKey);
                if (isCurrentMapped) {
                  setFocusedSceneCluster({ sceneId: sceneKey, timestamp: Date.now() });
                  if (hasMultiCuratedScenes) {
                    setCameraFocusedSceneId(sceneKey);
                  }
                  if (!isGuest) {
                    setExpandedSceneId(null);
                  }
                } else if (!isGuest) {
                  setExpandedSceneId(sceneKey);
                }
              } else {
                if (isCurrentMapped) {
                  setFocusedSceneCluster({ sceneId: sceneKey, timestamp: Date.now() });
                  if (hasMultiCuratedScenes) {
                    setCameraFocusedSceneId(sceneKey);
                  }
                  if (!isGuest) {
                    setExpandedSceneId(null);
                  }
                } else if (!isGuest) {
                  setExpandedSceneId(prev => (prev === sceneKey ? null : sceneKey));
                }
              }
            };

            return (
              <React.Fragment key={sceneKey}>
                <div
                  role="tab"
                  tabIndex={0}
                  aria-selected={isCurrent}
                  aria-expanded={!isGuest ? isCardExpanded : undefined}
                  data-testid={`scene-pill-${sceneKey}`}
                  data-camera-focused={isCameraFocused ? 'true' : 'false'}
                  data-dimmed={isSceneDimmed ? 'true' : 'false'}
                  data-dim-duplicates={isDuplicatesDimmed ? 'true' : 'false'}
                  data-expanded={isCardExpanded ? 'true' : 'false'}
                  data-untouched-bridge={isUntouchedBridge ? 'true' : 'false'}
                  data-zero-node-bridge={isZeroNodeEditorialBridgeCard ? 'true' : 'false'}
                  data-uncommitted-empty={isUncommittedEmptyScene ? 'true' : 'false'}
                  data-optional-draft={isOptionalEmptyDraftScene ? 'true' : 'false'}
                  onClick={handleSceneCardToggle}
                  onKeyDown={(e) => {
                    if (e.target !== e.currentTarget) return;
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSceneCardToggle();
                    }
                  }}
                  className={`group relative min-w-0 rounded-xl border transition-all select-none cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 ${
                    isSceneDimmed
                      ? 'bg-zinc-950/60 border-dashed border-zinc-800 hover:border-zinc-700'
                      : isUntouchedBridge
                        ? isCardEmphasized
                          ? 'bg-zinc-800/60 border-dashed border-zinc-500 hover:bg-zinc-800/80'
                          : 'bg-zinc-800/60 border-dashed border-zinc-600/80 hover:border-zinc-500 hover:bg-zinc-800/80'
                        : isUncommittedEmptyScene
                          ? isCardExpanded
                            ? 'bg-transparent border-zinc-700/80 hover:border-zinc-600'
                            : 'bg-transparent border-zinc-800 hover:border-zinc-700'
                          : isCardEmphasized
                            ? 'bg-zinc-950 border-zinc-700 hover:border-zinc-600'
                            : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  {/* Card Header Row — locked to top rail so expand/collapse and multi-line wrapping never shift badges or actions */}
                  <div className="pl-3 pr-4 py-3">
                    <div className="flex items-center justify-between gap-2 min-h-[20px] min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          data-testid={`scene-stop-badge-${sceneKey}`}
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 border ${
                            isCameraFocused
                              ? isUntouchedBridge
                                ? 'bg-primary/15 border-dashed border-primary/60 text-primary'
                                : 'bg-primary/15 border-primary/50 text-primary'
                              : isCardExpanded
                                ? isUntouchedBridge
                                  ? 'bg-zinc-900 border-dashed border-zinc-500 text-zinc-200'
                                  : isUncommittedEmptyScene
                                    ? 'bg-zinc-900 border-zinc-700 text-zinc-400'
                                    : 'bg-zinc-800 border-zinc-600 text-zinc-200'
                                : isUntouchedBridge
                                  ? 'bg-zinc-900 border-dashed border-zinc-600/80 text-zinc-300'
                                  : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                          } ${isSceneDimmed ? 'opacity-60' : ''}`}
                        >
                          {isZeroNodeEditorialBridgeCard ? (
                            <span
                              className="material-symbols-outlined !text-[12px]"
                              aria-hidden="true"
                            >
                              link
                            </span>
                          ) : (
                            displayNumber
                          )}
                        </span>
                        <span
                          title={displayName}
                          className={`text-xs font-medium truncate ${
                            isSceneDimmed
                              ? 'text-zinc-500 opacity-70'
                              : isUncommittedEmptyScene
                                ? isCardExpanded
                                  ? 'text-zinc-300'
                                  : 'text-zinc-400'
                                : isCardEmphasized
                                  ? 'text-white'
                                  : 'text-zinc-200'
                          }`}
                        >
                          {displayName}
                        </span>
                      </div>

                      {/* Right-side compact actions pinned to unified 16px-right / 32px-center vertical rail */}
                      <div className="flex items-center gap-0.5 shrink-0 -my-1" onClick={(e) => e.stopPropagation()}>
                        {isSceneDimmed && (
                          <button
                            type="button"
                            data-testid={`scene-undim-button-${sceneKey}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDimScene(sceneKey);
                            }}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-500 hover:text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                            title={`${displayName} is dimmed on map - click to show`}
                            aria-label={`Show ${displayName} on Map`}
                          >
                            <span className="material-symbols-outlined !text-[15px]">visibility_off</span>
                          </button>
                        )}

                        {isDuplicatesDimmed && !isSceneDimmed && effectivelyDimmedCount > 0 && (
                          <button
                            type="button"
                            data-testid={`scene-undim-duplicates-button-${sceneKey}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleDimDuplicates(sceneKey);
                            }}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-primary/80 hover:text-primary hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                            title={`${displayName} duplicate artists are dimmed on map - click to show`}
                            aria-label={`Show ${displayName} Duplicate Artists on Map`}
                          >
                            <span className="material-symbols-outlined !text-[15px]">join_inner</span>
                          </button>
                        )}

                        {scenes.length > 0 && (
                          <button
                            type="button"
                            data-testid={`scene-menu-trigger-${sceneKey}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isMenuOpen) {
                                setActiveSceneMenuId(null);
                                setSceneMenuPortalStyle(null);
                              } else {
                                const rect = e.currentTarget.getBoundingClientRect();
                                const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
                                const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
                                const menuWidth = 240;
                                const left = Math.max(8, Math.min(rect.right - menuWidth, viewportW - menuWidth - 8));
                                const shouldFlipUp = viewportH - rect.bottom < 275 && rect.top > 275;
                                setSceneMenuPortalStyle({
                                  position: 'fixed',
                                  left: `${left}px`,
                                  ...(shouldFlipUp
                                    ? { bottom: `${Math.max(8, viewportH - rect.top + 6)}px` }
                                    : { top: `${rect.bottom + 6}px` }),
                                  zIndex: 90,
                                });
                                setActiveSceneMenuId(sceneKey);
                              }
                            }}
                            className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
                            title={`Options for ${displayName}`}
                            aria-label={`Options for ${displayName}`}
                          >
                            <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Collapsed-only wrapping artist list (3-line clamp) + quiet N UNIQUE ARTISTS / N ANCHORS micro-line */}
                    {!isCardExpanded && (
                      <div className="pl-[30px] mt-1 space-y-1.5 min-w-0">
                        <p
                          data-testid={`scene-roots-subtitle-${sceneKey}`}
                          title={seedCount > 0 ? collapsedRootsSubtitle : undefined}
                          className={`text-[11px] leading-snug line-clamp-3 break-words min-w-0 ${
                            seedCount > 0 ? 'text-zinc-400' : 'text-zinc-600 italic'
                          } ${isSceneDimmed ? 'opacity-60' : ''}`}
                        >
                          {collapsedRootsSubtitle}
                        </p>
                        {(showBridgeUniqueArtists || showAnchorArtistsCount || bridgeOutcomeLabel || bridgeDraftPricingLabel || sceneActiveAnchorCount > 0) && (
                          <div className={`flex items-center flex-wrap gap-x-2 gap-y-1 ${isSceneDimmed ? 'opacity-60' : ''}`}>
                            {bridgeDraftPricingLabel && (
                              <p
                                data-testid={`scene-bridge-pricing-badge-${sceneKey}`}
                                className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 leading-none"
                              >
                                {bridgeDraftPricingLabel}
                              </p>
                            )}
                            {bridgeOutcomeLabel && (
                              <p
                                data-testid={`scene-bridge-outcome-${sceneKey}`}
                                className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 leading-none inline-flex items-center gap-1.5"
                              >
                                <span>{bridgeOutcomeLabel}</span>
                                {isZeroNodeEditorialBridgeCard && (
                                  <>
                                    <span aria-hidden="true" className="text-zinc-600">·</span>
                                    <span className="text-zinc-300 group-hover:text-white transition-colors normal-case tracking-normal font-sans font-medium">
                                      Read in Zine
                                    </span>
                                  </>
                                )}
                              </p>
                            )}
                            {showBridgeUniqueArtists && (
                              <p
                                data-testid={`scene-unique-artists-summary-${sceneKey}`}
                                className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 leading-none"
                              >
                                {uniqueBridgeArtistsCount} {uniqueBridgeArtistsCount === 1 ? 'Unique Artist' : 'Unique Artists'}
                              </p>
                            )}
                            {showAnchorArtistsCount && (
                              <p
                                data-testid={`scene-artists-summary-${sceneKey}`}
                                className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 leading-none"
                              >
                                {totalSceneArtistsCount} {totalSceneArtistsCount === 1 ? 'Artist' : 'Artists'}
                              </p>
                            )}
                            {(showBridgeUniqueArtists || showAnchorArtistsCount) && sceneActiveAnchorCount > 0 && (
                              <span aria-hidden="true" className="text-[10px] font-mono text-zinc-700 leading-none">
                                ·
                              </span>
                            )}
                            {sceneActiveAnchorCount > 0 && (
                              <p
                                data-testid={`scene-anchors-summary-${sceneKey}`}
                                className="text-[10px] font-mono uppercase tracking-wider text-primary/75 leading-none"
                              >
                                {sceneActiveAnchorCount} {sceneActiveAnchorCount === 1 ? 'Anchor' : 'Anchors'}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Smooth CSS Grid-Row Inline Accordion Body (clears overflow-hidden once open for Anchors dropdowns) */}
                  {!isGuest && (
                    <div
                      className={`grid grid-cols-1 transition-[grid-template-rows] duration-200 ease-out ${
                        isCardExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                      }`}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className={`min-w-0 ${isCardExpanded && isOverflowOpen ? 'overflow-visible' : 'overflow-hidden'}`}>
                        {isCardExpanded && (
                          <div className={`min-w-0 px-3 pb-3 pt-1 ${SurfaceBorderTokens.menuDivider} space-y-2 cursor-default`}>
                            <div ref={seedInputContainerRef} className="relative pt-1.5 min-w-0">
                              <form onSubmit={handleAddFromSearch} className="relative min-w-0">
                                <input
                                  autoComplete="off"
                                  data-1p-ignore="true"
                                  data-lpignore="true"
                                  data-testid="seed-input"
                                  ref={artistInputRef}
                                  onFocus={() => {
                                    if (!isProgrammaticFocusRef.current && !onboardingProgress.step1) {
                                      updateOnboarding('step1');
                                    }
                                    if (searchTerm.trim().length >= 2) {
                                      setIsSeedDropdownOpen(true);
                                    }
                                  }}
                                  onKeyDown={handleSeedInputKeyDown}
                                  type="search"
                                  maxLength={INPUT_LIMITS.ROOT_ARTIST_QUERY}
                                  placeholder={emptyDraftPlaceholder}
                                  value={searchTerm}
                                  onChange={(e) => {
                                    const nextValue = e.target.value;
                                    setSearchTerm(nextValue);
                                    setIsSeedDropdownOpen(nextValue.trim().length >= 2);
                                    setHighlightedSeedIndex(-1);
                                  }}
                                  role="combobox"
                                  aria-autocomplete="list"
                                  aria-expanded={isSeedDropdownOpen && searchTerm.trim().length >= 2}
                                  aria-controls="seed-autocomplete-list"
                                  className={`w-full min-w-0 h-10 appearance-none rounded-xl border ${
                                    isOptionalEmptyDraftScene
                                      ? 'border-zinc-800 focus:border-zinc-700 focus:ring-1 focus:ring-primary'
                                      : 'border-zinc-700 focus:ring-1 focus:ring-primary'
                                  } ${isUncommittedEmptyScene ? 'bg-zinc-900' : 'bg-zinc-950'} py-2 pl-4 ${searchTerm ? 'pr-20' : 'pr-11'} text-sm font-normal text-white placeholder:text-zinc-500 focus:outline-none transition-all`}
                                />
                                <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                  {searchTerm && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSearchTerm('');
                                        setIsSeedDropdownOpen(false);
                                        setHighlightedSeedIndex(-1);
                                      }}
                                      className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white transition-colors leading-none"
                                      aria-label="Clear search"
                                    >
                                      <span className="material-symbols-outlined !text-[18px]">close</span>
                                    </button>
                                  )}
                                  <button
                                    data-testid="curate-button"
                                    type="submit"
                                    disabled={!searchTerm.trim()}
                                    className={`flex items-center justify-center rounded-xl w-8 h-8 flex-shrink-0 transition-all duration-300 disabled:cursor-not-allowed leading-none ${!searchTerm.trim() ? 'bg-transparent text-zinc-500' : 'bg-white text-brand-black hover:scale-105 active:scale-95'}`}
                                    aria-label="Add root artist"
                                  >
                                    <span className="material-symbols-outlined !text-lg">add</span>
                                  </button>
                                </div>
                              </form>
                            </div>

                            {selectedSeedArtists.length > 0 && (
                              <div className="space-y-1.5 pt-0.5 min-w-0">
                                {selectedSeedArtists.map(artist => {
                                  const displayArtistName = cleanArtistDisplayName(artist.name, data?.nodes);
                                  return (
                                    <div
                                      key={artist.name}
                                      data-testid="seed-artist-row"
                                      className="h-8 w-full min-w-0 flex items-center justify-between gap-2 pl-3.5 pr-1 rounded-lg bg-zinc-800/70 border border-zinc-800 text-white transition-colors"
                                    >
                                      <span title={displayArtistName} className="flex-1 min-w-0 text-[13px] font-normal select-none truncate">
                                        {displayArtistName}
                                      </span>
                                      {!isGuest && (
                                        <button
                                          type="button"
                                          disabled={isLoading || Boolean(isHydrating) || isPreFlightChecking}
                                          onClick={() => handleRemoveArtist(artist.name)}
                                          className="shrink-0 w-8 h-7 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-700/70 transition-colors leading-none cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                          title={`Remove ${displayArtistName}`}
                                          aria-label={`Remove ${displayArtistName}`}
                                        >
                                          <span className="material-symbols-outlined !text-[16px]">close</span>
                                        </button>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            <DiscoveryFiltersPanel
                              filters={discoveryFilters}
                              onUpdate={onUpdateDiscoveryFilters}
                              isGuest={isGuest}
                              onAuthRequest={() => { user ? onSaveToDashboard?.() : onLogin(); }}
                              graphNodes={data?.nodes}
                              compact={true}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Vertical Route Spine + Contextual Dashed "+ Add Crossover" ("Via") Slot between adjacent stops */}
                {nextEntry && (
                  <div className="flex flex-col items-stretch">
                    <div className="pl-[13px]">
                      <div className="w-5 flex justify-center">
                        <div className="w-px h-2.5 bg-zinc-700/80" />
                      </div>
                    </div>
                    {crossoverSlot ? (
                      <>
                        <button
                          type="button"
                          data-testid={`add-crossover-after-${sceneKey}`}
                          data-crossover-tier={crossoverSlot.tier}
                          disabled={isLoading || Boolean(isHydrating) || isPreFlightChecking}
                          onClick={() => {
                            setExpandedSceneId(null);
                            onInsertCrossoverScene?.(sceneKey, nextEntry.sceneKey);
                          }}
                          className="w-full pl-3 pr-4 py-2.5 rounded-xl border border-dashed border-zinc-700/80 bg-zinc-950/60 hover:border-zinc-500/90 hover:bg-zinc-900/70 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary flex items-center justify-between gap-2 text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed group"
                        >
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 border bg-zinc-900 border-zinc-800 text-zinc-400 group-hover:text-zinc-200 group-hover:border-zinc-700">
                              <span className="material-symbols-outlined !text-[14px]">join_inner</span>
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-medium truncate text-zinc-300 group-hover:text-white">
                                Add Bridge Scene
                              </div>
                              <p title={crossoverSlot.subline} className="text-[11px] text-zinc-400 truncate mt-0.5">
                                {crossoverSlot.subline}
                              </p>
                            </div>
                          </div>
                          <span
                            data-testid={`add-crossover-action-${sceneKey}`}
                            className="w-8 h-8 rounded-xl border border-zinc-700/80 bg-zinc-900 text-zinc-400 group-hover:bg-zinc-800 group-hover:border-zinc-600 group-hover:text-white group-hover:scale-105 group-active:scale-95 flex items-center justify-center shrink-0 transition-all leading-none"
                          >
                            <span className="material-symbols-outlined !text-lg">add</span>
                          </span>
                        </button>
                        <div className="pl-[13px]">
                          <div className="w-5 flex justify-center">
                            <div className="w-px h-2.5 bg-zinc-700/80" />
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="pl-[13px]">
                        <div className="w-5 flex justify-center">
                          <div className="w-px h-1.5 bg-zinc-700/80" />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* + Add Scene directly below the vertical card stack in the user's downward reading path */}
        {!isGuest && onAddScene && (
          <div className="pt-3 flex items-center justify-center">
            <Button
              type="button"
              variant="secondary"
              iconPosition="left"
              fullWidth
              data-testid="add-scene-button"
              onClick={() => {
                suppressNextAutoExpandRef.current = false;
                pendingExplicitAddSceneFocusRef.current = canDesktopAutoFocus();
                onAddScene();
              }}
              disabled={isAddSceneDisabled}
              className="cursor-pointer"
              title={addSceneTooltip}
            >
              <span className="material-symbols-outlined !text-[18px]">
                {scenes.length >= MAX_SCENES_PER_PROJECT ? 'check' : 'add'}
              </span>
              <span>{scenes.length >= MAX_SCENES_PER_PROJECT ? 'Max Scenes (5/5)' : 'Add Scene'}</span>
            </Button>
          </div>
        )}

        {/* Guest Mode Preview Card stays inside scroll flow so mobile 375x667 retains full card list height */}
        {isGuest && (
          <div className="pt-4">
            <div className="flex flex-col gap-4 p-5 bg-zinc-900/50 border border-zinc-800/80 backdrop-blur-sm shadow-none rounded-xl">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-[#f97316] animate-pulse-orange" />
                <p className="text-[10px] text-zinc-400 uppercase tracking-[0.2em] font-bold">
                  {user ? 'Shared Access' : 'Guest Mode'}
                </p>
              </div>
              <div>
                <p className="text-sm text-zinc-100 font-medium mb-1">Previewing Project</p>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  {user
                    ? 'You are viewing a shared Zcene. You can save a copy to your Zcenes to start editing.'
                    : 'You are viewing a shared Zcene. Creating and editing is restricted to your own projects.'}
                </p>
              </div>
              <div className="pt-2 flex flex-col gap-2">
                {user ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    iconPosition="left"
                    fullWidth
                    onClick={onSaveToDashboard}
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0">
                      <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                      <line x1="12" y1="11" x2="12" y2="17" />
                      <line x1="9" y1="14" x2="15" y2="14" />
                    </svg>
                    Save to my Zcenes
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      fullWidth
                      onClick={onSaveToDashboard}
                    >
                      Sign in to save
                    </Button>
                    <p className="text-[10px] text-zinc-600 text-center px-2 leading-relaxed">
                      Create an account and we will save this to your Zcenes, where you can access and edit it anytime.
                    </p>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 3) Permanently Pinned Create / Update Zcene CTA Footer (docked cleanly above mobile bottom nav bar) */}
      {!isGuest && (
        <div
          data-testid="roots-pinned-cta-footer"
          className={`shrink-0 ${SurfaceBorderTokens.menuDivider} bg-zinc-900 px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+5rem)] md:pb-3 z-20`}
        >
          <Button
            ref={createZceneBtnRef}
            type="button"
            variant="primary"
            size="md"
            fullWidth
            onClick={handleApplyChanges}
            disabled={!isArtistPending || isLoading || isOverLimit || isPreFlightChecking}
          >
            {isPreFlightChecking && (
              <span className="material-symbols-outlined !text-[14px] animate-spin text-brand-black">progress_activity</span>
            )}
            <span>{createButtonLabel}</span>
          </Button>
        </div>
      )}

      {/* Portaled Blended Autocomplete Dropdown (#seed-autocomplete-list -> document.body at z-[90], auto flip-up near pinned CTA footer) */}
      {!isGuest &&
        isSeedDropdownOpen &&
        searchTerm.trim().length >= 2 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={seedDropdownPortalRef}
            id="seed-autocomplete-list"
            role="listbox"
            style={
              seedDropdownStyle || {
                position: 'fixed',
                left: '16px',
                top: '120px',
                width: '280px',
                zIndex: 90,
              }
            }
            className={`max-h-64 overflow-y-auto ${SurfaceBorderTokens.recessedWell} rounded-xl shadow-2xl py-1 divide-y divide-zinc-800/40 pointer-events-auto`}
          >
            {combinedSuggestions.length > 0 ? (
              <>
                {canAddTypedArtist && (
                  <button
                    key="custom-add-artist"
                    data-testid="seed-add-custom-row"
                    role="option"
                    aria-selected={highlightedSeedIndex === 0}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectSeedArtist(trimmedTypedArtist)}
                    onMouseEnter={() => setHighlightedSeedIndex(0)}
                    className={`w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary transition-colors ${SurfaceBorderTokens.panelHeaderDivider} cursor-pointer ${
                      highlightedSeedIndex === 0 ? 'bg-zinc-800' : 'hover:bg-zinc-800'
                    }`}
                  >
                    <span className="break-words">+ Add &ldquo;{trimmedTypedArtist}&rdquo;</span>
                  </button>
                )}
                {unifiedArtistSuggestions.map((suggestion, idx) => {
                  const overallIdx = customRowOffset + idx;
                  const isHighlighted = overallIdx === highlightedSeedIndex;

                  return (
                    <button
                      key={`artist-${suggestion.key}`}
                      role="option"
                      aria-selected={isHighlighted}
                      type="button"
                      ref={(el) => {
                        if (isHighlighted && el) {
                          el.scrollIntoView({ block: 'nearest' });
                        }
                      }}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleSelectSeedArtist(suggestion.name)}
                      onMouseEnter={() => setHighlightedSeedIndex(overallIdx)}
                      className={`group w-full text-left px-3.5 py-2 text-sm flex items-center justify-between gap-2.5 transition-colors ${
                        isHighlighted
                          ? 'bg-zinc-800 text-white'
                          : 'text-zinc-300 hover:bg-zinc-800/70 hover:text-white'
                      }`}
                    >
                      <span title={suggestion.name} className="truncate font-medium text-zinc-200 group-hover:text-white">{suggestion.name}</span>
                      {suggestion.isInLibrary && (
                        <span
                          data-testid="seed-library-indicator"
                          className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500 shrink-0 ml-2"
                        >
                          <span className="material-symbols-outlined !text-[12px]" aria-hidden="true">queue_music</span>
                          <span>Library</span>
                        </span>
                      )}
                    </button>
                  );
                })}
                {isSearchingGlobal && (
                  <div className="px-3.5 py-2 text-[11px] text-zinc-500 flex items-center gap-1.5 border-t border-zinc-800/60">
                    <span className="material-symbols-outlined !text-[12px] animate-spin text-zinc-500">progress_activity</span>
                    <span>Searching artists...</span>
                  </div>
                )}
              </>
            ) : isSearchingGlobal ? (
              <div className="px-3.5 py-3 text-xs text-zinc-400 flex items-center gap-2">
                <span className="material-symbols-outlined !text-[14px] animate-spin text-zinc-400">progress_activity</span>
                <span>Searching artists...</span>
              </div>
            ) : (
              <div className="px-3 py-2.5 text-xs text-zinc-400 flex flex-col gap-1">
                <div className="text-[11px] text-zinc-400">
                  No matching artists in your library or the artist catalog.
                </div>
                <div className="text-[10px] text-zinc-500">
                  Press <kbd className="px-1 py-0.5 rounded bg-zinc-800 text-zinc-300 font-mono text-[9px]">Enter</kbd> or click <span className="text-zinc-300 font-bold">+</span> to add as custom root.
                </div>
              </div>
            )}
          </div>,
          document.body
        )}

      {/* Portaled Scene Card Kebab Menu (w-60 Option 2 dark surface -> document.body at z-[90], auto flip-up near pinned CTA footer) */}
      {activeSceneMenuContext &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[89]"
              onClick={(e) => {
                e.stopPropagation();
                setActiveSceneMenuId(null);
              }}
            />
            <div
              style={
                sceneMenuPortalStyle || {
                  position: 'fixed',
                  left: '16px',
                  top: '120px',
                  zIndex: 90,
                }
              }
              className="w-60 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black pointer-events-auto text-left antialiased space-y-0.5"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Owner: Inline Edit Roots / Expand & Collapse toggle (hidden for non-editable Bridge connectors) */}
              {!isGuest && !activeSceneMenuContext.isLockedBridgeConnector && (() => {
                const isMenuTargetExpanded =
                  activeSceneMenuContext.sceneKey === activeSceneKeyResolved &&
                  expandedSceneId === activeSceneMenuContext.sceneKey;
                return (
                  <button
                    type="button"
                    data-testid={`edit-roots-scene-${activeSceneMenuContext.sceneKey}`}
                    onClick={() => {
                      suppressNextAutoExpandRef.current = false;
                      const targetKey = activeSceneMenuContext.sceneKey;
                      setActiveSceneMenuId(null);
                      if (targetKey !== activeSceneKeyResolved) {
                        onSelectScene?.(targetKey);
                        if (activeSceneMenuContext.isCurrentMapped) {
                          setFocusedSceneCluster({ sceneId: targetKey, timestamp: Date.now() });
                        }
                        setExpandedSceneId(targetKey);
                      } else {
                        setExpandedSceneId(prev => (prev === targetKey ? null : targetKey));
                      }
                    }}
                    className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                      {isMenuTargetExpanded ? 'collapse_all' : 'expand_all'}
                    </span>
                    {isMenuTargetExpanded ? 'Collapse' : 'Expand'}
                  </button>
                );
              })()}

              {/* Rename Action (hidden on draft Bridge connectors; kept on curated Bridge Scenes for safe Zine title rename) */}
              {(!activeSceneMenuContext.isLockedBridgeConnector || activeSceneMenuContext.isBridgeCompleted) && (
              <button
                type="button"
                onClick={() => {
                  const ctx = activeSceneMenuContext;
                  setActiveSceneMenuId(null);
                  setSceneRenameInput(ctx.scene.customName || ctx.scene.curatedSceneName || '');
                  setSceneToRename({ sceneId: ctx.sceneKey, currentName: ctx.displayName, index: ctx.stopNumber });
                }}
                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group cursor-pointer"
              >
                <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">edit</span>
                Rename
              </button>
              )}

              {/* V47.20: Ephemeral Scene Dimming on Canvas (curated scenes only, >= 2 curated scenes, owners & guests) */}
              {activeSceneMenuContext.isCurrentMapped && activeSceneMenuContext.curatedScenesCount >= 2 && (() => {
                const isLastVisible = !activeSceneMenuContext.isSceneDimmed && activeSceneMenuContext.visibleCuratedCount <= 1;
                return (
                  <button
                    type="button"
                    data-testid={`toggle-dim-scene-${activeSceneMenuContext.sceneKey}`}
                    disabled={isLastVisible}
                    title={isLastVisible ? 'At least one scene must stay visible' : undefined}
                    onClick={() => {
                      if (isLastVisible) return;
                      const key = activeSceneMenuContext.sceneKey;
                      setActiveSceneMenuId(null);
                      toggleDimScene(key);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 text-sm font-medium rounded-lg flex items-center gap-2.5 whitespace-nowrap transition-all ${
                      isLastVisible
                        ? 'text-zinc-500 opacity-40 cursor-not-allowed'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer'
                    }`}
                  >
                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                      {activeSceneMenuContext.isSceneDimmed ? 'visibility' : 'visibility_off'}
                    </span>
                    {activeSceneMenuContext.isSceneDimmed ? 'Show Scene' : 'Dim Scene'}
                  </button>
                );
              })()}

              {/* Ephemeral Per-Scene Duplicate Dimming on Canvas (curated scenes only, >= 2 curated scenes, owners & guests; hidden on zero-duplicate Bridge Scenes) */}
              {activeSceneMenuContext.isCurrentMapped &&
                activeSceneMenuContext.curatedScenesCount >= 2 &&
                !(activeSceneMenuContext.isLockedBridgeConnector && activeSceneMenuContext.rawDuplicateCount === 0) && (() => {
                const isSceneAlreadyDimmed = activeSceneMenuContext.isSceneDimmed;
                const isActive = activeSceneMenuContext.isDuplicatesDimmed;
                const hasRawDuplicates = activeSceneMenuContext.rawDuplicateCount > 0;
                const hasActiveDuplicates = activeSceneMenuContext.activeDuplicateCount > 0;
                const isDisabled = isSceneAlreadyDimmed || (!isActive && !hasActiveDuplicates);
                const disabledTitle = isSceneAlreadyDimmed
                  ? 'Scene is already dimmed on map'
                  : !isActive && !hasRawDuplicates
                    ? 'No shared artists with other scenes'
                    : !isActive && !hasActiveDuplicates
                      ? 'Shared artists are already dimmed in other scenes'
                      : undefined;
                return (
                  <button
                    type="button"
                    data-testid={`toggle-dim-duplicates-${activeSceneMenuContext.sceneKey}`}
                    disabled={isDisabled}
                    title={disabledTitle}
                    onClick={() => {
                      if (isDisabled) return;
                      const key = activeSceneMenuContext.sceneKey;
                      setActiveSceneMenuId(null);
                      toggleDimDuplicates(key);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 text-sm font-medium rounded-lg flex items-center gap-2.5 whitespace-nowrap transition-all ${
                      isDisabled
                        ? 'text-zinc-500 opacity-40 cursor-not-allowed'
                        : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer'
                    }`}
                  >
                    <span className="material-symbols-outlined !text-[18px] shrink-0 text-zinc-500">
                      join_inner
                    </span>
                    {isActive ? 'Show Duplicate Artists' : 'Dim Duplicate Artists'}
                  </button>
                );
              })()}

              {/* V47.20 / Pre-Curation Parity: 0-Token Scene Reordering (Move Up / Move Down matching vertical card order & Zine chapters) */}
              {(() => {
                const ctx = activeSceneMenuContext;
                const idx = ctx.canonicalIdx;
                const isCurrentUntouchedDraftBridge =
                  !ctx.isCurrentMapped && isDraftUntouchedBridgeAtIndex(scenes, idx);
                const reorderableDraftCount = scenes.filter(
                  (s, scIdx) => (s.graphData?.nodes?.length ?? 0) === 0 && !isDraftUntouchedBridgeAtIndex(scenes, scIdx)
                ).length;
                const reorderableCuratedCount = scenes.filter(
                  (s) => isSceneCuratedOrCompleted(s) && s.isAutoBridge !== true
                ).length;
                const canReorderCurated = ctx.isCurrentMapped && reorderableCuratedCount >= 2;
                const canReorderDraft =
                  !ctx.isCurrentMapped &&
                  !isCurrentUntouchedDraftBridge &&
                  reorderableDraftCount >= 2 &&
                  !pendingMiddleInsert;
                if (isGuest || !onReorderScene || ctx.isLockedBridgeConnector || (!canReorderCurated && !canReorderDraft)) {
                  return null;
                }
                const isReorderLocked = Boolean(isLoading || isHydrating || isPreFlightChecking || projectStatus === 'curating');
                const leftPlan = ctx.isCurrentMapped
                  ? resolveCuratedSceneReorderOrder(scenes, idx, 'left')
                  : null;
                const rightPlan = ctx.isCurrentMapped
                  ? resolveCuratedSceneReorderOrder(scenes, idx, 'right')
                  : null;
                const leftTargetIdx = ctx.isCurrentMapped
                  ? (leftPlan?.canReorder ? leftPlan.movedToIndex : -1)
                  : findDraftReorderTargetIndex(scenes, idx, 'left');
                const rightTargetIdx = ctx.isCurrentMapped
                  ? (rightPlan?.canReorder ? rightPlan.movedToIndex : -1)
                  : findDraftReorderTargetIndex(scenes, idx, 'right');
                if (!ctx.isCurrentMapped && leftTargetIdx === -1 && rightTargetIdx === -1) {
                  return null;
                }
                const isMoveUpDisabled = isReorderLocked || leftTargetIdx === -1;
                const isMoveDownDisabled = isReorderLocked || rightTargetIdx === -1;
                const moveUpTitle =
                  leftPlan?.reason === 'bridge_flank_locked'
                    ? 'Remove Bridge Scene first to reorder across bridged stops'
                    : 'Move earlier (left on map)';
                const moveDownTitle =
                  rightPlan?.reason === 'bridge_flank_locked'
                    ? 'Remove Bridge Scene first to reorder across bridged stops'
                    : 'Move later (right on map)';

                const triggerReorder = (direction: 'left' | 'right') => {
                  const targetIdx = direction === 'left' ? leftTargetIdx : rightTargetIdx;
                  const activePlan = direction === 'left' ? leftPlan : rightPlan;
                  if (targetIdx === -1) return;
                  setActiveSceneMenuId(null);
                  const didSwap = onReorderScene(ctx.sceneKey, direction);
                  if (didSwap === true) {
                    const swappedKey = scenes[targetIdx]?.sceneId || scenes[targetIdx]?.id || `scene-${targetIdx + 1}`;
                    let remapId = (id: string) => (id === ctx.sceneKey ? swappedKey : id === swappedKey ? ctx.sceneKey : id);
                    let toastTargetNum = targetIdx + 1;
                    let currentDisplayNum = idx + 1;
                    if (ctx.isCurrentMapped && activePlan?.canReorder) {
                      const fullMap: Record<string, string> = {};
                      activePlan.orderedOldIndices.forEach((oldIdx, newIdx) => {
                        const oldKey = scenes[oldIdx]?.sceneId || scenes[oldIdx]?.id || `scene-${oldIdx + 1}`;
                        fullMap[oldKey] = `scene-${newIdx + 1}`;
                      });
                      remapId = (id: string) => fullMap[id] || id;
                      const nextOrderedScenes = activePlan.orderedOldIndices.map((oldIdx, newIdx) => ({
                        ...scenes[oldIdx],
                        id: `scene-${newIdx + 1}`,
                        sceneId: `scene-${newIdx + 1}`,
                        sceneIndex: newIdx,
                      }));
                      const nextVisualMap = computeVisualSceneNumberMap(nextOrderedScenes);
                      const movedToKey = `scene-${targetIdx + 1}`;
                      toastTargetNum = nextVisualMap.get(movedToKey) ?? (targetIdx + 1);
                      currentDisplayNum = ctx.visualStopNumber ?? (idx + 1);
                    }
                    autoInitializedCrossoverKeysRef.current = new Set(
                      Array.from(autoInitializedCrossoverKeysRef.current).map(remapId)
                    );
                    setExpandedSceneId(prev => (prev ? remapId(prev) : prev));
                    setCameraFocusedSceneId(prev => (prev ? remapId(prev) : prev));
                    setDimmedSceneIds(prev => prev.map(remapId));
                    setDimmedDuplicateSceneIds(prev => prev.map(remapId));
                    if (ctx.isCurrentMapped) {
                      reorderCameraNonceRef.current += 1;
                      setReorderCameraSignal({
                        nonce: reorderCameraNonceRef.current,
                        fitAll: !isSmallScreen,
                      });
                    }
                    const sceneLabel = ctx.scene.customName?.trim() || ctx.scene.curatedSceneName?.trim();
                    const toastMsg = sceneLabel
                      ? `Moved "${sceneLabel}" to Scene ${toastTargetNum}`
                      : `Moved Scene ${currentDisplayNum} to Scene ${toastTargetNum}`;
                    onShowToast?.(toastMsg);
                  }
                };

                return (
                  <>
                    <button
                      type="button"
                      data-testid={`move-scene-left-${ctx.sceneKey}`}
                      disabled={isMoveUpDisabled}
                      title={moveUpTitle}
                      onClick={() => triggerReorder('left')}
                      className={`w-full text-left px-3.5 py-2.5 text-sm font-medium rounded-lg flex items-center gap-2.5 whitespace-nowrap transition-all ${
                        isMoveUpDisabled
                          ? 'text-zinc-500 opacity-40 cursor-not-allowed'
                          : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer'
                      }`}
                    >
                      <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">arrow_upward</span>
                      Move Up
                    </button>
                    <button
                      type="button"
                      data-testid={`move-scene-right-${ctx.sceneKey}`}
                      disabled={isMoveDownDisabled}
                      title={moveDownTitle}
                      onClick={() => triggerReorder('right')}
                      className={`w-full text-left px-3.5 py-2.5 text-sm font-medium rounded-lg flex items-center gap-2.5 whitespace-nowrap transition-all ${
                        isMoveDownDisabled
                          ? 'text-zinc-500 opacity-40 cursor-not-allowed'
                          : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 cursor-pointer'
                      }`}
                    >
                      <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">arrow_downward</span>
                      Move Down
                    </button>
                  </>
                );
              })()}

              {/* Remove Action (shown when scenes.length > 1 and not guest) */}
              {!isGuest && scenes.length > 1 && onRemoveScene && (() => {
                const divCtx = activeSceneMenuContext;
                const canExpandAbove = !isGuest && !divCtx.isLockedBridgeConnector;
                const canRenameAbove = !divCtx.isLockedBridgeConnector || divCtx.isBridgeCompleted;
                const canDimAbove = divCtx.isCurrentMapped && divCtx.curatedScenesCount >= 2;
                const idxAbove = divCtx.canonicalIdx;
                const isUntouchedDraftBridgeAbove = !divCtx.isCurrentMapped && isDraftUntouchedBridgeAtIndex(scenes, idxAbove);
                const reorderableDraftCountAbove = scenes.filter(
                  (s, scIdx) => (s.graphData?.nodes?.length ?? 0) === 0 && !isDraftUntouchedBridgeAtIndex(scenes, scIdx)
                ).length;
                const reorderableCuratedCountAbove = scenes.filter(
                  (s) => isSceneCuratedOrCompleted(s) && s.isAutoBridge !== true
                ).length;
                const canReorderAbove =
                  !isGuest &&
                  !divCtx.isLockedBridgeConnector &&
                  Boolean(onReorderScene) &&
                  ((divCtx.isCurrentMapped && reorderableCuratedCountAbove >= 2) ||
                    (!divCtx.isCurrentMapped &&
                      !isUntouchedDraftBridgeAbove &&
                      reorderableDraftCountAbove >= 2 &&
                      !pendingMiddleInsert &&
                      (findDraftReorderTargetIndex(scenes, idxAbove, 'left') !== -1 ||
                        findDraftReorderTargetIndex(scenes, idxAbove, 'right') !== -1)));
                const hasMenuItemsAboveRemove =
                  canExpandAbove || canRenameAbove || canDimAbove || canReorderAbove;
                return (
                <>
                  {hasMenuItemsAboveRemove && (
                    <div
                      data-testid="scene-menu-remove-divider"
                      className={`my-2 ${SurfaceBorderTokens.menuDivider}`}
                    />
                  )}
                  <button
                    type="button"
                    data-testid={`remove-scene-${activeSceneMenuContext.sceneKey}`}
                    onClick={() => {
                      const ctx = activeSceneMenuContext;
                      setActiveSceneMenuId(null);
                      const targetScene = scenes.find(s => (s.sceneId || s.id) === ctx.sceneKey);
                      const isMapped = isSceneCuratedOrCompleted(targetScene);
                      if (!isMapped) {
                        onRemoveScene(ctx.sceneKey);
                        return;
                      }

                      const remainingCurated = scenes.filter(
                        s => (s.sceneId || s.id) !== ctx.sceneKey && isSceneCuratedOrCompleted(s)
                      );

                      let mode: 'case_a' | 'case_b' | 'case_c' = 'case_a';
                      if (remainingCurated.length <= 1) {
                        mode = 'case_a';
                      } else {
                        const sig = computeSceneSetSignature(remainingCurated);
                        const historyMap = parseOverarchingHistory(overarchingHistory);
                        if (sig && historyMap[sig]) {
                          mode = 'case_b';
                        } else {
                          mode = 'case_c';
                        }
                      }

                      setConfirmRemoveOverwrite(false);
                      setSceneRemovalIntercept({
                        sceneId: ctx.sceneKey,
                        title: targetScene?.customName || targetScene?.curatedSceneName || targetScene?.title || targetScene?.name || `Scene ${ctx.stopNumber}`,
                        index: ctx.stopNumber,
                        mode,
                      });
                    }}
                    className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-[#ef4444] hover:bg-[#ef4444]/10 transition-all rounded-lg flex items-center gap-2.5 group cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-[18px] text-[#ef4444]">delete</span>
                    Remove
                  </button>
                </>
                );
              })()}
            </div>
          </>,
          document.body
        )}
    </div>
  );

  const tabIndex = useMemo(() => {
    if (activeTab === 'artists') return 0;
    if (activeTab === 'spiderweb') return 1;
    return 2;
  }, [activeTab]);

  const legendConfig = useMemo<Record<FilterKeys, { label: string; shape: React.ReactNode }>>(() => ({
    seed: { label: 'Root Artist', shape: <span className="material-symbols-outlined !text-[17px]" style={{ color: nodeTypeColorMap.seed, fontVariationSettings: "'FILL' 1" }}>album</span> },
    recommended: { label: 'Artist', shape: <span className="material-symbols-outlined !text-[17px]" style={{ color: nodeTypeColorMap.ai, fontVariationSettings: "'FILL' 1" }}>equalizer</span> },
    founded: { label: 'Founded', shape: <span className="material-symbols-outlined !text-[16px]" style={{ color: nodeTypeColorMap.founded, fontVariationSettings: "'FILL' 1" }}>event</span> },
    label: { label: 'Label', shape: <span className="material-symbols-outlined !text-[16px]" style={{ color: nodeTypeColorMap.label, fontVariationSettings: "'FILL' 1" }}>label</span> },
    genre: { label: 'Genre', shape: <span className="material-symbols-outlined !text-[15px]" style={{ color: nodeTypeColorMap.genre, fontVariationSettings: "'FILL' 1" }}>library_music</span> },
    country: { label: 'Origin', shape: <span className="material-symbols-outlined !text-[17px]" style={{ color: nodeTypeColorMap.country, fontVariationSettings: "'FILL' 1" }}>location_on</span> },
  }), []);
  const legendOrder = useMemo<FilterKeys[]>(() => ['seed', 'recommended', 'label', 'genre', 'country', 'founded'], []);
  const toggleFilterInternal = useCallback((filter: FilterKeys) => {
    setActiveFilters(prev => { const newState = !prev[filter]; analyticsService.track('Filter Toggled', { filter, is_active: newState }); return { ...prev, [filter]: newState }; });
    if (!onboardingProgress.step3) updateOnboarding('step3');
  }, [onboardingProgress.step3, updateOnboarding]);
  const handleGraphInteraction = useCallback(() => {
    if (!onboardingProgress.step3) updateOnboarding('step3');
  }, [onboardingProgress.step3, updateOnboarding]);
  const handleLegendInteraction = useCallback(() => {
    if (!onboardingProgress.step3) updateOnboarding('step3');
  }, [onboardingProgress.step3, updateOnboarding]);
  const handleSimulationComplete = useCallback(() => {
    setIsSimulationSettling(false);
    if (pendingCompletionFocusSceneIdRef.current) {
      const targetScene = pendingCompletionFocusSceneIdRef.current;
      pendingCompletionFocusSceneIdRef.current = null;
      hasFocusedInitialClusterRef.current = true;
      setFocusedSceneCluster({ sceneId: targetScene, timestamp: Date.now() });
      if (hasMultiCuratedScenes) {
        setCameraFocusedSceneId(targetScene);
      }
    }
  }, [hasMultiCuratedScenes]);

  const displayBadgeCount = systemError ? 0 : activeNodes.length;

  const handleDetailsAddArtist = useCallback((artist: string) => {
      const normalizedArtist = normalizeArtistMatchKey(artist);
      const current = selectedSeedArtistsRef.current;
      const isAlreadySeed = current.some(s => normalizeArtistMatchKey(s.name) === normalizedArtist);
      const next = isAlreadySeed
        ? current.filter(s => normalizeArtistMatchKey(s.name) !== normalizedArtist)
        : [...current, { name: artist, enabled: true }];
      setSelectedSeedArtists(next);
      notifySeedArtistsChange(next);
  }, [notifySeedArtistsChange]);

  const handleDetailsToggleCollapse = isSmallScreen ? NOOP_FN : toggleDetailsPanel;

  const handleDetailsAuthRequest = useCallback(() => {
      if (onSaveToDashboard) {
          onSaveToDashboard();
      } else {
          onLogin();
      }
  }, [onSaveToDashboard, onLogin]);

  const handleDetailsUpdateTasteProfile = useCallback(async (taste: UserTaste) => {
      await onUpdateProfile({ taste });
  }, [onUpdateProfile]);

  const handleDetailsOpenTasteModal = useCallback(() => {
      window.dispatchEvent(new CustomEvent('open-taste-modal'));
  }, []);

  const handleDetailsStashArtist = useCallback((artistName: string) => {
      if (!user) {
          handleDetailsAuthRequest();
          return;
      }
      const normalizedId = normalizeArtistId(artistName);
      const nodeToAdd = { id: normalizedId, type: 'artist' as const, label: titleCaseArtistId(artistName), group: 0 };
      onAddToStack(nodeToAdd);
      setIsStackDialogOpen(true);
  }, [user, handleDetailsAuthRequest, onAddToStack, setIsStackDialogOpen]);

  const handleDetailsOpenStackDrawer = useCallback(() => {
      setIsStackDialogOpen(true);
  }, [setIsStackDialogOpen]);

  const detailsPanelElement = (
      <DetailsPanel 
          projectId={projectId}
          projectName={projectName}
          scenes={scenes}
          activeSceneId={activeSceneId}
          crossSceneLinks={crossSceneLinks}
          overarchingRationale={overarchingRationale}
          overarchingZineTitle={overarchingZineTitle}
          overarchingZineIntro={overarchingZineIntro}
          overarchingZineImages={overarchingZineImages}
          zineAutoImagesSeeded={zineAutoImagesSeeded}
          onUpdateZineImages={onUpdateZineImages}
          onApplyAutoSeededZineImages={onApplyAutoSeededZineImages}
          onSwapZineImages={onSwapZineImages}
          onUpdateZineTitle={onUpdateZineTitle}
          onUpdateZineIntro={onUpdateZineIntro}
          activeDeepWebSession={effectiveDeepWebSession}
          onUpdateDeepWebSession={setDeepWebSession}
          selectedNode={selectedNode} 
          activeNodes={activeNodes} 
          isAdmin={isAdmin}
          tokenBalance={profile?.tokenBalance ?? 0}
          detailsCache={detailsCache} onUpdateDetailsCache={onUpdateDetailsCache}
          loadingNodeIds={loadingNodeIds} 
          onTogglePinNode={onTogglePinNode} 
          onReorderPinNode={onReorderPinNode}
          pinnedNodes={pinnedNodes} 
          onRefreshNode={onRefreshNode} 

          error={detailsError} 
          systemError={systemError}
          graphData={data} 
          libraryArtists={memoizedLibraryArtists} 
          seedArtists={memoizedAllSeedArtists}
          onAddArtist={handleDetailsAddArtist}
          isCollapsed={isSmallScreen ? false : isDetailsPanelCollapsed} 
          onToggleCollapse={handleDetailsToggleCollapse} 
          isSmallScreen={isSmallScreen} 
          activeMobileTab={isSmallScreen ? activeTab : undefined}
          onNodeClick={handleNodeClickInternal} 
          onNavigate={onNavigate} 
          isGlobalLoading={isLoading || Boolean(isHydrating)} 
          onCancelGlobalLoading={onCancelGeneration} 
          unreadCount={systemError ? 0 : unreadDetailsCount} 
          collapseBtnRef={isSmallScreen ? undefined : detailsCollapseBtnRef}
          detailsBodyAnchorRef={isSmallScreen ? undefined : detailsBodyAnchorRef}
          zineBtnRef={zineBtnRef}
          onZineButtonVisibilityChange={setIsZineButtonMounted}
          isMagazineViewOpen={isMagazineViewOpen} 
          onMagazineViewToggle={handleMagazineViewToggleInternal} 
          chatHistories={chatHistories} 
          onUpdateChatHistories={onUpdateChatHistories} 
          isActive={isActive} 
          onAddToStack={onAddToStack} 
          isGuest={isGuest}
          user={user}
          onAuthRequest={handleDetailsAuthRequest}
          userTaste={profile?.taste}
          onUpdateTasteProfile={handleDetailsUpdateTasteProfile}
          onShowToast={onShowToast}
          onOpenTasteModal={handleDetailsOpenTasteModal}
          onStashArtist={handleDetailsStashArtist}
          onOpenStackDrawer={handleDetailsOpenStackDrawer}
          dimmedSceneIds={dimmedSceneIds}
          dimmedDuplicateNodeIds={liveDuplicateState.dimmedNodeIdsSet}
          activeFilters={activeFilters}
          onSwapArtistArtwork={onSwapArtistArtwork}
          isPassiveSelection={isPassiveSelection}
          onCollapsedStepNode={handleCollapsedStepNode}
          gravityRootOverrides={gravityRootOverrides}
          onSelectGravityRootOverride={onSelectGravityRootOverride}
          entityNotes={entityNotes}
          onSaveEntityNote={onSaveEntityNote}
          pendingZineSectionAnchor={pendingZineSectionAnchor}
          onClearPendingZineSectionAnchor={() => setPendingZineSectionAnchor(null)}
      />
  );

  return (
    <div 
        className="absolute inset-0 flex flex-col overflow-hidden zine-print-unlock"
        style={{
            backgroundImage: 'linear-gradient(rgba(17, 17, 19, 0.8), rgba(17, 17, 19, 0.8)), url("https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg")',
            backgroundSize: 'cover',
            backgroundPosition: 'center'
        }}
    >
        <OnboardingTooltip stepId="step1" isVisible={visibleTooltips.step1} content="Type a root artist or pick from your Library to start." position="bottom" anchorRef={artistInputRef} onDismiss={() => updateOnboarding('step1')} />
        <OnboardingTooltip stepId="step2" isVisible={visibleTooltips.step2} content="Build your Zcene now, or add another scene to blend with a Bridge." position="top" anchorRef={createZceneBtnRef} onDismiss={() => updateOnboarding('step2')} />
        <OnboardingTooltip stepId="step3" isVisible={visibleTooltips.step3} content="Pan and zoom the map, or toggle filters to focus your view." position={isSmallScreen || isDesktopLegendCompact ? "right-bottom" : "bottom"} anchorRef={isSmallScreen ? mobileFilterBtnRef : (isDesktopLegendCompact ? desktopFilterBtnRef : desktopLegendAreaRef)} onDismiss={() => updateOnboarding('step3')} />
        <OnboardingTooltip stepId="step5" isVisible={visibleTooltips.step5} content="Explore Deep Cuts for bios, Gravity, Selected Works, and audio previews." position={isSmallScreen ? "top" : "left"} anchorRef={isSmallScreen ? deepCutTabRef : detailsBodyAnchorRef} safeInsets={isSmallScreen ? { right: 68 } : undefined} onDismiss={() => updateOnboarding('step5')} />
        <OnboardingTooltip stepId="step6" isVisible={visibleTooltips.step6} content="Open the Zine to read full editorials and customize with photos and notes." position="top" anchorRef={zineBtnRef} safeInsets={{ right: 16, left: 16 }} onDismiss={() => updateOnboarding('step6')} />

        <input type="file" accept=".csv,.txt,.xml" ref={fileInputRef} onChange={handleFileChange} className="hidden" />
        <LibraryDialog
            isOpen={isLibraryDialogOpen}
            onClose={() => { setIsLibraryDialogOpen(false); handlePostRootCommit(libraryOpenInitialSeedCountRef.current, selectedSeedArtists.filter(a => a.enabled).length); }}
            libraryArtists={libraryArtists}
            selectedArtistSceneLabels={projectArtistSceneLabelsMap}
            activeSceneName={activeSceneDisplayName}
            showActiveSceneTarget={orderedSceneEntries.length > 1}
            onArtistToggle={handleLibraryArtistToggle}
            uniqueGenres={uniqueGenres}
            artistGenreMap={artistGenreMap}
            fileInputRef={fileInputRef}
            onTriggerClear={() => setShowConfirmDelete(true)}
        />
        <LimitReachedDialog isOpen={showLimitDialog} onClose={() => setShowLimitDialog(false)} />
        <UpdateInterceptModal 
            isOpen={isUpdateModalOpen}
            onClose={() => setIsUpdateModalOpen(false)}
            confirmOverwrite={confirmOverwrite}
            setConfirmOverwrite={setConfirmOverwrite}
            onOverwrite={() => {
                setIsUpdateModalOpen(false);
                onRegenerate(pendingUpdateSeed);
                if (!onboardingProgress.step2) updateOnboarding('step2');
            }}
            onSaveAsNew={() => {
                setIsUpdateModalOpen(false);
                if (onFork) onFork(pendingUpdateSeed);
                if (!onboardingProgress.step2) updateOnboarding('step2');
            }}
        />
        {showConfirmDelete && <ConfirmDeleteModal />}
        <UpdateInterceptModal 
            isOpen={Boolean(sceneRemovalIntercept)}
            onClose={() => setSceneRemovalIntercept(null)}
            title="Update Zcene"
            description={
              sceneRemovalIntercept?.mode === 'case_a'
                ? "Removing this scene will return this project to a single scene. Would you like to overwrite this Zcene or save as a new Zcene?"
                : sceneRemovalIntercept?.mode === 'case_b'
                  ? "Removing this scene will restore the previous Overarching Editorial for the remaining scenes. Would you like to overwrite this Zcene or save as a new Zcene?"
                  : "Removing this scene requires synthesizing a new Overarching Editorial for the remaining scenes (5 Tokens, ~1–2 min). Would you like to overwrite this Zcene or save as a new Zcene?"
            }
            confirmOverwrite={confirmRemoveOverwrite}
            setConfirmOverwrite={setConfirmRemoveOverwrite}
            onOverwrite={() => {
              const sid = sceneRemovalIntercept?.sceneId;
              setSceneRemovalIntercept(null);
              autoInitializedCrossoverKeysRef.current = new Set();
              setDimmedSceneIds([]);
              setDimmedDuplicateSceneIds([]);
              if (sid) onRemoveScene?.(sid, 'overwrite');
            }}
            onSaveAsNew={() => {
              const sid = sceneRemovalIntercept?.sceneId;
              setSceneRemovalIntercept(null);
              autoInitializedCrossoverKeysRef.current = new Set();
              setDimmedSceneIds([]);
              setDimmedDuplicateSceneIds([]);
              if (sid) onRemoveScene?.(sid, 'fork');
            }}
        />

        {sceneToRename && (
          <ModalBackdrop className="z-[110]" onClick={() => setSceneToRename(null)}>
            <ModalContainer className="text-left">
              <ModalHeader>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">edit</span>
                  <h3 className={MODAL_TITLE_CLASS}>Rename Scene</h3>
                </div>
                <ModalCloseButton onClick={() => setSceneToRename(null)} ariaLabel="Close" />
              </ModalHeader>

              <ModalBody className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">
                    Name
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {sceneRenameInput.length}/{INPUT_LIMITS.SCENE_NAME}
                  </span>
                </div>
                <input 
                  type="text" 
                  maxLength={INPUT_LIMITS.SCENE_NAME}
                  value={sceneRenameInput}
                  onChange={(e) => setSceneRenameInput(e.target.value)}
                  autoFocus
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  placeholder={`Scene ${sceneToRename.index}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      onRenameScene?.(sceneToRename.sceneId, clampText(sceneRenameInput, INPUT_LIMITS.SCENE_NAME));
                      setSceneToRename(null);
                    }
                  }}
                  className={`w-full h-10 appearance-none rounded-xl ${SurfaceBorderTokens.recessedInput} py-2 px-4 text-sm text-white placeholder:text-zinc-500`} 
                />
              </ModalBody>

              <ModalFooter>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => setSceneToRename(null)}
                  className="!px-4"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => {
                    onRenameScene?.(sceneToRename.sceneId, clampText(sceneRenameInput, INPUT_LIMITS.SCENE_NAME));
                    setSceneToRename(null);
                  }}
                >
                  Save
                </Button>
              </ModalFooter>
            </ModalContainer>
          </ModalBackdrop>
        )}
        
        <Header
            user={user}
            onLogoClick={onLogoClick}
            view="graph"
            projectName={projectName}
            onProjectNameChange={onProjectNameChange}
            isSmallScreen={isSmallScreen}
            isMagazineViewOpen={isMagazineViewOpen}
            stackCount={stackCount}
            isStackNew={isStackNew}
            onOpenStack={() => { setIsStackDialogOpen(true); if (stackCount !== lastViewedStackCount) onUpdateLastViewedStackCount(stackCount); }}
            onShare={handleShareZcene}
            isSharing={isSharing || isSharingZcene}
            isCopied={isCopied}
            onNavigate={onNavigate}
            onLogout={onLogout}
            onDeleteAccount={() => onDeleteAccount?.()}
            isProfileOpen={isProfileOpen}
            setIsProfileOpen={setIsProfileOpen}
            isDeleteAccountModalOpen={isDeleteAccountModalOpen}
            setIsDeleteAccountModalOpen={setIsDeleteAccountModalOpen}
            isMenuOpen={isMenuOpen}
            setIsMenuOpen={setIsMenuOpen}
            isAdmin={isAdmin}
            isGuest={isGuest}
            onLogin={onLogin}
            userTaste={profile?.taste}
            onSaveTaste={async (taste) => {
              await onUpdateProfile({ taste });
            }}
            onRestartWalkthrough={handleRestartWalkthrough}
            tokenBalance={profile?.tokenBalance ?? 0}
            isActive={isActive}
        />

        {isSmallScreen ? (
            <>
                <div className={`flex-grow flex-shrink min-h-0 flex flex-col overflow-hidden relative ${isMagazineViewOpen ? 'print:hidden' : ''}`}>
                    <div ref={mobileTabContainerRef} className="flex-grow overflow-hidden relative z-10 min-h-0" style={{ overscrollBehaviorY: 'contain' }}>
                        <div className="flex h-full transition-transform duration-300 ease-in-out" style={{ transform: `translateX(-${tabIndex * 100}%)` }}>
                            <div className="w-full flex-shrink-0 flex flex-col min-h-0 overflow-hidden relative">{ArtistsPanelContent}</div>
                            <div className="w-full flex-shrink-0 flex flex-col min-h-0 overflow-hidden relative">
                                <div className="h-full flex flex-col overflow-hidden">

                                    <div className="flex-grow relative min-h-0 bg-zinc-900" ref={mobileGraphAreaRef}>{(isLoading || isHydrating || (data.nodes.length > 0 && isSimulationSettling)) && (<div className="absolute inset-0 bg-zinc-900/60 backdrop-blur-md z-[90] flex flex-col items-center justify-center gap-4 pointer-events-auto px-6 sm:px-8"><LoadingSpinner subtext={loadingSubtext} /></div>)}{isFirstGeneration && !(isLoading || isHydrating || (data.nodes.length > 0 && isSimulationSettling)) && (<div className="absolute inset-0 z-10 flex items-center justify-center text-center p-8 pointer-events-none"><ZceneEmptyState onNavigate={onNavigate} /></div>)}{data.nodes.length > 0 && (<MusicGraph data={data} libraryArtists={memoizedLibraryArtists} seedArtists={memoizedSeedArtists} activeNodes={activeNodes} pinnedNodes={pinnedNodes} onNodeClick={handleNodeClickInternal} onMobileBannerStep={handleMobileBannerStep} selectedNode={selectedNode} peekedNode={peekedNode} isSmallScreen={isSmallScreen} isPassiveSelection={isPassiveSelection} isMagazineViewOpen={isMagazineViewOpen} activeFilters={activeFilters} searchQuery={searchQuery} setSearchQuery={setSearchQuery} toggleFilter={toggleFilterInternal} legendConfig={legendConfig} legendOrder={legendOrder} legendRef={mobileLegendAreaRef} compactFilterBtnRef={mobileFilterBtnRef} onInteraction={handleGraphInteraction} onLegendInteraction={handleLegendInteraction} isGuest={isGuest} detailsCache={detailsCache} isActive={isActive} scenes={scenes} activeSceneId={activeSceneId} crossSceneLinks={crossSceneLinks} focusedSceneCluster={focusedSceneCluster} cameraFocusedSceneId={effectiveCameraFocusedSceneId} onCameraSceneFocusChange={setCameraFocusedSceneId} onJumpToScene={handleJumpToScene} sceneStopNumbers={sceneStopNumbers} reorderCameraSignal={reorderCameraSignal} dimmedSceneIds={dimmedSceneIds} dimmedDuplicateSceneIds={dimmedDuplicateSceneIds} sceneDuplicateCounts={sceneDuplicateCounts} onToggleDimScene={toggleDimScene} onToggleDimDuplicates={toggleDimDuplicates} onSimulationComplete={handleSimulationComplete} onCoordinatesSettled={onCoordinatesSettled} />)}</div>
                                </div>
                            </div>
                            <div className={`w-full flex-shrink-0 h-full flex flex-col min-h-0 overflow-hidden relative`}>
                                <div className="h-full flex flex-col overflow-hidden bg-zinc-900" style={{ overscrollBehaviorY: 'contain' }}>
                                    {!isMagazineViewOpen && detailsPanelElement}
                                </div>
                            </div>
                        </div>
                    </div>
                </div>


                {/* Mobile Floating Navigation Bar */}
                <div
                    data-testid="mobile-bottom-nav"
                    className={`fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-sm md:hidden transition-all duration-300 ease-in-out print:hidden ${isMagazineViewOpen ? 'opacity-0 pointer-events-none translate-y-4' : 'opacity-100 pointer-events-auto translate-y-0'}`}
                >
                    <nav className="flex items-center justify-between gap-1 p-1 bg-zinc-950/95 backdrop-blur-md border border-zinc-700/90 rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]">
                        {(['artists', 'spiderweb', 'details'] as MobileTab[]).map(tab => {
                            const isActive = activeTab === tab;
                            const totalDetails = displayBadgeCount;
                            const label = tab === 'details' ? 'Deep Cuts' : tab === 'artists' ? 'Roots' : 'Connections';
                            return (
                                <button
                                    key={tab}
                                    ref={tab === 'details' ? deepCutTabRef : null}
                                    onClick={() => {
                                        setActiveTab(tab);
                                        if (tab === 'details' && !onboardingProgress.step5) {
                                            updateOnboarding('step5');
                                        }
                                    }}
                                    className={`flex-auto min-w-0 flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold uppercase tracking-wide transition-[color,background-color,border-color,transform] duration-200 touch-manipulation select-none cursor-pointer active:scale-95 ${
                                        isActive
                                            ? 'bg-zinc-800 text-primary shadow-sm border border-zinc-700/70'
                                            : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                                    }`}
                                >
                                    <span className="truncate">{label}</span>
                                    {tab === 'artists' && (
                                        <ContextualIndicator size="sm" state={isArtistPending ? 'action' : 'passive'} data-testid="roots-mobile-tab-count" className="shadow-sm">
                                            {boardUniqueRootArtistsCount}
                                        </ContextualIndicator>
                                    )}
                                    {tab === 'details' && (
                                        <ContextualIndicator size="sm" state={unreadDetailsCount > 0 ? 'action' : 'passive'} className="shadow-sm">
                                            {totalDetails}
                                        </ContextualIndicator>
                                    )}
                                </button>
                            );
                        })}
                    </nav>
                </div>
            </>
        ) : (() => {
            const effectiveLeftPanelWidth = isLeftPanelCollapsed
              ? COLLAPSED_WIDTH
              : (leftPanelWidth > COLLAPSED_WIDTH ? leftPanelWidth : leftPanelPreCollapseWidth.current);
            const effectiveRightPanelWidth = isDetailsPanelCollapsed
              ? COLLAPSED_WIDTH
              : (rightPanelWidth > COLLAPSED_WIDTH ? rightPanelWidth : rightPanelPreCollapseWidth.current);
            return (
            <main className={`flex-grow flex flex-row relative min-h-0 ${LayoutSizes.workspaceFrame} zine-print-unlock`}>
                <aside data-testid="desktop-roots-panel" style={{ width: `${effectiveLeftPanelWidth}px` }} className={`relative h-full z-50 flex flex-col flex-shrink-0 bg-zinc-900 border border-zinc-600/50 ${suppressLeftTransition ? 'transition-none' : 'transition-all duration-300 ease-in-out'} overflow-hidden min-h-0 rounded-2xl print:hidden ${isMagazineViewOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                    {!isLeftPanelCollapsed && (<div onMouseDown={handleMouseDown('left')} className="absolute top-0 right-0 h-full w-2 cursor-col-resize select-none touch-none z-[100] group" aria-label="Resize left panel" role="separator"><div className="w-full h-full bg-transparent group-hover:bg-primary/20 transition-colors"></div></div>)}
                    <div className={`${LayoutSizes.headerBar} flex-shrink-0 border-b border-zinc-600/50 flex items-center relative z-[60] ${isLeftPanelCollapsed ? 'justify-center px-1' : 'justify-between px-4'}`}>{!isLeftPanelCollapsed && (<div className="flex items-center gap-2 overflow-hidden"><h2 className={TypographyTokens.panelTitle}>Roots</h2><ContextualIndicator size="md" state={isArtistPending ? 'action' : 'passive'} data-testid="roots-header-count" className="shadow-sm">{boardUniqueRootArtistsCount}</ContextualIndicator></div>)}<RailTooltip content="Expand Roots" placement="right" disabled={!isLeftPanelCollapsed}><button type="button" onClick={handleToggleLeftPanel} aria-label={isLeftPanelCollapsed ? "Expand Roots" : "Collapse Roots"} title={isLeftPanelCollapsed ? undefined : "Collapse Panel"} className={`relative z-[70] pointer-events-auto ${RailGhostButtonStyles}`}><span className="material-symbols-outlined !text-[18px]">{isLeftPanelCollapsed ? 'left_panel_open' : 'left_panel_close'}</span></button></RailTooltip></div>
                    {isLeftPanelCollapsed ? (<div data-testid="roots-collapsed-rail" className="flex-1 min-h-0 flex flex-col items-center pt-3 pb-6 text-zinc-400"><div className="flex-1 min-h-0 w-full flex flex-col items-center justify-start gap-1.5 overflow-y-auto scrollbar-hide">{hasMultiCuratedScenes && curatedSceneEntries.map((entry) => { const isFocused = effectiveCameraFocusedSceneId === entry.sceneKey; const isDimmed = dimmedSceneIdSet.has(entry.sceneKey); const railNumber = entry.visualStopNumber ?? entry.stopNumber; const sceneLabel = getSceneDisplayName(entry.scene, railNumber - 1); const tooltipText = isDimmed ? `${sceneLabel} (Dimmed)` : sceneLabel; return (<RailTooltip key={entry.sceneKey} content={tooltipText} placement="right"><button type="button" data-testid={`roots-collapsed-scene-${entry.sceneKey}`} data-focused={isFocused ? 'true' : 'false'} aria-label={`Jump to ${tooltipText}`} aria-pressed={isFocused} onClick={() => handleJumpToScene(entry.sceneKey)} className={`${isFocused ? RailGhostButtonSelectedStyles : RailGhostButtonStyles} font-mono text-xs font-semibold tabular-nums`}>{railNumber}</button></RailTooltip>); })}</div><div className="shrink-0 pt-4 flex items-center justify-center"><RailTooltip content={createButtonLabel} placement="right"><button type="button" onClick={handleApplyChanges} disabled={!isArtistPending || isLoading || isOverLimit || isPreFlightChecking} aria-label={createButtonLabel} className="group"><ContextualIndicator size="lg" state={isArtistPending ? 'action' : 'passive'} data-testid="roots-collapsed-count" className={boardUniqueRootArtistsCount === 0 ? 'opacity-100' : 'group-active:scale-95'}>{boardUniqueRootArtistsCount}</ContextualIndicator></button></RailTooltip></div></div>) : ( <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col">{ArtistsPanelContent}</div> )}
                </aside>

                <div ref={centerColumnRef} className={`flex-1 min-w-0 flex flex-col gap-4 relative z-10 transition-opacity duration-300 print:hidden ${isMagazineViewOpen ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}>
                    <div className="flex-1 relative min-h-0 flex flex-col bg-zinc-900 border border-zinc-600/50 overflow-hidden rounded-2xl">
                        <div className={`${LayoutSizes.headerBar} px-4 flex-shrink-0 border-b border-zinc-600/50 flex items-center justify-between overflow-hidden`}><h2 className={TypographyTokens.panelTitle}>Connections</h2></div>
                        <div className="flex-grow relative min-h-0" ref={desktopGraphAreaRef}>{(isLoading || isHydrating || (data.nodes.length > 0 && isSimulationSettling)) && (<div className="absolute inset-0 bg-zinc-900/60 backdrop-blur-md z-[90] flex flex-col items-center justify-center gap-4 pointer-events-auto px-6 sm:px-8"><LoadingSpinner subtext={loadingSubtext} /></div>)}{isFirstGeneration && !(isLoading || isHydrating || (data.nodes.length > 0 && isSimulationSettling)) && (<div className="absolute inset-0 z-10 flex items-center justify-center text-center p-8 pointer-events-none"><ZceneEmptyState onNavigate={onNavigate} /></div>)}{data.nodes.length > 0 && (<MusicGraph data={data} libraryArtists={memoizedLibraryArtists} seedArtists={memoizedSeedArtists} activeNodes={activeNodes} pinnedNodes={pinnedNodes} onNodeClick={handleNodeClickInternal} onMobileBannerStep={handleMobileBannerStep} selectedNode={selectedNode} peekedNode={peekedNode} isSmallScreen={isSmallScreen} isPassiveSelection={isPassiveSelection} isMagazineViewOpen={isMagazineViewOpen} activeFilters={activeFilters} searchQuery={searchQuery} setSearchQuery={setSearchQuery} toggleFilter={toggleFilterInternal} legendConfig={legendConfig} legendOrder={legendOrder} legendRef={desktopLegendAreaRef} compactFilterBtnRef={desktopFilterBtnRef} onCompactModeChange={setIsDesktopLegendCompact} onInteraction={handleGraphInteraction} onLegendInteraction={handleLegendInteraction} isGuest={isGuest} detailsCache={detailsCache} isActive={isActive} scenes={scenes} activeSceneId={activeSceneId} crossSceneLinks={crossSceneLinks} focusedSceneCluster={focusedSceneCluster} cameraFocusedSceneId={effectiveCameraFocusedSceneId} onCameraSceneFocusChange={setCameraFocusedSceneId} onJumpToScene={handleJumpToScene} sceneStopNumbers={sceneStopNumbers} reorderCameraSignal={reorderCameraSignal} dimmedSceneIds={dimmedSceneIds} dimmedDuplicateSceneIds={dimmedDuplicateSceneIds} sceneDuplicateCounts={sceneDuplicateCounts} onToggleDimScene={toggleDimScene} onToggleDimDuplicates={toggleDimDuplicates} onSimulationComplete={handleSimulationComplete} onCoordinatesSettled={onCoordinatesSettled} />)}</div>
                    </div>
                </div>
                
                <aside data-zine-overlay={isMagazineViewOpen ? 'true' : undefined} style={isMagazineViewOpen ? {} : { width: `${effectiveRightPanelWidth}px` }} className={`z-50 flex flex-col flex-shrink-0 outline-none transition-colors duration-200 ease-in-out ${isMagazineViewOpen ? 'fixed inset-0 top-0 left-0 m-0 w-screen h-screen z-[1000] bg-zinc-900 border border-zinc-900 zine-print-unlock print:static print:inset-auto print:w-auto print:h-auto print:block print:overflow-visible' : 'relative h-full bg-zinc-900 border border-zinc-600/50 overflow-hidden rounded-2xl'}`}>
                       {!isDetailsPanelCollapsed && !isMagazineViewOpen && (
                         <div onMouseDown={handleMouseDown('right')} className="absolute top-0 left-0 h-full w-2 cursor-col-resize select-none touch-none z-[100] group print:hidden" aria-label="Resize right panel" role="separator">
                           <div className="w-full h-full bg-transparent group-hover:bg-primary/20 transition-colors"></div>
                         </div>
                       )}
                       <div className="relative flex-1 min-h-0 overflow-hidden flex flex-col zine-print-unlock">
                            {detailsPanelElement}
                       </div>
                </aside>
            </main>
            );
        })()}
        {isSmallScreen && isMagazineViewOpen && (
            <div data-zine-overlay="true" className="fixed inset-0 z-[1000] bg-zinc-900 overflow-hidden overscroll-contain zine-print-unlock">
                {detailsPanelElement}
            </div>
        )}
    </div>
  );
};

export default React.memo(GraphPage);