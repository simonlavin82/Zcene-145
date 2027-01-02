import type { SonicDna, SonicDnaAxis } from './shared/gravity';
import type { OnboardingProgress } from './utils/onboardingStatus';
export type { SonicDna, SonicDnaAxis, OnboardingProgress };

export enum View {
  Home = 'home',
  Dashboard = 'dashboard',
  Graph = 'graph',
  Help = 'help',
  Terms = 'terms',
  StyleGuide = 'styleguide',
  Engine = 'engine',
  Analytics = 'analytics',
  Trash = 'trash',
}

export interface Node {
  id: string;
  canonicalId?: string;
  sceneId?: string;
  sceneIndex?: number;
  isSceneSeed?: boolean;
  label?: string;
  type: 'artist' | 'genre' | 'label' | 'country' | 'founded';
  group: number;
  origin?: string;
  originGranularity?: 'city' | 'country';
  countryIso?: string;
  countryName?: string;
  cityKey?: string;
  isLoading?: boolean;
  isPending?: boolean;
  isSeed?: boolean;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number | null;
  fy?: number | null;
  narrativeSnippet?: string;
}

export interface Link {
  source: string | Node;
  target: string | Node;
  value: number;
  weight?: number;
  forwardContext?: string;
  inverseContext?: string;
  context?: string;
  sceneId?: string;
  isCrossSceneBridge?: boolean;
  bridgeType?: 'identity' | 'sonic_lineage';
  sourceSceneId?: string;
  targetSceneId?: string;
  sourceNodeId?: string;
  targetNodeId?: string;
}

export interface GraphData {
  nodes: Node[];
  links: Link[];
  synthesisRationale?: string;
  wasLayoutHealed?: boolean;
}

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
  timestamp?: number;
}

export interface NodeDetails {
  _isStub?: boolean;
  summary: string;
  imageUrl?: string;
  details: {
    genre?: string;
    style?: string;
    origin?: string;
    artist?: string;
    founded?: string;
    labels?: string[];
    notableArtists?: string[];
    notableArtistNotes?: Record<string, string>;
    parentLabel?: string | null;
    parentLabelSlug?: string | null;
  };
  members?: string[];
  memberSlugs?: string[];
  producers?: string[];
  producerSlugs?: string[];
  founders?: string[];
  founderSlugs?: string[];
  links: Array<{
    site: string;
    url: string | null;
  }>;
  tourInfo?: string;
  discography?: Array<{
    albumName: string;
    releaseYear: string;
    itunesCollectionId?: number;
    previewUrl?: string | null;
    isEssential?: boolean;
  }>;
  recommendationReason?: string;
  youtubeVideoId?: string;
  youtubeSearchQuery?: string;
  groundingLinks?: Array<{
    title: string;
    url: string;
  }>;
  synthesisRationale?: string;
  _isSentinel?: boolean;
  itunesArtistId?: number | null;
  heroItunesCollectionId?: number | null;
  defaultImageUrl?: string | null;
  defaultHeroItunesCollectionId?: number | null;
  itunesScrapeVersion?: number;
  previewUrl?: string | null;
  previewTrackName?: string | null;
  previewCollectionId?: number | null;
  sonicDna?: SonicDna;
}

export interface ParsedArtist {
  name: string;
  dateAdded: Date | null;
}

export interface GraphSettings {
  linkDistance: number; // 1-5 scale
  nodeSize: number; // 1-5 scale
}

export interface StackItem {
  id: string;
  type: string;
  dateSaved: number;
  /** @deprecated Legacy external link field on older Firestore docs; no longer written. */
  link?: string;
  discoveredVia?: string;
  docId?: string;
  displayName?: string;
  status?: 'active' | 'archived';
  archivedAt?: number;
}

/** A lean position reference stored inside a user project's canvasLayout (artist/label nodes). */
export interface CanvasNodeRef {
  nodeId: string;
  id?: string;
  canonicalId?: string;
  sceneId?: string;
  type?: 'artist' | 'label' | 'genre' | 'year' | 'country' | 'founded';
  x?: number;
  y?: number;
  fx?: number | null;
  fy?: number | null;
}

export interface SceneCenterOffset {
  x: number; // Deterministic cluster center X: 1000 + sceneIndex * 1200
  y: number; // Deterministic cluster center Y: 1000
}

export interface ZineImageSlot {
  url: string;
  caption?: string;
  credit?: string;
  /** @deprecated Legacy column-level offset; migrated to block-indexed slot i + 1 by normalizeZineImages */
  blockOffset?: 0 | 1;
}

export type ZineEditorialImageEntry = string | ZineImageSlot | null;
export type ZineEditorialImages = ZineEditorialImageEntry[];

export interface ProjectScene {
  id?: string;                        // Alias of sceneId ('scene-1', 'scene-2', ...)
  sceneId: string;                    // Deterministic slug: 'scene-1', 'scene-2', ...
  sceneIndex: number;                 // 0-based ordinal index (0, 1, 2, ...)
  title: string;                      // Default: seed names joined by ' + '
  name?: string;                      // Alias of title for UI/legacy compatibility
  customName?: string;                // Optional user-defined display name (overrides 'Scene N' in UI)
  curatedSceneName?: string;          // Optional short AI-generated micro-scene name (1-3 words, <= 20 chars; separate from user customName)
  seedArtists: string;                // '::'-delimited seeds for this Scene
  curatedSeedArtists?: string;        // Frozen baseline seeds used to curate this scene's graphData
  seedIds: string[];                  // Canonical geographically-suffixed IDs
  seedArtistIds?: string[];           // Alias of seedIds
  activeNodes?: string[];             // Optional per-scene active canonical entity IDs
  discoveryFilters: DiscoveryFilters; // Per-scene 3-Tier Anchors (Era, Origin, Genre, Label)
  curatedDiscoveryFilters?: DiscoveryFilters; // Frozen baseline filters used to curate this scene
  graphData: GraphData;               // Un-namespaced canonical scene topology
  synthesisRationale: string;         // Scene-specific Zine editorial markdown
  zineTitle?: string;                 // Optional owner-curated custom editorial headline for this Scene in Zine view (defaults to scene seeds)
  zineIntro?: string;                 // Optional owner-curated intro / dedication note for this Scene's Zine editorial
  zineImages?: ZineEditorialImages;   // Optional up to MAX_ZINE_IMAGE_SLOTS (8) per-block Zine editorial image slots (url | { url, caption })
  zineAutoImagesSeeded?: boolean;     // One-time lazy Wikidata P2850 auto-seed marker so removed photos never reappear
  artistSnippets?: Record<string, string>; // Scene-specific 1-sentence epicenter hooks keyed by canonical ID
  centerOffset: SceneCenterOffset;    // { x: 1000 + sceneIndex * 1200, y: 1000 }
  status: 'unmapped' | 'curating' | 'ready' | 'failed' | 'completed' | 'idle';
  pathway?: 'direct_hit' | 'root_generation' | 'complex_generation';
  generationType?: string;
  isAutoBridge?: boolean;
  bridgeSourceSceneIds?: [string, string];
  bridgeOutcome?: 'populated' | 'direct_connection' | 'no_bridge' | 'degraded';
  bridgeCorridorRationale?: string;
  bridgeCrossSceneLinks?: CrossSceneLink[];
  updatedAt: number;
}

export interface CrossSceneLink {
  id: string;                         // `${sourceSceneId}::${sourceCanonicalId}--${targetSceneId}::${targetCanonicalId}`
  source?: string;                    // Optional D3 link source alias
  target?: string;                    // Optional D3 link target alias
  sourceSceneId: string;
  targetSceneId: string;
  fromSceneId?: string;               // Alias of sourceSceneId
  toSceneId?: string;                 // Alias of targetSceneId
  sourceNodeId: string;               // Namespaced canvas node ID: e.g. 'scene-1::jimmy-eat-world-us'
  targetNodeId: string;               // Namespaced canvas node ID: e.g. 'scene-2::jimmy-eat-world-us'
  fromNodeId?: string;                // Alias of sourceCanonicalId
  toNodeId?: string;                  // Alias of targetCanonicalId
  sourceCanonicalId: string;          // e.g. 'jimmy-eat-world-us'
  targetCanonicalId: string;          // e.g. 'jimmy-eat-world-us'
  bridgeType: 'identity' | 'sonic_lineage';
  forwardContext: string;             // 3-8 word directional predicate (Rule 26) omitting both entity names
  inverseContext: string;             // 3-8 word inverse predicate omitting both entity names
  weight: number;                     // 1.0 for 'identity'; 0.4-0.95 for 'sonic_lineage'
}

/**
 * Top-level Firestore 'artists' collection document — per-artist isolated cache entry.
 *
 * STRICT ISOLATION RULE (cacheVersion 4):
 *   - `nodes` contains ONLY the artist's own node plus its direct structural metadata
 *     nodes (genre, label, country, founded).
 *   - `links` contains ONLY the links between this artist and its own metadata nodes.
 *   - Cross-artist session edges (e.g. "End It → Spaced") are NEVER stored here.
 *     They are computed dynamically by the D3 graph state engine at render time.
 */
export interface ArtistCacheEntry {
  artistId?: string;       // Normalized Firestore-safe slug, e.g. "end-it"
  labelId?: string;        // Normalized label slug, e.g. "relapse-records"
  cacheKey?: string;       // Composite cache key
  seedArtists?: string;    // Canonical name as returned by the AI, e.g. "End It"
  seedLabels?: string;
  graphData?: string | null; // Optional for labels (labels do not own graph blobs)
  cacheVersion: number;    // Schema version
  createdAt?: any;         // serverTimestamp()
  updatedAt?: any;         // serverTimestamp()
  hitCount: number;
  detailsCache?: string;   // JSON string or raw text of NodeDetails/bio
  filters?: DiscoveryFilters;
  isDeep?: boolean;
  synthesisRationale?: string;
  curatedSceneName?: string;
  // --- Evolved Stub Routing Fields ---
  _isStub?: boolean;
  isAmbiguous?: boolean;
  redirectTo?: string | null;
  candidates?: DisambiguationCandidateStub[];
  /**
   * DATASET INTEGRITY LOCK — Staging → Verified Protocol.
   *
   * Set by the Cloud Function (onCurationJobCreated) to track the write lifecycle
   * of every global /artists/{id} and /labels/{id} document:
   *
   *   'in_progress' — Staging placeholder. Hydration is running on the Cloud Function.
   *                   Clients MUST treat this as a cache miss (isCacheDocumentVerified = false).
   *   'verified'    — Atomic completion seal. All hydration (graphData, detailsCache,
   *                   YouTube, imageUrl) passed schema validation. Safe to serve globally.
   *   'failed'      — Seed validation failed. Document is corrupt. Treat as cache miss.
   *
   * Legacy documents without this field are trusted as verified for backward compatibility.
   * The Cloud Function writes 'in_progress' first, then replaces the entire document
   * atomically with the full payload and 'verified' at the end. No partial state ever
   * reaches 'verified'. See onCurationJobCreated.ts § INTEGRITY LOCK for implementation.
   */
  dataIntegrityStatus?: 'in_progress' | 'verified' | 'failed';
  /** ISO timestamp of when the in_progress staging lock was acquired. Used by
   *  isCacheDocumentVerified to detect stale locks from crashed Cloud Functions (>15 min). */
  integrityLockedAt?: string;
}

export interface DisambiguationCandidateStub {
  id: string;                    // e.g. "darko-us"
  name: string;                  // e.g. "Darko US"
  origin: string;                // e.g. "United States"
  genre: string;                 // e.g. "Deathcore"
  disambiguationSnippet?: string;// e.g. "American deathcore project formed in 2020"
  isVerifiedEntity?: boolean;
  itunesArtistId?: number | null;
}

export interface OverarchingHistoryEntry {
  sceneSignature: string;          // Deterministic canonical signature of the curated scene combination
  overarchingRationale: string;    // Master Overarching Zine Editorial markdown
  overarchingZineTitle?: string;   // Optional custom H1 editorial headline
  overarchingZineIntro?: string;   // Optional custom intro / dedication note
  overarchingZineImages?: ZineEditorialImages; // Up to 8 image slots (MAX_ZINE_IMAGE_SLOTS)
  crossSceneLinks?: CrossSceneLink[]; // Sonic lineage + identity bridges (sanitized per [Rule 29])
  archivedAt: string;              // ISO timestamp
  sceneCount: number;              // e.g. 2, 3
  sceneSeeds: string[];            // Human display seed titles for audit/debugging
}

export interface Project {
  id: string;
  name: string;
  schemaVersion?: 43 | number;
  scenes?: string | ProjectScene[] | null;         // V43 Authoritative Multi-Scene array (JSON or parsed)
  activeSceneId?: string;                          // Currently focused Scene in ROOTS panel (e.g. 'scene-1')
  overarchingRationale?: string | null;            // Master Overarching Zine Editorial (when scenes.length >= 2)
  overarchingZineTitle?: string | null;            // Optional owner-curated custom H1 editorial headline for Overarching Zine (defaults to project.name)
  overarchingZineIntro?: string | null;            // Optional owner-curated intro / dedication note below H1 Zine title
  overarchingZineImages?: ZineEditorialImages;     // Optional up to MAX_ZINE_IMAGE_SLOTS (8) per-block image slots for Overarching Zine editorial
  zineAutoImagesSeeded?: boolean;                  // One-time lazy Wikidata P2850 auto-seed marker so removed photos never reappear
  overarchingHistory?: Record<string, OverarchingHistoryEntry> | string | null; // Archived Overarching Zines keyed by sceneSignature
  crossSceneLinks?: string | CrossSceneLink[] | null; // Deterministic identity + AI sonic_lineage cross-scene bridges
  seedArtistIds?: string[];                        // Union of all scene.seedIds across all scenes
  sceneCount?: number;
  seedArtists: string;
  // --- Phase 1+: per-artist reference fields ---
  /** Array of normalized artist IDs pointing to individual /artists/{id} cache docs. */
  artistIds?: string[];     // e.g. ['buggin', 'end-it', 'spaced']
  /** Array of normalized label IDs pointing to individual /labels/{id} cache docs. */
  labelIds?: string[];      // e.g. ['relapse-records', 'armageddon-label']
  canvasLayout?: string | null;    // JSON CanvasNodeRef[] — namespaced scene-k::canonicalId positions; nullified on Stage 2 compaction
  // --- DEPRECATED (Phase 1): compound cacheKey — kept for backward-compatible reads of old project docs ---
  /** @deprecated Use `artistIds` instead. Retained for backward-compatible hydration of legacy projects. */
  cacheKey?: string;
  // --- LEGACY: full blob fallback for very old project docs ---
  graphData?: string | null;
  detailsCache?: string | null;    // JSON Map; nullified on Stage 2 compaction
  // --- Always present ---
  activeNodes: string[];
  pinnedNodes?: string[];
  gravityRootOverrides?: Record<string, string>;
  entityNotes?: Record<string, string | { text: string; color?: 'yellow' | 'pink' | 'orange' | 'teal' | 'sky' | 'purple' | 'white' }>;
  chatHistories?: string | null;   // JSON Map; nullified on Stage 2 compaction
  discoveryFilters?: string; // JSON
  lastViewedStackCount?: number;
  isMagazineViewOpen?: boolean;
  authorId?: string;
  status?: 'curating' | 'completed' | 'failed' | 'trashed' | 'deleted' | string;
  trashedAt?: any;
  purgeAt?: any;
  deletedAt?: any;
  activeNodesCount?: number;
  activeJobId?: string | null;
  errorMessage?: string | null;
  partialError?: string | null;
  partialErrorRefundedTokens?: number | null;
  partialErrorFailedArtist?: string | null;
  partialErrorPreservedScenes?: string | null;
  coverImage?: string;
  seedImageUrl?: string;
  seedImageUrls?: (string | null)[];
  generationType?: "Root Generation" | "Partial Generation" | "Direct Hit" | "Complex Generation" | string;
  anchorResolution?: AnchorResolutionStatus | { cacheHits?: number; cacheMisses?: number } | any;
  apiUsage?: Record<string, any>;
  tokensSpent?: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface UserProfile {
  uid?: string;
  email: string;
  displayName?: string | null;
  photoURL?: string | null;
  role?: 'user' | 'admin';
  libraryArtists?: string;
  libraryBaseGraph?: string | null;
  onboardingProgress?: OnboardingProgress;
  deepCutsOpened?: number;
  pageAuth?: Record<string, any>;
  tokenBalance?: number;
  lifetimeTokensPurchased?: number;
  lifetimeTokensSpent?: number;
  lastTopUpAt?: any;
  createdAt?: any;
  updatedAt?: any;
}

export type TokenTransactionType =
  | 'topup_simulated'
  | 'admin_grant'
  | 'spend_preflight_lookup'
  | 'spend_direct_hit'
  | 'spend_live_synthesis'
  | 'spend_deep_web'
  | 'refund_pipeline_error';

export interface TokenTransaction {
  id: string;
  uid: string;
  type: TokenTransactionType;
  delta: number;
  amount?: number;
  balanceAfter: number;
  amountGbp?: number;
  tierId?: 'gbp_5' | 'gbp_10' | 'gbp_15';
  projectId?: string;
  curationSessionId?: string;
  reason?: string;
  grantedBy?: string;
  sunkCostUsd?: number;
  sunkApiUsage?: Record<string, any>;
  description: string;
  timestamp?: any;
  createdAt?: any;
}

export interface CurationSession {
  sessionId: string;
  uid: string;
  expectedProjectCost: 5 | 10;
  initialPreFlightCharged: boolean;
  initialPreFlightCallsUsed: number;
  escapeHatchCallsUsed: number;
  preFlightTokensDeducted: number;
  creditablePreFlightTokens: 0 | 1;
  settlementTokensDeducted: number;
  status: 'preflight' | 'settled' | 'refunded_settlement';
  projectId?: string;
  createdAt?: any;
  updatedAt?: any;
  expireAt?: any;
}

export type AnchorResolutionStatus =
  | "Tier 1 + Tier 2 + Tier 3 (Full Parity)"
  | "Tier 1 + Tier 2 + Tier 3 (Genre Applied; Label Bypassed — Narrative Gravity Only)"
  | "Tier 1 + Tier 2 + Tier 3 (Label Applied; Genre Bypassed — Narrative Gravity Only)"
  | "Tier 1 + Tier 2 Applied (Tier 3 bypassed due to boundary conflict)"
  | "Tier 1 + Tier 2 Applied"
  | "Tier 1 + Tier 3 Applied"
  | "Tier 1 + Tier 3 (Genre Applied; Label Bypassed — Narrative Gravity Only)"
  | "Tier 1 + Tier 3 (Label Applied; Genre Bypassed — Narrative Gravity Only)"
  | "Tier 1 Only (Tier 3 bypassed)"
  | "Tier 1 Only";

export interface DiscoveryFilters {
  // Level 2: Hard Spatial & Temporal Guardrails
  foundedAfter?: number;
  foundedBefore?: number;
  includeOrigins?: string[];
  excludeOrigins?: string[];
  // Level 3: Soft Scene Gravity
  includeGenres?: string[];
  anchorLabels?: string[];
}

export const ERA_MIN_BOUND = 1965;

/**
 * Rolling Scene Maturity Buffer (N - 2):
 * Emerging bands formed in the most recent 1-2 years lack mature scene footprint,
 * iTunes/YouTube hydration metadata, and parametric LLM representation.
 * The horizon rolls forward automatically with the calendar year (e.g. 2024 in 2026, 2025 in 2027).
 */
export const SCENE_MATURITY_BUFFER_YEARS = 2;

export const getDynamicEraMax = (now: Date = new Date()): number => {
  return now.getFullYear() - SCENE_MATURITY_BUFFER_YEARS;
};

export const ERA_MAX_BOUND = getDynamicEraMax();

export const CANONICAL_COUNTRIES_22: readonly string[] = [
  'United States',
  'United Kingdom',
  'Australia',
  'Canada',
  'Germany',
  'France',
  'Japan',
  'Sweden',
  'Italy',
  'Spain',
  'Brazil',
  'Mexico',
  'Netherlands',
  'Belgium',
  'Norway',
  'Finland',
  'Denmark',
  'Ireland',
  'New Zealand',
  'Poland',
  'Austria',
  'Switzerland',
] as const;

export const CANONICAL_GENRE_TAXONOMY: Record<string, string[]> = {
  'Metal': [
    'Metal', 'Heavy Metal', 'Death Metal', 'Black Metal', 'Doom Metal',
    'Deathcore', 'Metalcore', 'Mathcore', 'Grindcore', 'Cybergrind',
    'Powerviolence', 'Sludge', 'Crust', 'Thrash', 'Groove Metal', 'Nu Metal',
    'Extreme Metal', 'Industrial Metal', 'Progressive Metal'
  ],
  'Punk': [
    'Punk', 'Hardcore', 'Hardcore Punk', 'Post-Hardcore', 'Post-Punk', 'Emo',
    'Skate Punk', 'Pop Punk', 'Crust Punk', 'D-Beat', 'Anarcho-Punk',
    'Screamo', 'Melodic Hardcore', 'Beatdown Hardcore'
  ],
  'Rock': [
    'Rock', 'Alternative', 'Indie', 'Grunge', 'Post-Rock',
    'Garage Rock', 'Psychedelic', 'Noise Rock', 'Hard Rock', 'Space Rock', 'Shoegaze'
  ],
  'Hip-Hop / Rap': [
    'Hip-Hop', 'Rap', 'Boom Bap', 'G-Funk', 'Trap', 'Drill',
    'Crunk', 'Grime', 'Lo-Fi Hip-Hop', 'East Coast', 'West Coast', 'Hardcore Rap'
  ],
  'Electronic': [
    'Electronic', 'Techno', 'House', 'Trance', 'Dubstep', 'EDM',
    'Dance', 'IDM', 'Drum and Bass', 'Jungle', 'Ambient', 'Synthwave'
  ],
  'R&B / Soul': [
    'R&B', 'Soul', 'Funk', 'Motown', 'Neo-Soul'
  ],
  'Pop': [
    'Pop', 'Synthpop', 'Electropop', 'K-Pop', 'Indie Pop'
  ],
  'Country': [
    'Country', 'Bluegrass', 'Americana', 'Alt-Country'
  ],
  'Jazz': [
    'Jazz', 'Bebop', 'Swing', 'Fusion', 'Free Jazz'
  ]
};

export const CANONICAL_GENRES_FLAT: string[] = Array.from(
  new Set(Object.values(CANONICAL_GENRE_TAXONOMY).flat())
);

export const CANONICAL_STYLE_TAXONOMY: Record<string, string[]> = {
  'Sonics & Dynamics': [
    'Melodic', 'Heavy', 'Aggressive', 'Atmospheric', 'Ambient', 'Dissonant',
    'Minimalist', 'Maximalist', 'Driving', 'Groove-Heavy', 'Sludgy', 'Distorted',
    'Clean', 'Acoustic', 'Unplugged'
  ],
  'Production & Aesthetics': [
    'Lo-Fi', 'Hi-Fi', 'Wall of Sound', 'Fuzz', 'Reverb-Drenched', 'Raw',
    'Polished', 'DIY', 'Synthesized', 'Sample-Heavy', 'Analog', 'Bedroom'
  ],
  'Composition & Structure': [
    'Progressive', 'Math', 'Experimental', 'Polyrhythmic', 'Drone',
    'Improvisational', 'Avant-Garde', 'Loop-Based', 'Technical', 'Spoken-Word',
    'Riff-Driven', 'Virtuosic'
  ],
  'Vibe & Emotion': [
    'Anthemic', 'Introspective', 'Melancholic', 'Uplifting', 'Aggro',
    'Ethereal', 'Brooding', 'Cathartic', 'Earnest', 'Cinematic',
    'Nostalgic', 'Energetic', 'Moody'
  ],
  'Scene & Era Modifiers': [
    'Midwest', 'Revival', 'Old School', 'Modern', 'First-Wave',
    'Second-Wave', 'Contemporary', 'Traditional',
    'Underground', 'Mainstream'
  ]
};

export const CANONICAL_STYLES_FLAT: string[] = Array.from(
  new Set(Object.values(CANONICAL_STYLE_TAXONOMY).flat())
);

export interface TasteProfile {
  id: string;
  name: string;
  color: string;
  isActive: boolean;
  favoriteLabel?: string;
  favoriteGenre: string;
  style: string;
  favoriteOrigin: string;
  eraMin: number | null;
  eraMax: number | null;
  keywords?: string;
  /** @deprecated Legacy implicit lineage field retained for backward-compatible reads of saved Firestore docs. */
  seedArtistId?: string;
  /** @deprecated Legacy implicit lineage field retained for backward-compatible reads of saved Firestore docs. */
  lineageMembers?: Array<{ slug: string; name: string }>;
  /** @deprecated Legacy implicit lineage field retained for backward-compatible reads of saved Firestore docs. */
  lineageProducers?: Array<{ slug: string; name: string }>;
}

export type UserTaste = TasteProfile[];

export const COST_PER_AI_CALL = 0.0015;

export const RADIUS_TOKENS = {
  frame: "rounded-2xl", // Standardized Structural Container Geometry (Panels, Modals, Cards)
  modal: "rounded-2xl", // Modal & Dialog Containers
  input: "rounded-xl",  // Tactile Interactive Controls (Inputs, drop-downs)
  button: "rounded-xl", // Standard Interactive UI (Clickable utilities)
  toggle: "rounded-xl", // Segmented Component Selectors
};



