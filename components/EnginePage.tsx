import React, { useState, useRef, useMemo, useEffect } from 'react';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { View, Node, NodeDetails } from '../types';
import { db } from '../services/firebase';
import { ZceneLogo } from './Icons';
import Header from './Header';
import Markdown from 'react-markdown';
import { Terminal, ChevronDown, ChevronRight } from 'lucide-react';
import { BACKEND_REGRESSION_RUNBOOK } from '../docs/backend-regression-runbook';
import { DocsPageShell, useSectionScrollSpy } from './ui/DocsSidebarNav';
import { Pill, Checkbox, Button, Callout, TypographyTokens, SurfaceBorderTokens } from './ui/Primitives';
import { SaveAsPdfButton, PrintMasthead, usePrintDocument } from './ui/PrintSystem';
import { extractBlockArtistChips, buildGoogleImagesSearchUrl, partitionBlockIndicesIntoThreeColumns, estimateEditorialBlockHeight } from './DetailsPanel';
import { normalizeZineTitle } from '../shared/multiSceneUtils';
import {
    GENRE_COVERAGE_ROWS,
    GENRE_COVERAGE_META,
    POSITIVE_TAXONOMY_KEYS,
} from '../shared/genreSmokeCanaries';

interface SourcePageProps {
    onNavigate: (view: View) => void;
    isActive: boolean;
    profile: any;
    onUpdateProfile: (updates: any) => void;
    user: any;
    onLogoClick: () => void;
    isSmallScreen: boolean;
    stackCount: number;
    isStackNew: boolean;
    onOpenStack: () => void;
    onLogout: () => void;
    onDeleteAccount: () => void;
    isAdmin?: boolean;
    isProfileOpen: boolean;
    setIsProfileOpen: (open: boolean) => void;
    isDeleteAccountModalOpen: boolean;
    setIsDeleteAccountModalOpen: (open: boolean) => void;
    isMenuOpen: boolean;
    setIsMenuOpen: (open: boolean) => void;
    onRestartWalkthrough?: () => void;
    onClose?: () => void;
    onNavigateMenu?: (path: string) => void;
    tokenBalance?: number;
}

export const ARCHITECTURE_RULES = [
    { 
        id: 1, 
        title: "Client-Side ISO Fallback", 
        desc: "Strips ISO-3166-1 alpha-2 codes (-uk, -gb) to gracefully cascade into bare ID lookups." 
    },
    { 
        id: 2, 
        title: "Slugging Reasoning", 
        desc: "Prevents namespace collisions. Enforces global 249-country ISO-3166-1 alpha-2 mapping via shared/isoCountries.ts (e.g., Scotland → GB, Thailand → TH) with pre-slugging country-link origin inference (inferNodeOriginsFromCountryLinks) and scene-aware/ambiguity-safe deep-cut slug deduplication; full-country-name suffixes (-thailand) and cross-country homonym hijacking are strictly forbidden. Full-word suffix stripping enforces isGrammaticalCountryNamePrefix (halting immediately on longest match so 'Boards of Canada' -> 'boards-of-canada-gb' and 'Presidents of the United States of America' stay intact), strict ISO compatibility (removing blind isNonTwoLetter/isLegacyOrNonCanonicalSuffix overrides), optional verified displayName preservation, and whitespace-token grammatical guards in cleanArtistDisplayName. Base-to-Suffixed ISO Parity Inoculation (isEntitySeedMatch: strippedC === rawS || strippedS === rawC, removing unsafe substring collapse) guarantees that artists whose names end in 2-letter tokens matching ISO codes (e.g., Vein.fm → vein-fm, End It → end-it) match their suffixed forms (vein-fm-us, end-it-us) without foreign homonym rejection or same-name label collisions. Bare display-name ISO collision protection (isBareDisplayNameIsoCollision, resolveCanonicalNodeCountryIso, canonicalizeEntitySlugWithCountry, and inferNodeOriginsFromCountryLinks bypass synced 1:1 across shared/isoCountries.ts and functions/src/shared/isoCountries.ts) prevents acts whose names end in 2-letter ISO codes (Against Me!, End It, Over It, At the Drive-In, Vein.fm, As It Is, All of Us; keeping same-origin trailing-word acts like 'All of Us' -> 'all-of-us-us' idempotent) from being treated as foreign-country suffixes while preserving authentic suffixed homonym locks (klear-th)." 
    },
    { 
        id: 3, 
        title: "Fuzzy Origin Fallback", 
        desc: "If exact cache misses, server executes fuzzy rescue query on bareId to retrieve canonical doc." 
    },
    { 
        id: 4, 
        title: "Sanitization Intercept", 
        desc: "Canonical Alias Dictionary intercepts raw LLM data at normalizeGraphData to correct hallucinations." 
    },
    { 
        id: 5, 
        title: "Schema Rule", 
        desc: "synthesisRationale MUST be written to root level of the Firestore artist document, not nested." 
    },
    { 
        id: 6, 
        title: "Stub Bypass (Fast-Track)", 
        desc: "Unambiguous stubs bypass validation. Ambiguous stubs (isAmbiguous: true) MUST route to Node 4 for human candidate selection." 
    },
    { 
        id: 7, 
        title: "State Hydration Rule", 
        desc: "Ensure detailsObj state explicitly pulls synthesisRationale on mount for both fresh/cached hits." 
    },
    { 
        id: 8, 
        title: "Strict Topology Verification, Schema-Locked Hydration & Cache Serialization", 
        desc: "fetchNodeDetailsBackend enforces entity-type parameterized NODE_DETAILS_SCHEMA (3x retry) with callback-safe literal template replacements (() => value) across curatorService.ts, geminiService.ts, and server.js (including OG tags) protecting $$, $&, and $-bearing names such as 'Joey Bada$$' and '$uicideboy$': For Artists, imageUrl is omitted from ARTIST_NODE_DETAILS_SCHEMA and forced to '' in fetchNodeDetailsBackend (with sanitizeImageUrl and isDisallowedArtistImageHost blocking wikimedia.org/wikipedia.org URLs); style, members, and 6-axis integer sonicDna (aggression, atmosphere, melody, experimentation, electronic, drive; 1..10 calibrated cross-genre rubric sanitized via sanitizeSonicDna) are in required (enforcing 'Name (Instrument/Role)' for bands and 'Full Name (Lead Vocals, Roles)' for soloists; honest [] permitted strictly for unindexed underground acts). notableArtists strictly requires 2–6 peer bands/acts and strictly forbids band members or self-references, deterministically scrubbed via sanitizeNotableArtists, with optional companion slug-keyed notableArtistNotes (1 concise sentence per peer or label signing, zero em-dashes, scrubbed via sanitizeNotableArtistNotes). For Labels, style, imageUrl, and sonicDna are omitted, imageUrl: null is enforced, and any stray sonicDna is defensively stripped; 3-layer Label Homonym Defense preserves rawLabelName + connectedArtists/connectedGenres in Step 2 (buildHydrationIdentityLockBlock + Label Gate A retry via doesLabelProfileMatchSceneContext), bypasses mismatched Tier 1 /labels/{slug} hits, quarantines/blocks disjoint-genre Tier 1 overwrites via areLabelProfilesGenreCompatible in Step 6, and prunes unresolvable homonym labels alone before Step 3. Bio Scannability enforces adaptive depth and capitalized lead-ins. Discography grounding accepts honest [] for underground acts while 4-Tier iTunes waterfall reconciles verified catalogs; under Option P2, unverified primary seeds fail closed via UNVERIFIED_SEED_ENTITY and clean Tier 4 non-seed peers are pruned pre-Step-3 via pruneUnverifiedPeerArtistsFromGraph (alongside dangling links and orphaned label/genre/country/founded nodes, preserving <1920 classical composers, transient failures, verified legacy docs, and a >= 2 artist floor) while Step 6 !isCatalogVerifiedArtist quarantine and healOrphanedAsset (discography: [], persistedToTier1: false) enforce defense-in-depth." 
    },
    { 
        id: 9, 
        title: "Post-Hydration Reconciliation", 
        desc: "Worker rewrites hallucinated IDs to canonical slugs strictly via type-partitioned artistIdRewriteMap and labelIdRewriteMap (preventing same-name artist/label collisions), standardizes artist and label origins to canonical 'City, Country' (or 'Country') via shared/originNormalization.ts and originGeoVerifier.ts (full ISO_TO_COUNTRY_NAME country names, metro/borough folding, Washington, D.C. comma guard, and non-city region folding), self-heals legacy cached label and artist details.origin values on cache hits via canonicalizeCachedProfileOrigin and persists updates via computeStep6OriginSelfHealPatch, reroutes legacy country endpoints ('usa' -> 'united-states') via isCountryEndpoint, stamps canonical Country baseline nodes (originGranularity: 'country'), passes clean origins into Overarching Zine validEntities, and prunes Degree-0 ghost nodes while preserving valid promoted city Origin nodes. At composite board assembly (buildCompositeCanvasGraph), applyConditionalCityOriginPromotion conditionally promotes shared cities with 2+ unique canonical artists across all populated scenes (Option 1 topology replacing the Country spoke, collision-proof origin-city-{iso}-{slug} IDs, compact City, CC canvas labels with gb -> UK, full City, Country hover tooltips, city: Metadata Lens match keys, ISO-canonical Level 2 Origin filters, and 100% Gravity invariance)." 
    },
    { 
        id: 10, 
        title: "Guest Hydration Fallback", 
        desc: "Logged-out guests bypass standard API; UI dynamically runs batchHydrateDetailsCache to fetch metadata." 
    },
    { 
        id: 11, 
        title: "Validation Reasoning, $0 Catalog Proof & Escape Hatch Bouncer", 
        desc: "Requires human confirmation of root artist to prevent costly AI pipeline runs on acronyms, typos, or hallucinated bands. Pre-flight Flash 3.6 enforces full Canonical Band-Name, Spelling & Official Article Normalization (with Zero Search Grounding intact) paired with $0.00 release-anchored verifySeedInItunesCatalogBackend across BOTH Initial Pre-Flight and Escape Hatch (pre-rejecting generic placeholders via isGenericPlaceholderRelease such as 'Demo 2015', 'EP', 'Promo', 'Live'; exempting <1920 pre-recording classical composers; tolerating later iTunes reissue dates on distinctive albums with an era floor; enforcing +/-1 year or reissue markers for self-titled-only acts; accumulating rejectedItunesArtistIds across Escape Hatch retries to defeat the iTunes regional storefront availability trap; flagging mid-flow 2.5s deadline exhaustion and 429/5xx errors as itunesUnavailable: true rather than false no_catalog_match misses; throwing unavailable on transient iTunes outages and not-found fail-closed on 0 matches) alongside resolveItunesCanonicalArtistNameBackend (1500ms fail-open timeout, gated on !isAmbiguous && !originHint && !genreHint with Pass 1 exact-match priority over Pass 2 optional leading 'The '), locking Apple Music's official capitalization, internal hyphens ('At the Drive-In'), and leading 'The ' ('Rocking Horse Winner' -> 'The Rocking Horse Winner', 'Get Up Kids' -> 'The Get Up Kids', 'Murder City Devils' -> 'The Murder City Devils') at pre-flight while preserving non-'The ' bands ('Supersuckers', 'Pixies', 'Ramones', 'Talking Heads', 'Deftones', 'Fugazi', 'Quicksand', 'Snapcase'), stripping erroneous leading 'The ' prefixes, and surfacing genuine 'The X' vs. 'X' or cross-country homonyms via hasCollision: true without false correctedInput. Post-canonicalization cache re-check updates isTopologyHit and expectedSpeed so cached Root topologies immediately promote to the 4T-remainder Direct Hit exit. On Escape Hatch ('Not this artist?'), Flash 3.6 ThinkingLevel.LOW origin-ISO mismatch & zero non-generic release gates plus verifySeedInItunesCatalogBackend (excluding rejectedItunesArtistIds) are strictly enforced with unified amber UI notices and tightened catalog-verification copy (zero em-dashes). V49.12 Pre-Flight Recovery: clean not-found bouncer rejections retain the 1T lookup fee, while technical errors (Gemini exceptions/parse failures, iTunes 1st-call and mid-flow timeouts/429/5xx) invoke refundPreFlightLookupOnTechnicalError atomically (conditional 'Your 1 token was refunded.' copy strictly when charged > 0) and surface verbatim unavailable copy on the client; multi-artist Box 4 batches expose Tier 2 Remove recovery (recomputePreFlightDraftAfterSeedRemoval) with live scope/cost recalculation on the same curationSessionId and an inline Cancel Credit Guard. Architectural Decision: Zcene deliberately stays single-tier on parametric memory plus $0.00 iTunes catalog verification and rejects open web search grounding or a paid deeper-search tier. Built around accuracy, efficiency, and consistency, Zcene refuses to trade Tier 1 integrity or unit economics for thin web-snippet guessing, cleanly rejecting unindexed acts at the front door." 
    },
    { 
        id: 12, 
        title: "Eager Pre-Hydration", 
        desc: "Strictly preserves eager batch hydration to guarantee 100% data fidelity for tooltips instantly." 
    },
    { 
        id: 13, 
        title: "Auth Handoff Preserver", 
        desc: "If a guest clicks 'Save', app stashes ID in session storage to guarantee clone resumes post-auth." 
    },
    { 
        id: 14, 
        title: "Atomic Self-Healing", 
        desc: "Graph breakdowns handle atomic self-healing. Fuzzy fallbacks mitigate strict-coupling vulnerabilities." 
    },
    { 
        id: 15, 
        title: "Complex Cache Bypass & Tabula Rasa Gate", 
        desc: "Multi-root and 3-Tier anchored queries (hasActiveDiscoveryFilters === true) must strictly bypass the Global Topology Cache (Front Gate) and force needsProGeneration = true in Column 2. To preserve Tabula Rasa generation, Column 2 strictly bypasses cachedSubgraphsContext and baseGraph merging, ensuring Gemini 3.1 Pro generates fresh bespoke topologies while root identities remain locked by Column 1 disambiguation hints." 
    },
    { 
        id: 16, 
        title: "Curation Intercept Guardrails & Bespoke Project Name Lock", 
        desc: "ProjectLoader must strictly bypass Phase 1 interception when a document's status is 'curating'. Bespoke Project Name Lock (isAutoGeneratedProjectTitle): custom user-renamed titles are strictly write-locked and preserved across scene additions and 'Overwrite Existing' runs. Default auto-generated titles dynamically synthesize using commas (', ') for intra-scene roots and pluses (' + ') for inter-scene boundaries via generateProjectTitleFromScenes." 
    },
    { 
        id: 17, 
        title: "Read-Only Pre-Flight, Post-Verification Step 6 Router-Stub Minting & Seed-Identity Lock", 
        desc: "Pre-flight validation (validateSeedOriginCallable), Column 2 (executeCurationPipeline), and Column 3 Phase 1/2 NEVER write speculative bare router stubs prior to Step 6 verification, eliminating orphan stubs on Cancel, Escape Hatch, or unverified runs and keeping post-canonicalization Direct Hit checks pure. Bare router stubs (_isStub: true, isAmbiguous: boolean, candidates: []) are minted exclusively post-verification in Column 3 (processCurationJob.ts Step 6 and verified Tier 1 healOrphanedAsset.ts writes, only for verified Tier 1 entities passing isCatalogVerifiedArtist), keyed strictly by the target doc's ISO-stripped bare slug (canonicalBareId) so typos ('the-rocking-horse-winer') and dropped articles ('rocking-horse-winner', 'murder-city-devils') never mint orphan/typo stub docs in /artists or leak back into Column 2. Column 2 (hasLockedPreFlightIdentity) and Column 3 Phase 1/2 (hasLockedWorkerSeedIdentity) act strictly as consumers of Box 4's locked { id-iso, bareId, name, origin, genre, itunesArtistId }, enforcing !isBareDisplayNameIsoCollision and doesOriginMatchExpectedIso collision and origin-match guards (preventing bare ISO-colliding slugs like 'against-me' from locking a false foreign ISO) and bypassing redundant Flash re-validation calls (1 Flash validation call per cold seed instead of 3), while normalizeProjectScene and getAllProjectSeedIds preserve canonical id-iso seedIds and seedArtistIds across + Add Scene and multi-scene forks, and Chained Baton Handoff plus Core-First / Catch 2 retargeting preserve canonical seedIds/seedArtistIds over raw seedArtists via resolveChainedSceneSeedArtistsPayload. Stubs MUST ONLY be minted post-verification for verified Tier 1 catalog entities; minting stubs directly from unverified raw user strings is strictly prohibited." 
    },
    { 
        id: 18, 
        title: "Authorization Lifecycle & Split-Debit Session Scoping", 
        desc: "Legacy shared API_PASSWORD is completely retired in favor of cryptographic Firebase Auth (request.auth / Bearer ID tokens). Token authorization and curationSessions/{sessionId} split-debit state are strictly scoped to the active Scene generation event and reset immediately on modal cancellation, API failure, scene switch/addition, or project unmount. V49.12 extends chargePreFlightLookupIfNeeded with txId tracking and refundPreFlightLookupOnTechnicalError so pre-flight technical failures atomically refund the 1T debit (idempotent per debitTxId via refundedPreFlightTxIds, status === 'preflight' guard) and allow clean same-session retries while clean not-found rejections retain the 1T fee." 
    },
    { 
        id: 19, 
        title: "External Link Security", 
        desc: "Official Website and Bandcamp links must rely on deterministic client-side search templates to prevent the AI from hallucinating or routing to malicious squatted domains." 
    },
    { 
        id: 20, 
        title: "Mandatory Disambiguation & Settlement on Direct Hits", 
        desc: "Single-root Topology Hits and Ambiguous Cache Hits MUST NEVER bypass Box 3 (Token Spend & Top-Up Gate) or Box 4 (Confirm Your Artists), and MUST settle via authorizeDirectHitCallable (-5T pure cache hit, or -4T remainder after 1T Flash lookup) before rendering. When a Direct Hit is added as Scene >= 2, authorizeDirectHitCallable asynchronously queues an overarching_only background pass at 0 extra user token cost to synthesize overarchingRationale and crossSceneLinks." 
    },
    { 
        id: 21, 
        title: "Locked Topology & Coordinate Memory", 
        desc: "Node positions derive from calibrated artist-only AI link weights around deterministic per-scene centers (1000 + sceneIndex * 1200, 1000) with Scene-Isolated D3 Physics (createSceneIsolatedChargeForce partitioning Barnes-Hut repulsion by sceneIndex with charges -960 root / -620 peer / -140 shared metadata / -150 genre / -140 label / -130 country or founded, createSceneIsolatedCenterForce(0.005) skipping pinned nodes/scenes, smooth single-root 24..40-node ScenePhysicsProfile gravity/spacing ramp 1.18->1.38 & 0.030->0.024 vs locked multi-root 1.38 & 0.024 with seedStrength 0.12 multi / 0.4 single, artist-only (320 - weight * 184) * spacingMultiplier distances with 136px Tier-1 floor, degree-damped artist spring stiffness, and artist-only nodeTotalWeights collision radii with minRadius 50 artist / 28 non-artist and +20px label pad). Direct D3 node dragging is permanently disabled. Unpinned/healed scenes initialize via the Tick-0 Editorial Compass (compassCoords: Ring 0 Roots 0px single / 130-195px multi-root, Ring 1 Peers/Shared Labels 95-175px in link-derived pod wedges + crossover junction, Ring 2 Metadata 185-235px). resolveSceneNodeOverlaps enforces AABB collision boxes (W = 7.5px/char + 32px with min half-width >= 30px, padX 16 / padY 14, root seedClearance +8px and hy bonus +12px -> 84px min vertical root clearance vs 72px peer-to-peer) with root mass = ∞, artist mass = 6.7, outward-arc petal sprouting (distances 72/78/82px), 1-degree metadata satellites tethered at r ∈ [68px, 92px] (default 78px), Root metadata r ∈ [84px, 104px] (default 90px), elastic Root Record Label petals at r ∈ [92px, 126px] (default 106px), atan2(0,0) root fanning for centered roots (<15px), 160-iteration loop (with oscillation-free damped MTV convergence at iter >= 40) with 0.01px epsilon guard and early break on 0 overlaps, and post-overlap live SVG DOM transform flush on simulation.on('end'); in saved scenes, remaining sprouted metadata petals are pinned post-overlap. Coordinate Memory persists 2-decimal rounded (fx, fy) positions (keyed by scene-k::canonicalId) to canvasLayout (5s debounce, dirty-checked); wasAllPinnedAtStartRef suppresses read-only Firestore writes across initial mounts while keeping attemptInitialCentering() active (re-framing unpinned scenes once post-settle unless manually zoomed), all 6 legend pills apply pure 0.05 opacity + pointer-events: none knockback without waking D3 physics, and handleGenerateGraph strips dirty/overwritten scene IDs from lastSettledLayoutRef. Multi-Root Centroid Guard & Sanitizer: buildCompositeCanvasGraph enforces SCENE_TERRITORY_MAX_DX = 520 (160px inter-scene gutter along 1200px stride), SCENE_SEED_MAX_DX/DY = 280 for single roots, and SCENE_MULTI_SEED_MAX_DX/DY = 360 with mean centroid <= SCENE_MULTI_SEED_CENTROID_MAX_D (220px) for multi-root scenes, flagging wasLayoutHealed = true for auto-repair. Phase B2.13 Visual Storytelling Hierarchy renders uniform 1px '3,3' intra-scene links via computeRestingLinkOpacity (artist 0.24-0.44, label 0.25/0.18, metadata 0.14), gold <circle class=\"node-halo\"> rings on Roots & active selection, 4-step icon sizing (32px Root, 28px/25px Peer Artist, 26px/22px Label, 21px Origin/Founded, 20px Genre), label contrast with #ffffff hover/selection spotlighting, and Zoom-Adaptive Atlas Scene Labels (multi-scene only, Title Case customName > curatedSceneName > title > Scene N, circular index badge, dashed Bridge cue, direct-DOM 60fps HTML overlay above minY - 28px, viewport-relative smoothstep fade ratio 0.56->0.78, <64px badge-only mobile panorama fallback, and suppression on hover/snippet/lens/search/Zine/mobile card while keeping desktop selectedNode visible on overview)." 
    },
    { 
        id: 22, 
        title: "Deep Cloning Isolation", 
        desc: "Duplication must execute a deep, disconnected 1:1 clone of the entire project object (including topology, roots, style profiles, and Deep Cuts). The cloned dataset must operate on a newly minted Project ID and append a copy identifier to the project name to ensure future localized edits never mutate the original canonical document." 
    },
    { 
        id: 23, 
        title: "Topology Parity Mandate", 
        desc: "Any connection explicitly cited in the Root Breakdown narrative MUST have a corresponding physical edge in the graph. Mechanically enforced prior to Final Node Positioning." 
    },
    { 
        id: 24, 
        title: "Verbal Identity", 
        desc: "Both the Scene Zine (generateRootsBreakdownBackend) and Overarching Multi-Scene Zine (generateOverarchingZineBackend) system prompts must enforce the \"late-night record curator\" voice with zero em-dashes. Academic language and regional English constraints are strictly prohibited." 
    },
    { 
        id: 25, 
        title: "Selective Coordinate Amnesia", 
        desc: "When generating a shared link, single-scene projects (scenes.length < 2) apply Selective Coordinate Amnesia, stripping fixed coordinates (fx, fy) so guests experience a fresh, organic D3 layout. Multi-scene shared projects (scenes.length >= 2) strictly preserve canvasLayout and settled coordinates so the recipient experiences exact 1:1 multi-cluster spatial parity on /z/:id without collisions." 
    },
    { 
        id: 26, 
        title: "Contextual Tooltips", 
        desc: "Hover states and tooltips must prioritize native narrative snippets (node.narrativeSnippet) generated during the Scene Zine synthesis over generic database summaries. Intra-scene and Cross-Scene Bridge relationships output sanitized 3–8 word bi-directional predicate phrases (forwardContext / inverseContext) omitting endpoint names, with deterministic graph/narrative fallback resolution (shared label → narrative co-mention → shared genre/country scene → 'shares scene lineage with') so generic 'Is connected to' copy never renders." 
    },
    { 
        id: 27, 
        title: "Unified Generation DNA & Multi-Root Co-Anchoring", 
        desc: "All generation modes share unified prompt DNA and organic target density (~18–26 Deep Cuts). Complex Generations operate Tabula Rasa (blank slate), dynamically co-anchor both the topological connections graph and the editorial narrative across all roots. The graph targets 10 to 16 NEW related artists (12 to 18 total artists with roots), balancing The Crossover Bridge (5 to 6 shared-DNA artists/labels) with Native Ecosystems (4 to 5 scene peers per root). In fertile scenes, the model exercises Upper-Bound Ambition (aiming for 13 to 16 new artists) while enforcing a Strict Anti-Filler Valve (stopping at 9–10 if sparse; never padding) to prevent hallucinated padding. All generated Deep Cuts reuse cached global bio/assets in Column 3, achieving $0.00 zero-latency hydration while preserving bespoke multi-root topology." 
    },
    { 
        id: 28, 
        title: "Canonical Persistence Mandate", 
        desc: "Global asset persistence (/artists/{id-iso}, /labels/{id}, /genres/{genreId}) must exclusively use pure canonical IDs (cleanCanonicalId, normalizeLabelId, normalizeGenreId) and enforce 365-day soft expiry strictly from immutable createdAt. Ephemeral 3-Tier query constraints belong exclusively to the live Project lifecycle and must never pollute global cache keys. compactDetailsCacheToCanonical strips transient scene-k namespaces upon project persistence while partitioning artist vs. label keys cleanly to maintain a single canonical record across all scenes without artist-vs-label or band-vs-genre key collisions." 
    },
    { 
        id: 29, 
        title: "Universal Payload Serializer", 
        desc: "Project saving, autosave, and share generation derive from a single source of truth (schemaVersion: 43, including scenes, activeSceneId, overarchingRationale, overarchingZineTitle, overarchingZineIntro, overarchingZineImages, crossSceneLinks, overarchingHistory, and entityNotes) to guarantee 1:1 data parity. Share links apply a post-serialization blacklist for ephemeral constraints without risking data omission. Deep Cut Sticky Notes (entityNotes?: Record<string, string>) are keyed by canonical un-namespaced entity ID (280-char plain-text cap, 200 notes/project, decoupled from pinnedNodes and Zine Chirp 3: HD audio), persisted immediately via mergeFields: ['entityNotes', 'updatedAt'], preserved across /crates Dashboard shares, 0T clones, duplicates, scene reorders, and background curation jobs, pruned via pruneEntityNotes on scene removal/fork, and validated on both isValidProject and isValidSharedZcene in firestore.rules. Strict Ledger Parity: buildBaseProjectPayload defensively omits generationType, apiUsage, tokensSpent, and anchorResolution during frontend autosave (merge: true) to prevent clobbering server-stamped token costs, labeling, and 3-Tier telemetry. Frontend payload MUST pass a seedNames map as the absolute source of truth for display names to prevent backend hallucination. Crates cards & UI consumers must rely solely on the frozen seedImageUrls and project detailsCache snapshot across all scenes; querying global /artists or /labels for visual assets (including live-patching terminal imageUrl: 'not-found' snapshots) on isolated saved projects or /z/:id shares is strictly prohibited, and Guardrail 1 / batchHydrateDetailsCache remains recovery-only for legacy/cloned docs lacking inline detailsCache or missing/sentinel/style-less entries. Project-scoped Zine customizations: per-block editorial photos up to MAX_ZINE_IMAGE_SLOTS = 8 (overarchingZineImages and scene.zineImages, backward-compatible across plain https:// URL strings and ZineImageSlot { url, caption } objects via resolveZineImageSlot / serializeZineImageEntry / normalizeZineImages, transparently migrating legacy blockOffset: 1 entries at index i to i + 1 when empty, stripping blockOffset, and trimming trailing nulls across payload serialization and projectHydrationFingerprint), optional Personal Note intro dedications (top-level overarchingZineIntro directly under the project title and per-scene scene.zineIntro on both single-scene and multi-scene Zines via normalizeZineIntro, sharing PersonalNoteComposer with unified Plus Add Note and edit Edit Note controls, rendered in clean font-sans inside a hug-width yellow-underlined block; preserved across 1 to 2 forks and 2 to 1 scene removals, with CurationPersonalNoteModal surfacing strictly on first-time initial builds across both Direct Cache Hits and cloud curations, never on updates/add-scene/forks/shares even if skipped, using simple 1-click Open Zcene or Save & Open Zcene ready dismissal and keeping drafts strictly in local client state until completion), zineAutoImagesSeeded lazy Wikidata P2850 auto-seed markers (permanent never-resurrect lock registered in projectHydrationFingerprint), optional sanitized CC micro-credit on ZineImageSlot ({ url, caption?, credit? }, omitted for CC0 / Public Domain), customizable editorial headlines (overarchingZineTitle and scene.zineTitle via normalizeZineTitle), and overarchingHistory (capped at 10 canonical scene-set signatures to preserve historical multi-scene zines, cross-scene bridges, and preview images across scene additions/removals) persist strictly on Tier 3 projects and Tier 2 shares without touching Tier 1 global /artists or /labels. Overarching History Pre-Archival & Banking at Birth: preArchiveCurrentSettledOverarching pre-archives settled overarching metadata into overarchingHistory prior to scene mutation; executeCurationPipeline and processCurationJob bank complete editorial metadata (overarchingZineTitle, overarchingZineIntro, overarchingZineImages, crossSceneLinks) at birth for new composite signatures to enable 0-token archival restoration. V41/V44 Audio Flow & Presentation Sort Parity: Client hydration and autosave pipelines preserve itunesArtistId, heroItunesCollectionId, previewUrl, previewTrackName, previewCollectionId, and discography[i].isEssential across project saving, cloning, and reconciliation while strictly keeping LLM schemas free of audio fields. The UI enforces the Canonical Presentation Sort (Audio Flow) across canonical-deduplicated Deep Cuts (elevating isSeed: true if an artist is a Root in any Scene), grouping Artists before Record Labels in Deep Cuts and Zine View while preserving graph traversal order, overlaid with the One-SVG Concentric Artwork Watermark, resolving hero and Map Snippet (variant='snippet') previews strictly lazily on tap via shared resolveHeroPreviewTarget (heroItunesCollectionId -> isEssential -> latest verified studio album -> itunesArtistId fallback, zero background lookups on hover/selection, synchronous cache hits, zero Firestore writes on /z/:id) with a previewCollectionId stale-cache guard and 4-way live synchronization across Map Snippet, Deep Cuts Hero, matching Selected Works rows, and the Floating Audio Pill via GlobalAudioController loading tokens (beginPreviewLoading / endPreviewLoading) and subscribePreviewCacheUpdates reactive no-preview broadcasting. Deep Cuts and Zine View render adaptive Discography (or Selected Works for pre-recording classical composers via isPreRecordingClassicalComposer in shared/genreNormalization.ts, sorted chronologically on artist cards via sortDiscographyChronologically while leaving labels untouched) and Key Catalog Releases headers, with ranked Gemini essentialAlbums picks resolved on backend to discography[i].isEssential = true (capped at 2 when >= 4 items, hidden on <= 3 or labels, transient essentialAlbums stripped before persistence, and 100% isFullyQualifiedEntityProfile-agnostic). Unverified Tier 4 text-only artists (no itunesArtistId or itunesCollectionId) omit <AlbumAudioPreviewButton>, pre-recording classical composers render clean non-playable Selected Works rows while resolving optional 30s Hero playback through heroItunesCollectionId (never writing orchestra itunesArtistId back onto the composer), verified modern and post-1920 neoclassical unavailable album rows keep a fixed-width disabled slash control and display a unified quiet 'No preview' cue in the right metadata cluster (zero row jump, hidden in print), resolveAlbumAudioPreview prefers collection-owner tracks and preserves verified itunesArtistId over guest Track 1 credits (paired with a non-overwrite details.itunesArtistId write-back guard and catalog artistName mismatch check blocking wrong-artist backfill), and itunesPreviewService splits vinyl ' / ' A/B-side titles." 
    },
    { 
        id: 30, 
        title: "Strict Hydration Lock", 
        desc: "Autosave intervals and database snapshot listeners (e.g., ProjectLoader) MUST be strictly suspended via a global lock (isHydratingSessionRef = true) the moment a root is submitted, and must remain locked while the Validation Modal is open to prevent partial-state database leaks. Hardened handleSnap Deadlock Safeguard 1 (shouldBypassStaleProjectSnapshotDuringSetup in utils/sceneUiUtils.ts) ignores stale null/undefined/idle/completed snapshots lacking an activeJobId while isInFlightSetupLock is active, paired with handleGenerateGraph local confirmedBatchScenes pinning and resolveConfirmedBatchScenesForJob keeping scenesRef.current and React state synced across await boundaries so multi-scene drafts never drop Scenes 2+ when Scene 1 is cached. Autosave Fingerprint Hygiene: computeAutosaveDocSnapshot strictly excludes ephemeral UI state (activeSceneId) from the dirty-check fingerprint so browsing scene tabs in completed projects never triggers redundant Firestore saves. buildBaseProjectPayload persists activeSceneId: 'scene-1' for completed projects (retaining activeSceneIdRef.current only when projectStatus === 'curating'), while ProjectLoader deterministically initializes activeSceneId to Scene 1 on initial entry (!isAlreadyHydrated && !isCurating) and preserves in-memory activeSceneIdRef across mid-session snapshot updates. Re-hydration Hook Churn Guard (App.tsx): omits unused handleNodeClick from effect deps, clears loading state on completed status only when isLoadingRef.current is true, and records lastRehydratedStatusKeyRef strictly after the isHydratingSessionRef || isPreFlightCheckingRef early return." 
    },
    { 
        id: 31, 
        title: "Local State Preemption", 
        desc: "Direct Hit local routing (applyLocalTopologyHit) executes immediately after authorizeDirectHitCallable settlement and must synchronously inject the constructed graph into local React state (setGraphData) before releasing the Hydration Lock, preventing destructive autosave overwrites." 
    },
    { 
        id: 32, 
        title: "Validation Circuit Breaker", 
        desc: "Triggering the Phase 3 Validation Modal must act as a hard execution stop (return;). Pass 1 must completely terminate when the modal opens to prevent background database minting before the user explicitly confirms." 
    },
    { 
        id: 33, 
        title: "Payload Completeness", 
        desc: "Direct Hit local routing must inject both the graphData (topology) AND the detailsCache (metadata) simultaneously. Partial payloads will trigger legacy hydration fallbacks, causing a mass network proxy barrage." 
    },
    { 
        id: 34, 
        title: "Cognitive Tiering, Orchestration Stability & Dual-Lock Admin Identity", 
        desc: "All 8 AI touchpoints (including Step 4D batched /genres/{genreId} hydration) strictly operate on categorical thinking_level mapping (minimal to high) via the legacy generateContent API. Flash-tier touchpoints dynamically resolve to GEMINI_FLASH_MODEL (target: gemini-3.6-flash). Custom sampling parameters (temperature, top_p, top_k, thinking_budget) are strictly prohibited. Admin Discovery Ledger accounting is permanently pegged to standard list prices ($1.50/1M input, $7.50/1M output for Gemini 3.6 Flash, and $30.00/1M characters for Google Cloud Text-to-Speech Chirp 3: HD), while Column 2 enforces atomic Split-Debit remainder settlement and automatic error refunds. Admin verification is strictly dual-locked to both ADMIN_EMAIL (zcene.online@gmail.com) and ADMIN_UID (9FBuWDALnNfUAjxV0pRe3RnKwJy1), decoupled from public customer support contacts (ZCENE_SUPPORT_EMAIL = support@zcene.online). <GlobalWall> wraps <App/> at the application root (index.tsx) using a cryptographic SHA-256 HMAC verification token to prevent pre-gate listener mounting and profile creation." 
    },
    { 
        id: 35, 
        title: "Geographic Asset Disambiguation", 
        desc: "Non-US artists query their regional iTunes storefront (&country=ISO, e.g., country=TH) prior to US fallback. If Tier 1 fails due to a homonym collision, Tier 2 appends the 2-letter ISO code (e.g., ' US', ' TH') for a secondary validation query. Regional-to-US and secondary discography storefront fallbacks short-circuit immediately when rateLimited || deadlineReached triggers on ItunesPacer." 
    },
    { 
        id: 36, 
        title: "Entity Taxonomy Normalization", 
        desc: "The extraction pipeline MUST algorithmically enforce pure root IDs for all global assets. Artists require strict 2-letter kebab-case-artist-iso-code formatting via the unified 249-country ISO registry (never full-word suffixes). To future-proof against homonyms, bare IDs (e.g., 'gunmoll') are strictly reserved as routing stubs and must never hold entity payloads. All verified entities, whether roots or deep cuts, must resolve to their geographically suffixed ID. Step 5 and Step 6 enforce mathematical cacheKey <-> artistId parity (canonicalBareIdForWrite = stripCountrySlug(cleanCanonicalId)), ensuring artistId inside artists/{slug-iso} and its bare router stub never diverge from cacheKey, while brand-new cold non-seed peers verified with a leading 'The ' on iTunes re-key cleanly across type-partitioned artistIdRewriteMap / labelIdRewriteMap, type-tagged stagedEntries, existingArtistDetailsMap / existingLabelDetailsMap, finalGraph.nodes/links, and sceneArtistSnippetsMap (pruning superseded origNorm keys) with artist-only seed matching in executeCurationPipeline and processCurationJob. Bare router stub keys are never double-stripped, preserving artists like Vein.fm as artists/vein-fm → vein-fm-us and End It as artists/end-it → end-it-us (never stripping down to vein or end). Bare display-name ISO collision protection (isBareDisplayNameIsoCollision, resolveCanonicalNodeCountryIso, canonicalizeEntitySlugWithCountry, and inferNodeOriginsFromCountryLinks bypass synced 1:1 across shared/isoCountries.ts and functions/src/shared/isoCountries.ts) prevents acts whose names end in 2-letter ISO codes (Against Me!, End It, Over It, At the Drive-In, Vein.fm, As It Is, All of Us) from being treated as foreign-country suffixes while preserving authentic suffixed homonym locks (klear-th). Label taxonomy normalizations (normalizeLabelId) strip structural suffixes (-records, -music, -recordings, -discos, -platen, -label, etc.) down to pure root IDs across hydration, labelIdRewriteMap, labelIds, and Level 3 anchorLabels without colliding with same-name artists; normalizeCanonicalLabelId remains lossless for leading 'The ' while Step 2 (resolveLabelLeadingTheAdoptionCandidate via resolveLeadingTheLabelCounterpart) adopts qualified scene-compatible the-/non-the- counterparts at $0.00 (isolating homonyms like 'The End Records' vs 'End Records') and reconcileSceneLabelLinks bridges them across scenes. Canonical stylized display names synthesized by the AI (e.g., intentional lowercase or special characters) must bypass forced Title Case formatters and be preserved as the absolute UI truth." 
    },
    { 
        id: 37, 
        title: "JIT Asset Telemetry & Healing", 
        desc: "Missing Deep Cuts discovered during eager hydration or direct clicks must first verify against the localized project detailsCache. If a genuine global and local miss occurs, and the project generation is fully completed, trigger a secondary background synthesis to attempt repair with 100% complete payloads using bounded jitItunesPacer (ItunesPacer: minIntervalMs 1000, cooldownMs 12000, deadlineMs +30s; omitting itunesScrapeVersion: 4 on rateLimited || deadlineReached for $0.00 self-heal). healOrphanedAsset follows single-pointer redirectTo router stubs up to 1 hop rather than clobbering bare stubs, derives missing -iso suffixes from synthesized details.origin, enforces isOriginCityVerifiedForCountry alongside isFullyQualifiedEntityProfile on Read and Write gates, applies normalizeDetailsForWrite (artists) / sanitizeLabelProfile (labels), strips unverified discography to [], skips Tier 1 docRef.set(...) whenever !isLabel && (!hasCanonicalArtistIso || !isCatalogVerifiedArtist(finalDetails)) (returning persistedToTier1: false), preserves createdAt while deleting stale stub/integrity fields, syncs upsertBareRouterStub strictly post-verification, and preserves all V40/V49 fields (sonicDna, itunesArtistId, heroItunesCollectionId, itunesScrapeVersion, previewUrl, previewTrackName, previewCollectionId) via normalizeHealedAssetPayload in App.tsx handleAssetHealed. In-flight duplicate triggers MUST be suppressed via a memory dedup lock. The backend records granular token usage (including thoughtsTokenCount) and Rule 34 $1.50/$7.50 Flash micro-cost receipts to adminLedger/system/jitHeals for Admin Discovery Ledger auditing. JIT Healer acts strictly as a 404 emergency parachute for non-existent graph nodes. Stale or soft-expired assets (>365 days) are strictly air-gapped from JIT Healing and require user-subsidized generation runs to refresh. Circuit breaker caps daily exposure at 100 heals/24h." 
    },
    { 
        id: 38, 
        title: "4-Tier Asset Disambiguation Waterfall", 
        desc: "Third-party media scraping (Artists ONLY; Record Labels strictly excluded and locked to imageUrl: null & itunesArtistId: null; Pre-Recording Classical Composers via isPreRecordingClassicalComposer(genre, founded) strictly < 1920 routed to the isolated Option A-Lite US Classical fast-path with <= 2 paced calls, Classical genre gate, junk-compilation/Various Artists rejection, shared-surname disambiguation, 600x600bb artwork, optional heroItunesCollectionId, itunesArtistId: null, chronologically sorted text-only Selected Works via sortDiscographyChronologically, and fail-closed itunesScrapeVersion: 4 stamping without touching post-1920 neoclassical artists) executes a fail-closed cascade across regional country=ISO storefronts before US fallback through a serialized FIFO ItunesPacer (jobItunesPacer: minIntervalMs 3500, single shared 50s cooldown gate on HTTP 403/429, bounded wall-clock deadlineMs, now() virtual-clock hook; jitItunesPacer: 1000ms / 12s / +30s) bounded per artist by getArtistScrapeCapOptions (maxCallsPerArtist: 9 peer / 12 seed; perArtistMaxElapsedMs: 90_000 peer / 120_000 seed via basePacer.now()) returning perArtistCapReached cleanly separate from job-wide rateLimited || deadlineReached with pre-dispatch-only cap checks (shouldStopScraping) vs. post-fetch hasHardAbort() so an already-fetched final budgeted call is never discarded, Tier 1 -> Tier 3A rejectedStorefrontArtistIds deduplication, regional -> US duplicate-ID short-circuiting (regionalRejectedArtistIds), and immediate short-circuit across all tiers and secondary storefronts on rateLimited or deadlineReached (split cleanly in telemetry, leaving itunesScrapeVersion unstamped for $0.00 self-heal): (1) Strict taxonomy match (using normalizeScraperArtistName for NFD diacritic folding [Motörhead, Hüsker Dü, Sigur Rós], symmetric infix & and whitespace-bounded infix + to 'and', strictly case-invariant letter-flanked '!' -> 'i' [The Chesterf!elds, P!nk], and run-aware letter-adjacent '$' -> 's' [Ke$ha, A$AP Rocky, Joey Bada$$, $uicideboy$] under strict equality only while preserving trailing/standalone punctuation [Whaam!, Panic! at the Disco, !!!, $100, P!ATD -> piatd], aligned in isSelfTitledAlbumMatch and opt-in normalizeConjunctions in artistNamesMatchWithOptionalThe while keeping front-door resolveItunesCanonicalArtistNameBackend, resolveVerifiedItunesArtistDisplayName, and slugs untouched, plus [Tier 1 Name Filter Miss] diagnostics when raw hits yield 0 name matches, alongside collaborative/DJ variant trimming, spacing-collapsed and bidirectional Leading 'The ' fallbacks via artistNamesMatchWithOptionalThe, canonical iTunes artistName adoption via resolveVerifiedItunesArtistDisplayName into details.artist, seedArtists & node.label without dual-stubbing bridged by stripLeadingTheFromSlug, 21-category compound-first resolveGenreFamilies + COMPOUND_GENRE_PHRASES (including 'twee pop', 'jangle pop', 'noise pop', 'power pop', 'chamber pop', 'baroque pop', 'bedroom pop', 'psychedelic pop', 'alt pop', 'c86', 'mod revival', and 'neo psychedelia' overlapping 'alternative'/'rock' while keeping pure mainstream pop isolated) + bare 'Hardcore' disambiguation routing electronic compounds like 'Happy Hardcore'/'Breakbeat Hardcore'/'UK Hardcore'/'Gabber' to 'electronic' matching Apple 'Dance'/'Electronic'/'Hardcore' ID 1050 while guitar hardcore stays 'punk'/'rock'/'metal' and strictly rejects ID 1050 via isAppleElectronicHardcoreGenre) & distance scoring with Generic-Safe Mandatory Catalog Corroboration (non-generic discography titles require >=1 verified album match; bare stripped 'Demo' titles never sabotage a clear Tier 1 Genre-Distance winner), Full-Catalog & Pre-Digital Debut-Era Gate (passesUncorroboratedEraGate checking full-catalog earliestSanityYear within [foundedYear - 1, foundedYear + maxDebutLagYears] with maxDebutLagYears 10 for modern acts and 38 for pre-digital founded <= 1999 catalogs when qualifyingDiscography is empty or DJ/vinyl allowUnmatchedBackfill applies), reconciled.length > 0 fail-closed across all tiers, Year-Aware Deterministic Discography Deduplication & V49 Corroborated Recovery (deduplicateDiscographyItems(items, cleanArtistName) & reconcileDiscographyWithITunes supporting DJ/vinyl allowUnmatchedBackfill, deduplicating by itunesCollectionId, restricting ${normClean}::${year} strictly to self-titled albums [isBareSelfTitled / isSelfTitledAlbumMatch] with consumedNonSelfTitledKeys protecting backfill slots from duplicate reissues, and empty-year skip/upgrade while tracking consumed collections across exact and fuzzy passes, running two-phase corroborated self-titled LP recovery via isBareSelfTitled [excluded from backfill fillers; artist-ID homonym disambiguation unchanged], symbol-only title recovery via normalizeSymbolTitle / isSymbolOnly [e.g., Sigur Ros '( )', excluded from backfill fillers], enriched drop diagnostics [not_in_itunes_catalog, filtered_by_genre_or_era, uncorroborated_or_year_mismatch], a bounded 1-request secondary storefront reconciliation fallback [GB for US / US for non-US] strictly after artist ID verification when reconciled.length >= 1 with unmatched LLM albums, and deterministic hero artwork and heroItunesCollectionId selection via selectBestArtistArtworkWithCollection(albums, decoratedDiscography, context) (with selectBestArtistArtwork as URL wrapper) stamping heroItunesCollectionId across all 7 non-classical hits (including Tier 3B compilation rescue compCollectionId) and strictly prioritizing (1) first verified isEssential: true album with valid Apple CDN artwork, (2) otherwise latest verified album by releaseYear with valid Apple CDN artwork, and (3) safe fallback scoring when unmatched, prioritizing exact verified itunesCollectionId matches ahead of fuzzy title matches and extending SECONDARY_RELEASE_RE with explicit live-edition markers ('past live', '(Live)', '[Live]', '- Live') without penalizing studio titles containing 'live'), and Collection-Level Apple Music Conflation Guard (filterConflatedArtistCollections filtering merged iTunes profiles by evaluateGenreMatch, protecting title-corroborated non-hostile releases via isCatalogCorroboratedNonHostileGenre including exact-match CATALOG_CORROBORATED_APPLE_GEOGRAPHIC_UMBRELLAS [worldwide, world, brazilian, african, indian, arabic, chinese, latin, mpb] after hostile-token filtering and Bucket B regional Pop isolation while selectBestArtistArtworkWithCollection passes reconciledDiscography, stripping explicitly hostile collections, albYear >= foundedYear - 1, and multi-track trackCount >= 4 preference), (2) Geographic suffix fallback (skipped on primaryHasTier1Ambiguity; enforcing passesUncorroboratedEraGate when uncorroborated), (3A) Resilient Discography Tie-Breaker (sorting candidates by evaluateGenreDistanceScore descending before top-5 slicing) with Zero-Match Backfill Prohibition, Tightened Substring Matching, Hostile Genre Defense, shared 4-lock isCorroboratedDistributorHardcoreMistag rescue across Tier 3A and filterConflatedArtistCollections, multi-album 'Soundtrack' corroboration (findCorroboratedSoundtrackCollections / isStrictSoundtrackTitleYearMatch rescuing >= 2 exact title+year 'Soundtrack' releases across Tier 3A, filterConflatedArtistCollections, and reconcileDiscographyWithITunes while keeping Tier 1 and all other hostile tokens strict), and Mutual Non-Hostility Catalog-Corroborated Genre Relaxation (isCatalogCorroboratedNonHostileGenre allowing >=2 distinct non-generic album matches on 1 unambiguous artistId when Apple's genre is a non-hostile umbrella bucket and Zcene's genre is not a pure incompatible non-umbrella family), (3B) Album-Anchored entity=song Fallback (filters out entries whose format-stripped cleanSongQueryAlbumTitle collapses to self-titled or GENERIC_ALBUM_TITLES, splits vinyl ' / ' A/B-side pairs and cleans mixed-script CJK titles, prioritizes distinct named releases first, and caps at 4 candidate queries routed through ItunesPacer; requires normalized whole-word artistName via artistNamesMatchWithOptionalThe with normalizeConjunctions, fuzzy collectionName or corroborated trackName against raw/stripped title, genre + formation-year floor, |itunesYear - zceneYear| <= 2 + strict genre match for single-album matches, and a single unambiguous artistId requiring reconciled.length >= 2 when flagged in hostileProfileArtistIds; includes Multi-Album Reissue Year-Drift & Mutual Non-Hostility Catalog-Corroborated Genre Relaxation via isCatalogCorroboratedNonHostileGenre when >=2 distinct titles match on 1 unambiguous artistId with reconciled.length >= 2, Conflation-Pinned Compilation Track-Match Rescue via COMPILATION_COLLECTION_RE when >=2 distinct titles corroborate 1 unambiguous (artistId, collectionId) via >=2 distinct trackNames cross-scanned across tier3bQualifying OR 1 collectionName + >=1 distinct trackName verified via lookup?id=collectionId&entity=album with trackCount >= 8 and pinned strictly to that single collectionId, and compact [Tier 3B Miss] diagnostic logging), stamping itunesArtistId & itunesScrapeVersion: 4 on verified hits and clean misses while leaving itunesScrapeVersion unstamped on rateLimited || deadlineReached (with one-time $0.00 Step 2 iTunes-only upgrades for anchored legacy not-found docs via shouldRunRule38NotFoundUpgrade and v3 imaged docs via shouldRunRule38ArtistNameUpgrade preserving verified CDN artwork via isVerifiedItunesArtworkUrl while blocking Wikimedia preservation via isUnverifiedWikimediaUrl, plus 1:1 founded, jitItunesPacer & itunesScrapeVersion: 4 parity inside healOrphanedAsset.ts). (4) Option P2 Pre-Step-3 Peer Pruning & Fail-Closed Gate: clean misses and perArtistCapReached peers return imageUrl: 'not-found' and itunesArtistId: null; unverified primary roots abort fail-closed via UNVERIFIED_SEED_ENTITY; pruneUnverifiedPeerArtistsFromGraph excises all unverified non-seed peers (including timed-out peers, zero blank-artwork survivals; emitting [Quality Baseline] [High Peer Prune Alert] when >= 2 peers or >= 20% are pruned), dangling links, and orphaned label/genre/country/founded nodes pre-Step-3 (preserving <1920 classical, verified legacy docs, and >= 2 artist floor), and evaluatePostHydrationFailClosedGate throws CATALOG_VERIFICATION_TIMEOUT or INSUFFICIENT_VERIFIED_SCENE_PEERS for 0 Tier 1 writes and 100% auto-refund (or uncompleted-scene refund on multi-scene hops), while Step 6 !isCatalogVerifiedArtist quarantine and healOrphanedAsset.ts (discography: [], persistedToTier1: false) enforce defense-in-depth." 
    },
    { 
        id: 39, 
        title: "Deterministic Metadata Projection, Pod Genre Affinity & Canonical Style Matching", 
        desc: "Prior to Final Node Positioning, the worker executes Step 4B (deterministically projecting Country at 0.2, Founded via parseHistoricalFoundedYear across pre-1900 classical and modern 1900..2100 eras at 0.1, and 2-Tier Pod Genre Affinity at 0.8 onto 100% of artist nodes (routing multi-genre context-aware Bridge Scenes through resolveStep4BGenreTarget to preserve each artist's exact hydrated atomic genre instead of collapsing onto the first pod genre), while projecting canonical Style metadata directly from detailsCache) and Step 4C (Artist Component Bridge Guard stitching any disconnected artist sub-island to the primary seed at weight 0.3, locking metadata edge weights at 0.2 Country, 0.1 Founded, 0.8 Genre, and 0.7 Label prior to artist-only Box 5 execution and Step 5 seed write-back). In Deep Cuts, Markers operate as a pure organic ink layer directly on neutral card text (zero 5-bar meter block; Slot #3 STYLE matches canonical nodeStyle metadata when present, Origin uses evaluateOriginMarkerMatch country alias matching, Slot #1 uses label-family matching, Keywords highlights custom comma-separated terms across pull-quotes, bios, MEMBERS, and Zine essays, and tapping ink solos via MarkerInkPopover hiding non-soloed strokes) while Shared Members surfaces natively inside MEMBERS via computeBoardSharedMembersIndex ($0.00 AI cost and 0 extra Firestore reads)." 
    },
    { 
        id: 40, 
        title: "Synthesis Rationale & Deep Cut Integrity (Read/Write Gates & Anti-Pollution Parity)", 
        desc: "Direct Hits strictly require a non-empty synthesisRationale (>= 50 chars) AND a fully qualified profile (isFullyQualifiedEntityProfile + Origin-Suffix Parity: summary > 50 chars, genre/origin/founded matching the entity's -iso suffix with country-only origins like 'France' accepted and member/artist-name city collisions unconditionally rejected via hasMemberNameCityCollision, canonical style and valid 6-axis integer sonicDna via sanitizeSonicDna for artists with labels and genres 100% exempt, Array.isArray(profile.discography) where honest empty arrays [] are accepted for unindexed underground artists and non-arrays/null are rejected, valid imageUrl excluding disallowed wikimedia.org/wikipedia.org hosts via isDisallowedArtistImageHost [also excluded from seedImageUrls] or legacy 'not-found' monogram or genuine terminal iTunes miss imageUrl: null / '' when itunesScrapeVersion >= 4 under default requireVerifiedCatalog: false, and authentic recommendationReason). Artists missing sonicDna or docs stamped with dataIntegrityStatus 'degraded' | 'unverified' | 'failed' are classified as verdict: 'STUB' by qualifyCacheEntry. Column 3 Read Gates opt-in to requireMembersAndPeers: true, requiring non-empty members and notableArtists free of band members or self-references to trigger re-hydration self-healing for legacy, Wikimedia-leaked, or member-polluted docs. Tier 1 Write Gates (processCurationJob Step 5 seedPassesWriteGate / Step 6 and healOrphanedAsset) enforce requireVerifiedCatalog: true AND isCatalogVerifiedArtist (verified Apple CDN artwork + itunesArtistId > 0, or <1920 classical composer with verified Apple CDN artwork), blocking all Tier-4 not-found / itunesArtistId: null docs from /artists/{id} or upsertBareRouterStub forwarders (returning persistedToTier1: false in healOrphanedAsset), while unverified primary roots abort post-hydration with UNVERIFIED_SEED_ENTITY and evaluatePostHydrationFailClosedGate aborts with CATALOG_VERIFICATION_TIMEOUT or INSUFFICIENT_VERIFIED_SCENE_PEERS (zero Tier 1 writes, 100% auto-refund or uncompleted-scene refund) alongside pruneUnverifiedPeerArtistsFromGraph (Option P2) excising all unverified peers (including timed-out peers), dangling links, and orphaned label/genre/country/founded nodes pre-Step-3. ValidateArtistDetailsSchema (enforcing isOriginCityVerifiedForCountry alongside Origin-Suffix Parity) and enforceArtistCacheSchema enforce valid sonicDna on artists (omitting/stripping on labels), blocking isDisallowedArtistImageHost URLs, wrong-country cities, and member pollution across all gates. Foreign homonyms and prose-fallback stubs are hard-rejected."
    },
    { 
        id: 41, 
        title: "3-Tier Anchor Hierarchy & Dual-Layer Scene Gravity", 
        desc: "Enforces a strict 3-Tier Anchor System: Tier 1 (Artist Roots — Sacred Genesis, immune to secondary filters), Tier 2 (Hard Spatial & Temporal Guardrails: 1965 to N-2 (Current Year - 2) Era Slider & 22 Canonical Countries with Include/Exclude toggle and cross-era lineage authorization), and Tier 3 (Dual-Layer Scene Gravity: Canonical Genres & Creatable Anchor Labels). Separates Editorial Narrative Context from Topological Truth: Step 2B executes the Level 2 Post-Hydration Boundary Audit BEFORE Step 3 Zine synthesis so boundary violators are pruned prior to prose generation, while anchorResolution strictly evaluates physical graph nodes with granular partial Tier 3 telemetry (e.g., Genre Applied; Label Bypassed — Narrative Gravity Only)." 
    },
    { 
        id: 42, 
        title: "Dynamic Split-Image OG Composer & SPA Shell Sync", 
        desc: "Shareable /z/:id endpoints dynamically compose custom 1200x630 OpenGraph social previews on Cloud Functions (getSharedZceneOgImage). Multi-scene projects composite root artist photography horizontally across up to 5 equal vertical panels, rendering dynamic typography, genre/origin badges, and brand watermark into a single high-performance WebP/PNG binary. The SPA shell synchronizes document.title and OpenGraph meta tags during server-side hydration for unfurling across Twitter/X, iMessage, and Discord without client rendering overhead." 
    },
    { 
        id: 43, 
        title: "Prepaid Token Economy, 2-Stage Trash & Immutable Discovery Ledger", 
        desc: "Zcene enforces a server-authoritative prepaid Token Economy on users/{uid} (tokenBalance, tokenTransactions; 1T = £0.10 / ~$0.13 USD), write-locked against client mutation in firestore.rules alongside server-write-only global caches (/artists, /labels, /genres). Standard users top up via <SimulatedStripeModal> (£5=50T, £10=100T, £15=150T, or flexible custom whole-token quantities from 50T to 1,000T gated by ALLOW_SIMULATED_TOPUP === 'true' [disabled in production via ALLOW_SIMULATED_TOPUP=false] and mandatory UK/EU immediate digital delivery waiver) while Admins issue support credits via server-verified adminGrantTokens (logging immutable admin_grant receipts without inflating lifetimeTokensPurchased). Users spend value-based tokens strictly per Scene: 5T Single-Root Scene, 0T bundled Auto-Injected Bridge Scene (TOKEN_PRICING.BUNDLED_BRIDGE_SCENE via computeBatchScenesTokenCost when at least one paid non-bridge scene is in the batch), 5T standalone Auto-Injected Bridge Scene (TOKEN_PRICING.BRIDGE_SCENE anti-abuse guard, verified via isAutoBridgeSceneForPricing), 10T custom Multi-Root / Anchored Scene, 3T Deep Web Q&A (account-wide {uid}_global_deepweb_pass, no TTL). Upfront multi-scene curations charge a dynamic aggregate batch total (10T–50T for 2–5 scenes: 5T per Single-Root scene, 0T per bundled Auto-Bridge scene, 10T per custom Multi-Root / Anchored scene, e.g. 2 Roots + 1 Bridge = 10T, 3 Roots + 2 Bridges = 15T, and + Add Scene root + bridge = 5T; standalone + Add Bridge Scene = 5T) with a single bundled 1T pre-flight fee (bundledSeedsLabel) credited against final settlement (0 extra user tokens for Overarching Zine synthesis on Scene >= 2 Direct Hits). V49.12 auto-refunds the 1T pre-flight debit strictly on technical errors (refundPreFlightLookupOnTechnicalError, type: 'refund_pipeline_error', conditional refund copy only when charged > 0) while clean not-found bouncer rejections retain 1T, and Box 4 multi-artist Remove recovery (recomputePreFlightDraftAfterSeedRemoval) dynamically settles reduced scene costs on the same curationSessionId while preserving the 1T credit. Partial-hop refunds persist batchHasPaidNonBridgeScene on curationSessions and curationJobs.inputPayload so a failed 0T bundled Bridge Scene refunds 0T (CurationFailureModal displays 'No extra tokens charged' with partialErrorRefundedTokens === 0) while a failed 5T standalone Bridge Scene refunds 5T (or 4T remainder after 1T pre-flight). Cloud Functions settlement dual-writes exact apiUsage and costUsd strictly to settlement transactions (['spend_live_synthesis', 'spend_direct_hit']), protecting pre-flight rows, and formats deduplicated multi-scene receipt labels via formatDeduplicatedReceiptSeeds (joined with ' + ', e.g. 'Radiohead + Madball'), paired with cleanReceiptSeedLabel on read to normalize legacy duplicated active/archived receipts while preserving band names containing '&' or ','. Workspace deletions follow a 2-Stage 30-Day Trash lifecycle: Stage 1 preserves 100% of graphData/scenes/canvasLayout for 0T user restoration; Stage 2 compacts heavy blobs to null upon permanent purge while preserving telemetry headers. On load, The Discovery Ledger automatically reconciles tokenTransactions against projects, reconstituting historical deleted runs as [ARCHIVED], tracks per-scene cold unit economics (avgColdSceneCostUsd, coldSceneCount, avgColdExpectedTokens) for KPI 3 (Avg Cold Scene vs dynamic token list price) and KPI 4 (Avoided @ ~$X.XX / cold scene), and retains 100% lifetime accounting accuracy." 
    },
    { 
        id: 44, 
        title: "Multi-Scene Infinite Board, Scene Namespacing & Layered Zine Hierarchy", 
        desc: "Projects (schemaVersion: 43) support up to 5 independent ProjectScenes (scene-1..scene-5, MAX_SCENES_PER_PROJECT = 5) on a single infinite CONNECTIONS canvas. Users can draft 1–5 independent scenes upfront before initial project creation (Create Zcene (N) dynamic button label) or click + Add Scene (which automatically focuses the \"Add root artist\" input). V49.13 Root Artist input polish: the dropdown opens at 2+ characters (plain Enter and + still submit 1-letter acts like X) and renders a single unified, relevance-ranked list merging Library, Global Archive, and the lazy static Wikidata artist directory (services/staticArtistCatalog.ts loading /catalog/v1/{xx}.json shards built by scripts/buildArtistCatalog.mjs from P2850 + enwiki; deduplicated by normalizeArtistMatchKey, no section headers, no right-hand genre text, subtle right-aligned queue_music Library indicator for Library artists, subtle Searching artists... loading row), uses tokenized word-prefix matching (shared/artistWordPrefixMatch.ts: exact, then start-of-name ignoring leading \"The\", then later-word prefix, e.g. \"the time\" ranks The Times ahead of The Life and Times), and pins a free-text + Add [typed] row (click, ArrowDown/ArrowUp/Enter, hidden on exact match or \";\" input); firebase.json hosting.headers lists the catch-all /** no-store rule first so immutable js/css bundles, immutable /catalog/v1/** shards, and no-cache /catalog/v1/manifest.json apply. Global Archive autocomplete (searchGlobalArtistSuggestions) queries canonical non-stub /artists docs via searchTokens word-prefix array-contains (buildArtistSearchTokens in shared/artistSearchTokens.ts, stamped in Step 6, healOrphanedAsset, and writeArtistCacheMany) with documentId() fallback when < limitCount, and Scenes 2..5 auto-collapse and blur on non-teased 0 -> 1 root commits (suppressNextAutoExpandRef guarding Bridge-shift re-expansion while keeping intentional 1 -> 2+ re-opened edits open). All three ROOTS chrome indicators (desktop header, collapsed left rail, mobile Roots tab) and Create / Update Zcene [N] reuse getAllProjectSeedArtistsList for deduplicated board-wide unique root artist parity across scene switches (unioning semicolon-delimited uncommitted search entries on the CTA), while individual Scene card headers remain clean without per-card root badges. Crates project cards pre-load configured scene count (sceneCount: Math.max(configuredScenes.length, ...)) so multi-scene projects immediately display SCENES: N during initial curation. Each Scene renders at its deterministic cluster center (1000 + sceneIndex * 1050, 1000) with namespaced canvas IDs (scene-k::canonicalId) so duplicate nodes remain in their respective Scene clusters while sharing canonical Deep Cut profiles. Settled scenes remain frozen in Coordinate Memory ([Rule 21]) when new scenes are added. resolveSceneNodeOverlaps guarantees 100% collision-free node and label placement (W = 7.5px/char + 22px + padding with min half-width >= 30px, 1° satellites r ∈ [62px, 85px], elastic Root Record Label petals r ∈ [85px, 120px], atan2(0,0) root fanning, 160 iterations max (with oscillation-free damped MTV convergence at iter >= 40) with 0.01px epsilon guard breaking on 0 overlaps, and post-overlap SVG DOM flush on simulation.on('end')). Initial canvas state defaults to a neutral rest state (isPassiveSelection = true: 100% node resting opacity, resting link states, no auto-hover tooltips until active interaction). Deterministic Scene 1 Entry & Card #1 Alignment: Completed single-scene and multi-scene projects deterministically initialize on Scene 1 (focusSceneCluster('scene-1', 0)) and Card #1 (activeNodes[0], Scene 1's Root Artist) in Neutral Rest State post-D3 zoom init. Every buildCompositeCanvasGraph call receives the full scenes array (including 0-node completed editorial Bridges) so computeCompactCanvasSlotMap closes empty horizontal voids immediately from initial completion through /crates reload with zero spurious reload autosave (pruneEmptyDraftScenes honors isSceneCuratedOrCompleted; handleSelectScene never mutates activeScene when isAutoBridge === true). isZeroNodeEditorialBridge and computeVisualSceneNumberMap keep dense visual numbering (1, 2) across Roots, the collapsed rail, and the truthful Zine SCENES masthead count, while muted unnumbered Roots Bridge cards render a subtle link Material Symbol inside the dashed 20px circle with DIRECT CONNECTION · Read in Zine / NO DIRECT BRIDGE · Read in Zine / BRIDGE SKIPPED · Read in Zine micro-copy clicking straight to [data-zine-anchor=\"section:${sceneKey}\"] via pendingZineSectionAnchor without calling onSelectScene; syncBridgeScenesForFlankingEdits updates and dirties preserved 0-node Bridges whenever a flanking root changes ahead of Update Zcene (0T bundled). Both initial load and active scene focus (focusSceneCluster) apply chrome-aware +1 reading framing (computeCameraFraming: 1.25x desktop wide with +32px Y offset below the 74px top legend bar, 2.25x mobile with scaleY * 1.575 vertical cap centered on the active scene's root artist and -24px Y offset above the bottom nav bar), while Fit to View (fitGraphToScreen) remains the 1.0x full-board overview reset. Tri-Panel Scene Synchronization: Selecting a curated Scene N pill in ROOTS frames Scene N (focusSceneCluster('scene-n', 750)) and synchronizes DEEP CUTS to Scene N's primary Root Artist in passive mode with cached details hydrated, preserving the selected node if already within Scene N (canvas clicks pass syncDeepCuts = false to prevent overriding direct node selections). Smart Camera Follow: Stepping through DEEP CUTS dynamically frames the target scene cluster under Scenario A (Zoomed Out Overview, k < 0.65) and Scenario B (Inter-Scene Navigation, dist > 500px), or smoothly pans to center off-screen nodes under Scenario C (Intra-Scene Inspection, k >= 0.65 & dist <= 500px, 80px viewport margin) while strictly preserving manual zoom. Scene removal of mapped scenes intercepts with Overwrite/Fork: collapsing to 1 scene clears the Overarching Zine (0T); matching a prior overarchingHistory signature restores the archived Overarching Zine & bridges instantly (0T); otherwise requires a 5T overarching_only re-synthesis while shifting downstream cluster coordinates left (-1050px) and canonically re-indexing sceneIds (scene-1, scene-2) with strict customName preservation via canonicalizeProjectScenes and 2-tier crossSceneLinks preservation via canonicalizeCrossSceneLinks (remapping ordinal scenes and preserving shared-entity identity bridges). 0-Token Curated Scene Reordering (reorderProjectScenes, v47.20): curated multi-scene pills expose Move Up / Move Down (curated-only, boundary-disabled, non-guest, blocked while curating) executing a collision-free single-pass bijection that canonically re-indexes scene-1..scene-k, shifts cluster & canvasLayout coordinates by ±1050px, remaps crossSceneLinks & overarchingHistory[currentSig], preserves custom names and per-scene Zine edits, respects Rule 16 bespoke titles & Rule 42 seedImageUrls order, persists immediately with sequence-guarded isSavingDocRef echo lock, and fits the full desktop constellation via reorderCameraSignal ahead of Smart Camera Follow. normalizeMarkdownLineBreaks sanitizes literal <br>, <br/>, and <br > tags into standard markdown double newlines before 3-column partitioning, preventing Gemini HTML breaks from collapsing layout. Mobile Scene-pill taps retain the ROOTS tab without disorienting camera snapping. Shared entities (identity) and AI sonic bridges (sonic_lineage) render as non-physics quadratic Bézier Cross-Scene Bridge Lines with 70–200px upward arc lift and hypot >= 12px degenerate arc guards, illuminating on endpoint node hover/selection with pointer-events: none line hitboxes, presenting directional narrative snippets ([Rule 26]) prioritized at the top of the node hover tooltip rather than on standalone line hover. Ephemeral Per-Scene Dim Duplicate Artists, Default Crossover Auto-Dim & Slimmer LegendCompoundPill Console: on multi-scene boards (>= 2 curated scenes, owners and /z/:id guests), computeSceneDuplicateNodeMap separates overlapping duplicateArtistIds (Root Artist + Artist unified with diacritic/The/ISO homonym guards) from dimmedNodeIds (duplicate artists plus intra-scene orphaned Label/Genre/Origin/Founded badges whose connected intra-scene artists are all dimmed duplicates, leaving shared metadata connected to surviving artists bright), while computeDefaultDimmedCrossoverSceneIds (isCrossoverSceneOnBoard) auto-dims structural Crossover scenes with duplicateCount > 0 by default on board load without overriding manual toggle-off across re-renders or reorders, and computeLiveSceneDuplicateState computes live active-duplicate counts across visible scenes with sole-bright-copy protection so inactive chips hide cleanly until un-dimmed. Users can toggle per-scene Dim Duplicate Artists / Show Duplicate Artists (join_inner) and Dim Scene / Show Scene symmetrically from the w-60 (menuWidth = 240) neutral-styled portaled ROOTS scene menu (keeping the yellow join_inner collapsed card restore icon) or the unified expandable Legend powered by LegendPillTokens and LegendCompoundPill (h-8 rounded-xl border pills without route stop numbers or legend notification dots, collapsing below 620px single-scene / 680px multi-scene on desktop, expanding into hug-width desktop pills with explicit desktop dismissal or into a w-[304px] More / Less Button size sm compact floating popover with 2-column fullWidth scene pills that collapses cleanly on outside click, Escape, or the bottom-left close button, single polarity Bright = Visible / Faded = Dimmed, and zero ROOTS active-scene coupling), dropping dimmed nodes and all incident spokes/bridges/metadata arcs to 0.05 opacity with zero physics wake while Deep Cuts navigation prefers non-suppressed twins. Deep Cuts enforce Ordering A (sequential Scene 1 → Scene 2 → Scene 3 with per-scene Root Artist anchoring, followed by scene-grouped labels) with Scene Membership badges (SCENE 1, SCENE 2, SCENE 1 & 2) and canonical Root badge resolution. Multi-Scene Lifecycle & State Hygiene: Client handleGenerateGraph pins confirmedBatchScenes locally and uses resolveConfirmedBatchScenesForJob (utils/sceneUiUtils.ts) to keep scenesRef.current and React state synced across await boundaries so multi-scene drafts never drop Scenes 2+ when Scene 1 is cached; hardened handleSnap Deadlock Safeguard 1 (shouldBypassStaleProjectSnapshotDuringSetup) ignores stale null/undefined/idle/completed snapshots lacking activeJobId while isInFlightSetupLock is active; Cloud handoff (<1.5s) and job snapshot listener release the hydration lock (isHydratingSessionRef.current = false); decoupled isSavingDocRef uses a 1000ms write-echo tail with immediate reset inside catch to guard autosave echoes without asserting isInFlightSetupLock; post-job completion synchronizes seedArtists, discoveryFilters, and lastAppliedFilters to Scene 1 baseline; overarchingHistory resets across all 5 project boundaries (create, clear, deep-link project switch, deep-link fallback, and project load); Step 0 tracks stepZeroHydratedSceneIds to eliminate false-positive batch catches; and client callable invocations lock a 180,000ms (180s) socket timeout. The Zine view renders a stacked hierarchy when scenes.length >= 2: H1 OVERARCHING ZINE at top → sequential H2 SCENE k editorials (with 0-node editorial Bridge chapters rendered as unnumbered interlude badges DIRECT CONNECTION / NO DIRECT BRIDGE / BRIDGE SKIPPED via formatZineSceneBadgeLabel, omitting duplicate outcome pills, matching PDF print 1:1, and excluded from ZineViewMenu; populated chapters render per-scene monochrome header pills ARTISTS: X for deduplicated non-root artists, conditional Bridge Scene UNIQUE ARTISTS: X via isCrossoverSceneOnBoard + computeSceneDuplicateNodeMap / computeBridgeSceneArtistCounts / buildCompositeSceneDuplicateMap when 0 < unique < total, mirrored as a quiet borderless N UNIQUE ARTISTS mono micro-line in collapsed curated ROOTS Bridge Scene cards when unique > 0, and LABELS: Y, omitting zero counts) → canonical-deduplicated DEEP CUTS grid. Project owners can toggle [ Edit ] / [ Done ] in the Zine sticky header to customize editorial headlines (ZineEditorialHeading: overarchingZineTitle H1 and scene.zineTitle H1/H2, defaulting to project.name / scene roots when unedited, with 1-click edit, live character counter, and reset to default), add an optional Intro / Dedication note (ZineIntroNote: overarchingZineIntro / scene.zineIntro, hidden in reading/guest mode when empty) and one optional aspect-[16/10] https:// editorial photo slot per semantic text block up to MAX_ZINE_IMAGE_SLOTS = 8 (Block 1..Block N via overarchingZineImages and scene.zineImages, supporting both legacy plain URL strings and ZineImageSlot { url, caption } metadata with transparent blockOffset: 1 migration, trailing-null trimming, optional <figcaption> captions, and one-click ←/→ adjacent block swap across 0..blocks.length - 1, persisted across re-curations and /z/:id shares). When unedited and empty outside Edit Mode, Zine sections preserve zero-diff columns-1 md:columns-2 lg:columns-3 flow; otherwise ZineEditorialColumns partitions semantic block indices (partitionBlockIndicesIntoThreeColumns) into self-contained [ImageSlot(i) + MarkdownBlock(i)] units across the 3/2/1 Responsive Flex-Column Engine: 3 balanced independent flex columns on desktop (>= 1024px, fusing colon lead-in + bullet blocks, image-weighted and end-tapered via estimateEditorialBlockHeight accounting for prose, bullets, and ~300px 16:10 photo cards, with severe H3 > min(H1, H2) taper penalty and single-closing-paragraph underflow guard guaranteeing Harm's Way resolves as [[0, 1, 2], [3, 4], [5, 6]], To Kill resolves as [[0, 1], [2, 3], [4, 5]], and American Football balances as [[0, 1], [2, 3, 4], [5, 6]] via Stage 2 rescue without starving Column 1, and 4-block Overarching Zines dynamically balance as [[0, 1], [2], [3]] preventing Column 3 tail-heavy tower overruns with zero layout jump on Edit toggle), 2 independent even/odd flex columns on tablet (768px–1023px, [0, 2...] left and [1, 3...] right to eliminate CSS Grid row-height dead gaps), and sequential Block 1 -> Block N stacking on mobile (< 768px), with referrerPolicy='no-referrer' and Reading Mode onError collapse. Zine Editorial Image Curation Assistant: clean [ Edit ] / [ Done ] mode toggle (omitting numeric badges), Block-Aware Google Images artist quick-search chips (udm=2) with Block 1 Root Artist anchor and strict type === 'artist' filtering (excluding genres/labels), and 1-click URL editor opening + editable auto-caption pre-filling." 
    },
    { 
        id: 45, 
        title: "Upfront Multi-Scene Batch Curation, Worker Phase 1 Deferral & Chained Baton Handoff (\"Cup of Tea\" Pipeline)", 
        desc: "Enables upfront configuration of 1–5 independent scenes (1–5 Root Artists per scene) before initial project creation. Column 2 sets deferPhase1ToWorker: true and returns HTTP 200 OK in <1.5s, deferring LLM topology generation to Column 3 to eliminate HTTP gateway timeouts. Backend resolvePipelineWorkerRouting in executeCurationPipeline.ts ensures any batch with hasOtherUncuratedScenes, updatedScenes.length >= 2, isUpfrontBatch, or targetIsBridgeScene sets shouldDeferToWorker = true, shouldSpawnCurationJob = true, and jobMode = \"standard\" (preventing a cached Scene 1 from short-circuiting as a 1-scene Direct Hit or downgrading to \"overarching_only\"). The background worker executes sequential chained hops (job_1 -> job_2 -> ... -> job_N with isChainedHop: true), stripping heavy graphData blobs via stripHeavyScenePayloadsForChainedJob while reading authoritative full scenes from users/{uid}/projects/{projectId} (including inside recoverStaleCurationLock). Core-Before-Bridge Hop Ordering: both Hop 1 retargeting and chained baton handoffs select the next scene via pickNextUncuratedScene (isStructuralBridgeSceneOnBoard), curating standalone core scenes before structural Bridge Scenes while preserving canonical sceneIndex board slot order (scene-1, scene-2, scene-3), and resolveChainedSceneSeedArtistsPayload prefers canonical seedIds/seedArtistIds over raw seedArtists. Context-Aware Elastic Bridge Curation (v50.6/v50.7): buildFlankingBridgeRosterContext reads flanking intentional scenes (plus prior completed Bridge Scenes on 5-scene boards) into excludedCanonicalIds along with flanking producers and cross-scene flankingOntologyReceipts; generateElasticBridgeGraphBackend (GENERATE_ELASTIC_BRIDGE_PROMPT_TEMPLATE + ELASTIC_BRIDGE_RESPONSE_SCHEMA, ThinkingLevel.MEDIUM, maxOutputTokens: 24576, bridgeMode: 'stepping_stones' | 'direct_connection') targets 3-6 net-new connective artists (hard cap 8) plus labels, intra-bridge links, and crossSceneAnchors. canUseDirectConnection strictly requires existingSharedArtists.length > 0 (never triggered by a shared producer or label alone). Attempt 2 corrective retry with non-regressive tuple winner selection triggers on lazy direct_connection punts or 0 post-dedup surviving artists when canUseDirectConnection === false, on finishReason === 'MAX_TOKENS' truncation, or on skeletal payloads (0 intra-bridge links, 0 valid crossSceneAnchors, or single-flank drops), with expanded [Elastic Bridge Phase 1 Telemetry] logging finishReason, usedRepairJson, phase1Usage, raw vs. surviving node/label/link/anchor counts, and isReroll. sanitizeElasticBridgeTopology strips duplicates and validates flanking crossSceneAnchors, remapAndPruneBridgeAfterStep2 remaps post-Step-2 canonical IDs and re-checks alias duplicates, and post-Option-P2 detectSeveredBridgeFlanks (rewrite-map aware) drives a bounded MAX_BRIDGE_POST_P2_REROLLS = 1 Clean Bridge Re-Roll reusing Attempt 1 verified profiles via attempt1VerifiedReuseMap with non-regressive selectWinningBridgeDraft selection and clean Attempt 2 cache isolation (bridgeOutcome: 'no_bridge' serves strictly as a rare post-Step-2 fallback if 0 artists survive on a non-overlapping pair). resolveStep4BGenreTarget preserves exact hydrated atomic genres on multi-genre Bridge Scenes, Pass 3 Wikimedia auto-hero seeding populates newly curated populated Bridge chapters (excluding flanking hero URLs; 0-node bridges blank), and per-scene bridgeCrossSceneLinks merge exempt from Step 3B's 5-link AI cap. Bundled 0T Bridge failures degrade gracefully (status: 'completed', bridgeOutcome: 'degraded', skipCooldown: true) without blocking remaining hops or Step 3B Overarching Zine. Batch-1 Primary-Seed Hoisting & Fail-Fast: hoistPrimarySeedsFirst and findFailedPrimarySeedInBatch (mirroring _isReadOnly and <1920 pre-recording classical composer exemptions via isCatalogVerifiedArtist) abort early with UNVERIFIED_SEED_ENTITY instead of hydrating remaining peer batches (skipped strictly for context-aware zero-duplicate Bridges). Partial-Hop Failure Auto-Title Hygiene: resolvePartialHopFailureProjectTitle re-reads the live project doc and recomputes auto-generated titles from surviving completed scenes while respecting Rule 16 bespoke titles. Per-Scene Disambiguation Hint Isolation: project-wide disambiguationHints ride across baton handoffs and Catch 2 retargeting so downstream Crossover and Root B hops retain Box 4 pre-flight metadata, while resolveSceneTopologyBackend and generateGraphDataBackend (buildScopedDisambiguationConstraintLines) strictly scope and deduplicate DISAMBIGUATION CONSTRAINTS to the active scene's seeds (excluding __MAP__ remap keys from prompt text) so single-root hops remain 100% blind to sibling roots and prevent Tier 1 /artists cache poisoning while Crossover hops retain all co-anchors. Step 0 pre-hydrates cached artist and label profiles across all batch scenes at job start, stripping scene-k:: prefixes to canonicalKey to populate existingProjectDetailsMap and prevent client hydration request storms upon completion. Step 3B Overarching Multi-Scene Zine synthesis strictly bypasses intermediate hops (k < N) and executes exclusively on the final hop across the completed multi-scene constellation. Crossover-Focused Bridge Editorial & Step 3B Macro Boundary: structural Bridge Scenes receive bridgeEditorialContext (buildBridgeEditorialContext, BridgeEditorialContext) in Step 3 with a 3-way directive split (populated stepping-stone corridor, direct_connection 0-node overlapping scenes, or rare no_bridge 0-node non-overlapping fallback with zero pipeline jargon) to keep the 2 AM Curator Voice without recapping sibling chapters, while Step 3B replaces raw Bridge synthesisRationale prose with concise bridgeCorridorThesis and enforces MACRO SYNTHESIS BOUNDARY, dual-threshold detectEditorialEchoOverlap (7-gram opener/thesis, 10-gram body), and the findUnanchoredPopulatedBridgeFlanks safety net without echoing individual chapter openers. Telemetry dual-writes of apiUsage and costUsd are strictly isolated to settlement transactions (['spend_live_synthesis', 'spend_direct_hit']), protecting pre-flight rows. Upon final completion (status: 'completed'), resolveCompletedActiveSceneId unconditionally persists finalProjectScenes[0] ('scene-1', preventing retargeted Bridge Scene final hops from landing on scene-2), synchronized with App.tsx [ProjectLoader] and [Curation Reconnect] landing on Scene 1 (1000, 1000) and selecting Scene 1's primary seed node in passive rest state post-D3 zoom init." 
    },
    {
        id: 46,
        title: "Pre-Launch Security Rules, Uniform 1-at-a-Time Concurrency Lock, Stale-Job Reaper & App Check Readiness",
        desc: "Hardens firestore.rules (curationJobs client create/update blocked, parenthesized isSignedIn() && (...) precedence on /artists and /labels, users/{uid} clientWritableUserKeys() allowlist + lastTopUpAt null guard, server-owned project telemetry guards including deepWebApiUsage, permitting solely generationType == 'Clone' on non-admin project create while keeping generationType immutable on update, Admin-write-only curationLocks/{uid}, server-only curationCooldowns/{uid}, and Admin-read/server-write-only adminLedger/system/curationFailures/{eventId}), enforces Firebase Auth on healOrphanedAsset and server.js POST /api/artist/scrape-video-id (plus UID + email + email_verified admin alignment), caps all users uniformly (including Admin) to 1 active curating Zcene via atomic curationLocks/{uid} transactions (surfacing 'View Active Curation' on Crates and 'Curating Active Zcene' on CreateProjectCard, zero em-dashes) plus O(1) pre-debit assertCurationRetryGuard on curationCooldowns/{uid} (30m same-seed cooldown after 2 failures/2h via CURATION_SEED_COOLDOWN and 2h user pause after 4 refunded failures/24h via CURATION_DAILY_FAILURE_LIMIT, caller.isAdmin exempt, reset on clean completion via clearSeedFailureCooldown), bounded lock heartbeat refreshCurationLock (maxExpiresAtMs = jobStartMs + 660_000), 10-minute STALE_LOCK_TTL_MS Reaper + inline recovery auto-refunds, persistent zero-redundancy CurationFailureModal for failed/partial projects, partialApiUsage checkpoints, enriched sunk-cost failure receipts (errorCode, seedArtists) in adminLedger/system/curationFailures with a 24h alert banner + #admin-curation-failures jump link in UsageAnalyticsPage and non-blocking Resend email trigger notifyAdminOnCurationFailure, and Firebase App Check in Monitor Mode."
    },
    {
        id: 47,
        title: "Admin Token Grants, Flexible Beta Top-Ups, UK/EU Legal Waiver & Zine Save as PDF Print Engine",
        desc: "Adds server-verified adminGrantTokens (strict caller.isAdmin gate, getUserByEmail resolution, atomic tokenBalance increment preserving lifetimeTokensPurchased, immutable admin_grant receipt, Admin-only UsageAnalyticsPage card), upgrades simulateStripeTopUpCallable for authenticated beta users via the ALLOW_SIMULATED_TOPUP === 'true' kill-switch with [50, 100, 150] presets (min 50T / £5.00, max 1,000T at £0.10/T), required UK/EU 14-day immediate digital delivery waiver + /terms legal page (GlobalWall exempted, 30-day GDPR wind-down clause), spinnerless number inputs, pinned modal error banners outside <ModalBody>, and native window.print() Zine Save as PDF (formatZinePrintDocumentTitle -> 'Zcene - <Title>.pdf', @layer base @media print unlocking all 6 viewport/scroll traps for clean light editorial multi-page PDF output including Deep Cuts)."
    },
    {
        id: 48,
        title: "Server-Side Account Deletion, GDPR Art. 17 Erasure & Anonymised P&L Preservation",
        desc: "Locks client allow delete on users/{userId} to Admin-only (excluding the sole Admin UID) in firestore.rules and routes all self-serve deletions through deleteUserAccount (onCall Cloud Function with enforceAppCheck, fail-closed sole Admin self-deletion hard-block via isProtectedAdminIdentity returning permission-denied / ADMIN_ACCOUNT_PROTECTED before any DB/Auth calls, auth_time <= 300s recent-login verification, seamless Google reauthenticateWithPopup retry on REQUIRES_RECENT_LOGIN, and active curation lock guard). Preserves one zero-PII financial summary under adminLedger/system/deletedAccountTelemetry/{uuid} (Admin-read, server-write-only) folded into UsageAnalyticsPage computeAggregateMetrics, scrubs PII on curationFailures (uid, userEmail, projectName, seedArtists) to 'deleted_account', chunk-deletes all user subcollections, legacy projects, sharedZcenes, locks, cooldowns (curationCooldowns/{uid}), ttsDailyUsage/{uid}, sessions, and jobs, deletes the Firebase Auth user via Admin SDK, hides Delete Account for Admin in AccountModal.tsx with defensive App.tsx guards, and enforces explicit live tokenBalance forfeiture disclosure and confirmation checkbox in the Design System Delete Account modal."
    },
    {
        id: 49,
        title: "Contextual Label Snippets, Tier 1 /genres/{genreId} Hydration & On-Demand Metadata Cross-Scene Lenses",
        desc: "Upgrades Column 2 prompts to emit atomic single-genre nodes and specific US English artist<->label predicates (zero generic filler, zero em-dashes; Label-aware fallbacks in shared/linkContext.ts), feeds labelRosterLines into Column 3 Step 3 for mandatory scene-contextual Label hooks matched via normalizeLabelId (mirrored in buildCompositeCanvasGraph via normalizeCanonicalLabelId), and closes the cacheQualification.ts recommendationReason gate for both Artists and Labels. Adds zero-dependency shared/genreNormalization.ts (normalizeGenreId, formatGenreDisplayLabel, dropping ambiguous bare prog/psych) and non-fatal Step 4D batched gemini-3.6-flash (low) hydration into server-write-only Tier 1 /genres/{genreId} (365d soft-expiry from immutable createdAt, stamped directly onto finalGraph.nodes for 0-read Direct Hit and /z/:id parity). Eliminates the App.tsx infinite genre queue loop (break on cache miss, artist||label queue filter, !isEntityNode click guard) and delivers unified desktop click-to-pin + top-right × dismissal via pinnedLensRef inside a zero-reflow relative pr-8 gutter (with px-3.5 py-2.5 on the inner overflow-y-auto wrapper for unclipped × hover corners and locked-pin hover isolation blocking neighbor mouseenter hijacking until ×, Escape, re-click, background click, or clicking another node) across both Entity and Metadata nodes (keeping Deep Cuts and #F6E468 arcs active on Entity ×/Escape/re-click dismissal while Genre, Founded, and Origin nodes stay canvas-only spotlight lenses illuminating matching non-dimmed siblings across scenes, connected artists, transient physics-free #F6E468 star-topology arcs via path.metadata-bridge-line, and zero-em-dash count cues), paired with 2-zone contextual Label hover tooltips, unified mobile top-right × banner dismissal, and Scene 2+ own-scene fallback rationale parity."
    },
    {
        id: 50,
        title: "Gravity (Lineage + Sound), Tier 1 sonicDna Piggyback & Relocated Markers",
        desc: "Introduces zero-cost, dependency-free shared/gravity.ts computing Lineage (max-product Dijkstra strictly over artist<->artist edges with 0.78 hop decay, co-resident intra-scene priority when artist and target root share >= 1 scene before falling back to cross-scene bridges, identity 0-hop 1.0, sonic_lineage * 0.80, 1-5 dots from Inner Circle through Close Peer, Scene Peer, Outer Orbit, Far Edge, plus Unlinked at 0 dots) and Sound (normalized RMS distance over 6 calibrated integer 1..10 sonicDna axes: aggression, atmosphere, melody, experimentation, electronic, drive, mapped to 1-5 dots: Sonic Twin at rmsDiff <= 1.10 [sumSq <= 7], Close DNA <= 2.25, Shared Pulse <= 3.30, Distant Echo <= 4.50, Sonic Contrast > 4.50, returning null gracefully when either artist lacks sonicDna). Piggybacks sonicDna onto ARTIST_NODE_DETAILS_SCHEMA in Step 2 and JIT healing at $0.00 extra calls while omitting and defensively stripping it on Labels; enforces valid 6-axis sonicDna as a hard artist qualification requirement across isFullyQualifiedEntityProfile, qualifyCacheEntry ('STUB' verdict blocking sonicDna-less Direct Hits), validateArtistDetailsSchema, enforceArtistCacheSchema, and healOrphanedAsset (labels and genres 100% exempt; Rule 40), accepts terminal imageUrl: null / '' when itunesScrapeVersion >= 4 (with 1:1 founded & itunesScrapeVersion: 4 JIT parity), and preserves sonicDna monotonically across all 4 manual App.tsx hydration/merge paths. Mounts slimline 5-dot <GravityReadout> in-flow above album artwork in a @container-responsive 1-to-2 column grid (grid-cols-1 @[350px]:grid-cols-2, w-[46px] @[350px]:w-auto aligned stacked dot columns, leading-none optically centered 8px mono LINEAGE + SOUND sub-labels, leading-snug 10px tier labels, 6px white dots, zero % scores, zero orbital rings, no rendered 'via Crossover' suffix, plus a Deep Cuts-only 14px portaled <InfoTooltip> 2-line Lineage & Sound explainer omitted from Zine View and PDF print alongside a full #gravity HelpPage reference) in both Deep Cuts and Zine (right-aligned single-root plain static root name matching pill typography without a button border, suppressed on sole root card; multi-root up to 2 clickable rounded-md monochrome Utility Pill root chips plus document.body-portaled dynamic-width +N overflow popover w-max min-w-[120px] max-w-[min(240px,calc(100vw-24px))] listing only the hidden dot-free overflow roots and promoting selected roots to slot 1; sticky Deep Cuts cross-scene root selection; static '<Root>' print label and uniform #27272a .zine-print-gravity-dot* print CSS) alongside Deep Cuts' fixed-height sticky header (docked My Stack, Markers, Pin, truncated compact title, hidden group-hover/title:inline-flex copy icon wrappers, ResizeObserver expandedHeaderRef scroll anchor with slimline narrow-resize re-snap + 8px hysteresis), Zine's decoupled zero-layout-shift sticky pill overlay (sticky top-2 h-9 -mb-9 print:hidden opacity toggle over static full-size header + 20px sentinel deadband, visual scroll anchoring on Edit/Done toggle, and one-tap Paste on empty URL inputs), and read-only single-line <SnippetGravityStrip> in Map Snippet Zone 1.5 (DESKTOP_TOOLTIP_NODE_GAP = 36 clearance, canvas-aware clamping via computeDesktopTooltipPosition + resolveDesktopTooltipBounds clearing CONNECTIONS header, top Legend bar, bottom edge, ROOTS left edge, and left-flipping before DEEP CUTS, plus frozenPinnedTooltipPosRef pan/zoom freeze with zoomViewportCacheRef rect caching while keeping mobile top-drop banners untouched, single-occurrence case-aware subject highlighting via splitSnippetSubjectHighlight, same-entity identity twin exclusion from Zone 2 bullets, zero vs. prefix, min-w-0 flex-1 truncate root label, right-aligned fixed-width w-[90px] LINEAGE and w-[78px] SOUND columns with leading-none 8px mono sub-labels across all artist nodes excluding self, active/own scene roots first then strongest cross-scene root up to <=2 rows, zero-reflow pr-8 × gutter, shortened 'View X more' mobile CTA). Renames user-facing Style / Style Profiles to Markers (stylus_highlighter replacing Flame; Zine Edit upgraded to edit_square; 100% backwards-compatible users/{uid}.taste, zcene_user_taste, and slot #3 STYLE) and user-facing Crossover / Add Crossover copy to Bridge Scene / Add Bridge Scene (100% backwards-compatible with legacy Firestore 'Crossover' scenes via structural isCrossoverSceneOnBoard), renders active Markers directly on the page as hand-drawn ink loops and underlines with zero 5-bar meter block, zero metadata text tinting, direct-on-ink MarkerInkPopover tap/click inspection (hiding non-soloed strokes completely and using mobile-scroll-safe tap dismissal), stateless + Add to Markers toast feedback, an open-ended KEYWORDS field (0/200), a hidden print:flex PDF legend key, native MEMBERS vertical liner-notes discovery with Also in gold links (MEMBERS_INITIAL_CAP = 6), Artist card section order (BIO -> SELECTED WORKS -> MEMBERS -> SCENE CIRCLE), and country-only Origin alias matching via evaluateOriginMarkerMatch. Pass 10 adds debounced App.tsx autosave serialization, closed-Q&A builder deferral, frontend Gravity caching, print-safe decoding='async', panel-mode active windowing ([viewedIndex - 1, viewedIndex + 1] + selectedIndex + V45.20 activeAudioCardIndex) + React.memo prop stabilization, synchronous desktop Close Zine renderMode + scrollTop reset + fixed h-16 Header, executeCurationPipeline resolveBatchTargetScene / mergeTargetSceneForPipeline multi-scene append preservation, and async chunk splitting via components/ui/Primitives.tsx for StyleGuidePage, UsageAnalyticsPage, and HelpPage with consolidated Google Fonts loading. Adds TokenConfirmationSceneBreakdown ('Scenes' / 'New Scenes' Root and Bridge breakdown) and permission-free 'Your Zcene is ready' signals (utils/curationNotifier.ts: gesture-unlocked two-note Web Audio chime on Confirm / Confirm & Generate / document gestures persisted via zcene_ready_chime_enabled and Header Ready Chime switch with async resume, 250ms anti-ghost-chime guard, and PCM WAV HTMLAudioElement fallback, background document.title '● Your Zcene is ready - Zcene' and emerald-badged inline SVG favicon with visibilitychange/focus reset, cross-view ready toast with Open CTA, strict suppression on partialError/failures/3s Direct Hits, zero window.Notification prompts). V49.7 Cover Art Switcher & Unified Visual Selected Works: Renames ArtworkSwitcherPopover to Choose Cover Art (Choose cover art / Close cover art picker, no subtitle, provider-neutral empty state 'No alternate verified covers found.', Reset to default retained) and routes fetchVerifiedArtistAlbumsForArtworkSwitcher through buildUnifiedDiscographyWithCatalog for 1:1 parity with Selected Works (deduplicating identical sleeve URLs, 36-cover safety cap, always preserving the ACTIVE cover, and falling back to clean singles only when < 2 core covers exist). Unifies artist headings under Selected Works (keeping Key Catalog Releases for Record Labels and text-only rows without catalog lookups for pre-1920 classical composers). Client-side IntersectionObserver-gated enrichment (200px panel, 800px Zine) is backed by 7-day LRU-150 localStorage (zcene_artist_catalog_v1), two-lane Zine background pre-warming (12 uncached artists max, 700ms spacing, preempted by viewport/switcher lookups), and a session HTTP 403/429 circuit breaker, merging missing core LPs (>= 7 tracks) plus adaptive EPs (>= 4 tracks) and explicit demos (\\bdemo\\b, >= 3 tracks) when core studio count < 6 while filtering singles, platform sessions/originals (iTunes Session/Originals/Live/Festival), colon : Live, DJ/dub mixes, promo singles, compilations, karaoke/tribute, reissue duplicates, and archival box sets, cleaning storefront edition suffixes safely via cleanAlbumDisplayTitle, and rendering 36px w-9 h-9 rounded-md sleeves (100x100bb, eager decoding='sync' for Save as PDF collapsed-row safety, z-[25] inset bezel) outside album-preview-btn-* so @media print hides only the overlaid variant='sleeve' play control (44px mobile touch halo, compact unavailable overlay, silent play-circle fallback). V49.9 Pill-Diet, Print-Safe Hairline Metadata, Unified Sticky Deep Cuts Header & Zine Subgrid: Replaces routine metadata pills with print-safe border-l HairlineRow typography across Crates Grid Cards (Option B 2-row ProjectCardMetricRows over the untouched flat bg-zinc-950/55 tint with white text and 1px text-shadow, plus hairline EDITED date/time via formatSystemTimestampParts and ProjectTimestampDisplay), List/Trash views (quiet plain Mapped text on completed rows, exception pills reserved strictly for Unmapped, Mapping..., Failed, and Trash retention countdowns; divide-x 5-column mobile list strip), and Zine Overarching/Chapter mastheads (100% pill-free hairline datelines including CROSS-SCENES plus wrapping ROOTS subline). Retires ProjectMetricPill. Unifies Deep Cuts into a single sticky header (opens cleanly at scrollTop = 0 with full unwrapped title beside items-start action icons, removes the 350ms pre-scroll polling loop, collapses to single-line truncate with scrollTop > 12 / <= 2 hysteresis and lost-height marginBottom reservation, decoupled isZineHeaderStuck). Shares EntityKicker across single-scene and multi-scene Deep Cuts and Zine cards (drops ARTIST, keeps LABEL, retains xs outlined ROOT/LIBRARY micro-pills with explicit .zine-print-root ink rules, inset border-t border-zinc-800/60 divider above GRAVITY in Deep Cuts, and natural items-start top-heading card alignment with space-y-6 internal flow, replacing the earlier 4-track CSS subgrid in V49.10)."
    }
];

const DiscoveryFlowDiagram: React.FC = () => (
    <div className="w-full py-6 px-4 bg-zinc-950/50 rounded-xl border border-zinc-800 mb-8">
        {/* Tier 1: 3-Column Core Pipeline */}
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_auto_1fr_auto_1fr] print:grid-cols-1 print:gap-4 items-stretch justify-center gap-3 px-1 mb-6">
            
            {/* Column 1: React UI */}
            <div className="flex flex-col flex-1 min-w-0">
                <div className="p-4 rounded-xl border border-zinc-700 bg-zinc-900/80 h-full flex flex-col justify-between">
                    <div>
                        <div className="text-primary text-[10px] font-mono mb-1 uppercase tracking-wider font-semibold">Column 1</div>
                        <div className="text-white font-medium text-sm mb-3">React UI</div>
                        <ul className="text-[11px] text-zinc-400 space-y-3 break-words [overflow-wrap:anywhere]">
                            <li>
                                <span className="text-primary font-medium">1 & 2. Submit Root(s) + 3-Tier Anchors & Upfront Multi-Scene Drafting ([Rules 1, 16, 41, 44, 45]):</span> Evaluates <code>hasActiveDiscoveryFilters</code> & per-root cache status across 1–5 scenes in ROOTS. Users can draft 1–5 independent scenes upfront before initial creation (<code>Create Zcene (N)</code>) or click <code>+ Add Scene</code> (which auto-focuses the "Add root artist" input). The Music Library modal (<code>LibraryDialog</code>) operates project-wide across all scenes via <code>normalizeArtistMatchKey</code>, rendering live <code>getSceneDisplayName</code> <code>&lt;HairlineRow wrap /&gt;</code> provenance tags below the artist name on checked rows, sorting selected rows project-wide, adding unchecked artists to the active scene (up to <code>5</code>), and removing checked artists across holding scenes while reconciling untouched draft Bridge Scenes. Default project &amp; Zine titles dynamically format using commas (<code>', '</code>) for intra-scene roots and pluses (<code>' + '</code>) for inter-scene boundaries via <code>generateProjectTitleFromScenes</code>, write-locked against bespoke custom titles (<code>isAutoGeneratedProjectTitle</code> [Rule 16]). Crates cards pre-load <code>SCENES: N</code> during curation. Single-Root: <code>5T</code>; Multi-Root/Anchored: <code>10T</code>; 100% of curations enter Box 3.
                            </li>
                            <li>
                                <span className="text-primary font-medium">3. Token Spend & Top-Up Gate ([Rules 18, 43, 45]):</span> <code>&lt;TokenConfirmationDialog&gt;</code> intercepts every curation (<code>5T–50T</code> dynamic batch sum via <code>computeBatchScenesTokenCost</code> + <code>TokenConfirmationSceneBreakdown</code> <code>Scenes</code>/<code>New Scenes</code> Root &amp; Bridge counts showing <code>0T</code> bundled vs <code>5T</code> standalone bridge pricing + bundled <code>1T</code> pre-flight fee via <code>bundledSeedsLabel</code> across all uncached scenes; <code>3T</code> Deep Web Q&amp;A 3-message account pass; prompts <code>&lt;SimulatedStripeModal&gt;</code> <code>£5/£10/£15</code> if low balance). On "Confirm", synchronously unlocks <code>AudioContext</code> (<code>unlockAudioContext</code>) and transitions immediately (0ms cross-fade, keeping mobile on ROOTS) into Box 4 <code>&lt;ConsolidatedValidationModal&gt;</code> with inline <code>isVerifyingOrigin</code> loading while Flash 3.6 runs in background.
                            </li>
                            <li>
                                <span className="text-primary font-medium">Flash 3.6 Collision Detection &amp; $0.00 Front-Door iTunes Catalog Proof (-1T Read-Only Pre-Flight):</span> Calls <code>validateSeedOriginCallable</code> (<code>thinking_level: minimal</code> / <code>low</code> on Escape Hatch, Zero Search Grounding, strictly read-only on <code>/artists</code>) paired with <code>verifySeedInItunesCatalogBackend</code> across BOTH Initial Pre-Flight and Escape Hatch (pre-rejecting generic placeholders via <code>isGenericPlaceholderRelease</code>, exempting &lt;1920 classical composers, tolerating reissue years on distinctive albums, enforcing &plusmn;1 year on self-titled-only acts, accumulating <code>rejectedItunesArtistIds</code> across retries to defeat the storefront availability trap, and failing closed with <code>not-found</code> / <code>unavailable</code>) alongside <code>resolveItunesCanonicalArtistNameBackend</code> (<code>1500ms</code> fail-open timeout, gated on <code>!isAmbiguous &amp;&amp; !originHint &amp;&amp; !genreHint</code> with Pass 1 exact-match priority over Pass 2 optional leading <code>"The "</code>). Deducts non-refundable <code>1T</code> lookup fee once per uncached batch, snaps unambiguous artists to Apple Music's canonical billing (<code>"The Murder City Devils"</code>, <code>"At the Drive-In"</code>), and forces <code>correctedInput = false</code> on case-only matches (<code>"void"</code> &rarr; <code>"Void"</code>). Runs concurrently inside Box 4 with <code>validationRunIdRef</code> cancellation guard.
                            </li>
                            <li>
                                <span className="text-primary font-medium">4. Confirm Your Artists &amp; Inline Origin Verification ([Rules 11, 17, 20, 38, 45]):</span> <code>&lt;ConsolidatedValidationModal&gt;</code> deduplicates overlapping roots across multi-scene drafts via <code>getDedupeKey</code> (rendering <code>sceneLabels</code> provenance pills on <code>&lt;ArtistVerificationCard&gt;</code> and propagating candidate/Escape Hatch updates across matching scene entries), presents inline micro-spinners for verifying roots, transitioning dynamically to verified cards, Pass 1 canonical band-name, typo &amp; official leading <code>"The "</code> auto-correction (<code>correctedInput: true</code> / <code>isCorrected: true</code>, restoring omitted official <code>"The "</code> while preserving non-<code>"The "</code> acts, keying single-artist router stubs strictly by canonical bare slug, pruning superseded pre-correction keys &amp; syncing draft scene titles upon confirmation, and promoting post-canonicalization cached Root hits to <code>isTopologyHit: true</code> for instant <code>-4T</code> remainder Direct Hit settlement), multi-scene duration estimate (<code>~3*K–5*K minutes (~3–5 mins per scene)</code>), disambiguation radio, or Escape Hatch (<code>-1T</code> per re-query). "Confirm &amp; Generate" button stays disabled until verification finishes.
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li><span className="text-zinc-300">Direct Hit / Typo Corrected Exit:</span> Routes through <code>authorizeDirectHitCallable</code> (settling <code>-5T</code> or <code>-4T</code> remainder) directly to Box 7 (queuing <code>overarching_only</code> background synthesis at <code>0T</code> when Scene &ge; 2).</li>
                                    <li><span className="text-zinc-300">Zero-Pollution Rejection &amp; V49.12 Pre-Flight Recovery:</span> Unverified Initial Pre-Flight &amp; Escape Hatch inputs rejected with unified amber notices and tightened catalog-verification copy (zero em-dashes); zero unverified stubs written. Clean <code>not-found</code> rejections keep the 1T lookup fee, while technical errors (Gemini exceptions/parse failures, iTunes 1st-call and mid-flow 2.5s deadline/429/5xx) return <code>unavailable</code> and atomically auto-refund 1T via <code>refundPreFlightLookupOnTechnicalError</code> (conditional refund copy only when <code>charged &gt; 0</code>). Multi-artist Box 4 batches surface Tier 2 <code>Remove</code> recovery (<code>recomputePreFlightDraftAfterSeedRemoval</code>), live scope/cost updates on the same <code>curationSessionId</code>, and an inline Cancel Credit Guard on <code>Cancel</code>, <code>X</code>, backdrop, and <code>Escape</code>.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">5 & 7. Active Loader Gate (LOCKED) &amp; Mobile Tab Switch &rarr; Render Multi-Scene Zcene ([Rules 21, 24, 26, 29, 39, 40, 44, 45, 50]):</span> The full-screen curation loader and mobile tab switch to CONNECTIONS (<code>'spiderweb'</code>) activate ONLY AFTER the user clicks "Confirm &amp; Generate" in Box 4 (which also unlocks <code>AudioContext</code> alongside <code>installAudioContextGestureUnlocker</code>; chime preference is controlled via Header <code>Ready Chime</code>). Live synthesis locks UI until Column 3 sets project status to <code>'completed'</code>; client <code>handleGenerateGraph</code> pins <code>confirmedBatchScenes</code> locally via <code>resolveConfirmedBatchScenesForJob</code> (<code>utils/sceneUiUtils.ts</code>) to keep <code>scenesRef.current</code> and React state synced across <code>await</code> boundaries (never dropping Scenes 2+ when Scene 1 is cached), and hardened <code>handleSnap</code> Deadlock Safeguard 1 (<code>shouldBypassStaleProjectSnapshotDuringSetup</code>) ignores stale <code>null</code>/<code>undefined</code>/<code>idle</code>/<code>completed</code> snapshots lacking <code>activeJobId</code> while <code>isInFlightSetupLock</code> is active; clean completions (<code>!partialError</code>, skipping 3s Direct Hits) trigger permission-free ready signals (<code>utils/curationNotifier.ts</code>: two-note chime with async <code>resume()</code>, 250ms anti-ghost-chime guard, and PCM WAV <code>HTMLAudioElement</code> fallback, background <code>● Your Zcene is ready - Zcene</code> tab title + emerald-badged SVG favicon with <code>visibilitychange</code>/<code>focus</code> reset, cross-view <code>Your Zcene is ready</code> toast with <code>Open</code> CTA, zero <code>window.Notification</code> prompts); Deep Web Q&amp;A consults unlock or resume account-wide pass (<code>{'{uid}_global_deepweb_pass'}</code>; <code>3T</code> / 3 msgs, no TTL) via <code>unlockDeepWebSessionCallable</code>. Drops loader on Direct Hit or batch completion (zero-storm client hydration due to Column 3 Step 0), deterministically locking <code>activeSceneId</code> via <code>resolveCompletedActiveSceneId</code> (<code>'scene-1'</code>) and centering camera on Scene 1 <code>(1000, 1000)</code> and Card #1 in passive rest state post-D3 zoom init. Renders Multi-Scene Infinite Board D3 Canvas (scenes at <code>(1000 + sceneIndex * 1050, 1000)</code> with namespaced IDs <code>scene-k::canonicalId</code>, <code>resolveSceneNodeOverlaps</code> collision protection, and non-physics quadratic Bézier Cross-Scene Bridge Lines with <code>hypot &ge; 12px</code> collision protection, illuminating on endpoint node hover/selection with top-prioritized bridge snippets, Zone 2 same-entity identity twin exclusion, and Zone 1.5 read-only <code>&lt;SnippetGravityStrip&gt;</code> in desktop 320px tooltips (<code>DESKTOP_TOOLTIP_NODE_GAP = 36</code>, <code>resolveDesktopTooltipBounds</code> canvas clamping, <code>frozenPinnedTooltipPosRef</code> pan/zoom freeze) and untouched mobile banners, plus shortened <code>View X more</code> CTA), stacked <strong>Zine</strong> View (<code>OVERARCHING ZINE</code> H1 &rarr; <code>SCENE k</code> H2s &rarr; canonical-deduplicated <code>DEEP CUTS</code> grid), and Deep Cuts (<code>&lt;DetailsPanel&gt;</code>). Enforces <strong>Ordering A</strong> (Per-Scene Root &rarr; Peer Artists &rarr; Labels deduplication sequence with Scene Membership badge resolution) with in-flow 5-dot <code>&lt;GravityReadout&gt;</code> (<code>@container</code> responsive <code>grid-cols-1 @[350px]:grid-cols-2</code>, aligned stacked dots via <code>w-[46px] @[350px]:w-auto</code>, <code>leading-none</code> <code>8px</code> mono <code>LINEAGE</code> + <code>SOUND</code>, <code>6px</code> neutral white dots, single-root plain static label or multi-root 2-chip + portaled dynamic-width <code>+N</code> popover listing hidden dot-free overflow roots with slot-1 promotion, sticky Deep Cuts root, static <code>#27272a</code> print label) mounted above album artwork in both Deep Cuts and Zine alongside Deep Cuts' fixed-height sticky header with slimline narrow-resize re-snap, <code>hidden group-hover/title:inline-flex</code> title copy icons, and Zine's decoupled zero-layout-shift floating sticky pill (<code>h-9 -mb-9</code> overlay + static full-size header + <code>20px</code> deadband), overlaid with One-SVG Concentric Artwork Watermark on Deep Cuts Hero and artist-only Map Snippet thumbnails (<code>variant="snippet"</code>) for strictly lazy-on-tap 30s audio previews (4-way live-synced across Map Snippet, Hero, matching Selected Works rows via shared <code>resolveHeroPreviewTarget</code> + <code>heroItunesCollectionId</code> + <code>previewCollectionId</code> stale-cache guard, and the global <code>FloatingAudioPill</code> with seek slider, manual Next Artist skip, <code>beginPreviewLoading</code> / <code>endPreviewLoading</code> loading tokens, and <code>subscribePreviewCacheUpdates</code> reactive <code>no preview</code> broadcasting; guest-track <code>artistId</code> hijack guard and catalog mismatch defense; omitting <code>&lt;AlbumAudioPreviewButton&gt;</code> on unverified Tier 4 text-only artists, keeping fixed-width disabled slash controls with quiet right-aligned <code>No preview</code> metadata text on unavailable Selected Works rows, splitting vinyl <code>" / "</code> A/B-side titles in <code>itunesPreviewService</code>, and pairing mutual exclusion with Chirp 3: HD Zine Audio Narration). Renders active <strong>Markers</strong> (<code>stylus_highlighter</code>, backwards-compatible <code>users/{'{uid}'}.taste</code>) directly on card text without a 5-bar meter or metadata text tinting, pairing canonical <code>nodeStyle</code> matching on slot #3 ([Rule 39]) with country-only Origin alias matching (<code>evaluateOriginMarkerMatch</code>, [Rule 50]); <code>SCENE CIRCLE</code> defensively filters out member and self-name duplicates ([Rule 40]). Includes the Zine Editorial Image Curation Assistant (V49.7) with a clean <code>[ Edit ]</code> (<code>edit_square</code>) / <code>[ Done ]</code> editorial toggle (omitting numeric badges, preserving scroll anchoring on toggle), Block-Aware artist (<code>band</code>) and record label (<code>record label</code>, skipping Wikimedia silently) quick-search chips with strict genre exclusion, inline 1-tap Wikimedia Commons / Wikipedia photo suggestions for artists (parenthesized <code>OR</code> fallback, strict artist-name relevance gate, silent empty state, <code>origin=*</code>, <code>pilicense=free</code>, <code>iiurlwidth=800</code> exact <code>thumburl</code>, Tier 3-only), adaptive <code>More</code> / <code>Search on Google Images</code> (<code>udm=2</code>) fallback, manual URL paste editor, and Deep Cut 1-tap Cover Art Switcher (<code>ArtworkSwitcherPopover</code>, <code>Choose Cover Art</code>, visible on hover/touch in both Deep Cuts and Zine View Reading/Edit Modes, 1:1 parity with <code>Selected Works</code> via <code>buildUnifiedDiscographyWithCatalog</code>, sleeve URL dedup, <code>ACTIVE</code> cover safeguard, <code>&lt;2</code> core-cover clean-single fallback, synced <code>heroItunesCollectionId</code> preview, Tier 3-only with Step 6 write-back immunity). V49.10 polish adds resting sleeve overscan (<code>scale-[1.07]</code> / <code>group-hover/artwork:scale-[1.10]</code> with Tailwind v4 <code>transition-[opacity,transform,scale]</code>, <code>bg-zinc-950</code> parent-only clipping, and a <code>ring-black/60</code> resting inset edge seal shifting to <code>ring-white/25</code> on hover for hero artwork; <code>scale-[1.05]</code> on Selected Works, Cover Art Switcher with <code>transition-[transform,scale]</code>, and MusicGraph snippet thumbnails; <code>scale-[1.06]</code> on Crates cards; <code>16:10</code> editorial photos untouched), removes the 4-track Zine CSS subgrid in favor of natural <code>items-start</code> top-heading alignment and <code>space-y-6</code> card flow, adds Edit Mode <code>&larr;</code> / <code>&rarr;</code> image reorder follow-scroll inside <code>#magazine-scroll-container</code> with a <code>1100ms</code> <code>ring-primary/60</code> highlight, introduces the <strong>Personal Note</strong> hug-width yellow underline (<code>w-fit max-w-2xl pb-2.5 border-b-[3px] border-primary</code>, <code>#ca8a04</code> print ink), owner-only Read-Mode strict Wikidata <code>P2850 === itunesArtistId</code> &rarr; preferred <code>P18</code> &rarr; <code>sitelinks.enwiki</code> lead <code>pageimage</code> &rarr; <code>P373</code> <code>deepcat</code> live-concert fallback (memorabilia denylist + strict artist match) landscape JPEG auto-seeding (<code>zineAutoImagesSeeded: true</code>, single-scene all-block and graph-node 5-attempt parity, transient-error retry guard skipping permanent lockout on network/429 errors, zero-duplication Overarching to non-bridge chapters, Bridge Scene blank, separate sanitized <code>credit</code>), and image-aware 3-column balancing enforcing <code>H1 &gt;= H2 &gt;= H3</code> with Stage 2 Starved-Column-3 Rescue (<code>n &gt;= 5</code> and <code>h3 &lt;= h1 * 1.40</code>). V49.11 adds Option A fluid horizontal shelf packing on <code>Recent</code> Grid View (<code>utils/cratePacking.ts</code> <code>packCratesForRecentGrid</code> with <code>ResizeObserver</code> exact widths <code>302px / 594px / 886px</code> + <code>32px</code> gap, top-left recency anchor, trailing <code>CreateProjectCard</code>, strictly chronological <code>Recent</code> List, and strictly alphabetical <code>A-Z</code>), deterministic FNV-1a genre-hash fallback crate colors (<code>getDefaultCrateColorForBucket</code>), and renames the <code>/dashboard</code> route to <code>/crates</code> (GA4 <code>Zcene - Crates</code>, <code>Back to Crates</code>, <code>your Zcenes</code> save copy, US English <code>ErrorBoundary</code>). V50.1 piggybacks Lightweight Tier 1 Music Ontology fields onto Step 2 hydration and <code>healOrphanedAsset</code> (artist <code>memberSlugs</code>, <code>producers</code>, <code>producerSlugs</code>; label <code>parentLabel</code>, <code>parentLabelSlug</code>, <code>founders</code>, <code>founderSlugs</code>; genres exempt; Column 2 Tabula Rasa untouched) with pure project-level <code>shared/ontology.ts</code> powering Instant Q&amp;A, Deep Web Q&amp;A, Step 3/3B Zine grounding, Slot #1 label-family matching, and board-level shared-member discovery. V50.2 wires the governed tactile editorial Markers annotation layer (<code>shared/markerInkTokens.ts</code>, <code>shared/markerAnnotation.ts</code>, <code>&lt;MarkerLoop /&gt;</code>, <code>&lt;MarkerUnderline /&gt;</code>, <code>&lt;MarkerAnnotationSurface /&gt;</code>) into Deep Cuts and Zine View across both Artists and Record Label metadata (<code>GENRE</code>, <code>ORIGIN</code>, <code>FOUNDED</code>) + <code>BIO</code> (30px Label display title unmarked), with <code>FOUNDED</code> mapped from <code>ERA</code> hits, <code>-mx-2.5 px-2.5</code> zero-clip bleed, per-token comma-separated <code>LABEL</code>/<code>GENRE</code> and country-only <code>ORIGIN</code> looping with multi-line underline degradation, <code>MyTasteDialog</code> as the single on/off &amp; delete source of truth, and Save as PDF <code>--marker-ink-print</code> ink + quiet 1-line <code>hidden print:flex</code> legend key at <code>$0.00</code> AI cost and zero extra Firestore reads or writes. V50.8 enforces strict bookend multi-scene Crates grid and <code>/z/:id</code> OG cover artwork pairing the first and last core scene Root 1 (skipping Bridge scenes and deduplicating identical sleeves). V50.9 removes the legacy 5-bar Markers meter and implicit Marker shared-member sub-row in favor of direct-on-ink <code>&lt;MarkerInkPopover /&gt;</code> tap/click inspection (hiding non-soloed strokes completely and using mobile-scroll-safe tap dismissal via <code>useMarkerSoloDismissal</code>), adds an open-ended <code>KEYWORDS</code> field (<code>0/200</code>, blank on Deep Cut quick-add), promotes shared-member discovery into a native vertical liner-notes <code>MEMBERS</code> roster (uniform typography, quiet <code>Also in</code> gold jump links via <code>computeBoardSharedMembersIndex</code>, <code>MEMBERS_INITIAL_CAP = 6</code> with print expansion), and reorders Artist Deep Cut / Zine sections to <code>BIO -&gt; SELECTED WORKS -&gt; MEMBERS -&gt; SCENE CIRCLE -&gt; ARTIST CATALOG -&gt; Q&amp;A</code> (leaving Label cards unchanged). V50.10 separates shared <code>/z/:id</code> snapshot immutability from reader capabilities: on-board <code>SCENE CIRCLE</code> and <code>RELEASED ARTISTS</code> pills render gold <code>check_circle</code> navigation for all viewers (signed-in viewers also stash off-board pills to personal <code>My Stack</code> via <code>users/{'{uid}'}/stack</code> with zero <code>onAddArtist</code> fallback), zero-write local <strong>Instant Q&amp;A</strong> runs on <code>/z/:id</code> with a calm inline <strong>Deep Web</strong> gate (no padlock wall) and an unconditional <code>if (currentMode === 'live' &amp;&amp; isGuest)</code> send guard, the Zine toolbar exposes <strong>Save to edit</strong> / <strong>Sign in to edit</strong> routed through <code>handleSaveToDashboard</code> (preserving <code>zcene_pending_share_save</code> auto-clone handoff into <code>/p/:id</code>), and desktop <code>step3</code> onboarding switches to <code>right-bottom</code> anchoring on <code>desktopFilterBtnRef</code> whenever <code>CONNECTIONS</code> enters compact mode.
                            </li>
                        </ul>
                    </div>
                </div>
            </div>

            {/* Arrow */}
            <div className="hidden xl:flex print:hidden flex-col justify-center items-center">
                <span className="material-symbols-outlined text-zinc-600 text-sm">arrow_forward</span>
            </div>
            
            {/* Column 2: HTTP Fast-Track */}
            <div className="flex flex-col flex-1 min-w-0">
                <div className="p-4 rounded-xl border-2 border-primary/80 bg-zinc-900/60 h-full shadow-[0_0_15px_rgba(255,255,255,0.02)] flex flex-col justify-between">
                    <div>
                        <div className="text-primary text-[10px] font-mono mb-1 uppercase tracking-wider font-semibold">Column 2 (Synchronous)</div>
                        <div className="text-white font-medium text-sm mb-3">HTTP Fast-Track</div>
                        <ul className="text-[11px] text-zinc-400 space-y-3 break-words [overflow-wrap:anywhere]">
                            <li>
                                <span className="text-primary font-medium">1. Ingest Validated Root Payload & Settle Token Balance ([Rules 2, 18, 34, 43, 45])</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Verifies <code>request.auth</code>, settles batch remainder (up to <code>49T</code>), stamps <code>tokensSpent</code>, and auto-refunds settlement on fatal pipeline failure.</li>
                                    <li>Sanitizes <code>payload.filters</code> via <code>sanitizeDiscoveryFilters</code> and forces <code>needsProGeneration = true</code> when <code>hasActiveDiscoveryFilters</code> is true.</li>
                                    <li><span className="text-zinc-300">Fast Return (&lt;1.5s):</span> <code>resolvePipelineWorkerRouting</code> (<code>executeCurationPipeline.ts</code>) ensures any batch with <code>hasOtherUncuratedScenes</code>, <code>updatedScenes.length &gt;= 2</code>, or <code>isUpfrontBatch</code> sets <code>shouldDeferToWorker = true</code>, <code>shouldSpawnCurationJob = true</code>, and <code>jobMode = "standard"</code> (preventing cached Scene 1 from short-circuiting as a 1-scene Direct Hit or downgrading to <code>"overarching_only"</code>), returning HTTP 200 OK immediately and deferring topology to Column 3 to prevent HTTP gateway timeouts.</li>
                                    <li><span className="text-zinc-300">Locked Seed Identity &amp; Zero Blind Trust:</span> Honors Box 4 locked <code>&#123; id-iso, name, origin, genre &#125;</code> via <code>hasLockedPreFlightIdentity</code> (enforcing <code>!isBareDisplayNameIsoCollision</code> and <code>doesOriginMatchExpectedIso</code> guards; 0 redundant Column 2 Flash re-validation calls); bare display-name ISO collision protection (<code>resolveCanonicalNodeCountryIso</code>, <code>canonicalizeEntitySlugWithCountry</code>, <code>inferNodeOriginsFromCountryLinks</code> bypass) protects acts ending in 2-letter ISO codes (<code>Against Me!</code>, <code>End It</code>, <code>Over It</code>, <code>At the Drive-In</code>, <code>Vein.fm</code>, <code>As It Is</code>, <code>All of Us</code>) while preserving authentic suffixed homonym locks (<code>klear-th</code>); slugs strictly derive from verified candidate payloads.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">2 & 3. Create Topology (3.1 Pro) | 3-Tier Anchor Hierarchy ([Rules 27, 34, 41, 45])</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>When <code>deferPhase1ToWorker: false</code>, splits prompt into Tier 1 Root Immunity, Tier 2 Hard Era/Origin Guardrails (cross-era lineage allowed), and Tier 3 Soft Genre/Label Gravity.</li>
                                    <li>Executes Rule 41 Graceful Degradation fallback retry (Tier 1 + Tier 2) if 0 non-root artists survive Tier 3. Deferred to Column 3 for multi-scene batches.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">Root-as-Router Contract (Node 17)</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Bare IDs (<code>gunmoll</code>) minted exclusively post-verification in Column 3 (Step 6 and verified Tier 1 <code>healOrphanedAsset</code> writes) as <code>_isStub: true</code> forwarders (<code>redirectTo: "id-iso"</code>) only for verified Tier 1 entities (<code>isCatalogVerifiedArtist</code>); zero premature stubs in Column 2.</li>
                                    <li>Verified payloads (bio, graph, details) reside strictly at suffixed IDs (<code>artists/gunmoll-us</code>).</li>
                                    <li>Bare IDs permanently reserved as routers to future-proof against homonyms.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">Saves Baseline & Handoff ([Rule 45]):</span> Persists baseline project to Firestore in <code>status: 'curating'</code>, returns HTTP 200 OK, and writes initial <code>curationJobs</code> doc with <code>lockedSeeds</code> and <code>deferPhase1ToWorker: true</code>.
                            </li>
                        </ul>
                    </div>
                </div>
            </div>

            {/* Arrow */}
            <div className="hidden xl:flex print:hidden flex-col justify-center items-center">
                <span className="material-symbols-outlined text-zinc-600 text-sm">arrow_forward</span>
            </div>

            {/* Column 3: Background Worker */}
            <div className="flex flex-col flex-1 min-w-0">
                <div className="p-4 rounded-xl border border-zinc-700 bg-zinc-900/80 h-full flex flex-col justify-between">
                    <div>
                        <div className="text-primary text-[10px] font-mono mb-1 uppercase tracking-wider font-semibold">Column 3 (Asynchronous)</div>
                        <div className="text-white font-medium text-sm mb-3">Background Worker</div>
                        <ul className="text-[11px] text-zinc-400 space-y-3 break-words [overflow-wrap:anywhere]">
                            <li>
                                <span className="text-primary font-medium">1. Update Job | Atomic Claim Lock & Step 0 Peer Hydration ([Rule 45])</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Atomic Firestore transaction (<code>db.runTransaction</code>) checks live <code>curationJobs/&#123;jobId&#125;</code> status. Transitions <code>'pending' &rarr; 'processing'</code>, stamps <code>claimedAt</code> &amp; <code>claimedByEventId</code>, and sets project status to <code>'curating'</code>.</li>
                                    <li>Suppresses duplicate Eventarc deliveries (exits 200 OK immediately if status &ne; 'pending') to prevent race-condition re-runs.</li>
                                    <li><span className="text-zinc-300">Step 0 Direct Hit & Peer Profile Hydration:</span> Pre-hydrates cached artist/label profiles across all batch scenes at start, stripping <code>scene-k::</code> to <code>canonicalKey</code> to prevent client request storms upon completion.</li>
                                    <li><span className="text-zinc-300">Self-Contained Worker Phase 1, Elastic Bridge, Locked Seed Identity &amp; Per-Scene Hint Isolation:</span> Honors <code>lockedSeeds</code> / pre-validated <code>-iso</code> metadata via <code>hasLockedWorkerSeedIdentity</code> (enforcing <code>!isBareDisplayNameIsoCollision</code> and <code>doesOriginMatchExpectedIso</code> guards; 0 redundant Phase 2 Flash calls) and, when <code>deferPhase1ToWorker: true</code>, synthesizes initial topology with 3.1 Pro inside the worker hop while strictly scoping and deduplicating <code>DISAMBIGUATION CONSTRAINTS</code> to the active scene's seeds (single-root hops stay 100% blind to sibling roots; Crossover hops retain all co-anchors). Context-aware Elastic Bridge Phase 1 (<code>generateElasticBridgeGraphBackend</code>) runs at <code>ThinkingLevel.MEDIUM</code> with <code>maxOutputTokens: 24576</code> and <code>bridgeMode: 'stepping_stones' | 'direct_connection'</code> (strict <code>existingSharedArtists.length &gt; 0</code> overlap gate, flanking <code>producers</code> + <code>flankingOntologyReceipts</code>, Attempt 2 corrective retry for lazy punts / <code>MAX_TOKENS</code> / 0-link / 0-anchor / single-flank payloads, and expanded <code>[Elastic Bridge Phase 1 Telemetry]</code>).</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">2. Hydrate Node Batch | 3.6 Flash (low) [Rules 8, 38, 40 & 50]</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Read Gate (isFullyQualifiedEntityProfile with requireMembersAndPeers: true, default requireVerifiedCatalog: false for legacy doc compatibility + Origin-Suffix Parity + hasMemberNameCityCollision &amp; offline GeoNames <code>isOriginCityVerifiedForCountry</code> / <code>verifyOriginCityMatchesCountry</code> self-heal, hard 6-axis sonicDna on artists, labels/genres exempt, isDisallowedArtistImageHost Wikimedia block, audio-preview agnostic): Requires complete structured schema (summary, genre, origin, founded, canonical style, valid 6-axis integer <code>sonicDna</code> on artists, non-Wikimedia <code>imageUrl</code> or terminal <code>imageUrl: null / ""</code> accepted when <code>itunesScrapeVersion &gt;= 4</code>, non-empty members and notableArtists peer circle free of member pollution), origin matching <code>-iso</code> suffix without member/artist-name or wrong-country city hallucinations (self-healed at $0 via Step 6 <code>selfHealPatch</code>), checking type-partitioned <code>existingArtistDetailsMap</code> / <code>existingLabelDetailsMap</code> (downgrading <code>dataIntegrityStatus: 'degraded' | 'unverified' | 'failed'</code> to <code>STUB</code>). Rejects stale docs missing <code>sonicDna</code> or members/peers, Wikimedia image leaks, foreign homonyms, member-name city hallucinations, and member-polluted profiles to trigger full re-hydration self-healing, while skipping redundant Step 2 iTunes re-scrapes on terminal <code>itunesScrapeVersion &gt;= 4</code> misses.</li>
                                    <li>Miss: Enforces <code>lockedSeeds</code> / <code>-iso</code> identity lock (with reinforced country-only Box 4 origin hints in <code>buildHydrationIdentityLockBlock</code>, plus 3-layer Label Homonym Defense preserving <code>rawLabelName</code> and deriving <code>connectedArtists</code> + <code>connectedGenres</code> for Label Gate A retry, Tier 1 <code>/labels/&#123;slug&#125;</code> read-bypass, Step 6 non-overwrite quarantine via <code>areLabelProfilesGenreCompatible</code>, and label-only pruning on persistent mismatch via <code>doesLabelProfileMatchSceneContext</code>), canonical <code>node.id</code> scene context, and strict <code>ARTIST/LABEL_NODE_DETAILS_SCHEMA</code> (3x retry, explicitly allowing country-only origins like <code>'France'</code> when no hometown city is established, forbidding city guesswork or founder/member names as cities, and deterministically validating/sanitizing via <code>verifyOriginCityMatchesCountry</code> backed by offline GeoNames <code>geoPlacesByIso.json.gz</code> + <code>KNOWN_MUSIC_REGIONS_AND_HISTORICAL_PLACES_BY_ISO</code> + <code>VERIFIED_REAL_CITY_NAME_COLLISIONS</code>). ARTIST schema omits <code>imageUrl</code> (forced to <code>""</code> in <code>fetchNodeDetailsBackend</code> with <code>sanitizeImageUrl</code> blocking Wikimedia hosts), requires <code>members</code> (Name (Role) for bands/soloists; honest [] for obscure underground acts [Rule 8]), piggybacks 6-axis integer <code>sonicDna</code> (1..10 calibrated rubric sanitized via <code>sanitizeSonicDna</code>; omitted and defensively stripped on Labels [Rule 50]), and strictly bars band members or self-references in <code>notableArtists</code> (deterministically scrubbed via <code>sanitizeNotableArtists</code>). Rule 38 Waterfall queries regional <code>country=ISO</code> storefronts first before US fallback through serialized FIFO <code>jobItunesPacer</code> (<code>ItunesPacer</code>: <code>minIntervalMs: 3500</code>, single shared <code>50s</code> cooldown gate, bounded wall-clock <code>deadlineMs</code>, <code>now()</code> virtual-clock hook, bounded per-artist caps via <code>getArtistScrapeCapOptions</code>: <code>maxCallsPerArtist: 9 / 12</code> and <code>perArtistMaxElapsedMs: 90s / 120s</code> via <code>basePacer.now()</code> and <code>perArtistCapReached</code> with pre-dispatch-only cap checks vs. post-fetch <code>hasHardAbort()</code>, Tier 2 skip on <code>primaryHasTier1Ambiguity</code>, Tier 3A <code>evaluateGenreDistanceScore</code> top-5 sort, shared 4-lock <code>isCorroboratedDistributorHardcoreMistag</code> across Tier 3A and post-verification, Tier 1 -&gt; Tier 3A <code>rejectedStorefrontArtistIds</code> dedupe, regional -&gt; US duplicate-ID short-circuit via <code>regionalRejectedArtistIds</code>, and immediate short-circuit on <code>rateLimited || deadlineReached</code> leaving <code>itunesScrapeVersion</code> unstamped), Tier 1 collaborative/DJ trimming, spacing-collapsed &amp; bidirectional Leading <code>"The "</code> fallbacks (<code>artistNamesMatchWithOptionalThe</code>, skipping Leading <code>"The "</code> on <code>primaryHasTier1Ambiguity</code> when <code>&gt; 1</code> exact candidates already match strict taxonomy), canonical iTunes <code>artistName</code> adoption (<code>resolveVerifiedItunesArtistDisplayName</code> updating <code>details.artist</code>, <code>seedArtists</code> &amp; <code>node.label</code> without dual-stubbing via <code>stripLeadingTheFromSlug</code>), 21-category compound-first <code>resolveGenreFamilies</code> + <code>COMPOUND_GENRE_PHRASES</code> (covering <code>'shibuya kei'</code> and <code>'art pop'</code> crossovers while keeping <code>'experimental'</code> isolated in <code>AMBIGUOUS_GENRE_MODIFIERS</code>) + bare <code>"Hardcore"</code> disambiguation (routing electronic hardcore compounds to <code>'electronic'</code> / Apple ID 1050 while blocking ID 1050 for guitar hardcore via <code>isAppleElectronicHardcoreGenre</code>), generic-safe catalog corroboration, DJ/vinyl <code>allowUnmatchedBackfill</code>, full-catalog &amp; pre-digital <code>passesUncorroboratedEraGate</code> (<code>earliestSanityYear</code>, <code>maxDebutLagYears: 38</code> for <code>founded &lt;= 1999</code>, <code>10</code> for modern), <code>reconciled.length &gt; 0</code> across all tiers, year-aware <code>deduplicateDiscographyItems</code>, corroborated two-phase self-titled LP recovery (<code>isBareSelfTitled</code>, excluded from backfill fillers; homonym disambiguation unchanged), symbol-only title recovery (<code>normalizeSymbolTitle</code> / <code>isSymbolOnly</code>), enriched drop diagnostics, bounded 1-request secondary storefront fallback (<code>GB</code>/<code>US</code> strictly post-verification when <code>reconciled.length &gt;= 1</code> with unmatched albums), Mutual Non-Hostility Catalog-Corroborated Genre Relaxation (<code>isCatalogCorroboratedNonHostileGenre</code> for <code>&gt;= 2</code> distinct non-generic matches on 1 unambiguous <code>artistId</code>, including exact Apple <code>'Worldwide'</code>/<code>'World'</code> catch-all umbrellas while keeping Tier 1 strict), Tier 3B album-anchored <code>entity=song</code> fallback (<code>cleanSongQueryAlbumTitle</code> format-stripping, vinyl <code>" / "</code> A/B-side &amp; CJK cleanup, collapsed self-titled/generic exclusion, prioritized 4-query cap through <code>ItunesPacer</code>, whole-word <code>artistNamesMatchWithOptionalThe</code>, fuzzy <code>collectionName</code>/<code>trackName</code>, genre/era sanity &amp; single <code>artistId</code> requiring <code>reconciled.length &gt;= 2</code> when flagged in <code>hostileProfileArtistIds</code>, plus Multi-Album Reissue Year-Drift Relaxation, Conflation-Pinned Compilation Rescue via <code>COMPILATION_COLLECTION_RE</code> across <code>&gt;= 2</code> tracks or <code>1 collectionName + &gt;= 1 trackName</code> with <code>trackCount &gt;= 8</code>, and <code>[Tier 3B Miss]</code> diagnostic logging), and Collection-Level Apple Music Conflation Guard (<code>filterConflatedArtistCollections</code> protecting title-corroborated non-hostile releases, rescuing <code>&gt;= 2</code> exact title+year corroborated <code>'Soundtrack'</code> collections via <code>findCorroboratedSoundtrackCollections</code> / <code>isStrictSoundtrackTitleYearMatch</code> across Tier 3A and post-verification while keeping Tier 1 and all other hostile tokens strict, &amp; stripping explicitly hostile collections); stamps <code>itunesScrapeVersion: 4</code> only when not pacer-aborted or per-artist-capped (with one-time $0.00 Step 2 upgrades for anchored legacy <code>not-found</code> docs via <code>shouldRunRule38NotFoundUpgrade</code> and <code>v3</code> imaged docs via <code>shouldRunRule38ArtistNameUpgrade</code> protected by <code>isVerifiedItunesArtworkUrl</code> / <code>isUnverifiedWikimediaUrl</code>); unverified primary roots abort fail-closed via <code>UNVERIFIED_SEED_ENTITY</code> with Batch-1 primary-seed hoisting (<code>hoistPrimarySeedsFirst</code>) and early per-batch fail-fast (<code>findFailedPrimarySeedInBatch</code>, mirroring <code>_isReadOnly</code> and <code>&lt;1920</code> pre-recording classical composer exemptions via <code>isCatalogVerifiedArtist</code>) aborting before hydrating remaining peer batches (plus <code>resolveCanonicalNodeCountryIso</code> / <code>isBareDisplayNameIsoCollision</code> ISO-collision protection), while <code>pruneUnverifiedPeerArtistsFromGraph</code> (Option P2) excises all unverified peers (including timed-out and per-artist-capped peers; emitting <code>[Quality Baseline] [High Peer Prune Alert]</code> when &gt;= 2 peers or &gt;= 20% are pruned), dangling links, and orphaned metadata/labels pre-Step-3 (preserving &lt;1920 classical, verified legacy docs, and &gt;= 2 artists floor) and <code>evaluatePostHydrationFailClosedGate</code> throws <code>CATALOG_VERIFICATION_TIMEOUT</code> or <code>INSUFFICIENT_VERIFIED_SCENE_PEERS</code> for 0 Tier 1 writes and 100% auto-refund. On Bridge Scenes after Option P2 and <code>remapAndPruneBridgeAfterStep2</code>, <code>detectSeveredBridgeFlanks</code> runs a bounded <code>MAX_BRIDGE_POST_P2_REROLLS = 1</code> Clean Bridge Re-Roll reusing Attempt 1 verified profiles via <code>attempt1VerifiedReuseMap</code>, selecting via <code>selectWinningBridgeDraft</code> with clean Attempt 2 cache isolation, and using <code>bridgeOutcome: 'no_bridge'</code> strictly as a rare post-Step-2 safety valve.</li>
                                    <li>Slug deduplication skips stubs, ambiguous multi-ISO collisions, and cross-scene foreign homonyms (<code>sceneAnchorIsos</code>); falls back to <code>seedStubs</code> if retries fail. Complete artist and label cache hits strictly bypass Gemini calls and stagger sleeps (<code>_isReadOnly: true</code>, stripped before Firestore writes via <code>normalizeDetailsForWrite</code>; legacy <code>not-found</code> docs clear stale <code>_isReadOnly</code> for one-time $0.00 Rule 38 upgrades). Dynamic cooldown scales across text hydration calls (<code>batchAiCallsCount / 3</code> * 25s, preserving 25s full-cold-batch pacing while skipping sleep on 100% cache-hit batches), records consistent <code>hydratedSuccessCount</code> telemetry, and extends the concurrency lock via bounded <code>refreshCurationLock</code> (<code>maxExpiresAtMs = jobStartMs + 660_000</code>).</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">2B. Level 2 Post-Hydration Boundary Audit ([Rule 41])</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Audits hydrated non-root artists against Level 2 Era/Origin guardrails BEFORE Step 3 synthesis, excising boundary violators from both <code>finalGraph</code> and <code>detailsCacheEntries</code>.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">3. Scene Zine &amp; Step 3B Overarching Multi-Scene Zine ([Rules 24, 40, 44, 45])</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Synthesizes Scene narrative in 2 AM record curator voice (zero em-dashes), weaving active Tier 2 &amp; Tier 3 anchors and persisting ISO-matched <code>artistSnippets</code> to global <code>/artists</code> cache for Direct Hit parity. Structural Bridge Scenes receive <code>bridgeEditorialContext</code> (<code>buildBridgeEditorialContext</code>) with 3-way directives (<code>populated</code>, <code>direct_connection</code>, or rare <code>no_bridge</code> with zero pipeline jargon) preserving 2 AM Curator Voice and full <code>artistSnippets</code> without recapping sibling chapters.</li>
                                    <li><span className="text-zinc-300">Intermediate Hop Step 3B Bypass &amp; Anti-Fabrication Quality-Retry Gate (V45.9 / V47.20 / V50.7):</span> Intermediate hops ($k &lt; N$) strictly bypass Overarching Zine synthesis. On final hop $N$ (or Direct Hit <code>overarching_only</code>), runs <code>generateOverarchingZineBackend</code> (<code>3.1 Pro high</code>, 90s timeout failover to <code>3.6 Flash low</code>) with 2,400-char scene context (passing concise <code>bridgeCorridorThesis</code> instead of raw Bridge prose), locked 3-column editorial rubric + <code>MACRO SYNTHESIS BOUNDARY</code> (synthesizing board-wide arcs without echoing individual chapter openers) + dual-threshold <code>detectEditorialEchoOverlap</code> (7-gram opener/thesis, 10-gram body) + <code>findUnanchoredPopulatedBridgeFlanks</code> safety net (<code>missingBridgeFlankAnchor</code>) + strict anti-fabrication guardrails (welcoming thematic contrast in Zine prose while forbidding contrast/opposite/foil/counterweight graph bridges via post-sanitization <code>isContrivedContrastBridgeContext</code> filtering, leaving unrelated scene pairs unbridged or <code>[]</code>), and precision overlap-gated <code>assessOverarchingZineQuality</code> (<code>effectiveMinSonicBridges = 1</code> only with shared artist or <code>&gt;= 2</code> deterministic bridges, else <code>0</code>) bounded single corrective retry.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">Step 4A: Topology Parity | 3.6 Flash (minimal)</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Injects strictly missing <code>artist &harr; artist</code> narrative connections into <code>finalGraph.links</code> via <code>reconcileNarrativeEdges</code> (never <code>artist &rarr; label</code> or comparative prose) with sanitized directional <code>forwardContext</code> &amp; <code>inverseContext</code> predicates and <code>artistNodeIdSet</code> defense-in-depth.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">Step 4B &amp; 4D: Deterministic Enrichment, Degree-0 Cleanup &amp; Batched /genres/&#123;genreId&#125; Hydration ([Rules 34, 39, 49])</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Wires Country (<code>0.2</code>), Founded (<code>0.1</code>), and 2-Tier Pod Genre (<code>0.8</code>, canonicalized via <code>normalizeGenreId</code>; multi-genre Bridge Scenes use <code>resolveStep4BGenreTarget</code> to preserve exact hydrated atomic genres) nodes before Degree-0 cleanup and strict physical-node <code>anchorResolution</code> evaluation.</li>
                                    <li><span className="text-zinc-300">Unified Label Canonicalization &amp; Zero-New-Nodes Multi-Label Reconciliation (V49.6):</span> Shared <code>shared/labelRules.json</code> + <code>shared/labelNormalization.ts</code> locks slug and display-name parity across Cloud Run (<code>/api/label/:id</code>), Cloud Functions, and the frontend with root-length and stopword guardrails. Optional artist <code>details.labels</code> (1 to 3 sanitized imprints on <code>ARTIST_NODE_DETAILS_SCHEMA</code>, backward-compatible) powers solo 1-scene Step 4B (<code>reconcileSceneLabelLinks</code>) alongside both Step 3B Final Hop branches (<code>reconcileMultiSceneLabelLinks</code>) to connect artists to all matching existing scene Label nodes at <code>0.7</code> weight ($0 AI cost, inheriting sibling Column 2 predicates, zero new nodes, Gravity Lineage invariant). Deep Cuts <code>LABEL</code> stays map-synced first with <code>details.labels</code> fallback only when unlinked.</li>
                                    <li><span className="text-zinc-300">Step 4D (/genres Hydration, 3.6 Flash low, non-fatal):</span> Batch-reads Tier 1 <code>/genres/&#123;genreId&#125;</code>, hydrates cold or 365d soft-expired genres in one single Flash call (Tone of Voice aligned, US English, zero em-dashes), persists preserving immutable <code>createdAt</code>, and stamps <code>narrativeSnippet</code> onto surviving genre nodes for 0-read Direct Hit &amp; <code>/z/:id</code> parity.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">Step 4C &amp; Final Node Positioning | 3.6 Flash (low)</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Runs Artist Component Bridge Guard (stitching disconnected artist islands via <code>0.3</code> bridge), locks metadata weights (<code>0.2</code> Country, <code>0.1</code> Founded, <code>0.8</code> Genre, <code>0.7</code> Label), and scores strictly <code>artist &harr; artist</code> edges via 3-Tier Forced-Distribution Rubric (<code>0.85–1.00</code> / <code>0.45–0.70</code> / <code>0.15–0.35</code>) using <code>forwardContext</code> &amp; <code>seedIds</code> BEFORE Step 5 atomic seed write-back.</li>
                                </ul>
                            </li>
                            <li>
                                <span className="text-primary font-medium">6. Persist Assets (Dual Write Gate Guard &amp; Tier 1 Quarantine [Rules 5, 7, 8, 9, 10, 28, 36, 40, 45]) &amp; Telemetry:</span> Commits root <code>graphData</code> ONLY if <code>synthesisRationale &gt;= 50</code> chars and primary seed passes post-hydration <code>isCatalogVerifiedArtist</code> (else aborts fail-closed via <code>UNVERIFIED_SEED_ENTITY</code> with token refund) + Option P2 <code>pruneUnverifiedPeerArtistsFromGraph</code> pre-Step-3 cleanup + Step 5 <code>seedPassesWriteGate</code> guard. Skips redundant Firestore updates and <code>upsertBareRouterStub</code> upserts via <code>shouldSkipStep6ProactiveCacheUpdate</code> for verified <code>_isReadOnly</code> <code>cacheVersion: 4</code> complex/Bridge roots while preserving single-root write-back and incomplete/stale self-heal. Enforces mathematical <code>cacheKey &harr; artistId</code> parity (<code>canonicalBareIdForWrite = stripCountrySlug(cleanCanonicalId)</code>) across Step 5, Step 6, and post-verification <code>upsertBareRouterStub</code>, and re-keys cold iTunes-verified leading-<code>"The "</code> peers strictly through type-partitioned <code>artistIdRewriteMap</code> / <code>labelIdRewriteMap</code> over <code>stagedEntries</code> and <code>sceneArtistSnippetsMap</code>. Commits global <code>/artists</code> &amp; <code>/labels</code> ONLY if profile passes <code>isFullyQualifiedEntityProfile(&#123; requireVerifiedCatalog: true &#125;)</code> and <code>isCatalogVerifiedArtist</code> (verified CDN artwork + <code>itunesArtistId &gt; 0</code> or &lt;1920 classical; Step 6 Tier 1 quarantine retained as defense-in-depth; Labels enforce <code>imageUrl: null</code>). Sets project status to 'completed' on final hop.
                            </li>
                            <li>
                                <span className="text-primary font-medium">Node 7: Chained Baton Handoff &amp; Dual-Write Settlement Isolation ([Rules 29, 42, 45]):</span> Both Hop 1 retargeting and chained baton handoffs select the next scene via <code>pickNextUncuratedScene</code> (<code>isStructuralBridgeSceneOnBoard</code>), curating standalone core scenes before structural Bridge Scenes while preserving canonical <code>sceneIndex</code> slot order (<code>scene-1, scene-2, scene-3</code>), and <code>resolveChainedSceneSeedArtistsPayload</code> prefers canonical <code>seedIds</code>/<code>seedArtistIds</code> over raw <code>seedArtists</code>; for hops $k &lt; N$, mints next <code>curationJobs</code> doc with <code>isChainedHop: true</code> and hands off execution without client intervention, and on partial-hop failure <code>resolvePartialHopFailureProjectTitle</code> re-reads the live project doc and recomputes auto-generated titles from surviving completed scenes while respecting Rule 16 bespoke titles. On final-hop <code>status: 'completed'</code> calls <code>resolveCompletedActiveSceneId</code> to unconditionally lock <code>activeSceneId</code> to <code>finalProjectScenes[0]</code> (<code>'scene-1'</code>). Batch settlement dual-writes of <code>apiUsage</code> and <code>costUsd</code> are strictly isolated to <code>['spend_live_synthesis', 'spend_direct_hit']</code>, protecting pre-flight rows.
                            </li>
                            <li>
                                <span className="text-primary font-medium">Node 36: JIT Asset Healer (3.6 Flash)</span>
                                <ul className="list-disc pl-4 mt-1 space-y-1 text-zinc-500 text-[10px]">
                                    <li>Emergency parachute for inspected 404 cache misses or profiles failing <code>isFullyQualifiedEntityProfile</code> (requires valid 6-axis <code>sonicDna</code> on Artists, omits/strips on Labels; rejects <code>isDisallowedArtistImageHost</code> Wikimedia URLs; labels/genres exempt; passes <code>founded</code> and bounded <code>jitItunesPacer</code> [<code>1000ms</code> / <code>12s</code> / <code>+30s</code>], strips Tier 4 peer <code>discography = []</code>, skips Tier 1 write when <code>!isCatalogVerifiedArtist</code> returning <code>persistedToTier1: false</code>, and stamps <code>itunesScrapeVersion: 4</code> on verified hits and clean misses while omitting on pacer aborts for 1:1 Step 2 parity). 100-heal/24h circuit breaker.</li>
                                </ul>
                            </li>
                        </ul>
                    </div>
                </div>
            </div>

        </div>

        {/* Tier 2: Rules Ledger (Bottom Row, 2 Columns) */}
        <div className="p-4 sm:p-5 rounded-xl border border-zinc-700 bg-zinc-900/80">
            <div className="text-white font-medium text-sm mb-4 pb-2 border-b border-zinc-800 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary text-base">gavel</span>
                    <span>Rules Ledger</span>
                </div>
                <span className="text-[10px] font-mono text-primary uppercase font-bold tracking-wider">50 Laws</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 print:grid-cols-1 gap-2.5">
                {ARCHITECTURE_RULES.map(rule => (
                    <div key={rule.id} className="p-2.5 bg-yellow-500/5 border border-yellow-500/15 rounded-lg flex flex-col justify-start zcene-print-keep">
                        <div className="text-[10px] font-bold text-yellow-500 uppercase tracking-tighter mb-0.5">[Rule {rule.id}] {rule.title}</div>
                        <div className="text-[10px] text-zinc-400 leading-relaxed">{rule.desc}</div>
                    </div>
                ))}
            </div>
        </div>
    </div>
);

const AsyncHydrationDiagram: React.FC = () => (
    <div className={`bg-zinc-900/30 p-6 rounded-xl border ${SurfaceBorderTokens.structuralDivider} mb-8 zcene-print-keep`}>
        <h3 className="text-zinc-200 font-medium text-sm mb-4 uppercase tracking-wider">Async Hydration Decoupling</h3>
        <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
                <div className="bg-primary/20 p-2.5 rounded-lg border border-primary/50 text-primary w-56 text-center font-bold text-xs shadow-[0_0_15px_rgba(168,85,247,0.3)]">
                    HTTP Fast-Track
                    <div className="text-[10px] font-normal mt-1 opacity-80">
                        Origin Validation: Gemini 3.6 Flash<br/>
                        Topology Creation: Gemini 3.1 Pro
                    </div>
                </div>
                <div className="flex-1 h-px bg-primary/50 relative">
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-zinc-900 text-[10px] text-primary px-2">Sync: Render Connections</span>
                </div>
                <div className="bg-zinc-800 p-2.5 rounded-lg border border-zinc-600 text-zinc-300 w-44 text-center text-xs">
                    Graph Data Written
                </div>
            </div>
            <div className="flex items-center gap-3 opacity-85">
                <div className="bg-amber-500/20 p-2.5 rounded-lg border border-amber-500/50 text-amber-500 w-56 text-center font-bold text-xs">
                    Background Worker
                    <div className="text-[10px] font-normal mt-1 opacity-80">
                        Node Positioning: Gemini 3.6 Flash<br/>
                        Root Breakdowns: Gemini 3.1 Pro
                    </div>
                </div>
                <div className="flex-1 h-px bg-amber-500/50 relative border-dashed border-b">
                    <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-zinc-900 text-[10px] text-amber-500 px-2">Async: Hydrate Metadata</span>
                </div>
                <div className="flex flex-col gap-1.5 w-44">
                    <div className="bg-zinc-800 p-1.5 rounded border border-zinc-700 text-[11px] text-center text-zinc-400">Hydrate Node Batch ⏳</div>
                    <div className="bg-zinc-800 p-1.5 rounded border border-zinc-700 text-[11px] text-center text-zinc-400">Persist Curation Doc ⏳</div>
                </div>
            </div>
        </div>
    </div>
);

const DataLifecycleMatrix: React.FC = () => (
    <div className="w-full py-6 px-6 bg-zinc-950/50 rounded-xl border border-zinc-800 mb-8">
        <h3 className="text-zinc-200 font-medium text-sm mb-4 uppercase tracking-wider">3-Tier Storage Matrix</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 print:grid-cols-1 gap-4">
            {/* Tier 1 */}
            <div className="bg-zinc-900 border border-zinc-700 p-4 rounded-xl zcene-print-keep">
                <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-blue-500"></div>
                    <div className="text-blue-400 font-bold text-xs uppercase tracking-wider">Tier 1: Global Assets</div>
                </div>
                <div className="text-zinc-500 text-[10px] mb-3 uppercase font-mono">artists / labels / genres</div>
                <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">createdAt</span><span className="text-white text-right">Immutable</span></div>
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">updatedAt</span><span className="text-green-400 text-right">Mutable</span></div>
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">expireAt</span><span className="text-yellow-400 text-right">Soft-expires 365d (createdAt + 365d)</span></div>
                    <div className="flex justify-between items-start gap-3"><span className="text-zinc-400 shrink-0">cachedAt</span><span className="text-red-500 line-through text-right">Eradicated</span></div>
                </div>
                <div className="mt-3 text-[11px] text-zinc-500 leading-relaxed">
                    Soft-expires at 365 days. Lifecycle Rule: Soft-expires 365 days from createdAt strictly. updatedAt mutations (e.g., appending a graph to a stub) DO NOT reset the 365-day biographical lifespan. Stale nodes are ONLY refreshed when intersected by a user-funded generation. Never auto-swept.
                </div>
            </div>

            {/* Tier 2 */}
            <div className="bg-zinc-900 border border-zinc-700 p-4 rounded-xl zcene-print-keep">
                <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-purple-500"></div>
                    <div className="text-purple-400 font-bold text-xs uppercase tracking-wider">Tier 2: Ephemeral</div>
                </div>
                <div className="text-zinc-500 text-[10px] mb-3 uppercase font-mono break-words [overflow-wrap:anywhere]">/sharedZcenes, /curationJobs, /curationSessions, /deepWebSessions</div>
                <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">createdAt</span><span className="text-white text-right">IMMUTABLE (DeepWeb Pass: reset on re-unlock)</span></div>
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">updatedAt</span><span className="text-zinc-300 text-right">NULL (Shared) | MUTABLE (Jobs / Sessions / DeepWeb Pass)</span></div>
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">expireAt</span><span className="text-orange-400 text-right">30d (Shared) | 24h (Jobs / Sessions) | NULL (DeepWeb Pass)</span></div>
                    <div className="flex justify-between items-start gap-3"><span className="text-zinc-400 shrink-0">cachedAt</span><span className="text-red-500 line-through text-right">Eradicated</span></div>
                </div>
                <div className="mt-3 text-[11px] text-zinc-500 leading-relaxed">
                    Hard TTL on ephemeral docs (/sharedZcenes: +30d; /curationJobs: completedAt +24h; /curationSessions: +24h sliding). /deepWebSessions ({'{uid}_global_deepweb_pass'}) persists with no TTL for free cross-Zcene resume until all 3 messages are consumed.
                </div>
            </div>

            {/* Tier 3: Owned */}
            <div className="bg-zinc-900 border border-zinc-700 p-4 rounded-xl zcene-print-keep">
                <div className="flex items-center gap-2 mb-2">
                    <div className="w-2 h-2 rounded-full bg-emerald-500"></div>
                    <div className="text-emerald-400 font-bold text-xs uppercase tracking-wider">Tier 3: Owned (2-Stage Lifecycle)</div>
                </div>
                <div className="text-zinc-500 text-[10px] mb-3 uppercase font-mono">users/uid/projects</div>
                <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">createdAt</span><span className="text-white text-right">Immutable</span></div>
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">updatedAt</span><span className="text-green-400 text-right">Mutable (Autosave & Compaction)</span></div>
                    <div className="flex justify-between items-start gap-3 border-b border-zinc-800 pb-1.5"><span className="text-zinc-400 shrink-0">purgeAt</span><span className="text-amber-400 text-right">trashedAt + 30d (Trash) | NULL (Active)</span></div>
                    <div className="flex justify-between items-start gap-3"><span className="text-zinc-400 shrink-0">lifecycle</span><span className="text-emerald-400 text-right">Active → 30d Trash (0T Restore) → Compaction</span></div>
                </div>
                <div className="mt-3 text-[11px] text-zinc-500 leading-relaxed">
                    Enforces a 2-Stage Lifecycle: Active workspaces soft-delete to 30-Day Trash (<code className="text-amber-300">status: 'trashed'</code>), retaining 100% of <code className="text-zinc-300">graphData</code>, <code className="text-zinc-300">scenes</code>, <code className="text-zinc-300">overarchingRationale</code>, <code className="text-zinc-300">canvasLayout</code>, <code className="text-zinc-300">detailsCache</code>, and <code className="text-zinc-300">overarchingHistory</code> for zero-token (0T) user restoration. After 30 days or upon "Delete Forever", documents undergo Telemetry Compaction (<code className="text-zinc-400">status: 'deleted'</code>): heavy graph blobs are stripped to null while financial and cache headers (<code className="text-primary">tokensSpent</code>, <code className="text-red-400">apiUsage</code>, <code className="text-zinc-300">anchorResolution</code>, <code className="text-zinc-300">activeNodesCount</code>) are permanently retained for immutable accounting in The Discovery Ledger.
                </div>
            </div>
        </div>
    </div>
);

const SharingFlowDiagram: React.FC = () => (
    <div className="w-full py-6 px-4 bg-zinc-950/50 rounded-xl border border-zinc-800 mb-8 overflow-x-auto print:overflow-visible zcene-print-keep">
        <h3 className="text-zinc-200 font-medium text-sm mb-4 uppercase tracking-wider">Collaboration & Sharing Flow</h3>
        <div className="min-w-[640px] flex justify-between items-center gap-3 px-4 print:min-w-0 print:grid print:grid-cols-4 print:gap-3 print:px-0">
            {/* Step 1: Share Link */}
            <div className="flex flex-col items-center gap-2 flex-1">
                <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center">
                    <span className="material-symbols-outlined text-zinc-400 text-sm">share</span>
                </div>
                <div className="text-white font-medium text-center text-xs">Share Zcene</div>
                <div className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 rounded text-[10px] font-mono text-zinc-500">/z/:shareId</div>
            </div>

            <div className="print:hidden"><span className="material-symbols-outlined text-zinc-700 text-sm">arrow_forward</span></div>

            {/* Step 2: Guest/Auth Preview */}
            <div className="flex flex-col items-center gap-2 flex-1">
                <div className="w-full p-2.5 rounded-lg border border-zinc-700 bg-zinc-900 flex flex-col gap-1 text-center">
                    <span className="text-[9px] uppercase tracking-wider font-bold text-amber-500">Read Only</span>
                    <div className="text-xs text-white">Interactive Graph Preview</div>
                </div>
                <div className="text-zinc-500 text-[10px] text-center italic">Multi-Scene: canvasLayout &amp; settled coords preserved; Single-Scene: Coordinate Amnesia applied</div>
                <div className="text-zinc-500 text-[10px] text-center">0-Write Reader Mode: Instant Q&amp;A, Lazy 30s Previews, $0 Cached Zine Audio &amp; Save to Edit</div>
            </div>

            <div className="print:hidden"><span className="material-symbols-outlined text-zinc-700 text-sm">arrow_forward</span></div>

            {/* Step 3: Trigger Save */}
            <div className="flex flex-col items-center gap-2 flex-1">
                <div className="w-full py-2.5 px-2 rounded-lg bg-primary text-brand-black font-bold text-xs text-center shadow-lg shadow-primary/20">
                    SAVE TO MY ZCENES
                </div>
                <div className="text-zinc-400 text-[10px] text-center">1:1 Clone via Serializer (0 Tokens)</div>
            </div>

            <div className="print:hidden"><span className="material-symbols-outlined text-zinc-700 text-sm">arrow_forward</span></div>

            {/* Step 4: Final Ownership */}
            <div className="flex flex-col items-center gap-2 flex-1">
                <div className="w-full p-2.5 rounded-lg border-2 border-primary bg-zinc-900 flex flex-col gap-1 text-center">
                    <span className="text-[9px] uppercase tracking-wider font-bold text-primary">Full Control</span>
                    <div className="text-xs text-white">Saved to Crates</div>
                </div>
                <div className="text-zinc-500 text-[10px] text-center">Coordinate Memory Active</div>
            </div>
        </div>
    </div>
);

const ZineCurationAssistantDiagnostic: React.FC = () => {
    const diagnosticResults = useMemo(() => {
        // Test 1: buildGoogleImagesSearchUrl (artist "band" vs label "record label")
        const testArtistUrl = buildGoogleImagesSearchUrl("Harm's Way", "Hardcore Punk / Metalcore");
        const testLabelUrl = buildGoogleImagesSearchUrl("Revelation", "Hardcore Punk", "label");
        const urlValid =
            testArtistUrl === "https://www.google.com/search?udm=2&q=Harm's%20Way%20band%20Hardcore%20Punk" &&
            testLabelUrl === "https://www.google.com/search?udm=2&q=Revelation%20record%20label%20Hardcore%20Punk";

        // Test 2: extractBlockArtistChips entity extraction (artists + labels, excluding genres)
        const mockMarkdown = "Chicago, where **Harm's Way** pulled apart their fast-paced **powerviolence** origins. Meanwhile, **Twitching Tongues** completely disrupted... Supported by **Closed Casket Activities**.";
        const mockArtistNodes: Node[] = [
            { id: 'harms-way-us', label: "Harm's Way", type: 'artist' } as Node,
            { id: 'twitching-tongues-us', label: 'Twitching Tongues', type: 'artist' } as Node,
            { id: 'powerviolence', label: 'Powerviolence', type: 'genre' } as Node,
            { id: 'closed-casket-activities', label: 'Closed Casket Activities', type: 'label' } as Node,
        ];
        const mockCache = new Map<string, NodeDetails>();
        mockCache.set('harms-way-us', {
            id: 'harms-way-us',
            details: { artist: "Harm's Way", genre: 'Hardcore Punk / Metalcore' } as any,
        } as unknown as NodeDetails);
        mockCache.set('twitching-tongues-us', {
            id: 'twitching-tongues-us',
            details: { artist: 'Twitching Tongues', genre: 'Doom Metal' } as any,
        } as unknown as NodeDetails);
        mockCache.set('closed-casket-activities', {
            id: 'closed-casket-activities',
            imageUrl: null,
            details: { artist: 'Closed Casket Activities', genre: 'Hardcore Punk' } as any,
        } as unknown as NodeDetails);

        const chips = extractBlockArtistChips(mockMarkdown, mockArtistNodes, mockCache, ["Harm's Way"]);
        const chipsValid =
            chips.length === 3 &&
            chips[0].name === "Harm's Way" &&
            chips[0].entityType === 'artist' &&
            chips[0].genre === 'Hardcore Punk' &&
            chips[1].name === 'Twitching Tongues' &&
            chips[1].entityType === 'artist' &&
            chips[2].name === 'Closed Casket Activities' &&
            chips[2].entityType === 'label' &&
            chips.every(c => c.name !== 'Powerviolence');

        // Test 2b: Label chip query parity + genre exclusion when label lives in detailsCache
        const cachedLabelMarkdown = "Beats from **Stones Throw** and **jazz** alongside **J Dilla**.";
        const cachedLabelNodes: Node[] = [
            { id: 'j-dilla-us', label: 'J Dilla', type: 'artist' } as Node,
            { id: 'stones-throw', label: 'Stones Throw', type: 'label' } as Node,
            { id: 'jazz', label: 'Jazz', type: 'genre' } as Node,
        ];
        const cachedLabelCache = new Map<string, NodeDetails>();
        cachedLabelCache.set('j-dilla-us', {
            id: 'j-dilla-us',
            imageUrl: 'https://is1-ssl.mzstatic.com/dilla.jpg',
            details: { artist: 'J Dilla', genre: 'Instrumental Hip Hop', style: 'Boom Bap' } as any,
        } as unknown as NodeDetails);
        cachedLabelCache.set('stones-throw', {
            id: 'stones-throw',
            imageUrl: null,
            details: { artist: 'Stones Throw', genre: 'Instrumental Hip Hop' } as any,
        } as unknown as NodeDetails);
        const cachedLabelChips = extractBlockArtistChips(cachedLabelMarkdown, cachedLabelNodes, cachedLabelCache);
        const labelChip = cachedLabelChips.find(c => c.entityType === 'label');
        const cachedLabelsExcluded =
            cachedLabelChips.length === 2 &&
            Boolean(labelChip) &&
            buildGoogleImagesSearchUrl(labelChip!.name, labelChip!.genre, labelChip!.entityType) ===
                'https://www.google.com/search?udm=2&q=Stones%20Throw%20record%20label%20Instrumental%20Hip%20Hop' &&
            cachedLabelChips.every(c => c.name.toLowerCase() !== 'jazz');

        // Test 3: partitionBlockIndicesIntoThreeColumns (Image-Weighted & End-Tapered 3-Column Balancing)
        const harmsWayBlocks = [
            "Harm's Way chicago powerviolence...",
            "Nails full of hell aggression...",
            "Jesus piece xibalba beatdown...",
            "Code orange vein.fm mathcore...",
            "Knocked loose incendiary groove...",
            "Closed Casket Activities label list\n- Item 1\n- Item 2\n- Item 3\n- Item 4",
            "Closing summary text paragraph."
        ];
        const harmsWayImages = [
            { url: "https://example.com/1.jpg" },
            { url: "https://example.com/2.jpg" },
            { url: "https://example.com/3.jpg" },
            { url: "https://example.com/4.jpg" },
            { url: "https://example.com/5.jpg" },
            { url: "https://example.com/6.jpg" },
            null
        ];
        const hwCut = partitionBlockIndicesIntoThreeColumns(harmsWayBlocks, harmsWayImages);
        const hwValid = JSON.stringify(hwCut) === JSON.stringify([[0, 1, 2], [3, 4], [5, 6]]);

        const toKillBlocks = [
            "To Kill emerged from Rome's blistering straight edge hardcore lineage in the early 2000s, weaponizing heavy metallic breakdowns, fast European thrash tempo, and uncompromising ethical vegan straight edge lyricism. Their relentless tour ethic placed them at the crossroads of European and American hardcore.",
            "To map their sonic coordinates, look directly to Converge and Integrity. The chaotic dissonance of Salem, Massachusetts and the dark apocalyptic metallic terror of Cleveland provided the bedrock for modern metallic hardcore velocity and explosive live ferocity across continental Europe.",
            "Meanwhile, melodic hardcore counterweights like Shai Hulud expanded the vocabulary of emotive, intricate guitar counterpoints that influenced Rome's songwriting dynamics.",
            `European counterparts created a vibrant transatlantic touring network that amplified To Kill's international reach:

- Arkangel defined the Belgian H8000 edge-metal fury that swept across mainland Europe.
- Maroon brought punishing German metalcore grooves to shared festival stages.
- Purified in Blood synthesized Norwegian metal velocity with unrelenting hardcore ethics.
- Sunrise and Born From Pain solidified the Eastern European and Dutch connections.
- Gather established deep DIY solidarity across underground activist communities.`,
            "Century Media and GSR Music recognized the explosive power of this European movement, signing flagship heavy artists and cementing the distribution pipeline between underground European venues and global festival stages.",
            "Decades later, the legacy of Rome straight edge endures as proof that urgent hardcore conviction and metallic weight can transcend regional scenes to inspire a global movement."
        ];
        const toKillImages = [
            { url: "https://example.com/tk.jpg" },
            { url: "https://example.com/cv.jpg" },
            null,
            null,
            { url: "https://example.com/cm.jpg" },
            null
        ];
        const tkCut = partitionBlockIndicesIntoThreeColumns(toKillBlocks, toKillImages);
        const tkValid = JSON.stringify(tkCut) === JSON.stringify([[0, 1], [2, 3], [4, 5]]);

        const americanFootballBlocks = [
            "Emo was not born in a vacuum; it was a beautiful accident of hardcore kids discovering open tunings and slowing down their heart rates.",
            "Map the early shift away from aggressive youth crew punk. Revelation Records laid the foundation for heavy music, but bands like Sunny Day Real Estate and Texas Is the Reason pulled apart that aggression to uncover soaring, vulnerable post-hardcore.",
            "Trace this evolution to Chicago, where Cap'n Jazz created the frantic big bang of Midwest Emo. Their eventual collapse birthed a sprawling family tree of experimental indie rock. Tim Kinsella dismantled song structures entirely with the avant-garde Joan of Arc and deconstructed rhythm alongside his old bandmates in Owls.",
            "Meanwhile, his brother Mike Kinsella pivoted toward meticulous restraint. He formed American Football, blending Math Rock time signatures with quiet, melancholic lyricism. Their defining masterpiece was perfectly preserved by Polyvinyl Record Co., establishing a new sonic blueprint for intricate guitar music.",
            "The surrounding Midwest ecosystem was boiling over with kindred spirits challenging punk velocity. Braid engineered sharp, jagged math-rock guitar angles across Champaign, while The Promise Ring brought bright power-pop hooks and melodic heart to Milwaukee.",
            `Regional labels acted as vital cultural anchors for this sensitive revolution:

- Jade Tree documented the emotional dissonance of Promise Ring and Cap'n Jazz.
- Polyvinyl Record Co. captured the subtle technical intimacy of American Football.
- Deep Elm Records packaged the movement for suburban youth through their seminal The Emo Diaries compilations.
- Crank! A Record Company bridged West Coast indie sensibility with Midwestern vulnerability.`,
            "Pull the scene apart, and you realize that Midwest emo is not just a localized genre. It is a sprawling, interconnected network of punk veterans, avant-garde experimenters, and poetic kids who collectively decided that emotional vulnerability was heavier than distortion."
        ];
        const americanFootballImages = [
            { url: "https://example.com/af.jpg" },
            null,
            null,
            null,
            null,
            null,
            null
        ];
        const afCut = partitionBlockIndicesIntoThreeColumns(americanFootballBlocks, americanFootballImages);
        const afValid = JSON.stringify(afCut) === JSON.stringify([[0, 1], [2, 3, 4], [5, 6]]);

        const emoBlocks = [
            "The story of modern alternative music is a tale of hardcore kids learning how to whisper...",
            "Meanwhile, a parallel mutation was gestating in the humid basements of South Florida...",
            "This regional incubator ultimately produced the massive commercial explosion of the early 2000s...",
            "The secret architecture of this evolution relies on a few critical crossover points:\n- The Get Up Kids\n- Rainer Maria\n- Vagrant and Drive-Thru"
        ];
        const emoImages = [
            { url: "https://example.com/af.jpg" },
            { url: "https://example.com/rhw.jpg" },
            { url: "https://example.com/dc.jpg" },
            null
        ];
        const emoCut = partitionBlockIndicesIntoThreeColumns(emoBlocks, emoImages);
        const emoValid = JSON.stringify(emoCut) === JSON.stringify([[0, 1], [2], [3]]);

        const balancingValid = hwValid && tkValid && afValid && emoValid;

        // Test 4: normalizeZineTitle & Custom Zine Headline Resolution
        const rawTitle = "  90s Emo \r\n Crossover: \t From Midwest Math Rock   ";
        const normalizedTitle = normalizeZineTitle(rawTitle);
        const titleValid = normalizedTitle === "90s Emo Crossover: From Midwest Math Rock" &&
            normalizeZineTitle("   \n\t   ") === undefined &&
            normalizeZineTitle("a".repeat(150))?.length === 120;

        return {
            urlValid,
            chipsValid: chipsValid && cachedLabelsExcluded,
            balancingValid,
            titleValid,
            allPassed: urlValid && chipsValid && cachedLabelsExcluded && balancingValid && titleValid,
        };
    }, []);

    return (
        <div className={`bg-zinc-900/30 rounded-xl border ${SurfaceBorderTokens.structuralDivider} mb-6 p-5 zcene-print-keep`}>
            <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
                <div className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-primary !text-[18px]">verified</span>
                    <span className="text-zinc-200 font-medium text-sm uppercase tracking-wider">
                        Live Diagnostic: Zine Editorial Image Curation Assistant
                    </span>
                </div>
                <Pill tone={diagnosticResults.allPassed ? 'success' : 'danger'} variant="outlined" size="sm" mono>
                    {diagnosticResults.allPassed ? 'All Systems Operational' : 'Diagnostic Failure'}
                </Pill>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 print:grid-cols-2 gap-4 text-xs font-mono text-zinc-400">
                <div className="p-3 bg-zinc-950 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <div>
                        <div className="text-zinc-300 font-medium">1. Google Images udm=2</div>
                        <div className="text-[10px] text-zinc-500">band (artist) | record label (label)</div>
                    </div>
                    <span className={`font-bold ${diagnosticResults.urlValid ? 'text-emerald-400' : 'text-red-400'}`}>
                        {diagnosticResults.urlValid ? 'PASSED' : 'FAILED'}
                    </span>
                </div>
                <div className="p-3 bg-zinc-950 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <div>
                        <div className="text-zinc-300 font-medium">2. Block Entity Filter</div>
                        <div className="text-[10px] text-zinc-500">Artists + labels | Genres excluded</div>
                    </div>
                    <span className={`font-bold ${diagnosticResults.chipsValid ? 'text-emerald-400' : 'text-red-400'}`}>
                        {diagnosticResults.chipsValid ? 'PASSED' : 'FAILED'}
                    </span>
                </div>
                <div className="p-3 bg-zinc-950 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <div>
                        <div className="text-zinc-300 font-medium">3. 3-Col Balancing Engine</div>
                        <div className="text-[10px] text-zinc-500">HW: [3, 2, 2] | TK: [2, 2, 2] | AF: [2, 3, 2] | 4-Blk: [2, 1, 1]</div>
                    </div>
                    <span className={`font-bold ${diagnosticResults.balancingValid ? 'text-emerald-400' : 'text-red-400'}`}>
                        {diagnosticResults.balancingValid ? 'PASSED' : 'FAILED'}
                    </span>
                </div>
                <div className="p-3 bg-zinc-950 rounded-lg border border-zinc-800 flex items-center justify-between">
                    <div>
                        <div className="text-zinc-300 font-medium">4. Editorial Headline Normalizer</div>
                        <div className="text-[10px] text-zinc-500">120-char cap | Whitespace collapsed</div>
                    </div>
                    <span className={`font-bold ${diagnosticResults.titleValid ? 'text-emerald-400' : 'text-red-400'}`}>
                        {diagnosticResults.titleValid ? 'PASSED' : 'FAILED'}
                    </span>
                </div>
            </div>
        </div>
    );
};

const GenreCoverageMatrix: React.FC = () => {
    const [filterQuery, setFilterQuery] = useState('');

    const allVerified = useMemo(
        () => GENRE_COVERAGE_ROWS.every((row) => row.status === 'verified'),
        []
    );
    const verifiedCount = useMemo(
        () => GENRE_COVERAGE_ROWS.filter((row) => row.status === 'verified').length,
        []
    );

    const filteredRows = useMemo(() => {
        const q = filterQuery.trim().toLowerCase();
        if (!q) return GENRE_COVERAGE_ROWS;
        return GENRE_COVERAGE_ROWS.filter((row) => {
            const haystack = [
                row.displayName,
                row.taxonomyKey,
                row.subgenresAndEdgeCases,
                ...row.canaries.flatMap((c) => [
                    c.artistName,
                    c.genreLabel,
                    c.storefrontIso,
                    c.edgeCaseTag || '',
                ]),
            ]
                .join(' ')
                .toLowerCase();
            return haystack.includes(q);
        });
    }, [filterQuery]);

    const renderStatusPill = (status: 'verified' | 'pending', isBouncer: boolean) => (
        <Pill tone={status === 'verified' ? 'success' : 'warning'} variant="outlined" size="xs" mono>
            {status === 'verified' ? (isBouncer ? 'Verified Reject' : 'Verified') : 'Pending'}
        </Pill>
    );

    return (
        <div
            data-testid="engine-genre-coverage-matrix"
            className={`bg-zinc-900/30 rounded-xl border ${SurfaceBorderTokens.structuralDivider} mb-8 overflow-hidden`}
        >
            {/* Header */}
            <div className={`p-5 bg-zinc-900/50 ${SurfaceBorderTokens.panelHeaderDivider} flex flex-wrap items-center justify-between gap-3`}>
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">library_music</span>
                    <span className="text-zinc-200 font-medium text-sm uppercase tracking-wider">
                        Genre Coverage &amp; Live Smoke Matrix
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <Pill tone="success" variant="outlined" size="sm" mono>
                        {POSITIVE_TAXONOMY_KEYS.length} Families + Bouncer
                    </Pill>
                    <Pill tone={allVerified ? 'success' : 'warning'} variant="outlined" size="sm" mono>
                        {allVerified
                            ? `Verified ${GENRE_COVERAGE_META.lastVerifiedDate}`
                            : `${verifiedCount}/${GENRE_COVERAGE_ROWS.length} · ${GENRE_COVERAGE_META.lastVerifiedDate}`}
                    </Pill>
                </div>
            </div>

            {/* Sub-bar: CLI Command & Client-Side Filter */}
            <div className={`px-5 py-3 bg-zinc-950/50 ${SurfaceBorderTokens.panelHeaderDivider} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3`}>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                    <code className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-primary font-mono text-[11px]">
                        {GENRE_COVERAGE_META.command}
                    </code>
                    <span>
                        {GENRE_COVERAGE_META.aiCostLabel} · Opt-in only (excluded from npm test &amp; deploy:safe)
                    </span>
                </div>
                <div className="relative w-full sm:w-64 print:hidden">
                    <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500 !text-[16px]">
                        search
                    </span>
                    <input
                        type="text"
                        value={filterQuery}
                        onChange={(e) => setFilterQuery(e.target.value)}
                        data-testid="engine-genre-filter-input"
                        placeholder="Filter genre, subgenre, or artist..."
                        aria-label="Filter genre coverage matrix"
                        className={`w-full h-8 rounded-lg ${SurfaceBorderTokens.recessedInput} pl-8 pr-8 text-xs text-zinc-200 placeholder:text-zinc-500`}
                    />
                    {filterQuery && (
                        <button
                            type="button"
                            onClick={() => setFilterQuery('')}
                            aria-label="Clear genre filter"
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-zinc-500 hover:text-white cursor-pointer"
                        >
                            <span className="material-symbols-outlined !text-[14px]">close</span>
                        </button>
                    )}
                </div>
            </div>

            {/* Desktop & Print Table */}
            <div
                data-testid="engine-genre-coverage-table"
                className="hidden md:block print:block overflow-x-auto print:overflow-visible"
            >
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-zinc-950/60 border-b border-zinc-800 text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                            <th className="py-2.5 px-4 font-semibold">Genre Family</th>
                            <th className="py-2.5 px-4 font-semibold">Subgenres &amp; Edge Cases</th>
                            <th className="py-2.5 px-4 font-semibold">Canary Artist(s)</th>
                            <th className="py-2.5 px-4 font-semibold">Storefront</th>
                            <th className="py-2.5 px-4 font-semibold text-right">Status</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/80 text-xs">
                        {filteredRows.length === 0 ? (
                            <tr>
                                <td colSpan={5} className="py-6 px-4 text-center text-zinc-500">
                                    No genre families match &quot;{filterQuery}&quot;.
                                </td>
                            </tr>
                        ) : (
                            filteredRows.map((row) => {
                                const isBouncer = row.taxonomyKey === 'negative_bouncer';
                                const uniqueIsos = Array.from(new Set(row.canaries.map((c) => c.storefrontIso)));
                                return (
                                    <tr key={row.taxonomyKey} className="hover:bg-zinc-900/40 transition-colors">
                                        <td className="py-3 px-4 align-top">
                                            <div className="font-medium text-zinc-200">{row.displayName}</div>
                                            <div className="text-[10px] font-mono text-zinc-500 mt-0.5">{row.taxonomyKey}</div>
                                        </td>
                                        <td className="py-3 px-4 align-top text-zinc-400 leading-relaxed">
                                            {row.subgenresAndEdgeCases}
                                        </td>
                                        <td className="py-3 px-4 align-top">
                                            <div className="space-y-1">
                                                {row.canaries.map((c) => (
                                                    <div key={c.id} className="flex flex-wrap items-center gap-1.5">
                                                        <span className="text-zinc-200 font-medium">{c.artistName}</span>
                                                        {c.expectedOutcome === 'reject' && (
                                                            <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                                                Reject
                                                            </span>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4 align-top">
                                            <div className="flex flex-wrap gap-1">
                                                {uniqueIsos.map((iso) => (
                                                    <span
                                                        key={iso}
                                                        className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-mono text-zinc-300"
                                                    >
                                                        {iso}
                                                    </span>
                                                ))}
                                            </div>
                                        </td>
                                        <td className="py-3 px-4 align-top text-right whitespace-nowrap">
                                            {renderStatusPill(row.status, isBouncer)}
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Mobile Scannable Card Stack */}
            <div
                data-testid="engine-genre-coverage-mobile"
                className="md:hidden print:hidden divide-y divide-zinc-800/80"
            >
                {filteredRows.length === 0 ? (
                    <div className="py-6 px-4 text-center text-xs text-zinc-500">
                        No genre families match &quot;{filterQuery}&quot;.
                    </div>
                ) : (
                    filteredRows.map((row) => {
                        const isBouncer = row.taxonomyKey === 'negative_bouncer';
                        const uniqueIsos = Array.from(new Set(row.canaries.map((c) => c.storefrontIso)));
                        return (
                            <div key={row.taxonomyKey} className="p-4 space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <div className="text-sm font-medium text-zinc-100">{row.displayName}</div>
                                        <div className="text-[10px] font-mono text-zinc-500">{row.taxonomyKey}</div>
                                    </div>
                                    <div className="shrink-0">{renderStatusPill(row.status, isBouncer)}</div>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-300">
                                    <span>{row.canaries.map((c) => c.artistName).join(', ')}</span>
                                    {uniqueIsos.map((iso) => (
                                        <span
                                            key={iso}
                                            className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-[10px] font-mono text-zinc-400"
                                        >
                                            {iso}
                                        </span>
                                    ))}
                                    {isBouncer && (
                                        <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
                                            Reject
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-zinc-400 leading-relaxed m-0">
                                    {row.subgenresAndEdgeCases}
                                </p>
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

const RunbookAccordion: React.FC = () => {
    const [isOpen, setIsOpen] = useState(true);
    return (
        <div className={`bg-zinc-900/30 rounded-xl border ${SurfaceBorderTokens.structuralDivider} mb-8 overflow-hidden`}>
            <button 
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
                className="w-full flex items-center justify-between p-5 bg-zinc-900/50 hover:bg-zinc-800/50 transition-colors text-left"
            >
                <div className="flex items-center gap-3 text-zinc-200 font-medium text-sm uppercase tracking-wider">
                    <Terminal className="w-4 h-4 text-primary" />
                    V50.0 Full-Stack Regression Runbook
                </div>
                <span className="print:hidden">
                    {isOpen ? <ChevronDown className="w-4 h-4 text-zinc-400" /> : <ChevronRight className="w-4 h-4 text-zinc-400" />}
                </span>
            </button>
            <div
                data-testid="engine-runbook-body"
                className={isOpen ? `p-6 ${SurfaceBorderTokens.menuDivider}` : `hidden print:block p-6 ${SurfaceBorderTokens.menuDivider}`}
            >
                <div className="prose prose-invert prose-sm max-w-none prose-pre:bg-zinc-950 prose-pre:border prose-pre:border-zinc-800">
                    <Markdown>{BACKEND_REGRESSION_RUNBOOK}</Markdown>
                </div>
            </div>
        </div>
    );
};

export interface ChecklistGateItem {
    id: string;
    label: string;
    suite: string;
    detail: string;
    status: string;
}

interface ChecklistOpsItem {
    id: string;
    label: string;
    owner?: string;
    description?: string;
    checked: boolean;
    note?: string;
    checkedAt?: string | null;
    checkedBy?: string | null;
}

interface GoLiveChecklistDoc {
    automatedGates?: ChecklistGateItem[];
    opsSignoffs?: ChecklistOpsItem[];
    updatedAt?: any;
}

const GoLiveSecurityChecklist: React.FC<{ isAdmin: boolean; user: any }> = ({ isAdmin, user }) => {
    const [data, setData] = useState<GoLiveChecklistDoc | null>(null);
    const [loading, setLoading] = useState<boolean>(true);
    const [savingId, setSavingId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

    useEffect(() => {
        if (!isAdmin) return;
        let cancelled = false;
        setLoading(true);
        setErrorMsg(null);
        const ref = doc(db, 'adminLedger', 'goLiveChecklist');
        getDoc(ref)
            .then((snap) => {
                if (cancelled) return;
                if (snap.exists()) {
                    const docData = snap.data() as GoLiveChecklistDoc;
                    setData(docData);
                    const notes: Record<string, string> = {};
                    for (const item of docData.opsSignoffs || []) {
                        notes[item.id] = typeof item.note === 'string' ? item.note : '';
                    }
                    setDraftNotes(notes);
                } else {
                    setData(null);
                }
            })
            .catch((err) => {
                if (cancelled) return;
                setErrorMsg(err instanceof Error ? err.message : 'Unable to load checklist.');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [isAdmin]);

    const persistOpsSignoffs = async (nextItems: ChecklistOpsItem[], targetId: string) => {
        setSavingId(targetId);
        setErrorMsg(null);
        try {
            const ref = doc(db, 'adminLedger', 'goLiveChecklist');
            await updateDoc(ref, {
                opsSignoffs: nextItems,
                updatedAt: serverTimestamp(),
            });
            setData((prev) => ({ ...(prev || {}), opsSignoffs: nextItems }));
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Unable to save checklist update.');
        } finally {
            setSavingId(null);
        }
    };

    const handleToggleOps = async (itemId: string) => {
        const current = data?.opsSignoffs || [];
        const actor = user?.email || user?.uid || 'admin';
        const nowIso = new Date().toISOString();
        const next = current.map((item) => {
            if (item.id !== itemId) return item;
            const nextChecked = !item.checked;
            return {
                ...item,
                checked: nextChecked,
                note: draftNotes[itemId] ?? item.note ?? '',
                checkedAt: nextChecked ? nowIso : null,
                checkedBy: nextChecked ? actor : null,
            };
        });
        await persistOpsSignoffs(next, itemId);
    };

    const handleSaveNote = async (itemId: string) => {
        const current = data?.opsSignoffs || [];
        const next = current.map((item) =>
            item.id === itemId ? { ...item, note: draftNotes[itemId] ?? '' } : item
        );
        await persistOpsSignoffs(next, itemId);
    };

    if (loading) {
        return (
            <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-900/40 text-xs text-zinc-400">
                Loading checklist from Firestore...
            </div>
        );
    }

    if (errorMsg) {
        return (
            <Callout tone="error" title="Checklist unavailable" data-testid="golive-checklist-error">
                {errorMsg}
            </Callout>
        );
    }

    if (!data) {
        return (
            <Callout tone="info" title="Checklist document not found" data-testid="golive-checklist-empty">
                No checklist record is currently loaded in Firestore.
            </Callout>
        );
    }

    const gates = Array.isArray(data.automatedGates) ? data.automatedGates : [];
    const ops = Array.isArray(data.opsSignoffs) ? data.opsSignoffs : [];
    const checkedCount = ops.filter((item) => item.checked).length;

    return (
        <div className="space-y-6" data-testid="golive-checklist-panel">
            <div className={`p-5 rounded-xl border ${SurfaceBorderTokens.structuralDivider} bg-zinc-900/50 space-y-4`}>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <h3 className="text-sm font-medium text-white">Automated Code Gates</h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                            Runtime snapshot loaded from Firestore.
                        </p>
                    </div>
                    <Pill tone="success" variant="outlined" size="sm" mono>
                        {gates.length} Suites
                    </Pill>
                </div>
                <div className="divide-y divide-zinc-800/80">
                    {gates.map((gate) => (
                        <div key={gate.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="min-w-0">
                                <div className="text-xs font-medium text-zinc-200">{gate.label}</div>
                                <div className="text-[11px] text-zinc-400 mt-0.5">{gate.detail}</div>
                                <div className="text-[10px] font-mono text-zinc-500 mt-1">{gate.suite}</div>
                            </div>
                            <Pill tone={gate.status === 'verified' ? 'success' : 'warning'} size="xs" mono>
                                {gate.status}
                            </Pill>
                        </div>
                    ))}
                </div>
            </div>

            <div className={`p-5 rounded-xl border ${SurfaceBorderTokens.structuralDivider} bg-zinc-900/50 space-y-4`}>
                <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div>
                        <h3 className="text-sm font-medium text-white">Interactive Ops &amp; Legal Sign-Off</h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                            Manual launch sign-offs persisted with timestamp and owner notes.
                        </p>
                    </div>
                    <Pill tone={checkedCount === ops.length && ops.length > 0 ? 'success' : 'warning'} variant="outlined" size="sm" mono>
                        {checkedCount}/{ops.length} Signed Off
                    </Pill>
                </div>
                <div className="space-y-3">
                    {ops.map((item) => (
                        <div
                            key={item.id}
                            className="p-3.5 rounded-xl border border-zinc-800 bg-zinc-950/60 space-y-2.5"
                            data-testid={`golive-ops-${item.id}`}
                        >
                            <div className="flex items-start justify-between gap-3">
                                <label className="flex items-start gap-3 cursor-pointer flex-1 min-w-0">
                                    <Checkbox
                                        checked={item.checked}
                                        disabled={savingId === item.id}
                                        onChange={() => handleToggleOps(item.id)}
                                        aria-label={item.label}
                                    />
                                    <div className="min-w-0">
                                        <div className={`text-xs font-medium ${item.checked ? 'text-emerald-300' : 'text-zinc-200'}`}>
                                            {item.label}
                                        </div>
                                        {item.description && (
                                            <div className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">
                                                {item.description}
                                            </div>
                                        )}
                                        {item.checkedAt && (
                                            <div className="text-[10px] font-mono text-zinc-500 mt-1">
                                                Verified {item.checkedAt}{item.checkedBy ? ` by ${item.checkedBy}` : ''}
                                            </div>
                                        )}
                                    </div>
                                </label>
                                {item.owner && (
                                    <Pill tone="neutral" variant="outlined" size="xs" mono>
                                        {item.owner}
                                    </Pill>
                                )}
                            </div>
                            <div className="flex items-center gap-2 pl-7">
                                <input
                                    type="text"
                                    value={draftNotes[item.id] ?? ''}
                                    onChange={(e) => setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                                    placeholder="Add verification note..."
                                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:ring-1 focus:ring-primary"
                                />
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={savingId === item.id}
                                    onClick={() => handleSaveNote(item.id)}
                                >
                                    {savingId === item.id ? 'Saving...' : 'Save Note'}
                                </Button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};

export const EnginePage: React.FC<SourcePageProps> = ({ 
    onNavigate, 
    isActive, 
    profile, 
    onUpdateProfile,
    user,
    onLogoClick,
    isSmallScreen,
    stackCount,
    isStackNew,
    onOpenStack,
    onLogout,
    onDeleteAccount,
    isAdmin,
    isProfileOpen,
    setIsProfileOpen,
    isDeleteAccountModalOpen,
    setIsDeleteAccountModalOpen,
    isMenuOpen,
    setIsMenuOpen,
    onRestartWalkthrough,
    onClose,
    onNavigateMenu,
    tokenBalance
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const { handlePrint } = usePrintDocument({
        title: 'Engine V50.0',
        fallbackTitle: 'Engine V50.0',
    });

    const CodeBlock: React.FC<{ title: string; content: string }> = ({ title: blockTitle, content }) => (
        <div className={`rounded-xl border ${SurfaceBorderTokens.structuralDivider} bg-zinc-900/50 overflow-hidden mb-6`}>
            <div className={`bg-zinc-800/50 px-5 py-3 ${SurfaceBorderTokens.panelHeaderDivider} flex justify-between items-center`}>
                <h4 className="text-zinc-200 font-medium text-xs tracking-wider uppercase">{blockTitle}</h4>
                <span className="text-zinc-500 text-[10px] font-mono">Contract / Constants</span>
            </div>
            <div className="p-5 overflow-x-auto print:overflow-visible">
                <pre className="text-xs font-mono text-zinc-400 leading-relaxed whitespace-pre-wrap">
                    {content}
                </pre>
            </div>
        </div>
    );

    const sections = useMemo(() => [
        { id: 'architecture', title: '1. Architecture & Pipeline' },
        { id: 'data-lifecycle', title: '2. Data Lifecycle & Storage' },
        { id: 'runbooks', title: '3. Runbooks & Automation' },
        { id: 'runtime-physics', title: '4. Runtime Systems & Physics' },
        { id: 'go-live-security', title: '5. Go-Live Security & Compliance' }
    ], []);

    const navGroups = useMemo(() => [{ items: sections }], [sections]);
    const sectionIds = useMemo(() => sections.map((s) => s.id), [sections]);

    const { activeSectionId, scrollToSection } = useSectionScrollSpy({
        containerRef,
        sectionIds,
        isActive,
        syncHash: true,
    });

    if (!isAdmin) return null;

    return (
        <DocsPageShell
            scrollContainerRef={containerRef}
            groups={navGroups}
            activeSectionId={activeSectionId}
            onSelectSection={(id) => scrollToSection(id)}
            sidebarWidthClassName="w-56"
            sidebarAriaLabel="Engine Architectural Pillars"
            sheetTitle="Architectural Pillars"
            mainClassName="space-y-16"
            printMasthead={<PrintMasthead documentTitle="ENGINE V50.0" testId="engine-print-masthead" />}
            sidebarFooter={
                <div className="text-[10px] text-zinc-500 font-mono pl-2">
                    Zcene V50.0 Blueprint<br />
                    100% Anti-Regression
                </div>
            }
            header={
                <Header
                    user={user}
                    onLogoClick={onLogoClick}
                    onBack={onClose || onLogoClick}
                    view="subpage"
                    subpageTitle="Engine"
                    isSmallScreen={isSmallScreen}
                    isMagazineViewOpen={false}
                    stackCount={stackCount}
                    isStackNew={isStackNew}
                    onOpenStack={onOpenStack}
                    onNavigate={onNavigateMenu || onNavigate}
                    onLogout={onLogout}
                    onDeleteAccount={onDeleteAccount}
                    isAdmin={isAdmin}
                    tokenBalance={tokenBalance ?? profile?.tokenBalance ?? 0}
                    isProfileOpen={isProfileOpen}
                    setIsProfileOpen={setIsProfileOpen}
                    isDeleteAccountModalOpen={isDeleteAccountModalOpen}
                    setIsDeleteAccountModalOpen={setIsDeleteAccountModalOpen}
                    isMenuOpen={isMenuOpen}
                    setIsMenuOpen={setIsMenuOpen}
                    onRestartWalkthrough={onRestartWalkthrough}
                />
            }
            footer={
                <footer className="w-full p-6 text-zinc-400 text-xs z-10 relative bg-neutral-900 flex-shrink-0 border-t border-neutral-800 print:hidden">
                    <div className="container mx-auto text-center">
                        <ZceneLogo className="h-6 w-auto text-primary mx-auto mb-2" />
                        <p className="text-zinc-600">© 2027 Zcene Admin Console. V50.0 Programmatic Architecture.</p>
                    </div>
                </footer>
            }
        >
                    {/* Header Banner */}
                    <div className={`mb-8 ${SurfaceBorderTokens.panelHeaderDivider} pb-6`}>
                        <div className="flex items-start justify-between gap-4 mb-2">
                            <div className="flex items-center gap-3 flex-wrap min-w-0">
                                <h1 className={TypographyTokens.destinationTitle}>Engine</h1>
                                <Pill tone="primary" variant="outlined" size="sm" mono>V50.0 Locked</Pill>
                            </div>
                            <SaveAsPdfButton
                                onClick={handlePrint}
                                testId="engine-save-pdf-btn"
                                title="Save Engine V50.0 as PDF"
                            />
                        </div>
                        <p className="text-zinc-400 leading-relaxed text-xs sm:text-sm max-w-3xl">
                            Visual mirror and execution interface for the Zcene curation pipeline. Defines behavioral laws, state orchestration, anti-pollution boundaries, and regression-proof contracts.
                        </p>
                    </div>

                    {/* ── PILLAR 1: ARCHITECTURE & PIPELINE ── */}
                    <section id="architecture" className="scroll-mt-6 mb-12">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>
                            1. Architecture & Pipeline
                        </h2>
                        <DiscoveryFlowDiagram />
                        <AsyncHydrationDiagram />
                    </section>

                    {/* ── PILLAR 2: DATA LIFECYCLE & STORAGE ── */}
                    <section id="data-lifecycle" className="scroll-mt-6 mb-12">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>
                            2. Data Lifecycle & Storage
                        </h2>
                        <DataLifecycleMatrix />
                        <SharingFlowDiagram />
                    </section>

                    {/* ── PILLAR 3: RUNBOOKS & AUTOMATION ── */}
                    <section id="runbooks" className="scroll-mt-6 mb-12">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>
                            3. Runbooks & Automation
                        </h2>
                        <ZineCurationAssistantDiagnostic />
                        <GenreCoverageMatrix />
                        <RunbookAccordion />
                    </section>

                    {/* ── PILLAR 4: RUNTIME SYSTEMS & PHYSICS ── */}
                    <section id="runtime-physics" className="scroll-mt-6 mb-12">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>
                            4. Runtime Systems & Physics
                        </h2>
                        
                        <CodeBlock 
                            title="D3 Force Simulation & Physics Constants" 
                            content={`STABILITY & MOMENTUM CONSTANTS (MusicGraph.tsx — Phase B2.12 Isolated Physics):
- Velocity Decay: 0.36 | Alpha Cooling: alphaDecay(0.022) & alphaMin(0.001) | 0 Sync Ticks
- Scene-Isolated Forces: createSceneIsolatedChargeForce (partitioned by sceneIndex) & createSceneIsolatedCenterForce(0.005) (skipping pinned nodes/scenes)
- Charge Strengths: Root -960 | Peer Artist -620 | Shared Metadata (deg > 1) -140 | 1-Degree Petals: Genre -150, Label -140, Country/Founded -130
- Per-Scene Profile (ScenePhysicsProfile): spacingMultiplier = 1.38 if sceneSeeds > 1 else smooth ramp 1.18->1.38 (24..40 nodes); gravity = 0.024 multi / smooth 0.030->0.024 single; seedStrength = 0.12 multi / 0.4 single
- Collision Radius: max(minRadius [50 artist / 28 other], labelLen * 3 + 20 + artistOnlyNodeTotalWeights * 5)
- Alpha Targets: 0.001 (Saved/Pinned) | 0.2 (Minor Update) | 0.3 (Tab Activation) | 1.0 (Structural Change); all 6 legend pills apply pure 0.05 opacity + pointer-events: none knockback with zero D3 physics wake
- Horizontal Scene Stride: SCENE_HORIZONTAL_STRIDE = 1200px | Territory Bounds: ±520px X (160px inter-scene gutter) / ±750px Y (Single Seed ±280px; Multi-Root ±360px with centroid <= 220px)

LINK DISTANCES, STIFFNESS & TICK-0 EDITORIAL COMPASS:
- Artist <-> Artist: (320 - weight * 184) * sceneSpacingMultiplier at degree-damped strength (0.1 + weight * 0.6) / sqrt(max(1, minDeg / 2)) (136px Tier-1 floor; Box 5 3-Tier Rubric: 0.85-1.00 / 0.45-0.70 / 0.15-0.35)
- Shared Metadata (deg > 1): 160 * sceneSpacingMultiplier at strength 0.08 | 1-Degree Petals: Founded 72px, Label 78px, Genre/Country 82px at strength 0.35
- Tick-0 Editorial Compass (compassCoords): Ring 0 Roots (0px single / 130-195px multi-root) | Ring 1 Peer Artists & Shared Labels (95-175px pod wedges + crossover junction) | Ring 2 Metadata (185-235px single / 245-325px multi)
- Cross-Scene Bridge Lines: Non-physics quadratic Bézier curves with 70-200px upward arc lift; fixed coordinate anchors, hypot >= 12px sub-pixel arc guard

VISUAL STORYTELLING HIERARCHY (Phase B2.13):
- Resting Link Opacity (computeRestingLinkOpacity): artist<->artist 0.22 + weight * 0.22 [0.24-0.44]; artist<->label 0.25 (shared) / 0.18 (1-degree); metadata 0.14; uniform 1px '3,3'
- Node Halos (<circle class="node-halo">): Gold halo on Root Artists (r=22, 0.08 fill / 0.35 stroke) and actively selected/peeked node (0.14 fill / 0.85 stroke)
- Icon Scale: 32px Root | 28px Hub/Bridge Peer (aaDeg >= 4 or crossover) | 25px Standard Peer | 26px Hub Label (>= 3) | 22px Label | 21px Country/Founded | 20px Genre
- Label Hierarchy: #F6E468 13px/600 Root | #e4e4e7 12px/500 Artist & Label | #a1a1aa (opacity 0.8) 11px/400 Metadata; #ffffff Spotlight on Hover/Selection/Search

COLLISION RESOLUTION (resolveSceneNodeOverlaps):
- Deterministic post-physics AABB bounding box collision resolution (padX=16, padY=14, W = 7.5px/char + 32px, min text width >= 30px, root seedClearance +8px / hy bonus +12px -> 84px min vertical root clearance vs 72px peer-to-peer)
- Mass Hierarchy: Roots (mass = ∞, immovable), Artists (mass = 6.7), Satellites (1° iterative tethered arc rotation preserving radial distance r ∈ [68px, 92px] default 78px for peer petals; Root metadata r ∈ [84px, 104px] default 90px; Root Record Label petals r ∈ [92px, 126px] default 106px; Case 1/2 radial relief on iter >= 8 expands maxR by +35px with 0.35-0.5 * damping non-seed neighbor nudge; atan2(0,0) root fanning prevents angle collapse for centered roots <15px)
- Convergence Loop: 160 iterations max (with oscillation-free pure damped MTV convergence at iter >= 40); 0.01px epsilon guard; terminates early as soon as overlap count reaches 0; flushes live SVG DOM transforms on simulation.on('end'); ProjectLoader auto-heal guarded by hasHealedProjectIdRef + isSavingDocRef

LOCKED SEMANTIC TOPOLOGY & ZERO READ-ONLY WRITES (Rule 21):
- D3 node drag gestures permanently disabled; mobile panning unobstructed; wasAllPinnedAtStartRef skips overlap & Firestore writes on pinned loads while keeping attemptInitialCentering() active; all 6 legend pills apply pure 0.05 opacity + pointer-events: none knockback without waking D3 physics. Client invocations lock a 180,000ms (180s) socket timeout on executeCurationPipeline.
- Desktop Node Snippets (MusicGraph.tsx): DESKTOP_TOOLTIP_NODE_GAP = 36 (71px center clearance), resolveDesktopTooltipBounds canvas-aware clamping (CONNECTIONS header, wide +68px / compact +16px top Legend bar, bottom edge, ROOTS left edge, left-flip before DEEP CUTS), computeDesktopTooltipPosition non-occluding vertical fallback when clamped horizontal placement would overlap the node, intent-based lock persistence across < / > stepping with resize re-anchoring, cross-scene focus sync across Bridge Scene IDs, frozenPinnedTooltipPosRef screen-position freeze across pan/zoom/tick with one-shot height re-clamp and zoomViewportCacheRef rect caching; desktop pinned and mobile top-drop artist snippet thumbnails mount lazy-on-tap AudioPreviewPlayer variant="snippet" overlays (strictly zero mount/hover fetches, non-artist nodes excluded, transient hover tooltips remain pointer-events-none, mobile touch/click events isolated with stopPropagation so swipe gestures never fire).
- Zine Print & Overlay Isolation (GraphPage.tsx, MusicGraph.tsx, OnboardingTooltip.tsx): Portaled desktop graph tooltips (musicgraph-desktop-hover-tooltip), mobile top-drop banners (musicgraph-mobile-banner), and OnboardingTooltip overlays carry print:hidden so graph overlays never bleed into Zine Save as PDF output. Both mobile and desktop <MusicGraph> mounts receive isMagazineViewOpen, gating floating snippet renders on !isMagazineViewOpen and running an entry cleanup effect on Zine open to dismiss pinned/hovered snippets and cancel active mobile sheet gestures. Shared PrintSystem.tsx (SaveAsPdfButton, PrintMasthead, usePrintDocument, .zcene-print-unlock, .zcene-print-root, .print-preserve-surface) extends this light-editorial PDF export architecture across /engine, /design, /terms, /help, and /analytics with dark specimen protection, single-column /engine portrait reflow, collapsed RunbookAccordion print expansion, and unpaginated /analytics statements cleared strictly on afterprint or matchMedia('print') exit.
- Desktop Legend-Aware Auto-Panning (MusicGraph.tsx): computeDesktopSafeCameraBand + live legendRef height measurement feed topObstructionHeight into computeCameraFraming (Option A vertical safety cap + downward ty shift clearing collapsed and expanded Legend bars), startTracking, resolveNodeTargetCanvasPos, handleSnippetEntityNavigate, and Smart Camera Follow Scenario C (topPanThreshold with 72px neighbor headroom), leaving mobile/compact and manual pan/zoom untouched.
- Zoom-Adaptive Atlas Scene Labels (MusicGraph.tsx): Multi-scene-only (curatedScenesCount >= 2, omitting 0-node editorial bridges) direct-DOM HTML overlay (pointer-events-none, print:hidden, z-[5]) projecting Title Case labels (customName > curatedSceneName > title > Scene N) with neutral zinc circular numbered badges (dashed border on isAutoBridge) anchored at cluster visual center above minY - 28px (-10px screen lift). Viewport-relative smoothstep fade against referenceFocusK (1.0 at <=0.56, 0.0 at >=0.78 across desktop and mobile), legend-top fade clearance, responsive maxWidth with <64px badge-only fallback for narrow 5-scene mobile panoramas, and suppression on hover/snippet/lens/search/Zine/mobile card while keeping desktop non-passive selectedNode visible when zoomed out.
- Unified Floating Audio Pill, 4-Way 30s Preview Sync & Chirp 3: HD Zine Audio Narration (AudioPreviewPlayer.tsx, FloatingAudioPill.tsx, itunesPreviewService.ts, zineAudioService.ts, synthesizeZineAudio.ts, storage.rules, errorTranslationLayer.ts, Header.tsx): Singleton GlobalAudioController enforces strict mutual exclusion between 30s iTunes previews and per-chapter Zine narration (starting a preview pauses narration with a resume bookmark; starting narration stops any preview; outbound YouTube/Bandcamp links pause playback with the pill preserved for resume; pagehide, dismiss, and Save as PDF / beforeprint stop playback) and drives the globally portaled FloatingAudioPill (z-[1060], print:hidden, rounded-2xl p-2 concentric shell, governed text-xs/text-[10px] scale, --zcene-audio-pill-offset mobile clearance, Spinner xs/sm primary tone). Shared resolveHeroPreviewTarget, GlobalAudioController loadingPreview tokens (beginPreviewLoading/endPreviewLoading), and reactive subscribePreviewCacheUpdates provide 4-way live sync across Map Snippet thumbnails, Deep Cuts Hero artwork, matching Selected Works rows, and FloatingAudioPill for playing, pausing, loading, countdowns, and confirmed no-preview states (slash-circle badge only on Hero and Map Snippet; slash-circle plus No preview label on Selected Works). Both Hero and Map Snippet operate strictly lazy-on-tap with zero mount/hover fetches and zero Firestore writes on /z/:id shared views. Progress hairline provides interactive tap/drag/keyboard seeking (GlobalAudioController.seek, role="slider", release-commit drag scrubbing, invisible vertical touch halo, h-[2px] -> h-[3px] hover emphasis). 30s previews never auto-advance at clip end; manual Next Artist Preview skip (setPreviewDeckContext + nextPreviewArtist) walks the active Ordering A + pinned-first artist deck (skipping Labels, bounded lookahead <= 3 uncached iTunes probes, forceActionState=true spotlight sync preserving Zine View and active mobile CONNECTIONS/ROOTS tabs without firing Deep Cuts Opened, iOS NotAllowedError retry state, hidden outside active projects, at end of deck, or on Selected Works album tracks). On-demand narration uses Google Cloud Text-to-Speech Chirp 3: HD (en-US-Chirp3-HD-Charon) with pure shared/zineAudioText.ts sanitization (curated body only, Personal Notes excluded, <= 4,500-byte UTF-8 chunks), SHA-256 content-hashed Storage caching (storage.rules allow get only on /zine-audio/{voiceId}/{sha256}.mp3, firebaseStorageDownloadTokens UUID backfill on cache hits), server-only ttsDailyUsage/{uid} 15/day cap with paid-account eligibility and server-side curated Zine text verification after Step 1 cache hit (Admin exempt, rollback on TTS error, GDPR deleteUserAccount sweep), non-blocking zero-PII cold-synthesis receipts in adminLedger/system/ttsSyntheses/{eventId} ($30.00/1M Unicode code points, Admin-read/server-write-only in firestore.rules, purged in execute_v49_clean_reset.cjs, rolled into Admin-only Discovery Ledger P&L Card 2 kpi-tts-audio-line), /z/:id guest cache-only streaming, calm "Scene N · Title" chapter labels, and audio-specific error toasts via translateAudioNarrationError. Toggling Header Ready Chime from Off to On immediately previews the two-note chime without interrupting active audio.
- Deep Cut Sticky Notes (v50.13, shared/entityNotes.ts, PersonalNoteComposer.tsx, StickyNotePopover.tsx, DetailsPanel.tsx, App.tsx, firestore.rules, index.css): Adds optional per-entity sleeve notes (entityNotes?: Record<string, string>) keyed by canonical un-namespaced entity ID (280-char plain-text cap, 200 notes/project, decoupled from pinnedNodes and Zine Chirp 3: HD audio). Renders Material Symbol sticky_note_2 strictly as [Stack] [Marker] [Sticky Note] [Pin] on Artist cards and [Stack] [Sticky Note] [Pin] on Label cards using Bordered Variant Selected Toggle Status (SurfaceBorderTokens.cardActionSelected (border-zinc-700 text-primary bg-zinc-900), matching active Pin with zero yellow fill/border halo; owner muted outline when empty; shared /z/:id strictly hidden when empty and yellow glyph when populated). Portaled StickyNotePopover (z-[10050], print:hidden) unifies Owner mode directly onto shared PersonalNoteComposer (variant="compact", 0/280 counter, continuous voice dictation with detached-target portal guard, flushAndStop on Save, stopDiscard on Cancel/Remove/Escape/outside tap/unmount, flex-wrap compact footer, slim header without redundant icon or header X, block textarea pb-12 + right-2.5 bottom-2.5 stop-button inset parity, far-left borderless Trash2 icon (yielding cleanly to Listening... while recording, keeping strictly Cancel and Save on the right), empty-save-removes UX, dirty-draft/listening scroll protection) and renders a slim 0-write /z/:id read-only card (NOTE + single X, Save to edit / Sign in to save & add notes nudge). Full mutual exclusion with MarkerInkPopover / PinSlotPopover / ArtworkSwitcherPopover, Find in zine... search matching, immediate mergeFields persistence guarded by isSavingDocRef, Dashboard /crates share parity, pruneEntityNotes on scene removal/fork, firestore.rules map/size validation (keys().size() <= 55), formalized Design System #note-composer section, and top-right rounded warm-yellow .zine-print-sticky-note PDF boxes inside zine-expanded-header (#fefce8, 1px solid #ca8a04, max-width: 72mm).
- Header, Sign-In CTAs, AccountMenu & AccountModal UX Cleanup (v50.14, AccountMenu.tsx, AccountModal.tsx, Header.tsx, HomePage.tsx, GraphPage.tsx, DetailsPanel.tsx, CookieConsent.tsx, Dialog.tsx, services/firebase.ts, App.tsx): Replaces duplicated Header/HomePage profile dropdowns and external Google avatars with unified AccountMenu using a monochrome circular initials monogram (w-9 h-9 rounded-full, zero photoURL, zero yellow ring, zero green dot), SIGNED IN AS eyebrow, and 3 compact groups (7 neutral rows standard / 8 Admin; Top Up Tokens styled neutrally without yellow highlight or duplicate balance pill; zero Instagram, Ready Chime, Restart Walkthrough, or Delete Account in dropdown). Replaces signed-out empty guest avatars with a direct white Design System Sign in button (rounded-xl, zero doorway icon), forces Google account chooser (prompt: select_account), adds a ghost utility overflow menu on signed-out /z/:id boards only (Help, Terms & Privacy, Cookie Settings, plus Share above a divider on mobile), updates Cookie Settings copy to "in the footer or menu", removes legacy Merch & Support from the landing header while preserving #support, and strips doorway icons from Sign in to save CTAs in GraphPage and DetailsPanel. Houses Profile & Wallet (quiet neutral Token Balance row without Top Up link), middot-free Your Collection counts, Preferences (Ready Chime switch, Walkthrough progress + Restart, Cookie Settings Manage), and non-Admin Danger Zone (Delete Account hand-off) inside scrollable Dialog-based AccountModal with ARIA/Escape/Tab-trap accessibility and zero new backend endpoints.
- Phase 2 Failure Recovery, Curator Voice & Alert Visibility (processCurationJob.ts, tokenWallet.ts, notifyAdminOnCurationFailure.ts, errorTranslationLayer.ts, SharedModals.tsx, HelpPage.tsx): Unified 100% session-refund policy refunds settlement plus credited pre-flight tokens whenever a paid curation session cannot deliver the full requested Zcene (preserving completed scenes on the house; 0T bundled Bridge degradation stays 0T). Overhauls CurationFailureModal and byte-identical errorTranslationLayer.ts files to US English curator voice with zero em-dashes, Explore Zcene partial CTA, and Failed Artist / Preserved Scenes interpolation. Adds Failed Artist, Preserved Scenes, and Technical Detail to adminLedger/system/curationFailures and Resend admin alert emails.`} 
                        />

                        <CodeBlock 
                            title="JIT Asset Telemetry & Circuit Breaker Contract (Rule 37)" 
                            content={`EMERGENCY PARACHUTE SPECIFICATION (healOrphanedAsset.ts):
- Trigger: Inspected node suffering a true 404 miss during live canvas exploration or eager hydration.
- Anti-Rinsing & Per-User Cap: Paid-account eligibility check, entityId length cap, and atomic server-only jitDailyUsage/{uid} 5/day cap (Admin exempt, rollback on error, swept on deleteUserAccount).
- Direct Delegation Parity: healOrphanedAsset delegates directly to fetchNodeDetailsBackend (curatorService.ts) paired with bounded jitItunesPacer (ItunesPacer: minIntervalMs 1000, cooldownMs 12000, deadlineMs +30s; omitting itunesScrapeVersion: 4 on rateLimited || deadlineReached for $0.00 self-heal), guaranteeing 100% prompt, schema, Wikimedia host rejection, bio scannability, anti-clumping, and zero-hallucination sanitizer parity with Column 3 batch hydration while recording granular token usage (including thoughtsTokenCount) and Rule 34 $1.50/$7.50 Flash pricing via usageCollector.
- Stub Safety, Write Gate & Client Merge Parity: Follows single-pointer redirectTo router stubs up to 1 hop instead of overwriting bare stubs, derives missing -iso suffixes from synthesized details.origin (refusing bare non-ISO Tier 1 artist writes), enforces isOriginCityVerifiedForCountry alongside isFullyQualifiedEntityProfile on Read and Write gates, applies normalizeDetailsForWrite (artists) / sanitizeLabelProfile (labels), preserves createdAt while clearing stale stub fields, maintains upsertBareRouterStub strictly post-verification, and preserves sonicDna + V40 audio fields via App.tsx handleAssetHealed (normalizeHealedAssetPayload).
- Anti-Sweep Law: Automated background cron sweeps, scheduled cloud tasks, or janitorial scanners are strictly prohibited. Stale data (>365d) never triggers JIT healing.
- In-Flight Memory Lock: Concurrent requests for identical slugs are deduplicated via inFlightHealsRef.
- Circuit Breaker: Hard kill switch trips if > 100 heals occur within a rolling 24-hour window.
- Telemetry Audit: Granular token usage (promptTokens, candidatesTokens, thoughtsTokens) and Rule 34 list-price USD receipts committed to adminLedger/system/jitHeals.`} 
                        />
                    </section>

                    {/* ── PILLAR 5: GO-LIVE SECURITY & COMPLIANCE ── */}
                    <section id="go-live-security" className="scroll-mt-6 mb-12">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>
                            5. Go-Live Security &amp; Compliance
                        </h2>
                        <GoLiveSecurityChecklist isAdmin={Boolean(isAdmin)} user={user} />
                    </section>
        </DocsPageShell>
    );
};

export default EnginePage;
