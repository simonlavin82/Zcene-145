import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { createPortal, flushSync } from 'react-dom';
import Markdown from 'react-markdown';
import { Node, NodeDetails, GraphData, View, ChatMessage, StackItem, UserTaste, TasteProfile, ProjectScene, CrossSceneLink, ZineEditorialImageEntry, ZineImageSlot, COST_PER_AI_CALL } from '../types';
import { stripSceneNamespace, toSeedArtistsArray, normalizeCanonicalEntityId, isCanonicalSeedMatch, namespaceSceneNodeId, computeSceneDuplicateNodeMap, buildCompositeSceneDuplicateMap, computeBridgeSceneArtistCounts, isCrossoverSceneOnBoard, isSceneCuratedOrCompleted, isZeroNodeEditorialBridge, resolveZineImageSlot, serializeZineImageEntry, validateZineImageUrl, normalizeZineImages, normalizeZineIntro, normalizeZineTitle, formatZineSceneBadgeLabel, getSceneDisplayName, resolveSceneSeedList, MAX_ZINE_IMAGE_SLOTS } from '../shared/multiSceneUtils';
import { INPUT_LIMITS } from '../shared/inputLimits';
import { ISO_TO_COUNTRY_NAME, extractCountrySlug, extractTrailingCountryIso } from '../shared/isoCountries';
import { parseCanonicalOrigin } from '../shared/originNormalization';
import { isPreRecordingClassicalComposer, sortDiscographyChronologically } from '../shared/genreNormalization';
import { streamNodeChat, streamLocalHeuristicChat, fetchNodeDetails } from '../services/geminiService';
import { QaChatMessage, buildQaChipPlan, buildConnectionDropdownGroups, getFilteredNotableArtists } from '../services/qaContextBuilder';
import { normalizeArtistId, normalizeArtistMatchKey, normalizeLabelId, titleCaseArtistId, cleanArtistDisplayName, cleanLabelDisplayName, isNodeInSeedList, getArtistDocWithRedirect, enforceArtistCacheSchema, isArtistIdMatch, stripCountrySlug } from '../services/artistCacheService';
import { isDisallowedArtistImageHost } from '../services/cacheQualification';
import { analyticsService } from '../services/analyticsService';
import { trackZinePdfExported } from '../services/analyticsEvents';
import { Spinner, HelpIcon, MicIcon, LoadingSpinner, DETAIL_THINKING_STEPS, StackIcon, BandcampIcon } from './Icons';
import { TokenConfirmationDialog, PROFILE_COLORS, MODAL_PROFILE_COLORS, computeDefaultMarkerEraWindow } from './SharedModals';
import { SegmentedTextToggle } from './ui/SegmentedTextToggle';
import { db, auth, functions } from '../services/firebase';
import { httpsCallable } from 'firebase/functions';
import {
    normalizeMarkdownLineBreaks,
    splitSentencesSafely,
    chunkOversizedProseParagraph,
    sanitizeZineEditorialMarkdown,
} from '../shared/zineAudioText';
export {
    normalizeMarkdownLineBreaks,
    splitSentencesSafely,
    chunkOversizedProseParagraph,
    sanitizeZineEditorialMarkdown,
};
import { TOKEN_PRICING } from '../shared/tokenEconomy';
import { formatSystemTimestamp, extractInitials } from '../utils/formatters';
import { resolveZineChapterCustomTitle, resolveZineChapterDefaultTitle } from '../utils/sceneUiUtils';
import { buildQaArtistLinkIndex, tokenizeQaMessageWithArtistLinks } from '../utils/qaArtistLinks';
import { Pill, Input, InputSizes, LayoutSizes, TypographyTokens, SurfaceBorderTokens, Button, ContextualIndicator, ToolbarSearch, RailGhostButtonStyles, RailTooltip, PinSlotPopover, StickyNotePopover, PersonalNoteComposer, type PersonalNoteComposerHandle, MarkerAnnotationSurface, MarkerLoop, MarkerUnderline, MarkerInkPopover, useMarkerSoloDismissal, type MarkerAnnotationLayer, type MarkerInkActivatePayload } from './ui/Primitives';
import { normalizeEntityNoteKey, resolveEntityNote, type EntityNoteValue, type EntityNotesMap } from '../shared/entityNotes';
import { DEFAULT_STICKY_NOTE_COLOR, resolveStickyNoteColor, type StickyNoteColorKey } from '../shared/stickyNoteColors';
import { resolveMarkerInkToken } from '../shared/markerInkTokens';
import {
    evaluateOriginMarkerMatch,
    escapeMarkerRegex,
    buildMarkerProseRules,
    buildMarkerKeywordOnlyRules,
    annotateTextWithMarkers,
    computeSectionBlockMarkerBudgets,
    matchCommaSeparatedLabelTokens,
    matchCommaSeparatedGenreTokens,
    splitOriginCountrySegment,
    type MarkerAnnotationLayerRef,
    type MarkerProseRule,
} from '../shared/markerAnnotation';
export { evaluateOriginMarkerMatch };
import { HairlineDivider, HairlineRow } from './ui/HairlineRow';
import { buildVisibleNavigableDeck } from './MusicGraph';
import { ZineViewMenu, ZineSortBy, ZineTypeFilter, ZineTypeCounts, ZineSceneOption, ZineOverlapOption } from './ui/ZineViewMenu';
import { Pin, Plus, Trash2 } from 'lucide-react';
import { useDominantColor } from '../hooks/useDominantColor';
import { useContinuousDictation, combineDictationText } from '../hooks/useContinuousDictation';
import { AudioPreviewPlayer, AlbumAudioPreviewButton, stopGlobalAudio, audioController, isMatchingHeroTrackId, normalizeHeroAudioTrackId, type PreviewDeckArtistCandidate, type UnifiedGlobalAudioState, type ZineNarrationChapterItem } from './AudioPreviewPlayer';
import { translateAudioNarrationError } from '../services/errorTranslationLayer';
import { ArtworkSwitcherPopover } from './ArtworkSwitcherPopover';
import { searchWikimediaEditorialPhotos, fetchVerifiedWikidataArtistPhoto, formatAutoSeededZineCaption, type WikimediaPhotoCandidate } from '../services/wikimediaImageService';
import {
    getCachedArtistCatalogEntries,
    loadVerifiedArtistCatalogEntries,
    buildUnifiedDiscographyWithCatalog,
    cleanAlbumDisplayTitle,
    subscribeArtistCatalogUpdates,
    prewarmArtistCatalogsInBackground,
    isAlbumPreviewConfirmedUnavailable,
    resolveHeroPreviewTarget,
    subscribePreviewCacheUpdates,
    type CachedArtistCatalogEntry,
    type EnrichedDiscographyItem,
} from '../services/itunesPreviewService';
export { resolveHeroPreviewTarget };
import { GravityReadout, resolveDisplayedCardGravity, type DisplayedCardGravity } from './GravityReadout';
import { normalizeGravityEntityId, type RankedGravityTargetRoot } from '../shared/gravity';
import {
    evaluateMarkerOntologyMatch,
    extractPersonDisplayName,
    computeBoardSharedMembersIndex,
    type BoardSharedMembersIndex,
} from '../shared/ontology';
const EMPTY_GRAVITY_OVERRIDES: Record<string, string> = Object.freeze({});
const SENTINEL_INSIGHT = 'No insight provided.';
const DISCOGRAPHY_INITIAL_CAP = 5;
const MEMBERS_INITIAL_CAP = 6;
const EMPTY_QA_CHIP_PLAN = {
    eligibleChips: [] as string[],
    visibleChips: [] as string[],
    overflowChips: [] as string[],
};
const EMPTY_CONNECTION_DROPDOWN_GROUPS: ReturnType<typeof buildConnectionDropdownGroups> = [];
const EMPTY_CHAT_HISTORY: ChatMessage[] = Object.freeze([]) as unknown as ChatMessage[];
const BASE_BIO_MARKDOWN_COMPONENTS = {
    p: ({ node, children, ...props }: any) => <p className="mb-4" {...props}>{children}</p>,
    strong: ({ node, children, ...props }: any) => <strong className="font-semibold text-white" {...props}>{children}</strong>,
    li: ({ node, children, ...props }: any) => <li className="marker:text-primary" {...props}>{children}</li>,
};
const BASE_ZINE_MARKDOWN_COMPONENTS = {
    p: ({ node, children, ...props }: any) => <p className="mb-6" {...props}>{children}</p>,
    strong: ({ node, children, ...props }: any) => <strong className="font-semibold text-white" {...props}>{children}</strong>,
    ul: ({ node, ...props }: any) => <ul className="list-disc pl-5 mb-6 space-y-2" {...props} />,
    li: ({ node, children, ...props }: any) => <li className="marker:text-primary" {...props}>{children}</li>,
};

interface AnnotatedMarkdownContextValue {
    query?: string;
    rules: readonly MarkerProseRule[];
    seenKeys: Set<string>;
    claimedByNode: Map<string, Set<string>>;
    allowedKeys?: ReadonlySet<string>;
}

const AnnotatedMarkdownContext = React.createContext<AnnotatedMarkdownContextValue | null>(null);

const getAnnotatedMarkdownNodeKey = (node: any, tag: string): string | null => {
    const pos = node?.position;
    if (!pos) return null;
    const startOffset = pos.start?.offset;
    const endOffset = pos.end?.offset;
    if (typeof startOffset === 'number' && typeof endOffset === 'number') {
        return `${tag}:${startOffset}:${endOffset}`;
    }
    const startLine = pos.start?.line;
    const startCol = pos.start?.column;
    const endLine = pos.end?.line;
    const endCol = pos.end?.column;
    if (
        typeof startLine === 'number' &&
        typeof startCol === 'number' &&
        typeof endLine === 'number' &&
        typeof endCol === 'number'
    ) {
        return `${tag}:${startLine}:${startCol}:${endLine}:${endCol}`;
    }
    return null;
};

const renderMarkdownNodeChildren = (
    tag: string,
    node: any,
    children: React.ReactNode,
    ctx: AnnotatedMarkdownContextValue | null
): React.ReactNode => {
    if (!ctx || ((!ctx.query || !ctx.query.trim()) && ctx.rules.length === 0)) {
        return children;
    }
    const nodeKey = getAnnotatedMarkdownNodeKey(node, tag);
    if (nodeKey) {
        const previouslyClaimed = ctx.claimedByNode.get(nodeKey);
        if (previouslyClaimed) {
            const localSeen = new Set<string>();
            ctx.seenKeys.forEach((key) => {
                if (!previouslyClaimed.has(key)) {
                    localSeen.add(key);
                }
            });
            return renderAnnotatedProseChildren(children, ctx.query, ctx.rules, localSeen, ctx.allowedKeys);
        }
        const localSeen = new Set<string>(ctx.seenKeys);
        const rendered = renderAnnotatedProseChildren(children, ctx.query, ctx.rules, localSeen, ctx.allowedKeys);
        const newlyClaimed = new Set<string>();
        localSeen.forEach((key) => {
            if (!ctx.seenKeys.has(key)) {
                newlyClaimed.add(key);
                ctx.seenKeys.add(key);
            }
        });
        ctx.claimedByNode.set(nodeKey, newlyClaimed);
        return rendered;
    }
    return renderAnnotatedProseChildren(children, ctx.query, ctx.rules, ctx.seenKeys, ctx.allowedKeys);
};

const AnnotatedBioP = ({ node, children, ...props }: any) => {
    const ctx = React.useContext(AnnotatedMarkdownContext);
    return <p className="mb-4" {...props}>{renderMarkdownNodeChildren('p', node, children, ctx)}</p>;
};
const AnnotatedBioStrong = ({ node, children, ...props }: any) => {
    const ctx = React.useContext(AnnotatedMarkdownContext);
    return <strong className="font-semibold text-white" {...props}>{renderMarkdownNodeChildren('strong', node, children, ctx)}</strong>;
};
const AnnotatedBioLi = ({ node, children, ...props }: any) => {
    const ctx = React.useContext(AnnotatedMarkdownContext);
    return <li className="marker:text-primary" {...props}>{renderMarkdownNodeChildren('li', node, children, ctx)}</li>;
};
const ANNOTATED_BIO_MARKDOWN_COMPONENTS = {
    p: AnnotatedBioP,
    strong: AnnotatedBioStrong,
    li: AnnotatedBioLi,
};

const AnnotatedZineP = ({ node, children, ...props }: any) => {
    const ctx = React.useContext(AnnotatedMarkdownContext);
    return <p className="mb-6" {...props}>{renderMarkdownNodeChildren('p', node, children, ctx)}</p>;
};
const AnnotatedZineStrong = ({ node, children, ...props }: any) => {
    const ctx = React.useContext(AnnotatedMarkdownContext);
    return <strong className="font-semibold text-white" {...props}>{renderMarkdownNodeChildren('strong', node, children, ctx)}</strong>;
};
const AnnotatedZineUl = ({ node, ...props }: any) => (
    <ul className="list-disc pl-5 mb-6 space-y-2" {...props} />
);
const AnnotatedZineLi = ({ node, children, ...props }: any) => {
    const ctx = React.useContext(AnnotatedMarkdownContext);
    return <li className="marker:text-primary" {...props}>{renderMarkdownNodeChildren('li', node, children, ctx)}</li>;
};
const ANNOTATED_ZINE_MARKDOWN_COMPONENTS = {
    p: AnnotatedZineP,
    strong: AnnotatedZineStrong,
    ul: AnnotatedZineUl,
    li: AnnotatedZineLi,
};

export const isNodeInPopulatedScene = (node: Node, scene: ProjectScene): boolean => {
    const sceneNodes = scene?.graphData?.nodes || [];
    if (sceneNodes.length === 0) return false;

    const targetCanon = stripSceneNamespace(node.canonicalId || node.id).toLowerCase();
    const targetNorm = normalizeCanonicalEntityId(targetCanon);
    const targetLabel = (node.label || '').toLowerCase().trim();
    const isLabel = node.type === 'label';

    return sceneNodes.some(sn => {
        const snCanon = stripSceneNamespace(sn.canonicalId || sn.id).toLowerCase();
        const snNorm = normalizeCanonicalEntityId(snCanon);
        const snLabel = (sn.label || '').toLowerCase().trim();

        if (snCanon === targetCanon || (targetNorm && snNorm === targetNorm)) return true;
        if (targetLabel && snLabel && targetLabel === snLabel) return true;
        if (isLabel && sn.type === 'label') {
            return normalizeLabelId(sn.label || snCanon) === normalizeLabelId(node.label || targetCanon);
        }
        return false;
    });
};

export const getArtistDisplayName = (details: any, node: any): string => {
    if (node?.type === 'label') {
        const raw = (node?.label && typeof node.label === 'string' && node.label.trim())
            ? node.label.trim()
            : (node?.id || '');
        return cleanLabelDisplayName(raw);
    }
    if (details?.details?.artist && typeof details.details.artist === 'string' && details.details.artist.trim()) {
        return cleanArtistDisplayName(details.details.artist.trim());
    }
    if (node?.label && typeof node.label === 'string' && node.label.trim()) {
        return cleanArtistDisplayName(node.label.trim());
    }
    return cleanArtistDisplayName(node?.id || '');
};

const INVALID_GENRE_SENTINELS = new Set([
    'unknown',
    'unknown genre',
    'not listed',
    'various',
    'various genres',
    'n/a',
    'na',
    'none',
    'not available',
    'null',
    'undefined',
    'tbd',
    '-',
    '—',
]);

/**
 * Extracts the primary genre from a potentially compound or sentinel string
 * for search disambiguation, preserving natural casing.
 */
export const extractSearchGenre = (rawGenre?: string | null): string => {
    if (!rawGenre || typeof rawGenre !== 'string') return '';
    const trimmed = rawGenre.trim();
    if (!trimmed || INVALID_GENRE_SENTINELS.has(trimmed.toLowerCase())) {
        return '';
    }
    const primary = trimmed.split(/[/,;|]/)[0]?.trim() || '';
    if (!primary || INVALID_GENRE_SENTINELS.has(primary.toLowerCase())) {
        return '';
    }
    return primary;
};

/**
 * Builds a deterministic YouTube search URL enriched with the artist's primary genre
 * when available for better disambiguation of lesser-known or single-word artists.
 */
export const buildYoutubeSearchUrl = (artistDisplay: string, rawGenre?: string | null): string => {
    const cleanArtist = artistDisplay.trim();
    const genre = extractSearchGenre(rawGenre);
    const baseUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(cleanArtist)}+official+music+video`;
    return genre ? `${baseUrl}+${encodeURIComponent(genre)}` : baseUrl;
};

export interface BlockArtistChip {
    name: string;
    genre: string;
    canonicalId: string;
    entityType: 'artist' | 'label';
}

/**
 * Builds a deterministic Google Images search URL using modern udm=2 parameter,
 * disambiguating artists with "band" and record labels with "record label".
 */
export const buildGoogleImagesSearchUrl = (
    entityName: string,
    rawGenre?: string | null,
    entityType: 'artist' | 'label' = 'artist'
): string => {
    const cleanEntity = entityName.trim();
    const genre = extractSearchGenre(rawGenre);
    const qualifier = entityType === 'label' ? 'record label' : 'band';
    const query = `${cleanEntity} ${qualifier} ${genre}`.replace(/\s+/g, ' ').trim();
    return `https://www.google.com/search?udm=2&q=${encodeURIComponent(query)}`;
};

const isLikelyLabelDetails = (d?: NodeDetails | null): boolean => {
    if (!d || typeof d !== 'object') return false;
    const raw = d as Record<string, any>;
    if (raw.type === 'label' || raw.entityType === 'label') return true;
    const hasArtistMarkers = Boolean(
        raw.sonicDna ||
        (typeof raw.details?.style === 'string' && raw.details.style.trim().length > 0)
    );
    return !hasArtistMarkers && raw.imageUrl === null;
};

/**
 * Extracts 1-3 artist or record label entities for a specific editorial markdown block.
 * Bolded entities (**Entity**) are matched case-insensitively against artist and label nodes
 * (while strictly excluding genres, countries, founded years, and other non-entity metadata).
 * When slotIndex === 0 (Block 1), the section's Root Artist(s) are anchored first in the chip list.
 */
export const extractBlockArtistChips = (
    blockMarkdown: string,
    artistNodes: Node[],
    detailsCache: Map<string, NodeDetails>,
    priorityArtistNames?: string[]
): BlockArtistChip[] => {
    const validArtistNodes = (artistNodes || []).filter((n) => n && n.type === 'artist');
    const validLabelNodes = (artistNodes || []).filter((n) => n && n.type === 'label');
    const excludedMetadataNodes = (artistNodes || []).filter(
        (n) => n && n.type !== 'artist' && n.type !== 'label'
    );

    const resolveEntityMatch = (
        rawName: string
    ): { displayName: string; genre: string; canonicalId: string; entityType: 'artist' | 'label' } | null => {
        const trimmed = (rawName || '').trim();
        if (!trimmed) return null;
        const norm = normalizeArtistId(trimmed).toLowerCase();
        const labelNorm = normalizeLabelId(trimmed).toLowerCase();
        const strippedNorm = stripCountrySlug(norm).toLowerCase();

        // 1) Match against valid artist nodes
        const matchedArtistNode = validArtistNodes.find((n) => {
            const nodeLabelNorm = normalizeArtistId(n.label || '').toLowerCase();
            const nodeCanonRaw = stripSceneNamespace(n.canonicalId || n.id || '');
            const nodeCanonNorm = normalizeArtistId(nodeCanonRaw).toLowerCase();
            const nodeCanonStripped = stripCountrySlug(nodeCanonNorm).toLowerCase();
            return (
                nodeLabelNorm === norm ||
                nodeCanonNorm === norm ||
                nodeCanonStripped === strippedNorm ||
                nodeLabelNorm === strippedNorm
            );
        });

        // 2) Match against valid record label nodes
        const matchedLabelNode = !matchedArtistNode
            ? validLabelNodes.find((n) => {
                  const nodeLabelNorm = normalizeArtistId(n.label || '').toLowerCase();
                  const nodeCanonRaw = stripSceneNamespace(n.canonicalId || n.id || '');
                  const nodeCanonNorm = normalizeArtistId(nodeCanonRaw).toLowerCase();
                  const nodeLblId = normalizeLabelId(n.label || '').toLowerCase();
                  const nodeCanonLblId = normalizeLabelId(nodeCanonRaw).toLowerCase();
                  return (
                      nodeLabelNorm === norm ||
                      nodeCanonNorm === norm ||
                      Boolean(labelNorm && (nodeLblId === labelNorm || nodeCanonLblId === labelNorm))
                  );
              })
            : undefined;

        // 3) Check if this matches an excluded metadata node (e.g., genre, country, founded)
        if (!matchedArtistNode && !matchedLabelNode) {
            const isExcludedMeta = excludedMetadataNodes.some((n) => {
                const nodeLabelNorm = normalizeArtistId(n.label || '').toLowerCase();
                const nodeCanonRaw = stripSceneNamespace(n.canonicalId || n.id || '');
                const nodeCanonNorm = normalizeArtistId(nodeCanonRaw).toLowerCase();
                return nodeLabelNorm === norm || nodeCanonNorm === norm;
            });
            if (isExcludedMeta) {
                return null;
            }
        }

        // When graph nodes are supplied, require a real artist or label node match
        // so genres or arbitrary bolded prose can never leak in as chips.
        if (!matchedArtistNode && !matchedLabelNode && (validArtistNodes.length > 0 || validLabelNodes.length > 0)) {
            return null;
        }

        const matchedNode = matchedArtistNode || matchedLabelNode;

        // DetailsCache lookup
        let details: NodeDetails | undefined;
        const lookupKeys = [
            matchedNode?.id,
            matchedNode?.id?.toLowerCase(),
            matchedNode?.canonicalId,
            matchedNode ? stripSceneNamespace(matchedNode.canonicalId || matchedNode.id) : undefined,
            norm,
            strippedNorm,
            labelNorm,
        ].filter(Boolean) as string[];

        for (const k of lookupKeys) {
            if (detailsCache.has(k)) {
                details = detailsCache.get(k);
                break;
            }
        }

        if (!matchedNode && !details) {
            return null;
        }

        const entityType: 'artist' | 'label' = matchedArtistNode
            ? 'artist'
            : matchedLabelNode
                ? 'label'
                : isLikelyLabelDetails(details)
                    ? 'label'
                    : 'artist';

        if (entityType === 'label') {
            const canonId = matchedLabelNode
                ? stripSceneNamespace(matchedLabelNode.canonicalId || matchedLabelNode.id)
                : labelNorm || norm;
            const rawDisplay = matchedLabelNode?.label || details?.details?.artist || trimmed;
            const displayName = cleanLabelDisplayName(rawDisplay, validLabelNodes) || rawDisplay;
            const rawGenre = details?.details?.genre || (matchedLabelNode as any)?.genre || '';
            const genre = extractSearchGenre(rawGenre);
            return {
                displayName,
                genre,
                canonicalId: canonId || labelNorm || norm,
                entityType: 'label',
            };
        }

        const canonId = matchedArtistNode
            ? stripSceneNamespace(matchedArtistNode.canonicalId || matchedArtistNode.id)
            : strippedNorm || norm;
        const displayName = cleanArtistDisplayName(
            details?.details?.artist || matchedArtistNode?.label || titleCaseArtistId(strippedNorm || norm),
            validArtistNodes
        );
        const rawGenre = details?.details?.genre || (matchedArtistNode as any)?.genre || '';
        const genre = extractSearchGenre(rawGenre);

        return {
            displayName,
            genre,
            canonicalId: canonId,
            entityType: 'artist',
        };
    };

    const chips: BlockArtistChip[] = [];
    const seenKeys = new Set<string>();

    const addChip = (resolved: { displayName: string; genre: string; canonicalId: string; entityType: 'artist' | 'label' }) => {
        const idKey = normalizeArtistId(resolved.canonicalId || resolved.displayName).toLowerCase();
        const dedupKey = `${resolved.entityType}::${idKey}`;
        if (!idKey || seenKeys.has(dedupKey)) return false;
        seenKeys.add(dedupKey);
        chips.push({
            name: resolved.displayName,
            genre: resolved.genre,
            canonicalId: resolved.canonicalId || idKey,
            entityType: resolved.entityType,
        });
        return true;
    };

    // 1) Priority Artist Anchors (e.g. Root Artist in Block 1)
    if (priorityArtistNames && priorityArtistNames.length > 0) {
        for (const pName of priorityArtistNames) {
            if (chips.length >= 3) break;
            const resolved = resolveEntityMatch(pName);
            if (resolved) {
                addChip(resolved);
            } else {
                const normP = normalizeArtistId(pName).toLowerCase();
                const nonArtistMatch = (artistNodes || []).find((n) => {
                    if (!n || n.type === 'artist') return false;
                    return normalizeArtistId(n.label || '').toLowerCase() === normP;
                });
                if (!nonArtistMatch) {
                    const cleanP = cleanArtistDisplayName(pName, validArtistNodes);
                    addChip({
                        displayName: cleanP,
                        genre: '',
                        canonicalId: normP,
                        entityType: 'artist',
                    });
                }
            }
        }
    }

    // 2) Extract bolded entities from blockMarkdown: **Entity**
    if (blockMarkdown && chips.length < 3) {
        const boldRegex = /\*\*([^*]+)\*\*/g;
        let match: RegExpExecArray | null;
        while ((match = boldRegex.exec(blockMarkdown)) !== null) {
            if (chips.length >= 3) break;
            const entityText = match[1]?.trim();
            if (!entityText) continue;

            const resolved = resolveEntityMatch(entityText);
            if (resolved) {
                addChip(resolved);
            }
        }
    }

    return chips.slice(0, 3);
};


declare global {
    interface Window {
        SpeechRecognition: any;
        webkitSpeechRecognition: any;
        YT: any;
        onYouTubeIframeAPIReady: (() => void) | undefined;
    }
}

// --- Sub-component: Shared Empty State ---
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

// --- Helper: Highlighted Text ---
export const HighlightedText: React.FC<{ text: string; query?: string }> = ({ text, query }) => {
    if (!query || !query.trim()) return <>{text}</>;

    const parts = text.split(new RegExp(`(${escapeMarkerRegex(query)})`, 'gi'));
    return (
        <>
            {parts.map((part, index) =>
                part.toLowerCase() === query.toLowerCase() ? (
                    <span key={index} className="bg-primary text-brand-black font-bold px-0.5 rounded-sm">
                        {part}
                    </span>
                ) : (
                    <span key={index}>{part}</span>
                )
            )}
        </>
    );
};

export const renderWithHighlights = (children: React.ReactNode, query?: string): React.ReactNode => {
    if (!query || !query.trim()) return children;

    return React.Children.map(children, child => {
        if (typeof child === 'string') {
            return <HighlightedText text={child} query={query} />;
        }
        return child;
    });
};

const renderAnnotatedTextString = (
    text: string,
    query: string | undefined,
    rules: readonly MarkerProseRule[],
    seenKeys: Set<string>,
    allowedKeys: ReadonlySet<string> | undefined,
    keyPrefix: string
): React.ReactNode => {
    if (!text) return text;

    if (query && query.trim()) {
        const qLower = query.toLowerCase();
        const parts = text.split(new RegExp(`(${escapeMarkerRegex(query)})`, 'gi'));
        return parts.map((part, partIdx) => {
            if (!part) return null;
            if (part.toLowerCase() === qLower) {
                return (
                    <span key={`${keyPrefix}-q-${partIdx}`} className="bg-primary text-brand-black font-bold px-0.5 rounded-sm">
                        {part}
                    </span>
                );
            }
            if (rules.length === 0) {
                return <React.Fragment key={`${keyPrefix}-t-${partIdx}`}>{part}</React.Fragment>;
            }
            const segs = annotateTextWithMarkers(part, rules, seenKeys, { allowedKeys });
            return (
                <React.Fragment key={`${keyPrefix}-t-${partIdx}`}>
                    {segs.map((seg, segIdx) =>
                        seg.markers.length > 0 ? (
                            <MarkerUnderline
                                key={`${keyPrefix}-m-${partIdx}-${segIdx}`}
                                seedText={seg.text}
                                markers={seg.markers}
                            >
                                {seg.text}
                            </MarkerUnderline>
                        ) : (
                            <React.Fragment key={`${keyPrefix}-p-${partIdx}-${segIdx}`}>
                                {seg.text}
                            </React.Fragment>
                        )
                    )}
                </React.Fragment>
            );
        });
    }

    if (rules.length === 0) return text;
    const segs = annotateTextWithMarkers(text, rules, seenKeys, { allowedKeys });
    return segs.map((seg, segIdx) =>
        seg.markers.length > 0 ? (
            <MarkerUnderline
                key={`${keyPrefix}-m-${segIdx}`}
                seedText={seg.text}
                markers={seg.markers}
            >
                {seg.text}
            </MarkerUnderline>
        ) : (
            <React.Fragment key={`${keyPrefix}-p-${segIdx}`}>
                {seg.text}
            </React.Fragment>
        )
    );
};

const renderAnnotatedProseChildren = (
    children: React.ReactNode,
    query: string | undefined,
    rules: readonly MarkerProseRule[],
    seenKeys: Set<string>,
    allowedKeys?: ReadonlySet<string>
): React.ReactNode => {
    if ((!query || !query.trim()) && rules.length === 0) return children;
    return React.Children.map(children, (child, childIdx) => {
        if (typeof child === 'string') {
            return renderAnnotatedTextString(
                child,
                query,
                rules,
                seenKeys,
                allowedKeys,
                `c-${childIdx}`
            );
        }
        return child;
    });
};

// --- Sub-component: Single Detail Card ---
interface NodeDetailsCardProps {
    node: Node;
    details: NodeDetails | null;
    isLoading: boolean;
    isGlobalLoading: boolean;
    graphData: GraphData;
    libraryArtists: string[];
    seedArtists: string[];
    onAddArtist: (artistName: string) => void;
    isSmallScreen: boolean;
    onTogglePin?: () => void;
    onTogglePinById?: (nodeId: string) => void;
    onReorderPinById?: (nodeId: string, targetIndex: number) => void;
    totalPinnedCount?: number;
    isPinned: boolean;
    pinSequence?: number;
    onNodeClick: (node: Node | null, forceActionState?: boolean) => void;

    onNavigate: (view: View) => void;
    chatHistory: ChatMessage[];
    onSendMessage?: (message: string) => void;
    onSendMessageById?: (nodeId: string, message: string) => void;
    isChatLoading: boolean;
    chatMode: 'instant' | 'live';
    onChatModeChange?: (mode: 'instant' | 'live') => void;
    onChatModeChangeById?: (nodeId: string, mode: 'instant' | 'live') => void;
    liveMessageCount: number;
    hasActiveDeepWebSession?: boolean;
    onDeleteMessage?: (index: number) => void;
    onDeleteMessageById?: (nodeId: string, index: number) => void;
    onClearChat?: () => void;
    onClearChatById?: (nodeId: string) => void;
    isFullScreenMode?: boolean;
    isHero?: boolean;
    onAddToStack: (node: Node) => void;
    onToggleMagazineView?: () => void;
    searchQuery?: string;
    isGuest?: boolean;
    user?: any;
    onAuthRequest?: () => void;
    userTaste?: UserTaste;
    isAdmin?: boolean;
    onUpdateTasteProfile?: (taste: UserTaste) => Promise<void>;
    onShowToast?: (message: string) => void;
    onOpenTasteModal?: () => void;
    isActive?: boolean;
    onStashArtist?: (artistName: string) => void;
    onOpenStackDrawer?: () => void;
    isStaticMockup?: boolean;
    scenes?: ProjectScene[];
    detailsCache?: Map<string, NodeDetails>;
    activeSceneId?: string;
    crossSceneLinks?: CrossSceneLink[];
    overarchingRationale?: string;
    selectedGravityRootId?: string | null;
    onSelectGravityRootByArtist?: (artistCanonicalId: string, rootCanonicalId: string | null) => void;
    nodeByIdMap?: Map<string, Node>;
    libraryArtistSet?: Set<string>;
    artistGraphNodes?: Node[];
    gravityTargetRootsCache?: Map<string, RankedGravityTargetRoot[]>;
    dimmedSceneIds?: string[];
    dimmedDuplicateNodeIds?: Set<string>;
    activeFilters?: Record<string, boolean>;
    gravityRootOverrides?: Record<string, string>;
    onSelectGravityRootOverride?: (artistCanonicalId: string, rootCanonicalId: string | null) => void;
    isEditingZine?: boolean;
    zineSpotlightMarkerId?: string | null;
    boardSharedMembersIndex?: BoardSharedMembersIndex;
    onSwapArtistArtwork?: (
        nodeId: string,
        canonicalId: string,
        selection: { imageUrl: string; heroItunesCollectionId: number } | null
    ) => void;
    entityNote?: EntityNoteValue;
    isStickyNoteOpen?: boolean;
    stickyNoteAnchor?: 'icon' | 'inline';
    onToggleStickyNote?: (anchor?: 'icon' | 'inline') => void;
    onCloseStickyNote?: () => void;
    onSaveEntityNote?: (text: string | null, color?: StickyNoteColorKey) => void;
    pendingZineSectionAnchor?: { sceneKey: string; timestamp: number } | null;
    onClearPendingZineSectionAnchor?: () => void;
}

const parseTourDates = (text: string): { isTouring: boolean; dates: string[] } => {
    const cleaned = text.trim();
    if (!cleaned) {
        return { isTouring: false, dates: [] };
    }
    const lower = cleaned.toLowerCase();
    if (
        lower.includes("no active tour dates found") ||
        lower.includes("not touring") ||
        lower.includes("no upcoming events") ||
        lower.includes("no tour dates")
    ) {
        return { isTouring: false, dates: [] };
    }

    const lines = cleaned.split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .map(line => {
            let processed = line.replace(/^[•\-\*\d\.\s\u2022\u2013\u2014]+/, '').trim();
            processed = processed.replace(/\s*[\-\u2013\u2014]\s*/, ' — ');
            return processed;
        })
        .filter(line => line.length > 0 && line.includes('—'));

    if (lines.length === 0) {
        return { isTouring: false, dates: [] };
    }

    return { isTouring: true, dates: lines };
};

const isTourCacheStale = (tourCachedAtString: string | undefined): boolean => {
    if (!tourCachedAtString) return true;
    const cachedDate = new Date(tourCachedAtString);
    if (isNaN(cachedDate.getTime())) return true;

    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    return (Date.now() - cachedDate.getTime()) >= sevenDaysMs;
};

interface EntityKickerProps {
    variant: 'deepcuts' | 'zine';
    sceneLabels: string[];
    isLabelNode: boolean;
    isSeedArtist: boolean;
    isLibraryArtist: boolean;
}

const EntityKicker: React.FC<EntityKickerProps> = ({
    variant,
    sceneLabels,
    isLabelNode,
    isSeedArtist,
    isLibraryArtist,
}) => {
    const textItems: string[] = [...sceneLabels];
    if (isLabelNode) {
        textItems.push('LABEL');
    }
    const hasTextItems = textItems.length > 0;
    const hasMicroPills = isSeedArtist || isLibraryArtist;

    const microPills = hasMicroPills ? (
        <span className="inline-flex items-center gap-1.5 shrink-0">
            {isSeedArtist && (
                <Pill
                    tone="primary"
                    variant="outlined"
                    size="xs"
                    className="shrink-0 zine-print-pill-root print:bg-transparent print:text-amber-900 print:border-amber-800/60"
                >
                    ROOT
                </Pill>
            )}
            {isLibraryArtist && (
                <Pill
                    tone="success"
                    variant="outlined"
                    size="xs"
                    className="shrink-0 zine-print-pill-library print:bg-transparent print:text-emerald-900 print:border-emerald-800/60"
                >
                    LIBRARY
                </Pill>
            )}
        </span>
    ) : null;

    if (variant === 'zine') {
        const isEmpty = !hasTextItems && !hasMicroPills;
        const fullTextTitle = hasTextItems ? textItems.join(' | ') : undefined;
        return (
            <div
                data-testid="zine-expanded-pills"
                aria-hidden={isEmpty ? true : undefined}
                className={`flex items-center gap-2 h-5 min-w-0 overflow-hidden mt-1.5 print:h-auto print:overflow-visible print:flex-wrap ${isEmpty ? 'print:hidden' : ''}`}
            >
                {hasTextItems && (
                    <span
                        title={fullTextTitle}
                        className="inline-flex items-center gap-2 min-w-0 overflow-hidden text-[11px] font-mono uppercase tracking-[0.16em] text-zinc-400 print:overflow-visible print:flex-wrap"
                    >
                        {textItems.map((label, idx) => (
                            <React.Fragment key={`${label}-${idx}`}>
                                {idx > 0 && <HairlineDivider className="border-zinc-700" />}
                                <span className={`truncate whitespace-nowrap print:whitespace-normal print:overflow-visible print:text-clip ${idx === textItems.length - 1 ? 'min-w-0' : 'shrink min-w-0'}`}>
                                    {label}
                                </span>
                            </React.Fragment>
                        ))}
                    </span>
                )}
                {microPills}
            </div>
        );
    }

    if (!hasTextItems && !hasMicroPills) return null;

    return (
        <div
            data-testid="deep-cuts-meta-line"
            className="px-4 pt-1 pb-3.5 flex-shrink-0 min-w-0"
        >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 min-w-0">
                {hasTextItems && (
                    <HairlineRow
                        wrap
                        dividerClassName="border-zinc-700"
                        className="text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                        items={textItems.map((label, idx) => (
                            <span key={`${label}-${idx}`} className="whitespace-nowrap">
                                {label}
                            </span>
                        ))}
                    />
                )}
                {microPills}
            </div>
        </div>
    );
};

const NodeDetailsCardInner: React.FC<NodeDetailsCardProps> = ({
    node, details, isLoading, isGlobalLoading, graphData, libraryArtists, seedArtists, onAddArtist, isSmallScreen,
    onTogglePin, onTogglePinById, onReorderPinById, totalPinnedCount, isPinned, pinSequence, onNodeClick, onNavigate,
    chatHistory, onSendMessage, onSendMessageById, isChatLoading, chatMode, onChatModeChange, onChatModeChangeById, liveMessageCount, hasActiveDeepWebSession = false, onDeleteMessage, onDeleteMessageById, onClearChat, onClearChatById, isFullScreenMode = false, isHero = false, onAddToStack, onToggleMagazineView, searchQuery, isGuest = false, onAuthRequest, user, userTaste, isAdmin = false,
    onUpdateTasteProfile, onShowToast, onOpenTasteModal, isActive = true, onStashArtist, onOpenStackDrawer,
    isStaticMockup = false, scenes, detailsCache, activeSceneId, crossSceneLinks,
    selectedGravityRootId, onSelectGravityRootByArtist,
    nodeByIdMap, libraryArtistSet: sharedLibraryArtistSet, artistGraphNodes, gravityTargetRootsCache,
    dimmedSceneIds, dimmedDuplicateNodeIds, activeFilters,
    isEditingZine = false, zineSpotlightMarkerId = null, boardSharedMembersIndex: propSharedMembersIndex, onSwapArtistArtwork,
    entityNote = '', isStickyNoteOpen = false, stickyNoteAnchor = 'icon', onToggleStickyNote, onCloseStickyNote, onSaveEntityNote
}) => {
    const [soloMarkerId, setSoloMarkerId] = useState<string | null>(null);
    const [inkPopoverState, setInkPopoverState] = useState<MarkerInkActivatePayload | null>(null);
    const stickyNoteBtnRef = useRef<HTMLButtonElement | null>(null);
    const inlineNoteTriggerRef = useRef<HTMLButtonElement | null>(null);
    const resolvedEntityNote = resolveEntityNote(entityNote);
    const cleanEntityNote = resolvedEntityNote?.text || '';
    const entityNoteColorKey: StickyNoteColorKey = resolvedEntityNote?.color ?? DEFAULT_STICKY_NOTE_COLOR;
    const entityNoteToken = resolveStickyNoteColor(entityNoteColorKey);
    const hasEntityNote = cleanEntityNote.length > 0;
    const nodeCanonicalKey = stripSceneNamespace(node.canonicalId || node.id);
    const useInlineStickyNoteAnchor = stickyNoteAnchor === 'inline' && !isGuest && hasEntityNote;
    const handleAddToTaste = async (node: Node, details: NodeDetails) => {
        if (!user) {
            onAuthRequest?.();
            return;
        }
        if (!onUpdateTasteProfile) return;
        const currentTaste = userTaste || [];

        if (currentTaste.length >= 5) {
            if (onShowToast) {
                onShowToast("Maximum 5 markers reached");
            }
            if (onOpenTasteModal) {
                onOpenTasteModal();
            }
            return;
        }

        const profileName = getArtistDisplayName(details, node);
        const rawGenreStr = details?.details?.genre || '';
        const genreArray = rawGenreStr.split(',').map(s => s.trim()).filter(Boolean);
        const genre = genreArray.length > 0 ? genreArray[0] : '';
        let style = details?.details?.style || (details as any)?.style || '';

        if (!style) {
            if (genreArray.length > 1) {
                style = genreArray[1];
            } else if (genreArray.length === 1 && details.summary) {
                const keywords = ["melodic", "post", "experimental", "heavy", "progressive", "raw", "ambient", "pop"];
                const summaryLower = details.summary.toLowerCase();
                for (const keyword of keywords) {
                    if (summaryLower.includes(keyword)) {
                        style = keyword.charAt(0).toUpperCase() + keyword.slice(1);
                        break;
                    }
                }
            }
        }

        const rawOrigin = details?.details?.origin || '';
        const parsedOrigin = parseCanonicalOrigin(rawOrigin);
        const origin = parsedOrigin.city || parsedOrigin.countryName || rawOrigin.trim();
        const foundedStr = details?.details?.founded;
        const foundedMatch = foundedStr ? foundedStr.match(/\d{4}/) : null;
        const parsedYear = foundedMatch ? parseInt(foundedMatch[0], 10) : null;
        const { eraMin, eraMax } = computeDefaultMarkerEraWindow(parsedYear);

        const newProfile: TasteProfile = {
            id: crypto.randomUUID(),
            name: profileName || `Marker ${currentTaste.length + 1}`,
            color: MODAL_PROFILE_COLORS[currentTaste.length % MODAL_PROFILE_COLORS.length].name,
            isActive: true,
            favoriteLabel: (associatedLabels ? associatedLabels.split(',')[0].trim() : '') || '',
            favoriteGenre: genre,
            style: style,
            favoriteOrigin: origin,
            eraMin,
            eraMax,
            keywords: '',
        };

        const updatedTaste = [...currentTaste, newProfile];
        await onUpdateTasteProfile(updatedTaste);
        onShowToast?.(`Marker added for ${newProfile.name}`);
    };

    const isLocked = useMemo(() => {
        return !!(details && details.summary && details.summary.trim().length > 5 && !details._isSentinel);
    }, [details]);

    const isArtistNode = node.type === 'artist';
    const isLabelNode = node.type === 'label';
    const gravityArtistCanonicalId = normalizeGravityEntityId(node.canonicalId || node.id);
    const handleCardGravityRootSelect = useCallback((rootCanonicalId: string | null) => {
        if (!gravityArtistCanonicalId) return;
        onSelectGravityRootByArtist?.(gravityArtistCanonicalId, rootCanonicalId);
    }, [onSelectGravityRootByArtist, gravityArtistCanonicalId]);

    const sentinelRef = useRef<HTMLDivElement>(null);
    const panelScrollRef = useRef<HTMLDivElement>(null);
    // Zine mode action icons ref for sentinel positioning
    const actionIconsRef = useRef<HTMLDivElement>(null);
    // Unified Deep Cuts sticky header refs for rest-height measurement
    const stickyHeaderRef = useRef<HTMLDivElement>(null);
    const restHeaderHeightRef = useRef<number>(0);

    // Reset Zine sticky pill state when entering Zine mode
    useEffect(() => {
        if (isFullScreenMode) {
            setIsZineHeaderStuck(false);
        }
    }, [isFullScreenMode]);

    // Deep Cuts cards always open cleanly at scrollTop = 0 with full unwrapped title
    useEffect(() => {
        if (isStaticMockup || isFullScreenMode) return;
        setIsDeepCutsScrolled(false);
        setCompactMarginReserve(0);
        if (panelScrollRef.current) {
            panelScrollRef.current.scrollTop = 0;
        }
    }, [node.id, isFullScreenMode, isStaticMockup]);

    useEffect(() => {
        if (!isFullScreenMode || !sentinelRef.current) return;
        const scrollContainer = sentinelRef.current.closest('.overflow-y-auto') || window;
        let lastStuck = false;
        let frameId = 0;
        let timeoutId: NodeJS.Timeout;

        const checkStuck = () => {
            if (!sentinelRef.current) return;
            const rect = sentinelRef.current.getBoundingClientRect();

            let boundaryTop = 0;
            if (scrollContainer instanceof Element) {
                boundaryTop = scrollContainer.getBoundingClientRect().top;
            }

            // 20px hysteresis deadband prevents scroll-edge oscillation on desktop & mobile
            const nextStuck = lastStuck
                ? rect.top < boundaryTop + 24
                : rect.top <= boundaryTop + 4;

            if (nextStuck !== lastStuck) {
                lastStuck = nextStuck;
                setIsZineHeaderStuck(nextStuck);
            }
        };

        const onScroll = () => {
            cancelAnimationFrame(frameId);
            frameId = requestAnimationFrame(checkStuck);
        };

        // Initial check with slight delay for layout to settle
        timeoutId = setTimeout(checkStuck, 50);

        scrollContainer.addEventListener('scroll', onScroll, { passive: true });
        window.addEventListener('resize', onScroll, { passive: true });

        return () => {
            scrollContainer.removeEventListener('scroll', onScroll);
            window.removeEventListener('resize', onScroll);
            cancelAnimationFrame(frameId);
            clearTimeout(timeoutId);
        };
    }, [isFullScreenMode]);
    const [chatInput, setChatInput] = useState('');

    const [clickedChips, setClickedChips] = useState<Set<string>>(new Set());
    const [isConnectionMenuOpen, setIsConnectionMenuOpen] = useState(false);
    const [connectionMenuFlipUp, setConnectionMenuFlipUp] = useState(false);
    const connectionMenuRef = useRef<HTMLDivElement>(null);
    const [isCatalogOpen, setIsCatalogOpen] = useState(!isFullScreenMode);
    const [isConnectionsOpen, setIsConnectionsOpen] = useState(!isFullScreenMode);
    const [isDiscographyExpanded, setIsDiscographyExpanded] = useState(false);
    const [isMembersExpanded, setIsMembersExpanded] = useState(false);

    useEffect(() => {
        setIsCatalogOpen(!isFullScreenMode);
        setIsConnectionsOpen(!isFullScreenMode);
    }, [isFullScreenMode]);

    useEffect(() => {
        setIsDiscographyExpanded(false);
        setIsMembersExpanded(false);
    }, [node.id, isFullScreenMode]);

    useEffect(() => {
        setClickedChips(new Set());
        setIsConnectionMenuOpen(false);
    }, [node.id]);

    useEffect(() => {
        setIsConnectionMenuOpen(false);
    }, [chatMode, isConnectionsOpen]);

    useEffect(() => {
        if (!isConnectionMenuOpen) return;
        const handleOutsideClick = (event: MouseEvent) => {
            if (connectionMenuRef.current && !connectionMenuRef.current.contains(event.target as globalThis.Node)) {
                setIsConnectionMenuOpen(false);
            }
        };
        const handleEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setIsConnectionMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleEscape);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleEscape);
        };
    }, [isConnectionMenuOpen]);

    useEffect(() => {
        if (!isFullScreenMode && !isActive) {
            setIsDiscographyExpanded(false);
            setIsMembersExpanded(false);
        }
    }, [isActive, isFullScreenMode]);
    // Reset solo focus and ink popover when navigating to a different card.
    useEffect(() => {
        setSoloMarkerId(null);
        setInkPopoverState(null);
    }, [node.id]);

    // Clear solo focus if the soloed Marker is deactivated or removed in userTaste.
    useEffect(() => {
        if (!soloMarkerId) return;
        const stillActive = (userTaste || []).some((p) => p && p.isActive && p.id === soloMarkerId);
        if (!stillActive) {
            setSoloMarkerId(null);
            setInkPopoverState(null);
        }
    }, [userTaste, soloMarkerId]);

    const handleCardMarkerInkActivate = useCallback(
        (payload: MarkerInkActivatePayload) => {
            onCloseStickyNote?.();
            if (payload.markers.length === 1) {
                const targetId = payload.markers[0].id;
                if (soloMarkerId === targetId) {
                    setSoloMarkerId(null);
                    setInkPopoverState(null);
                } else {
                    setSoloMarkerId(targetId);
                    setInkPopoverState(payload);
                }
                return;
            }
            setInkPopoverState((prev) =>
                prev && prev.anchorEl === payload.anchorEl ? null : payload
            );
        },
        [soloMarkerId, onCloseStickyNote]
    );

    const handleCardSelectMarker = useCallback((markerId: string) => {
        setSoloMarkerId((prev) => (prev === markerId ? null : markerId));
    }, []);

    const handleCardClearSolo = useCallback(() => {
        setSoloMarkerId(null);
        setInkPopoverState(null);
    }, []);

    const handleCardClosePopover = useCallback(() => {
        setInkPopoverState(null);
    }, []);

    // Mobile-scroll-safe dismissal for Deep Cuts single-card solo focus + popover.
    useMarkerSoloDismissal(
        !isFullScreenMode && Boolean(soloMarkerId || inkPopoverState),
        handleCardClearSolo
    );

    const { qaChipPlan, connectionDropdownGroups } = useMemo(() => {
        if (!isConnectionsOpen || isStaticMockup) {
            return {
                qaChipPlan: EMPTY_QA_CHIP_PLAN,
                connectionDropdownGroups: EMPTY_CONNECTION_DROPDOWN_GROUPS,
            };
        }
        const qaCtx = {
            scenes,
            crossSceneLinks,
            activeSceneId,
            seedArtists,
            userTaste,
        };
        const chipPlan = buildQaChipPlan(
            node,
            details,
            graphData,
            detailsCache || new Map<string, NodeDetails>(),
            qaCtx
        );
        const dropdownGroups = buildConnectionDropdownGroups(
            node,
            graphData,
            scenes,
            crossSceneLinks
        );
        return { qaChipPlan: chipPlan, connectionDropdownGroups: dropdownGroups };
    }, [isConnectionsOpen, isStaticMockup, node, details, graphData, detailsCache, scenes, crossSceneLinks, activeSceneId, seedArtists, userTaste]);

    const associatedLabels = useMemo(() => {
        if (!isArtistNode) return '';

        // Option A (Map-Synced First): derive linked Label nodes from graphData so the
        // LABEL cell stays 1:1 synchronized with the map canvas.
        if (graphData?.links && graphData?.nodes) {
            const labelSet = new Set<string>();
            const activeId = stripSceneNamespace(node.canonicalId || node.id);
            const activeNorm = normalizeArtistId(activeId);

            for (const link of graphData.links) {
                const sourceNode = typeof link.source === 'object'
                    ? link.source
                    : (nodeByIdMap ? nodeByIdMap.get(link.source) : graphData.nodes.find(n => n.id === link.source));
                const targetNode = typeof link.target === 'object'
                    ? link.target
                    : (nodeByIdMap ? nodeByIdMap.get(link.target) : graphData.nodes.find(n => n.id === link.target));

                if (!sourceNode || !targetNode) continue;

                const sCanon = stripSceneNamespace(sourceNode.canonicalId || sourceNode.id);
                const tCanon = stripSceneNamespace(targetNode.canonicalId || targetNode.id);
                const isSourceActive = sCanon === activeId || normalizeArtistId(sCanon) === activeNorm;
                const isTargetActive = tCanon === activeId || normalizeArtistId(tCanon) === activeNorm;

                if (isSourceActive && targetNode.type === 'label') {
                    const rawName = targetNode.label || targetNode.id;
                    const displayName = cleanLabelDisplayName(rawName, graphData.nodes) || rawName;
                    if (displayName) labelSet.add(displayName);
                } else if (isTargetActive && sourceNode.type === 'label') {
                    const rawName = sourceNode.label || sourceNode.id;
                    const displayName = cleanLabelDisplayName(rawName, graphData.nodes) || rawName;
                    if (displayName) labelSet.add(displayName);
                }
            }

            if (labelSet.size > 0) {
                return Array.from(labelSet).join(', ');
            }
        }

        // Fallback only when zero Label nodes are linked on the map
        const fallbackRaw = details?.details?.labels || (details?.details as any)?.label || (node as any)?.recordLabel || (node as any)?.labels;
        if (fallbackRaw) {
            const fallbackSet = new Set<string>();
            if (Array.isArray(fallbackRaw)) {
                for (const l of fallbackRaw) {
                    if (typeof l === 'string' && l.trim()) {
                        const display = cleanLabelDisplayName(l.trim());
                        if (display) fallbackSet.add(display);
                    }
                }
            } else if (typeof fallbackRaw === 'string' && fallbackRaw.trim()) {
                for (const part of fallbackRaw.split(/[,;/]/)) {
                    const display = cleanLabelDisplayName(part.trim());
                    if (display) fallbackSet.add(display);
                }
            }
            if (fallbackSet.size > 0) {
                return Array.from(fallbackSet).join(', ');
            }
        }

        return '';
    }, [isArtistNode, node.id, details?.details?.labels, (details?.details as any)?.label, (node as any)?.recordLabel, (node as any)?.labels, graphData?.links, graphData?.nodes, nodeByIdMap]);

    const [imageTier, setImageTier] = useState<'source' | 'placeholder'>('source');
    const [imgLoaded, setImgLoaded] = useState(false);
    const [copiedKey, setCopiedKey] = useState<string | null>(null);
    const copyTimeoutRef = useRef<NodeJS.Timeout | null>(null);

    const copyWithFeedback = useCallback(async (
        key: string,
        textToCopy: string,
        analyticsData?: { event: string; params: Record<string, any> }
    ) => {
        try {
            await navigator.clipboard.writeText(textToCopy);
            if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
            setCopiedKey(key);
            copyTimeoutRef.current = setTimeout(() => {
                setCopiedKey(null);
            }, 2000);
            if (analyticsData) {
                analyticsService.track(analyticsData.event, analyticsData.params);
            }
        } catch (err) {
            console.error('Failed to copy to clipboard', err);
        }
    }, []);

    useEffect(() => {
        return () => {
            if (copyTimeoutRef.current) clearTimeout(copyTimeoutRef.current);
        };
    }, []);

    const isIdCopied = copiedKey === 'title';
    const [isZineHeaderStuck, setIsZineHeaderStuck] = useState(false);
    const [isDeepCutsScrolled, setIsDeepCutsScrolled] = useState(false);
    const [compactMarginReserve, setCompactMarginReserve] = useState(0);
    const imgRef = useRef<HTMLImageElement>(null);
    const artworkSwapBtnRef = useRef<HTMLButtonElement>(null);
    const [isArtworkSwitcherOpen, setIsArtworkSwitcherOpen] = useState(false);
    const discographySectionRef = useRef<HTMLDivElement>(null);
    const [failedSleeveUrls, setFailedSleeveUrls] = useState<Set<string>>(() => new Set());
    const [, setUnavailablePreviewTick] = useState(0);
    const handleAlbumUnavailableChange = useCallback((unavailable: boolean) => {
        if (unavailable) setUnavailablePreviewTick((t) => t + 1);
    }, []);
    useEffect(() => {
        if (isStaticMockup) return;
        return subscribePreviewCacheUpdates(() => {
            setUnavailablePreviewTick((t) => t + 1);
        });
    }, [isStaticMockup]);
    const [artistCatalogState, setArtistCatalogState] = useState<{
        key: string;
        entries: CachedArtistCatalogEntry[] | null;
    }>({ key: '', entries: null });

    useEffect(() => {
        setIsArtworkSwitcherOpen(false);
    }, [node.id, isFullScreenMode, isEditingZine]);

    useEffect(() => {
        setFailedSleeveUrls(new Set());
    }, [node.id]);

    const currentImageUrl = useMemo(() => {
        if (isLabelNode) return null;
        if (imageTier === 'source' && details?.imageUrl) {
            return details.imageUrl;
        }
        return null;
    }, [isLabelNode, imageTier, details?.imageUrl]);

    const localDominantColor = useDominantColor(currentImageUrl, node.label || node.id || '');

    const availableImageTiers = useMemo(() => {
        const tiers: ('source' | 'placeholder')[] = [];
        if (details?.imageUrl) tiers.push('source');
        tiers.push('placeholder');
        return tiers;
    }, [details?.imageUrl]);


    const chatContainerRef = useRef<HTMLDivElement>(null);
    const prevHistoryLength = useRef(chatHistory.length);

    const libraryArtistSet = useMemo(
        () => sharedLibraryArtistSet ?? new Set(libraryArtists.map(a => normalizeArtistMatchKey(a)).filter(Boolean)),
        [sharedLibraryArtistSet, libraryArtists]
    );
    const effectiveArtistGraphNodes = useMemo(
        () => artistGraphNodes ?? (graphData?.nodes || []).filter(n => n.type === 'artist'),
        [artistGraphNodes, graphData?.nodes]
    );
    const qaArtistLinkIndex = useMemo(
        () => buildQaArtistLinkIndex({
            artistGraphNodes: effectiveArtistGraphNodes,
            currentNode: node,
            activeSceneId,
            detailsCache,
            dimmedSceneIds,
            dimmedDuplicateNodeIds,
            activeFilters,
            seedArtists,
        }),
        [effectiveArtistGraphNodes, node, activeSceneId, detailsCache, dimmedSceneIds, dimmedDuplicateNodeIds, activeFilters, seedArtists]
    );

    const resolvedArtistName = getArtistDisplayName(details, node);
    const normalizedArtistNodeId = isArtistNode ? normalizeArtistMatchKey(resolvedArtistName) : '';

    const isLibraryArtist = isArtistNode && libraryArtistSet.has(normalizedArtistNodeId);

    // Guardrail 2: Multi-Scene ROOT Badge Parity
    // Ensure that in a multi-scene project, any artist that is a seed of ANY populated scene
    // (s.seedIds, s.curatedSeedArtists, s.seedArtists, or n.isSceneSeed || n.isSeed) receives isSeedArtist = true.
    const isSeedArtist = useMemo(() => {
        if (!isArtistNode) return false;
        if (Boolean(node.isSceneSeed) || Boolean(node.isSeed)) return true;
        const canon = stripSceneNamespace(node.canonicalId || node.id || node.label || '');
        if (isNodeInSeedList(canon, seedArtists)) return true;
        if (scenes && Array.isArray(scenes)) {
            return scenes.some(s => {
                const sSeeds = s.seedIds?.length
                    ? s.seedIds
                    : s.seedArtistIds?.length
                        ? s.seedArtistIds
                        : toSeedArtistsArray(s.curatedSeedArtists || s.seedArtists);
                return isNodeInSeedList(canon, sSeeds);
            });
        }
        return false;
    }, [isArtistNode, node, seedArtists, scenes]);

    // Scene Membership Indicator ([Rule 29], [Rule 44], V49.9 single-scene parity)
    // Emits uppercase scene labels for multi-scene projects (e.g. ['SCENE 1', 'SCENE 2']
    // or ['PTW', "HARM'S WAY"]) and named single-scene projects (e.g. ['BEATDOWN HARDCORE']).
    const sceneMembershipLabels = useMemo<string[]>(() => {
        if (!scenes || !Array.isArray(scenes)) return [];
        const populatedScenes = scenes.filter(s => s.graphData && Array.isArray(s.graphData.nodes) && s.graphData.nodes.length > 0);
        if (populatedScenes.length === 0) return [];
        if (populatedScenes.length === 1) {
            const singleScene = populatedScenes[0];
            const singleName =
                singleScene.customName?.trim() ||
                singleScene.curatedSceneName?.trim() ||
                resolveZineChapterCustomTitle(singleScene)?.trim();
            return singleName ? [singleName.toUpperCase()] : [];
        }

        const matchingScenes: { displayNum: number; customName?: string }[] = [];

        populatedScenes.forEach((scene, idx) => {
            if (isNodeInPopulatedScene(node, scene)) {
                const displayNum = typeof scene.sceneIndex === 'number' ? scene.sceneIndex + 1 : idx + 1;
                if (!matchingScenes.some(m => m.displayNum === displayNum)) {
                    matchingScenes.push({
                        displayNum,
                        customName: scene.customName?.trim() || scene.curatedSceneName?.trim() || undefined,
                    });
                }
            }
        });

        if (matchingScenes.length === 0) return [];
        matchingScenes.sort((a, b) => a.displayNum - b.displayNum);

        return matchingScenes.map(m => (m.customName || `Scene ${m.displayNum}`).toUpperCase());
    }, [node, scenes]);

    // Track at-rest unified sticky header height so compacting on scroll reserves lost height without jitter
    useEffect(() => {
        if (isStaticMockup || isFullScreenMode || isDeepCutsScrolled) return;
        const el = stickyHeaderRef.current;
        if (!el) return;
        restHeaderHeightRef.current = el.offsetHeight;
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => {
            if (!isDeepCutsScrolled && stickyHeaderRef.current) {
                restHeaderHeightRef.current = stickyHeaderRef.current.offsetHeight;
            }
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, [isStaticMockup, isFullScreenMode, isDeepCutsScrolled, node.id, resolvedArtistName]);

    useLayoutEffect(() => {
        if (isStaticMockup || isFullScreenMode || !isDeepCutsScrolled) {
            setCompactMarginReserve((prev) => (prev !== 0 ? 0 : prev));
            return;
        }
        const compactH = stickyHeaderRef.current?.offsetHeight ?? 0;
        const restH = restHeaderHeightRef.current;
        const reserve = Math.max(0, restH - compactH);
        setCompactMarginReserve((prev) => (prev !== reserve ? reserve : prev));
    }, [isStaticMockup, isFullScreenMode, isDeepCutsScrolled, node.id]);

    const handleSidePanelScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
        const scrollTop = e.currentTarget.scrollTop;
        setIsDeepCutsScrolled((prev) => {
            if (!prev && scrollTop > 12) return true;
            if (prev && scrollTop <= 2) return false;
            return prev;
        });
    }, []);

    const visibleProfilesList = useMemo(
        () => (userTaste || []).filter((p) => p && p.isActive),
        [userTaste]
    );

    const visibleProfilesById = useMemo(() => {
        const map = new Map<string, TasteProfile>();
        for (const profile of visibleProfilesList) {
            map.set(profile.id, profile);
        }
        return map;
    }, [visibleProfilesList]);

    const effectiveSharedMembersIndex = useMemo(
        () =>
            propSharedMembersIndex ??
            computeBoardSharedMembersIndex({
                nodes: graphData?.nodes || [],
                detailsCache,
                scenes,
                activeSceneId,
            }),
        [propSharedMembersIndex, graphData?.nodes, detailsCache, scenes, activeSceneId]
    );

    const activeSpotlightId = isFullScreenMode
        ? (zineSpotlightMarkerId ?? null)
        : soloMarkerId;

    const metadataFieldMarkers = useMemo(() => {
        const result: Record<'label' | 'genre' | 'style' | 'origin' | 'founded', MarkerAnnotationLayer[]> = {
            label: [],
            genre: [],
            style: [],
            origin: [],
            founded: [],
        };
        if (!details || visibleProfilesList.length === 0) return result;

        const connectedLabelsList = (associatedLabels || (details?.details as any)?.label || '')
            .split(',')
            .map((s: string) => s.trim())
            .filter(Boolean);

        for (const profile of visibleProfilesList) {
            const token = resolveMarkerInkToken(profile.color);
            const layer: MarkerAnnotationLayer = {
                id: profile.id,
                name: profile.name,
                color: token.key,
            };

            const favLabelActive = !!profile.favoriteLabel?.trim();
            const favGenreActive = !!profile.favoriteGenre?.trim();
            const styleActive = !!profile.style?.trim();
            const favOriginActive = !!profile.favoriteOrigin?.trim();
            const eraActive = profile.eraMin !== null || profile.eraMax !== null;

            if (favLabelActive) {
                const ontologyMatch = evaluateMarkerOntologyMatch({
                    profile,
                    currentNodeId: node.canonicalId || node.id,
                    currentNodeName: getArtistDisplayName(details, node),
                    currentDetails: details,
                    connectedLabelNames: connectedLabelsList,
                    detailsCache: detailsCache || null,
                    graphNodes: graphData?.nodes || [],
                });
                if (ontologyMatch.labelMatch.matched) {
                    result.label.push(layer);
                }
            }

            if (favGenreActive) {
                const favGenre = profile.favoriteGenre.toLowerCase().trim();
                const genre = (details?.details?.genre || '').toLowerCase().trim();
                if (genre && (genre.includes(favGenre) || favGenre.includes(genre))) {
                    result.genre.push(layer);
                }
            }

            if (styleActive) {
                const rawStyle = (profile.style || '').trim().toLowerCase();
                const nodeStyle = (details?.details?.style || (details as any)?.style || (node as any)?.style || '').toLowerCase().trim();
                let styleMatched = false;

                if (nodeStyle.length > 0) {
                    if (rawStyle.includes(',')) {
                        const styleTokens = rawStyle.split(',').map(k => k.trim()).filter(k => k.length > 0);
                        styleMatched = styleTokens.some(t => nodeStyle.includes(t) || t.includes(nodeStyle));
                    } else if (rawStyle.length > 0) {
                        styleMatched = nodeStyle.includes(rawStyle) || rawStyle.includes(nodeStyle);
                    }
                } else {
                    const genre = (details?.details?.genre || '').toLowerCase();
                    const bio = (details?.summary || '').toLowerCase();
                    const deepCutDesc = (details?.recommendationReason || '').toLowerCase();
                    if (rawStyle.includes(',')) {
                        const styleTokens = rawStyle.split(',').map(k => k.trim()).filter(k => k.length > 0);
                        styleMatched = styleTokens.some(t =>
                            genre.includes(t) || bio.includes(t) || deepCutDesc.includes(t)
                        );
                    } else if (rawStyle.length > 0) {
                        styleMatched =
                            genre.includes(rawStyle) || bio.includes(rawStyle) || deepCutDesc.includes(rawStyle);
                    }
                }
                if (styleMatched) {
                    result.style.push(layer);
                }
            }

            if (favOriginActive && evaluateOriginMarkerMatch(profile.favoriteOrigin, details?.details?.origin)) {
                result.origin.push(layer);
            }

            if (eraActive) {
                const foundedStr = details?.details?.founded || '';
                if (foundedStr) {
                    const yearMatch = foundedStr.match(/\b(19\d{2}|20\d{2})\b/);
                    let year = yearMatch ? parseInt(yearMatch[0]) : null;
                    if (!year) {
                        const decadeMatch = foundedStr.match(/\b(\d{2})s\b/);
                        if (decadeMatch) {
                            const decVal = parseInt(decadeMatch[1]);
                            year = decVal >= 50 ? 1900 + decVal : 2000 + decVal;
                        }
                    }
                    if (year) {
                        let isEraMatch = true;
                        if (profile.eraMin !== null && year < profile.eraMin) isEraMatch = false;
                        if (profile.eraMax !== null && year > profile.eraMax) isEraMatch = false;
                        if (isEraMatch) result.founded.push(layer);
                    }
                }
            }
        }
        return result;
    }, [visibleProfilesList, details, node.id, node.canonicalId, node.label, associatedLabels, detailsCache, graphData?.nodes]);

    const labelTokenSegments = useMemo(() => {
        if (isLabelNode || !associatedLabels || visibleProfilesList.length === 0) return [];
        return matchCommaSeparatedLabelTokens(associatedLabels, (singleLabel) => {
            const matched: MarkerAnnotationLayerRef[] = [];
            for (const profile of visibleProfilesList) {
                if (!profile.favoriteLabel?.trim()) continue;
                const res = evaluateMarkerOntologyMatch({
                    profile,
                    currentNodeId: node.canonicalId || node.id,
                    currentNodeName: getArtistDisplayName(details, node),
                    currentDetails: details,
                    connectedLabelNames: [singleLabel],
                    detailsCache: detailsCache || null,
                    graphNodes: graphData?.nodes || [],
                });
                if (res.labelMatch.matched) {
                    const ink = resolveMarkerInkToken(profile.color);
                    matched.push({ id: profile.id, name: profile.name, color: ink.key });
                }
            }
            return matched;
        });
    }, [isLabelNode, associatedLabels, visibleProfilesList, node.canonicalId, node.id, node.label, details, detailsCache, graphData?.nodes]);

    const genreTokenSegments = useMemo(() => {
        const rawGenre = details?.details?.genre || '';
        if (!rawGenre || visibleProfilesList.length === 0) return [];
        return matchCommaSeparatedGenreTokens(rawGenre, visibleProfilesList);
    }, [details?.details?.genre, visibleProfilesList]);

    const originTokenSegments = useMemo(() => {
        const rawOrigin = details?.details?.origin || '';
        if (!rawOrigin || metadataFieldMarkers.origin.length === 0) return [];
        return splitOriginCountrySegment(rawOrigin, metadataFieldMarkers.origin, visibleProfilesById);
    }, [details?.details?.origin, metadataFieldMarkers.origin, visibleProfilesById]);

    const bioMarkerRules = useMemo(
        () => buildMarkerProseRules(visibleProfilesList),
        [visibleProfilesList]
    );

    const memberKeywordRules = useMemo(
        () => buildMarkerKeywordOnlyRules(visibleProfilesList),
        [visibleProfilesList]
    );

    const effectiveQuoteText = useMemo(() => {
        if (!details) return null;
        const hasInsight =
            details.recommendationReason &&
            details.recommendationReason !== SENTINEL_INSIGHT &&
            details.recommendationReason.trim().length > 0;
        const stripMarkdown = (text: string) =>
            text
                .replace(/\*\*(.+?)\*\*/g, '$1')
                .replace(/\*(.+?)\*/g, '$1')
                .replace(/_(.+?)_/g, '$1')
                .replace(/#{1,6}\s*/g, '')
                .replace(/\[(.+?)\]\(.+?\)/g, '$1')
                .replace(/`(.+?)`/g, '$1')
                .trim();
        const summaryFallback = details.summary
            ? stripMarkdown(details.summary).substring(0, 120) + (details.summary.length > 120 ? '...' : '')
            : null;
        return hasInsight ? details.recommendationReason! : summaryFallback;
    }, [details]);

    const effectiveBioSourceText = useMemo(() => {
        if (!details?.summary) return '';
        return isLabelNode ? recoverFlattenedLabelBio(details.summary) : details.summary;
    }, [isLabelNode, details?.summary]);

    const [quoteMarkerBudget, bioMarkerBudget] = useMemo(() => {
        if (bioMarkerRules.length === 0) return [undefined, undefined] as const;
        if (!effectiveQuoteText && !effectiveBioSourceText) return [undefined, undefined] as const;
        const budgets = computeSectionBlockMarkerBudgets(
            [effectiveQuoteText || '', effectiveBioSourceText],
            bioMarkerRules
        );
        return [budgets[0], budgets[1]] as const;
    }, [bioMarkerRules, effectiveQuoteText, effectiveBioSourceText]);

    const [imageErrorRetryCount, setImageErrorRetryCount] = useState(0);

    useEffect(() => {
        setImgLoaded(false);
        setImageErrorRetryCount(0);
        if (details?.imageUrl) {
            setImageTier('source');
        } else {
            // Only regress to placeholder if we didn't previously have a valid image URL.
            // This prevents the image from blinking out during a transient background
            // revalidation pass that returns an empty imageUrl before the full data settles.
            setImageTier(prev => prev === 'source' ? 'placeholder' : prev);
        }
    }, [node.id, details?.imageUrl]);

    useEffect(() => {
        if (imgRef.current && imgRef.current.complete && currentImageUrl) {
            setImgLoaded(true);
        }
    }, [currentImageUrl]);

    const handleImageError = () => {
        setImgLoaded(false);
        // Architecture V45.1 (Phase B2.2): Prevent permanent monogram latch (PH, BJ, JB)
        // caused by transient network socket exhaustion (net::ERR_INSUFFICIENT_RESOURCES).
        // Immediately render placeholder while backoff runs, then increment retry counter
        // and trigger a real browser re-fetch via key prop invalidation.
        if (imageErrorRetryCount < 2 && details?.imageUrl) {
            setImageTier('placeholder');
            setTimeout(() => {
                setImageErrorRetryCount(prev => prev + 1);
                setImageTier('source');
            }, 1500);
        } else {
            setImageTier('placeholder');
        }
    };

    useEffect(() => {
        if (chatHistory.length > 0 && (chatHistory.length > prevHistoryLength.current || isChatLoading)) {
            if (chatContainerRef.current) {
                chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
            }
        }
        prevHistoryLength.current = chatHistory.length;
    }, [chatHistory, isChatLoading]);

    const wasPinnedRef = useRef(isPinned);
    const justReorderedSelfRef = useRef(false);
    const pinBtnRef = useRef<HTMLButtonElement>(null);
    const [isPinPopoverOpen, setIsPinPopoverOpen] = useState(false);

    const canOpenSlotPicker = Boolean(
        isPinned &&
        (totalPinnedCount ?? 0) >= 2 &&
        onReorderPinById &&
        pinSequence !== undefined
    );

    useEffect(() => {
        if (!canOpenSlotPicker) {
            setIsPinPopoverOpen(false);
        }
    }, [node.id, canOpenSlotPicker]);

    useEffect(() => {
        if (isStickyNoteOpen) {
            setInkPopoverState(null);
            setIsPinPopoverOpen(false);
            setIsArtworkSwitcherOpen(false);
        }
    }, [isStickyNoteOpen]);

    useEffect(() => {
        const shouldScroll =
            isFullScreenMode &&
            isPinned &&
            (!wasPinnedRef.current || justReorderedSelfRef.current);
        wasPinnedRef.current = isPinned;
        if (shouldScroll) {
            justReorderedSelfRef.current = false;
            // Card was just pinned or reordered in Magazine View — anchor viewport to its top
            const SCROLL_PADDING = 40; // Same padding used elsewhere for floating headers
            const timeoutId = setTimeout(() => {
                const container = document.getElementById('magazine-scroll-container');
                const targetEl = document.getElementById(`magazine-card-${node.id}`);
                if (container && targetEl) {
                    const containerRect = container.getBoundingClientRect();
                    const targetRect = targetEl.getBoundingClientRect();
                    const relativeTop = targetRect.top - containerRect.top + container.scrollTop;
                    container.scrollTo({ top: relativeTop - SCROLL_PADDING, behavior: 'smooth' });
                }
            }, 50); // Small delay to allow the React DOM to re-order the cards first
            return () => clearTimeout(timeoutId);
        }
    }, [isPinned, pinSequence, isFullScreenMode, node.id]);

    const handleChatFinalTranscript = useCallback((chunk: string) => {
        setChatInput((prev) => combineDictationText(prev, chunk, INPUT_LIMITS.DEEP_WEB_CHAT));
    }, []);

    const chatDictation = useContinuousDictation({
        onFinalTranscript: handleChatFinalTranscript,
    });

    const displayedChatInput = combineDictationText(chatInput, chatDictation.interimTranscript, INPUT_LIMITS.DEEP_WEB_CHAT);

    useEffect(() => {
        if (chatMode !== 'live') {
            chatDictation.stop({ flushInterim: false });
        }
    }, [chatMode, chatDictation.stop]);

    useEffect(() => {
        chatDictation.stop({ flushInterim: false });
    }, [node.id, chatDictation.stop]);

    const handleSend = () => {
        const flushed = chatDictation.stop({ flushInterim: false });
        const finalMessage = combineDictationText(chatInput, flushed, INPUT_LIMITS.DEEP_WEB_CHAT).trim();
        if (!finalMessage || isChatLoading) return;
        if (onSendMessageById) {
            onSendMessageById(node.id, finalMessage);
        } else {
            onSendMessage?.(finalMessage);
        }
        setChatInput('');
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };



    const handleCopyId = (e: React.MouseEvent) => {
        e.stopPropagation();
        const displayName = getArtistDisplayName(details, node);
        copyWithFeedback('title', displayName, { event: 'Node ID Copied', params: { node_id: node.id } });
    };

    const links = useMemo(() => {
        // --- Deterministic Catalog Fallbacks (Section 5 / Link Hardening) ---
        // The client fully owns both purchase-tier buttons. AI-provided raw domains are never
        // rendered directly — hijacked official sites return HTTP 200 and bypass the http-sanitiser.
        // Both search destinations are structurally guaranteed never to 404 or redirect to spam.
        const artistDisplay = getArtistDisplayName(details, node);
        const bandcampSearchUrl = `https://bandcamp.com/search?q=${encodeURIComponent(artistDisplay)}`;
        const officialSearchUrl = `https://www.google.com/search?q=${encodeURIComponent(artistDisplay)}+official+website`;

        // Strictly allow HTTPS URLs with non-empty hostnames for AI-supplied reference links.
        // Blocks javascript:, data:, http:, and malformed URLs before rendering <a href>.
        const isSafeHttpsUrl = (raw?: string | null): boolean => {
            if (typeof raw !== 'string') return false;
            const trimmed = raw.trim();
            if (!trimmed) return false;
            try {
                const parsed = new URL(trimmed);
                return parsed.protocol === 'https:' && Boolean(parsed.hostname);
            } catch {
                return false;
            }
        };
        const aiLinks = (details?.links || []).filter(l => isSafeHttpsUrl(l.url));

        // Honour an AI-verified Bandcamp URL if present; otherwise use the search fallback.
        const hasBandcampFromAi = aiLinks.some(l => /bandcamp/i.test(l.site));
        const bandcampEntry = hasBandcampFromAi
            ? null
            : { site: 'Bandcamp', url: bandcampSearchUrl };

        // Official Website: ALWAYS use the deterministic Google search URL.
        // Never render a raw AI-provided official domain — even a valid-looking domain may be
        // a hijacked asset that resolves 200 OK but serves malicious or spam content.
        const officialEntry = { site: 'Official Website', url: officialSearchUrl };

        const all = [
            ...aiLinks.filter(l => !/bandcamp|official website/i.test(l.site)), // Wikipedia + other info links
            ...(bandcampEntry ? [bandcampEntry] : aiLinks.filter(l => /bandcamp/i.test(l.site))),
            officialEntry,
        ];

        const purchase = all.filter(l => /bandcamp|official website/i.test(l.site));
        const info = all.filter(l => !/bandcamp|official website/i.test(l.site));
        return { purchase, info };
    }, [details?.links, details?.details?.artist, node.id, node.label]);

    const headerSizeClass = isFullScreenMode
        ? 'text-3xl lg:text-5xl font-bold tracking-tight'
        : 'text-xl font-medium';

    const actionButtons = (
        <>
            {(isArtistNode || isLabelNode) && (
                <button
                    onClick={() => {
                        if (!user) {
                            onAuthRequest?.();
                            return;
                        }
                        onAddToStack(node);
                        onOpenStackDrawer?.();
                    }}
                    className={`w-8 h-8 flex flex-shrink-0 items-center justify-center border rounded-xl transition-[color,background-color,border-color,transform] duration-200 touch-manipulation active:scale-95 leading-none cursor-pointer ${SurfaceBorderTokens.cardActionIdle}`}
                    title="Save to My Stack"
                >
                    <StackIcon className="!text-[18px]" />
                </button>
            )}
            {isArtistNode && details && (
                <button
                    onClick={() => handleAddToTaste(node, details)}
                    className={`w-8 h-8 flex flex-shrink-0 items-center justify-center border rounded-xl transition-[color,background-color,border-color,transform] duration-200 touch-manipulation active:scale-95 leading-none ${SurfaceBorderTokens.cardActionIdle}`}
                    title="Add to Markers"
                >
                    <span className="material-symbols-outlined !text-[18px]">stylus_highlighter</span>
                </button>
            )}
            {(isArtistNode || isLabelNode) && (!isGuest || hasEntityNote) && (
                <>
                    <button
                        ref={stickyNoteBtnRef}
                        type="button"
                        data-testid="card-sticky-note-btn"
                        data-has-note={hasEntityNote ? 'true' : 'false'}
                        data-sticky-note-trigger={nodeCanonicalKey}
                        aria-haspopup="dialog"
                        aria-expanded={Boolean(isStickyNoteOpen)}
                        aria-label={isGuest ? 'View note' : hasEntityNote ? 'Edit note' : 'Add note'}
                        onClick={(e) => {
                            e.stopPropagation();
                            onToggleStickyNote?.('icon');
                        }}
                        className={`w-8 h-8 flex flex-shrink-0 items-center justify-center border rounded-xl active:scale-95 transition-[color,background-color,border-color,transform] duration-200 touch-manipulation leading-none cursor-pointer ${
                            hasEntityNote
                                ? SurfaceBorderTokens.cardActionSelected
                                : SurfaceBorderTokens.cardActionIdle
                        }`}
                        title={isGuest ? 'View note' : hasEntityNote ? 'Edit note' : 'Add note'}
                    >
                        <span className="material-symbols-outlined !text-[18px]">sticky_note_2</span>
                    </button>
                    <StickyNotePopover
                        anchorRef={useInlineStickyNoteAnchor ? inlineNoteTriggerRef : stickyNoteBtnRef}
                        anchorAlign={useInlineStickyNoteAnchor ? 'start' : 'end'}
                        isOpen={Boolean(isStickyNoteOpen)}
                        onClose={() => onCloseStickyNote?.()}
                        entityName={getArtistDisplayName(details, node)}
                        note={cleanEntityNote}
                        noteColor={entityNoteColorKey}
                        isReadOnly={isGuest}
                        isSignedIn={Boolean(user)}
                        onSave={(nextText, nextColor) =>
                            nextColor && nextColor !== DEFAULT_STICKY_NOTE_COLOR
                                ? onSaveEntityNote?.(nextText, nextColor)
                                : onSaveEntityNote?.(nextText)
                        }
                        onRequestSaveClone={onAuthRequest}
                    />
                </>
            )}

            <button
                ref={pinBtnRef}
                type="button"
                data-testid="card-pin-btn"
                aria-haspopup={canOpenSlotPicker ? 'dialog' : undefined}
                aria-expanded={canOpenSlotPicker ? isPinPopoverOpen : undefined}
                onClick={(e) => {
                    onCloseStickyNote?.();
                    if (canOpenSlotPicker) {
                        e.stopPropagation();
                        setIsPinPopoverOpen((prev) => !prev);
                        return;
                    }
                    e.currentTarget.blur();
                    if (onTogglePinById) {
                        onTogglePinById(node.id);
                    } else {
                        onTogglePin?.();
                    }
                }}
                className={`relative w-8 h-8 flex flex-shrink-0 items-center justify-center border rounded-xl active:scale-95 transition-[color,background-color,border-color,transform] duration-200 touch-manipulation leading-none ${isPinned
                    ? SurfaceBorderTokens.cardActionSelected
                    : SurfaceBorderTokens.cardActionIdle
                    }`}
                title={
                    !isPinned
                        ? 'Pin Card'
                        : canOpenSlotPicker
                            ? `Pin #${pinSequence} · Move or Unpin`
                            : 'Unpin Card'
                }
            >
                <Pin className="w-[18px] h-[18px]" />
                {pinSequence !== undefined && (
                    <div className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 bg-zinc-900 border border-zinc-700 text-[9px] font-bold text-white rounded-full">
                        {pinSequence}
                    </div>
                )}
            </button>
            {canOpenSlotPicker && pinSequence !== undefined && (
                <PinSlotPopover
                    anchorRef={pinBtnRef}
                    isOpen={isPinPopoverOpen}
                    onClose={() => setIsPinPopoverOpen(false)}
                    currentSlot={pinSequence}
                    totalSlots={totalPinnedCount ?? 0}
                    onSelectSlot={(targetIdx) => {
                        justReorderedSelfRef.current = true;
                        onReorderPinById?.(node.id, targetIdx);
                        if (!isFullScreenMode) {
                            onNodeClick(node, true);
                        }
                    }}
                    onUnpin={() => {
                        if (onTogglePinById) {
                            onTogglePinById(node.id);
                        } else {
                            onTogglePin?.();
                        }
                    }}
                />
            )}
        </>
    );

    const entityKickerZine = (
        <EntityKicker
            variant="zine"
            sceneLabels={sceneMembershipLabels}
            isLabelNode={isLabelNode}
            isSeedArtist={isSeedArtist}
            isLibraryArtist={isLibraryArtist}
        />
    );

    const entityKickerDeepCuts = (
        <EntityKicker
            variant="deepcuts"
            sceneLabels={sceneMembershipLabels}
            isLabelNode={isLabelNode}
            isSeedArtist={isSeedArtist}
            isLibraryArtist={isLibraryArtist}
        />
    );

    const isDeepCutsScrolledActive = !isStaticMockup && isDeepCutsScrolled;

    const isPreRecordingClassical = !isLabelNode && isPreRecordingClassicalComposer(
        details?.details?.genre || (node as any)?.genre,
        details?.details?.founded
    );

    const artistCountryIso = extractTrailingCountryIso(node.canonicalId || node.id);
    const numericDiscogArtistId = Number(details?.itunesArtistId);
    const canEnrichSelectedWorks = Boolean(
        !isStaticMockup &&
        !isLabelNode &&
        !isPreRecordingClassical &&
        numericDiscogArtistId > 0 &&
        !isNaN(numericDiscogArtistId)
    );
    const artistCatalogKey = canEnrichSelectedWorks
        ? `${numericDiscogArtistId}::${artistCountryIso || 'us'}`
        : '';

    const activeCatalogEntries = useMemo<CachedArtistCatalogEntry[] | null>(() => {
        if (!canEnrichSelectedWorks || !artistCatalogKey) return null;
        if (artistCatalogState.key === artistCatalogKey && artistCatalogState.entries !== null) {
            return artistCatalogState.entries;
        }
        return getCachedArtistCatalogEntries(numericDiscogArtistId, artistCountryIso);
    }, [canEnrichSelectedWorks, artistCatalogKey, artistCatalogState, numericDiscogArtistId, artistCountryIso]);

    useEffect(() => {
        if (!canEnrichSelectedWorks || !artistCatalogKey) return;
        const unsubscribe = subscribeArtistCatalogUpdates(numericDiscogArtistId, () => {
            const refreshed = getCachedArtistCatalogEntries(numericDiscogArtistId, artistCountryIso);
            if (refreshed !== null) {
                setArtistCatalogState({ key: artistCatalogKey, entries: refreshed });
            }
        });
        return unsubscribe;
    }, [canEnrichSelectedWorks, artistCatalogKey, numericDiscogArtistId, artistCountryIso]);

    useEffect(() => {
        if (!canEnrichSelectedWorks || !artistCatalogKey) return;
        if (!isFullScreenMode && !isActive) return;

        const cached = getCachedArtistCatalogEntries(numericDiscogArtistId, artistCountryIso);
        if (cached !== null) {
            setArtistCatalogState((prev) =>
                prev.key === artistCatalogKey && prev.entries === cached
                    ? prev
                    : { key: artistCatalogKey, entries: cached }
            );
            return;
        }

        if (typeof IntersectionObserver === 'undefined') return;
        const target = discographySectionRef.current;
        if (!target) return;

        const ac = new AbortController();
        let started = false;

        const triggerLoad = () => {
            if (started || ac.signal.aborted) return;
            started = true;
            loadVerifiedArtistCatalogEntries({
                itunesArtistId: numericDiscogArtistId,
                countryIso: artistCountryIso,
                signal: ac.signal,
                priority: 'high',
            })
                .then((entries) => {
                    if (!ac.signal.aborted) {
                        setArtistCatalogState({ key: artistCatalogKey, entries });
                    }
                })
                .catch(() => {
                    // Fail silently back to existing curated rows
                });
        };

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    observer.disconnect();
                    triggerLoad();
                }
            },
            { root: null, rootMargin: isFullScreenMode ? '800px 0px' : '200px 0px', threshold: 0 }
        );
        observer.observe(target);

        return () => {
            observer.disconnect();
            ac.abort();
        };
    }, [canEnrichSelectedWorks, artistCatalogKey, isFullScreenMode, isActive, numericDiscogArtistId, artistCountryIso]);

    const selectedWorksList = useMemo<EnrichedDiscographyItem[]>(() => {
        const baseDiscography = Array.isArray(details?.discography) ? details.discography : [];
        if (isLabelNode) {
            return baseDiscography as EnrichedDiscographyItem[];
        }
        if (isPreRecordingClassical) {
            return sortDiscographyChronologically(
            baseDiscography.map((item) => ({
                ...item,
                albumName: cleanAlbumDisplayTitle(item.albumName) || item.albumName,
            }))
        ) as EnrichedDiscographyItem[];
        }
        if (activeCatalogEntries && activeCatalogEntries.length > 0) {
            return buildUnifiedDiscographyWithCatalog({
                discography: baseDiscography,
                catalogEntries: activeCatalogEntries,
                artistName: getArtistDisplayName(details, node),
                founded: details?.details?.founded,
            });
        }
        return sortDiscographyChronologically(
            baseDiscography.map((item) => ({
                ...item,
                albumName: cleanAlbumDisplayTitle(item.albumName) || item.albumName,
            }))
        ) as EnrichedDiscographyItem[];
    }, [details, node, isLabelNode, isPreRecordingClassical, activeCatalogEntries]);

    const handlePreviewResolved = useCallback((res: { previewUrl: string; previewTrackName: string; itunesArtistId?: number; previewCollectionId?: number | null }) => {
        if (details) {
            details.previewUrl = res.previewUrl;
            details.previewTrackName = res.previewTrackName;
            if (res.previewCollectionId && res.previewCollectionId > 0) {
                details.previewCollectionId = res.previewCollectionId;
            }
            if (res.itunesArtistId && !isPreRecordingClassical && !(Number(details.itunesArtistId) > 0)) {
                details.itunesArtistId = res.itunesArtistId;
            }
        }
    }, [details, isPreRecordingClassical]);

    const renderBioMarkdown = (bioText: string) => {
        if (!searchQuery && bioMarkerRules.length === 0) {
            return <Markdown components={BASE_BIO_MARKDOWN_COMPONENTS}>{bioText}</Markdown>;
        }
        const ctxValue: AnnotatedMarkdownContextValue = {
            query: searchQuery,
            rules: bioMarkerRules,
            seenKeys: new Set<string>(),
            claimedByNode: new Map<string, Set<string>>(),
            allowedKeys: bioMarkerBudget,
        };
        return (
            <AnnotatedMarkdownContext.Provider value={ctxValue}>
                <Markdown components={ANNOTATED_BIO_MARKDOWN_COMPONENTS}>{bioText}</Markdown>
            </AnnotatedMarkdownContext.Provider>
        );
    };

    const gravityBlock = details && !isLabelNode ? (
        <GravityReadout
            artistNode={node}
            artistDetails={details}
            graphData={graphData}
            detailsCache={detailsCache}
            scenes={scenes}
            seedArtists={seedArtists}
            crossSceneLinks={crossSceneLinks}
            activeSceneId={activeSceneId}
            selectedRootId={selectedGravityRootId}
            onSelectRoot={onSelectGravityRootByArtist ? handleCardGravityRootSelect : undefined}
            showInfoTooltip={!isFullScreenMode && !isStaticMockup}
            gravityTargetRootsCache={gravityTargetRootsCache}
            popoverZIndex={isFullScreenMode ? 1060 : 70}
        />
    ) : null;

    const artworkBlock = details && !isLabelNode ? (() => {
        const heroTarget = resolveHeroPreviewTarget(details);
        const canSwapArtistArtwork = Boolean(
            !isLabelNode &&
            !isGuest &&
            !isStaticMockup &&
            user &&
            onSwapArtistArtwork &&
            details &&
            Number(details.itunesArtistId) > 0
        );
        const handleSwapSelection = (selection: { imageUrl: string; heroItunesCollectionId: number } | null) => {
            if (!onSwapArtistArtwork) return;
            if (isMatchingHeroTrackId(audioController.getCurrentTrackId(), node.id)) {
                audioController.stop();
            }
            onSwapArtistArtwork(
                node.id,
                stripSceneNamespace(node.canonicalId || node.id),
                selection
            );
        };
        const swapTriggerButton = canSwapArtistArtwork ? (
            <button
                ref={artworkSwapBtnRef}
                type="button"
                data-testid="artist-artwork-swap-btn"
                aria-label="Choose cover art"
                title="Choose cover art"
                onPointerDown={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                    e.stopPropagation();
                    onCloseStickyNote?.();
                    setIsArtworkSwitcherOpen((prev) => !prev);
                }}
                className={`absolute bottom-1.5 right-1.5 z-40 w-7 h-7 rounded-md bg-zinc-950/80 border border-white/15 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-zinc-900 hover:border-primary/60 flex items-center justify-center transition-opacity duration-150 cursor-pointer touch-manipulation print:hidden ${
                    isArtworkSwitcherOpen
                        ? 'opacity-100'
                        : 'opacity-75 md:opacity-0 md:group-hover/artwork:opacity-100 md:focus-visible:opacity-100'
                }`}
            >
                <span className="material-symbols-outlined !text-[15px] leading-none">photo_library</span>
            </button>
        ) : null;
        return (
            <div data-testid="artist-artwork-wrapper" className="group/artwork relative mx-auto w-fit zine-print-keep">
                {imageTier !== 'placeholder' && currentImageUrl ? (
                    <>
                        {/* Ambient Glow */}
                        <div
                            data-testid="artist-artwork-halo"
                            aria-hidden="true"
                            className="absolute inset-[-18%] rounded-full blur-2xl pointer-events-none print:hidden z-0 opacity-30 group-hover/artwork:opacity-55 group-hover/artwork:scale-105 transition-[opacity,transform,scale] duration-500 ease-out"
                            style={{ background: 'radial-gradient(circle at center, var(--scene-accent, transparent) 0%, transparent 72%)' }}
                        />
                        <div
                            data-testid="artist-artwork-frame"
                            className={`w-40 h-40 sm:w-44 sm:h-44 flex-shrink-0 mx-auto bg-zinc-950 overflow-hidden isolate relative rounded-xl z-10 ${isFullScreenMode ? 'shadow-[0_48px_120px_0px_rgba(0,0,0,1),0_12px_40px_0px_rgba(0,0,0,0.9)]' : 'shadow-[0_12px_36px_0px_rgba(0,0,0,0.85),0_3px_8px_0px_rgba(0,0,0,0.65)]'}`}
                        >
                            {/* Temporary Loading Skeleton while image loads */}
                            {!imgLoaded && (
                                <div className="absolute inset-0 w-full h-full flex flex-col items-center justify-center p-6 text-center bg-zinc-900 overflow-hidden z-10 print:hidden">
                                    <img
                                        src={isLabelNode
                                            ? "https://storage.googleapis.com/zcene-prod-assets/Deep%20Cut%20background.png"
                                            : "https://storage.googleapis.com/zcene-prod-assets/Artist%20background.png"
                                        }
                                        alt="Background"
                                        decoding="async"
                                        className="absolute inset-0 w-full h-full object-cover opacity-30 filter blur-sm scale-[1.07] transition-[transform,scale] duration-300 ease-out group-hover/artwork:scale-[1.10]"
                                    />
                                    <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-900/60 to-transparent" />
                                    <div className="relative z-10 flex flex-col items-center justify-center space-y-2">
                                        <div className="w-12 h-12 rounded-full bg-zinc-800/80 border border-zinc-700/50 flex items-center justify-center backdrop-blur-sm group-hover/artwork:border-purple-500/50 transition-colors duration-500">
                                            <span className="material-symbols-outlined text-zinc-400 group-hover/artwork:text-purple-400 transition-colors duration-500 text-2xl">
                                                {isLabelNode ? 'album' : 'music_note'}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {/* Primary / Secondary Image */}
                            <img
                                key={`${currentImageUrl}-${imageErrorRetryCount}`}
                                ref={imgRef}
                                src={currentImageUrl}
                                alt={getArtistDisplayName(details, node)}
                                decoding="async"
                                className={`relative w-full h-full object-cover block scale-[1.07] group-hover/artwork:scale-[1.10] transition-[opacity,transform,scale] duration-300 ease-out ${imgLoaded ? 'opacity-100 z-20' : 'opacity-0 z-0'}`}
                                onLoad={() => setImgLoaded(true)}
                                onError={handleImageError}
                            />
                            <div
                                data-testid="artist-artwork-bezel"
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-black/60 group-hover/artwork:ring-white/25 transition-colors duration-300 print:ring-zinc-300"
                            />

                            {/* Architecture V40/V45.19: 30-Second iTunes Audio Preview Player (Aligned with displayed hero album when collectionId is verified; guarded off on static landing mockups to prevent mount-time fetches) */}
                            {!isStaticMockup && (
                                <AudioPreviewPlayer
                                    key={node.id}
                                    nodeId={node.id}
                                    artistName={getArtistDisplayName(details, node)}
                                    artworkUrl={currentImageUrl}
                                    previewUrl={details?.previewUrl}
                                    previewTrackName={details?.previewTrackName}
                                    previewCollectionId={details?.previewCollectionId}
                                    itunesArtistId={details?.itunesArtistId}
                                    heroCollectionId={heroTarget.collectionId}
                                    heroAlbumName={heroTarget.albumName}
                                    onPreviewResolved={handlePreviewResolved}
                                    className="print:hidden"
                                />
                            )}
                            {swapTriggerButton}
                        </div>
                    </>
                ) : (
                    <div
                        data-testid="artist-artwork-frame"
                        className={`w-40 h-40 sm:w-44 sm:h-44 flex-shrink-0 mx-auto bg-gradient-to-br from-zinc-800/40 to-zinc-900/80 overflow-hidden isolate relative rounded-xl z-10 flex items-center justify-center ${isFullScreenMode ? 'shadow-[0_48px_120px_0px_rgba(0,0,0,1),0_12px_40px_0px_rgba(0,0,0,0.9)]' : 'shadow-[0_12px_36px_0px_rgba(0,0,0,0.85),0_3px_8px_0px_rgba(0,0,0,0.65)]'}`}
                    >
                        <span className="text-8xl font-black text-white/5 uppercase select-none absolute bottom-0 right-0 translate-y-[14%] translate-x-[8%] leading-none">
                            {extractInitials(getArtistDisplayName(details, node))}
                        </span>
                        <div
                            data-testid="artist-artwork-bezel"
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12 group-hover/artwork:ring-white/30 transition-colors duration-300 print:ring-zinc-300"
                        />
                        {/* Architecture V40: 30-Second iTunes Audio Preview Player (Overlaid on initials; guarded off on static landing mockups) */}
                        {!isStaticMockup && (
                            <AudioPreviewPlayer
                                key={node.id}
                                nodeId={node.id}
                                artistName={getArtistDisplayName(details, node)}
                                artworkUrl={null}
                                previewUrl={details?.previewUrl}
                                previewTrackName={details?.previewTrackName}
                                previewCollectionId={details?.previewCollectionId}
                                itunesArtistId={details?.itunesArtistId}
                                heroCollectionId={heroTarget.collectionId}
                                heroAlbumName={heroTarget.albumName}
                                onPreviewResolved={handlePreviewResolved}
                                className="print:hidden"
                            />
                        )}
                        {swapTriggerButton}
                    </div>
                )}
                {canSwapArtistArtwork && (
                    <ArtworkSwitcherPopover
                        anchorRef={artworkSwapBtnRef}
                        isOpen={isArtworkSwitcherOpen}
                        onClose={() => setIsArtworkSwitcherOpen(false)}
                        artistName={getArtistDisplayName(details, node)}
                        itunesArtistId={details?.itunesArtistId}
                        countryIso={extractTrailingCountryIso(node.canonicalId || node.id)}
                        founded={details?.details?.founded}
                        discography={details?.discography}
                        currentCollectionId={heroTarget.collectionId}
                        currentImageUrl={details?.imageUrl}
                        canResetToDefault={details?.defaultImageUrl !== undefined}
                        isSmallScreen={isSmallScreen}
                        onSelectCover={(sel) => handleSwapSelection(sel)}
                        onResetToDefault={() => handleSwapSelection(null)}
                    />
                )}
            </div>
        );
    })() : null;

    const panelContent = (
        <>
            <div
                className={`flex flex-col ${isStaticMockup ? 'min-h-0 pb-6' : 'min-h-full'} ${isStaticMockup ? '' : isFullScreenMode ? '' : 'pb-[calc(env(safe-area-inset-bottom)+9.5rem)] md:pb-20'}`}
            >
                {isFullScreenMode ? (
                    <>
                        {/* Floating Slim Pill Overlay (zero in-flow height above editorial header) */}
                        <div
                            data-testid="zine-sticky-pill-anchor"
                            className="sticky top-2 z-40 h-9 -mb-9 w-full pointer-events-none print:hidden"
                        >
                            <div
                                data-testid="zine-sticky-pill"
                                aria-hidden={!isZineHeaderStuck}
                                className={`w-fit max-w-full bg-zinc-900/95 md:bg-zinc-900/80 md:backdrop-blur-md border border-zinc-700 rounded-full px-3 md:px-4 py-1.5 shadow-lg -ml-1 md:-ml-4 transition-opacity duration-150 ${
                                    isZineHeaderStuck
                                        ? 'opacity-100 pointer-events-auto'
                                        : 'opacity-0 pointer-events-none select-none'
                                }`}
                            >
                                <div
                                    onClick={isZineHeaderStuck ? handleCopyId : undefined}
                                    className="group/title flex items-center gap-2 cursor-copy w-fit max-w-full transition-all active:scale-[0.98] min-w-0"
                                    title={isZineHeaderStuck ? 'Click to copy name' : undefined}
                                >
                                    <span className="text-base font-medium text-white leading-snug py-0.5 break-words min-w-0">
                                        <HighlightedText text={getArtistDisplayName(details, node) || ''} query={searchQuery} />
                                    </span>
                                    <span
                                        data-testid="zine-sticky-copy-icon"
                                        className={`flex-shrink-0 items-center print:hidden transition-transform duration-200 ${isIdCopied
                                            ? 'inline-flex text-primary scale-110'
                                            : 'hidden group-hover/title:inline-flex text-zinc-500'
                                            }`}
                                    >
                                        <span className="material-symbols-outlined !text-[16px] leading-none">
                                            {isIdCopied ? 'check' : 'content_copy'}
                                        </span>
                                    </span>
                                </div>
                            </div>
                        </div>

                        {/* Track 1: Action Icons + Static Full-Size Editorial Header + Single-Line Kicker */}
                        <div className="flex flex-col">
                            <div ref={actionIconsRef} className="pt-3 print:hidden px-0 bg-transparent z-20 flex-shrink-0">
                                <div className="flex items-center justify-end gap-1 flex-shrink-0 w-fit ml-auto">
                                    {actionButtons}
                                </div>
                            </div>

                            {(() => {
                                const showStickyNotePrintBox = hasEntityNote && (isArtistNode || isLabelNode);
                                return (
                                    <div
                                        data-testid="zine-expanded-header"
                                        className={`relative z-10 flex-shrink-0 w-full zine-print-card-header zine-print-sticky-pill pt-2 pb-3${showStickyNotePrintBox ? ' zine-print-card-header-with-note' : ''}`}
                                    >
                                        <div className="flex flex-col gap-2 min-w-0 flex-1">
                                            <div className="flex items-center gap-2 min-w-0">
                                                <div
                                                    onClick={handleCopyId}
                                                    className="group/title flex items-center gap-2 cursor-copy w-fit max-w-full transition-all active:scale-[0.98] min-w-0"
                                                    title="Click to copy name"
                                                >
                                                    <h3 className={`zine-print-card-title ${headerSizeClass} text-white leading-[1.08] py-0.5 break-words min-w-0`}>
                                                        <HighlightedText text={getArtistDisplayName(details, node) || ''} query={searchQuery} />
                                                    </h3>
                                                    <span
                                                        data-testid="zine-title-copy-icon"
                                                        className={`flex-shrink-0 items-center print:hidden transition-transform duration-200 ${isIdCopied
                                                            ? 'inline-flex text-primary scale-110'
                                                            : 'hidden group-hover/title:inline-flex text-zinc-500'
                                                            }`}
                                                    >
                                                        <span className="material-symbols-outlined !text-[16px] leading-none">
                                                            {isIdCopied ? 'check' : 'content_copy'}
                                                        </span>
                                                    </span>
                                                </div>
                                            </div>
                                            {entityKickerZine}
                                        </div>
                                        {showStickyNotePrintBox && (
                                            <aside
                                                data-testid={`card-sticky-note-print-${nodeCanonicalKey}`}
                                                data-note-color={entityNoteColorKey}
                                                style={{
                                                    ['--postit-bg' as any]: entityNoteToken.paperHex,
                                                    ['--postit-ink' as any]: entityNoteToken.inkHex,
                                                    ['--postit-border' as any]: entityNoteToken.printBorderHex,
                                                    clipPath: 'polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)',
                                                }}
                                                className="hidden print:block relative zine-print-keep zine-print-sticky-note"
                                            >
                                                <svg
                                                    aria-hidden="true"
                                                    viewBox="0 0 10 10"
                                                    className="zine-print-sticky-note-fold"
                                                >
                                                    <polygon points="0,0 0,10 10,10" fill={entityNoteToken.foldHex} />
                                                </svg>
                                                <p className="zine-print-sticky-note-body">{cleanEntityNote}</p>
                                            </aside>
                                        )}
                                    </div>
                                );
                            })()}

                            <div
                                ref={sentinelRef}
                                data-testid="zine-header-sentinel"
                                className="w-full h-[1px] -mt-[1px] pointer-events-none"
                            />
                        </div>
                    </>
                ) : (
                    <>
                        {/* Unified Sticky Deep Cuts Header: full wrapped title at rest (scrollTop=0), single-line truncate on scroll */}
                        <div
                            ref={stickyHeaderRef}
                            data-testid="deep-cuts-sticky-header"
                            data-scrolled={isDeepCutsScrolledActive ? 'true' : 'false'}
                            style={isDeepCutsScrolledActive && compactMarginReserve > 0 ? { marginBottom: `${compactMarginReserve}px` } : undefined}
                            className={`sticky top-0 z-40 w-full flex-shrink-0 bg-zinc-900 border-b transition-colors duration-200 px-4 py-2 zine-print-card-header ${
                                isDeepCutsScrolledActive
                                    ? 'border-zinc-800/60'
                                    : 'border-transparent'
                            }`}
                        >
                            <div className={`flex justify-between gap-2 min-h-[32px] min-w-0 ${isDeepCutsScrolledActive ? 'items-center' : 'items-start'}`}>
                                <div className="flex-1 min-w-0 flex items-center">
                                    <div
                                        data-testid="deep-cuts-sticky-title"
                                        onClick={handleCopyId}
                                        className={`group/title inline-flex gap-1.5 max-w-full min-w-0 cursor-copy active:scale-[0.98] ${isDeepCutsScrolledActive ? 'items-center' : 'items-start'}`}
                                        title="Click to copy name"
                                    >
                                        <h3
                                            className={`font-medium text-white leading-snug min-w-0 transition-[font-size,line-height] duration-150 motion-reduce:transition-none ${
                                                isDeepCutsScrolledActive
                                                    ? 'text-base truncate'
                                                    : 'text-xl py-0.5 break-words'
                                            }`}
                                        >
                                            <HighlightedText text={resolvedArtistName || ''} query={searchQuery} />
                                        </h3>
                                        <span
                                            data-testid="deep-cuts-sticky-copy-icon"
                                            className={`flex-shrink-0 items-center transition-colors duration-200 print:hidden ${
                                                isDeepCutsScrolledActive ? '' : 'mt-1.5'
                                            } ${
                                                isIdCopied
                                                    ? 'inline-flex text-primary'
                                                    : 'hidden group-hover/title:inline-flex text-zinc-500'
                                            }`}
                                        >
                                            <span className="material-symbols-outlined !text-[16px] leading-none">
                                                {isIdCopied ? 'check' : 'content_copy'}
                                            </span>
                                        </span>
                                    </div>
                                </div>
                                <div
                                    data-testid="deep-cuts-sticky-actions"
                                    className="flex items-center justify-end gap-1 flex-shrink-0 print:hidden"
                                >
                                    {actionButtons}
                                </div>
                            </div>
                        </div>

                        {/* Line 1 of scrollable body: hairline scene kicker + ROOT/LIBRARY micro-pills */}
                        {entityKickerDeepCuts}
                        {details && isLocked && (
                            <div
                                data-testid="deep-cuts-header-divider"
                                className="mx-4 border-t border-zinc-800/60 flex-shrink-0"
                            />
                        )}
                    </>
                )}

                <div className={`flex-grow min-h-0 relative ${isFullScreenMode ? '-mx-2.5 px-2.5 pt-6 pb-6 overflow-x-clip' : 'px-4 pt-5 pb-8'}`}>
                    {isLoading && !isLocked && details && (
                        <div className={`absolute inset-0 z-30 flex flex-col items-center justify-center text-center space-y-8 h-full ${isFullScreenMode ? 'bg-zinc-900/50 backdrop-blur-sm' : 'bg-zinc-900/90 backdrop-blur-sm bg-zinc-900'}`}>
                            <LoadingSpinner
                                steps={DETAIL_THINKING_STEPS}
                                subtext="Typically takes 20–30 seconds to dig for details."
                            />
                        </div>
                    )}
                    {(!details || !isLocked) && (
                        <div className="">
                        {node.type === 'founded' || node.type === 'country' ? (
                            <div className="flex flex-col items-center justify-center text-center py-12 px-6 space-y-6 h-full bg-zinc-900 text-zinc-300">
                                <div className="w-16 h-16 rounded-full bg-zinc-800/80 flex items-center justify-center border border-zinc-700/50 shadow-inner">
                                    <span className="material-symbols-outlined text-zinc-400 !text-3xl select-none">
                                        {node.type === 'founded' ? 'calendar_today' : 'public'}
                                    </span>
                                </div>
                                <div className="space-y-2 max-w-full min-w-0">
                                    <h4 className="text-xl font-bold tracking-tight text-white max-w-full break-words">{node.label || node.id}</h4>
                                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F59E0B]">
                                        {node.type === 'founded' ? 'Founded Year' : 'Origin Location'}
                                    </p>
                                </div>
                                <p className="text-sm text-zinc-400 max-w-xs leading-relaxed">
                                    {node.type === 'founded'
                                        ? "Shows the year these connected artists formed or first became active."
                                        : "Shows where these connected artists come from."
                                    }
                                </p>
                            </div>
                        ) : isLoading ? (
                            <div className="flex flex-col items-center justify-center text-center py-12 space-y-8 h-full bg-zinc-900">
                                <LoadingSpinner
                                    steps={DETAIL_THINKING_STEPS}
                                    subtext="Typically takes 20–30 seconds to dig for details."
                                />
                            </div>
                        ) : isGlobalLoading ? (
                            <div className="flex flex-col items-center justify-center text-center py-12 space-y-8 h-full bg-zinc-900">
                                <LoadingSpinner
                                    steps={["Waiting for Connections to settle...", "Mapping relationships first...", "Synchronizing nodes..."]}
                                    subtext="Graph mapping takes priority. Details will follow."
                                />
                            </div>
                        ) : (
                            <div className="flex flex-col items-center justify-center text-center py-12 px-6 space-y-6 h-full bg-zinc-900 text-zinc-300">
                                <div className="w-16 h-16 rounded-full bg-zinc-850 flex items-center justify-center border border-zinc-800/50 shadow-inner">
                                    <span className="material-symbols-outlined text-zinc-400 !text-3xl select-none">
                                        music_note
                                    </span>
                                </div>
                                <div className="space-y-2 max-w-full min-w-0">
                                    <h4 className="text-xl font-bold tracking-tight text-white max-w-full break-words">{node.label || node.id}</h4>
                                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
                                        Data Unavailable
                                    </p>
                                </div>
                                <p className="text-sm text-zinc-500 max-w-xs leading-relaxed">
                                    Deep Cut details for this node could not be loaded.
                                </p>
                            </div>
                        )}
                        </div>
                    )}

                    {details && (() => {
                        const selectedWorksBlock = ((selectedWorksList.length > 0) || !isLabelNode) ? (() => {
                            const discographyHeading = isLabelNode
                                ? 'Key Catalog Releases'
                                : 'Selected Works';

                            return (
                            <div ref={discographySectionRef} data-testid="selected-works-section" className="zine-print-keep">
                                <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-widest">
                                    {discographyHeading}
                                </h4>
                                {selectedWorksList.length > 0 ? (() => {
                                    const discographyList = selectedWorksList;
                                    const hasAnySleeve =
                                        !isLabelNode &&
                                        !isPreRecordingClassical &&
                                        discographyList.some(
                                            (a) =>
                                                typeof a.artworkUrl100 === 'string' &&
                                                a.artworkUrl100.length > 0 &&
                                                !failedSleeveUrls.has(a.artworkUrl100)
                                        );
                                    const canCollapseDiscography = !isStaticMockup && discographyList.length > DISCOGRAPHY_INITIAL_CAP;
                                    const hiddenAlbumCount = Math.max(0, discographyList.length - DISCOGRAPHY_INITIAL_CAP);
                                    const essentialIndices = new Set<number>();
                                    if (!isLabelNode && discographyList.length >= 4) {
                                        for (let idx = 0; idx < discographyList.length && essentialIndices.size < 2; idx++) {
                                            if (discographyList[idx]?.isEssential === true) {
                                                essentialIndices.add(idx);
                                            }
                                        }
                                    }
                                    return (
                                        <>
                                            <div className="grid grid-cols-1 gap-2">
                                                {discographyList.map((album, i) => {
                                                    const isAlbumCopied = copiedKey === `album:${i}`;
                                                    const displayName = getArtistDisplayName(details, node);
                                                    const copyString = `${displayName} ${album.albumName}`.trim();
                                                    const hasVerifiedArtistImage =
                                                        typeof details.imageUrl === 'string' &&
                                                        details.imageUrl.startsWith('http') &&
                                                        details.imageUrl !== 'not-found';
                                                    const hasDirectCollectionId =
                                                        typeof album.itunesCollectionId === 'number' && album.itunesCollectionId > 0;
                                                    const hasVerifiedItunesAnchor = isPreRecordingClassical
                                                        ? hasDirectCollectionId
                                                        : (
                                                            hasDirectCollectionId ||
                                                            (typeof details.itunesArtistId === 'number' && details.itunesArtistId > 0) ||
                                                            hasVerifiedArtistImage
                                                        );
                                                    const sleeveUrl =
                                                        !isLabelNode &&
                                                        !isPreRecordingClassical &&
                                                        typeof album.artworkUrl100 === 'string' &&
                                                        album.artworkUrl100.length > 0 &&
                                                        !failedSleeveUrls.has(album.artworkUrl100)
                                                            ? album.artworkUrl100
                                                            : null;
                                                    const isPreviewUnavailable =
                                                        !isLabelNode &&
                                                        hasVerifiedItunesAnchor &&
                                                        isAlbumPreviewConfirmedUnavailable({
                                                            nodeId: node.id,
                                                            artistName: displayName,
                                                            albumName: album.albumName,
                                                            itunesCollectionId: album.itunesCollectionId,
                                                            countryIso: artistCountryIso,
                                                        });
                                                    const isHiddenOverflowRow = canCollapseDiscography && !isDiscographyExpanded && i >= DISCOGRAPHY_INITIAL_CAP;
                                                    const isEssentialPick = essentialIndices.has(i);
                                                    const rowKey = album.itunesCollectionId
                                                        ? `col-${album.itunesCollectionId}-${i}`
                                                        : `alb-${i}-${album.albumName}`;
                                                    return (
                                                        <div
                                                            key={rowKey}
                                                            data-testid={`essential-listening-row-${i}`}
                                                            className={`group/album w-full ${isHiddenOverflowRow ? 'hidden print:flex' : 'flex'} items-center ${hasAnySleeve ? 'gap-2.5' : 'gap-2'} border-b border-zinc-800/50 py-1.5 px-1 -mx-1 rounded-lg hover:bg-zinc-800/40 transition-colors`}
                                                        >
                                                            {sleeveUrl ? (
                                                                <div
                                                                    data-testid={`discography-sleeve-${i}`}
                                                                    className="relative isolate w-9 h-9 rounded-md overflow-hidden bg-zinc-900 shrink-0"
                                                                >
                                                                    <img
                                                                        src={sleeveUrl}
                                                                        alt={album.albumName}
                                                                        decoding="sync"
                                                                        onError={() =>
                                                                            setFailedSleeveUrls((prev) => {
                                                                                if (prev.has(sleeveUrl)) return prev;
                                                                                const next = new Set(prev);
                                                                                next.add(sleeveUrl);
                                                                                return next;
                                                                            })
                                                                        }
                                                                        className="w-full h-full object-cover block scale-[1.05]"
                                                                    />
                                                                    <div
                                                                        aria-hidden="true"
                                                                        className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12 group-hover/album:ring-white/30 transition-colors duration-200 print:ring-zinc-300"
                                                                    />
                                                                    {hasVerifiedItunesAnchor && (
                                                                        <AlbumAudioPreviewButton
                                                                            variant="sleeve"
                                                                            nodeId={node.id}
                                                                            albumIndex={i}
                                                                            artistName={displayName}
                                                                            albumName={album.albumName}
                                                                            artworkUrl={sleeveUrl}
                                                                            itunesArtistId={details.itunesArtistId}
                                                                            itunesCollectionId={album.itunesCollectionId}
                                                                            onUnavailableChange={handleAlbumUnavailableChange}
                                                                        />
                                                                    )}
                                                                </div>
                                                            ) : (
                                                                !isLabelNode && hasVerifiedItunesAnchor && (
                                                                    <span className={`print:hidden flex items-center justify-center shrink-0 ${hasAnySleeve ? 'w-9' : ''}`}>
                                                                        <AlbumAudioPreviewButton
                                                                            variant="circle"
                                                                            nodeId={node.id}
                                                                            albumIndex={i}
                                                                            artistName={displayName}
                                                                            albumName={album.albumName}
                                                                            artworkUrl={details?.imageUrl || null}
                                                                            itunesArtistId={details.itunesArtistId}
                                                                            itunesCollectionId={album.itunesCollectionId}
                                                                            onUnavailableChange={handleAlbumUnavailableChange}
                                                                        />
                                                                    </span>
                                                                )
                                                            )}
                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    copyWithFeedback(`album:${i}`, copyString, {
                                                                        event: 'Album Copied',
                                                                        params: { node_id: node.id, album: album.albumName }
                                                                    });
                                                                }}
                                                                className="flex-1 min-w-0 flex justify-between items-center gap-2 text-left cursor-pointer rounded focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:ring-inset"
                                                                title={`Click to copy "${copyString}"`}
                                                                aria-label={`Copy album ${album.albumName}`}
                                                            >
                                                                <div className="flex items-center gap-1.5 flex-1 min-w-0">
                                                                    <span className="text-zinc-200 group-hover/album:text-white px-0.5 tracking-normal text-sm truncate">
                                                                        {album.albumName}
                                                                    </span>
                                                                    <span className={`material-symbols-outlined !text-[15px] flex-shrink-0 transition-all duration-200 print:hidden ${
                                                                        isAlbumCopied ? 'text-primary opacity-100 scale-110' : 'text-zinc-500 opacity-0 group-hover/album:opacity-100'
                                                                    }`}>
                                                                        {isAlbumCopied ? 'check' : 'content_copy'}
                                                                    </span>
                                                                </div>
                                                                <div className="flex items-center gap-2 shrink-0">
                                                                    {isPreviewUnavailable && (
                                                                        <span
                                                                            data-testid={`album-no-preview-${i}`}
                                                                            className="text-[10px] font-medium text-zinc-500 whitespace-nowrap select-none print:hidden"
                                                                        >
                                                                            No preview
                                                                        </span>
                                                                    )}
                                                                    {isEssentialPick && (
                                                                        <Pill
                                                                            data-testid={`discography-essential-badge-${i}`}
                                                                            tone="primary"
                                                                            variant="outlined"
                                                                            size="xs"
                                                                            mono
                                                                            className="print:bg-transparent print:text-zinc-700 print:border-zinc-400"
                                                                        >
                                                                            Essential
                                                                        </Pill>
                                                                    )}
                                                                    <span className="text-zinc-500 font-mono text-[10px] tabular-nums">{album.releaseYear}</span>
                                                                </div>
                                                            </button>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            {canCollapseDiscography && (
                                                <div className="mt-3 flex justify-start print:hidden">
                                                    <Button
                                                        type="button"
                                                        variant="secondary"
                                                        size="sm"
                                                        data-testid="essential-listening-toggle"
                                                        aria-expanded={isDiscographyExpanded}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setIsDiscographyExpanded(prev => !prev);
                                                        }}
                                                    >
                                                        {isDiscographyExpanded ? 'Show less' : `Show ${hiddenAlbumCount} more`}
                                                    </Button>
                                                </div>
                                            )}
                                        </>
                                    );
                                })() : (
                                    <p className="text-xs text-zinc-500 italic leading-relaxed" data-testid="essential-listening-empty">
                                        No verified releases found in the digital catalog. Explore via YouTube or Bandcamp below.
                                    </p>
                                )}
                            </div>
                            );
                        })() : null;

                        const curatorNoteBlock = (isArtistNode || isLabelNode) && hasEntityNote ? (() => {
                            const postItStyle: React.CSSProperties = {
                                backgroundColor: entityNoteToken.paperHex,
                                color: entityNoteToken.inkHex,
                                clipPath: 'polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)',
                            };
                            const noteInner = (
                                <>
                                    <svg
                                        aria-hidden="true"
                                        viewBox="0 0 10 10"
                                        className="pointer-events-none absolute top-0 right-0 w-[10px] h-[10px]"
                                        style={{ filter: 'drop-shadow(-1px 1px 1px rgba(0, 0, 0, 0.18))' }}
                                    >
                                        <polygon points="0,0 0,10 10,10" fill={entityNoteToken.foldHex} />
                                    </svg>
                                    <p className={`${TypographyTokens.stickyNote} whitespace-pre-wrap break-words`}>
                                        {cleanEntityNote}
                                    </p>
                                </>
                            );
                            if (isGuest) {
                                return (
                                    <aside
                                        data-testid={`card-curator-note-${nodeCanonicalKey}`}
                                        data-note-color={entityNoteColorKey}
                                        aria-label={`Note for ${getArtistDisplayName(details, node)}`}
                                        style={postItStyle}
                                        className="print:hidden relative block w-fit max-w-full text-left rounded-none pl-3.5 pr-5 py-2.5 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.65)] select-text"
                                    >
                                        {noteInner}
                                    </aside>
                                );
                            }
                            return (
                                <button
                                    ref={inlineNoteTriggerRef}
                                    type="button"
                                    data-testid={`card-curator-note-${nodeCanonicalKey}`}
                                    data-note-color={entityNoteColorKey}
                                    data-sticky-note-trigger={nodeCanonicalKey}
                                    aria-haspopup="dialog"
                                    aria-expanded={Boolean(isStickyNoteOpen)}
                                    aria-label={`Edit note for ${getArtistDisplayName(details, node)}`}
                                    title="Click to edit note"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onToggleStickyNote?.('inline');
                                    }}
                                    style={postItStyle}
                                    className="print:hidden relative block w-fit max-w-full text-left rounded-none pl-3.5 pr-5 py-2.5 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.65)] hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary transition-[filter] cursor-pointer touch-manipulation"
                                >
                                    {noteInner}
                                </button>
                            );
                        })() : null;

                        return (
                        <div className={`space-y-6 text-zinc-300 ${isStaticMockup || isFullScreenMode ? 'pb-0' : 'pb-16'}`}>
                            {curatorNoteBlock}
                            {gravityBlock}
                            {artworkBlock}
                            <div className="space-y-6">

                            {(() => {
                                const quoteSeen = new Set<string>();
                                const renderMetadataSegments = (
                                    segments: ReturnType<typeof matchCommaSeparatedGenreTokens>,
                                    fallbackText: string,
                                    firstLoopTestId: string
                                ) => {
                                    if (segments.length === 0) return fallbackText;
                                    let assignedFirstTestId = false;
                                    return segments.map((seg, idx) => {
                                        if (seg.markers.length === 0) {
                                            return <React.Fragment key={`meta-p-${idx}`}>{seg.text}</React.Fragment>;
                                        }
                                        const testId = assignedFirstTestId ? undefined : firstLoopTestId;
                                        assignedFirstTestId = true;
                                        return (
                                            <MarkerLoop
                                                key={`meta-m-${idx}`}
                                                testId={testId}
                                                seedText={seg.text.trim() || seg.text}
                                                markers={seg.markers}
                                            >
                                                {seg.text}
                                            </MarkerLoop>
                                        );
                                    });
                                };

                                const quoteBlock = effectiveQuoteText ? (
                                    <div className="pt-2 relative z-10">
                                        <p
                                            data-testid="curator-summary-quote"
                                            className={`italic text-zinc-100 font-serif tracking-tight ${isFullScreenMode ? 'leading-tight text-xl' : 'leading-snug text-base md:text-lg'}`}
                                        >
                                            "{renderAnnotatedTextString(effectiveQuoteText, searchQuery, bioMarkerRules, quoteSeen, quoteMarkerBudget, 'quote')}"
                                        </p>
                                    </div>
                                ) : null;

                                const memberSeen = new Set<string>();
                                const canCollapseMembers =
                                    !isStaticMockup &&
                                    !isLabelNode &&
                                    Array.isArray(details.members) &&
                                    details.members.length > MEMBERS_INITIAL_CAP;
                                const hiddenMembersCount =
                                    !isLabelNode && Array.isArray(details.members)
                                        ? Math.max(0, details.members.length - MEMBERS_INITIAL_CAP)
                                        : 0;
                                const membersBlock = !isLabelNode && details.members && details.members.length > 0 ? (
                                    <div data-testid="members-section">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-widest">Members</h4>
                                        <ul className="space-y-2">
                                            {details.members.map((m, idx) => {
                                                const rawMemberText = typeof m === 'string' ? m : ((m as any)?.name || '');
                                                const cleanName = extractPersonDisplayName(rawMemberText) || rawMemberText.replace(/\s*\(.*?\)/g, '').trim();
                                                const nameStartIdx = cleanName ? rawMemberText.toLowerCase().indexOf(cleanName.toLowerCase()) : -1;
                                                const memberNamePart = nameStartIdx >= 0 ? rawMemberText.slice(0, nameStartIdx + cleanName.length) : rawMemberText;
                                                const memberSuffixPart = nameStartIdx >= 0 ? rawMemberText.slice(nameStartIdx + cleanName.length) : '';
                                                const sharedPeers = effectiveSharedMembersIndex.getSharedPeersForMember(node.canonicalId || node.id, rawMemberText);
                                                const isShared = sharedPeers.length > 0;
                                                const isMemberCopied = copiedKey === `member:${idx}`;
                                                const isHiddenOverflowRow = canCollapseMembers && !isMembersExpanded && idx >= MEMBERS_INITIAL_CAP;
                                                return (
                                                    <li
                                                        key={idx}
                                                        data-testid={`member-row-${idx}`}
                                                        className={isHiddenOverflowRow ? 'hidden print:block' : 'block'}
                                                    >
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                copyWithFeedback(`member:${idx}`, cleanName, {
                                                                    event: 'Member Name Copied',
                                                                    params: { node_id: node.id, member: cleanName }
                                                                });
                                                            }}
                                                            className="inline text-left text-sm leading-snug transition-colors cursor-pointer group/member rounded focus:outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/50 focus-visible:ring-inset"
                                                            title={`Click to copy "${cleanName}"`}
                                                            aria-label={`Copy member name ${cleanName}`}
                                                        >
                                                            <span className="text-zinc-200 group-hover/member:text-white transition-colors">
                                                                {renderAnnotatedTextString(memberNamePart, searchQuery, memberKeywordRules, memberSeen, undefined, `mem-${idx}`)}
                                                            </span>
                                                            {memberSuffixPart && (
                                                                <span className="text-zinc-500">
                                                                    {renderAnnotatedTextString(memberSuffixPart, searchQuery, memberKeywordRules, memberSeen, undefined, `memsuf-${idx}`)}
                                                                </span>
                                                            )}
                                                            {isMemberCopied && (
                                                                <span className="material-symbols-outlined !text-[14px] text-primary ml-1 align-middle select-none inline-block animate-in fade-in zoom-in-75 duration-150">
                                                                    check
                                                                </span>
                                                            )}
                                                        </button>
                                                        {isShared && (
                                                            <p
                                                                data-testid={`shared-member-links-${idx}`}
                                                                className="mt-0.5 text-xs text-zinc-500 leading-snug"
                                                            >
                                                                Also in{' '}
                                                                {sharedPeers.map((peer, peerIdx) => (
                                                                    <React.Fragment key={peer.canonicalId}>
                                                                        {peerIdx > 0 && ', '}
                                                                        <button
                                                                            type="button"
                                                                            data-testid={`shared-member-link-${idx}-${peer.canonicalId}`}
                                                                            aria-label={`View ${peer.displayName} in Deep Cuts`}
                                                                            onClick={(e) => {
                                                                                e.stopPropagation();
                                                                                onNodeClick(peer.node, true);
                                                                            }}
                                                                            className="inline text-left text-primary font-normal hover:underline decoration-primary/70 underline-offset-2 focus-visible:outline-none focus-visible:underline cursor-pointer"
                                                                        >
                                                                            {peer.displayName}
                                                                        </button>
                                                                    </React.Fragment>
                                                                ))}
                                                            </p>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                        {canCollapseMembers && (
                                            <div className="mt-3 flex justify-start print:hidden">
                                                <Button
                                                    type="button"
                                                    variant="secondary"
                                                    size="sm"
                                                    data-testid="members-expand-toggle"
                                                    aria-expanded={isMembersExpanded}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setIsMembersExpanded((prev) => !prev);
                                                    }}
                                                >
                                                    {isMembersExpanded ? 'Show less' : `Show ${hiddenMembersCount} more`}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                ) : null;

                                const renderMarkerScope = (children: React.ReactNode) =>
                                    isFullScreenMode ? (
                                        <div className="space-y-6 overflow-visible">{children}</div>
                                    ) : (
                                        <MarkerAnnotationSurface
                                            spotlightMarkerId={activeSpotlightId}
                                            onMarkerInkActivate={handleCardMarkerInkActivate}
                                            className="space-y-6 overflow-visible"
                                        >
                                            {children}
                                        </MarkerAnnotationSurface>
                                    );

                                if (isArtistNode) {
                                    return renderMarkerScope(
                                <>
                                {quoteBlock}
                                <div className="grid grid-cols-3 gap-x-4 gap-y-4 py-4 -mx-2.5 px-2.5 border-b border-zinc-800/50 zine-print-keep overflow-visible">
                                    {/* Row 1: Label | Genre | Style */}
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Label</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {associatedLabels
                                                ? renderMetadataSegments(labelTokenSegments, associatedLabels, 'metadata-loop-label')
                                                : 'Unknown'}
                                        </p>
                                    </div>
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Genre</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {details.details?.genre
                                                ? renderMetadataSegments(genreTokenSegments, details.details.genre, 'metadata-loop-genre')
                                                : 'Unknown'}
                                        </p>
                                    </div>
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Style</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {(details.details?.style || (details as any)?.style) ? (
                                                <MarkerLoop
                                                    testId="metadata-loop-style"
                                                    seedText={details.details?.style || (details as any)?.style}
                                                    markers={metadataFieldMarkers.style}
                                                >
                                                    {details.details?.style || (details as any)?.style}
                                                </MarkerLoop>
                                            ) : 'Unknown'}
                                        </p>
                                    </div>

                                    {/* Row 2: Origin | Founded | (Empty <div>) */}
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Origin</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {details.details?.origin
                                                ? renderMetadataSegments(originTokenSegments, details.details.origin, 'metadata-loop-origin')
                                                : 'Unknown'}
                                        </p>
                                    </div>
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Founded</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {details.details?.founded ? (
                                                <MarkerLoop
                                                    testId="metadata-loop-founded"
                                                    seedText={details.details.founded}
                                                    markers={metadataFieldMarkers.founded}
                                                >
                                                    {details.details.founded}
                                                </MarkerLoop>
                                            ) : 'Unknown'}
                                        </p>
                                    </div>
                                    <div className="min-w-0" aria-hidden="true" />
                                </div>

                            <div className="space-y-4">
                                <h4 className="font-bold text-zinc-500 text-[10px] uppercase tracking-[0.2em]">Bio</h4>
                                <div className={`leading-relaxed text-zinc-300 markdown-bio ${isFullScreenMode ? 'text-base font-normal' : 'text-sm'} ${isHero ? 'column-count-1 md:column-count-2 md:gap-12' : ''}`}>
                                    {renderBioMarkdown(details.summary)}
                                </div>
                            </div>
                            {selectedWorksBlock}
                            {membersBlock}
                                </>
                                    );
                                }

                                return renderMarkerScope(
                                <>
                                {quoteBlock}
                                <div className="grid grid-cols-3 gap-x-4 py-4 -mx-2.5 px-2.5 border-b border-zinc-800/50 zine-print-keep overflow-visible">
                                    {/* Row 1: Genre | Origin | Founded (Label card: metadata + BIO only, title unmarked) */}
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Genre</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {details.details?.genre
                                                ? renderMetadataSegments(genreTokenSegments, details.details.genre, 'metadata-loop-genre')
                                                : 'Unknown'}
                                        </p>
                                    </div>
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Origin</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {details.details?.origin
                                                ? renderMetadataSegments(originTokenSegments, details.details.origin, 'metadata-loop-origin')
                                                : 'Unknown'}
                                        </p>
                                    </div>
                                    <div className="min-w-0 overflow-visible">
                                        <h4 className="font-semibold text-zinc-500 mb-2 text-[10px] uppercase tracking-[0.2em]">Founded</h4>
                                        <p className="text-sm font-normal text-zinc-200 break-words leading-snug">
                                            {details.details?.founded ? (
                                                <MarkerLoop
                                                    testId="metadata-loop-founded"
                                                    seedText={details.details.founded}
                                                    markers={metadataFieldMarkers.founded}
                                                >
                                                    {details.details.founded}
                                                </MarkerLoop>
                                            ) : 'Unknown'}
                                        </p>
                                    </div>
                                </div>

                            <div className="space-y-4">
                                <h4 className="font-bold text-zinc-500 text-[10px] uppercase tracking-[0.2em]">Bio</h4>
                                <div className={`leading-relaxed text-zinc-300 markdown-bio ${isFullScreenMode ? 'text-base font-normal' : 'text-sm'} ${isHero ? 'column-count-1 md:column-count-2 md:gap-12' : ''}`}>
                                    {renderBioMarkdown(recoverFlattenedLabelBio(details.summary))}
                                </div>
                            </div>
                                </>
                                );
                            })()}

                            {!isFullScreenMode && (
                                <MarkerInkPopover
                                    anchorEl={inkPopoverState?.anchorEl ?? null}
                                    markers={inkPopoverState?.markers ?? []}
                                    spotlightMarkerId={soloMarkerId}
                                    onSelectMarker={handleCardSelectMarker}
                                    onClearSolo={handleCardClearSolo}
                                    onClosePopover={handleCardClosePopover}
                                />
                            )}

                            {(() => {
                                const filteredNotableArtists = getFilteredNotableArtists(details, node, isLabelNode);
                                if (filteredNotableArtists.length === 0) return null;

                                return (
                                    <div className="zine-print-keep">
                                        <h4 className="font-semibold text-zinc-500 mb-3 text-[10px] uppercase tracking-widest">
                                            {isLabelNode ? 'Released Artists' : 'Scene Circle'}
                                        </h4>
                                        <div className="flex flex-wrap gap-2">
                                            {filteredNotableArtists.map(artistName => {
                                                const normalizedArtist = normalizeArtistId(artistName);
                                                const existingNode = effectiveArtistGraphNodes.find(n =>
                                                    isArtistIdMatch(n.id, artistName)
                                                );
                                                const isExistingInGraph = !!existingNode;
                                                const canNavigateToNode = isExistingInGraph && Boolean(existingNode);
                                                const canStashOffBoard = !isExistingInGraph && (!isGuest || Boolean(user && onStashArtist));

                                                if (canNavigateToNode) {
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={artistName}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (onNodeClick && existingNode) {
                                                                    onNodeClick(existingNode);
                                                                }
                                                            }}
                                                            className="border py-1.5 px-4 transition-[color,background-color,border-color,transform] touch-manipulation active:scale-95 text-sm flex items-center gap-1.5 rounded-xl cursor-pointer border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700"
                                                        >
                                                            <span className="truncate tracking-normal">{artistName}</span>
                                                            <span className="material-symbols-outlined !text-[14px] text-primary">check_circle</span>
                                                        </button>
                                                    );
                                                }

                                                if (canStashOffBoard) {
                                                    return (
                                                        <button
                                                            type="button"
                                                            key={artistName}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                if (onStashArtist) {
                                                                    onStashArtist(artistName);
                                                                } else if (!isGuest) {
                                                                    onAddArtist(normalizedArtist);
                                                                }
                                                            }}
                                                            className="border py-1.5 px-4 transition-[color,background-color,border-color,transform] touch-manipulation active:scale-95 text-sm flex items-center gap-1.5 rounded-xl cursor-pointer border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-white hover:bg-zinc-800 hover:border-zinc-700"
                                                        >
                                                            <span className="truncate tracking-normal">{artistName}</span>
                                                            <StackIcon className="!text-[14px] opacity-70" />
                                                        </button>
                                                    );
                                                }

                                                return (
                                                    <div
                                                        key={artistName}
                                                        className="border border-zinc-800 bg-zinc-900/50 text-zinc-500 py-1.5 px-4 text-sm rounded-xl"
                                                    >
                                                        <span className="truncate px-0.5 tracking-normal">{artistName}</span>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                );
                            })()}

                            {isLabelNode ? selectedWorksBlock : null}

                            {!isStaticMockup && links.purchase.length > 0 && (
                                <div className="pt-6 print:hidden">
                                    <button
                                        onClick={() => setIsCatalogOpen(!isCatalogOpen)}
                                        className="flex w-full items-center justify-between font-semibold text-zinc-500 text-[10px] uppercase tracking-widest mb-4 hover:text-zinc-300 transition-[color,transform] touch-manipulation active:scale-[0.99]"
                                    >
                                        <span>{isLabelNode ? 'Label Catalog' : 'Artist Catalog'}</span>
                                        <span className="material-symbols-outlined !text-[16px]">
                                            {isCatalogOpen ? 'expand_less' : 'expand_more'}
                                        </span>
                                    </button>
                                    {isCatalogOpen && (
                                        <div
                                            data-testid="deep-cuts-catalog-container"
                                            className="p-4 rounded-xl bg-zinc-950/40 border border-zinc-800"
                                        >
                                            <div className="flex flex-col gap-3">
                                                {/* Watch on YouTube button (Hidden for labels) */}
                                                {!isLabelNode && (() => {
                                                    const artistDisplay = getArtistDisplayName(details, node);
                                                    const rawGenre = details.details?.genre || (node as any)?.genre;
                                                    const youtubeVideoId = details.youtubeVideoId;
                                                    const youtubeUrl = youtubeVideoId && youtubeVideoId.length === 11
                                                        ? `https://www.youtube.com/watch?v=${youtubeVideoId}`
                                                        : buildYoutubeSearchUrl(artistDisplay, rawGenre);

                                                    return (
                                                        <a
                                                            href={youtubeUrl}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            onClick={() => audioController.pause()}
                                                            className="flex items-center justify-start px-4 h-9 rounded-xl font-medium transition-[color,background-color,border-color,transform] touch-manipulation active:scale-[0.98] bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white border border-zinc-700 hover:border-zinc-600 relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                                                        >
                                                            <div className="flex items-center gap-3">
                                                                <span className="material-symbols-outlined !text-[18px]">
                                                                    play_circle
                                                                </span>
                                                                <span className="px-0.5 tracking-normal text-sm">
                                                                    YouTube
                                                                </span>
                                                            </div>
                                                        </a>
                                                    );
                                                })()}

                                                {links.purchase.map((link, i) => {
                                                    const isBandcamp = /bandcamp/i.test(link.site);
                                                    return (
                                                        <a
                                                            key={i}
                                                            href={link.url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            onClick={isBandcamp ? () => audioController.pause() : undefined}
                                                            className="flex items-center justify-start px-4 h-9 rounded-xl font-medium transition-[color,background-color,border-color,transform] touch-manipulation active:scale-[0.98] bg-zinc-900 text-zinc-400 hover:bg-zinc-800 hover:text-white border border-zinc-700 hover:border-zinc-600 relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                                                        >
                                                            <div className="flex items-center gap-3">
                                                                {isBandcamp ? (
                                                                    <BandcampIcon className="w-[18px] h-[18px] flex-shrink-0" />
                                                                ) : (
                                                                    <span className="material-symbols-outlined !text-[18px]">
                                                                        public
                                                                    </span>
                                                                )}
                                                                <span className="px-0.5 tracking-normal text-sm">
                                                                    {isBandcamp ? 'Bandcamp' : link.site}
                                                                </span>
                                                            </div>
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}


                            {!isStaticMockup && (
                                <div className="pt-6 border-t border-zinc-800 print:hidden">
                                    <button
                                        onClick={() => setIsConnectionsOpen(!isConnectionsOpen)}
                                        className="flex w-full items-center justify-between font-semibold text-zinc-500 text-[10px] uppercase tracking-widest mb-4 hover:text-zinc-300 transition-[color,transform] touch-manipulation active:scale-[0.99]"
                                    >
                                        <span>Q&A</span>
                                        <span className="material-symbols-outlined !text-[16px]">
                                            {isConnectionsOpen ? 'expand_less' : 'expand_more'}
                                        </span>
                                    </button>
                                    {isConnectionsOpen && (
                                        <div className="flex flex-col">
                                            <div
                                                data-testid="deep-cuts-connections-container"
                                                className="flex flex-col p-4 rounded-xl bg-zinc-950/40 border border-zinc-800"
                                            >
                                                        <div ref={chatContainerRef} className={`max-h-80 sm:max-h-96 overflow-y-auto space-y-4 scrollbar-thin scrollbar-thumb-zinc-800 pr-1 ${chatHistory.length === 0 ? 'hidden' : 'mb-4'}`}>
                                                            {chatHistory.length === 0 ? null : (
                                                                chatHistory.map((msg, i) => {
                                                                    const shouldLinkifyQa =
                                                                        msg.role === 'model' &&
                                                                        !(isChatLoading && i === chatHistory.length - 1) &&
                                                                        qaArtistLinkIndex.length > 0;
                                                                    const qaSegments = shouldLinkifyQa
                                                                        ? tokenizeQaMessageWithArtistLinks(msg.text, qaArtistLinkIndex)
                                                                        : null;
                                                                    return (
                                                                    <div key={i} className={`flex flex-col group relative ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                                                                        <div className={`max-w-[90%] px-4 py-2 text-sm break-words whitespace-pre-line ${msg.role === 'user' ? 'bg-zinc-800 text-zinc-200 border-r-4 border-primary' : 'bg-zinc-900/50 text-zinc-300 border-l-4 border-zinc-600 shadow-sm'} rounded-xl`}>
                                                                            {qaSegments ? qaSegments.map((seg, segIdx) => (
                                                                                seg.type === 'artist' ? (
                                                                                    <button
                                                                                        key={segIdx}
                                                                                        type="button"
                                                                                        data-testid={`qa-artist-link-${stripSceneNamespace(seg.node.canonicalId || seg.node.id)}`}
                                                                                        data-resolved-node-id={seg.node.id}
                                                                                        aria-label={`View ${seg.text} in Deep Cuts`}
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            onNodeClick(seg.node, true);
                                                                                        }}
                                                                                        className="inline text-left text-primary font-normal hover:underline decoration-primary/70 underline-offset-2 focus-visible:outline-none focus-visible:underline cursor-pointer"
                                                                                    >
                                                                                        {seg.text}
                                                                                    </button>
                                                                                ) : (
                                                                                    <React.Fragment key={segIdx}>{seg.text}</React.Fragment>
                                                                                )
                                                                            )) : msg.text}
                                                                        </div>
                                                                        {msg.timestamp && (
                                                                            <span className="font-mono text-xs text-zinc-300 font-normal mt-1 px-1 flex items-center gap-2">
                                                                                {formatSystemTimestamp(msg.timestamp)}
                                                                                {(onDeleteMessageById || onDeleteMessage) && (
                                                                                    <button
                                                                                        onClick={() => onDeleteMessageById ? onDeleteMessageById(node.id, i) : onDeleteMessage?.(i)}
                                                                                        className="opacity-0 group-hover:opacity-100 text-red-500/70 hover:text-red-400 transition-opacity p-0.5 inline-flex items-center"
                                                                                        title="Delete Message"
                                                                                    >
                                                                                        <span className="material-symbols-outlined !text-[12px] leading-none">delete</span>
                                                                                    </button>
                                                                                )}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    );
                                                                })
                                                            )}
                                                            {isChatLoading && (
                                                                <div className="flex items-start">
                                                                    <div className="bg-zinc-900 border-l-4 border-primary px-4 py-2 flex items-center gap-2 rounded-xl">
                                                                        <div className="flex gap-1">
                                                                            <div className="w-1 h-1 bg-primary rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></div>
                                                                            <div className="w-1 h-1 bg-primary rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></div>
                                                                            <div className="w-1 h-1 bg-primary rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></div>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>

                                                        <div className="flex justify-between items-center mb-3">
                                                            <SegmentedTextToggle
                                                                value={chatMode}
                                                                onChange={(val) => onChatModeChangeById ? onChatModeChangeById(node.id, val as 'instant' | 'live') : onChatModeChange?.(val as 'instant' | 'live')}
                                                                options={[
                                                                    { id: 'instant', label: 'Instant' },
                                                                    { id: 'live', label: 'Deep Web' }
                                                                ]}
                                                                className="w-[180px] h-8"
                                                            />
                                                            <div className="flex items-center gap-3">
                                                                {(onClearChatById || onClearChat) && chatHistory.length > 0 && (
                                                                    <button
                                                                        onClick={() => {
                                                                            chatDictation.stop({ flushInterim: false });
                                                                            if (onClearChatById) {
                                                                                onClearChatById(node.id);
                                                                            } else {
                                                                                onClearChat?.();
                                                                            }
                                                                        }}
                                                                        className="px-3 py-1.5 text-[10px] text-zinc-500 hover:text-red-400 hover:bg-red-500/10 uppercase tracking-widest font-semibold rounded-lg transition-colors border border-transparent flex items-center justify-center"
                                                                    >
                                                                        Clear Chat
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>

                                                        <div className="relative min-h-[160px] flex flex-col">
                                                            {chatMode === 'live' ? (
                                                                isGuest ? (
                                                                    <div
                                                                        data-testid="guest-deep-web-gate"
                                                                        className="flex-1 flex flex-col justify-between gap-4 rounded-xl border border-zinc-800/80 bg-zinc-900/50 p-4"
                                                                    >
                                                                        <p className="text-sm text-zinc-300 leading-relaxed">
                                                                            Ask open-ended questions grounded in live web sources. Save this Zcene to unlock Deep Web answers and keep your chat history.
                                                                        </p>
                                                                        <Button
                                                                            type="button"
                                                                            variant="primary"
                                                                            size="md"
                                                                            fullWidth
                                                                            data-testid="guest-deep-connections-cta"
                                                                            onClick={() => onAuthRequest?.()}
                                                                        >
                                                                            {user ? (
                                                                                <>
                                                                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="flex-shrink-0">
                                                                                        <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
                                                                                        <line x1="12" y1="11" x2="12" y2="17" />
                                                                                        <line x1="9" y1="14" x2="15" y2="14" />
                                                                                    </svg>
                                                                                    <span>Save to my Zcenes</span>
                                                                                </>
                                                                            ) : (
                                                                                <span>Sign in to save</span>
                                                                            )}
                                                                        </Button>
                                                                    </div>
                                                                ) : (
                                                                <div className="flex flex-col flex-1 gap-2">
                                                                    <div className="relative flex-1 flex flex-col">
                                                                        <textarea
                                                                            maxLength={INPUT_LIMITS.DEEP_WEB_CHAT}
                                                                            value={displayedChatInput}
                                                                            onChange={(e) => {
                                                                                if (chatDictation.interimTranscript) {
                                                                                    chatDictation.clearInterim();
                                                                                }
                                                                                setChatInput(e.target.value.slice(0, INPUT_LIMITS.DEEP_WEB_CHAT));
                                                                            }}
                                                                            onKeyDown={handleKeyDown}
                                                                            placeholder={(() => {
                                                                                const qaTargetName = getArtistDisplayName(details, node);
                                                                                return qaTargetName ? `Ask Deep Web about ${qaTargetName}...` : 'Ask Deep Web anything...';
                                                                            })()}
                                                                            className={`flex-1 w-full h-full ${SurfaceBorderTokens.recessedInput} pt-2.5 pb-12 pl-4 pr-11 text-sm text-white placeholder:text-zinc-500 transition-all rounded-xl resize-none scrollbar-thin scrollbar-thumb-zinc-700`}
                                                                        />
                                                                        {displayedChatInput && (
                                                                            <button
                                                                                type="button"
                                                                                onMouseDown={(e) => e.preventDefault()}
                                                                                onClick={() => {
                                                                                    chatDictation.stop({ flushInterim: false });
                                                                                    setChatInput('');
                                                                                }}
                                                                                className="absolute right-2 top-2 w-7 h-7 flex flex-shrink-0 items-center justify-center text-zinc-500 hover:text-white transition-colors rounded-lg cursor-pointer"
                                                                                title="Clear message"
                                                                                aria-label="Clear message"
                                                                            >
                                                                                <span className="material-symbols-outlined !text-[18px]">close</span>
                                                                            </button>
                                                                        )}
                                                                        <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
                                                                            {chatDictation.isSupported && (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={chatDictation.toggle}
                                                                                    className={`w-8 h-8 flex flex-shrink-0 items-center justify-center transition-all rounded-xl cursor-pointer ${
                                                                                        chatDictation.isListening
                                                                                            ? 'bg-red-500/15 border border-red-500/50 text-red-400 hover:bg-red-500/25'
                                                                                            : 'text-zinc-400 hover:text-white hover:bg-zinc-800/80'
                                                                                    }`}
                                                                                    title={chatDictation.isListening ? 'Stop voice input' : 'Voice input'}
                                                                                    aria-label={chatDictation.isListening ? 'Stop dictation' : 'Start dictation'}
                                                                                >
                                                                                    {chatDictation.isListening ? (
                                                                                        <span className="material-symbols-outlined !text-[18px]" style={{ fontVariationSettings: "'FILL' 1" }}>stop</span>
                                                                                    ) : (
                                                                                        <span className="material-symbols-outlined !text-[20px]">mic</span>
                                                                                    )}
                                                                                </button>
                                                                            )}
                                                                            <button
                                                                                type="button"
                                                                                onClick={handleSend}
                                                                                disabled={!displayedChatInput.trim() || isChatLoading}
                                                                                className={`w-8 h-8 flex flex-shrink-0 items-center justify-center transition-all duration-300 rounded-xl ${!displayedChatInput.trim() || isChatLoading
                                                                                    ? 'bg-zinc-800 text-zinc-600'
                                                                                    : 'bg-white text-brand-black hover:scale-105 active:scale-95 cursor-pointer'
                                                                                    }`}
                                                                                title="Send"
                                                                            >
                                                                                <span className="material-symbols-outlined !text-[22px]">arrow_upward</span>
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                    <div className="flex justify-between items-center px-1">
                                                                        {(() => {
                                                                            const isSessionUnlockedAndActive = hasActiveDeepWebSession && liveMessageCount < 3;
                                                                            const displayedMessagesUsed = isSessionUnlockedAndActive
                                                                                ? Math.min(3, Math.max(0, liveMessageCount))
                                                                                : (hasActiveDeepWebSession && liveMessageCount >= 3 ? 3 : 0);
                                                                            return (
                                                                                <div className="text-[10px] text-zinc-500 font-mono tracking-widest flex items-center gap-1">
                                                                                    <span className={`w-1.5 h-1.5 rounded-full ${isSessionUnlockedAndActive ? 'bg-primary' : 'bg-red-500 animate-pulse'}`}></span>
                                                                                    {displayedMessagesUsed} / 3 Messages
                                                                                </div>
                                                                            );
                                                                        })()}
                                                                        <div className="flex items-center gap-2">
                                                                            {chatDictation.isListening && (
                                                                                <div className="text-[10px] text-red-400 font-mono tracking-wider flex items-center gap-1.5">
                                                                                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse"></span>
                                                                                    Listening...
                                                                                </div>
                                                                            )}
                                                                            {displayedChatInput.length >= 400 && (
                                                                                <span data-testid="deep-web-chat-counter" className="text-[10px] font-mono text-zinc-500">
                                                                                    {displayedChatInput.length}/{INPUT_LIMITS.DEEP_WEB_CHAT}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                                )
                                                            ) : (
                                                                <div className="flex flex-col items-start gap-2.5">
                                                                    {!isLabelNode && connectionDropdownGroups.length > 0 && (
                                                                        <div
                                                                            ref={connectionMenuRef}
                                                                            className={`relative w-full max-w-full ${isConnectionMenuOpen ? 'z-50' : 'z-10'}`}
                                                                        >
                                                                            <button
                                                                                type="button"
                                                                                aria-label="What is the connection to"
                                                                                aria-haspopup="listbox"
                                                                                aria-expanded={isConnectionMenuOpen}
                                                                                disabled={isChatLoading}
                                                                                onClick={() => {
                                                                                    if (!isConnectionMenuOpen && connectionMenuRef.current && typeof window !== 'undefined') {
                                                                                        const rect = connectionMenuRef.current.getBoundingClientRect();
                                                                                        const spaceBelow = window.innerHeight - rect.bottom;
                                                                                        setConnectionMenuFlipUp(spaceBelow < 240 && rect.top > 240);
                                                                                    }
                                                                                    setIsConnectionMenuOpen(prev => !prev);
                                                                                }}
                                                                                className={`w-fit max-w-full inline-flex items-center gap-2 px-4 py-1.5 ${
                                                                                    isConnectionMenuOpen
                                                                                        ? `${SurfaceBorderTokens.interactiveChromeOpen} text-white`
                                                                                        : `${SurfaceBorderTokens.interactiveChrome} text-zinc-300 hover:text-white`
                                                                                } transition-colors text-xs rounded-full cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 disabled:opacity-50`}
                                                                            >
                                                                                <span className="truncate">What is the connection to...</span>
                                                                                <span
                                                                                    className={`material-symbols-outlined !text-[14px] shrink-0 text-zinc-400 transition-transform duration-150 ${
                                                                                        isConnectionMenuOpen ? 'rotate-180' : ''
                                                                                    }`}
                                                                                >
                                                                                    expand_more
                                                                                </span>
                                                                            </button>
                                                                            {isConnectionMenuOpen && (
                                                                                <div
                                                                                    role="listbox"
                                                                                    aria-label="Select artist to compare"
                                                                                    className={`absolute left-0 ${
                                                                                        connectionMenuFlipUp ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                                                                                    } z-[70] min-w-60 w-max max-w-full rounded-xl ${SurfaceBorderTokens.recessedWell} shadow-2xl antialiased`}
                                                                                >
                                                                                    <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5 rounded-xl bg-zinc-950 scrollbar-thin scrollbar-thumb-zinc-800">
                                                                                        {connectionDropdownGroups.map((group, groupIdx) => (
                                                                                            <div key={group.label}>
                                                                                                {groupIdx > 0 && <div className={`${SurfaceBorderTokens.menuDivider} my-1.5`} />}
                                                                                                <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                                                                                                    {group.label}
                                                                                                </div>
                                                                                                {group.peers.map(peer => {
                                                                                                    const query = `What is the connection to ${peer}?`;
                                                                                                    const isPeerClicked = clickedChips.has(query);
                                                                                                    return (
                                                                                                        <button
                                                                                                            key={`${group.label}-${peer}`}
                                                                                                            type="button"
                                                                                                            role="option"
                                                                                                            aria-selected={isPeerClicked}
                                                                                                            disabled={isChatLoading}
                                                                                                            title={peer}
                                                                                                            onClick={() => {
                                                                                                                setClickedChips(prev => new Set(prev).add(query));
                                                                                                                setIsConnectionMenuOpen(false);
                                                                                                                if (onSendMessageById) {
                                                                                                                    onSendMessageById(node.id, query);
                                                                                                                } else {
                                                                                                                    onSendMessage?.(query);
                                                                                                                }
                                                                                                            }}
                                                                                                            className={`w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50 ${
                                                                                                                isPeerClicked
                                                                                                                    ? 'text-zinc-500 hover:bg-zinc-800 hover:text-zinc-300'
                                                                                                                    : 'text-zinc-300 hover:bg-zinc-800 hover:text-zinc-200'
                                                                                                            }`}
                                                                                                        >
                                                                                                            <span className="truncate min-w-0">{peer}</span>
                                                                                                            {isPeerClicked && (
                                                                                                                <span className="material-symbols-outlined !text-[14px] text-zinc-500 shrink-0">check</span>
                                                                                                            )}
                                                                                                        </button>
                                                                                                    );
                                                                                                })}
                                                                                            </div>
                                                                                        ))}
                                                                                    </div>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    )}
                                                                    <div className="flex flex-wrap gap-2 w-full">
                                                                        {qaChipPlan.eligibleChips.map((chip, idx) => {
                                                                            const isClicked = clickedChips.has(chip);
                                                                            return (
                                                                                <button
                                                                                    key={`${chip}-${idx}`}
                                                                                    onClick={() => {
                                                                                        setClickedChips(prev => new Set(prev).add(chip));
                                                                                        if (onSendMessageById) {
                                                                                            onSendMessageById(node.id, chip);
                                                                                        } else {
                                                                                            onSendMessage?.(chip);
                                                                                        }
                                                                                    }}
                                                                                    disabled={isChatLoading}
                                                                                    className={`px-4 py-1.5 transition-colors text-xs rounded-full disabled:opacity-50 text-left flex items-center gap-1 ${isClicked
                                                                                        ? 'border bg-zinc-950 border-zinc-800 text-zinc-600 cursor-default'
                                                                                        : `${SurfaceBorderTokens.interactiveChrome} text-zinc-400 hover:text-white`
                                                                                        }`}
                                                                                >
                                                                                    {chip}
                                                                                    {isClicked && <span className="material-symbols-outlined !text-[12px] opacity-70">check</span>}
                                                                                </button>
                                                                            );
                                                                        })}
                                                                    </div>
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                    )}
                                </div>
                            )}
                            </div>
                        </div>
                        );
                    })()}
                </div>
            </div>


        </>
    );

    if (isFullScreenMode) {
        return (
            <div
                key="magazine-card"
                className="w-full min-w-[320px] bg-transparent relative break-words h-fit overflow-y-visible mb-4 md:mb-6 break-inside-avoid"
                style={{ '--scene-accent': localDominantColor } as React.CSSProperties}
            >
                {panelContent}
            </div>
        );
    }

    return (
        <div
            key="side-panel"
            ref={panelScrollRef}
            className={`w-full min-w-[320px] bg-zinc-900 relative break-words ${isStaticMockup ? 'h-auto overflow-hidden' : 'h-full overflow-y-auto scrollbar-thin scrollbar-thumb-zinc-800'} border border-zinc-900`}
            style={{ overscrollBehaviorY: 'contain', '--scene-accent': localDominantColor } as React.CSSProperties}
            onScroll={isStaticMockup ? undefined : handleSidePanelScroll}
        >
            {panelContent}
        </div>
    );
};

export const NodeDetailsCard = React.memo(NodeDetailsCardInner);

// --- EDIT ZINE MODE: ADAPTIVE 3-COLUMN EDITORIAL IMAGES ---

/**
 * Strictly threshold-gated read-time recovery for already-saved V48.0 Record Label bios
 * whose paragraph breaks were flattened. Healthy bios with existing paragraph breaks pass through untouched.
 */
export function recoverFlattenedLabelBio(summary?: string): string {
    if (!summary || typeof summary !== 'string') return '';
    if (summary.includes('\n\n')) return summary;
    const trimmed = summary.trim();
    if (trimmed.length <= 480) return summary;
    const hasInlineList = /\n[ \t]*[•*-][ \t]+/.test(trimmed);
    const sentences = splitSentencesSafely(trimmed);
    if (!hasInlineList && sentences.length < 5) return summary;
    return hasInlineList ? sanitizeZineEditorialMarkdown(trimmed) : chunkOversizedProseParagraph(trimmed);
}

export const splitMarkdownIntoEditorialBlocks = (markdown: string): string[] => {
    if (!markdown || typeof markdown !== 'string') return [];
    const normalized = normalizeMarkdownLineBreaks(markdown);
    const rawBlocks = normalized
        .replace(/\r\n/g, '\n')
        .trim()
        .split(/\n{2,}/)
        .map((block) => block.trim())
        .filter(Boolean);

    const startsWithListMarker = (block: string) => /^([-*•]|\d+\.)\s/m.test(block.trim());
    const fused: string[] = [];

    for (let i = 0; i < rawBlocks.length; i++) {
        let current = rawBlocks[i];
        if (
            current.endsWith(':') &&
            !startsWithListMarker(current) &&
            i + 1 < rawBlocks.length &&
            startsWithListMarker(rawBlocks[i + 1])
        ) {
            current = `${current}\n\n${rawBlocks[i + 1]}`;
            i++;
            while (i + 1 < rawBlocks.length && startsWithListMarker(rawBlocks[i + 1])) {
                current = `${current}\n\n${rawBlocks[i + 1]}`;
                i++;
            }
        }
        fused.push(current);
    }
    return fused;
};

export const estimateEditorialBlockHeight = (block: string, hasImage?: boolean): number => {
    if (!block && !hasImage) return 0;
    const lines = (block || '').trim().split('\n');
    let textLines = 0;
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) {
            textLines += 1.0;
            continue;
        }
        if (/^([-*•]|\d+\.)\s/.test(line)) {
            const content = line.replace(/^([-*•]|\d+\.)\s+/, '');
            textLines += Math.max(1, Math.ceil(content.length / 42)) + 0.8;
        } else {
            textLines += Math.max(1, Math.ceil(line.length / 45));
        }
    }
    return textLines + (hasImage ? 12.5 : 0);
};

export const partitionBlockIndicesIntoThreeColumns = (
    blocks: string[],
    images?: (ZineEditorialImageEntry | null | undefined)[]
): [number[], number[], number[]] => {
    if (blocks.length === 0) return [[], [], []];
    if (blocks.length === 1) return [[0], [], []];
    if (blocks.length === 2) return [[0], [1], []];
    if (blocks.length === 3) return [[0], [1], [2]];

    const n = blocks.length;
    const normalizedImages = normalizeZineImages(images);
    const hasAnyImage = Boolean(
        normalizedImages &&
        blocks.some((_, idx) => Boolean(resolveZineImageSlot(normalizedImages[idx])?.url))
    );
    const heights = blocks.map((b, idx) => {
        const hasImage = Boolean(resolveZineImageSlot(normalizedImages?.[idx])?.url);
        return estimateEditorialBlockHeight(b, hasImage);
    });

    const prefix: number[] = [0];
    for (let k = 0; k < n; k++) {
        prefix.push(prefix[k] + heights[k]);
    }
    const total = prefix[n];

    let bestI = 1;
    let bestJ = 2;
    let bestScore = Infinity;

    for (let i = 1; i < n - 1; i++) {
        const h1 = prefix[i];
        for (let j = i + 1; j < n; j++) {
            const h2 = prefix[j] - prefix[i];
            const h3 = total - prefix[j];

            // 1. Strict editorial invariant: H1 >= H2 >= H3
            // Strongly penalize any partition where Col 2 hangs lower than Col 1
            // or Col 3 hangs lower than Col 2 / Col 1.
            let orderViolation = 0;
            if (h2 > h1) {
                orderViolation += (h2 - h1) * 20.0 + 12.0;
            }
            if (h3 > h2) {
                orderViolation += (h3 - h2) * 25.0 + 12.0;
            }
            if (h3 > h1) {
                orderViolation += (h3 - h1) * 35.0 + 16.0;
            }

            // 2. Active 3-column height balance: pull Col 2 and Col 3 up to finish
            // closely beneath Col 1 without violating H1 >= H2 >= H3.
            const spread12 = Math.abs(h1 - h2);
            const spread13 = Math.max(0, h1 - h3);
            const spread23 = Math.abs(h2 - h3);

            // 3. Column 3 Underflow Guard on a single closing paragraph
            let underflowPenalty = 0;
            if (j === n - 1) {
                const col2WithPrev = total - prefix[n - 2];
                const colTargetBudget = total / 3;
                if (col2WithPrev <= colTargetBudget) {
                    const avg12 = (h1 + h2) / 2;
                    const underflowThreshold = 0.45 * avg12;
                    underflowPenalty = Math.max(0, underflowThreshold - h3) * 15.0;
                }
            }

            // 4. Block-count regularization: strong tie-breaker for unillustrated spreads,
            // gentle tie-breaker when images are present so visual image height governs column cuts.
            const count1 = i;
            const count2 = j - i;
            const count3 = n - j;
            const targetCount = n / 3;
            const blockCountDev =
                Math.abs(count1 - targetCount) +
                Math.abs(count2 - targetCount) +
                Math.abs(count3 - targetCount);
            const blockCountPenalty = blockCountDev * (hasAnyImage ? 0.15 : 1.5);

            const score =
                orderViolation +
                spread12 * 1.0 +
                spread13 * 0.85 +
                spread23 * 0.25 +
                underflowPenalty +
                blockCountPenalty;

            if (score < bestScore) {
                bestScore = score;
                bestI = i;
                bestJ = j;
            }
        }
    }

    // Stage 2: Starved-Column-3 Rescue (only when Stage 1 strands a single short closing block in Col 3)
    const bestH1 = prefix[bestI];
    const bestH2 = prefix[bestJ] - prefix[bestI];
    const bestH3 = total - prefix[bestJ];
    const bestMaxH = Math.max(bestH1, bestH2, bestH3);

    if (n >= 5 && bestJ === n - 1 && bestH3 < 0.35 * bestMaxH) {
        let rescueI = bestI;
        let rescueJ = bestJ;
        let bestRescueScore = Infinity;

        for (let i = 1; i < n - 1; i++) {
            const h1 = prefix[i];
            for (let j = i + 1; j < n - 1; j++) {
                const h2 = prefix[j] - prefix[i];
                const h3 = total - prefix[j];
                const maxH = Math.max(h1, h2, h3);
                const minH = Math.min(h1, h2, h3);

                if (minH < 0.40 * maxH || maxH > bestMaxH * 1.05) {
                    continue;
                }
                if (h3 > h1 * 1.40) {
                    continue;
                }

                const heightRange = maxH - minH;
                const leftAnchorPenalty =
                    Math.max(0, h2 - h1) * 1.5 +
                    Math.max(0, h3 - h1) * 1.0;
                const rescueScore = heightRange * 2.0 + maxH * 1.0 + leftAnchorPenalty;

                if (rescueScore < bestRescueScore) {
                    bestRescueScore = rescueScore;
                    rescueI = i;
                    rescueJ = j;
                }
            }
        }

        if (bestRescueScore < Infinity) {
            bestI = rescueI;
            bestJ = rescueJ;
        }
    }

    const indices = blocks.map((_, idx) => idx);
    return [
        indices.slice(0, bestI),
        indices.slice(bestI, bestJ),
        indices.slice(bestJ)
    ];
};

export const partitionBlocksIntoThreeColumns = (
    blocks: string[],
    images?: (ZineEditorialImageEntry | null | undefined)[]
): [string[], string[], string[]] => {
    const [c0, c1, c2] = partitionBlockIndicesIntoThreeColumns(blocks, images);
    return [
        c0.map((idx) => blocks[idx]),
        c1.map((idx) => blocks[idx]),
        c2.map((idx) => blocks[idx]),
    ];
};

type ZineViewportTier = 'mobile' | 'tablet' | 'desktop';

const resolveZineViewportTier = (isSmallScreen: boolean): ZineViewportTier => {
    if (isSmallScreen) return 'mobile';
    if (typeof window !== 'undefined' && typeof window.innerWidth === 'number') {
        if (window.innerWidth < 768) return 'mobile';
        if (window.innerWidth < 1024) return 'tablet';
    }
    return 'desktop';
};

const useZineViewportTier = (isSmallScreen: boolean): ZineViewportTier => {
    const [tier, setTier] = useState<ZineViewportTier>(() => resolveZineViewportTier(isSmallScreen));

    useEffect(() => {
        const updateTier = () => setTier(resolveZineViewportTier(isSmallScreen));
        updateTier();
        if (typeof window === 'undefined') return;
        window.addEventListener('resize', updateTier);
        return () => window.removeEventListener('resize', updateTier);
    }, [isSmallScreen]);

    return tier;
};

export function formatZinePrintDocumentTitle(rawTitle?: string | null): string {
    const cleaned = (rawTitle || '')
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!cleaned || /^untitled zcene$/i.test(cleaned)) {
        return 'Zcene - Music Discovery Zine';
    }
    return `Zcene - ${cleaned}`;
}

export function prepareZineHeroImagesForPrint(
    container: HTMLElement | null,
    timeoutMs = 2500
): Promise<void> | null {
    if (!container) return null;
    const heroImgs = Array.from(
        container.querySelectorAll<HTMLImageElement>('img[data-zine-hero-img="true"]')
    );
    const unloadedImgs: HTMLImageElement[] = [];

    for (const img of heroImgs) {
        img.loading = 'eager';
        img.setAttribute('loading', 'eager');
        img.decoding = 'sync';
        // Never attach load/error listeners to an image where complete === true
        // (avoids stalling print for 2.5s on already-complete broken images or jsdom).
        if (!img.complete) {
            unloadedImgs.push(img);
        }
    }

    if (unloadedImgs.length === 0) {
        return null;
    }

    return new Promise<void>((resolve) => {
        let settled = false;
        const cleanups: Array<() => void> = [];
        let timeoutId: ReturnType<typeof setTimeout> | null = null;

        const finish = () => {
            if (settled) return;
            settled = true;
            if (timeoutId !== null) {
                clearTimeout(timeoutId);
                timeoutId = null;
            }
            for (const cleanup of cleanups) {
                cleanup();
            }
            resolve();
        };

        const waiters = unloadedImgs.map(
            (img) =>
                new Promise<void>((resolveImg) => {
                    let done = false;
                    const cleanup = () => {
                        img.removeEventListener('load', onLoad);
                        img.removeEventListener('error', onError);
                    };
                    cleanups.push(cleanup);

                    const settleImg = () => {
                        if (done) return;
                        done = true;
                        cleanup();
                        resolveImg();
                    };

                    const onLoad = () => {
                        if (img.naturalWidth > 0 && typeof img.decode === 'function') {
                            img.decode().catch(() => {}).finally(settleImg);
                        } else {
                            settleImg();
                        }
                    };

                    const onError = () => {
                        settleImg();
                    };

                    img.addEventListener('load', onLoad, { once: true });
                    img.addEventListener('error', onError, { once: true });
                })
        );

        timeoutId = setTimeout(finish, timeoutMs);
        Promise.allSettled(waiters).then(finish);
    });
}

interface ZineEditorialHeadingProps {
    level: 'h1' | 'h2';
    sectionKey: 'overarching' | string;
    customTitle?: string;
    defaultTitle: string;
    emptyAddLabel?: string;
    maxLength?: number;
    isEditingZine: boolean;
    onSaveTitle?: (title: string | null) => void;
    onRegisterCommit?: (commitFn: (() => void) | null) => void;
}

export const ZineEditorialHeading: React.FC<ZineEditorialHeadingProps> = ({
    level,
    sectionKey,
    customTitle,
    defaultTitle,
    emptyAddLabel,
    maxLength,
    isEditingZine,
    onSaveTitle,
    onRegisterCommit,
}) => {
    const effectiveMaxLength = maxLength ?? INPUT_LIMITS.ZINE_TITLE;
    const cleanCustom = normalizeZineTitle(customTitle) || '';
    const displayTitle = cleanCustom || defaultTitle;
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [draftTitle, setDraftTitle] = useState((cleanCustom || defaultTitle).slice(0, effectiveMaxLength));
    const draftTitleRef = useRef(draftTitle);
    draftTitleRef.current = draftTitle;
    const isEscapingRef = useRef(false);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    const resizeTextarea = useCallback(() => {
        const el = inputRef.current;
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
    }, []);

    useEffect(() => {
        if (!isEditingZine) {
            setIsEditorOpen(false);
        }
    }, [isEditingZine]);

    useEffect(() => {
        const nextBaseline = (cleanCustom || defaultTitle).slice(0, effectiveMaxLength);
        setDraftTitle(nextBaseline);
        draftTitleRef.current = nextBaseline;
    }, [cleanCustom, defaultTitle, effectiveMaxLength]);

    useLayoutEffect(() => {
        if (!isEditorOpen) return;
        resizeTextarea();
    }, [isEditorOpen, draftTitle, level, resizeTextarea]);

    useEffect(() => {
        if (!isEditorOpen || typeof window === 'undefined') return;
        window.addEventListener('resize', resizeTextarea);
        return () => window.removeEventListener('resize', resizeTextarea);
    }, [isEditorOpen, resizeTextarea]);

    const handleOpenEdit = () => {
        isEscapingRef.current = false;
        const initialDraft = (cleanCustom || defaultTitle).slice(0, effectiveMaxLength);
        draftTitleRef.current = initialDraft;
        flushSync(() => {
            setDraftTitle(initialDraft);
            setIsEditorOpen(true);
        });
        if (inputRef.current) {
            resizeTextarea();
            inputRef.current.focus();
            inputRef.current.select();
        }
    };

    const handleReset = () => {
        setIsEditorOpen(false);
        const resetValue = defaultTitle.slice(0, effectiveMaxLength);
        draftTitleRef.current = resetValue;
        setDraftTitle(resetValue);
        onSaveTitle?.(null);
    };

    const cancelEdit = useCallback(() => {
        const baseline = (cleanCustom || defaultTitle).slice(0, effectiveMaxLength);
        draftTitleRef.current = baseline;
        setIsEditorOpen(false);
        setDraftTitle(baseline);
    }, [cleanCustom, defaultTitle, effectiveMaxLength]);

    const commitDraft = useCallback(() => {
        const normalized = normalizeZineTitle(draftTitleRef.current)?.slice(0, effectiveMaxLength).trim();
        setIsEditorOpen(false);
        if (!normalized || (defaultTitle && normalized === defaultTitle)) {
            onSaveTitle?.(null);
        } else {
            onSaveTitle?.(normalized);
        }
    }, [defaultTitle, effectiveMaxLength, onSaveTitle]);

    const commitIfDirty = useCallback(() => {
        const rawNormalized = normalizeZineTitle(draftTitleRef.current)?.slice(0, effectiveMaxLength).trim() || '';
        const baseline = (cleanCustom || defaultTitle).slice(0, effectiveMaxLength).trim();
        setIsEditorOpen(false);
        if (rawNormalized === baseline) {
            return;
        }
        if (!rawNormalized || (defaultTitle && rawNormalized === defaultTitle)) {
            onSaveTitle?.(null);
        } else {
            onSaveTitle?.(rawNormalized);
        }
    }, [cleanCustom, defaultTitle, effectiveMaxLength, onSaveTitle]);

    useEffect(() => {
        if (!onRegisterCommit) return;
        if (isEditorOpen) {
            onRegisterCommit(commitIfDirty);
        } else {
            onRegisterCommit(null);
        }
        return () => {
            onRegisterCommit(null);
        };
    }, [isEditorOpen, commitIfDirty, onRegisterCommit]);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        commitDraft();
    };

    const headingTextClasses = level === 'h1'
        ? 'text-4xl lg:text-7xl font-bold tracking-tighter text-white leading-tight'
        : 'text-3xl lg:text-5xl font-bold tracking-tight text-white leading-tight';
    const headingSpacingClasses = level === 'h1'
        ? 'mb-6 lg:mb-8'
        : 'mb-5 lg:mb-6';
    const headingClasses = `${headingTextClasses} ${headingSpacingClasses}`;

    // Reading Mode or Guest Mode
    if (!isEditingZine || !onSaveTitle) {
        if (!displayTitle) {
            return null;
        }
        if (level === 'h1') {
            return (
                <h1
                    data-testid={`zine-heading-${sectionKey}`}
                    data-zine-anchor={`heading:${sectionKey}`}
                    className={headingClasses}
                    style={{ wordBreak: 'break-word' }}
                >
                    {displayTitle}
                </h1>
            );
        }
        return (
            <h2
                data-testid={`zine-heading-${sectionKey}`}
                data-zine-anchor={`heading:${sectionKey}`}
                className={headingClasses}
                style={{ wordBreak: 'break-word' }}
            >
                {displayTitle}
            </h2>
        );
    }

    if (isEditorOpen) {
        return (
            <form
                onSubmit={handleSubmit}
                data-testid={`zine-heading-form-${sectionKey}`}
                data-zine-anchor={`heading:${sectionKey}`}
                className={`${headingSpacingClasses} max-w-full`}
            >
                <div className="inline-grid grid-cols-1 max-w-full min-w-[8ch] align-top">
                    <span
                        aria-hidden="true"
                        style={{ wordBreak: 'break-word' }}
                        className={`${headingTextClasses} col-start-1 row-start-1 invisible whitespace-pre-wrap px-2.5 py-1 -mx-2.5 -my-1 pointer-events-none`}
                    >
                        {(draftTitle || defaultTitle || 'Add scene name...') + '\u200b'}
                    </span>
                    <textarea
                        ref={inputRef}
                        rows={1}
                        autoFocus
                        maxLength={effectiveMaxLength}
                        data-testid={`zine-heading-input-${sectionKey}`}
                        placeholder={defaultTitle || 'Add scene name...'}
                        value={draftTitle}
                        onChange={(e) => {
                            const singleLine = e.target.value.replace(/[\r\n]+/g, ' ').slice(0, effectiveMaxLength);
                            draftTitleRef.current = singleLine;
                            setDraftTitle(singleLine);
                        }}
                        onBlur={() => {
                            if (isEscapingRef.current) {
                                isEscapingRef.current = false;
                                return;
                            }
                            commitIfDirty();
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                commitDraft();
                            } else if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                isEscapingRef.current = true;
                                cancelEdit();
                            }
                        }}
                        style={{ wordBreak: 'break-word' }}
                        className={`${headingTextClasses} col-start-1 row-start-1 block w-full resize-none overflow-hidden bg-transparent px-2.5 py-1 -mx-2.5 -my-1 rounded-xl border border-transparent focus:bg-zinc-950/75 focus:ring-1 focus:ring-primary focus:outline-none placeholder:text-zinc-600 transition-colors`}
                    />
                </div>
                <div className="mt-1.5 flex items-center">
                    <span
                        data-testid={`zine-heading-counter-${sectionKey}`}
                        className="text-[10px] font-mono text-zinc-500 tabular-nums"
                    >
                        {draftTitle.length}/{effectiveMaxLength}
                    </span>
                </div>
            </form>
        );
    }

    // Edit Mode, Empty Baseline (e.g., Single-Scene Subhead with no curatedSceneName / customName)
    if (!displayTitle) {
        if (!emptyAddLabel) return null;
        return (
            <div className="mb-6 lg:mb-8" data-testid={`zine-heading-container-${sectionKey}`}>
                <button
                    type="button"
                    data-testid={`zine-heading-add-${sectionKey}`}
                    onClick={handleOpenEdit}
                    className="h-8 rounded-xl border border-dashed border-zinc-700/80 bg-zinc-900/40 hover:border-primary/60 hover:bg-zinc-900/70 transition-colors px-3.5 text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                    <span className="material-symbols-outlined !text-[16px]">edit</span>
                    <span>{emptyAddLabel}</span>
                </button>
            </div>
        );
    }

    // Edit Mode, Resting State: Directly clickable heading + Edit/Reset buttons
    const restingHeadingProps = {
        'data-testid': `zine-heading-${sectionKey}`,
        'data-zine-anchor': `heading:${sectionKey}`,
        role: 'button' as const,
        tabIndex: 0,
        title: 'Click to edit title',
        onClick: handleOpenEdit,
        onKeyDown: (e: React.KeyboardEvent<HTMLHeadingElement>) => {
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                handleOpenEdit();
            }
        },
        className: `${headingTextClasses} cursor-text rounded-xl px-2.5 py-1 -mx-2.5 -my-1 border border-transparent hover:bg-zinc-900/50 hover:border-zinc-800 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary transition-colors`,
        style: { wordBreak: 'break-word' as const },
    };
    return (
        <div
            className="group mb-6 lg:mb-8"
            data-testid={`zine-heading-container-${sectionKey}`}
        >
            <div className="flex items-baseline flex-wrap gap-3">
                {level === 'h1' ? (
                    <h1 {...restingHeadingProps}>
                        {displayTitle}
                    </h1>
                ) : (
                    <h2 {...restingHeadingProps}>
                        {displayTitle}
                    </h2>
                )}
                <div className="inline-flex items-center gap-2 mb-2">
                    <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        iconPosition="left"
                        data-testid={`zine-heading-edit-btn-${sectionKey}`}
                        onClick={handleOpenEdit}
                    >
                        <span className="material-symbols-outlined !text-[14px]">edit</span>
                        <span>Edit Title</span>
                    </Button>
                    {cleanCustom && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            data-testid={`zine-heading-quick-reset-${sectionKey}`}
                            onClick={handleReset}
                            title="Reset to default title"
                            className="!px-2.5 text-zinc-500 hover:text-amber-400"
                        >
                            Reset
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
};

export interface ZineChapterListenButtonProps {
    chapterId: string;
    isPlaying: boolean;
    isPaused: boolean;
    isLoading: boolean;
    onClick: () => void;
    testId: string;
    ariaLabel: string;
}

/**
 * Quiet inline per-chapter Listen trigger.
 * Uses rounded-xl (matching Compact Header Utility Controls in /design) with
 * an invisible mobile touch halo for comfortable tapping.
 */
export const ZineChapterListenButton: React.FC<ZineChapterListenButtonProps> = ({
    chapterId,
    isPlaying,
    isPaused,
    isLoading,
    onClick,
    testId,
    ariaLabel,
}) => {
    const isActive = isPlaying || isPaused || isLoading;
    return (
        <button
            type="button"
            data-testid={testId}
            data-chapter-id={chapterId}
            disabled={isLoading}
            onClick={onClick}
            aria-label={ariaLabel}
            aria-pressed={isPlaying}
            className={`h-7 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 print:hidden transition-colors cursor-pointer relative before:absolute before:inset-[-4px] before:content-[''] md:before:content-none disabled:opacity-70 disabled:cursor-wait ${
                isActive
                    ? 'border-primary/60 bg-primary/10 text-primary hover:bg-primary/20'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-400 hover:text-white hover:border-zinc-700 hover:bg-zinc-800/70'
            }`}
        >
            {isLoading ? (
                <>
                    <Spinner size="xs" tone="primary" />
                    <span>Preparing...</span>
                </>
            ) : (
                <>
                    <span className="material-symbols-outlined !text-[15px] leading-none">
                        {isPlaying ? 'pause' : isPaused ? 'play_arrow' : 'headphones'}
                    </span>
                    <span>{isPlaying ? 'Pause' : isPaused ? 'Resume' : 'Listen'}</span>
                </>
            )}
        </button>
    );
};

export interface BuildZineAudioChaptersParams {
    scenes: ProjectScene[];
    sanitizedOverarchingRationale: string;
    sanitizedSingleRationale: string;
    activeSceneFilterKey: string | null;
    activeOverlapSceneKeys: string[] | null;
    isAllBridgesFilterActive: boolean;
    singleSceneTitle: string;
    getSceneChapterTitle: (scene: ProjectScene, idx: number) => string;
    getSceneChapterArtwork?: (scene: ProjectScene, idx: number) => string | null;
}

/**
 * Deterministically maps the visible Zine scope to an ordered narration queue
 * using strictly curated editorial markdown (excluding Personal Notes and custom titles
 * from hashed speech input).
 */
export function buildZineAudioChapters({
    scenes,
    sanitizedOverarchingRationale,
    sanitizedSingleRationale,
    activeSceneFilterKey,
    activeOverlapSceneKeys,
    isAllBridgesFilterActive,
    singleSceneTitle,
    getSceneChapterTitle,
    getSceneChapterArtwork,
}: BuildZineAudioChaptersParams): ZineNarrationChapterItem[] {
    const chapters: ZineNarrationChapterItem[] = [];

    if (scenes.length >= 2) {
        const showOverarching = !activeSceneFilterKey && !activeOverlapSceneKeys;
        if (showOverarching && sanitizedOverarchingRationale.trim().length >= 20) {
            chapters.push({
                id: 'overarching',
                sectionKey: 'overarching',
                chapterLabel: 'Overarching Zine',
                rawMarkdown: sanitizedOverarchingRationale,
                artworkUrl: null,
            });
        }

        if (!isAllBridgesFilterActive) {
            scenes.forEach((scene, idx) => {
                const sceneKey = scene.sceneId || scene.id || `scene-${idx + 1}`;
                if (activeSceneFilterKey && activeSceneFilterKey !== sceneKey) return;
                if (activeOverlapSceneKeys && !activeOverlapSceneKeys.includes(sceneKey)) return;
                const cleanedMarkdown = sanitizeZineEditorialMarkdown(
                    scene.synthesisRationale,
                    scene.graphData?.nodes?.length
                );
                if (!cleanedMarkdown || cleanedMarkdown.trim().length < 20) return;
                const chapterTitle = getSceneChapterTitle(scene, idx);
                const sceneOrdinal =
                    (typeof scene?.sceneIndex === 'number' && Number.isFinite(scene.sceneIndex) && scene.sceneIndex >= 0
                        ? Math.floor(scene.sceneIndex)
                        : idx) + 1;
                const scenePrefix = `Scene ${sceneOrdinal}`;
                const trimmedTitle = (chapterTitle || '').trim();
                const isRedundantDefault =
                    !trimmedTitle || trimmedTitle.toLowerCase() === scenePrefix.toLowerCase();
                chapters.push({
                    id: sceneKey,
                    sectionKey: sceneKey,
                    chapterLabel: isRedundantDefault ? scenePrefix : `${scenePrefix} · ${trimmedTitle}`,
                    rawMarkdown: cleanedMarkdown,
                    artworkUrl:
                        scene.isAutoBridge === true
                            ? null
                            : (getSceneChapterArtwork?.(scene, idx) ?? null),
                });
            });
        }
        return chapters;
    }

    if (sanitizedSingleRationale.trim().length >= 20) {
        const singleScene = scenes[0];
        const singleSceneKey = singleScene?.sceneId || singleScene?.id || 'scene-1';
        chapters.push({
            id: singleSceneKey,
            sectionKey: singleSceneKey,
            chapterLabel: singleSceneTitle || 'Zine Editorial',
            rawMarkdown: sanitizedSingleRationale,
            artworkUrl:
                singleScene && singleScene.isAutoBridge !== true
                    ? (getSceneChapterArtwork?.(singleScene, 0) ?? null)
                    : null,
        });
    }

    return chapters;
}

export interface ZineIntroNoteProps {
    sectionKey: string;
    intro?: string;
    isEditingZine: boolean;
    onSaveIntro?: (intro: string | null) => void;
}

export const ZineIntroNote: React.FC<ZineIntroNoteProps> = ({
    sectionKey,
    intro,
    isEditingZine,
    onSaveIntro,
}) => {
    const cleanIntro = normalizeZineIntro(intro) || '';
    const [isEditorOpen, setIsEditorOpen] = useState(false);
    const [draftIntro, setDraftIntro] = useState(cleanIntro);
    const composerRef = useRef<PersonalNoteComposerHandle | null>(null);

    useEffect(() => {
        if (!isEditingZine) {
            composerRef.current?.stopDiscard();
            setIsEditorOpen(false);
        }
    }, [isEditingZine]);

    useEffect(() => {
        setDraftIntro(cleanIntro);
    }, [cleanIntro]);

    if (!isEditingZine || !onSaveIntro) {
        if (!cleanIntro) return null;
        return (
            <aside className="mb-8 lg:mb-10 zine-print-keep">
                <p
                    data-testid={`zine-intro-note-${sectionKey}`}
                    className="w-fit max-w-2xl pb-2.5 border-b-[3px] border-primary font-sans text-base md:text-lg text-zinc-200 leading-relaxed whitespace-pre-line break-words"
                >
                    {cleanIntro}
                </p>
            </aside>
        );
    }

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const finalText = composerRef.current?.flushAndStop() ?? draftIntro;
        const normalized = normalizeZineIntro(finalText) || null;
        setDraftIntro(normalized || '');
        setIsEditorOpen(false);
        onSaveIntro(normalized);
    };

    if (isEditorOpen) {
        return (
            <form
                onSubmit={handleSubmit}
                data-testid={`zine-intro-form-${sectionKey}`}
                className="mb-8 max-w-2xl"
            >
                <PersonalNoteComposer
                    ref={composerRef}
                    variant="editorial"
                    value={draftIntro}
                    onChange={setDraftIntro}
                    maxLength={INPUT_LIMITS.ZINE_INTRO}
                    label="Personal Note"
                    textareaSizeClass="text-base md:text-lg"
                    autoFocus
                    textareaTestId={`zine-intro-input-${sectionKey}`}
                    clearAriaLabel="Clear note"
                    onRemove={
                        cleanIntro
                            ? () => {
                                composerRef.current?.stopDiscard();
                                setIsEditorOpen(false);
                                setDraftIntro('');
                                onSaveIntro(null);
                            }
                            : undefined
                    }
                    removeAriaLabel="Remove note"
                    removeTestId={`zine-intro-remove-${sectionKey}`}
                    footerRight={
                        <>
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                data-testid={`zine-intro-cancel-${sectionKey}`}
                                aria-label={`Cancel editing ${sectionKey} personal note`}
                                onClick={() => {
                                    composerRef.current?.stopDiscard();
                                    setIsEditorOpen(false);
                                    setDraftIntro(cleanIntro);
                                }}
                            >
                                Cancel
                            </Button>
                            <Button
                                type="submit"
                                variant="primary"
                                size="sm"
                                data-testid={`zine-intro-save-${sectionKey}`}
                                aria-label={`Save ${sectionKey} personal note`}
                            >
                                Save
                            </Button>
                        </>
                    }
                />
            </form>
        );
    }

    if (cleanIntro) {
        return (
            <aside className="mb-8 lg:mb-10 zine-print-keep">
                <div className="space-y-3">
                    <p
                        data-testid={`zine-intro-note-${sectionKey}`}
                        role="button"
                        tabIndex={0}
                        title="Click to edit note"
                        onClick={() => {
                            setDraftIntro(cleanIntro);
                            setIsEditorOpen(true);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setDraftIntro(cleanIntro);
                                setIsEditorOpen(true);
                            }
                        }}
                        className="w-fit max-w-2xl pb-2.5 border-b-[3px] border-primary font-sans text-base md:text-lg text-zinc-200 leading-relaxed whitespace-pre-line break-words cursor-text hover:bg-zinc-900/40 rounded-t-lg transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                    >
                        {cleanIntro}
                    </p>
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            iconPosition="left"
                            data-testid={`zine-intro-edit-${sectionKey}`}
                            onClick={() => {
                                setDraftIntro(cleanIntro);
                                setIsEditorOpen(true);
                            }}
                        >
                            <span className="material-symbols-outlined !text-[14px]">edit</span>
                            <span>Edit Note</span>
                        </Button>
                    </div>
                </div>
            </aside>
        );
    }

    return (
        <div className="mb-8">
            <button
                type="button"
                data-testid={`zine-intro-add-${sectionKey}`}
                onClick={() => {
                    setDraftIntro('');
                    setIsEditorOpen(true);
                }}
                className="h-8 rounded-xl border border-dashed border-zinc-700/80 bg-zinc-900/40 hover:border-primary/60 hover:bg-zinc-900/70 transition-colors px-3.5 text-xs font-medium text-zinc-400 hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
                <Plus className="w-3.5 h-3.5 shrink-0" strokeWidth={2.25} aria-hidden="true" />
                <span>Add Note</span>
            </button>
        </div>
    );
};

interface ZineColumnImageSlotProps {
    sectionKey: string;
    slotIndex: number;
    totalBlocks: number;
    slot: ZineImageSlot | null;
    isEditingZine: boolean;
    hasFailed: boolean;
    isAutoSeedingSlot?: boolean;
    isAutoSeededFadeIn?: boolean;
    isRecentlyMoved?: boolean;
    blockChips?: BlockArtistChip[];
    isSmallScreen?: boolean;
    onMarkFailed: (url: string) => void;
    onSaveSlot: (entry: ZineEditorialImageEntry) => void;
    onSwapSlots?: (indexA: number, indexB: number) => void;
}

const ZineColumnImageSlot: React.FC<ZineColumnImageSlotProps> = ({
    sectionKey,
    slotIndex,
    totalBlocks,
    slot,
    isEditingZine,
    hasFailed,
    isAutoSeedingSlot = false,
    isAutoSeededFadeIn = false,
    isRecentlyMoved = false,
    blockChips,
    isSmallScreen = false,
    onMarkFailed,
    onSaveSlot,
    onSwapSlots,
}) => {
    const url = slot?.url || '';
    const caption = slot?.caption || '';

    const [isInputOpen, setIsInputOpen] = useState(false);
    const [draftUrl, setDraftUrl] = useState(url);
    const [draftCaption, setDraftCaption] = useState(caption);
    const [validationError, setValidationError] = useState<string | null>(null);
    const [activeChip, setActiveChip] = useState<BlockArtistChip | null>(null);
    const [wikimediaResults, setWikimediaResults] = useState<WikimediaPhotoCandidate[]>([]);
    const [isLoadingWikimedia, setIsLoadingWikimedia] = useState(false);
    const [failedCandidateUrls, setFailedCandidateUrls] = useState<Set<string>>(() => new Set());
    const [isImgLoaded, setIsImgLoaded] = useState(false);
    const heroImgRef = useRef<HTMLImageElement | null>(null);
    const urlInputRef = useRef<HTMLInputElement | null>(null);
    const wikimediaAbortRef = useRef<AbortController | null>(null);

    useLayoutEffect(() => {
        if (!url || hasFailed || isInputOpen) {
            setIsImgLoaded(false);
            return;
        }
        const el = heroImgRef.current;
        if (el && el.complete && el.naturalWidth > 0) {
            setIsImgLoaded(true);
        } else {
            setIsImgLoaded(false);
        }
    }, [url, isEditingZine, isInputOpen, hasFailed]);

    const chips = blockChips || [];
    const isTouchViewport =
        Boolean(isSmallScreen) ||
        (typeof window !== 'undefined' &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(pointer: coarse)').matches);

    const cancelWikimediaLookup = useCallback(() => {
        if (wikimediaAbortRef.current) {
            wikimediaAbortRef.current.abort();
            wikimediaAbortRef.current = null;
        }
    }, []);

    useEffect(() => {
        return () => cancelWikimediaLookup();
    }, [cancelWikimediaLookup]);

    useEffect(() => {
        if (!isEditingZine || !isInputOpen) {
            cancelWikimediaLookup();
            setIsLoadingWikimedia(false);
            if (!isEditingZine) {
                setIsInputOpen(false);
                setValidationError(null);
                setActiveChip(null);
                setWikimediaResults([]);
                setFailedCandidateUrls(new Set());
            }
        }
    }, [isEditingZine, isInputOpen, cancelWikimediaLookup]);

    useEffect(() => {
        setDraftUrl(url);
        setDraftCaption(caption);
    }, [url, caption]);

    const loadWikimediaForChip = useCallback((chip: BlockArtistChip, autoFillCaption = true) => {
        cancelWikimediaLookup();

        setActiveChip(chip);
        setValidationError(null);
        if (autoFillCaption) {
            setDraftCaption(chip.name);
        }
        setIsInputOpen(true);
        setWikimediaResults([]);
        setFailedCandidateUrls(new Set());

        // Record labels skip Wikimedia silently and go straight to Google Images (record label) + URL paste.
        if (chip.entityType === 'label') {
            setIsLoadingWikimedia(false);
            return;
        }

        const ac = new AbortController();
        wikimediaAbortRef.current = ac;
        setIsLoadingWikimedia(true);

        searchWikimediaEditorialPhotos(chip.name, chip.genre, ac.signal)
            .then((results) => {
                if (!ac.signal.aborted) {
                    setWikimediaResults(results);
                    setIsLoadingWikimedia(false);
                }
            })
            .catch(() => {
                if (!ac.signal.aborted) {
                    setWikimediaResults([]);
                    setIsLoadingWikimedia(false);
                }
            });
    }, [cancelWikimediaLookup]);

    const handleChipClick = (chip: BlockArtistChip, e?: React.MouseEvent) => {
        if (e) {
            e.stopPropagation();
        }
        loadWikimediaForChip(chip, true);
    };

    const handleGoogleImagesFallback = (chip?: BlockArtistChip | null) => {
        const target = chip || activeChip || chips[0];
        if (!target) return;
        const searchUrl = buildGoogleImagesSearchUrl(target.name, target.genre, target.entityType);
        window.open(searchUrl, '_blank', 'noopener,noreferrer');
        setValidationError(null);
        setDraftCaption((prev) => (prev.trim() ? prev : target.name));
        if (!isTouchViewport) {
            setTimeout(() => {
                urlInputRef.current?.focus();
            }, 0);
        }
    };

    const handleSelectWikimediaCandidate = (candidate: WikimediaPhotoCandidate) => {
        const validated = validateZineImageUrl(candidate.url);
        if (!validated) {
            setValidationError('Could not use that image URL. Try another photo or paste an https:// link.');
            return;
        }
        const rawCaption = draftCaption.trim() || activeChip?.name || '';
        const cleanCaption = rawCaption.replace(/\s+/g, ' ').trim().slice(0, INPUT_LIMITS.ZINE_CAPTION);
        cancelWikimediaLookup();
        setValidationError(null);
        setIsInputOpen(false);
        onSaveSlot(
            serializeZineImageEntry({
                url: validated,
                ...(cleanCaption ? { caption: cleanCaption } : {}),
                ...(candidate.credit ? { credit: candidate.credit } : {}),
            })
        );
    };

    const markCandidateFailed = (failedUrl: string) => {
        setFailedCandidateUrls((prev) => {
            if (prev.has(failedUrl)) return prev;
            const next = new Set(prev);
            next.add(failedUrl);
            return next;
        });
    };

    const handlePasteFromClipboard = async () => {
        if (
            typeof navigator === 'undefined' ||
            !navigator.clipboard ||
            typeof navigator.clipboard.readText !== 'function'
        ) {
            setValidationError('Clipboard access blocked. Long-press the field to paste.');
            urlInputRef.current?.focus();
            return;
        }
        try {
            const raw = await navigator.clipboard.readText();
            const cleaned = (raw || '').trim().slice(0, INPUT_LIMITS.IMAGE_URL);
            if (!cleaned) {
                setValidationError('Clipboard is empty. Copy an image URL first.');
                return;
            }
            setDraftUrl(cleaned);
            if (validationError) setValidationError(null);
        } catch {
            setValidationError('Clipboard access blocked. Long-press the field to paste.');
            urlInputRef.current?.focus();
        }
    };

    if (!isEditingZine) {
        if (!slot || hasFailed) {
            if (!slot && !hasFailed && isAutoSeedingSlot) {
                return (
                    <div
                        data-testid={`zine-image-shimmer-${sectionKey}-${slotIndex}`}
                        role="status"
                        aria-busy="true"
                        aria-label="Loading archival photo"
                        className="mb-6 aspect-[16/10] w-full rounded-xl border border-zinc-800/70 bg-zinc-900/50 overflow-hidden relative print:hidden"
                    >
                        <div className="absolute inset-0 bg-gradient-to-br from-zinc-800/50 via-zinc-900/70 to-zinc-800/40 animate-pulse" />
                        <div aria-hidden="true" className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <Spinner size="md" tone="default" />
                        </div>
                    </div>
                );
            }
            return null;
        }
        return (
            <figure
                data-testid={`zine-image-figure-${sectionKey}-${slotIndex}`}
                data-zine-anchor={`figure:${sectionKey}:${slotIndex}`}
                className={`mb-6 rounded-xl border border-zinc-800/80 overflow-hidden bg-zinc-900/50${isAutoSeededFadeIn ? ' animate-in fade-in duration-500' : ''}`}
            >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-950/60">
                    {!isImgLoaded && (
                        <div
                            aria-hidden="true"
                            data-testid={`zine-image-loading-overlay-${sectionKey}-${slotIndex}`}
                            className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800/45 via-zinc-900/65 to-zinc-800/35 animate-pulse pointer-events-none print:hidden"
                        >
                            <Spinner size="md" tone="default" />
                        </div>
                    )}
                    <img
                        ref={heroImgRef}
                        data-zine-hero-img="true"
                        src={slot.url}
                        alt={slot.caption || `Block ${slotIndex + 1} editorial photo`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onLoad={() => setIsImgLoaded(true)}
                        onError={() => {
                            setIsImgLoaded(false);
                            onMarkFailed(slot.url);
                        }}
                        className={`w-full h-full object-cover block transition-opacity duration-300 ${isImgLoaded ? 'opacity-100' : 'opacity-0'}`}
                    />
                </div>
                {(slot.caption || slot.credit) && (
                    <figcaption
                        data-testid={`zine-image-caption-${sectionKey}-${slotIndex}`}
                        className="px-3.5 py-2 bg-zinc-950/75 border-t border-zinc-800/80 flex items-baseline justify-between gap-x-3 gap-y-1 flex-wrap"
                    >
                        {slot.caption && (
                            <span className="text-xs text-zinc-300 font-medium tracking-tight leading-snug break-words">
                                {slot.caption}
                            </span>
                        )}
                        {slot.credit && (
                            <span
                                data-testid={`zine-image-credit-${sectionKey}-${slotIndex}`}
                                className="text-[9px] text-zinc-500 font-mono leading-snug ml-auto break-words"
                            >
                                {slot.credit}
                            </span>
                        )}
                    </figcaption>
                )}
            </figure>
        );
    }

    const handleOpenEditor = () => {
        setDraftUrl(url);
        setDraftCaption(caption);
        setValidationError(null);
        setIsInputOpen(true);
        if (!url && chips.length > 0) {
            loadWikimediaForChip(chips[0], false);
        }
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = draftUrl.trim();
        if (!trimmed) {
            setValidationError('Enter an https:// image URL or clear the photo.');
            return;
        }
        const validated = validateZineImageUrl(trimmed);
        if (!validated) {
            setValidationError('URL must start with https:// (http:// and data: URLs are not allowed).');
            return;
        }
        const cleanCaption = draftCaption.replace(/\s+/g, ' ').trim().slice(0, INPUT_LIMITS.ZINE_CAPTION);
        const preservedCredit = validated === url && slot?.credit ? slot.credit : undefined;
        setValidationError(null);
        setIsInputOpen(false);
        onSaveSlot(
            serializeZineImageEntry({
                url: validated,
                ...(cleanCaption ? { caption: cleanCaption } : {}),
                ...(preservedCredit ? { credit: preservedCredit } : {}),
            })
        );
    };

    if (isInputOpen) {
        const visibleCandidates = wikimediaResults.filter(
            (cand) => !failedCandidateUrls.has(cand.thumbUrl)
        );
        const fallbackChip = activeChip || chips[0] || null;
        return (
            <form
                onSubmit={handleSubmit}
                data-testid={`zine-slot-form-${sectionKey}-${slotIndex}`}
                className="mb-6 rounded-xl border border-zinc-700/80 bg-zinc-900/90 p-3.5 space-y-2.5 select-text touch-auto"
            >
                <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                        {url ? 'Edit Photo' : 'Add Photo'}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-500">1-tap or https://</span>
                </div>
                {chips.length > 0 && (
                    <div
                        data-testid={`zine-slot-chips-${sectionKey}-${slotIndex}`}
                        className="flex items-center gap-1.5 flex-wrap pt-0.5"
                    >
                        <span className="text-[10px] uppercase font-mono tracking-wider text-zinc-500">
                            Quick search:
                        </span>
                        {chips.map((chip) => {
                            const isChipActive =
                                activeChip?.canonicalId === chip.canonicalId &&
                                activeChip?.entityType === chip.entityType;
                            const isLabelChip = chip.entityType === 'label';
                            return (
                                <button
                                    key={`${chip.entityType}-${chip.canonicalId}`}
                                    type="button"
                                    data-testid={`zine-chip-search-${sectionKey}-${slotIndex}-${chip.canonicalId}`}
                                    onClick={(e) => handleChipClick(chip, e)}
                                    title={
                                        isLabelChip
                                            ? `Search Google Images for ${chip.name} (record label)`
                                            : `Find free Wikimedia photos for ${chip.name}`
                                    }
                                    className={`h-6 px-2.5 rounded-lg border text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer touch-manipulation ${
                                        isChipActive
                                            ? 'border-primary/60 bg-zinc-800 text-white'
                                            : 'border-zinc-700/80 bg-zinc-800/80 hover:bg-zinc-700 hover:text-white text-zinc-300'
                                    }`}
                                >
                                    <span className="material-symbols-outlined !text-[12px] text-zinc-400">
                                        {isLabelChip ? 'album' : 'photo_library'}
                                    </span>
                                    <span>{chip.name}</span>
                                </button>
                            );
                        })}
                    </div>
                )}
                {activeChip?.entityType !== 'label' && (isLoadingWikimedia || visibleCandidates.length > 0) && (
                    <div
                        data-testid={`zine-wikimedia-picker-${sectionKey}-${slotIndex}`}
                        className="space-y-1.5 pt-0.5"
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                                {activeChip ? `Tap a photo for ${activeChip.name}` : 'Loading suggestions'}
                            </span>
                            <span className="text-[9px] font-mono text-zinc-500">Wikimedia</span>
                        </div>
                        {isLoadingWikimedia ? (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" data-testid={`zine-wikimedia-loading-${sectionKey}-${slotIndex}`}>
                                {Array.from({ length: 3 }).map((_, idx) => (
                                    <div key={idx} className="aspect-[16/10] w-full rounded-lg bg-zinc-800/80 animate-pulse" />
                                ))}
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                                {visibleCandidates.map((cand, idx) => (
                                    <button
                                        key={cand.thumbUrl}
                                        type="button"
                                        data-testid={`zine-wikimedia-option-${sectionKey}-${slotIndex}-${idx}`}
                                        onClick={() => handleSelectWikimediaCandidate(cand)}
                                        title={cand.attribution ? `${cand.title} (${cand.attribution})` : cand.title}
                                        className="group/thumb relative aspect-[16/10] w-full rounded-lg overflow-hidden border border-zinc-700/80 hover:border-primary/80 bg-zinc-950 transition-colors cursor-pointer touch-manipulation focus:outline-none focus-visible:border-primary"
                                    >
                                        <img
                                            src={cand.thumbUrl}
                                            alt={cand.title || activeChip?.name || 'Wikimedia photo'}
                                            referrerPolicy="no-referrer"
                                            loading="lazy"
                                            decoding="async"
                                            onError={() => markCandidateFailed(cand.thumbUrl)}
                                            className="w-full h-full object-cover block group-hover/thumb:scale-105 transition-transform duration-200"
                                        />
                                        {cand.license && (
                                            <span className="absolute bottom-0 inset-x-0 px-1.5 py-0.5 bg-zinc-950/75 text-[9px] font-mono text-zinc-300 truncate text-left">
                                                {cand.license}
                                            </span>
                                        )}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {fallbackChip && (
                    <button
                        type="button"
                        data-testid={`zine-google-images-fallback-${sectionKey}-${slotIndex}`}
                        onClick={() => handleGoogleImagesFallback(fallbackChip)}
                        className="w-full h-8 px-3 rounded-lg border border-zinc-700/80 bg-zinc-800/60 hover:bg-zinc-800 hover:border-zinc-500 text-zinc-200 hover:text-white text-[11px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer touch-manipulation"
                    >
                        <span>
                            {activeChip?.entityType !== 'label' && visibleCandidates.length > 0
                                ? 'More on Google Images'
                                : 'Search on Google Images'}
                        </span>
                        <span className="material-symbols-outlined !text-[13px] text-zinc-400">open_in_new</span>
                    </button>
                )}
                <div className="relative">
                    <Input
                        ref={urlInputRef}
                        variant="md"
                        type="url"
                        inputMode="url"
                        maxLength={INPUT_LIMITS.IMAGE_URL}
                        autoFocus={!isTouchViewport && !activeChip}
                        className={`${draftUrl ? 'pr-10' : 'pr-20'} select-text touch-auto`}
                        data-testid={`zine-slot-input-${sectionKey}-${slotIndex}`}
                        placeholder="https://example.com/press-photo.jpg"
                        value={draftUrl}
                        onChange={(e) => {
                            setDraftUrl(e.target.value);
                            if (validationError) setValidationError(null);
                        }}
                    />
                    {!draftUrl ? (
                        <button
                            type="button"
                            data-testid={`zine-slot-paste-${sectionKey}-${slotIndex}`}
                            onClick={handlePasteFromClipboard}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 px-2 rounded-lg border border-zinc-700/80 bg-zinc-800/90 hover:bg-zinc-700 hover:text-white text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1 transition-colors cursor-pointer"
                            aria-label="Paste image URL"
                            title="Paste image URL from clipboard"
                        >
                            <span className="material-symbols-outlined !text-[13px] leading-none">content_paste</span>
                            <span>Paste</span>
                        </button>
                    ) : (
                        <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => {
                                setDraftUrl('');
                                if (validationError) setValidationError(null);
                                urlInputRef.current?.focus();
                            }}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
                            aria-label="Clear image URL"
                        >
                            <span className="material-symbols-outlined !text-[18px]">close</span>
                        </button>
                    )}
                </div>
                <div className="relative">
                    <Input
                        variant="md"
                        type="text"
                        maxLength={INPUT_LIMITS.ZINE_CAPTION}
                        className="pr-10 select-text touch-auto"
                        data-testid={`zine-slot-caption-input-${sectionKey}-${slotIndex}`}
                        placeholder="Optional caption (e.g. American Football)"
                        value={draftCaption}
                        onChange={(e) => setDraftCaption(e.target.value)}
                    />
                    {draftCaption && (
                        <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setDraftCaption('')}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
                            aria-label="Clear caption"
                        >
                            <span className="material-symbols-outlined !text-[18px]">close</span>
                        </button>
                    )}
                </div>
                {validationError && (
                    <p
                        data-testid={`zine-slot-error-${sectionKey}-${slotIndex}`}
                        className="text-xs text-red-400 leading-snug"
                    >
                        {validationError}
                    </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="min-h-[32px] flex items-center">
                        {slot && (
                            <button
                                type="button"
                                data-testid={`zine-slot-remove-${sectionKey}-${slotIndex}`}
                                onClick={() => {
                                    setIsInputOpen(false);
                                    setValidationError(null);
                                    onSaveSlot(null);
                                }}
                                title="Clear photo"
                                aria-label="Clear photo"
                                className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-400 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                            >
                                <Trash2 className="w-[16px] h-[16px]" strokeWidth={1.9} />
                            </button>
                        )}
                    </div>
                    <div className="flex items-center gap-2 ml-auto">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            data-testid={`zine-slot-cancel-${sectionKey}-${slotIndex}`}
                            aria-label={`Cancel editing ${sectionKey} image ${slotIndex + 1}`}
                            onClick={() => {
                                setIsInputOpen(false);
                                setValidationError(null);
                                setDraftUrl(url);
                                setDraftCaption(caption);
                            }}
                        >
                            Cancel
                        </Button>
                        <Button
                            type="submit"
                            variant="primary"
                            size="sm"
                            data-testid={`zine-slot-save-${sectionKey}-${slotIndex}`}
                            aria-label={`Save ${sectionKey} image ${slotIndex + 1}`}
                        >
                            Save
                        </Button>
                    </div>
                </div>
            </form>
        );
    }

    const renderSlotReorderControls = () => {
        if (!slot) return null;
        const prevIdx = slotIndex > 0 ? slotIndex - 1 : null;
        const nextIdx = slotIndex < totalBlocks - 1 ? slotIndex + 1 : null;
        if (!onSwapSlots || (prevIdx === null && nextIdx === null)) return null;
        return (
            <div className="flex items-center gap-1">
                <button
                    type="button"
                    disabled={prevIdx === null}
                    data-testid={`zine-slot-swap-left-${sectionKey}-${slotIndex}`}
                    onClick={() => prevIdx !== null && onSwapSlots(slotIndex, prevIdx)}
                    title="Move image to previous block"
                    className={`w-7 h-7 rounded-lg ${SurfaceBorderTokens.interactiveChrome} text-zinc-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-xs font-mono transition-colors cursor-pointer`}
                >
                    ←
                </button>
                <button
                    type="button"
                    disabled={nextIdx === null}
                    data-testid={`zine-slot-swap-right-${sectionKey}-${slotIndex}`}
                    onClick={() => nextIdx !== null && onSwapSlots(slotIndex, nextIdx)}
                    title="Move image to next block"
                    className={`w-7 h-7 rounded-lg ${SurfaceBorderTokens.interactiveChrome} text-zinc-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-xs font-mono transition-colors cursor-pointer`}
                >
                    →
                </button>
            </div>
        );
    };

    if (slot && hasFailed) {
        return (
            <div
                data-testid={`zine-slot-broken-${sectionKey}-${slotIndex}`}
                data-zine-slot-card={slotIndex}
                data-recently-moved={isRecentlyMoved ? 'true' : undefined}
                className={`mb-6 aspect-[16/10] rounded-xl border bg-zinc-900/80 p-4 flex flex-col justify-between transition-[border-color,box-shadow] duration-500 ${isRecentlyMoved ? 'border-primary/70 ring-2 ring-primary/60 shadow-[0_0_24px_rgba(246,228,104,0.16)]' : 'border-red-500/40'}`}
            >
                <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-medium text-red-400">
                        <span className="material-symbols-outlined !text-[16px]">broken_image</span>
                        <span>Image failed to load</span>
                    </div>
                    <p className="text-[11px] font-mono text-zinc-400 truncate" title={slot.url}>
                        404 or hotlink blocked: {slot.url}
                    </p>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                    {renderSlotReorderControls()}
                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-testid={`zine-slot-change-${sectionKey}-${slotIndex}`}
                            onClick={handleOpenEditor}
                        >
                            Change URL
                        </Button>
                        <button
                            type="button"
                            data-testid={`zine-slot-remove-${sectionKey}-${slotIndex}`}
                            onClick={() => onSaveSlot(null)}
                            title="Clear photo"
                            aria-label="Clear photo"
                            className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-400 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                        >
                            <Trash2 className="w-[16px] h-[16px]" strokeWidth={1.9} />
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    if (slot) {
        return (
            <figure
                data-testid={`zine-image-figure-${sectionKey}-${slotIndex}`}
                data-zine-anchor={`figure:${sectionKey}:${slotIndex}`}
                data-zine-slot-card={slotIndex}
                data-recently-moved={isRecentlyMoved ? 'true' : undefined}
                className={`mb-6 rounded-xl border overflow-hidden bg-zinc-900/50 transition-[border-color,box-shadow] duration-500 ${isRecentlyMoved ? 'border-primary/70 ring-2 ring-primary/60 shadow-[0_0_24px_rgba(246,228,104,0.16)]' : 'border-zinc-800/80'}${isAutoSeededFadeIn ? ' animate-in fade-in duration-500' : ''}`}
            >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-zinc-950/60">
                    {!isImgLoaded && (
                        <div
                            aria-hidden="true"
                            data-testid={`zine-image-loading-overlay-${sectionKey}-${slotIndex}`}
                            className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800/45 via-zinc-900/65 to-zinc-800/35 animate-pulse pointer-events-none print:hidden"
                        >
                            <Spinner size="md" tone="default" />
                        </div>
                    )}
                    <img
                        ref={heroImgRef}
                        src={slot.url}
                        alt={slot.caption || `Block ${slotIndex + 1} editorial photo`}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        onLoad={() => setIsImgLoaded(true)}
                        onError={() => {
                            setIsImgLoaded(false);
                            onMarkFailed(slot.url);
                        }}
                        className={`w-full h-full object-cover block transition-opacity duration-300 ${isImgLoaded ? 'opacity-100' : 'opacity-0'}`}
                    />
                </div>
                {(slot.caption || slot.credit) && (
                    <figcaption
                        data-testid={`zine-image-caption-${sectionKey}-${slotIndex}`}
                        className="px-3 py-1.5 bg-zinc-950/70 border-t border-zinc-800/60 flex items-baseline justify-between gap-x-2 gap-y-0.5 flex-wrap"
                    >
                        {slot.caption && (
                            <span className="text-xs text-zinc-300 font-medium truncate">
                                {slot.caption}
                            </span>
                        )}
                        {slot.credit && (
                            <span
                                data-testid={`zine-image-credit-${sectionKey}-${slotIndex}`}
                                className="text-[9px] text-zinc-500 font-mono ml-auto shrink-0"
                            >
                                {slot.credit}
                            </span>
                        )}
                    </figcaption>
                )}
                <div className="px-3 py-2 bg-zinc-950/85 border-t border-zinc-800/80 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                        {renderSlotReorderControls()}
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            data-testid={`zine-slot-change-${sectionKey}-${slotIndex}`}
                            onClick={handleOpenEditor}
                        >
                            Edit
                        </Button>
                        <button
                            type="button"
                            data-testid={`zine-slot-remove-${sectionKey}-${slotIndex}`}
                            onClick={() => onSaveSlot(null)}
                            title="Clear photo"
                            aria-label="Clear photo"
                            className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-red-400 hover:bg-zinc-800/80 transition-colors cursor-pointer"
                        >
                            <Trash2 className="w-[16px] h-[16px]" strokeWidth={1.9} />
                        </button>
                    </div>
                </div>
            </figure>
        );
    }

    return (
        <div
            role="button"
            tabIndex={0}
            data-testid={`zine-slot-add-${sectionKey}-${slotIndex}`}
            onClick={handleOpenEditor}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenEditor();
                }
            }}
            className="mb-6 aspect-[16/10] w-full rounded-xl border border-dashed border-zinc-700/80 bg-zinc-900/30 hover:border-primary/60 hover:bg-zinc-900/60 transition-colors flex flex-col items-center justify-center gap-2 p-4 text-zinc-400 hover:text-white cursor-pointer select-none"
        >
            <div className="flex flex-col items-center justify-center gap-1 pointer-events-none">
                <span className="material-symbols-outlined !text-[22px] text-zinc-300">add_photo_alternate</span>
                <span className="text-xs font-medium">+ Add Image</span>
            </div>
            {chips.length > 0 && (
                <div
                    data-testid={`zine-slot-chips-${sectionKey}-${slotIndex}`}
                    className="flex items-center justify-center gap-1.5 flex-wrap pt-1 pointer-events-auto"
                    onClick={(e) => e.stopPropagation()}
                >
                    {chips.map((chip) => {
                        const isLabelChip = chip.entityType === 'label';
                        return (
                            <button
                                key={`${chip.entityType}-${chip.canonicalId}`}
                                type="button"
                                data-testid={`zine-chip-search-${sectionKey}-${slotIndex}-${chip.canonicalId}`}
                                onClick={(e) => handleChipClick(chip, e)}
                                title={
                                    isLabelChip
                                        ? `Search Google Images for ${chip.name} (record label)`
                                        : `Find free Wikimedia photos for ${chip.name}`
                                }
                                className="h-6 px-2.5 rounded-lg border border-zinc-700/80 bg-zinc-800/90 hover:bg-zinc-700 hover:text-white text-zinc-300 text-[11px] font-medium transition-colors flex items-center gap-1 cursor-pointer touch-manipulation"
                            >
                                <span className="material-symbols-outlined !text-[12px] text-zinc-400">
                                    {isLabelChip ? 'album' : 'photo_library'}
                                </span>
                                <span>{chip.name}</span>
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

interface ZineEditorialColumnsProps {
    sectionKey: string;
    markdown: string;
    images?: ZineEditorialImageEntry[];
    viewportTier: ZineViewportTier;
    isEditingZine: boolean;
    isSmallScreen?: boolean;
    failedUrls: Set<string>;
    isAutoSeedingSlot0?: boolean;
    autoSeededSlotKeys?: Set<string>;
    artistNodes?: Node[];
    detailsCache?: Map<string, NodeDetails>;
    priorityArtistNames?: string[];
    onMarkFailed: (url: string) => void;
    onSaveSlot?: (slotIndex: number, entry: ZineEditorialImageEntry) => void;
    onSwapSlots?: (indexA: number, indexB: number) => void;
    onSaveSectionSlot?: (sectionKey: string, slotIndex: number, entry: ZineEditorialImageEntry) => void;
    onSwapSectionSlots?: (sectionKey: string, indexA: number, indexB: number) => void;
    markerProseRules?: readonly MarkerProseRule[];
    renderMarkdown: (content: string, allowedKeys?: ReadonlySet<string>) => React.ReactNode;
}

const ZineEditorialColumns: React.FC<ZineEditorialColumnsProps> = React.memo(({
    sectionKey,
    markdown,
    images,
    viewportTier,
    isEditingZine,
    isSmallScreen = false,
    failedUrls,
    isAutoSeedingSlot0 = false,
    autoSeededSlotKeys,
    artistNodes,
    detailsCache,
    priorityArtistNames,
    onMarkFailed,
    onSaveSlot,
    onSwapSlots,
    onSaveSectionSlot,
    onSwapSectionSlots,
    markerProseRules,
    renderMarkdown,
}) => {
    const editorialRootRef = useRef<HTMLDivElement | null>(null);
    const moveTokenRef = useRef(0);
    const [recentlyMovedSlot, setRecentlyMovedSlot] = useState<{ slotIndex: number; token: number } | null>(null);

    useEffect(() => {
        if (!isEditingZine) {
            setRecentlyMovedSlot(null);
        }
    }, [isEditingZine]);

    useEffect(() => {
        if (!recentlyMovedSlot) return;
        const rafId = window.requestAnimationFrame(() => {
            const targetEl = editorialRootRef.current?.querySelector<HTMLElement>(
                `[data-zine-slot-card="${recentlyMovedSlot.slotIndex}"]`
            );
            if (!targetEl) return;
            const prefersReducedMotion =
                typeof window.matchMedia === 'function' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const behavior: ScrollBehavior = prefersReducedMotion ? 'auto' : 'smooth';
            const scrollContainer = targetEl.closest('#magazine-scroll-container') as HTMLElement | null;
            if (scrollContainer) {
                const targetRect = targetEl.getBoundingClientRect();
                const containerRect = scrollContainer.getBoundingClientRect();
                const topPad = 72;
                const bottomPad = 48;
                if (targetRect.top < containerRect.top + topPad || targetRect.bottom > containerRect.bottom - bottomPad) {
                    const deltaToCenter =
                        targetRect.top - containerRect.top - (containerRect.height - targetRect.height) / 2;
                    const maxScroll = Math.max(0, scrollContainer.scrollHeight - scrollContainer.clientHeight);
                    const nextTop = Math.max(0, Math.min(maxScroll, scrollContainer.scrollTop + deltaToCenter));
                    if (typeof scrollContainer.scrollTo === 'function') {
                        scrollContainer.scrollTo({ top: nextTop, behavior });
                    } else {
                        scrollContainer.scrollTop = nextTop;
                    }
                }
            } else if (typeof targetEl.scrollIntoView === 'function') {
                targetEl.scrollIntoView({ behavior, block: 'center', inline: 'nearest' });
            }
        });
        const timeoutId = window.setTimeout(() => {
            setRecentlyMovedSlot(null);
        }, 1100);
        return () => {
            window.cancelAnimationFrame(rafId);
            window.clearTimeout(timeoutId);
        };
    }, [recentlyMovedSlot]);

    const handleSwapForSection = useMemo(() => {
        if (!onSwapSectionSlots && !onSwapSlots) return undefined;
        return (idxA: number, idxB: number) => {
            if (onSwapSectionSlots) {
                onSwapSectionSlots(sectionKey, idxA, idxB);
            } else if (onSwapSlots) {
                onSwapSlots(idxA, idxB);
            }
            moveTokenRef.current += 1;
            setRecentlyMovedSlot({ slotIndex: idxB, token: moveTokenRef.current });
        };
    }, [onSwapSectionSlots, onSwapSlots, sectionKey]);
    const blocks = useMemo(() => splitMarkdownIntoEditorialBlocks(markdown), [markdown]);
    const blockMarkerBudgets = useMemo(
        () => computeSectionBlockMarkerBudgets(blocks, markerProseRules || []),
        [blocks, markerProseRules]
    );
    const singleFlowMarkerBudget = useMemo(
        () => computeSectionBlockMarkerBudgets([markdown], markerProseRules || [])[0],
        [markdown, markerProseRules]
    );
    const blockCount = Math.min(blocks.length, MAX_ZINE_IMAGE_SLOTS);
    const normalizedImages = normalizeZineImages(images);
    const resolvedSlots: (ZineImageSlot | null)[] = Array.from(
        { length: blockCount },
        (_, idx) => resolveZineImageSlot(normalizedImages?.[idx])
    );
    const hasAnyValidImages = resolvedSlots.some((slot) => slot !== null);
    const hasActiveSlot0Shimmer = !isEditingZine && Boolean(isAutoSeedingSlot0) && !resolvedSlots[0];

    if (!isEditingZine && !hasAnyValidImages && !hasActiveSlot0Shimmer) {
        return (
            <div
                data-zine-section-body={sectionKey}
                className="markdown-bio text-base leading-relaxed text-zinc-300 columns-1 md:columns-2 lg:columns-3 gap-12 font-sans"
            >
                {renderMarkdown(markdown, singleFlowMarkerBudget)}
            </div>
        );
    }

    const renderBlockUnit = (blockIdx: number) => {
        const slot = resolvedSlots[blockIdx] ?? null;
        const blockMarkdown = blocks[blockIdx] || '';
        const canRenderSlot = blockIdx < MAX_ZINE_IMAGE_SLOTS;
        const blockChips = isEditingZine
            ? extractBlockArtistChips(
                  blockMarkdown,
                  artistNodes || [],
                  detailsCache || new Map(),
                  blockIdx === 0 ? priorityArtistNames : undefined
              )
            : [];
        return (
            <div
                key={`${sectionKey}-block-${blockIdx}`}
                data-testid={`zine-editorial-block-${sectionKey}-${blockIdx}`}
                data-zine-anchor={`block:${sectionKey}:${blockIdx}`}
                data-zine-section={sectionKey}
                className="min-w-0 flex flex-col"
            >
                {canRenderSlot && (
                    <ZineColumnImageSlot
                        sectionKey={sectionKey}
                        slotIndex={blockIdx}
                        totalBlocks={blockCount}
                        slot={slot}
                        isEditingZine={isEditingZine}
                        isSmallScreen={isSmallScreen}
                        hasFailed={Boolean(slot && failedUrls.has(slot.url))}
                        isAutoSeedingSlot={blockIdx === 0 && hasActiveSlot0Shimmer}
                        isAutoSeededFadeIn={Boolean(autoSeededSlotKeys?.has(`${sectionKey}:${blockIdx}`))}
                        isRecentlyMoved={recentlyMovedSlot?.slotIndex === blockIdx}
                        blockChips={blockChips}
                        onMarkFailed={onMarkFailed}
                        onSaveSlot={(entry) => onSaveSectionSlot ? onSaveSectionSlot(sectionKey, blockIdx, entry) : onSaveSlot?.(blockIdx, entry)}
                        onSwapSlots={handleSwapForSection}
                    />
                )}
                {blockMarkdown && renderMarkdown(blockMarkdown, blockMarkerBudgets[blockIdx])}
            </div>
        );
    };

    if (viewportTier === 'mobile') {
        return (
            <div
                ref={editorialRootRef}
                data-testid={`zine-editorial-grid-${sectionKey}`}
                data-zine-section-body={sectionKey}
                className="markdown-bio flex flex-col font-sans text-base leading-relaxed text-zinc-300"
            >
                {blocks.map((_, blockIdx) => renderBlockUnit(blockIdx))}
            </div>
        );
    }

    if (viewportTier === 'tablet') {
        const leftIndices = blocks.map((_, idx) => idx).filter((idx) => idx % 2 === 0);
        const rightIndices = blocks.map((_, idx) => idx).filter((idx) => idx % 2 === 1);

        return (
            <div
                ref={editorialRootRef}
                data-testid={`zine-editorial-grid-${sectionKey}`}
                data-zine-section-body={sectionKey}
                className="markdown-bio font-sans text-base leading-relaxed text-zinc-300"
            >
                <div
                    data-testid={`zine-editorial-tablet-columns-${sectionKey}`}
                    className="grid grid-cols-2 gap-x-10 items-start"
                >
                    <div className="min-w-0 flex flex-col">
                        {leftIndices.map((blockIdx) => renderBlockUnit(blockIdx))}
                    </div>
                    <div className="min-w-0 flex flex-col">
                        {rightIndices.map((blockIdx) => renderBlockUnit(blockIdx))}
                    </div>
                </div>
            </div>
        );
    }

    const effectiveImagesForBalance: (ZineEditorialImageEntry | null | undefined)[] = isEditingZine
        ? (images || [])
        : (normalizedImages || []).map((entry) => {
              const s = resolveZineImageSlot(entry);
              return s && !failedUrls.has(s.url) ? entry : null;
          });
    const balanceImages: (ZineEditorialImageEntry | null | undefined)[] =
        hasActiveSlot0Shimmer && !resolveZineImageSlot(effectiveImagesForBalance[0])
            ? [{ url: 'https://placeholder.zcene.invalid/shimmer.jpg' }, ...effectiveImagesForBalance.slice(1)]
            : effectiveImagesForBalance;
    const colIndexBuckets = partitionBlockIndicesIntoThreeColumns(blocks, balanceImages);

    return (
        <div
            ref={editorialRootRef}
            data-testid={`zine-editorial-grid-${sectionKey}`}
            data-zine-section-body={sectionKey}
            className="markdown-bio grid grid-cols-3 gap-x-12 items-start font-sans text-base leading-relaxed text-zinc-300"
        >
            {([0, 1, 2] as const).map((colIdx) => (
                <div key={`${sectionKey}-col-${colIdx}`} className="min-w-0 flex flex-col">
                    {colIndexBuckets[colIdx].map((blockIdx) => renderBlockUnit(blockIdx))}
                </div>
            ))}
        </div>
    );
});

// --- MAIN COMPONENT: DetailsPanel ---
interface DetailsPanelProps {
    selectedNode: Node | null;
    activeNodes: Node[];
    detailsCache: Map<string, NodeDetails>;
    onUpdateDetailsCache?: (cache: Map<string, NodeDetails>) => void;
    loadingNodeIds: Set<string>;
    onTogglePinNode: (nodeId: string) => void;
    onReorderPinNode?: (nodeId: string, targetIndex: number) => void;
    pinnedNodes: Set<string>;
    onRefreshNode: (nodeId: string) => void;
    error: string | null;
    systemError: string | null;
    graphData: GraphData;
    libraryArtists: string[];
    seedArtists: string[];
    onAddArtist: (artistName: string) => void;
    isCollapsed: boolean;
    onToggleCollapse: () => void;
    isSmallScreen: boolean;
    onNodeClick: (node: Node | null, forceActionState?: boolean) => void;

    onNavigate: (view: View) => void;
    isGlobalLoading: boolean;
    onCancelGlobalLoading: () => void;
    unreadCount: number;
    isActive: boolean;
    collapseBtnRef?: React.RefObject<HTMLButtonElement | null>;
    detailsBodyAnchorRef?: React.RefObject<HTMLDivElement | null>;
    zineBtnRef?: React.RefObject<HTMLButtonElement | null>;
    onZineButtonVisibilityChange?: (visible: boolean) => void;
    isMagazineViewOpen: boolean;
    onMagazineViewToggle: (isOpen: boolean) => void;
    chatHistories: Map<string, ChatMessage[]>;
    onUpdateChatHistories: (histories: Map<string, ChatMessage[]> | ((prev: Map<string, ChatMessage[]>) => Map<string, ChatMessage[]>)) => void;
    onAddToStack: (node: Node) => void;
    isGuest?: boolean;
    user?: any;
    onAuthRequest?: () => void;
    userTaste?: UserTaste;
    isAdmin?: boolean;
    tokenBalance?: number;
    projectId?: string;
    onUpdateTasteProfile?: (taste: UserTaste) => Promise<void>;
    onShowToast?: (message: string) => void;
    onOpenTasteModal?: () => void;
    projectName?: string;
    onStashArtist?: (artistName: string) => void;
    onOpenStackDrawer?: () => void;
    activeDeepWebSession?: { sessionId: string; remainingMessages: number } | null;
    onUpdateDeepWebSession?: (session: { sessionId: string; remainingMessages: number } | null | ((prev: { sessionId: string; remainingMessages: number } | null) => { sessionId: string; remainingMessages: number } | null)) => void;
    isStaticMockup?: boolean;
    /** V43 Multi-Scene Layered Zine props */
    scenes?: ProjectScene[];
    activeSceneId?: string;
    crossSceneLinks?: CrossSceneLink[];
    overarchingRationale?: string;
    overarchingZineTitle?: string;
    overarchingZineIntro?: string;
    overarchingZineImages?: ZineEditorialImageEntry[];
    zineAutoImagesSeeded?: boolean;
    onUpdateZineImages?: (target: 'overarching' | string, slotIndex: number, entry: ZineEditorialImageEntry) => void;
    onApplyAutoSeededZineImages?: (
        updates: Array<{ target: 'overarching' | string; entry: ZineEditorialImageEntry }>,
        seededTargets: Array<'overarching' | string>
    ) => void;
    onSwapZineImages?: (target: 'overarching' | string, indexA: number, indexB: number) => void;
    onUpdateZineTitle?: (target: 'overarching' | string, title: string | null) => void;
    onUpdateZineIntro?: (target: 'overarching' | string, intro: string | null) => void;
    dimmedSceneIds?: string[];
    dimmedDuplicateNodeIds?: Set<string>;
    activeFilters?: Record<string, boolean>;
    isPassiveSelection?: boolean;
    activeMobileTab?: 'artists' | 'spiderweb' | 'details';
    onCollapsedStepNode?: (node: Node) => void;
    gravityRootOverrides?: Record<string, string>;
    onSelectGravityRootOverride?: (artistCanonicalId: string, rootCanonicalId: string | null) => void;
    entityNotes?: EntityNotesMap;
    onSaveEntityNote?: (nodeId: string, text: string | null, color?: StickyNoteColorKey) => void;
    onSwapArtistArtwork?: (
        nodeId: string,
        canonicalId: string,
        selection: { imageUrl: string; heroItunesCollectionId: number } | null
    ) => void;
    pendingZineSectionAnchor?: { sceneKey: string; timestamp: number } | null;
    onClearPendingZineSectionAnchor?: () => void;
}

export function shouldStepPreviewArtistSilently(params: {
    isMagazineViewOpen: boolean;
    isCollapsed: boolean;
    isSmallScreen: boolean;
    activeMobileTab?: 'artists' | 'spiderweb' | 'details';
}): boolean {
    return (
        params.isMagazineViewOpen ||
        params.isCollapsed ||
        (params.isSmallScreen &&
            params.activeMobileTab !== undefined &&
            params.activeMobileTab !== 'details')
    );
}

const DEEP_CUT_SWIPE_Y_LOCK_PX = 10;
const DEEP_CUT_SWIPE_X_LOCK_PX = 12;
const DEEP_CUT_SWIPE_AXIS_LOCK_RATIO = 1.6;
const DEEP_CUT_SWIPE_FINAL_RATIO = 1.5;
const DEEP_CUT_SWIPE_MIN_DISTANCE_PX = 56;
const DEEP_CUT_SWIPE_FLICK_MIN_DISTANCE_PX = 40;
const DEEP_CUT_SWIPE_FLICK_MAX_MS = 250;
const DEEP_CUT_SWIPE_FLICK_MIN_VELOCITY_PX_MS = 0.3;
const DEEP_CUT_SWIPE_FLICK_RATIO = 2.0;
const DEEP_CUT_SWIPE_SCROLL_DELTA_TOLERANCE_PX = 2;
const DEEP_CUT_SWIPE_INTERACTIVE_SELECTOR =
    'input, textarea, select, [contenteditable="true"], [role="slider"], [data-swipe-ignore="true"]';

export type DeepCutSwipeAxis = 'pending' | 'x' | 'y' | 'cancelled';

export interface DeepCutScrollSnapshot {
    el: HTMLElement;
    initialScrollTop: number;
}

export interface DeepCutSwipeGesture {
    touchId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    startTime: number;
    axis: DeepCutSwipeAxis;
    scrollAncestors: DeepCutScrollSnapshot[];
}

export function resolveDeepCutSwipeAxis(
    currentAxis: DeepCutSwipeAxis,
    dx: number,
    dy: number
): DeepCutSwipeAxis {
    if (currentAxis !== 'pending') return currentAxis;
    const absDx = Math.abs(dx);
    const absDy = Math.abs(dy);
    if (absDy >= DEEP_CUT_SWIPE_Y_LOCK_PX && absDx < absDy * DEEP_CUT_SWIPE_AXIS_LOCK_RATIO) {
        return 'y';
    }
    if (absDx >= DEEP_CUT_SWIPE_X_LOCK_PX && absDx >= absDy * DEEP_CUT_SWIPE_AXIS_LOCK_RATIO) {
        return 'x';
    }
    return 'pending';
}

export function evaluateDeepCutSwipeCommit(params: {
    axis: DeepCutSwipeAxis;
    dx: number;
    dy: number;
    elapsedMs: number;
    hasVerticalScrollDelta: boolean;
}): 'next' | 'prev' | null {
    if (params.axis === 'y' || params.axis === 'cancelled' || params.hasVerticalScrollDelta) {
        return null;
    }
    const absDx = Math.abs(params.dx);
    const absDy = Math.abs(params.dy);
    if (absDx < absDy * DEEP_CUT_SWIPE_FINAL_RATIO) {
        return null;
    }
    const safeElapsed = Math.max(1, params.elapsedMs);
    const vx = absDx / safeElapsed;
    const isDeliberate = absDx >= DEEP_CUT_SWIPE_MIN_DISTANCE_PX;
    const isCrispFlick =
        absDx >= DEEP_CUT_SWIPE_FLICK_MIN_DISTANCE_PX &&
        safeElapsed <= DEEP_CUT_SWIPE_FLICK_MAX_MS &&
        vx >= DEEP_CUT_SWIPE_FLICK_MIN_VELOCITY_PX_MS &&
        absDx >= absDy * DEEP_CUT_SWIPE_FLICK_RATIO;
    if (!isDeliberate && !isCrispFlick) {
        return null;
    }
    return params.dx < 0 ? 'next' : 'prev';
}

function isScrollableOverflowValue(val: string | undefined): boolean {
    return val === 'auto' || val === 'scroll' || val === 'overlay';
}

function collectVerticalScrollAncestors(
    targetEl: HTMLElement | null,
    boundaryEl: HTMLElement
): DeepCutScrollSnapshot[] {
    const snapshots: DeepCutScrollSnapshot[] = [];
    let el: HTMLElement | null = targetEl;
    while (el && el !== boundaryEl) {
        const computedOverflowY =
            typeof window !== 'undefined' ? window.getComputedStyle(el).overflowY : '';
        if (
            isScrollableOverflowValue(computedOverflowY) ||
            isScrollableOverflowValue(el.style.overflowY) ||
            el.classList.contains('overflow-y-auto') ||
            el.classList.contains('overflow-y-scroll')
        ) {
            snapshots.push({ el, initialScrollTop: el.scrollTop });
        }
        el = el.parentElement;
    }
    return snapshots;
}

function hasVerticalScrollMoved(ancestors: DeepCutScrollSnapshot[]): boolean {
    return ancestors.some(
        ({ el, initialScrollTop }) =>
            Math.abs(el.scrollTop - initialScrollTop) > DEEP_CUT_SWIPE_SCROLL_DELTA_TOLERANCE_PX
    );
}

function hasHorizontallyScrollableAncestor(
    targetEl: HTMLElement | null,
    boundaryEl: HTMLElement
): boolean {
    let el: HTMLElement | null = targetEl;
    while (el && el !== boundaryEl) {
        const computedOverflowX =
            typeof window !== 'undefined' ? window.getComputedStyle(el).overflowX : '';
        if (
            (isScrollableOverflowValue(computedOverflowX) ||
                isScrollableOverflowValue(el.style.overflowX) ||
                el.classList.contains('overflow-x-auto') ||
                el.classList.contains('overflow-x-scroll')) &&
            el.scrollWidth > el.clientWidth + 1
        ) {
            return true;
        }
        el = el.parentElement;
    }
    return false;
}

function getTouchId(touch: React.Touch): number {
    return typeof touch.identifier === 'number' ? touch.identifier : 0;
}

function findTouchById(
    list: React.TouchList | undefined,
    touchId: number
): React.Touch | null {
    if (!list || list.length === 0) return null;
    for (let i = 0; i < list.length; i++) {
        if (getTouchId(list[i]) === touchId) {
            return list[i];
        }
    }
    return null;
}

function getNowMs(): number {
    return typeof performance !== 'undefined' && typeof performance.now === 'function'
        ? performance.now()
        : Date.now();
}

const DetailsPanelInner: React.FC<DetailsPanelProps> = ({
    selectedNode, activeNodes, detailsCache, onUpdateDetailsCache, loadingNodeIds, onTogglePinNode, onReorderPinNode, pinnedNodes, onRefreshNode,
    error, systemError, graphData, libraryArtists, seedArtists, onAddArtist, isCollapsed, onToggleCollapse,
    isSmallScreen, activeMobileTab, onNodeClick, onNavigate, isGlobalLoading, onCancelGlobalLoading, unreadCount, isActive, collapseBtnRef,
    detailsBodyAnchorRef, zineBtnRef, onZineButtonVisibilityChange,
    isMagazineViewOpen, onMagazineViewToggle, chatHistories, onUpdateChatHistories, onAddToStack,
    isGuest = false, onAuthRequest, user, userTaste, isAdmin = false, tokenBalance = 0, projectId,
    onUpdateTasteProfile, onShowToast, onOpenTasteModal, projectName, onStashArtist, onOpenStackDrawer,
    activeDeepWebSession, onUpdateDeepWebSession, isStaticMockup = false,
    scenes = [], activeSceneId, crossSceneLinks, overarchingRationale,
    overarchingZineTitle, overarchingZineIntro, overarchingZineImages, zineAutoImagesSeeded, onUpdateZineImages, onApplyAutoSeededZineImages, onSwapZineImages, onUpdateZineTitle, onUpdateZineIntro,
    dimmedSceneIds, dimmedDuplicateNodeIds, activeFilters,
    isPassiveSelection = false, onCollapsedStepNode,
    gravityRootOverrides, onSelectGravityRootOverride, onSwapArtistArtwork,
    entityNotes, onSaveEntityNote,
    pendingZineSectionAnchor, onClearPendingZineSectionAnchor
}) => {
    const [viewedIndex, setViewedIndex] = useState(0);
    const [chatLoadingMap, setChatLoadingMap] = useState<Map<string, boolean>>(new Map());
    const [magazineSortBy, setMagazineSortBy] = useState<ZineSortBy>('default');
    const [magazineSearchQuery, setMagazineSearchQuery] = useState('');
    const [isMagazineSearchOpen, setIsMagazineSearchOpen] = useState(false);
    const [selectedZineSceneId, setSelectedZineSceneId] = useState<'all' | string>('all');
    const [zineTypeFilter, setZineTypeFilter] = useState<ZineTypeFilter>('all');
    const [isViewMenuOpen, setIsViewMenuOpen] = useState(false);
    const [hasSeenMagazineView, setHasSeenMagazineView] = useState(false);
    const [jitLoadingIds, setJitLoadingIds] = useState<Set<string>>(new Set());

    const renderMode: 'magazine' | 'panel' = isMagazineViewOpen ? 'magazine' : 'panel';
    const [isTransitioning, setIsTransitioning] = useState(false);
    const [showScrollTop, setShowScrollTop] = useState(false);
    const [isEditingZine, setIsEditingZine] = useState(false);
    const [failedZineImageUrls, setFailedZineImageUrls] = useState<Set<string>>(new Set());
    const [autoSeededSlotKeys, setAutoSeededSlotKeys] = useState<Set<string>>(() => new Set());
    const [autoSeedingTargets, setAutoSeedingTargets] = useState<Set<string>>(() => new Set());
    const [isPreparingPdf, setIsPreparingPdf] = useState(false);
    const isPreparingPdfRef = useRef(false);
    const isMountedRef = useRef(true);
    const isMagazineViewOpenRef = useRef(isMagazineViewOpen);
    isMagazineViewOpenRef.current = isMagazineViewOpen;
    const inFlightAutoSeedKeyRef = useRef<string | null>(null);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);
    const [localGravityRootOverrides, setLocalGravityRootOverrides] = useState<Record<string, string>>({});
    const [zineSoloMarkerId, setZineSoloMarkerId] = useState<string | null>(null);
    const [zineInkPopoverState, setZineInkPopoverState] = useState<MarkerInkActivatePayload | null>(null);
    const [activeStickyNote, setActiveStickyNote] = useState<{
        nodeKey: string;
        anchor: 'icon' | 'inline';
    } | null>(null);
    const zineHeadingCommittersRef = useRef<Map<string, () => void>>(new Map());
    const registerZineHeadingCommit = useCallback((key: string, fn: (() => void) | null) => {
        if (fn) {
            zineHeadingCommittersRef.current.set(key, fn);
        } else {
            zineHeadingCommittersRef.current.delete(key);
        }
    }, []);
    const zineViewportTier = useZineViewportTier(isSmallScreen);

    const activeUserMarkers = useMemo(
        () => (userTaste || []).filter((p) => p && p.isActive),
        [userTaste]
    );

    const effectiveZineSpotlightMarkerId = zineSoloMarkerId;

    useEffect(() => {
        if (!isMagazineViewOpen) {
            setZineSoloMarkerId(null);
            setZineInkPopoverState(null);
        }
        setActiveStickyNote(null);
    }, [isMagazineViewOpen]);

    useEffect(() => {
        const activeIds = new Set(activeUserMarkers.map((p) => p.id));
        setZineSoloMarkerId((prev) => (prev && activeIds.has(prev) ? prev : null));
        setZineInkPopoverState((prev) => {
            if (!prev) return null;
            const remaining = prev.markers.filter((m) => activeIds.has(m.id));
            return remaining.length > 0 ? { ...prev, markers: remaining } : null;
        });
    }, [activeUserMarkers]);

    const handleZineClearSolo = useCallback(() => {
        setZineSoloMarkerId(null);
        setZineInkPopoverState(null);
    }, []);

    const handleZineClosePopover = useCallback(() => {
        setZineInkPopoverState(null);
    }, []);

    const handleZineSelectMarker = useCallback((markerId: string) => {
        setZineSoloMarkerId((prev) => (prev === markerId ? null : markerId));
    }, []);

    const handleToggleStickyNoteForNode = useCallback(
        (noteKey: string, anchor: 'icon' | 'inline' = 'icon') => {
            const normalizedKey = normalizeEntityNoteKey(noteKey);
            if (!normalizedKey) return;
            setZineInkPopoverState(null);
            setActiveStickyNote((prev) => {
                if (prev && prev.nodeKey === normalizedKey) {
                    if (prev.anchor === anchor || isGuest) {
                        return null;
                    }
                    return { nodeKey: normalizedKey, anchor };
                }
                return { nodeKey: normalizedKey, anchor };
            });
        },
        [isGuest]
    );

    const handleZineMarkerInkActivate = useCallback(
        (payload: MarkerInkActivatePayload) => {
            setActiveStickyNote(null);
            if (payload.markers.length === 1) {
                const targetId = payload.markers[0].id;
                if (zineSoloMarkerId === targetId) {
                    setZineSoloMarkerId(null);
                    setZineInkPopoverState(null);
                } else {
                    setZineSoloMarkerId(targetId);
                    setZineInkPopoverState(payload);
                }
                return;
            }
            setZineInkPopoverState((prev) =>
                prev && prev.anchorEl === payload.anchorEl ? null : payload
            );
        },
        [zineSoloMarkerId]
    );

    useMarkerSoloDismissal(
        isMagazineViewOpen && Boolean(zineSoloMarkerId || zineInkPopoverState),
        handleZineClearSolo
    );

    const zineMarkerProseRules = useMemo(
        () => buildMarkerProseRules(activeUserMarkers),
        [activeUserMarkers]
    );

    const boardSharedMembersIndex = useMemo(
        () =>
            computeBoardSharedMembersIndex({
                nodes: graphData?.nodes || [],
                detailsCache,
                scenes,
                activeSceneId,
            }),
        [graphData?.nodes, detailsCache, scenes, activeSceneId]
    );

    const effectiveGravityRootOverrides = onSelectGravityRootOverride
        ? (gravityRootOverrides || EMPTY_GRAVITY_OVERRIDES)
        : localGravityRootOverrides;

    const handleSelectArtistGravityRoot = useCallback((artistCanonicalId: string, rootCanonicalId: string | null) => {
        const artistKey = normalizeGravityEntityId(artistCanonicalId);
        if (!artistKey) return;
        const nextRootKey = rootCanonicalId ? normalizeGravityEntityId(rootCanonicalId) : null;
        if (onSelectGravityRootOverride) {
            onSelectGravityRootOverride(artistKey, nextRootKey);
            return;
        }
        setLocalGravityRootOverrides((prev) => {
            const currentVal = prev[artistKey] ?? null;
            if (!nextRootKey || nextRootKey === artistKey) {
                if (!(artistKey in prev)) return prev;
                const next = { ...prev };
                delete next[artistKey];
                return next;
            }
            if (currentVal === nextRootKey) return prev;
            return { ...prev, [artistKey]: nextRootKey };
        });
    }, [onSelectGravityRootOverride]);

    const canEditZine = Boolean(!isGuest && user && !isStaticMockup && !isGlobalLoading && onUpdateZineImages);
    const canSaveSharedZine = Boolean(isGuest && !isStaticMockup && !isGlobalLoading && onAuthRequest);

    const populatedZineScenes = useMemo(() => {
        return (scenes || [])
            .map((scene, idx) => ({
                scene,
                idx,
                sceneKey: scene.sceneId || scene.id || `scene-${idx + 1}`,
                label: getSceneDisplayName(scene, idx),
            }))
            .filter(({ scene }) => isSceneCuratedOrCompleted(scene));
    }, [scenes]);

    const {
        nodeSceneMemberships,
        zineSceneOptions,
        zineOverlapOptions,
        zineBridgesCount,
    } = useMemo(() => {
        const memberships = new Map<string, string[]>();
        const exclusiveCounts = new Map<string, number>();
        const overlapBuckets = new Map<string, { sceneKeys: string[]; labels: string[]; count: number }>();
        let bridges = 0;

        if (populatedZineScenes.length >= 2) {
            for (const node of activeNodes) {
                const matchedKeys: string[] = [];
                const matchedLabels: string[] = [];
                for (const entry of populatedZineScenes) {
                    if (isNodeInPopulatedScene(node, entry.scene)) {
                        matchedKeys.push(entry.sceneKey);
                        matchedLabels.push(entry.label);
                    }
                }
                memberships.set(node.id, matchedKeys);
                if (matchedKeys.length === 1) {
                    const soleKey = matchedKeys[0];
                    exclusiveCounts.set(soleKey, (exclusiveCounts.get(soleKey) || 0) + 1);
                } else if (matchedKeys.length >= 2) {
                    bridges += 1;
                    const overlapKey = `overlap:${matchedKeys.join('+')}`;
                    const existing = overlapBuckets.get(overlapKey);
                    if (existing) {
                        existing.count += 1;
                    } else {
                        overlapBuckets.set(overlapKey, {
                            sceneKeys: matchedKeys,
                            labels: matchedLabels,
                            count: 1,
                        });
                    }
                }
            }
        }

        const formatOverlapLabel = (labels: string[]) => {
            if (labels.length <= 1) return labels[0] || '';
            if (labels.length === 2) return `${labels[0]} & ${labels[1]}`;
            return `${labels.slice(0, -1).join(', ')} & ${labels[labels.length - 1]}`;
        };

        const sceneOptions: ZineSceneOption[] = populatedZineScenes
            .filter((entry) => !isZeroNodeEditorialBridge(entry.scene))
            .map((entry) => ({
                sceneKey: entry.sceneKey,
                label: entry.label,
                count: exclusiveCounts.get(entry.sceneKey) || 0,
            }));

        const sceneIndexByKey = new Map<string, number>(
            populatedZineScenes.map((e, i): [string, number] => [e.sceneKey, i])
        );
        const overlapOptions: ZineOverlapOption[] = Array.from(overlapBuckets.entries())
            .map(([overlapKey, bucket]) => ({
                overlapKey,
                sceneKeys: bucket.sceneKeys,
                label: formatOverlapLabel(bucket.labels),
                count: bucket.count,
            }))
            .sort((a, b) => {
                const minLen = Math.min(a.sceneKeys.length, b.sceneKeys.length);
                for (let i = 0; i < minLen; i++) {
                    const diff = (sceneIndexByKey.get(a.sceneKeys[i]) ?? 99) - (sceneIndexByKey.get(b.sceneKeys[i]) ?? 99);
                    if (diff !== 0) return diff;
                }
                return a.sceneKeys.length - b.sceneKeys.length;
            });

        return {
            nodeSceneMemberships: memberships,
            zineSceneOptions: sceneOptions,
            zineOverlapOptions: overlapOptions,
            zineBridgesCount: bridges,
        };
    }, [activeNodes, populatedZineScenes]);

    const activeSceneFilterEntry = useMemo(() => {
        if (selectedZineSceneId === 'all' || selectedZineSceneId === 'bridges:all' || selectedZineSceneId.startsWith('overlap:')) {
            return null;
        }
        return populatedZineScenes.find(s => s.sceneKey === selectedZineSceneId) || null;
    }, [populatedZineScenes, selectedZineSceneId]);

    const activeOverlapFilterEntry = useMemo(() => {
        if (!selectedZineSceneId.startsWith('overlap:')) return null;
        return zineOverlapOptions.find(o => o.overlapKey === selectedZineSceneId) || null;
    }, [zineOverlapOptions, selectedZineSceneId]);

    const isAllBridgesFilterActive = selectedZineSceneId === 'bridges:all' && zineOverlapOptions.length >= 2;
    const isZineScopeFiltered = Boolean(activeSceneFilterEntry || activeOverlapFilterEntry || isAllBridgesFilterActive);
    const activeScopeLabel = activeSceneFilterEntry
        ? activeSceneFilterEntry.label
        : activeOverlapFilterEntry
            ? activeOverlapFilterEntry.label
            : isAllBridgesFilterActive
                ? 'All Cross-Scenes'
                : 'All Scenes';

    const activeSceneBridgesTarget = useMemo(() => {
        if (!activeSceneFilterEntry) return null;
        const matchingOverlaps = zineOverlapOptions.filter(o =>
            o.sceneKeys.includes(activeSceneFilterEntry.sceneKey)
        );
        if (matchingOverlaps.length === 0) return null;
        if (matchingOverlaps.length === 1) return matchingOverlaps[0].overlapKey;
        return zineOverlapOptions.length >= 2 ? 'bridges:all' : matchingOverlaps[0].overlapKey;
    }, [activeSceneFilterEntry, zineOverlapOptions]);

    const hasMultipleZineTypes = useMemo(() => {
        let hasArtist = false;
        let hasLabel = false;
        for (const node of activeNodes) {
            if (node.type === 'label') {
                hasLabel = true;
            } else {
                hasArtist = true;
            }
            if (hasArtist && hasLabel) return true;
        }
        return false;
    }, [activeNodes]);

    const isZineTypeFiltered = hasMultipleZineTypes && zineTypeFilter !== 'all';

    const zineTypeCounts: ZineTypeCounts = useMemo(() => {
        let scopedNodes = activeNodes;
        if (isZineScopeFiltered) {
            scopedNodes = activeNodes.filter(node => {
                const memberKeys = nodeSceneMemberships.get(node.id)
                    ?? populatedZineScenes.filter(e => isNodeInPopulatedScene(node, e.scene)).map(e => e.sceneKey);
                if (activeSceneFilterEntry) {
                    return memberKeys.length === 1 && memberKeys[0] === activeSceneFilterEntry.sceneKey;
                }
                if (activeOverlapFilterEntry) {
                    return memberKeys.length === activeOverlapFilterEntry.sceneKeys.length &&
                        `overlap:${memberKeys.join('+')}` === activeOverlapFilterEntry.overlapKey;
                }
                if (isAllBridgesFilterActive) {
                    return memberKeys.length >= 2;
                }
                return true;
            });
        }
        let artists = 0;
        let labels = 0;
        for (const node of scopedNodes) {
            if (node.type === 'label') {
                labels += 1;
            } else {
                artists += 1;
            }
        }
        return { all: scopedNodes.length, artists, labels };
    }, [activeNodes, isZineScopeFiltered, nodeSceneMemberships, populatedZineScenes, activeSceneFilterEntry, activeOverlapFilterEntry, isAllBridgesFilterActive]);

    const zineBoardResetKey = useMemo(
        () => projectId || `share::${projectName || ''}::${(scenes || []).map(s => s.seedArtists || '').join('|')}`,
        [projectId, projectName, scenes]
    );

    useEffect(() => {
        if (!isMagazineViewOpen || !canEditZine) {
            setIsEditingZine(false);
        }
    }, [isMagazineViewOpen, canEditZine]);

    useEffect(() => {
        if (!isMagazineViewOpen) {
            setSelectedZineSceneId('all');
            setZineTypeFilter('all');
            setIsViewMenuOpen(false);
        }
    }, [isMagazineViewOpen]);

    useEffect(() => {
        setSelectedZineSceneId('all');
        setZineTypeFilter('all');
        setMagazineSortBy('default');
        setIsViewMenuOpen(false);
        setLocalGravityRootOverrides({});
        setActiveStickyNote(null);
    }, [zineBoardResetKey]);

    useEffect(() => {
        if (!hasMultipleZineTypes && zineTypeFilter !== 'all') {
            setZineTypeFilter('all');
        }
    }, [hasMultipleZineTypes, zineTypeFilter]);

    useEffect(() => {
        if (isMagazineSearchOpen) {
            setIsViewMenuOpen(false);
        }
    }, [isMagazineSearchOpen]);

    useEffect(() => {
        if (populatedZineScenes.length < 2) {
            if (selectedZineSceneId !== 'all') setSelectedZineSceneId('all');
            return;
        }
        if (selectedZineSceneId === 'all') return;
        if (selectedZineSceneId === 'bridges:all') {
            if (zineOverlapOptions.length < 2) {
                setSelectedZineSceneId('all');
            }
            return;
        }
        if (selectedZineSceneId.startsWith('overlap:')) {
            if (!zineOverlapOptions.some(o => o.overlapKey === selectedZineSceneId)) {
                setSelectedZineSceneId('all');
            }
            return;
        }
        if (!populatedZineScenes.some(s => s.sceneKey === selectedZineSceneId)) {
            setSelectedZineSceneId('all');
        }
    }, [populatedZineScenes, zineOverlapOptions, selectedZineSceneId]);

    const handleSelectZineSceneFilter = useCallback((nextSceneId: 'all' | string) => {
        setSelectedZineSceneId(nextSceneId);
        setIsViewMenuOpen(false);
        const container = magazineScrollContainerRef.current || (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);
        if (container) {
            container.scrollTop = 0;
        }
    }, []);

    const handleResetZineView = useCallback(() => {
        setSelectedZineSceneId('all');
        setZineTypeFilter('all');
        setMagazineSortBy('default');
        setIsViewMenuOpen(false);
        const container = magazineScrollContainerRef.current || (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);
        if (container) {
            container.scrollTop = 0;
        }
    }, []);

    const handleMarkZineImageFailed = useCallback((url: string) => {
        setFailedZineImageUrls((prev) => {
            if (prev.has(url)) return prev;
            const next = new Set(prev);
            next.add(url);
            return next;
        });
    }, []);

    const handleSaveZineImageSlot = useCallback((
        target: 'overarching' | string,
        slotIndex: number,
        entry: ZineEditorialImageEntry
    ) => {
        const nextUrl = typeof entry === 'string' ? entry : entry?.url;
        if (nextUrl) {
            setFailedZineImageUrls((prev) => {
                if (!prev.has(nextUrl)) return prev;
                const next = new Set(prev);
                next.delete(nextUrl);
                return next;
            });
        }
        onUpdateZineImages?.(target, slotIndex, entry);
    }, [onUpdateZineImages]);

    // Clear Zine search overlay whenever Zine / Magazine View is closed (audio persists site-wide)
    const prevIsMagazineViewOpenRef = useRef(isMagazineViewOpen);
    useEffect(() => {
        if (prevIsMagazineViewOpenRef.current && !isMagazineViewOpen) {
            setIsMagazineSearchOpen(false);
        }
        prevIsMagazineViewOpenRef.current = isMagazineViewOpen;
    }, [isMagazineViewOpen]);

    const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
        if (!isProgrammaticScrollRef.current) {
            lastScrolledNodeIdRef.current = null;
        }
        if (e.currentTarget.scrollTop > 500) {
            setShowScrollTop(true);
        } else {
            setShowScrollTop(false);
        }
    };

    const scrollToTop = (e?: React.MouseEvent) => {
        if (e) {
            e.preventDefault();
            e.stopPropagation();
        }
        const containers = typeof document !== 'undefined'
            ? Array.from(document.querySelectorAll<HTMLElement>('#magazine-scroll-container'))
            : [];
        if (magazineScrollContainerRef.current && !containers.includes(magazineScrollContainerRef.current)) {
            containers.push(magazineScrollContainerRef.current);
        }
        const primaryEl = typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null;
        if (primaryEl && !containers.includes(primaryEl)) {
            containers.push(primaryEl);
        }

        containers.forEach((container) => {
            try {
                container.scrollTo({ top: 0, behavior: 'smooth' });
            } catch {
                container.scrollTop = 0;
            }
            setTimeout(() => {
                if (container && container.scrollTop > 0) {
                    container.scrollTop = 0;
                }
            }, 350);
        });

        // Also scroll any mobile fixed overlay wrapper and window
        const mobileWrapper = typeof document !== 'undefined' ? document.querySelector<HTMLElement>('.fixed.inset-0.z-\\[9999\\]') : null;
        if (mobileWrapper) {
            try {
                mobileWrapper.scrollTo({ top: 0, behavior: 'smooth' });
            } catch {
                mobileWrapper.scrollTop = 0;
            }
            setTimeout(() => {
                if (mobileWrapper && mobileWrapper.scrollTop > 0) {
                    mobileWrapper.scrollTop = 0;
                }
            }, 350);
        }

        if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }
    };

    const prevIsMagazineOpenRef = useRef(isMagazineViewOpen);
    useEffect(() => {
        const wasOpen = prevIsMagazineOpenRef.current;
        prevIsMagazineOpenRef.current = isMagazineViewOpen;
        if (wasOpen === isMagazineViewOpen) {
            return;
        }
        if (isMagazineViewOpen) {
            setIsTransitioning(true);
            const timer = setTimeout(() => setIsTransitioning(false), 50);
            return () => clearTimeout(timer);
        }
        setIsTransitioning(false);
    }, [isMagazineViewOpen]);

    // JIT Stub Fallback (Rule 17)
    useEffect(() => {
        if (!selectedNode || isGlobalLoading) return;

        const normId = normalizeArtistId(selectedNode.id);
        const details = detailsCache.get(normId);

        if (details?._isStub && !jitLoadingIds.has(normId) && !loadingNodeIds.has(normId)) {
            console.log(`[JIT Hydration] Intercepted stub for node ${normId}. Triggering live hydration.`);
            setJitLoadingIds(prev => new Set(prev).add(normId));

            fetchNodeDetails(selectedNode, graphData, seedArtists.join('::'))
                .then(newDetails => {
                    if (newDetails && onUpdateDetailsCache) {
                        onUpdateDetailsCache(new Map(detailsCache).set(normId, newDetails));
                        console.log(`[JIT Hydration] Success for ${normId}`);
                    }
                })
                .catch(err => {
                    console.error(`[JIT Hydration] Failed for ${normId}`, err);
                })
                .finally(() => {
                    setJitLoadingIds(prev => {
                        const next = new Set(prev);
                        next.delete(normId);
                        return next;
                    });
                });
        }
    }, [selectedNode, detailsCache, isGlobalLoading, loadingNodeIds, jitLoadingIds, graphData, seedArtists, onUpdateDetailsCache]);

    const [chatModes, setChatModes] = useState<Map<string, 'instant' | 'live'>>(new Map());
    const getChatMode = (nodeId: string) => chatModes.get(nodeId) || 'instant';
    const [liveMessageCount, setLiveMessageCount] = useState<number>(() => {
        if (activeDeepWebSession && typeof activeDeepWebSession.remainingMessages === 'number') {
            return Math.max(0, 3 - activeDeepWebSession.remainingMessages);
        }
        return 3;
    });

    useEffect(() => {
        if (activeDeepWebSession && typeof activeDeepWebSession.remainingMessages === 'number') {
            deepWebSessionIdRef.current = activeDeepWebSession.sessionId;
            setLiveMessageCount(Math.max(0, 3 - activeDeepWebSession.remainingMessages));
        } else if (!activeDeepWebSession) {
            deepWebSessionIdRef.current = null;
            setLiveMessageCount(3);
        }
    }, [activeDeepWebSession]);

    const [pendingChatMessage, setPendingChatMessage] = useState<{ nodeId: string; message: string } | null>(null);
    const [deepWebUnlockError, setDeepWebUnlockError] = useState<string | null>(null);
    const deepWebSessionIdRef = useRef<string | null>(null);

    const magazineBtnState: 'disabled' | 'attention' | 'neutral' = hasSeenMagazineView ? 'neutral' : 'attention';

    const touchGestureRef = useRef<DeepCutSwipeGesture | null>(null);
    // Reset stale touch gesture state whenever visibility, mobile tab, or Zine mode changes.
    // Prevents a prior gesture from leaking across tab switches or overlays.
    useEffect(() => {
        touchGestureRef.current = null;
    }, [isActive, activeMobileTab, isMagazineViewOpen]);

    const trackRef = useRef<HTMLDivElement>(null);
    const activeDotRef = useRef<HTMLDivElement>(null);

    const isSelectedNodeHydrating = useMemo(() => {
        if (!selectedNode) return false;
        const normId = normalizeArtistId(selectedNode.id);
        const details = detailsCache.get(selectedNode.id) ||
            detailsCache.get(selectedNode.id.toLowerCase()) ||
            detailsCache.get(normId);
        return !details;
    }, [selectedNode, detailsCache]);

    const isReconciliationPending = useMemo(() => {
        return isGlobalLoading || loadingNodeIds.size > 0 || isSelectedNodeHydrating;
    }, [isGlobalLoading, loadingNodeIds, isSelectedNodeHydrating]);



    const hasOpenedMagazineRef = useRef(false);
    const lastScrolledNodeIdRef = useRef<string | null>(null);
    const isProgrammaticScrollRef = useRef(false);
    const magazineScrollContainerRef = useRef<HTMLDivElement>(null);
    const pendingZineEditAnchorRef = useRef<{
        anchorId?: string;
        fallbackBlockAnchorId?: string;
        sectionKey?: string;
        textPrefix?: string;
        textOccurrence: number;
        prevOffset: number;
        wasAtBottom: boolean;
    } | null>(null);

    const handleToggleEditZine = useCallback(() => {
        if (isEditingZine) {
            zineHeadingCommittersRef.current.forEach((commit) => {
                commit();
            });
        }
        const scrollEl =
            magazineScrollContainerRef.current ||
            (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);

        if (!scrollEl || !isMagazineViewOpen || scrollEl.scrollTop <= 8) {
            pendingZineEditAnchorRef.current = null;
            setIsEditingZine((prev) => !prev);
            return;
        }

        const normalizeAnchorText = (val: string | null | undefined) =>
            (val || '').replace(/\s+/g, ' ').trim();

        const containerRect = scrollEl.getBoundingClientRect();
        const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
        const wasAtBottom = maxScroll > 0 && maxScroll - scrollEl.scrollTop <= 8;

        const rawCandidates = Array.from(
            scrollEl.querySelectorAll(
                '[data-zine-anchor^="heading:"], [data-zine-anchor^="figure:"], [data-zine-section-body] p, [data-zine-section-body] li, [data-zine-anchor^="card:"]'
            )
        ) as HTMLElement[];
        const candidates =
            rawCandidates.length > 0
                ? rawCandidates
                : (Array.from(
                      scrollEl.querySelectorAll(
                          '[data-zine-anchor^="block:"], [data-zine-anchor^="section:"]'
                      )
                  ) as HTMLElement[]);

        const visible = candidates
            .map((el) => ({ el, rect: el.getBoundingClientRect() }))
            .filter(
                ({ rect }) =>
                    rect.height > 0 &&
                    rect.bottom > containerRect.top + 8 &&
                    rect.top < containerRect.bottom
            )
            .sort((a, b) => a.rect.top - b.rect.top);

        const chosen =
            visible.find(({ rect }) => rect.top >= containerRect.top - 24) || visible[0];

        if (!chosen) {
            pendingZineEditAnchorRef.current = null;
            setIsEditingZine((prev) => !prev);
            return;
        }

        const { el, rect } = chosen;
        const explicitAnchorId = el.getAttribute('data-zine-anchor') || undefined;
        const blockAncestor = el.closest('[data-zine-anchor^="block:"]') as HTMLElement | null;
        const fallbackBlockAnchorId = blockAncestor?.getAttribute('data-zine-anchor') || undefined;
        const sectionBodyEl = el.closest('[data-zine-section-body]') as HTMLElement | null;
        let sectionKey =
            el.getAttribute('data-zine-section') ||
            sectionBodyEl?.getAttribute('data-zine-section-body') ||
            undefined;

        if (!sectionKey && explicitAnchorId) {
            const parts = explicitAnchorId.split(':');
            if (parts.length >= 2 && (parts[0] === 'heading' || parts[0] === 'figure' || parts[0] === 'block' || parts[0] === 'section')) {
                sectionKey = parts[1];
            }
        }

        const textPrefix =
            !explicitAnchorId || explicitAnchorId.startsWith('block:')
                ? normalizeAnchorText(el.textContent).slice(0, 64)
                : undefined;

        let textOccurrence = 0;
        if (textPrefix && sectionBodyEl) {
            const matchingEls = (Array.from(sectionBodyEl.querySelectorAll('p, li')) as HTMLElement[]).filter(
                (cand) => normalizeAnchorText(cand.textContent).slice(0, 64) === textPrefix
            );
            const idx = matchingEls.indexOf(el);
            if (idx >= 0) textOccurrence = idx;
        }

        pendingZineEditAnchorRef.current = {
            anchorId: explicitAnchorId,
            fallbackBlockAnchorId,
            sectionKey,
            textPrefix,
            textOccurrence,
            prevOffset: rect.top - containerRect.top,
            wasAtBottom,
        };
        setIsEditingZine((prev) => !prev);
    }, [isEditingZine, isMagazineViewOpen]);

    useLayoutEffect(() => {
        const anchor = pendingZineEditAnchorRef.current;
        pendingZineEditAnchorRef.current = null;
        if (!anchor || !isMagazineViewOpen) return;

        const scrollEl =
            magazineScrollContainerRef.current ||
            (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);
        if (!scrollEl) return;

        const safeEscape = (val: string) =>
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(val) : val;
        const normalizeAnchorText = (val: string | null | undefined) =>
            (val || '').replace(/\s+/g, ' ').trim();

        let targetEl: HTMLElement | null = null;
        if (anchor.anchorId) {
            targetEl = scrollEl.querySelector(
                `[data-zine-anchor="${safeEscape(anchor.anchorId)}"]`
            ) as HTMLElement | null;
        }
        if (!targetEl && anchor.sectionKey && anchor.textPrefix) {
            const sectionBody = scrollEl.querySelector(
                `[data-zine-section-body="${safeEscape(anchor.sectionKey)}"]`
            ) as HTMLElement | null;
            if (sectionBody) {
                const textEls = Array.from(sectionBody.querySelectorAll('p, li')) as HTMLElement[];
                const exactMatches = textEls.filter(
                    (cand) => normalizeAnchorText(cand.textContent).slice(0, 64) === anchor.textPrefix
                );
                if (exactMatches.length > 0) {
                    targetEl = exactMatches[Math.min(anchor.textOccurrence, exactMatches.length - 1)];
                } else {
                    const shortPrefix = anchor.textPrefix.slice(0, 32);
                    if (shortPrefix) {
                        targetEl =
                            textEls.find((cand) =>
                                normalizeAnchorText(cand.textContent).includes(shortPrefix)
                            ) || null;
                    }
                }
            }
        }
        if (!targetEl && anchor.fallbackBlockAnchorId) {
            targetEl = scrollEl.querySelector(
                `[data-zine-anchor="${safeEscape(anchor.fallbackBlockAnchorId)}"]`
            ) as HTMLElement | null;
        }
        if (!targetEl && anchor.sectionKey) {
            targetEl =
                (scrollEl.querySelector(
                    `[data-zine-anchor="heading:${safeEscape(anchor.sectionKey)}"]`
                ) as HTMLElement | null) ||
                (scrollEl.querySelector(
                    `[data-zine-anchor="section:${safeEscape(anchor.sectionKey)}"]`
                ) as HTMLElement | null);
        }

        const hasScrollBounds = scrollEl.scrollHeight > scrollEl.clientHeight;
        const nextMaxScroll = hasScrollBounds
            ? Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight)
            : Number.MAX_SAFE_INTEGER;

        let nextScrollTop = scrollEl.scrollTop;
        if (targetEl) {
            const containerRect = scrollEl.getBoundingClientRect();
            const targetRect = targetEl.getBoundingClientRect();
            const delta = targetRect.top - containerRect.top - anchor.prevOffset;
            nextScrollTop = Math.max(0, Math.min(nextMaxScroll, scrollEl.scrollTop + delta));
        } else if (anchor.wasAtBottom && hasScrollBounds) {
            nextScrollTop = nextMaxScroll;
        }

        isProgrammaticScrollRef.current = true;
        scrollEl.scrollTop = nextScrollTop;
        isProgrammaticScrollRef.current = false;
        setShowScrollTop(scrollEl.scrollTop > 500);
    }, [isEditingZine, isMagazineViewOpen]);

    const selectedNodeRawId = selectedNode?.id ?? null;

    useEffect(() => {
        if (!isMagazineViewOpen) {
            setActiveStickyNote(null);
        }
    }, [selectedNodeRawId, isMagazineViewOpen]);
    const selectedNodeCanonRaw = selectedNode ? stripSceneNamespace(selectedNode.canonicalId || selectedNode.id) : null;
    const selectedNodeCanonId = selectedNodeCanonRaw ? selectedNodeCanonRaw.toLowerCase() : null;

    useEffect(() => {
        const container = magazineScrollContainerRef.current || (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);
        if (!isMagazineViewOpen) {
            hasOpenedMagazineRef.current = false;
            lastScrolledNodeIdRef.current = null;
            if (container && container.scrollTop !== 0) {
                container.scrollTop = 0;
            }
            return;
        }

        if (!hasOpenedMagazineRef.current) {
            hasOpenedMagazineRef.current = true;
            if (container && !pendingZineSectionAnchor?.sceneKey) {
                container.scrollTop = 0;
            }
            if (selectedNodeCanonId) {
                lastScrolledNodeIdRef.current = selectedNodeCanonId;
            }
            return;
        }

        if (pendingZineSectionAnchor?.sceneKey) {
            return;
        }

        const selectedCanon = selectedNodeCanonId;
        if (selectedNodeRawId && selectedNodeCanonRaw) {
            // If the target artist is currently filtered out by a Zine search query, Type, or Scene/Overlap Filter, clear the blocking filter so the card renders
            if (magazineSearchQuery.trim() || selectedZineSceneId !== 'all' || zineTypeFilter !== 'all') {
                const isPresent = filteredAndSortedNodes.some(n => {
                    const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
                    return nCanon === selectedCanon || normalizeArtistId(nCanon) === normalizeArtistId(selectedCanon || '');
                });
                if (!isPresent) {
                    if (magazineSearchQuery.trim()) {
                        setMagazineSearchQuery('');
                        setIsMagazineSearchOpen(false);
                    }
                    if (selectedZineSceneId !== 'all' || zineTypeFilter !== 'all') {
                        setSelectedZineSceneId('all');
                        setZineTypeFilter('all');
                        setIsViewMenuOpen(false);
                    }
                }
            }

            // On mobile a 300ms tab-switch animation (duration-300) runs concurrently
            // with this scroll. Wait for it to fully settle before measuring bounding
            // rects. On desktop there is no tab animation, 50ms is sufficient.
            const SCROLL_DELAY = isSmallScreen ? 350 : 50;
            // Small breathing room so the card top doesn't sit flush against the
            // container edge. Increased to 40px to absorb the browser's momentum
            // bounce on downward scrolls. Must be less than actionIconsRef.offsetHeight
            // (~44px) so the sentinel stays below the boundary (big title renders).
            const SCROLL_PADDING = 40;

            const safeEscape = (val: string) => {
                return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(val) : val;
            };

            const timeoutId = setTimeout(() => {
                const scrollEl = magazineScrollContainerRef.current || (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);
                if (!scrollEl) return;

                const rawId = selectedNodeRawId;
                const canonId = selectedNodeCanonRaw;
                const normId = normalizeArtistId(canonId);

                const rawEsc = safeEscape(rawId);
                const canonEsc = safeEscape(canonId);
                const normEsc = safeEscape(normId);

                const targetEl =
                    scrollEl.querySelector<HTMLElement>(`#magazine-card-${rawEsc}`) ||
                    scrollEl.querySelector<HTMLElement>(`#magazine-card-${canonEsc}`) ||
                    scrollEl.querySelector<HTMLElement>(`#magazine-card-${normEsc}`) ||
                    scrollEl.querySelector<HTMLElement>(`[data-canonical-id="${canonId}" i]`) ||
                    scrollEl.querySelector<HTMLElement>(`[data-canonical-id="${normId}" i]`) ||
                    scrollEl.querySelector<HTMLElement>(`[data-node-id="${rawId}" i]`) ||
                    scrollEl.querySelector<HTMLElement>(`[data-node-id="${canonId}" i]`) ||
                    (typeof document !== 'undefined' ? (
                        document.getElementById(`magazine-card-${rawId}`) ||
                        document.getElementById(`magazine-card-${canonId}`) ||
                        document.getElementById(`magazine-card-${normId}`)
                    ) : null);

                if (targetEl) {
                    const containerRect = scrollEl.getBoundingClientRect();
                    const targetRect = targetEl.getBoundingClientRect();
                    const relativeTop = targetRect.top - containerRect.top + scrollEl.scrollTop;
                    const destination = Math.max(0, relativeTop - SCROLL_PADDING);

                    isProgrammaticScrollRef.current = true;
                    scrollEl.scrollTo({ top: destination, behavior: 'smooth' });
                    lastScrolledNodeIdRef.current = canonId.toLowerCase();
                    setTimeout(() => {
                        isProgrammaticScrollRef.current = false;
                    }, 600);
                }
            }, SCROLL_DELAY);
            return () => clearTimeout(timeoutId);
        }
    }, [selectedNodeRawId, selectedNodeCanonId, isMagazineViewOpen]);

    useEffect(() => {
        if (!isMagazineViewOpen || !pendingZineSectionAnchor?.sceneKey) return;
        const targetKey = pendingZineSectionAnchor.sceneKey;
        const needsFilterReset =
            Boolean(magazineSearchQuery.trim()) ||
            selectedZineSceneId !== 'all' ||
            zineTypeFilter !== 'all';

        if (needsFilterReset) {
            if (magazineSearchQuery.trim()) {
                setMagazineSearchQuery('');
                setIsMagazineSearchOpen(false);
            }
            if (selectedZineSceneId !== 'all') {
                setSelectedZineSceneId('all');
            }
            if (zineTypeFilter !== 'all') {
                setZineTypeFilter('all');
            }
            setIsViewMenuOpen(false);
        }

        let cancelled = false;
        let raf1: number | null = null;
        let raf2: number | null = null;
        let timerId: ReturnType<typeof setTimeout> | null = null;

        const scrollToTarget = () => {
            if (cancelled) return;
            const scrollEl =
                magazineScrollContainerRef.current ||
                (typeof document !== 'undefined' ? document.getElementById('magazine-scroll-container') : null);
            if (!scrollEl) {
                onClearPendingZineSectionAnchor?.();
                return;
            }
            const safeEscape = (val: string) =>
                typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(val) : val;
            const targetEl = scrollEl.querySelector(
                `[data-zine-anchor="section:${safeEscape(targetKey)}"]`
            ) as HTMLElement | null;

            if (targetEl) {
                const containerRect = scrollEl.getBoundingClientRect();
                const targetRect = targetEl.getBoundingClientRect();
                if (containerRect.height === 0 && targetRect.top === 0 && typeof targetEl.scrollIntoView === 'function') {
                    targetEl.scrollIntoView({ block: 'start' });
                } else {
                    const targetTop = Math.max(0, scrollEl.scrollTop + (targetRect.top - containerRect.top) - 24);
                    isProgrammaticScrollRef.current = true;
                    scrollEl.scrollTop = targetTop;
                    isProgrammaticScrollRef.current = false;
                    setShowScrollTop(scrollEl.scrollTop > 500);
                }
            }
            onClearPendingZineSectionAnchor?.();
        };

        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            raf1 = window.requestAnimationFrame(() => {
                if (needsFilterReset) {
                    raf2 = window.requestAnimationFrame(scrollToTarget);
                } else {
                    scrollToTarget();
                }
            });
        } else {
            timerId = setTimeout(scrollToTarget, needsFilterReset ? 32 : 0);
        }

        return () => {
            cancelled = true;
            if (raf1 !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(raf1);
            }
            if (raf2 !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
                window.cancelAnimationFrame(raf2);
            }
            if (timerId !== null) {
                clearTimeout(timerId);
            }
        };
    }, [isMagazineViewOpen, pendingZineSectionAnchor, onClearPendingZineSectionAnchor]);

    const chatHistoriesRef = useRef(chatHistories);
    useEffect(() => { chatHistoriesRef.current = chatHistories; }, [chatHistories]);

    const handleSendMessage = async (nodeId: string, message: string, forceLive = false, overrideDeepWebSessionId?: string) => {
        const currentMode = getChatMode(nodeId);
        if (currentMode === 'live' && isGuest) {
            onAuthRequest?.();
            return;
        }
        if (currentMode === 'live' && liveMessageCount >= 3 && !forceLive) {
            if (isGuest) {
                onAuthRequest?.();
                return;
            }
            setDeepWebUnlockError(null);
            setPendingChatMessage({ nodeId, message });
            return;
        }

        const history = (chatHistoriesRef.current || chatHistories).get(nodeId) || [];
        const newHistory = [
            ...history,
            { role: 'user', text: message, timestamp: Date.now(), mode: currentMode } as QaChatMessage
        ];

        onUpdateChatHistories((prev) => {
            const next = new Map(prev);
            next.set(nodeId, newHistory);
            return next;
        });
        setChatLoadingMap(prev => new Map(prev).set(nodeId, true));
        let didIncrementLiveCount = false;

        try {
            const currentNode = activeNodes.find(n => n.id.toLowerCase() === nodeId.toLowerCase());
            if (!currentNode) return;

            if (currentMode === 'instant') {
                const aiTimestamp = Date.now();
                await streamLocalHeuristicChat(
                    currentNode,
                    message,
                    detailsCache,
                    graphData,
                    (chunk) => {
                        onUpdateChatHistories((prev) => {
                            const next = new Map(prev);
                            next.set(nodeId, [
                                ...newHistory,
                                { role: 'model', text: chunk, timestamp: aiTimestamp, mode: 'instant' } as QaChatMessage
                            ]);
                            return next;
                        });
                    },
                    {
                        scenes,
                        crossSceneLinks,
                        overarchingRationale,
                        activeSceneId,
                        seedArtists: allScenesSeedArtists,
                        projectName,
                        userTaste,
                    }
                );
            } else {
                setLiveMessageCount(prev => {
                    const nextCount = prev + 1;
                    onUpdateDeepWebSession?.((prevSession) => {
                        if (!prevSession) return prevSession;
                        return {
                            ...prevSession,
                            remainingMessages: Math.max(0, 3 - nextCount),
                        };
                    });
                    return nextCount;
                });
                didIncrementLiveCount = true;
                const aiTimestamp = Date.now();
                let idToken: string | undefined;
                try {
                    if (auth?.currentUser && typeof auth.currentUser.getIdToken === 'function') {
                        idToken = await auth.currentUser.getIdToken();
                    }
                } catch (_) { }
                const activeSessionId = overrideDeepWebSessionId || deepWebSessionIdRef.current || undefined;
                const chatPromise = streamNodeChat(
                    currentNode,
                    history,
                    message,
                    graphData,
                    (chunk) => {
                        onUpdateChatHistories((prev) => {
                            const next = new Map(prev);
                            next.set(nodeId, [
                                ...newHistory,
                                { role: 'model', text: chunk, timestamp: aiTimestamp, mode: 'live' } as QaChatMessage
                            ]);
                            return next;
                        });
                    },
                    {
                        idToken,
                        deepWebSessionId: activeSessionId,
                        useSearch: true,
                        detailsCache,
                        projectId: projectId || undefined,
                        projectName,
                        seedArtists: allScenesSeedArtists,
                        userTaste,
                        nodeId: currentNode.id,
                        nodeName: currentNode.type === 'label'
                            ? cleanLabelDisplayName(currentNode.label || currentNode.id, graphData.nodes)
                            : cleanArtistDisplayName(currentNode.id, graphData.nodes),
                        scenes,
                        crossSceneLinks,
                        overarchingRationale,
                        activeSceneId,
                    }
                );

                let timeoutId: ReturnType<typeof setTimeout> | undefined;
                const timeoutPromise = new Promise((_, reject) => {
                    timeoutId = setTimeout(() => reject(new Error("Chat request timed out")), 45000);
                });

                try {
                    await Promise.race([chatPromise, timeoutPromise]);
                } finally {
                    if (timeoutId !== undefined) {
                        clearTimeout(timeoutId);
                    }
                }
            }
        } catch (err: any) {
            console.error("Chat error:", err);
            const isLeaseExhaustedError =
                err?.message?.includes("SESSION_EXHAUSTED") ||
                err?.message?.includes("DEEP_WEB_SESSION_REQUIRED") ||
                err?.message?.includes("INVALID_SESSION") ||
                err?.message?.includes("SESSION_OWNER_MISMATCH");
            if (isLeaseExhaustedError) {
                // Quota recovery: reset liveMessageCount back to threshold so TokenConfirmationDialog prompts for a fresh lease
                setLiveMessageCount(3);
                deepWebSessionIdRef.current = null;
                onUpdateDeepWebSession?.(null);
            } else if (didIncrementLiveCount) {
                // Roll back optimistic message increment and preserve deepWebSessionIdRef on transient/auth/network errors
                setLiveMessageCount(prev => {
                    const rolledBack = Math.max(0, prev - 1);
                    onUpdateDeepWebSession?.((prevSession) => {
                        if (!prevSession) return prevSession;
                        return {
                            ...prevSession,
                            remainingMessages: Math.max(0, 3 - rolledBack),
                        };
                    });
                    return rolledBack;
                });
            }
            const errorMessage = isLeaseExhaustedError
                ? "Deep Web session expired or unauthorized. Send again to unlock a 3-message session."
                : err?.message?.includes("timed out")
                    ? "The AI is taking too long to respond. Your Deep Web session is still active. Please try again."
                    : "Connection interrupted. Your Deep Web session is still active. Please try sending your message again.";

            onUpdateChatHistories((prev) => {
                const next = new Map(prev);
                next.set(nodeId, [
                    ...newHistory,
                    { role: 'model', text: errorMessage } as ChatMessage
                ]);
                return next;
            });
        } finally {
            setChatLoadingMap(prev => new Map(prev).set(nodeId, false));
        }
    };

    const handleSendMessageRef = useRef(handleSendMessage);
    handleSendMessageRef.current = handleSendMessage;

    const handleSendMessageById = useCallback((nodeId: string, message: string) => {
        handleSendMessageRef.current(nodeId, message);
    }, []);

    const handleChatModeChangeById = useCallback((nodeId: string, mode: 'instant' | 'live') => {
        setChatModes(prev => new Map(prev).set(nodeId, mode));
    }, []);

    const handleToggleMagazineView = useCallback(() => {
        onMagazineViewToggle(!isMagazineViewOpen);
    }, [onMagazineViewToggle, isMagazineViewOpen]);

    const handleDeleteMessage = useCallback((nodeId: string, index: number) => {
        onUpdateChatHistories((prev) => {
            const history = prev.get(nodeId) || [];
            const newHistory = [...history];
            newHistory.splice(index, 1);
            const next = new Map(prev);
            next.set(nodeId, newHistory);
            return next;
        });
    }, [onUpdateChatHistories]);

    const handleClearChat = useCallback((nodeId: string) => {
        onUpdateChatHistories((prev) => {
            const next = new Map(prev);
            next.set(nodeId, []);
            return next;
        });
    }, [onUpdateChatHistories]);

    const allScenesSeedArtists = useMemo(() => {
        const set = new Set<string>();
        const list: string[] = [];
        const register = (s: string) => {
            const clean = s?.trim();
            if (!clean) return;
            const norm = normalizeArtistId(clean);
            if (!set.has(norm)) {
                set.add(norm);
                list.push(clean);
            }
        };
        toSeedArtistsArray(seedArtists).forEach(register);
        (scenes || []).forEach(sc => toSeedArtistsArray(sc?.seedArtists).forEach(register));
        return list;
    }, [seedArtists, scenes]);

    const allScenesSeedArtistsKey = allScenesSeedArtists.join('::');

    const gravityTargetRootsCache = useMemo(
        () => new Map<string, RankedGravityTargetRoot[]>(),
        [graphData, scenes, allScenesSeedArtistsKey, crossSceneLinks]
    );

    const { zineGravityByNodeId, hasZineLineageSort, hasZineSoundSort } = useMemo(() => {
        const map = new Map<string, DisplayedCardGravity | null>();
        if (!isMagazineViewOpen) {
            return { zineGravityByNodeId: map, hasZineLineageSort: false, hasZineSoundSort: false };
        }
        let scopedNodes = activeNodes;
        if (isZineScopeFiltered) {
            scopedNodes = activeNodes.filter(node => {
                const memberKeys = nodeSceneMemberships.get(node.id)
                    ?? populatedZineScenes.filter(e => isNodeInPopulatedScene(node, e.scene)).map(e => e.sceneKey);
                if (activeSceneFilterEntry) {
                    return memberKeys.length === 1 && memberKeys[0] === activeSceneFilterEntry.sceneKey;
                }
                if (activeOverlapFilterEntry) {
                    return memberKeys.length === activeOverlapFilterEntry.sceneKeys.length &&
                        `overlap:${memberKeys.join('+')}` === activeOverlapFilterEntry.overlapKey;
                }
                if (isAllBridgesFilterActive) {
                    return memberKeys.length >= 2;
                }
                return true;
            });
        }
        if (isZineTypeFiltered) {
            scopedNodes = scopedNodes.filter(node =>
                zineTypeFilter === 'label' ? node.type === 'label' : node.type !== 'label'
            );
        }
        let anyLineage = false;
        let anySound = false;
        for (const node of scopedNodes) {
            if (node.type !== 'artist') {
                map.set(node.id, null);
                continue;
            }
            const details = detailsCache.get(node.id) || detailsCache.get(node.id.toLowerCase()) || detailsCache.get(normalizeArtistId(node.id)) || null;
            const overrideRootId = effectiveGravityRootOverrides[normalizeGravityEntityId(node.canonicalId || node.id)] ?? null;
            const g = resolveDisplayedCardGravity({
                artistNode: node,
                artistDetails: details,
                graphData,
                detailsCache,
                scenes,
                seedArtists: allScenesSeedArtists,
                crossSceneLinks,
                activeSceneId,
                selectedRootId: overrideRootId,
                gravityTargetRootsCache,
            });
            map.set(node.id, g);
            if (g && g.lineageDots > 0) anyLineage = true;
            if (g && g.soundDots !== null) anySound = true;
        }
        return {
            zineGravityByNodeId: map,
            hasZineLineageSort: zineTypeFilter !== 'label' && anyLineage,
            hasZineSoundSort: zineTypeFilter !== 'label' && anySound,
        };
    }, [
        isMagazineViewOpen,
        activeNodes,
        isZineScopeFiltered,
        nodeSceneMemberships,
        populatedZineScenes,
        activeSceneFilterEntry,
        activeOverlapFilterEntry,
        isAllBridgesFilterActive,
        isZineTypeFiltered,
        zineTypeFilter,
        detailsCache,
        effectiveGravityRootOverrides,
        graphData,
        scenes,
        allScenesSeedArtists,
        crossSceneLinks,
        activeSceneId,
        gravityTargetRootsCache,
    ]);

    useEffect(() => {
        if (!isMagazineViewOpen) return;
        if (
            (magazineSortBy === 'lineage' && !hasZineLineageSort) ||
            (magazineSortBy === 'sound' && !hasZineSoundSort)
        ) {
            setMagazineSortBy('default');
        }
    }, [isMagazineViewOpen, magazineSortBy, hasZineLineageSort, hasZineSoundSort]);

    const filteredAndSortedNodes = useMemo(() => {
        if (systemError) return [];
        let result = [...activeNodes];
        const pinnedSequenceArr = Array.from(pinnedNodes);

        // Component-Level Primacy: If activeNodes is empty but we have a selectedNode that is locked,
        // display the selectedNode card immediately instead of flashing the spinner.
        if (result.length === 0 && selectedNode) {
            const normId = normalizeArtistId(selectedNode.id);
            const details = detailsCache.get(selectedNode.id) ||
                detailsCache.get(selectedNode.id.toLowerCase()) ||
                detailsCache.get(normId);
            const isLocked = !!(details && details.summary && details.summary.trim().length > 5 && !details._isSentinel);
            if (isLocked) {
                result = [selectedNode];
            }
        }

        // Filter by active Zine Scene / Cross-Scene Bridge Filter (strict mutually exclusive partition)
        if (isMagazineViewOpen && isZineScopeFiltered) {
            result = result.filter(node => {
                const memberKeys = nodeSceneMemberships.get(node.id)
                    ?? populatedZineScenes.filter(e => isNodeInPopulatedScene(node, e.scene)).map(e => e.sceneKey);
                if (activeSceneFilterEntry) {
                    return memberKeys.length === 1 && memberKeys[0] === activeSceneFilterEntry.sceneKey;
                }
                if (activeOverlapFilterEntry) {
                    return memberKeys.length === activeOverlapFilterEntry.sceneKeys.length &&
                        `overlap:${memberKeys.join('+')}` === activeOverlapFilterEntry.overlapKey;
                }
                if (isAllBridgesFilterActive) {
                    return memberKeys.length >= 2;
                }
                return true;
            });
        }

        // Filter by active Zine TYPE Filter (Deep Cuts cards only; excludes pinned artists when Labels is selected)
        if (isMagazineViewOpen && isZineTypeFiltered) {
            result = result.filter(node =>
                zineTypeFilter === 'label' ? node.type === 'label' : node.type !== 'label'
            );
        }

        // Filter
        if (isMagazineViewOpen && magazineSearchQuery.trim()) {
            const query = magazineSearchQuery.toLowerCase().trim();
            result = result.filter(node => {
                const details = detailsCache.get(node.id) || detailsCache.get(node.id.toLowerCase()) || detailsCache.get(normalizeArtistId(node.id));
                const noteText = resolveEntityNote(entityNotes?.[normalizeEntityNoteKey(node.canonicalId || node.id)])?.text || '';
                return (
                    getArtistDisplayName(details, node).toLowerCase().includes(query) ||
                    details?.details?.genre?.toLowerCase().includes(query) ||
                    (details?.details?.style || (details as any)?.style || '').toLowerCase().includes(query) ||
                    details?.details?.origin?.toLowerCase().includes(query) ||
                    details?.summary?.toLowerCase().includes(query) ||
                    noteText.toLowerCase().includes(query)
                );
            });
        }

        const getSortLabel = (node: Node) => {
            const details = detailsCache.get(node.id) || detailsCache.get(node.id.toLowerCase()) || detailsCache.get(normalizeArtistId(node.id));
            return getArtistDisplayName(details, node) || node.label || node.id;
        };

        // Tiered Sort (Pinned tier ALWAYS stays elevated on top; original pinSequence numbers preserved from pinnedNodes)
        result.sort((a, b) => {
            // 1. Pinned State Tier
            const isAPinned = pinnedNodes.has(a.id) || pinnedNodes.has(a.id.toLowerCase());
            const isBPinned = pinnedNodes.has(b.id) || pinnedNodes.has(b.id.toLowerCase());

            if (isAPinned && !isBPinned) return -1;
            if (!isAPinned && isBPinned) return 1;

            if (isAPinned && isBPinned) {
                if (isMagazineViewOpen && magazineSortBy === 'az') {
                    return getSortLabel(a).localeCompare(getSortLabel(b), undefined, { sensitivity: 'base' });
                }
                if (isMagazineViewOpen && magazineSortBy === 'za') {
                    return getSortLabel(b).localeCompare(getSortLabel(a), undefined, { sensitivity: 'base' });
                }
                let idxA = pinnedSequenceArr.indexOf(a.id);
                if (idxA === -1) idxA = pinnedSequenceArr.indexOf(a.id.toLowerCase());

                let idxB = pinnedSequenceArr.indexOf(b.id);
                if (idxB === -1) idxB = pinnedSequenceArr.indexOf(b.id.toLowerCase());

                return idxA - idxB;
            }

            // 2. Unpinned Alphabetical Sort (Zine View A–Z / Z–A)
            if (isMagazineViewOpen && magazineSortBy === 'az') {
                return getSortLabel(a).localeCompare(getSortLabel(b), undefined, { sensitivity: 'base' });
            }
            if (isMagazineViewOpen && magazineSortBy === 'za') {
                return getSortLabel(b).localeCompare(getSortLabel(a), undefined, { sensitivity: 'base' });
            }

            // 2b. Unpinned Gravity Sort (Zine View Lineage / Sound)
            if (isMagazineViewOpen && (magazineSortBy === 'lineage' || magazineSortBy === 'sound')) {
                const gA = zineGravityByNodeId.get(a.id) ?? null;
                const gB = zineGravityByNodeId.get(b.id) ?? null;
                const getBucketRank = (node: Node, g: DisplayedCardGravity | null) => {
                    if (node.type === 'label') return 3;
                    if (!g) return 2; // Single-root Root Artist (hidden Gravity)
                    if (magazineSortBy === 'lineage') {
                        return g.lineageDots > 0 ? 0 : 1; // Unlinked/unscored artists
                    }
                    return g.soundDots !== null ? 0 : 1; // Unscored/unhydrated artists
                };
                const rankA = getBucketRank(a, gA);
                const rankB = getBucketRank(b, gB);
                if (rankA !== rankB) return rankA - rankB;
                if (rankA === 0 && gA && gB) {
                    if (magazineSortBy === 'lineage') {
                        if (gB.lineageDots !== gA.lineageDots) return gB.lineageDots - gA.lineageDots;
                        if (Math.abs(gB.lineageStrength - gA.lineageStrength) > 1e-9) {
                            return gB.lineageStrength - gA.lineageStrength;
                        }
                        const sDotsDiff = (gB.soundDots ?? -1) - (gA.soundDots ?? -1);
                        if (sDotsDiff !== 0) return sDotsDiff;
                        const sSimA = gA.soundSimilarity ?? -1;
                        const sSimB = gB.soundSimilarity ?? -1;
                        if (Math.abs(sSimB - sSimA) > 1e-9) return sSimB - sSimA;
                    } else {
                        const sDotsDiff = (gB.soundDots ?? -1) - (gA.soundDots ?? -1);
                        if (sDotsDiff !== 0) return sDotsDiff;
                        const sSimA = gA.soundSimilarity ?? -1;
                        const sSimB = gB.soundSimilarity ?? -1;
                        if (Math.abs(sSimB - sSimA) > 1e-9) return sSimB - sSimA;
                        if (gB.lineageDots !== gA.lineageDots) return gB.lineageDots - gA.lineageDots;
                        if (Math.abs(gB.lineageStrength - gA.lineageStrength) > 1e-9) {
                            return gB.lineageStrength - gA.lineageStrength;
                        }
                    }
                    return getSortLabel(a).localeCompare(getSortLabel(b), undefined, { sensitivity: 'base' });
                }
                return 0;
            }

            // 3. Default Canonical Presentation Sort (Audio Flow):
            // Artists strictly precede Record Labels while preserving the original
            // traversal sequence (stable sort returning 0 for identical entity types).
            const isLabelA = a.type === 'label';
            const isLabelB = b.type === 'label';
            if (!isLabelA && isLabelB) return -1;
            if (isLabelA && !isLabelB) return 1;

            return 0; // Preserve default chronological / discovery order within groups
        });

        return result;
    }, [activeNodes, isMagazineViewOpen, isZineScopeFiltered, nodeSceneMemberships, populatedZineScenes, activeSceneFilterEntry, activeOverlapFilterEntry, isAllBridgesFilterActive, isZineTypeFiltered, zineTypeFilter, magazineSortBy, magazineSearchQuery, detailsCache, pinnedNodes, zineGravityByNodeId, entityNotes]);

    useEffect(() => {
        if (!trackRef.current || !activeDotRef.current) return;

        const centerDot = () => {
            const track = trackRef.current;
            const dot = activeDotRef.current;
            if (track && dot && typeof track.scrollTo === 'function') {
                const scrollTarget = Math.max(0, dot.offsetLeft - (track.clientWidth / 2) + (dot.clientWidth / 2));
                track.scrollTo({ left: scrollTarget, behavior: 'smooth' });
            }
        };

        centerDot();

        const resizeObserver = new ResizeObserver(() => centerDot());
        resizeObserver.observe(trackRef.current);

        return () => resizeObserver.disconnect();
    }, [viewedIndex, filteredAndSortedNodes.length]);

    const handleNext = useCallback(() => {
        if (filteredAndSortedNodes && viewedIndex < filteredAndSortedNodes.length - 1) {
            const nextIdx = viewedIndex + 1;
            setViewedIndex(nextIdx);
            onNodeClick(filteredAndSortedNodes[nextIdx], true);
        }
    }, [viewedIndex, filteredAndSortedNodes, onNodeClick]);

    const handlePrev = useCallback(() => {
        if (filteredAndSortedNodes && viewedIndex > 0) {
            const prevIdx = viewedIndex - 1;
            setViewedIndex(prevIdx);
            onNodeClick(filteredAndSortedNodes[prevIdx], true);
        }
    }, [viewedIndex, filteredAndSortedNodes, onNodeClick]);

    const collapsedNavigableNodes = useMemo(() => {
        if (systemError || isGlobalLoading) return [];
        const visibleGraphNodes = graphData?.nodes || [];
        if (visibleGraphNodes.length === 0) {
            return filteredAndSortedNodes;
        }
        const dimmedSceneIdsSet = new Set<string>(dimmedSceneIds || []);
        const dimmedDupSet = dimmedDuplicateNodeIds || new Set<string>();
        const resolvedFilters = {
            genre: true,
            label: true,
            country: true,
            founded: true,
            seed: true,
            recommended: true,
            ...(activeFilters || {}),
        };
        return buildVisibleNavigableDeck({
            activeNodes,
            visibleNodes: visibleGraphNodes,
            pinnedNodes,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet: dimmedDupSet,
            activeFilters: resolvedFilters,
            seedArtists,
        });
    }, [
        systemError,
        isGlobalLoading,
        graphData?.nodes,
        filteredAndSortedNodes,
        dimmedSceneIds,
        dimmedDuplicateNodeIds,
        activeFilters,
        activeNodes,
        pinnedNodes,
        activeSceneId,
        seedArtists,
    ]);

    const collapsedCurrentIndex = useMemo(() => {
        const anchorNode = selectedNode || filteredAndSortedNodes[viewedIndex] || null;
        if (!anchorNode || collapsedNavigableNodes.length === 0) return -1;
        const anchorIdLower = String(anchorNode.id || '').toLowerCase();
        const exactIdx = collapsedNavigableNodes.findIndex(n => String(n.id || '').toLowerCase() === anchorIdLower);
        if (exactIdx !== -1) return exactIdx;
        const anchorCanon = stripSceneNamespace(anchorNode.canonicalId || anchorNode.id).toLowerCase();
        return collapsedNavigableNodes.findIndex(n => {
            const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
            return nCanon === anchorCanon || normalizeArtistId(nCanon) === normalizeArtistId(anchorCanon);
        });
    }, [selectedNode, filteredAndSortedNodes, viewedIndex, collapsedNavigableNodes]);

    const collapsedPrevNode = collapsedCurrentIndex > 0 ? collapsedNavigableNodes[collapsedCurrentIndex - 1] : null;
    const collapsedNextNode = useMemo(() => {
        if (collapsedNavigableNodes.length === 0) return null;
        if (collapsedCurrentIndex === -1 || (isPassiveSelection && collapsedCurrentIndex === 0)) {
            return collapsedNavigableNodes[0];
        }
        return collapsedCurrentIndex < collapsedNavigableNodes.length - 1
            ? collapsedNavigableNodes[collapsedCurrentIndex + 1]
            : null;
    }, [collapsedNavigableNodes, isPassiveSelection, collapsedCurrentIndex]);

    const getRailNodeLabel = useCallback((node: Node): string => {
        const canonRaw = stripSceneNamespace(node.canonicalId || node.id);
        const normId = normalizeArtistId(canonRaw);
        const details = detailsCache.get(node.id) || detailsCache.get(node.id.toLowerCase()) || detailsCache.get(normId);
        if (node.type === 'label') {
            return cleanLabelDisplayName(details?.details?.artist || node.label || canonRaw, graphData?.nodes);
        }
        return getArtistDisplayName(details, node) || cleanArtistDisplayName(node.label || canonRaw, graphData?.nodes);
    }, [detailsCache, graphData?.nodes]);

    const syncViewedIndexForNode = useCallback((targetNode: Node) => {
        const targetCanon = stripSceneNamespace(targetNode.canonicalId || targetNode.id).toLowerCase();
        const idx = filteredAndSortedNodes.findIndex(n => {
            const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
            return nCanon === targetCanon || normalizeArtistId(nCanon) === normalizeArtistId(targetCanon);
        });
        if (idx !== -1) {
            setViewedIndex(idx);
        }
    }, [filteredAndSortedNodes]);

    const handleCollapsedPrev = useCallback(() => {
        if (!collapsedPrevNode) return;
        syncViewedIndexForNode(collapsedPrevNode);
        if (onCollapsedStepNode) {
            onCollapsedStepNode(collapsedPrevNode);
        } else {
            onNodeClick(collapsedPrevNode, true);
        }
    }, [collapsedPrevNode, syncViewedIndexForNode, onCollapsedStepNode, onNodeClick]);

    const handleCollapsedNext = useCallback(() => {
        if (!collapsedNextNode) return;
        syncViewedIndexForNode(collapsedNextNode);
        if (onCollapsedStepNode) {
            onCollapsedStepNode(collapsedNextNode);
        } else {
            onNodeClick(collapsedNextNode, true);
        }
    }, [collapsedNextNode, syncViewedIndexForNode, onCollapsedStepNode, onNodeClick]);

    const isSwipeDisabled =
        isMagazineViewOpen ||
        !isActive ||
        filteredAndSortedNodes.length <= 1 ||
        (isSmallScreen && activeMobileTab !== undefined && activeMobileTab !== 'details');

    const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
        if (isSwipeDisabled || e.touches.length !== 1) {
            touchGestureRef.current = null;
            return;
        }
        const domNodeCtor = typeof window !== 'undefined' ? window.Node : undefined;
        if (!domNodeCtor || !(e.target instanceof domNodeCtor) || !e.currentTarget.contains(e.target)) {
            touchGestureRef.current = null;
            return;
        }
        const targetEl = e.target instanceof HTMLElement ? e.target : e.target.parentElement;
        if (targetEl?.closest(DEEP_CUT_SWIPE_INTERACTIVE_SELECTOR)) {
            touchGestureRef.current = null;
            return;
        }
        if (hasHorizontallyScrollableAncestor(targetEl, e.currentTarget)) {
            touchGestureRef.current = null;
            return;
        }
        const touch = e.touches[0];
        touchGestureRef.current = {
            touchId: getTouchId(touch),
            startX: touch.clientX,
            startY: touch.clientY,
            lastX: touch.clientX,
            lastY: touch.clientY,
            startTime: getNowMs(),
            axis: 'pending',
            scrollAncestors: collectVerticalScrollAncestors(targetEl, e.currentTarget),
        };
    };

    const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
        const gesture = touchGestureRef.current;
        if (!gesture || isSwipeDisabled) {
            touchGestureRef.current = null;
            return;
        }
        if (e.touches.length > 1) {
            gesture.axis = 'cancelled';
            return;
        }
        const touch = findTouchById(e.touches, gesture.touchId);
        if (!touch) {
            gesture.axis = 'cancelled';
            return;
        }
        gesture.lastX = touch.clientX;
        gesture.lastY = touch.clientY;
        if (gesture.axis === 'y' || gesture.axis === 'cancelled') {
            return;
        }
        if (hasVerticalScrollMoved(gesture.scrollAncestors)) {
            gesture.axis = 'y';
            return;
        }
        gesture.axis = resolveDeepCutSwipeAxis(
            gesture.axis,
            touch.clientX - gesture.startX,
            touch.clientY - gesture.startY
        );
    };

    const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
        const gesture = touchGestureRef.current;
        touchGestureRef.current = null;
        if (!gesture || isSwipeDisabled) return;
        const endedTouch = findTouchById(e.changedTouches, gesture.touchId);
        const endX = endedTouch !== null ? endedTouch.clientX : gesture.lastX;
        const endY = endedTouch !== null ? endedTouch.clientY : gesture.lastY;
        const outcome = evaluateDeepCutSwipeCommit({
            axis: gesture.axis,
            dx: endX - gesture.startX,
            dy: endY - gesture.startY,
            elapsedMs: getNowMs() - gesture.startTime,
            hasVerticalScrollDelta: hasVerticalScrollMoved(gesture.scrollAncestors),
        });
        if (outcome === 'next') handleNext();
        if (outcome === 'prev') handlePrev();
    };

    const handleTouchCancel = () => {
        touchGestureRef.current = null;
    };

    const toggleFullScreen = () => {
        onMagazineViewToggle(!isMagazineViewOpen);
    };



    const viewedNode = useMemo(() => {
        return filteredAndSortedNodes[viewedIndex] || null;
    }, [filteredAndSortedNodes, viewedIndex]);

    useEffect(() => {
        if (selectedNode && filteredAndSortedNodes && filteredAndSortedNodes.length > 0) {
            const selectedCanon = stripSceneNamespace(selectedNode.canonicalId || selectedNode.id).toLowerCase();
            const idx = filteredAndSortedNodes.findIndex(n => {
                const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
                return nCanon === selectedCanon || normalizeArtistId(nCanon) === normalizeArtistId(selectedCanon);
            });
            if (idx !== -1) {
                setViewedIndex(idx);
            }
        }
    }, [selectedNode, filteredAndSortedNodes]);

    useEffect(() => {
        if (filteredAndSortedNodes.length === 0) {
            if (viewedIndex !== 0) setViewedIndex(0);
        } else if (viewedIndex >= filteredAndSortedNodes.length) {
            setViewedIndex(filteredAndSortedNodes.length - 1);
        }
    }, [filteredAndSortedNodes.length, viewedIndex]);

    // Track active audio track node ID without subscribing to per-tick timeupdate churn
    const [activeAudioNodeId, setActiveAudioNodeId] = useState<string | null>(() => {
        const current = audioController.getCurrentTrackId();
        if (!current) return null;
        return current.includes('::album::') ? current.split('::album::')[0] : current;
    });

    useEffect(() => {
        const unsubscribe = audioController.subscribe((activeId) => {
            const nextNodeId = activeId
                ? (activeId.includes('::album::') ? activeId.split('::album::')[0] : activeId)
                : null;
            setActiveAudioNodeId(prev => (prev === nextNodeId ? prev : nextNodeId));
        });
        return unsubscribe;
    }, []);

    const selectedIndex = useMemo(() => {
        if (!selectedNode || filteredAndSortedNodes.length === 0) return -1;
        const selectedCanon = stripSceneNamespace(selectedNode.canonicalId || selectedNode.id).toLowerCase();
        const selectedNorm = normalizeArtistId(selectedCanon);
        return filteredAndSortedNodes.findIndex(n => {
            const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
            return n.id === selectedNode.id || nCanon === selectedCanon || normalizeArtistId(nCanon) === selectedNorm;
        });
    }, [selectedNode, filteredAndSortedNodes]);

    const activeAudioCardIndex = useMemo(() => {
        if (!activeAudioNodeId || filteredAndSortedNodes.length === 0) return -1;
        const audioLower = activeAudioNodeId.toLowerCase();
        const audioCanon = stripSceneNamespace(activeAudioNodeId).toLowerCase();
        const audioNorm = normalizeArtistId(audioCanon);
        return filteredAndSortedNodes.findIndex(n => {
            const nIdLower = n.id.toLowerCase();
            const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
            return nIdLower === audioLower || nCanon === audioCanon || (Boolean(audioNorm) && normalizeArtistId(nCanon) === audioNorm);
        });
    }, [activeAudioNodeId, filteredAndSortedNodes]);

    // Active audio previews persist site-wide across modals, Deep Cuts pagination, Zine View open/close, and subpage navigation.
    // Outbound YouTube/Bandcamp links pause playback (keeping the Floating Audio Pill open for resume); playback stops on clip end, dismiss, starting another stream, beforeprint, or Save as PDF print.

    // Gently pre-warm up to 12 uncached artist catalogs sequentially while Zine View is open
    // (1 at a time with 700ms spacing, preempted by viewport intersections and halted by HTTP 403/429 circuit breaker).
    useEffect(() => {
        if (!isMagazineViewOpen || isStaticMockup || isGlobalLoading) return;
        const candidates: Array<{ itunesArtistId: number; countryIso?: string | null }> = [];
        for (const node of filteredAndSortedNodes) {
            if (!node || node.type === 'label') continue;
            const d = detailsCache.get(node.id) || detailsCache.get(node.id.toLowerCase()) || detailsCache.get(normalizeArtistId(node.id));
            if (!d) continue;
            const isClassical = isPreRecordingClassicalComposer(
                d.details?.genre || (node as any)?.genre,
                d.details?.founded
            );
            if (isClassical) continue;
            const numericId = Number(d.itunesArtistId);
            if (!numericId || isNaN(numericId) || numericId <= 0) continue;
            candidates.push({
                itunesArtistId: numericId,
                countryIso: extractTrailingCountryIso(node.canonicalId || node.id),
            });
        }
        if (candidates.length === 0) return;

        const ac = new AbortController();
        prewarmArtistCatalogsInBackground({
            artists: candidates,
            maxUncached: 12,
            initialDelayMs: 700,
            spacingMs: 700,
            signal: ac.signal,
        }).catch(() => {
            // Fail silently
        });

        return () => {
            ac.abort();
        };
    }, [isMagazineViewOpen, isStaticMockup, isGlobalLoading, filteredAndSortedNodes, detailsCache]);

    const viewedNodeDetails = viewedNode
        ? (detailsCache.get(viewedNode.id) || detailsCache.get(viewedNode.id.toLowerCase()) || detailsCache.get(normalizeArtistId(viewedNode.id)) || null)
        : null;
    const viewedNodeIsLabel = viewedNode?.type === 'label' || (viewedNodeDetails as any)?.type === 'label' || (viewedNodeDetails?.details as any)?.type === 'label';
    const viewedNodeImageUrl = viewedNodeIsLabel ? undefined : (viewedNodeDetails?.imageUrl || (viewedNodeDetails?.details as any)?.imageUrl || undefined);
    const dominantColor = useDominantColor(viewedNodeImageUrl, viewedNode?.label || viewedNode?.id || '');

    const isProfileGenuinelyDisplayed = useMemo(() => {
        if (isGlobalLoading || systemError || !viewedNode || filteredAndSortedNodes.length === 0) {
            return false;
        }

        const normId = normalizeArtistId(viewedNode.id);
        const isNodeLoading = loadingNodeIds.has(viewedNode.id) || jitLoadingIds.has(normId);
        if (isNodeLoading) return false;

        const isMetadata = viewedNode.type === 'genre' || viewedNode.type === 'origin' || viewedNode.type === 'founded';
        if (isMetadata) return true;

        const details = detailsCache.get(viewedNode.id) ||
            detailsCache.get(viewedNode.id.toLowerCase()) ||
            detailsCache.get(normId);

        return !!(details && details.summary && details.summary.trim().length > 0 && !details._isSentinel);
    }, [isGlobalLoading, systemError, viewedNode, filteredAndSortedNodes.length, loadingNodeIds, jitLoadingIds, detailsCache]);

    const isZineButtonMounted = !isStaticMockup && !isMagazineViewOpen && isProfileGenuinelyDisplayed && !isCollapsed;

    useEffect(() => {
        onZineButtonVisibilityChange?.(isZineButtonMounted);
        return () => {
            onZineButtonVisibilityChange?.(false);
        };
    }, [isZineButtonMounted, onZineButtonVisibilityChange]);

    const backgroundLoadingCount = useMemo(() => {
        let count = loadingNodeIds.size;
        if (viewedNode && loadingNodeIds.has(viewedNode.id)) {
            count--;
        }
        return Math.max(0, count);
    }, [loadingNodeIds, viewedNode]);

    const seedCount = allScenesSeedArtists.length || 1;
    const aiArtistsCount = useMemo(() => {
        return activeNodes.filter(n => n.type === 'artist' && !isNodeInSeedList(stripSceneNamespace(n.canonicalId || n.id || n.label || ''), allScenesSeedArtists)).length;
    }, [activeNodes, allScenesSeedArtists]);
    const labelsCount = useMemo(() => {
        return activeNodes.filter(n => n.type === 'label').length;
    }, [activeNodes]);
    const deepCutsCount = useMemo(() => {
        return activeNodes.filter(n => n.type === 'artist' || n.type === 'label' || !n.type).length;
    }, [activeNodes]);

    const sanitizeRationaleMarkdown = useCallback((rawText?: string, nodeCount?: number) => {
        return sanitizeZineEditorialMarkdown(rawText, nodeCount);
    }, []);

    const sanitizedRationaleText = useMemo(() => {
        const primaryRationale = scenes.length === 1
            ? (scenes[0]?.synthesisRationale || graphData?.synthesisRationale)
            : graphData?.synthesisRationale;
        return sanitizeRationaleMarkdown(primaryRationale, graphData?.nodes?.length);
    }, [scenes, graphData?.synthesisRationale, graphData?.nodes?.length, sanitizeRationaleMarkdown]);

    const sanitizedOverarchingRationale = useMemo(() => {
        return sanitizeRationaleMarkdown(overarchingRationale);
    }, [overarchingRationale, sanitizeRationaleMarkdown]);

    const allZineEntityNodes = useMemo(() => {
        const nodeMap = new Map<string, Node>();
        const ingestNodes = (nodes?: Node[]) => {
            if (!nodes) return;
            for (const n of nodes) {
                if (!n) continue;
                const rawType = String(n.type || '').toLowerCase();
                if (rawType !== 'artist' && rawType !== 'label' && rawType !== 'genre') continue;
                const id = n.id || n.canonicalId || n.label;
                if (!id) continue;
                const dedupKey = `${rawType}::${id}`;
                if (!nodeMap.has(dedupKey)) {
                    nodeMap.set(dedupKey, n);
                }
            }
        };
        ingestNodes(activeNodes);
        ingestNodes(graphData?.nodes);
        for (const scene of scenes) {
            ingestNodes(scene.graphData?.nodes);
        }
        return Array.from(nodeMap.values());
    }, [activeNodes, graphData?.nodes, scenes]);

    const zineSceneDuplicateMap = useMemo(() => buildCompositeSceneDuplicateMap(scenes), [scenes]);

    // Reset per-project fade-in markers and in-flight lock when switching projects
    useEffect(() => {
        setAutoSeededSlotKeys((prev) => (prev.size === 0 ? prev : new Set()));
        setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
        inFlightAutoSeedKeyRef.current = null;
    }, [projectId]);

    // Option 2: Strict Gold-Lock Wikidata P2850 -> P18 one-time lazy Zine auto-seeding (owner Read Mode only)
    useEffect(() => {
        if (
            !isMagazineViewOpen ||
            isEditingZine ||
            !canEditZine ||
            isGuest ||
            !user ||
            !projectId ||
            !onApplyAutoSeededZineImages ||
            isGlobalLoading
        ) {
            setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
            return;
        }
        if (populatedZineScenes.length === 0) {
            setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
            return;
        }

        const isMultiScene = populatedZineScenes.length >= 2;
        const pendingTargets: Array<'overarching' | string> = [];

        if (isMultiScene) {
            if (!zineAutoImagesSeeded && Boolean(sanitizedOverarchingRationale)) {
                pendingTargets.push('overarching');
            }
            for (const entry of populatedZineScenes) {
                if (!entry.scene.zineAutoImagesSeeded) {
                    pendingTargets.push(entry.sceneKey);
                }
            }
        } else {
            const singleEntry = populatedZineScenes[0];
            if (!zineAutoImagesSeeded && !singleEntry.scene.zineAutoImagesSeeded && Boolean(sanitizedRationaleText)) {
                pendingTargets.push(singleEntry.sceneKey);
            }
        }

        if (pendingTargets.length === 0) {
            setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
            return;
        }

        const runKey = `${projectId}::${pendingTargets.join(',')}`;
        if (inFlightAutoSeedKeyRef.current === runKey) return;
        inFlightAutoSeedKeyRef.current = runKey;

        const ac = new AbortController();
        let completed = false;

        type AutoSeedCandidate = {
            canonicalId: string;
            name: string;
            itunesArtistId: number;
        };

        const resolveArtistCandidate = (
            rawIdOrName: string,
            nodePool?: Node[]
        ): AutoSeedCandidate | null => {
            const cleanRef = stripSceneNamespace(rawIdOrName || '').trim();
            if (!cleanRef) return null;

            const normId = normalizeArtistId(cleanRef);
            const bareId = normalizeArtistId(stripCountrySlug(cleanRef));

            const matchedNode = (nodePool || allZineEntityNodes).find((n) => {
                if (!n || String(n.type || '').toLowerCase() !== 'artist') return false;
                const nCanon = stripSceneNamespace(n.canonicalId || n.id || '');
                const nNorm = normalizeArtistId(nCanon);
                const nLabelNorm = normalizeArtistId(n.label || '');
                return (
                    nNorm === normId ||
                    (bareId && normalizeArtistId(stripCountrySlug(nCanon)) === bareId) ||
                    (nLabelNorm && (nLabelNorm === normId || (bareId && normalizeArtistId(stripCountrySlug(n.label || '')) === bareId)))
                );
            });

            const canonicalId = normalizeArtistId(
                stripSceneNamespace(matchedNode?.canonicalId || matchedNode?.id || cleanRef)
            );
            const bareCanonical = normalizeArtistId(stripCountrySlug(canonicalId));
            const labelNorm = matchedNode?.label ? normalizeArtistId(matchedNode.label) : '';

            let entry: NodeDetails | undefined =
                detailsCache.get(canonicalId) ||
                (bareCanonical ? detailsCache.get(bareCanonical) : undefined) ||
                (normId ? detailsCache.get(normId) : undefined) ||
                (bareId ? detailsCache.get(bareId) : undefined) ||
                (labelNorm ? detailsCache.get(labelNorm) : undefined);

            if (!entry) {
                for (const [k, v] of detailsCache.entries()) {
                    const kNorm = normalizeArtistId(stripSceneNamespace(k));
                    const kBare = normalizeArtistId(stripCountrySlug(kNorm));
                    if (
                        (canonicalId && kNorm === canonicalId) ||
                        (bareCanonical && kBare === bareCanonical) ||
                        (normId && kNorm === normId) ||
                        (bareId && kBare === bareId)
                    ) {
                        entry = v;
                        break;
                    }
                }
            }

            const itunesArtistId = Number(entry?.itunesArtistId);
            if (!Number.isInteger(itunesArtistId) || itunesArtistId <= 0) {
                return null;
            }

            const displayName =
                cleanArtistDisplayName(rawIdOrName, nodePool || allZineEntityNodes) ||
                entry?.details?.artist ||
                matchedNode?.label ||
                titleCaseArtistId(stripCountrySlug(canonicalId));
            if (!displayName) return null;

            return {
                canonicalId: bareCanonical || canonicalId,
                name: displayName,
                itunesArtistId,
            };
        };

        const appendUniqueCandidate = (
            list: AutoSeedCandidate[],
            seen: Set<string>,
            candidate: AutoSeedCandidate | null
        ) => {
            if (!candidate || seen.has(candidate.canonicalId)) return;
            seen.add(candidate.canonicalId);
            list.push(candidate);
        };

        // Pre-populate deduplication sets from any existing user-curated image slots
        const usedImageUrls = new Set<string>();
        const usedArtistIds = new Set<string>();

        const ingestExistingSlots = (rawImages?: ZineEditorialImageEntry[]) => {
            const normalized = normalizeZineImages(rawImages) || [];
            for (const entry of normalized) {
                const slot = resolveZineImageSlot(entry);
                if (!slot) continue;
                usedImageUrls.add(slot.url);
                if (slot.caption) {
                    const captionLower = slot.caption.toLowerCase();
                    for (const node of allZineEntityNodes) {
                        if (!node || String(node.type || '').toLowerCase() !== 'artist') continue;
                        const label = String(node.label || '').trim();
                        if (label.length >= 2 && captionLower.startsWith(label.toLowerCase())) {
                            const canon = normalizeArtistId(stripCountrySlug(stripSceneNamespace(node.canonicalId || node.id || '')));
                            if (canon) usedArtistIds.add(canon);
                        }
                    }
                }
            }
        };

        ingestExistingSlots(overarchingZineImages);
        for (const scene of scenes) {
            ingestExistingSlots(scene.zineImages);
        }

        const buildSingleSceneCandidates = (scene: ProjectScene, markdown: string): AutoSeedCandidate[] => {
            const list: AutoSeedCandidate[] = [];
            const seen = new Set<string>();
            const nodePool = scene.graphData?.nodes || allZineEntityNodes;
            const rawSeeds = resolveSceneSeedList(scene);
            const seedNames = rawSeeds.map((seed) =>
                cleanArtistDisplayName(seed, nodePool) ||
                detailsCache.get(normalizeArtistId(seed))?.details?.artist ||
                titleCaseArtistId(stripCountrySlug(seed))
            );
            // Priority A: Scene Root Artist(s)
            for (const seed of rawSeeds) {
                appendUniqueCandidate(list, seen, resolveArtistCandidate(seed, nodePool));
            }
            // Priority B: Artist chips across all editorial blocks in reading order
            const blocks = splitMarkdownIntoEditorialBlocks(markdown);
            for (let i = 0; i < blocks.length; i++) {
                const chips = extractBlockArtistChips(
                    blocks[i],
                    allZineEntityNodes,
                    detailsCache,
                    i === 0 ? seedNames : undefined
                );
                for (const chip of chips) {
                    if (chip.entityType === 'artist') {
                        appendUniqueCandidate(list, seen, resolveArtistCandidate(chip.canonicalId || chip.name, nodePool));
                    }
                }
            }
            // Priority C: Remaining artist nodes in the scene graph
            for (const n of scene.graphData?.nodes || []) {
                if (n && String(n.type || '').toLowerCase() === 'artist') {
                    appendUniqueCandidate(
                        list,
                        seen,
                        resolveArtistCandidate(n.canonicalId || n.id || n.label || '', nodePool)
                    );
                }
            }
            return list;
        };

        const MAX_AUTO_SEED_ATTEMPTS_PER_TARGET = 5;
        const pendingSet = new Set(pendingTargets);

        // Pre-compute candidate lists synchronously before launching network I/O so Slot 0 shimmer
        // renders strictly for eligible targets (never 0-node bridges or candidate-less classical scenes).
        const precomputedTasks: Array<{ target: 'overarching' | string; candidates: AutoSeedCandidate[] }> = [];
        const eligibleShimmerTargets = new Set<string>();

        if (!isMultiScene) {
            const singleEntry = populatedZineScenes[0];
            const slot0Existing = resolveZineImageSlot((normalizeZineImages(singleEntry.scene.zineImages) || [])[0]);
            if (!slot0Existing) {
                const candidates = buildSingleSceneCandidates(singleEntry.scene, sanitizedRationaleText);
                precomputedTasks.push({ target: singleEntry.sceneKey, candidates });
                if (candidates.some((cand) => !usedArtistIds.has(cand.canonicalId))) {
                    eligibleShimmerTargets.add(singleEntry.sceneKey);
                }
            }
        } else {
            const sceneBridgeMeta = populatedZineScenes.map((entry) => {
                const rawSeeds = resolveSceneSeedList(entry.scene);
                const seedNames = rawSeeds.map((seed) =>
                    cleanArtistDisplayName(seed, entry.scene.graphData?.nodes) ||
                    detailsCache.get(normalizeArtistId(seed))?.details?.artist ||
                    titleCaseArtistId(stripCountrySlug(seed))
                );
                const counts = computeBridgeSceneArtistCounts({
                    scene: entry.scene,
                    sceneKey: entry.sceneKey,
                    scenes,
                    sceneDuplicateMap: zineSceneDuplicateMap,
                    extraSeedCandidates: seedNames,
                });
                return { ...entry, rawSeeds, seedNames, isStructuralBridge: counts.isStructuralBridge };
            });

            const nonBridgeScenes = sceneBridgeMeta.filter((m) => !m.isStructuralBridge);
            const bridgeScenes = sceneBridgeMeta.filter((m) => m.isStructuralBridge);
            const flankingArtistCanonicalIds = new Set<string>();
            for (const m of nonBridgeScenes) {
                for (const seed of m.rawSeeds) {
                    const sNorm = normalizeArtistId(stripCountrySlug(stripSceneNamespace(seed)));
                    if (sNorm) flankingArtistCanonicalIds.add(sNorm);
                }
                for (const n of m.scene.graphData?.nodes || []) {
                    if (n && String(n.type || '').toLowerCase() === 'artist') {
                        const nNorm = normalizeArtistId(stripCountrySlug(stripSceneNamespace(n.canonicalId || n.id || '')));
                        if (nNorm) flankingArtistCanonicalIds.add(nNorm);
                    }
                }
            }

            // 1. Overarching Slot 0 (Root 1 of each non-bridge scene, then remaining non-bridge roots)
            if (pendingSet.has('overarching')) {
                const overarchingSlot0 = resolveZineImageSlot((normalizeZineImages(overarchingZineImages) || [])[0]);
                if (!overarchingSlot0) {
                    const overarchingCandidates: AutoSeedCandidate[] = [];
                    const seen = new Set<string>();
                    for (const m of nonBridgeScenes) {
                        if (m.rawSeeds[0]) {
                            appendUniqueCandidate(
                                overarchingCandidates,
                                seen,
                                resolveArtistCandidate(m.rawSeeds[0], m.scene.graphData?.nodes)
                            );
                        }
                    }
                    for (const m of nonBridgeScenes) {
                        for (const seed of m.rawSeeds.slice(1)) {
                            appendUniqueCandidate(
                                overarchingCandidates,
                                seen,
                                resolveArtistCandidate(seed, m.scene.graphData?.nodes)
                            );
                        }
                    }
                    precomputedTasks.push({ target: 'overarching', candidates: overarchingCandidates });
                    if (overarchingCandidates.some((cand) => !usedArtistIds.has(cand.canonicalId))) {
                        eligibleShimmerTargets.add('overarching');
                    }
                }
            }

            // 2. Each non-bridge main Scene chapter Slot 0
            for (const m of nonBridgeScenes) {
                if (!pendingSet.has(m.sceneKey)) continue;
                const sceneSlot0 = resolveZineImageSlot((normalizeZineImages(m.scene.zineImages) || [])[0]);
                if (sceneSlot0) continue;

                const sceneCandidates: AutoSeedCandidate[] = [];
                const seen = new Set<string>();
                const nodePool = m.scene.graphData?.nodes || allZineEntityNodes;

                // Priority A: Chapter's own Root Artist(s) not already used
                for (const seed of m.rawSeeds) {
                    appendUniqueCandidate(sceneCandidates, seen, resolveArtistCandidate(seed, nodePool));
                }

                // Priority B: Unique featured non-root artists across all editorial blocks
                const chapterMarkdown = sanitizeRationaleMarkdown(m.scene.synthesisRationale, m.scene.graphData?.nodes?.length);
                const blocks = chapterMarkdown ? splitMarkdownIntoEditorialBlocks(chapterMarkdown) : [];
                for (let i = 0; i < blocks.length; i++) {
                    const chips = extractBlockArtistChips(
                        blocks[i],
                        allZineEntityNodes,
                        detailsCache,
                        i === 0 ? m.seedNames : undefined
                    );
                    for (const chip of chips) {
                        if (chip.entityType === 'artist') {
                            appendUniqueCandidate(sceneCandidates, seen, resolveArtistCandidate(chip.canonicalId || chip.name, nodePool));
                        }
                    }
                }

                // Priority C: Other artist nodes in this chapter
                for (const n of m.scene.graphData?.nodes || []) {
                    if (n && String(n.type || '').toLowerCase() === 'artist') {
                        appendUniqueCandidate(
                            sceneCandidates,
                            seen,
                            resolveArtistCandidate(n.canonicalId || n.id || n.label || '', nodePool)
                        );
                    }
                }

                precomputedTasks.push({ target: m.sceneKey, candidates: sceneCandidates });
                if (sceneCandidates.some((cand) => !usedArtistIds.has(cand.canonicalId))) {
                    eligibleShimmerTargets.add(m.sceneKey);
                }
            }

            // 3. Populated Bridge Scene Slot 0 (strictly unique non-flanking bridge artists; 0-node bridges stay blank)
            for (const m of bridgeScenes) {
                if (!pendingSet.has(m.sceneKey)) continue;
                const sceneSlot0 = resolveZineImageSlot((normalizeZineImages(m.scene.zineImages) || [])[0]);
                if (sceneSlot0) continue;
                if (
                    m.scene.bridgeOutcome === 'direct_connection' ||
                    m.scene.bridgeOutcome === 'no_bridge' ||
                    m.scene.bridgeOutcome === 'degraded'
                ) {
                    continue;
                }
                const bridgeArtistNodes = (m.scene.graphData?.nodes || []).filter(
                    (n) => n && String(n.type || '').toLowerCase() === 'artist'
                );
                if (bridgeArtistNodes.length === 0) continue;

                const bridgeSeedNorms = new Set<string>(
                    m.rawSeeds
                        .map((s) => normalizeArtistId(stripCountrySlug(stripSceneNamespace(s))))
                        .filter(Boolean)
                );
                const isUniqueBridgeArtist = (cand: AutoSeedCandidate | null): cand is AutoSeedCandidate => {
                    if (!cand) return false;
                    if (flankingArtistCanonicalIds.has(cand.canonicalId)) return false;
                    if (bridgeSeedNorms.has(cand.canonicalId)) return false;
                    return true;
                };

                const bridgeCandidates: AutoSeedCandidate[] = [];
                const seen = new Set<string>();
                const nodePool = m.scene.graphData?.nodes || allZineEntityNodes;

                // Priority A: Unique bridge artists cited across editorial blocks in reading order
                const chapterMarkdown = sanitizeRationaleMarkdown(m.scene.synthesisRationale, m.scene.graphData?.nodes?.length);
                const blocks = chapterMarkdown ? splitMarkdownIntoEditorialBlocks(chapterMarkdown) : [];
                for (let i = 0; i < blocks.length; i++) {
                    const chips = extractBlockArtistChips(
                        blocks[i],
                        nodePool,
                        detailsCache,
                        i === 0 ? m.seedNames : undefined
                    );
                    for (const chip of chips) {
                        if (chip.entityType === 'artist') {
                            const cand = resolveArtistCandidate(chip.canonicalId || chip.name, nodePool);
                            if (isUniqueBridgeArtist(cand)) {
                                appendUniqueCandidate(bridgeCandidates, seen, cand);
                            }
                        }
                    }
                }

                // Priority B: Remaining unique bridge artist nodes in the Bridge Scene graph
                for (const n of bridgeArtistNodes) {
                    const cand = resolveArtistCandidate(n.canonicalId || n.id || n.label || '', nodePool);
                    if (isUniqueBridgeArtist(cand)) {
                        appendUniqueCandidate(bridgeCandidates, seen, cand);
                    }
                }

                if (bridgeCandidates.length > 0) {
                    precomputedTasks.push({ target: m.sceneKey, candidates: bridgeCandidates });
                    if (bridgeCandidates.some((cand) => !usedArtistIds.has(cand.canonicalId))) {
                        eligibleShimmerTargets.add(m.sceneKey);
                    }
                }
            }
        }

        if (eligibleShimmerTargets.size > 0) {
            setAutoSeedingTargets(eligibleShimmerTargets);
        } else {
            setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
        }

        const runAutoSeed = async () => {
            const updates: Array<{ target: 'overarching' | string; entry: ZineEditorialImageEntry }> = [];
            const transientFailedTargets = new Set<'overarching' | string>();

            const pickAndAssignForTarget = async (
                target: 'overarching' | string,
                candidates: AutoSeedCandidate[]
            ) => {
                let attempts = 0;
                let targetHadTransientError = false;
                let assigned = false;
                for (const cand of candidates) {
                    if (ac.signal.aborted) return;
                    if (usedArtistIds.has(cand.canonicalId)) continue;
                    if (attempts >= MAX_AUTO_SEED_ATTEMPTS_PER_TARGET) break;
                    attempts += 1;

                    const photo = await fetchVerifiedWikidataArtistPhoto(
                        cand.name,
                        cand.itunesArtistId,
                        ac.signal,
                        { onTransientError: () => { targetHadTransientError = true; } }
                    );
                    if (ac.signal.aborted) return;
                    if (!photo || !photo.url || usedImageUrls.has(photo.url)) continue;

                    usedArtistIds.add(cand.canonicalId);
                    usedImageUrls.add(photo.url);
                    const caption = formatAutoSeededZineCaption(cand.name);
                    const serialized = serializeZineImageEntry({
                        url: photo.url,
                        ...(caption ? { caption } : {}),
                        ...(photo.credit ? { credit: photo.credit } : {}),
                    });
                    if (serialized) {
                        updates.push({ target, entry: serialized });
                    }
                    assigned = true;
                    break;
                }
                if (!ac.signal.aborted && !assigned) {
                    setAutoSeedingTargets((prev) => {
                        if (!prev.has(target)) return prev;
                        const next = new Set(prev);
                        next.delete(target);
                        return next;
                    });
                    if (targetHadTransientError) {
                        transientFailedTargets.add(target);
                    }
                }
            };

            for (const task of precomputedTasks) {
                if (ac.signal.aborted) return;
                await pickAndAssignForTarget(task.target, task.candidates);
            }

            if (ac.signal.aborted) return;
            setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
            const targetsToMarkSeeded = pendingTargets.filter((t) => !transientFailedTargets.has(t));
            if (updates.length === 0 && targetsToMarkSeeded.length === 0) {
                // All pending targets encountered transient fetch errors; do not permanently stamp zineAutoImagesSeeded.
                // Leaving completed=false lets unmount/close clear inFlightAutoSeedKeyRef so the next Zine open retries cleanly.
                return;
            }
            completed = true;
            if (updates.length > 0) {
                setAutoSeededSlotKeys((prev) => {
                    const next = new Set(prev);
                    for (const u of updates) {
                        next.add(`${u.target}:0`);
                    }
                    return next;
                });
            }
            onApplyAutoSeededZineImages(updates, targetsToMarkSeeded);
        };

        runAutoSeed().catch(() => {
            if (!ac.signal.aborted) {
                setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
                inFlightAutoSeedKeyRef.current = null;
            }
        });

        return () => {
            ac.abort();
            setAutoSeedingTargets((prev) => (prev.size === 0 ? prev : new Set()));
            if (!completed && inFlightAutoSeedKeyRef.current === runKey) {
                inFlightAutoSeedKeyRef.current = null;
            }
        };
    }, [
        isMagazineViewOpen,
        isEditingZine,
        canEditZine,
        isGuest,
        user,
        projectId,
        isGlobalLoading,
        zineAutoImagesSeeded,
        onApplyAutoSeededZineImages,
        populatedZineScenes,
        scenes,
        overarchingZineImages,
        sanitizedOverarchingRationale,
        sanitizedRationaleText,
        allZineEntityNodes,
        detailsCache,
        zineSceneDuplicateMap,
        sanitizeRationaleMarkdown,
    ]);

    const nodeByIdMap = useMemo(() => {
        const map = new Map<string, Node>();
        for (const n of graphData?.nodes || []) {
            if (n?.id) map.set(n.id, n);
        }
        return map;
    }, [graphData?.nodes]);

    const sharedLibraryArtistSet = useMemo(
        () => new Set(libraryArtists.map(a => normalizeArtistMatchKey(a)).filter(Boolean)),
        [libraryArtists]
    );

    const artistGraphNodes = useMemo(
        () => (graphData?.nodes || []).filter(n => n.type === 'artist'),
        [graphData?.nodes]
    );

    const renderZineMarkdown = useCallback((markdownContent: string, allowedKeys?: ReadonlySet<string>) => {
        if (!magazineSearchQuery && zineMarkerProseRules.length === 0) {
            return (
                <Markdown components={BASE_ZINE_MARKDOWN_COMPONENTS}>
                    {markdownContent}
                </Markdown>
            );
        }
        const ctxValue: AnnotatedMarkdownContextValue = {
            query: magazineSearchQuery,
            rules: zineMarkerProseRules,
            seenKeys: new Set<string>(),
            claimedByNode: new Map<string, Set<string>>(),
            allowedKeys,
        };
        return (
            <AnnotatedMarkdownContext.Provider value={ctxValue}>
                <Markdown components={ANNOTATED_ZINE_MARKDOWN_COMPONENTS}>
                    {markdownContent}
                </Markdown>
            </AnnotatedMarkdownContext.Provider>
        );
    }, [magazineSearchQuery, zineMarkerProseRules]);

    const canPrintZine = !isGlobalLoading && (
        Boolean(sanitizedRationaleText) ||
        Boolean(sanitizedOverarchingRationale) ||
        activeNodes.length > 0
    );

    const resolvedZinePrintTitle = useMemo(() => {
        if (activeSceneFilterEntry) {
            const { scene, idx } = activeSceneFilterEntry;
            const sceneCustomTitle = resolveZineChapterCustomTitle(scene);
            const rawSeeds = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
            const resolvedSeeds = rawSeeds.map(seed => {
                return cleanArtistDisplayName(seed, scene.graphData?.nodes) ||
                    detailsCache.get(normalizeArtistId(seed))?.details?.artist ||
                    titleCaseArtistId(stripCountrySlug(seed));
            });
            const fallbackChapterTitle = resolveZineChapterDefaultTitle(scene, idx, scenes, resolvedSeeds);
            return formatZinePrintDocumentTitle(sceneCustomTitle || fallbackChapterTitle);
        }
        if (activeOverlapFilterEntry) {
            return formatZinePrintDocumentTitle(activeOverlapFilterEntry.label);
        }
        const customEditorialTitle = normalizeZineTitle(overarchingZineTitle);
        const fallbackTitle = projectName || (allScenesSeedArtists.length > 0 ? allScenesSeedArtists.join(', ') : '');
        const baseTitle = customEditorialTitle || fallbackTitle;
        if (isAllBridgesFilterActive) {
            const isUntitled = !baseTitle || /^untitled zcene$/i.test(baseTitle.trim());
            return formatZinePrintDocumentTitle(
                isUntitled ? 'Cross-Scenes' : `${baseTitle} - Cross-Scenes`
            );
        }
        return formatZinePrintDocumentTitle(baseTitle);
    }, [activeSceneFilterEntry, activeOverlapFilterEntry, isAllBridgesFilterActive, scenes, overarchingZineTitle, projectName, allScenesSeedArtists, detailsCache]);

    const [unifiedAudioState, setUnifiedAudioState] = useState<UnifiedGlobalAudioState>(() =>
        audioController.getUnifiedState()
    );

    useEffect(() => {
        return audioController.subscribeUnified(setUnifiedAudioState);
    }, []);

    const effectiveZineProjectKey = projectId || projectName || 'current-zine';
    const effectiveZineDisplayTitle = useMemo(() => {
        const customEditorialTitle = normalizeZineTitle(overarchingZineTitle);
        return customEditorialTitle || projectName || (allScenesSeedArtists.length > 0 ? allScenesSeedArtists.join(' / ') : 'Zine');
    }, [overarchingZineTitle, projectName, allScenesSeedArtists]);

    const visibleZineAudioChapters = useMemo<ZineNarrationChapterItem[]>(() => {
        const isUsableCover = (raw?: unknown): string | null => {
            if (typeof raw !== 'string') return null;
            const trimmed = raw.trim();
            if (!trimmed || trimmed === 'not-found') return null;
            if (!trimmed.startsWith('https://')) return null;
            if (isDisallowedArtistImageHost(trimmed)) return null;
            return trimmed;
        };

        const resolveSceneChapterArtwork = (scene: ProjectScene): string | null => {
            if (!scene || scene.isAutoBridge === true) return null;

            const rawSeedNames = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
            const rawSeedIds = [
                ...(Array.isArray(scene.seedIds) ? scene.seedIds : []),
                ...(Array.isArray(scene.seedArtistIds) ? scene.seedArtistIds : []),
            ]
                .map((id) => stripSceneNamespace(String(id || '')).trim())
                .filter(Boolean);

            const candidates = [...rawSeedIds, ...rawSeedNames].filter(Boolean);
            for (const candidate of candidates) {
                const stripped = stripSceneNamespace(candidate);
                const normId = normalizeArtistId(stripped);
                const bareId = stripCountrySlug(normId);
                const lookupKeys = [candidate, candidate.toLowerCase(), stripped, stripped.toLowerCase(), normId, bareId].filter(Boolean);
                for (const key of lookupKeys) {
                    const cached = detailsCache.get(key);
                    const cover = isUsableCover(cached?.imageUrl);
                    if (cover) return cover;
                }
            }

            const candidateNodes = Array.isArray(scene.graphData?.nodes) && scene.graphData.nodes.length > 0
                ? scene.graphData.nodes
                : (scenes.length < 2 && Array.isArray(graphData?.nodes) ? graphData.nodes : []);

            for (const candidate of candidates) {
                const targetNorm = normalizeArtistId(stripSceneNamespace(candidate));
                const matchNode = candidateNodes.find((n) => {
                    if (!n || n.type !== 'artist') return false;
                    const nodeIdRaw = stripSceneNamespace(n.canonicalId || n.id || '');
                    const nodeNorm = normalizeArtistId(nodeIdRaw);
                    return (
                        (targetNorm && nodeNorm === targetNorm) ||
                        (nodeIdRaw && isCanonicalSeedMatch(nodeIdRaw, [candidate])) ||
                        (n.label && isCanonicalSeedMatch(n.label, [candidate]))
                    );
                });
                const nodeCover = isUsableCover(matchNode?.imageUrl);
                if (nodeCover) return nodeCover;
            }

            return null;
        };

        return buildZineAudioChapters({
            scenes,
            sanitizedOverarchingRationale,
            sanitizedSingleRationale: sanitizedRationaleText,
            activeSceneFilterKey: activeSceneFilterEntry?.sceneKey ?? null,
            activeOverlapSceneKeys: activeOverlapFilterEntry?.sceneKeys ?? null,
            isAllBridgesFilterActive,
            singleSceneTitle: effectiveZineDisplayTitle,
            getSceneChapterTitle: (scene, idx) => {
                const rawSeeds = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
                const resolvedSeeds = rawSeeds.map(seed => {
                    return cleanArtistDisplayName(seed, scene.graphData?.nodes) ||
                        detailsCache.get(normalizeArtistId(seed))?.details?.artist ||
                        titleCaseArtistId(stripCountrySlug(seed));
                });
                return resolveZineChapterCustomTitle(scene) ||
                    resolveZineChapterDefaultTitle(scene, idx, scenes, resolvedSeeds);
            },
            getSceneChapterArtwork: (scene) => resolveSceneChapterArtwork(scene),
        });
    }, [
        scenes,
        sanitizedOverarchingRationale,
        sanitizedRationaleText,
        activeSceneFilterEntry,
        activeOverlapFilterEntry,
        isAllBridgesFilterActive,
        effectiveZineDisplayTitle,
        detailsCache,
        graphData?.nodes,
    ]);

    const isZineAudioAuthenticated = Boolean(user && !isGuest);
    const isCurrentZineNarrationActive =
        unifiedAudioState.mode === 'narration' &&
        unifiedAudioState.projectId === effectiveZineProjectKey;
    const hasCurrentZineBookmark =
        unifiedAudioState.mode !== 'narration' &&
        unifiedAudioState.pausedNarrationBookmark?.projectId === effectiveZineProjectKey;

    const handleNarrationGuestUncached = useCallback(() => {
        onShowToast?.('Audio narration is not cached for this chapter yet. Sign in to generate it.');
    }, [onShowToast]);

    const handleNarrationError = useCallback((err: unknown) => {
        onShowToast?.(translateAudioNarrationError(err));
    }, [onShowToast]);

    const startOrToggleZineChapter = useCallback(
        (chapterId?: string) => {
            if (visibleZineAudioChapters.length === 0) return;

            if (isCurrentZineNarrationActive) {
                if (!chapterId || unifiedAudioState.activeChapterId === chapterId) {
                    if (!unifiedAudioState.isLoading) {
                        audioController.togglePlayPause();
                    }
                    return;
                }
            }

            if (
                hasCurrentZineBookmark &&
                (!chapterId ||
                    unifiedAudioState.pausedNarrationBookmark?.queue[
                        unifiedAudioState.pausedNarrationBookmark.chapterIndex
                    ]?.id === chapterId)
            ) {
                audioController.resumePausedNarration().catch(handleNarrationError);
                return;
            }

            const startIndex = chapterId
                ? Math.max(0, visibleZineAudioChapters.findIndex((c) => c.id === chapterId))
                : 0;

            const resolvedShareId =
                !projectId &&
                typeof window !== 'undefined' &&
                window.location.pathname.startsWith('/z/')
                    ? window.location.pathname.slice(3).split('?')[0].split('/')[0] || null
                    : null;

            audioController
                .playNarrationQueue({
                    projectId: effectiveZineProjectKey,
                    firestoreProjectId: projectId || null,
                    shareId: resolvedShareId,
                    zceneTitle: effectiveZineDisplayTitle,
                    chapters: visibleZineAudioChapters,
                    startIndex,
                    isAuthenticated: isZineAudioAuthenticated,
                    onGuestUncached: handleNarrationGuestUncached,
                    onError: handleNarrationError,
                })
                .catch(handleNarrationError);
        },
        [
            visibleZineAudioChapters,
            isCurrentZineNarrationActive,
            unifiedAudioState.activeChapterId,
            unifiedAudioState.isLoading,
            unifiedAudioState.pausedNarrationBookmark,
            hasCurrentZineBookmark,
            effectiveZineProjectKey,
            projectId,
            effectiveZineDisplayTitle,
            isZineAudioAuthenticated,
            handleNarrationGuestUncached,
            handleNarrationError,
        ]
    );

    const getChapterPlaybackFlags = useCallback(
        (chapterId: string) => {
            const isActiveChapter =
                isCurrentZineNarrationActive && unifiedAudioState.activeChapterId === chapterId;
            const isBookmarkedChapter =
                hasCurrentZineBookmark &&
                unifiedAudioState.pausedNarrationBookmark?.queue[
                    unifiedAudioState.pausedNarrationBookmark.chapterIndex
                ]?.id === chapterId;
            return {
                isLoading: isActiveChapter && unifiedAudioState.isLoading,
                isPlaying: isActiveChapter && unifiedAudioState.isPlaying,
                isPaused:
                    (isActiveChapter && !unifiedAudioState.isPlaying && !unifiedAudioState.isLoading) ||
                    isBookmarkedChapter,
                existsInQueue: visibleZineAudioChapters.some((c) => c.id === chapterId),
            };
        },
        [
            isCurrentZineNarrationActive,
            unifiedAudioState.activeChapterId,
            unifiedAudioState.isLoading,
            unifiedAudioState.isPlaying,
            unifiedAudioState.pausedNarrationBookmark,
            hasCurrentZineBookmark,
            visibleZineAudioChapters,
        ]
    );

    const visiblePreviewDeckArtists = useMemo<PreviewDeckArtistCandidate[]>(() => {
        const sourceNodes = isMagazineViewOpen ? filteredAndSortedNodes : collapsedNavigableNodes;
        if (!Array.isArray(sourceNodes) || sourceNodes.length === 0) return [];
        const seen = new Set<string>();
        const out: PreviewDeckArtistCandidate[] = [];

        for (const node of sourceNodes) {
            if (!node || node.type !== 'artist') continue;
            const canonicalTrackId = normalizeHeroAudioTrackId(node.id);
            if (!canonicalTrackId || seen.has(canonicalTrackId)) continue;
            seen.add(canonicalTrackId);

            const canonRaw = stripSceneNamespace(node.canonicalId || node.id);
            const normId = normalizeArtistId(canonRaw);
            const details =
                detailsCache.get(node.id) ||
                detailsCache.get(node.id.toLowerCase()) ||
                detailsCache.get(normId) ||
                null;
            const heroTarget = resolveHeroPreviewTarget(details);
            const isClassical = isPreRecordingClassicalComposer(
                details?.details?.genre,
                details?.details?.founded
            );
            const rawImg = typeof details?.imageUrl === 'string' && details.imageUrl.trim() && details.imageUrl !== 'not-found'
                ? details.imageUrl.trim()
                : null;

            out.push({
                node,
                nodeId: node.id,
                canonicalTrackId,
                artistName: getArtistDisplayName(details, node) || cleanArtistDisplayName(node.label || canonRaw, graphData?.nodes),
                artworkUrl: rawImg,
                previewUrl: details?.previewUrl ?? null,
                previewTrackName: details?.previewTrackName ?? null,
                previewCollectionId: details?.previewCollectionId ?? null,
                itunesArtistId: details?.itunesArtistId ?? null,
                heroCollectionId: heroTarget.collectionId ?? null,
                heroAlbumName: heroTarget.albumName ?? null,
                isPreRecordingClassical: isClassical,
            });
        }
        return out;
    }, [isMagazineViewOpen, filteredAndSortedNodes, collapsedNavigableNodes, detailsCache, graphData?.nodes]);

    const handleStepToPreviewArtist = useCallback(
        (node: Node) => {
            syncViewedIndexForNode(node);
            if (
                shouldStepPreviewArtistSilently({
                    isMagazineViewOpen,
                    isCollapsed,
                    isSmallScreen,
                    activeMobileTab,
                })
            ) {
                if (onCollapsedStepNode) {
                    onCollapsedStepNode(node);
                } else {
                    onNodeClick(node, true);
                }
                return;
            }
            onNodeClick(node, true);
        },
        [syncViewedIndexForNode, isMagazineViewOpen, isCollapsed, isSmallScreen, activeMobileTab, onCollapsedStepNode, onNodeClick]
    );

    const handleDeckPreviewResolved = useCallback(
        (
            nodeId: string,
            resolved: {
                previewUrl: string;
                previewTrackName: string;
                itunesArtistId?: number;
                previewCollectionId?: number | null;
            }
        ) => {
            const normId = normalizeArtistId(stripSceneNamespace(nodeId));
            const target =
                detailsCache.get(nodeId) ||
                detailsCache.get(nodeId.toLowerCase()) ||
                detailsCache.get(normId);
            if (!target) return;
            target.previewUrl = resolved.previewUrl;
            target.previewTrackName = resolved.previewTrackName;
            if (resolved.previewCollectionId && resolved.previewCollectionId > 0) {
                target.previewCollectionId = resolved.previewCollectionId;
            }
            const isClassical = isPreRecordingClassicalComposer(
                target.details?.genre,
                target.details?.founded
            );
            if (resolved.itunesArtistId && !isClassical && !(Number(target.itunesArtistId) > 0)) {
                target.itunesArtistId = resolved.itunesArtistId;
            }
        },
        [detailsCache]
    );

    const handleNoPlayableNextPreview = useCallback(() => {
        onShowToast?.('No more playable artist previews in this view.');
    }, [onShowToast]);

    useEffect(() => {
        if (!isActive || isStaticMockup || visiblePreviewDeckArtists.length === 0) {
            audioController.setPreviewDeckContext(null);
            return;
        }
        audioController.setPreviewDeckContext({
            projectId: effectiveZineProjectKey,
            artists: visiblePreviewDeckArtists,
            onStepToArtist: handleStepToPreviewArtist,
            onPreviewResolved: handleDeckPreviewResolved,
            onNoPlayableNext: handleNoPlayableNextPreview,
        });
        return () => {
            audioController.setPreviewDeckContext(null);
        };
    }, [
        isActive,
        isStaticMockup,
        effectiveZineProjectKey,
        visiblePreviewDeckArtists,
        handleStepToPreviewArtist,
        handleDeckPreviewResolved,
        handleNoPlayableNextPreview,
    ]);

    useEffect(() => {
        if (!isMagazineViewOpen || typeof window === 'undefined') return;
        const handleNativeBeforePrint = () => {
            const container = magazineScrollContainerRef.current;
            if (!container) return;
            const heroImgs = container.querySelectorAll<HTMLImageElement>('img[data-zine-hero-img="true"]');
            for (const img of heroImgs) {
                img.loading = 'eager';
                img.setAttribute('loading', 'eager');
                img.decoding = 'sync';
            }
        };
        window.addEventListener('beforeprint', handleNativeBeforePrint);
        return () => {
            window.removeEventListener('beforeprint', handleNativeBeforePrint);
        };
    }, [isMagazineViewOpen]);

    const handleSaveAsPdf = useCallback(() => {
        if (typeof window === 'undefined' || typeof document === 'undefined') return;
        if (isPreparingPdfRef.current) return;
        stopGlobalAudio();
        setIsViewMenuOpen(false);

        const runPrint = () => {
            const prevTitle = document.title;
            let restored = false;
            const restorePrintState = () => {
                if (restored) return;
                restored = true;
                document.title = prevTitle;
                document.documentElement.classList.remove('zcene-printing-zine');
            };

            document.title = resolvedZinePrintTitle;
            document.documentElement.classList.add('zcene-printing-zine');
            window.addEventListener('afterprint', restorePrintState, { once: true });

            try {
                const exportedSceneCount = Math.max(
                    1,
                    scenes.filter(s => (s.graphData?.nodes?.length ?? 0) > 0).length || scenes.length || 1
                );
                trackZinePdfExported(exportedSceneCount);
                if (typeof window.print === 'function') {
                    window.print();
                }
            } finally {
                // Defensive cleanup if browser does not fire afterprint (e.g., cancelled or headless)
                setTimeout(restorePrintState, 1500);
            }
        };

        const triggerPrintWithImageReadiness = () => {
            const pendingReadiness = prepareZineHeroImagesForPrint(magazineScrollContainerRef.current, 2500);
            if (pendingReadiness === null) {
                runPrint();
                return;
            }
            isPreparingPdfRef.current = true;
            setIsPreparingPdf(true);
            pendingReadiness.finally(() => {
                isPreparingPdfRef.current = false;
                if (isMountedRef.current) {
                    setIsPreparingPdf(false);
                }
                if (isMountedRef.current && isMagazineViewOpenRef.current) {
                    runPrint();
                }
            });
        };

        if (isEditingZine) {
            setIsEditingZine(false);
            if (typeof window.requestAnimationFrame === 'function') {
                window.requestAnimationFrame(() => triggerPrintWithImageReadiness());
            } else {
                setTimeout(triggerPrintWithImageReadiness, 0);
            }
        } else {
            triggerPrintWithImageReadiness();
        }
    }, [isEditingZine, resolvedZinePrintTitle, scenes]);

    return (
        <div
            className={`w-full ${isStaticMockup ? 'h-auto overflow-hidden' : 'h-full overflow-hidden'} flex flex-col bg-zinc-900 relative min-h-0 outline-none transition-colors duration-700 zine-print-unlock zine-print-root`}
            style={{
                '--scene-accent': dominantColor,
                ...(isMagazineViewOpen ? {
                    backgroundImage: 'linear-gradient(rgba(17, 17, 19, 0.8), rgba(17, 17, 19, 0.8)), url("https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg")',
                    backgroundSize: 'cover',
                    backgroundPosition: 'center'
                } : {})
            } as React.CSSProperties}
        >
            {isSmallScreen ? (
                <div
                    data-testid="zine-toolbar-mobile"
                    className={`relative flex-shrink-0 z-[60] transition-all duration-300 print:hidden ${isMagazineViewOpen ? `bg-transparent ${LayoutSizes.topHeader} ${SurfaceBorderTokens.panelHeaderDivider}` : 'bg-zinc-900 h-0 overflow-hidden border-transparent'}`}
                >
                    <div className={`${LayoutSizes.shellRailX} gap-2 flex items-center justify-between h-full`}>
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                            <ToolbarSearch
                                value={magazineSearchQuery}
                                onChange={setMagazineSearchQuery}
                                placeholder="Find in zine..."
                                isMobile={true}
                                isMobileOpen={isMagazineSearchOpen}
                                onMobileOpenChange={setIsMagazineSearchOpen}
                                size="toolbar"
                                overlayClassName="z-20 px-4 bg-zinc-950/95 backdrop-blur-md"
                                triggerTestId="zine-search-trigger-mobile"
                                inputTestId="zine-search-input-mobile"
                                overlayTestId="zine-search-overlay-mobile"
                            />

                            <div
                                className={`flex items-center min-w-0 transition-opacity duration-150 ${isMagazineSearchOpen ? 'opacity-0 pointer-events-none' : ''}`}
                                aria-hidden={isMagazineSearchOpen ? true : undefined}
                                inert={isMagazineSearchOpen}
                            >
                                <ZineViewMenu
                                    scenes={zineSceneOptions}
                                    overlaps={zineOverlapOptions}
                                    totalCount={activeNodes.length}
                                    bridgesCount={zineBridgesCount}
                                    selectedScope={selectedZineSceneId}
                                    onSelectScope={handleSelectZineSceneFilter}
                                    typeFilter={zineTypeFilter}
                                    onSelectTypeFilter={setZineTypeFilter}
                                    typeCounts={zineTypeCounts}
                                    showTypeFilter={hasMultipleZineTypes}
                                    sortBy={magazineSortBy}
                                    onSelectSort={setMagazineSortBy}
                                    showLineageSort={hasZineLineageSort}
                                    showSoundSort={hasZineSoundSort}
                                    onReset={handleResetZineView}
                                    isMobile={true}
                                    isOpen={isViewMenuOpen}
                                    onOpenChange={setIsViewMenuOpen}
                                    triggerTestId="zine-view-menu-trigger-mobile"
                                    menuTestId="zine-view-menu-sheet"
                                />
                            </div>
                        </div>

                        <div
                            className={`flex items-center gap-2 shrink-0 transition-opacity duration-150 ${isMagazineSearchOpen ? 'opacity-0 pointer-events-none' : ''}`}
                            aria-hidden={isMagazineSearchOpen ? true : undefined}
                            inert={isMagazineSearchOpen}
                        >
                            <Button
                                variant="secondary"
                                size="toolbar"
                                type="button"
                                data-testid="zine-save-pdf-btn-mobile"
                                disabled={!canPrintZine || isPreparingPdf}
                                aria-busy={isPreparingPdf || undefined}
                                onClick={handleSaveAsPdf}
                                className="w-9 !px-0 justify-center shrink-0 relative before:absolute before:inset-[-4px] before:content-['']"
                                title={isPreparingPdf ? 'Preparing PDF...' : 'Save Zine as PDF'}
                                aria-label={isPreparingPdf ? 'Preparing PDF...' : 'Save as PDF'}
                            >
                                <span className={`material-symbols-outlined !text-[18px]${isPreparingPdf ? ' animate-pulse' : ''}`}>picture_as_pdf</span>
                            </Button>
                            {canEditZine && (
                                <Button
                                    variant={isEditingZine ? 'accent' : 'secondary'}
                                    size="toolbar"
                                    iconPosition="left"
                                    type="button"
                                    data-testid="zine-edit-toggle-btn-mobile"
                                    onClick={handleToggleEditZine}
                                    className="w-[88px]"
                                    title={isEditingZine ? 'Done Editing Zine' : 'Edit Zine Images'}
                                >
                                    <span className="material-symbols-outlined !text-[18px] -ml-0.5">
                                        {isEditingZine ? 'check' : 'edit_square'}
                                    </span>
                                    <span>{isEditingZine ? 'Done' : 'Edit'}</span>
                                </Button>
                            )}
                            {!canEditZine && canSaveSharedZine && (
                                <Button
                                    variant="secondary"
                                    size="toolbar"
                                    iconPosition="left"
                                    type="button"
                                    data-testid="zine-save-to-edit-btn-mobile"
                                    onClick={() => onAuthRequest?.()}
                                    className="whitespace-nowrap"
                                    title={user ? 'Save a copy to your Zcenes to edit photos, titles, and notes' : 'Sign in to save a copy and edit this Zine'}
                                >
                                    <span className="material-symbols-outlined !text-[18px] -ml-0.5">edit_square</span>
                                    <span>{user ? 'Save to edit' : 'Sign in to edit'}</span>
                                </Button>
                            )}
                        </div>
                    </div>
                </div>
            ) : (
                isMagazineViewOpen ? (
                    <div
                        data-testid="zine-toolbar-desktop"
                        className={`${LayoutSizes.topHeader} flex-shrink-0 ${SurfaceBorderTokens.panelHeaderDivider} bg-transparent z-[60] relative ${LayoutSizes.shellRailX} print:hidden`}
                    >
                        <div className="w-full h-full flex items-center justify-between relative">
                            <div className="flex items-center gap-3 flex-1 min-w-0">
                                <ToolbarSearch
                                    value={magazineSearchQuery}
                                    onChange={setMagazineSearchQuery}
                                    placeholder="Find in zine..."
                                    isMobile={false}
                                    size="toolbar"
                                    inputTestId="zine-search-input"
                                />
                                <ZineViewMenu
                                    scenes={zineSceneOptions}
                                    overlaps={zineOverlapOptions}
                                    totalCount={activeNodes.length}
                                    bridgesCount={zineBridgesCount}
                                    selectedScope={selectedZineSceneId}
                                    onSelectScope={handleSelectZineSceneFilter}
                                    typeFilter={zineTypeFilter}
                                    onSelectTypeFilter={setZineTypeFilter}
                                    typeCounts={zineTypeCounts}
                                    showTypeFilter={hasMultipleZineTypes}
                                    sortBy={magazineSortBy}
                                    onSelectSort={setMagazineSortBy}
                                    showLineageSort={hasZineLineageSort}
                                    showSoundSort={hasZineSoundSort}
                                    onReset={handleResetZineView}
                                    isMobile={false}
                                    isOpen={isViewMenuOpen}
                                    onOpenChange={setIsViewMenuOpen}
                                    triggerTestId="zine-view-menu-trigger"
                                    menuTestId="zine-view-menu-popover"
                                />
                            </div>
                            {!isSmallScreen && (
                                <div className="flex items-center gap-2 ml-4 shrink-0">
                                    <Button
                                        variant="secondary"
                                        size="toolbar"
                                        iconPosition="left"
                                        type="button"
                                        data-testid="zine-save-pdf-btn"
                                        disabled={!canPrintZine || isPreparingPdf}
                                        aria-busy={isPreparingPdf || undefined}
                                        onClick={handleSaveAsPdf}
                                        title={isPreparingPdf ? 'Preparing PDF...' : 'Save Zine as PDF'}
                                    >
                                        <span className={`material-symbols-outlined !text-[18px] -ml-0.5${isPreparingPdf ? ' animate-pulse' : ''}`}>picture_as_pdf</span>
                                        <span>{isPreparingPdf ? 'Preparing...' : 'Save as PDF'}</span>
                                    </Button>
                                    {canEditZine && (
                                        <Button
                                            variant={isEditingZine ? 'accent' : 'secondary'}
                                            size="toolbar"
                                            iconPosition="left"
                                            type="button"
                                            data-testid="zine-edit-toggle-btn"
                                            onClick={handleToggleEditZine}
                                            className="min-w-[88px]"
                                            title={isEditingZine ? 'Done Editing Zine' : 'Edit Zine Images'}
                                        >
                                            <span className="material-symbols-outlined !text-[18px] -ml-0.5">
                                                {isEditingZine ? 'check' : 'edit_square'}
                                            </span>
                                            <span>{isEditingZine ? 'Done' : 'Edit'}</span>
                                        </Button>
                                    )}
                                    {!canEditZine && canSaveSharedZine && (
                                        <Button
                                            variant="secondary"
                                            size="toolbar"
                                            iconPosition="left"
                                            type="button"
                                            data-testid="zine-save-to-edit-btn"
                                            onClick={() => onAuthRequest?.()}
                                            className="whitespace-nowrap"
                                            title={user ? 'Save a copy to your Zcenes to edit photos, titles, and notes' : 'Sign in to save a copy and edit this Zine'}
                                        >
                                            <span className="material-symbols-outlined !text-[18px] -ml-0.5">edit_square</span>
                                            <span>{user ? 'Save to edit' : 'Sign in to edit'}</span>
                                        </Button>
                                    )}
                                    <Button
                                        variant="primary"
                                        size="toolbar"
                                        iconPosition="right"
                                        onClick={() => onMagazineViewToggle(false)}
                                        title="Close Zine View"
                                    >
                                        <span>Close</span>
                                        <span className="material-symbols-outlined !text-[18px]">close</span>
                                    </Button>
                                </div>
                            )}
                        </div>
                    </div>
                ) : (
                    <div className={`${LayoutSizes.headerBar} flex-shrink-0 border-b border-zinc-600/50 flex items-center relative z-[60] bg-zinc-900 ${isCollapsed ? 'justify-center' : 'justify-between px-4'}`}>
                        {!isCollapsed && (
                            <div className="flex items-center gap-4 overflow-hidden">
                                <div className="flex items-center gap-2">
                                    <h2 className={TypographyTokens.panelTitle}>Deep Cuts</h2>
                                    <ContextualIndicator size="md" state={unreadCount > 0 ? 'action' : 'passive'}>
                                        {activeNodes.length}
                                    </ContextualIndicator>
                                </div>
                            </div>
                        )}
                        <div className={`flex items-center gap-0.5 ${isCollapsed ? 'w-8 justify-center' : ''}`}>
                            <RailTooltip content="Expand Deep Cuts" placement="left" disabled={!isCollapsed}>
                                <button
                                    ref={collapseBtnRef}
                                    onClick={onToggleCollapse}
                                    aria-label={isCollapsed ? "Expand Deep Cuts" : "Collapse Deep Cuts"}
                                    title={isCollapsed ? undefined : "Collapse Deep Cuts"}
                                    className={`relative z-[70] pointer-events-auto ${RailGhostButtonStyles}`}
                                >
                                    <span className="material-symbols-outlined !text-[18px]">{isCollapsed ? 'right_panel_open' : 'right_panel_close'}</span>
                                </button>
                            </RailTooltip>
                        </div>
                    </div>
                )
            )}

            {isCollapsed && !isSmallScreen && !isMagazineViewOpen ? (
                <div ref={detailsBodyAnchorRef} data-testid="deep-cuts-collapsed-rail" className="flex-1 min-h-0 flex flex-col items-center pt-3 pb-6 text-zinc-400">
                    <div className="flex-1 min-h-0 w-full flex flex-col items-center justify-start gap-1.5">
                        {!isGlobalLoading && !systemError && collapsedNavigableNodes.length > 0 && (
                            <>
                                <RailTooltip
                                    content={collapsedPrevNode ? `Previous: ${getRailNodeLabel(collapsedPrevNode)}` : 'No previous node'}
                                    placement="left"
                                    disabled={!collapsedPrevNode}
                                >
                                    <button
                                        type="button"
                                        data-testid="deep-cuts-collapsed-prev"
                                        onClick={handleCollapsedPrev}
                                        disabled={!collapsedPrevNode}
                                        aria-label={collapsedPrevNode ? `Previous: ${getRailNodeLabel(collapsedPrevNode)}` : 'Previous Deep Cut'}
                                        className={RailGhostButtonStyles}
                                    >
                                        <span className="material-symbols-outlined !text-[18px]">chevron_left</span>
                                    </button>
                                </RailTooltip>
                                <RailTooltip
                                    content={collapsedNextNode ? `Next: ${getRailNodeLabel(collapsedNextNode)}` : 'No next node'}
                                    placement="left"
                                    disabled={!collapsedNextNode}
                                >
                                    <button
                                        type="button"
                                        data-testid="deep-cuts-collapsed-next"
                                        onClick={handleCollapsedNext}
                                        disabled={!collapsedNextNode}
                                        aria-label={collapsedNextNode ? `Next: ${getRailNodeLabel(collapsedNextNode)}` : 'Next Deep Cut'}
                                        className={RailGhostButtonStyles}
                                    >
                                        <span className="material-symbols-outlined !text-[18px]">chevron_right</span>
                                    </button>
                                </RailTooltip>
                            </>
                        )}
                    </div>
                    <div className="shrink-0 pt-4 flex items-center justify-center">
                        <RailTooltip content="View Deep Cuts" placement="left">
                            <button
                                type="button"
                                onClick={onToggleCollapse}
                                aria-label="View Deep Cuts"
                                className="group relative"
                            >
                                <ContextualIndicator
                                    size="lg"
                                    state={unreadCount > 0 && !systemError ? 'action' : 'passive'}
                                    data-testid="deep-cuts-collapsed-count"
                                    className="group-active:scale-95"
                                >
                                    {systemError ? 0 : activeNodes.length}
                                </ContextualIndicator>
                            </button>
                        </RailTooltip>
                    </div>
                </div>
            ) : (
                <div className={`flex-grow flex flex-col min-h-0 zine-print-unlock ${isStaticMockup ? 'h-auto overflow-hidden' : 'h-full overflow-hidden'}`}>
                    {!isMagazineViewOpen && filteredAndSortedNodes.length > 0 && !isGlobalLoading && (
                        <div
                            data-testid="deep-cuts-pagination-bar"
                            className={`relative z-50 flex justify-between items-center w-full px-4 py-0.5 md:py-2 ${SurfaceBorderTokens.panelHeaderDivider} bg-zinc-900 flex-shrink-0 gap-3`}
                        >
                            {filteredAndSortedNodes.length > 1 && (
                                <>
                                    <button
                                        data-testid="deep-cuts-pagination-prev"
                                        onClick={handlePrev}
                                        disabled={viewedIndex <= 0}
                                        className="relative before:absolute before:-inset-x-1.5 before:-top-0.5 before:-bottom-2.5 before:content-[''] md:before:hidden w-8 h-8 flex flex-shrink-0 items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 active:text-white active:bg-zinc-800 active:scale-95 rounded-xl transition-[color,background-color,transform] touch-manipulation disabled:opacity-20 disabled:pointer-events-none leading-none select-none outline-none focus:outline-none"
                                    >
                                        <span className="material-symbols-outlined !text-[18px]">chevron_left</span>
                                    </button>

                                    <div className="flex-1 flex justify-center items-center overflow-hidden px-4">
                                        <div className="relative flex items-center overflow-hidden w-full h-6 max-w-[240px] lg:max-w-[280px]">
                                            <div
                                                ref={trackRef}
                                                className="relative flex items-center flex-nowrap overflow-x-auto scrollbar-hide [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] w-full h-full"
                                            >
                                                <div className="flex items-center flex-nowrap m-auto px-1">
                                                    {filteredAndSortedNodes.map((node, i) => {
                                                        const isLoading = loadingNodeIds.has(node.id) || jitLoadingIds.has(normalizeArtistId(node.id));
                                                        const isActive = i === viewedIndex;
                                                        return (
                                                            <div
                                                                key={node.id}
                                                                ref={isActive ? activeDotRef : null}
                                                                onClick={() => { setViewedIndex(i); onNodeClick(node, true); }}
                                                                className="flex items-center justify-center h-full px-[2px] cursor-pointer group"
                                                                title={`${node.type === 'label' ? cleanLabelDisplayName(node.label || node.id) : cleanArtistDisplayName(node.label || node.id)}${isLoading ? ' (Generating...)' : ''}`}
                                                            >
                                                                <div
                                                                    className={`transition-all flex-shrink-0 rounded-full ${isActive
                                                                        ? 'w-4 h-1 bg-primary'
                                                                        : isLoading
                                                                            ? 'w-1.5 h-1.5 bg-primary/80 animate-pulse'
                                                                            : 'w-1 h-1 bg-zinc-600 group-hover:bg-zinc-400'
                                                                        }`}
                                                                />
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>

                                            {/* Gradient fades for the edges */}
                                            <div className="absolute left-0 top-0 bottom-0 w-4 bg-gradient-to-r from-zinc-900 to-transparent pointer-events-none" />
                                            <div className="absolute right-0 top-0 bottom-0 w-4 bg-gradient-to-l from-zinc-900 to-transparent pointer-events-none" />
                                        </div>
                                    </div>

                                    <button
                                        data-testid="deep-cuts-pagination-next"
                                        onClick={handleNext}
                                        disabled={viewedIndex === filteredAndSortedNodes.length - 1}
                                        className="relative before:absolute before:-inset-x-1.5 before:-top-0.5 before:-bottom-2.5 before:content-[''] md:before:hidden w-8 h-8 flex flex-shrink-0 items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 active:text-white active:bg-zinc-800 active:scale-95 rounded-xl transition-[color,background-color,transform] touch-manipulation disabled:opacity-20 disabled:pointer-events-none leading-none select-none outline-none focus:outline-none"
                                    >
                                        <span className="material-symbols-outlined !text-[18px]">chevron_right</span>
                                    </button>
                                </>
                            )}
                        </div>
                    )}

                    <div
                        ref={(el) => {
                            magazineScrollContainerRef.current = el;
                            if (detailsBodyAnchorRef) {
                                detailsBodyAnchorRef.current = el;
                            }
                        }}
                        id="magazine-scroll-container"
                        className={`${isStaticMockup ? 'overflow-hidden h-auto' : 'flex-grow relative min-h-0'} ${isMagazineViewOpen ? `overflow-y-auto ${LayoutSizes.zineCanvasPadding} scrollbar-thin scrollbar-thumb-zinc-800 overflow-x-clip zine-print-unlock` : 'overflow-hidden'}`}
                        onScroll={isMagazineViewOpen ? handleScroll : undefined}
                        onWheel={isMagazineViewOpen ? () => { lastScrolledNodeIdRef.current = null; } : undefined}
                        onTouchStart={isMagazineViewOpen ? undefined : handleTouchStart}
                        onTouchMove={isMagazineViewOpen ? undefined : handleTouchMove}
                        onTouchEnd={isMagazineViewOpen ? undefined : handleTouchEnd}
                        onTouchCancel={isMagazineViewOpen ? undefined : handleTouchCancel}
                        style={isMagazineViewOpen ? { overscrollBehaviorY: 'contain' } : {}}
                    >
                        {isMagazineViewOpen && (
                            <div
                                data-testid="zine-print-masthead"
                                className="hidden print:flex items-center justify-between border-b-2 border-zinc-900 pb-2.5 mb-6 text-zinc-900"
                            >
                                <span className="font-display font-bold uppercase tracking-[0.25em] text-xs inline-flex items-center gap-2">
                                    <span>ZCENE</span>
                                    <HairlineDivider className="border-zinc-600" />
                                    <span>MUSIC DISCOVERY ZINE</span>
                                </span>
                                <span className="font-mono text-[10px] uppercase tracking-widest text-zinc-600">
                                    zcene.online
                                </span>
                            </div>
                        )}
                        {isMagazineViewOpen && activeUserMarkers.length > 0 && (
                            <div
                                data-testid="zine-print-marker-legend"
                                className="hidden print:flex flex-wrap items-center gap-x-4 gap-y-1 text-[9pt] font-mono text-zinc-700 pb-3 mb-4 border-b border-zinc-300"
                            >
                                <span className="uppercase tracking-[0.18em] text-zinc-500 font-semibold">Markers</span>
                                {activeUserMarkers.map((profile) => {
                                    const token = resolveMarkerInkToken(profile.color);
                                    return (
                                        <span key={profile.id} className="inline-flex items-center gap-1.5">
                                            <span
                                                className="w-2 h-2 rounded-full shrink-0 zcene-marker-chip-dot"
                                                style={
                                                    {
                                                        backgroundColor: token.darkInkHex,
                                                        '--marker-ink-dark': token.darkInkHex,
                                                        '--marker-ink-print': token.printInkHex,
                                                    } as React.CSSProperties
                                                }
                                            />
                                            <span>{profile.name}</span>
                                        </span>
                                    );
                                })}
                            </div>
                        )}
                        <MarkerAnnotationSurface
                            spotlightMarkerId={isMagazineViewOpen ? effectiveZineSpotlightMarkerId : null}
                            onMarkerInkActivate={isMagazineViewOpen ? handleZineMarkerInkActivate : undefined}
                            testId={isMagazineViewOpen ? 'zine-marker-surface' : undefined}
                            className={isMagazineViewOpen ? undefined : 'h-full'}
                        >
                        {isMagazineViewOpen && scenes.length >= 2 && (() => {
                            const showOverarchingEditorial = !activeSceneFilterEntry && !activeOverlapFilterEntry;
                            const showSceneEditorialsStack = !isAllBridgesFilterActive;
                            const isSingleChapterView = Boolean(activeSceneFilterEntry);
                            const visualZineSceneCount = Math.max(1, scenes.filter((s) => !isZeroNodeEditorialBridge(s)).length);
                            return (
                            <div
                                className={`${LayoutSizes.zineEditorialMax} ${showOverarchingEditorial ? 'pt-12 md:pt-16' : 'pt-8 md:pt-12'} pb-8 mb-8 print:pt-0 print:pb-4 print:mb-4 border-b border-zinc-800/50 transition-opacity duration-500 ease-in-out opacity-100 px-0`}
                                data-testid="zine-multi-scene-editorial"
                            >
                                {/* 1) TOP LAYER: OVERARCHING ZINE H1 (shown on All Scenes and All Bridges; hidden in Single-Scene Chapter & Specific Overlap views) */}
                                {showOverarchingEditorial && (
                                <div
                                    className={showSceneEditorialsStack ? 'pb-12 mb-12 print:pb-6 print:mb-6 border-b border-zinc-800/60' : 'pb-2'}
                                    data-testid="overarching-zine-section"
                                    data-zine-anchor="section:overarching"
                                >
                                    <div className="zine-print-section-header">
                                    <div className="flex items-start md:items-center justify-between gap-4 mb-5">
                                    <HairlineRow
                                        wrap
                                        dividerClassName="border-zinc-700"
                                        className="zine-print-masthead-dateline text-[10px] md:text-[11px] font-mono tracking-[0.16em] uppercase text-zinc-400 animate-in fade-in slide-in-from-bottom-2 duration-700 min-w-0 flex-1 pt-1.5 md:pt-0 print:pt-0"
                                        items={[
                                            <span key="overarching" className="text-zinc-200 font-semibold whitespace-nowrap">
                                                OVERARCHING ZINE
                                            </span>,
                                            <span key="scenes" className="whitespace-nowrap">
                                                <span className="text-zinc-200 font-semibold tabular-nums">{visualZineSceneCount}</span>{' '}
                                                {visualZineSceneCount === 1 ? 'SCENE' : 'SCENES'}
                                            </span>,
                                            <span key="roots" className="whitespace-nowrap">
                                                <span className="text-zinc-200 font-semibold tabular-nums">{seedCount}</span>{' '}
                                                {seedCount === 1 ? 'ROOT' : 'ROOTS'}
                                            </span>,
                                            <span key="artists" className="whitespace-nowrap">
                                                <span className="text-zinc-200 font-semibold tabular-nums">{aiArtistsCount}</span>{' '}
                                                {aiArtistsCount === 1 ? 'ARTIST' : 'ARTISTS'}
                                            </span>,
                                            labelsCount > 0 ? (
                                                <span key="labels" className="whitespace-nowrap">
                                                    <span className="text-zinc-200 font-semibold tabular-nums">{labelsCount}</span>{' '}
                                                    {labelsCount === 1 ? 'LABEL' : 'LABELS'}
                                                </span>
                                            ) : null,
                                            <span key="deep-cuts" className="whitespace-nowrap">
                                                <span className="text-zinc-200 font-semibold tabular-nums">{deepCutsCount}</span>{' '}
                                                {deepCutsCount === 1 ? 'DEEP CUT' : 'DEEP CUTS'}
                                            </span>,
                                            isAllBridgesFilterActive ? (
                                                <span
                                                    key="cross-scenes"
                                                    data-testid="zine-overarching-bridges-pill"
                                                    className="text-primary font-semibold whitespace-nowrap"
                                                >
                                                    <span className="tabular-nums">{zineBridgesCount}</span> CROSS-SCENES
                                                </span>
                                            ) : null,
                                        ]}
                                    />
                                    {(() => {
                                        const flags = getChapterPlaybackFlags('overarching');
                                        if (!flags.existsInQueue) return null;
                                        return (
                                            <ZineChapterListenButton
                                                chapterId="overarching"
                                                testId="zine-chapter-listen-overarching"
                                                ariaLabel={flags.isPlaying ? 'Pause Overarching Zine narration' : 'Listen to Overarching Zine'}
                                                isPlaying={flags.isPlaying}
                                                isPaused={flags.isPaused}
                                                isLoading={flags.isLoading}
                                                onClick={() => startOrToggleZineChapter('overarching')}
                                            />
                                        );
                                    })()}
                                    </div>
                                    <ZineEditorialHeading
                                        level="h1"
                                        sectionKey="overarching"
                                        customTitle={overarchingZineTitle}
                                        defaultTitle={projectName || (allScenesSeedArtists.length > 0 ? allScenesSeedArtists.join(' / ') : 'Zine')}
                                        isEditingZine={isEditingZine}
                                        onSaveTitle={onUpdateZineTitle ? (nextTitle) => onUpdateZineTitle('overarching', nextTitle) : undefined}
                                        onRegisterCommit={(fn) => registerZineHeadingCommit('overarching', fn)}
                                    />
                                    </div>
                                    <ZineIntroNote
                                        sectionKey="overarching"
                                        intro={overarchingZineIntro}
                                        isEditingZine={isEditingZine}
                                        onSaveIntro={onUpdateZineIntro ? (nextIntro) => onUpdateZineIntro('overarching', nextIntro) : undefined}
                                    />
                                    {sanitizedOverarchingRationale ? (
                                        <ZineEditorialColumns
                                            sectionKey="overarching"
                                            markdown={sanitizedOverarchingRationale}
                                            images={overarchingZineImages}
                                            viewportTier={zineViewportTier}
                                            isEditingZine={isEditingZine}
                                            isSmallScreen={isSmallScreen}
                                            failedUrls={failedZineImageUrls}
                                            isAutoSeedingSlot0={autoSeedingTargets.has('overarching')}
                                            autoSeededSlotKeys={autoSeededSlotKeys}
                                            artistNodes={allZineEntityNodes}
                                            detailsCache={detailsCache}
                                            priorityArtistNames={allScenesSeedArtists}
                                            onMarkFailed={handleMarkZineImageFailed}
                                            onSaveSectionSlot={handleSaveZineImageSlot}
                                            onSwapSectionSlots={onSwapZineImages}
                                            markerProseRules={zineMarkerProseRules}
                                            renderMarkdown={renderZineMarkdown}
                                        />
                                    ) : (
                                        <p className="text-sm text-zinc-400 font-mono">
                                            Mapping cross-scene sonic bridges across {scenes.map((s, idx) => s.title || `Scene ${idx + 1}`).join(' • ')}...
                                        </p>
                                    )}
                                </div>
                                )}

                                {/* 2) MIDDLE LAYER: INDIVIDUAL SCENE EDITORIALS (H1 when isolated in Single-Scene Chapter View; peer H2s on All Scenes & Specific Overlaps; hidden on All Bridges) */}
                                {showSceneEditorialsStack && (
                                <div className={isSingleChapterView ? '' : 'space-y-12'} data-testid="scene-editorials-stack">
                                    {scenes.map((scene, idx) => {
                                        const sceneKey = scene.sceneId || scene.id || `scene-${idx + 1}`;
                                        if (activeSceneFilterEntry && activeSceneFilterEntry.sceneKey !== sceneKey) {
                                            return null;
                                        }
                                        if (activeOverlapFilterEntry && !activeOverlapFilterEntry.sceneKeys.includes(sceneKey)) {
                                            return null;
                                        }
                                        const rawSeeds = toSeedArtistsArray(scene.curatedSeedArtists || scene.seedArtists);
                                        const sceneSeeds = rawSeeds.map(seed => {
                                            return cleanArtistDisplayName(seed, scene.graphData?.nodes) ||
                                                detailsCache.get(normalizeArtistId(seed))?.details?.artist ||
                                                titleCaseArtistId(stripCountrySlug(seed));
                                        });
                                        const sceneRationale = sanitizeRationaleMarkdown(scene.synthesisRationale, scene.graphData?.nodes?.length);
                                        const firstSeedNorm = sceneSeeds[0] ? normalizeArtistId(sceneSeeds[0]) : '';
                                        const seedDetailsFallback = firstSeedNorm ? detailsCache.get(firstSeedNorm)?.summary : '';
                                        const effectiveSceneCopy = sceneRationale || seedDetailsFallback || '';
                                        if (!effectiveSceneCopy && sceneSeeds.length === 0) {
                                            return null;
                                        }
                                        const {
                                            isStructuralBridge,
                                            totalArtistsCount: sceneArtistsCount,
                                            uniqueArtistsCount: uniqueBridgeArtistsCount,
                                        } = computeBridgeSceneArtistCounts({
                                            scene,
                                            sceneKey,
                                            scenes,
                                            sceneDuplicateMap: zineSceneDuplicateMap,
                                            extraSeedCandidates: sceneSeeds,
                                        });
                                        const seenSceneLabels = new Set<string>();
                                        for (const n of scene.graphData?.nodes || []) {
                                            if (n?.type === 'label') {
                                                const rawLbl = stripSceneNamespace(n.label || n.canonicalId || n.id || '');
                                                const labelKey = normalizeLabelId(rawLbl) || rawLbl.toLowerCase();
                                                if (labelKey) seenSceneLabels.add(labelKey);
                                            }
                                        }
                                        const sceneLabelsCount = seenSceneLabels.size;
                                        let bridgeFlankingLabel: string | null = null;
                                        if (scene.isAutoBridge === true) {
                                            const [leftSourceId, rightSourceId] = Array.isArray(scene.bridgeSourceSceneIds) ? scene.bridgeSourceSceneIds : [];
                                            const leftIdx = leftSourceId
                                                ? scenes.findIndex((s, sIdx) => (s.sceneId || s.id || `scene-${sIdx + 1}`) === leftSourceId)
                                                : idx - 1;
                                            const rightIdx = rightSourceId
                                                ? scenes.findIndex((s, sIdx) => (s.sceneId || s.id || `scene-${sIdx + 1}`) === rightSourceId)
                                                : idx + 1;
                                            const resolvedLeftIdx = leftIdx >= 0 ? leftIdx : (idx > 0 ? idx - 1 : -1);
                                            const resolvedRightIdx = rightIdx >= 0 ? rightIdx : (idx < scenes.length - 1 ? idx + 1 : -1);
                                            const leftScene = resolvedLeftIdx >= 0 ? scenes[resolvedLeftIdx] : null;
                                            const rightScene = resolvedRightIdx >= 0 ? scenes[resolvedRightIdx] : null;
                                            if (leftScene && rightScene) {
                                                bridgeFlankingLabel = `${getSceneDisplayName(leftScene, resolvedLeftIdx)} & ${getSceneDisplayName(rightScene, resolvedRightIdx)}`;
                                            }
                                        }
                                        const isZeroNodeBridgeChapter = isZeroNodeEditorialBridge(scene);
                                        const sceneBadgeLabel = formatZineSceneBadgeLabel(scene, idx, scenes);
                                        const hasChapterSubheader = Boolean(bridgeFlankingLabel || sceneSeeds.length > 0);
                                        return (
                                            <div
                                                key={sceneKey}
                                                data-testid={`zine-scene-section-${sceneKey}`}
                                                data-zine-anchor={`section:${sceneKey}`}
                                                className={isSingleChapterView ? 'pb-2' : 'pb-10 last:pb-2 border-b last:border-b-0 border-zinc-800/50'}
                                            >
                                                <div className="zine-print-section-header">
                                                <div className={`flex items-start md:items-center justify-between gap-4 ${hasChapterSubheader ? 'mb-2' : 'mb-4'}`}>
                                                <HairlineRow
                                                    wrap
                                                    dividerClassName="border-zinc-700"
                                                    className="zine-print-masthead-dateline text-[10px] md:text-[11px] font-mono tracking-[0.16em] uppercase text-zinc-400 min-w-0 flex-1 pt-1.5 md:pt-0 print:pt-0"
                                                    items={[
                                                        <span
                                                            key="scene-badge"
                                                            data-testid={isZeroNodeBridgeChapter ? `zine-scene-bridge-outcome-${sceneKey}` : undefined}
                                                            className="text-zinc-200 font-semibold whitespace-nowrap"
                                                        >
                                                            {sceneBadgeLabel}
                                                        </span>,
                                                        sceneArtistsCount > 0 ? (
                                                            <span
                                                                key="scene-artists"
                                                                data-testid={`zine-scene-artists-pill-${sceneKey}`}
                                                                className="whitespace-nowrap"
                                                            >
                                                                <span className="text-zinc-200 font-semibold tabular-nums">{sceneArtistsCount}</span>{' '}
                                                                {sceneArtistsCount === 1 ? 'ARTIST' : 'ARTISTS'}
                                                            </span>
                                                        ) : null,
                                                        isStructuralBridge && uniqueBridgeArtistsCount > 0 && uniqueBridgeArtistsCount < sceneArtistsCount ? (
                                                            <span
                                                                key="scene-unique"
                                                                data-testid={`zine-scene-unique-artists-pill-${sceneKey}`}
                                                                className="whitespace-nowrap"
                                                            >
                                                                <span className="text-zinc-200 font-semibold tabular-nums">{uniqueBridgeArtistsCount}</span>{' '}
                                                                UNIQUE
                                                            </span>
                                                        ) : null,
                                                        !isZeroNodeBridgeChapter && scene.isAutoBridge === true && sceneArtistsCount === 0 && isSceneCuratedOrCompleted(scene) ? (
                                                            <span
                                                                key="scene-bridge-outcome"
                                                                data-testid={`zine-scene-bridge-outcome-${sceneKey}`}
                                                                className="whitespace-nowrap text-zinc-300"
                                                            >
                                                                {scene.bridgeOutcome === 'degraded'
                                                                    ? 'BRIDGE SKIPPED'
                                                                    : scene.bridgeOutcome === 'no_bridge'
                                                                        ? 'NO DIRECT BRIDGE'
                                                                        : 'DIRECT CONNECTION'}
                                                            </span>
                                                        ) : null,
                                                        sceneLabelsCount > 0 ? (
                                                            <span
                                                                key="scene-labels"
                                                                data-testid={`zine-scene-labels-pill-${sceneKey}`}
                                                                className="whitespace-nowrap"
                                                            >
                                                                <span className="text-zinc-200 font-semibold tabular-nums">{sceneLabelsCount}</span>{' '}
                                                                {sceneLabelsCount === 1 ? 'LABEL' : 'LABELS'}
                                                            </span>
                                                        ) : null,
                                                    ]}
                                                />
                                                {(() => {
                                                    const flags = getChapterPlaybackFlags(sceneKey);
                                                    if (!flags.existsInQueue) return null;
                                                    const badge = sceneBadgeLabel;
                                                    return (
                                                        <ZineChapterListenButton
                                                            chapterId={sceneKey}
                                                            testId={`zine-chapter-listen-${sceneKey}`}
                                                            ariaLabel={flags.isPlaying ? `Pause ${badge} narration` : `Listen to ${badge}`}
                                                            isPlaying={flags.isPlaying}
                                                            isPaused={flags.isPaused}
                                                            isLoading={flags.isLoading}
                                                            onClick={() => startOrToggleZineChapter(sceneKey)}
                                                        />
                                                    );
                                                })()}
                                                </div>
                                                {bridgeFlankingLabel ? (
                                                    <p
                                                        data-testid={`zine-scene-bridges-subheader-${sceneKey}`}
                                                        className="text-[11px] font-mono tracking-wide text-zinc-400 mb-4 leading-relaxed"
                                                    >
                                                        <span className="uppercase tracking-[0.16em] text-zinc-500 mr-2">BRIDGES</span>
                                                        <span className="text-zinc-300">{bridgeFlankingLabel}</span>
                                                    </p>
                                                ) : sceneSeeds.length > 0 ? (
                                                    <p className="text-[11px] font-mono tracking-wide text-zinc-400 mb-4 leading-relaxed">
                                                        <span className="uppercase tracking-[0.16em] text-zinc-500 mr-2">ROOTS</span>
                                                        <span className="text-zinc-300">{sceneSeeds.join(', ')}</span>
                                                    </p>
                                                ) : null}
                                                <ZineEditorialHeading
                                                    level={isSingleChapterView ? 'h1' : 'h2'}
                                                    sectionKey={sceneKey}
                                                    customTitle={resolveZineChapterCustomTitle(scene)}
                                                    defaultTitle={resolveZineChapterDefaultTitle(scene, idx, scenes, sceneSeeds)}
                                                    maxLength={INPUT_LIMITS.SCENE_NAME}
                                                    isEditingZine={isEditingZine}
                                                    onSaveTitle={onUpdateZineTitle ? (nextTitle) => onUpdateZineTitle(sceneKey, nextTitle) : undefined}
                                                    onRegisterCommit={(fn) => registerZineHeadingCommit(sceneKey, fn)}
                                                />
                                                </div>
                                                <ZineIntroNote
                                                    sectionKey={sceneKey}
                                                    intro={scene.zineIntro}
                                                    isEditingZine={isEditingZine}
                                                    onSaveIntro={onUpdateZineIntro ? (nextIntro) => onUpdateZineIntro(sceneKey, nextIntro) : undefined}
                                                />
                                                {effectiveSceneCopy && (
                                                    <ZineEditorialColumns
                                                        sectionKey={sceneKey}
                                                        markdown={effectiveSceneCopy}
                                                        images={scene.zineImages}
                                                        viewportTier={zineViewportTier}
                                                        isEditingZine={isEditingZine}
                                                        isSmallScreen={isSmallScreen}
                                                        failedUrls={failedZineImageUrls}
                                                        isAutoSeedingSlot0={autoSeedingTargets.has(sceneKey)}
                                                        autoSeededSlotKeys={autoSeededSlotKeys}
                                                        artistNodes={allZineEntityNodes}
                                                        detailsCache={detailsCache}
                                                        priorityArtistNames={sceneSeeds}
                                                        onMarkFailed={handleMarkZineImageFailed}
                                                        onSaveSectionSlot={handleSaveZineImageSlot}
                                                        onSwapSectionSlots={onSwapZineImages}
                                                        markerProseRules={zineMarkerProseRules}
                                                        renderMarkdown={renderZineMarkdown}
                                                    />
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                                )}
                            </div>
                            );
                        })()}
                        {isMagazineViewOpen && scenes.length < 2 && sanitizedRationaleText && (() => {
                            const singleScene = scenes[0];
                            const singleSceneKey = singleScene?.sceneId || singleScene?.id || 'scene-1';
                            const singleSceneCustomTitle = resolveZineChapterCustomTitle(singleScene);
                            const singleSceneCuratedName =
                                typeof singleScene?.curatedSceneName === 'string'
                                    ? singleScene.curatedSceneName.trim()
                                    : '';
                            const hasSingleSceneName = Boolean(singleSceneCustomTitle || singleSceneCuratedName);
                            const rawSingleSeeds = toSeedArtistsArray(singleScene?.curatedSeedArtists || singleScene?.seedArtists);
                            const singleSceneSeeds = (rawSingleSeeds.length > 0
                                ? rawSingleSeeds.map(seed => {
                                    return cleanArtistDisplayName(seed, singleScene?.graphData?.nodes) ||
                                        detailsCache.get(normalizeArtistId(seed))?.details?.artist ||
                                        titleCaseArtistId(stripCountrySlug(seed));
                                })
                                : (allScenesSeedArtists.length > 0 ? allScenesSeedArtists : toSeedArtistsArray(seedArtists))
                            ).filter(Boolean);

                            return (
                            <div
                                data-zine-anchor={`section:${singleSceneKey}`}
                                className={`${LayoutSizes.zineEditorialMax} pt-12 md:pt-16 pb-12 mb-8 print:pt-0 print:pb-4 print:mb-4 border-b border-zinc-800/50 transition-opacity duration-500 ease-in-out opacity-100 px-0`}
                            >
                                <div className="zine-print-section-header">
                                <div className="flex items-start md:items-center justify-between gap-4 mb-5">
                                <HairlineRow
                                    wrap
                                    dividerClassName="border-zinc-700"
                                    className="zine-print-masthead-dateline text-[10px] md:text-[11px] font-mono tracking-[0.16em] uppercase text-zinc-400 animate-in fade-in slide-in-from-bottom-2 duration-700 min-w-0 flex-1 pt-1.5 md:pt-0 print:pt-0"
                                    items={[
                                        <span key="roots" className="whitespace-nowrap">
                                            <span className="text-zinc-200 font-semibold tabular-nums">{seedCount}</span>{' '}
                                            {seedCount === 1 ? 'ROOT' : 'ROOTS'}
                                        </span>,
                                        <span key="artists" className="whitespace-nowrap">
                                            <span className="text-zinc-200 font-semibold tabular-nums">{aiArtistsCount}</span>{' '}
                                            {aiArtistsCount === 1 ? 'ARTIST' : 'ARTISTS'}
                                        </span>,
                                        labelsCount > 0 ? (
                                            <span key="labels" className="whitespace-nowrap">
                                                <span className="text-zinc-200 font-semibold tabular-nums">{labelsCount}</span>{' '}
                                                {labelsCount === 1 ? 'LABEL' : 'LABELS'}
                                            </span>
                                        ) : null,
                                        <span key="deep-cuts" className="whitespace-nowrap">
                                            <span className="text-zinc-200 font-semibold tabular-nums">{deepCutsCount}</span>{' '}
                                            {deepCutsCount === 1 ? 'DEEP CUT' : 'DEEP CUTS'}
                                        </span>,
                                    ]}
                                />
                                {(() => {
                                    const flags = getChapterPlaybackFlags(singleSceneKey);
                                    if (!flags.existsInQueue) return null;
                                    return (
                                        <ZineChapterListenButton
                                            chapterId={singleSceneKey}
                                            testId={`zine-chapter-listen-${singleSceneKey}`}
                                            ariaLabel={flags.isPlaying ? 'Pause Zine narration' : 'Listen to Zine editorial'}
                                            isPlaying={flags.isPlaying}
                                            isPaused={flags.isPaused}
                                            isLoading={flags.isLoading}
                                            onClick={() => startOrToggleZineChapter(singleSceneKey)}
                                        />
                                    );
                                })()}
                                </div>
                                <ZineEditorialHeading
                                    level="h1"
                                    sectionKey="overarching"
                                    customTitle={overarchingZineTitle}
                                    defaultTitle={projectName || (allScenesSeedArtists.length > 0 ? allScenesSeedArtists.join(' / ') : 'Zine')}
                                    maxLength={INPUT_LIMITS.ZINE_TITLE}
                                    isEditingZine={isEditingZine}
                                    onSaveTitle={onUpdateZineTitle ? (nextTitle) => onUpdateZineTitle('overarching', nextTitle) : undefined}
                                    onRegisterCommit={(fn) => registerZineHeadingCommit('overarching', fn)}
                                />
                                </div>
                                <ZineIntroNote
                                    sectionKey="overarching"
                                    intro={overarchingZineIntro}
                                    isEditingZine={isEditingZine}
                                    onSaveIntro={onUpdateZineIntro ? (nextIntro) => onUpdateZineIntro('overarching', nextIntro) : undefined}
                                />
                                <div className="zine-print-section-header">
                                {hasSingleSceneName && (
                                    <>
                                        <HairlineRow
                                            wrap
                                            dividerClassName="border-zinc-700"
                                            className={`zine-print-masthead-dateline text-[10px] md:text-[11px] font-mono tracking-[0.16em] uppercase text-zinc-400 ${singleSceneSeeds.length > 0 ? 'mb-2' : 'mb-4'}`}
                                            items={[
                                                <span key="scene-badge" className="text-zinc-200 font-semibold whitespace-nowrap">
                                                    {formatZineSceneBadgeLabel(singleScene, 0)}
                                                </span>,
                                            ]}
                                        />
                                        {singleSceneSeeds.length > 0 && (
                                            <p className="text-[11px] font-mono tracking-wide text-zinc-400 mb-4 leading-relaxed">
                                                <span className="uppercase tracking-[0.16em] text-zinc-500 mr-2">ROOTS</span>
                                                <span className="text-zinc-300">{singleSceneSeeds.join(', ')}</span>
                                            </p>
                                        )}
                                    </>
                                )}
                                <ZineEditorialHeading
                                    level="h2"
                                    sectionKey={singleSceneKey}
                                    customTitle={singleSceneCustomTitle}
                                    defaultTitle={singleSceneCuratedName}
                                    emptyAddLabel="+ Add Scene Name"
                                    maxLength={INPUT_LIMITS.SCENE_NAME}
                                    isEditingZine={isEditingZine}
                                    onSaveTitle={onUpdateZineTitle ? (nextTitle) => onUpdateZineTitle(singleSceneKey, nextTitle) : undefined}
                                    onRegisterCommit={(fn) => registerZineHeadingCommit(singleSceneKey, fn)}
                                />
                                </div>
                                <ZineIntroNote
                                    sectionKey={singleSceneKey}
                                    intro={singleScene?.zineIntro}
                                    isEditingZine={isEditingZine}
                                    onSaveIntro={onUpdateZineIntro ? (nextIntro) => onUpdateZineIntro(singleSceneKey, nextIntro) : undefined}
                                />
                                <ZineEditorialColumns
                                    sectionKey={singleSceneKey}
                                    markdown={sanitizedRationaleText}
                                    images={singleScene?.zineImages}
                                    viewportTier={zineViewportTier}
                                    isEditingZine={isEditingZine}
                                    isSmallScreen={isSmallScreen}
                                    failedUrls={failedZineImageUrls}
                                    isAutoSeedingSlot0={autoSeedingTargets.has(singleSceneKey)}
                                    autoSeededSlotKeys={autoSeededSlotKeys}
                                    artistNodes={allZineEntityNodes}
                                    detailsCache={detailsCache}
                                    priorityArtistNames={allScenesSeedArtists.length > 0 ? allScenesSeedArtists : toSeedArtistsArray(seedArtists)}
                                    onMarkFailed={handleMarkZineImageFailed}
                                    onSaveSectionSlot={handleSaveZineImageSlot}
                                    onSwapSectionSlots={onSwapZineImages}
                                    markerProseRules={zineMarkerProseRules}
                                    renderMarkdown={renderZineMarkdown}
                                />
                            </div>
                            );
                        })()}
                        {/* 4) DEEP CUT CARDS GRID (Z-INDEX 10) */}
                        {isMagazineViewOpen && filteredAndSortedNodes.length > 0 && (
                            <h2
                                data-testid="zine-print-deep-cuts-heading"
                                className="hidden print:block font-display text-lg font-bold uppercase tracking-[0.2em] border-b-2 border-zinc-900 pb-2 mt-6 mb-4 text-zinc-900"
                            >
                                Deep Cuts: Artist &amp; Label Profiles
                            </h2>
                        )}
                        <div
                            data-testid="deep-cut-cards-container"
                            className={`${renderMode === 'magazine'
                                ? `grid grid-cols-[repeat(auto-fit,minmax(min(100%,400px),1fr))] gap-12 items-start ${LayoutSizes.zineEditorialMax} pt-4 md:pt-6 lg:pt-8 pb-[calc(env(safe-area-inset-bottom)_+_3rem)] transition-opacity duration-300 ease-in-out ${!isMagazineViewOpen || isTransitioning ? 'opacity-0 min-w-[100vw]' : 'opacity-100 w-full'}`
                                : `flex ${isStaticMockup ? 'h-auto' : 'h-full'} w-full transition-[transform,opacity] duration-300 ease-in-out will-change-transform touch-pan-y ${isTransitioning ? 'opacity-0' : 'opacity-100'}`
                                } relative z-10`}
                            style={renderMode === 'panel' ? {
                                transform: `translateX(-${(isGlobalLoading || filteredAndSortedNodes.length === 0 ? 0 : Math.min(viewedIndex, filteredAndSortedNodes.length - 1)) * 100}%)`,
                                overscrollBehaviorX: 'none'
                            } : {}}
                        >
                            {isGlobalLoading && !systemError ? (
                                <div className="absolute inset-0 z-10 flex items-center justify-center text-center p-8 pointer-events-none">
                                    <div className="flex flex-col items-center justify-center gap-6">
                                        <LoadingSpinner
                                            steps={["Waiting for Connections to settle...", "Mapping relationships first...", "Synchronizing nodes..."]}
                                            subtext="Graph mapping takes priority. Details will follow."
                                        />
                                    </div>
                                </div>
                            ) : filteredAndSortedNodes.length === 0 || systemError ? (() => {
                                const hasActiveZineFilter = Boolean(magazineSearchQuery.trim() || isZineScopeFiltered || isZineTypeFiltered);
                                const hasPopulatedProject = activeNodes.length > 0 || Boolean(graphData?.nodes && graphData.nodes.length > 0);
                                const shouldShowEmptyOnboarding = !isMagazineViewOpen && !hasActiveZineFilter && !hasPopulatedProject;
                                return (
                                <div className={renderMode === 'magazine'
                                    ? 'col-span-full flex items-center justify-center text-center py-12 px-8 pointer-events-none'
                                    : 'absolute inset-0 z-10 flex items-center justify-center text-center p-8 pointer-events-none'}>
                                    {!magazineSearchQuery.trim() && !isZineScopeFiltered && !isZineTypeFiltered && (isReconciliationPending || (Boolean(graphData?.nodes && graphData.nodes.length > 0) && seedArtists && seedArtists.length > 0)) && !systemError ? (
                                        <div className="flex flex-col items-center justify-center gap-6">
                                            <LoadingSpinner
                                                steps={DETAIL_THINKING_STEPS}
                                                subtext="Typically takes 20–30 seconds to dig for details."
                                            />
                                        </div>
                                    ) : (
                                        <div className="flex flex-col items-center gap-4">
                                            {shouldShowEmptyOnboarding && <ZceneEmptyState onNavigate={onNavigate} />}
                                            {(magazineSearchQuery || isZineScopeFiltered || isZineTypeFiltered) && (
                                                <div className="flex flex-col items-center gap-3 pointer-events-auto max-w-full">
                                                    <p className="text-zinc-500 text-sm max-w-full break-words">
                                                        {magazineSearchQuery && isZineScopeFiltered
                                                            ? `No results matching "${magazineSearchQuery}" in ${activeScopeLabel}`
                                                            : magazineSearchQuery
                                                                ? `No results matching "${magazineSearchQuery}"`
                                                                : isZineTypeFiltered
                                                                    ? `No ${zineTypeFilter === 'label' ? 'Labels' : 'Artists'} found${isZineScopeFiltered ? ` in ${activeScopeLabel}` : ''}`
                                                                    : activeSceneFilterEntry && activeSceneBridgesTarget
                                                                        ? `All Deep Cuts in ${activeSceneFilterEntry.label} are shared across scenes.`
                                                                        : `No Deep Cuts found in ${activeScopeLabel}`}
                                                    </p>
                                                    <div className="flex items-center flex-wrap justify-center gap-2">
                                                        {magazineSearchQuery && (
                                                            <Button
                                                                type="button"
                                                                variant="secondary"
                                                                size="md"
                                                                iconPosition="left"
                                                                data-testid="zine-empty-clear-search-btn"
                                                                onClick={() => {
                                                                    setMagazineSearchQuery('');
                                                                    setIsMagazineSearchOpen(false);
                                                                }}
                                                            >
                                                                <span className="material-symbols-outlined !text-[16px]">close</span>
                                                                <span>Clear Search</span>
                                                            </Button>
                                                        )}
                                                        {isZineTypeFiltered && (
                                                            <Button
                                                                type="button"
                                                                variant="secondary"
                                                                size="md"
                                                                iconPosition="left"
                                                                data-testid="zine-empty-show-all-types-btn"
                                                                onClick={() => setZineTypeFilter('all')}
                                                            >
                                                                <span className="material-symbols-outlined !text-[16px]">filter_list_off</span>
                                                                <span>Show All Types</span>
                                                            </Button>
                                                        )}
                                                        {!magazineSearchQuery && !isZineTypeFiltered && activeSceneFilterEntry && activeSceneBridgesTarget && (
                                                            <Button
                                                                type="button"
                                                                variant="secondary"
                                                                size="md"
                                                                iconPosition="left"
                                                                data-testid="zine-empty-show-bridges-btn"
                                                                onClick={() => handleSelectZineSceneFilter(activeSceneBridgesTarget)}
                                                            >
                                                                <span className="material-symbols-outlined !text-[16px]">hub</span>
                                                                <span>Show Cross-Scenes</span>
                                                            </Button>
                                                        )}
                                                        {isZineScopeFiltered && (
                                                            <Button
                                                                type="button"
                                                                variant="secondary"
                                                                size="md"
                                                                iconPosition="left"
                                                                data-testid="zine-empty-show-all-scenes-btn"
                                                                onClick={() => handleSelectZineSceneFilter('all')}
                                                            >
                                                                <span className="material-symbols-outlined !text-[16px]">layers</span>
                                                                <span>Show All Scenes</span>
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                                );
                            })() : (
                                (() => {
                                    const pinnedArray = Array.from(pinnedNodes);
                                    const clampedViewedIndex = filteredAndSortedNodes.length === 0 ? 0 : Math.min(viewedIndex, filteredAndSortedNodes.length - 1);
                                    const isPanelMode = renderMode === 'panel' && !isMagazineViewOpen;
                                    const hasActiveDeepWebSession = Boolean(deepWebSessionIdRef.current);

                                    return filteredAndSortedNodes.map((node, idx) => {
                                        const nodeCanonId = stripSceneNamespace(node.canonicalId || node.id);
                                        const shouldMountCard = !isPanelMode ||
                                            Math.abs(idx - clampedViewedIndex) <= 1 ||
                                            idx === selectedIndex ||
                                            idx === activeAudioCardIndex;

                                        if (!shouldMountCard) {
                                            return (
                                                <div
                                                    key={node.id}
                                                    id={`magazine-card-${node.id}`}
                                                    data-node-id={node.id}
                                                    data-canonical-id={nodeCanonId}
                                                    data-panel-placeholder="true"
                                                    className={`w-full ${isStaticMockup ? 'h-auto' : 'h-full'} flex-shrink-0 overflow-hidden`}
                                                />
                                            );
                                        }

                                        const details = detailsCache.get(node.id) || detailsCache.get(node.id.toLowerCase()) || detailsCache.get(normalizeArtistId(node.id)) || null;
                                        const isRichData = details && details.imageUrl && details.summary.length > 200;
                                        const selectedCanonId = selectedNode ? stripSceneNamespace(selectedNode.canonicalId || selectedNode.id) : null;
                                        const isHero = isMagazineViewOpen && (
                                            (selectedCanonId && nodeCanonId.toLowerCase() === selectedCanonId.toLowerCase()) ||
                                            (isRichData && node.type === 'artist')
                                        );
                                        const pinSequenceIndex = pinnedArray.findIndex((id: any) => typeof id === 'string' && id.toLowerCase() === node.id.toLowerCase());
                                        const pinSequence = pinSequenceIndex !== -1 ? pinSequenceIndex + 1 : undefined;
                                        const cardNoteKey = normalizeEntityNoteKey(nodeCanonId);
                                        const cardEntityNote = entityNotes?.[cardNoteKey] || '';

                                        return (
                                            <div
                                                key={node.id}
                                                id={`magazine-card-${node.id}`}
                                                data-node-id={node.id}
                                                data-canonical-id={nodeCanonId}
                                                data-zine-anchor={`card:${node.id}`}
                                                className={`${renderMode === 'magazine'
                                                    ? 'relative inline-block w-full max-w-2xl text-left zine-print-card'
                                                    : `w-full ${isStaticMockup ? 'h-auto' : 'h-full'} flex-shrink-0 overflow-hidden`}`}
                                            >
                                                <NodeDetailsCard
                                                    node={node}
                                                    details={details}
                                                    isLoading={loadingNodeIds.has(node.id) || jitLoadingIds.has(normalizeArtistId(node.id))}
                                                    isGlobalLoading={isGlobalLoading}
                                                    graphData={graphData}
                                                    libraryArtists={libraryArtists}
                                                    seedArtists={allScenesSeedArtists}
                                                    onAddArtist={onAddArtist}
                                                    isSmallScreen={isSmallScreen}
                                                    onTogglePinById={onTogglePinNode}
                                                    onReorderPinById={onReorderPinNode}
                                                    totalPinnedCount={pinnedArray.length}
                                                    isPinned={pinnedNodes.has(node.id) || pinnedNodes.has(node.id.toLowerCase())}
                                                    pinSequence={pinSequence}
                                                    onNodeClick={onNodeClick}
                                                    onNavigate={onNavigate}
                                                    chatHistory={chatHistories.get(node.id) ?? EMPTY_CHAT_HISTORY}
                                                    onSendMessageById={handleSendMessageById}
                                                    isChatLoading={chatLoadingMap.get(node.id) || false}
                                                    chatMode={getChatMode(node.id)}
                                                    onChatModeChangeById={handleChatModeChangeById}
                                                    liveMessageCount={liveMessageCount}
                                                    hasActiveDeepWebSession={hasActiveDeepWebSession}
                                                    onDeleteMessageById={handleDeleteMessage}
                                                    onClearChatById={handleClearChat}
                                                    isFullScreenMode={isMagazineViewOpen}
                                                    isHero={isHero}
                                                    onAddToStack={onAddToStack}
                                                    onToggleMagazineView={handleToggleMagazineView}
                                                    searchQuery={isMagazineViewOpen ? magazineSearchQuery : undefined}
                                                    isGuest={isGuest}
                                                    user={user}
                                                    onAuthRequest={onAuthRequest}
                                                    userTaste={userTaste}
                                                    isAdmin={isAdmin}

                                                    onUpdateTasteProfile={onUpdateTasteProfile}
                                                    onShowToast={onShowToast}
                                                    onOpenTasteModal={onOpenTasteModal}
                                                    isActive={node.id === viewedNode?.id}
                                                    onStashArtist={onStashArtist}
                                                    onOpenStackDrawer={onOpenStackDrawer}
                                                    scenes={scenes}
                                                    detailsCache={detailsCache}
                                                    activeSceneId={activeSceneId}
                                                    crossSceneLinks={crossSceneLinks}
                                                    overarchingRationale={overarchingRationale}
                                                    selectedGravityRootId={!isStaticMockup ? (effectiveGravityRootOverrides[normalizeGravityEntityId(node.canonicalId || node.id)] ?? null) : undefined}
                                                    onSelectGravityRootByArtist={!isStaticMockup ? handleSelectArtistGravityRoot : undefined}
                                                    isStaticMockup={isStaticMockup}
                                                    nodeByIdMap={nodeByIdMap}
                                                    libraryArtistSet={sharedLibraryArtistSet}
                                                    artistGraphNodes={artistGraphNodes}
                                                    gravityTargetRootsCache={gravityTargetRootsCache}
                                                    dimmedSceneIds={dimmedSceneIds}
                                                    dimmedDuplicateNodeIds={dimmedDuplicateNodeIds}
                                                    activeFilters={activeFilters}
                                                    isEditingZine={isMagazineViewOpen ? isEditingZine : false}
                                                    zineSpotlightMarkerId={isMagazineViewOpen ? effectiveZineSpotlightMarkerId : null}
                                                    boardSharedMembersIndex={boardSharedMembersIndex}
                                                    onSwapArtistArtwork={onSwapArtistArtwork}
                                                    entityNote={cardEntityNote}
                                                    isStickyNoteOpen={activeStickyNote?.nodeKey === cardNoteKey}
                                                    stickyNoteAnchor={activeStickyNote?.nodeKey === cardNoteKey ? activeStickyNote.anchor : 'icon'}
                                                    onToggleStickyNote={(anchor = 'icon') => handleToggleStickyNoteForNode(cardNoteKey, anchor)}
                                                    onCloseStickyNote={() => setActiveStickyNote((prev) => (prev?.nodeKey === cardNoteKey ? null : prev))}
                                                    onSaveEntityNote={(nextText, nextColor) =>
                                                        nextColor && nextColor !== DEFAULT_STICKY_NOTE_COLOR
                                                            ? onSaveEntityNote?.(cardNoteKey, nextText, nextColor)
                                                            : onSaveEntityNote?.(cardNoteKey, nextText)
                                                    }
                                                />
                                            </div>
                                        );
                                    })
                                })()
                            )}
                        </div>
                        </MarkerAnnotationSurface>
                        {isMagazineViewOpen && (
                            <MarkerInkPopover
                                anchorEl={zineInkPopoverState?.anchorEl ?? null}
                                markers={zineInkPopoverState?.markers ?? []}
                                spotlightMarkerId={effectiveZineSpotlightMarkerId}
                                onSelectMarker={handleZineSelectMarker}
                                onClearSolo={handleZineClearSolo}
                                onClosePopover={handleZineClosePopover}
                            />
                        )}
                        {!isMagazineViewOpen && error && activeNodes.length === 0 && (
                            <div className="absolute inset-0 flex items-center justify-center p-8 text-center bg-zinc-900/50 backdrop-blur-sm z-50">
                                <p className="text-red-400 text-sm">{error}</p>
                            </div>
                        )}

                        {!isStaticMockup && !isMagazineViewOpen && isProfileGenuinelyDisplayed && (
                            <div className={`absolute ${isSmallScreen ? 'bottom-[calc(env(safe-area-inset-bottom)+5.5rem+var(--zcene-audio-pill-offset,0px))] transition-[bottom] duration-200' : 'bottom-6'} left-0 right-0 flex justify-center pointer-events-none z-50`}>
                                <Button
                                    ref={zineBtnRef}
                                    data-testid="details-floating-zine-btn"
                                    variant="primary"
                                    size="toolbar"
                                    iconPosition="left"
                                    onClick={() => {
                                        setHasSeenMagazineView(true);
                                        onMagazineViewToggle(true);
                                    }}
                                    className="pointer-events-auto shadow-2xl active:scale-95 relative before:absolute before:inset-[-4px] before:content-['']"
                                >
                                    <span className="material-symbols-outlined !text-[18px]">auto_stories</span>
                                    <span>Zine</span>
                                </Button>
                            </div>
                        )}

                    </div>
                    {isMagazineViewOpen && typeof document !== 'undefined' && createPortal(
                        <div className={`fixed bottom-8 left-0 right-0 z-[1050] ${LayoutSizes.shellRailX} pointer-events-none flex items-center justify-between print:hidden`}>
                            <div className="w-12 md:w-16"></div>

                            {isSmallScreen && (
                                <Button
                                    variant="primary"
                                    size="toolbar"
                                    iconPosition="left"
                                    onClick={() => onMagazineViewToggle(false)}
                                    className="pointer-events-auto shadow-2xl active:scale-95 relative before:absolute before:inset-[-4px] before:content-['']"
                                >
                                    <span className="material-symbols-outlined !text-[18px]">close</span>
                                    <span>Close</span>
                                </Button>
                            )}
                            {!isSmallScreen && <div className="w-12 md:w-16"></div>}

                            <button
                                type="button"
                                onClick={scrollToTop}
                                className={`w-12 md:w-16 flex flex-col items-center gap-1 text-zinc-500 hover:text-zinc-300 transition-all duration-300 cursor-pointer pointer-events-auto bg-transparent border-0 p-0 outline-none focus:outline-none ${showScrollTop ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'}`}
                                aria-label="Scroll to top"
                            >
                                <span className="material-symbols-outlined !text-[20px] pointer-events-none">expand_less</span>
                                <span className="text-[9px] font-bold uppercase tracking-[0.3em] ml-[0.3em] pointer-events-none">Top</span>
                            </button>
                        </div>,
                        document.body
                    )}
                </div>
            )}

            {pendingChatMessage && createPortal(
                <TokenConfirmationDialog
                    isOpen={true}
                    onClose={() => {
                        setPendingChatMessage(null);
                        setDeepWebUnlockError(null);
                    }}
                    onConfirm={async () => {
                        const target = pendingChatMessage;
                        if (!target) return;
                        setDeepWebUnlockError(null);
                        try {
                            const unlockCallable = httpsCallable(functions, 'unlockDeepWebSessionCallable');
                            const currentNode = activeNodes.find(n => n.id.toLowerCase() === target.nodeId.toLowerCase());
                            const res = await unlockCallable({
                                projectId: projectId || undefined,
                                nodeId: target.nodeId,
                                nodeName: currentNode?.label || cleanArtistDisplayName(target.nodeId, graphData.nodes) || target.nodeId,
                                projectName: projectName || undefined,
                            });
                            const data = res?.data as { sessionId?: string; remainingMessages?: number } | undefined;
                            const mintedSessionId = data?.sessionId || undefined;
                            const remaining = typeof data?.remainingMessages === 'number'
                                ? Math.max(0, Math.min(3, Math.floor(data.remainingMessages)))
                                : 3;
                            deepWebSessionIdRef.current = mintedSessionId || null;
                            const used = Math.max(0, 3 - remaining);
                            setLiveMessageCount(used);
                            if (mintedSessionId) {
                                onUpdateDeepWebSession?.({ sessionId: mintedSessionId, remainingMessages: remaining });
                            }
                            setPendingChatMessage(null);
                            handleSendMessage(target.nodeId, target.message, true, mintedSessionId);
                        } catch (err: any) {
                            console.error('[DetailsPanel] Failed to unlock Deep Web session:', err);
                            setDeepWebUnlockError(
                                err?.message?.includes('INSUFFICIENT_TOKENS')
                                    ? 'Insufficient tokens to unlock Deep Web. Please top up and try again.'
                                    : err?.message || 'Unable to unlock Deep Web session. Please try again.'
                            );
                        }
                    }}
                    type="live_chat_search"
                    tokenCost={TOKEN_PRICING.DEEP_WEB_CONSULT}
                    tokenBalance={tokenBalance}
                    isAdmin={isAdmin}
                    error={deepWebUnlockError}
                    cachedArtists={[]}
                    missingArtists={[]}
                />,
                document.body
            )}

        </div>
    );
};

export const DetailsPanel = React.memo(DetailsPanelInner);