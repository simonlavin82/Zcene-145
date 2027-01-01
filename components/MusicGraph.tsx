
import React, { useEffect, useLayoutEffect, useRef, useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import * as d3 from 'd3';
import { Loader2 } from 'lucide-react';
import { GraphData, Node, Link, GraphSettings, NodeDetails, CanvasNodeRef, ProjectScene, CrossSceneLink } from '../types';
import { LegendSymbol } from './Icons';
import { CanvasControlStyles, CanvasControlActiveStyles, CanvasSceneJumpSelectedStyles, InputSizes, Button, LegendPillTokens, LegendCompoundPill } from './ui/Primitives';
import { SnippetGravityRow, SnippetGravityStrip, computeSnippetGravityRows } from './GravityReadout';
import { AudioPreviewPlayer } from './AudioPreviewPlayer';
import { resolveHeroPreviewTarget } from '../services/itunesPreviewService';
import { zceneCategoricalPalette, zceneFallbackColor, nodeTypeColorMap } from '../utils/formatters';
import { normalizeArtistId, normalizeLabelId, isNodeInSeedList, cleanLabelDisplayName, stripCountrySlug } from '../services/artistCacheService';
import { isDisallowedArtistImageHost } from '../services/cacheQualification';
import { sanitizeDirectionalLinkContext, resolveFallbackRelationContext } from '../shared/linkContext';
import { extractCountrySlug } from '../shared/isoCountries';
import { isCityOriginNode, parseCanonicalOrigin } from '../shared/originNormalization';
import { normalizeGenreId, formatGenreDisplayLabel, stripEmDashes, isPreRecordingClassicalComposer } from '../shared/genreNormalization';
import { getSceneCenterOffset, stripSceneNamespace, normalizeCanonicalEntityId, resolveSceneNodeOverlaps, resolveCrossSceneTargetName, SCENE_HORIZONTAL_STRIDE, SCENE_TERRITORY_MAX_DX, SCENE_TERRITORY_MAX_DY, computeSceneDuplicateNodeMap, computeLiveSceneDuplicateState, getSceneDisplayName, areDuplicateArtistNodes } from '../shared/multiSceneUtils';
import { INPUT_LIMITS } from '../shared/inputLimits';

type FilterKeys = 'genre' | 'label' | 'country' | 'founded' | 'seed' | 'recommended';

export const DESKTOP_TOOLTIP_NODE_GAP = 36;

export interface DesktopTooltipPositionParams {
    nodeScreenX: number;
    nodeScreenY: number;
    tooltipHeight?: number;
    tooltipWidth?: number;
    nodeRadius?: number;
    margin?: number;
    nodeGap?: number;
    viewportWidth?: number;
    viewportHeight?: number;
    minTop?: number;
    minLeft?: number;
    maxRight?: number;
    maxBottom?: number;
}

export interface DesktopTooltipBounds {
    minTop: number;
    minLeft?: number;
    maxRight?: number;
    maxBottom?: number;
}

export function resolveDesktopTooltipBounds(
    rect: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width' | 'height'> | null | undefined,
    isCompactMode: boolean,
    viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200,
    viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800
): DesktopTooltipBounds {
    if (!rect || rect.width <= 0 || rect.height <= 0) {
        return { minTop: 72 };
    }
    return {
        minTop: Math.max(72, Math.round(rect.top + (isCompactMode ? 16 : 68))),
        minLeft: Math.max(16, Math.round(rect.left + 16)),
        maxRight: Math.min(viewportWidth - 16, Math.round(rect.right - 16)),
        maxBottom: Math.min(viewportHeight - 16, Math.round(rect.bottom - 16)),
    };
}

export function computeDesktopTooltipPosition({
    nodeScreenX,
    nodeScreenY,
    tooltipHeight = 380,
    tooltipWidth = 320,
    nodeRadius = 35,
    margin = 16,
    nodeGap,
    viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1200,
    viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800,
    minTop = 72,
    minLeft,
    maxRight,
    maxBottom,
}: DesktopTooltipPositionParams): { left: number; top: number; isFlipped: boolean } {
    const effectiveGap = nodeGap ?? margin;
    const leftFloor = minLeft ?? margin;
    const viewportRightEdge = viewportWidth - margin;
    const preferredRightEdge = maxRight !== undefined ? Math.min(viewportRightEdge, maxRight) : viewportRightEdge;
    const bottomEdge = maxBottom !== undefined ? Math.min(viewportHeight - margin, maxBottom) : viewportHeight - margin;

    const defaultLeft = nodeScreenX + nodeRadius + effectiveGap;
    const flippedLeft = nodeScreenX - nodeRadius - effectiveGap - tooltipWidth;

    let left: number;
    let isFlipped: boolean;
    if (defaultLeft + tooltipWidth <= preferredRightEdge) {
        isFlipped = false;
        left = Math.max(leftFloor, defaultLeft);
    } else if (flippedLeft >= leftFloor) {
        isFlipped = true;
        left = flippedLeft;
    } else if (defaultLeft + tooltipWidth <= viewportRightEdge) {
        // Narrow 3-column canvas fallback: keep card to the right without overlapping the clicked node
        isFlipped = false;
        left = defaultLeft;
    } else {
        isFlipped = true;
        const clampedLeft = Math.max(margin, Math.min(flippedLeft, viewportRightEdge - tooltipWidth));
        const overlapsNodeHorizontally = clampedLeft < nodeScreenX + nodeRadius && clampedLeft + tooltipWidth > nodeScreenX - nodeRadius;
        if (overlapsNodeHorizontally) {
            const belowTop = nodeScreenY + nodeRadius + effectiveGap;
            const aboveTop = nodeScreenY - nodeRadius - effectiveGap - tooltipHeight;
            const belowFits = belowTop + tooltipHeight <= bottomEdge;
            const aboveFits = aboveTop >= minTop;
            if (belowFits || aboveFits) {
                const spaceBelow = bottomEdge - belowTop;
                const spaceAbove = (nodeScreenY - nodeRadius - effectiveGap) - minTop;
                const useBelow = belowFits && (!aboveFits || spaceBelow >= spaceAbove);
                const verticalTop = useBelow ? belowTop : aboveTop;
                const centeredLeft = Math.max(margin, Math.min(nodeScreenX - tooltipWidth / 2, viewportRightEdge - tooltipWidth));
                return { left: centeredLeft, top: verticalTop, isFlipped: false };
            }
        }
        left = clampedLeft;
    }

    // Vertically center relative to nodeScreenY, clamped between minTop and canvas/viewport bottom
    const targetTop = nodeScreenY - tooltipHeight / 2;
    const maxTop = Math.max(minTop, bottomEdge - tooltipHeight);
    const top = Math.max(minTop, Math.min(targetTop, maxTop));

    return { left, top, isFlipped };
}

export interface MobileSnippetObstructionPanInput {
    nodeScreenY: number;
    snippetBottom: number;
    bottomNavTop: number;
    currentTx: number;
    currentTy: number;
    currentK: number;
    topBuffer?: number;
    bottomBuffer?: number;
}

export interface MobileSnippetObstructionPanResult {
    nextTx: number;
    nextTy: number;
    nextK: number;
    deltaY: number;
}

export function computeMobileSnippetObstructionPan(
    input: MobileSnippetObstructionPanInput
): MobileSnippetObstructionPanResult | null {
    const {
        nodeScreenY,
        snippetBottom,
        bottomNavTop,
        currentTx,
        currentTy,
        currentK,
        topBuffer = 40,
        bottomBuffer = 44,
    } = input;
    if (
        !Number.isFinite(nodeScreenY) ||
        !Number.isFinite(snippetBottom) ||
        !Number.isFinite(bottomNavTop) ||
        !Number.isFinite(currentTx) ||
        !Number.isFinite(currentTy) ||
        !Number.isFinite(currentK) ||
        bottomNavTop <= snippetBottom
    ) {
        return null;
    }

    const safeTop = snippetBottom + topBuffer;
    const safeBottom = bottomNavTop - bottomBuffer;

    // Already cleanly visible in the open window: do not move the camera
    if (safeTop <= safeBottom && nodeScreenY >= safeTop && nodeScreenY <= safeBottom) {
        return null;
    }

    const openMidY = (snippetBottom + bottomNavTop) / 2;
    let targetY: number;
    if (safeTop > safeBottom) {
        // Tight window: center vertically between snippet bottom and bottom nav bar
        targetY = openMidY;
    } else if (nodeScreenY < safeTop) {
        // Obstructed by top snippet: pan down just enough to sit comfortably below snippet
        targetY = Math.min(safeBottom, Math.min(safeTop + 16, Math.max(safeTop, openMidY)));
    } else {
        // Obstructed by bottom nav bar: pan up just enough to sit comfortably above nav bar
        targetY = Math.max(safeTop, Math.max(safeBottom - 16, Math.min(safeBottom, openMidY)));
    }

    const deltaY = targetY - nodeScreenY;
    if (Math.abs(deltaY) < 2) return null;

    return {
        nextTx: currentTx,
        nextTy: currentTy + deltaY,
        nextK: currentK,
        deltaY,
    };
}

export const ZOOM_IN_STEP_MULTIPLIER = 1.5;
export const ZOOM_OUT_STEP_MULTIPLIER = 0.75;
export const SCENE_FOCUS_ZOOM_MULTIPLIER_DESKTOP = 1.25;
export const SCENE_FOCUS_ZOOM_MULTIPLIER_MOBILE = 2.25;
export const SCENE_FOCUS_MOBILE_VERTICAL_CAP = 1.25;
export const SCENE_FOCUS_MAX_SCALE_DESKTOP = 1.05;
export const SCENE_FOCUS_MAX_SCALE_MOBILE = 0.82;

export interface NodesVisualBounds {
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    validCount: number;
}

const getNodeFramingLabel = (node: Node): string => {
    const canonRaw = stripSceneNamespace(String(node.canonicalId || node.id || ''));
    if (node.type === 'label') {
        return cleanLabelDisplayName(node.label || canonRaw);
    }
    if (node.type === 'genre') {
        return formatGenreDisplayLabel(node.label || canonRaw);
    }
    if (node.label && typeof node.label === 'string' && node.label.trim()) {
        return node.label.trim();
    }
    return canonRaw
        .replace(/-/g, ' ')
        .replace(/\b\w/g, c => c.toUpperCase());
};

/**
 * Computes world-space visual bounding box across valid positioned nodes, expanding
 * each node center by its rendered icon halo and text label extents so auto-fit
 * never clips outer labels against viewport edges or HUD controls.
 */
export function computeNodesVisualBounds(nodes: Node[]): NodesVisualBounds {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let validCount = 0;

    for (const n of nodes) {
        if (n.x !== undefined && n.y !== undefined && !isNaN(n.x) && !isNaN(n.y)) {
            const label = getNodeFramingLabel(n);
            const hx = Math.max(20, Math.min(64, label.length * 3.0 + 8));
            const hyTop = 20;
            const hyBottom = 32;
            if (n.x - hx < minX) minX = n.x - hx;
            if (n.x + hx > maxX) maxX = n.x + hx;
            if (n.y - hyTop < minY) minY = n.y - hyTop;
            if (n.y + hyBottom > maxY) maxY = n.y + hyBottom;
            validCount++;
        }
    }

    return { minX, maxX, minY, maxY, validCount };
}

export const ATLAS_LABEL_WORLD_CLEARANCE = 28;
export const ATLAS_LABEL_SCREEN_LIFT = 10;
export const ATLAS_LABEL_FIT_TOP_PADDING = 36;
export const ATLAS_LABEL_FULL_VISIBLE_RATIO = 0.56;
export const ATLAS_LABEL_FADE_OUT_RATIO = 0.78;
export const ATLAS_LABEL_BADGE_ONLY_THRESHOLD_PX = 64;
export const ATLAS_LABEL_COMPACT_THRESHOLD_PX = 96;
export const ATLAS_LABEL_MAX_WIDTH_PX = 210;
export const ATLAS_LABEL_NEIGHBOR_GUTTER_PX = 14;

export interface AtlasSceneItemInput {
    scene: Partial<ProjectScene> | null | undefined;
    sceneKey: string;
}

export interface AtlasSceneAnchor {
    sceneKey: string;
    anchorWorldX: number;
    anchorWorldY: number;
    width: number;
    height: number;
    neighborWorldGap: number;
}

export function resolveAtlasSceneLabel(
    scene: Partial<ProjectScene> | null | undefined,
    stopNumber: number
): string {
    const custom = typeof scene?.customName === 'string' ? scene.customName.trim() : '';
    if (custom) return custom;
    const curated = typeof scene?.curatedSceneName === 'string' ? scene.curatedSceneName.trim() : '';
    if (curated) return curated;
    const title = typeof scene?.title === 'string' ? scene.title.trim() : '';
    if (title) return title;
    return `Scene ${stopNumber}`;
}

export function computeAtlasLabelOpacity(k: number, referenceFocusK: number): number {
    if (!Number.isFinite(k) || !Number.isFinite(referenceFocusK) || k <= 0 || referenceFocusK <= 0) {
        return 0;
    }
    const ratio = k / referenceFocusK;
    if (ratio <= ATLAS_LABEL_FULL_VISIBLE_RATIO) return 1;
    if (ratio >= ATLAS_LABEL_FADE_OUT_RATIO) return 0;
    const t = (ratio - ATLAS_LABEL_FULL_VISIBLE_RATIO) / (ATLAS_LABEL_FADE_OUT_RATIO - ATLAS_LABEL_FULL_VISIBLE_RATIO);
    return Math.max(0, Math.min(1, 1 - (3 * t * t - 2 * t * t * t)));
}

export function computeAtlasLabelLayout(
    neighborWorldGap: number,
    k: number
): { maxWidth: number; compact: boolean; badgeOnly: boolean } {
    const rawAvailable = Math.floor(Math.max(0, neighborWorldGap) * Math.max(0, k) - ATLAS_LABEL_NEIGHBOR_GUTTER_PX);
    if (rawAvailable < ATLAS_LABEL_BADGE_ONLY_THRESHOLD_PX) {
        return { maxWidth: 28, compact: true, badgeOnly: true };
    }
    if (rawAvailable < ATLAS_LABEL_COMPACT_THRESHOLD_PX) {
        return { maxWidth: rawAvailable, compact: true, badgeOnly: false };
    }
    return {
        maxWidth: Math.min(ATLAS_LABEL_MAX_WIDTH_PX, rawAvailable),
        compact: false,
        badgeOnly: false,
    };
}

export function shouldSuppressAtlasLabels(params: {
    curatedScenesCount: number;
    isMagazineViewOpen?: boolean;
    hoveredNodeId?: string | null;
    hasHoveredLink?: boolean;
    hasPinnedLens?: boolean;
    searchQuery?: string;
    isSmallScreen?: boolean;
    hasMobileBannerOpen?: boolean;
}): boolean {
    if (params.curatedScenesCount < 1) return true;
    if (params.isMagazineViewOpen) return true;
    if (params.hoveredNodeId) return true;
    if (params.hasHoveredLink) return true;
    if (params.hasPinnedLens) return true;
    if (params.searchQuery && params.searchQuery.trim().length > 0) return true;
    if (params.isSmallScreen && params.hasMobileBannerOpen) return true;
    return false;
}

export function computeAtlasSceneAnchors(
    curatedSceneItems: AtlasSceneItemInput[],
    nodes: Node[]
): Map<string, AtlasSceneAnchor> {
    const rawList: Array<{
        sceneKey: string;
        anchorWorldX: number;
        anchorWorldY: number;
        width: number;
        height: number;
    }> = [];

    curatedSceneItems.forEach((item, idx) => {
        const match = item.sceneKey.match(/^scene-(\d+)$/i);
        const logicalIdx =
            typeof item.scene?.sceneIndex === 'number' && Number.isFinite(item.scene.sceneIndex)
                ? item.scene.sceneIndex
                : match
                    ? parseInt(match[1], 10) - 1
                    : idx;
        const clusterNodes = nodes.filter((n) => {
            if (n.sceneId && n.sceneId === item.sceneKey) return true;
            if (n.id && n.id.startsWith(`${item.sceneKey}::`)) return true;
            if (logicalIdx >= 0 && n.sceneIndex === logicalIdx) return true;
            if (logicalIdx === 0 && !n.sceneId && n.sceneIndex === undefined && !String(n.id || '').includes('::')) return true;
            return false;
        });
        const bounds = computeNodesVisualBounds(clusterNodes);
        if (bounds.validCount > 0) {
            rawList.push({
                sceneKey: item.sceneKey,
                anchorWorldX: (bounds.minX + bounds.maxX) / 2,
                anchorWorldY: bounds.minY - ATLAS_LABEL_WORLD_CLEARANCE,
                width: Math.max(300, bounds.maxX - bounds.minX),
                height: Math.max(300, bounds.maxY - bounds.minY),
            });
        } else {
            const center = getSceneCenterOffset(logicalIdx >= 0 ? logicalIdx : idx);
            rawList.push({
                sceneKey: item.sceneKey,
                anchorWorldX: center.x,
                anchorWorldY: center.y - 350 - ATLAS_LABEL_WORLD_CLEARANCE,
                width: 900,
                height: 800,
            });
        }
    });

    const sortedByX = [...rawList].sort((a, b) => a.anchorWorldX - b.anchorWorldX);
    const gapByKey = new Map<string, number>();
    for (let i = 0; i < sortedByX.length; i++) {
        const cur = sortedByX[i];
        let minGap = Infinity;
        if (i > 0) {
            minGap = Math.min(minGap, Math.abs(cur.anchorWorldX - sortedByX[i - 1].anchorWorldX));
        }
        if (i < sortedByX.length - 1) {
            minGap = Math.min(minGap, Math.abs(sortedByX[i + 1].anchorWorldX - cur.anchorWorldX));
        }
        gapByKey.set(cur.sceneKey, Number.isFinite(minGap) && minGap >= 200 ? minGap : SCENE_HORIZONTAL_STRIDE);
    }

    const result = new Map<string, AtlasSceneAnchor>();
    for (const entry of rawList) {
        result.set(entry.sceneKey, {
            ...entry,
            neighborWorldGap: gapByKey.get(entry.sceneKey) ?? SCENE_HORIZONTAL_STRIDE,
        });
    }
    return result;
}

export const DESKTOP_LEGEND_DEFAULT_HEIGHT = 74;
export const DESKTOP_LEGEND_CLEARANCE_GAP = 20;
export const DESKTOP_LEGEND_NEIGHBOR_HEADROOM = 72;

export interface DesktopSafeCameraBand {
    safeTop: number;
    safeBottom: number;
    safeLeft: number;
    safeRight: number;
    centerX: number;
    centerY: number;
    topPanThreshold: number;
    isLegendActive: boolean;
}

export function computeDesktopSafeCameraBand({
    viewportWidth,
    viewportHeight,
    isSmallScreen,
    isCompactMode,
    liveLegendBottomInCanvas = 0,
}: {
    viewportWidth: number;
    viewportHeight: number;
    isSmallScreen: boolean;
    isCompactMode: boolean;
    liveLegendBottomInCanvas?: number;
}): DesktopSafeCameraBand {
    if (isSmallScreen || isCompactMode) {
        return {
            safeTop: 80,
            safeBottom: 80,
            safeLeft: 80,
            safeRight: 80,
            centerX: viewportWidth / 2,
            centerY: viewportHeight / 2,
            topPanThreshold: 80,
            isLegendActive: false,
        };
    }
    const legendBottom = liveLegendBottomInCanvas > 0 ? liveLegendBottomInCanvas : DESKTOP_LEGEND_DEFAULT_HEIGHT;
    const safeTop = Math.min(
        Math.round(viewportHeight * 0.45),
        Math.max(92, Math.round(legendBottom + DESKTOP_LEGEND_CLEARANCE_GAP))
    );
    const safeBottom = 32;
    const safeLeft = 52;
    const safeRight = 76;
    const availableWidth = Math.max(50, viewportWidth - safeLeft - safeRight);
    const availableHeight = Math.max(50, viewportHeight - safeTop - safeBottom);
    const centerX = safeLeft + availableWidth / 2;
    const centerY = safeTop + availableHeight / 2;
    const topPanThreshold = Math.min(
        safeTop + DESKTOP_LEGEND_NEIGHBOR_HEADROOM,
        Math.round(centerY - 24)
    );
    return {
        safeTop,
        safeBottom,
        safeLeft,
        safeRight,
        centerX,
        centerY,
        topPanThreshold,
        isLegendActive: true,
    };
}

export interface CameraFramingParams {
    viewportWidth: number;
    viewportHeight: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    isSmallScreen: boolean;
    isCompactMode: boolean;
    hasLeftMobileRail?: boolean;
    mode: 'fit' | 'focus';
    focusCenterX?: number;
    focusCenterY?: number;
    topObstructionHeight?: number;
    extraTopScreenPadding?: number;
}

export interface CameraFramingResult {
    k: number;
    tx: number;
    ty: number;
}

/**
 * Computes D3 zoom scale and translation with asymmetric HUD-aware chrome insets:
 * - Desktop wide (!isSmallScreen && !isCompactMode): clears 74px top legend bar, 60px right search/zoom rail, and 32px bottom margin (-12px X / +30px Y center).
 * - Desktop compact (!isSmallScreen && isCompactMode): clears 60px right search/zoom rail with top legend collapsed (-12px X / 0px Y center).
 * - Mobile (isSmallScreen): clears 52px right zoom/search rail and 60px floating bottom nav bar (-16px X / -28px Y center).
 * Applies 1.25x reading framing (maxScale 1.05) on desktop and 2.25x (capped by scaleY * 1.25 and maxScale 0.82) centered on
 * focusCenterX/focusCenterY (the active scene's root artist) on mobile in 'focus' mode, while 'fit' remains true 1.0x full-board overview.
 */
export function computeCameraFraming({
    viewportWidth,
    viewportHeight,
    minX,
    maxX,
    minY,
    maxY,
    isSmallScreen,
    isCompactMode,
    hasLeftMobileRail = false,
    mode,
    focusCenterX,
    focusCenterY,
    topObstructionHeight,
    extraTopScreenPadding,
}: CameraFramingParams): CameraFramingResult {
    const rawWidth = maxX - minX;
    const rawHeight = maxY - minY;
    const contentWidth = mode === 'focus' ? Math.max(300, rawWidth) : (rawWidth || 1);
    const contentHeight = mode === 'focus' ? Math.max(300, rawHeight) : (rawHeight || 1);
    const cx = mode === 'focus' && typeof focusCenterX === 'number' && Number.isFinite(focusCenterX)
        ? focusCenterX
        : (minX + maxX) / 2;
    const cy = mode === 'focus' && typeof focusCenterY === 'number' && Number.isFinite(focusCenterY)
        ? focusCenterY
        : (minY + maxY) / 2;

    const hasDesktopTopObstruction =
        !isSmallScreen &&
        !isCompactMode &&
        typeof topObstructionHeight === 'number' &&
        topObstructionHeight > 0;
    const paddingLeft = isSmallScreen ? (hasLeftMobileRail ? 56 : 28) : (isCompactMode ? 44 : 52);
    const paddingRight = isSmallScreen ? 60 : (isCompactMode ? 68 : 76);
    const basePaddingTop = hasDesktopTopObstruction
        ? Math.min(Math.round(viewportHeight * 0.45), Math.max(92, Math.round(topObstructionHeight + DESKTOP_LEGEND_CLEARANCE_GAP)))
        : (isSmallScreen ? 28 : (isCompactMode ? 44 : 92));
    const paddingTop =
        typeof extraTopScreenPadding === 'number' &&
        Number.isFinite(extraTopScreenPadding) &&
        extraTopScreenPadding > 0
            ? Math.min(Math.round(viewportHeight * 0.48), basePaddingTop + Math.round(extraTopScreenPadding))
            : basePaddingTop;
    const paddingBottom = isSmallScreen ? 84 : (isCompactMode ? 44 : 32);

    const availableWidth = Math.max(50, viewportWidth - paddingLeft - paddingRight);
    const availableHeight = Math.max(50, viewportHeight - paddingTop - paddingBottom);
    const scaleX = availableWidth / contentWidth;
    const scaleY = availableHeight / contentHeight;
    const fitScale = Math.min(scaleX, scaleY);

    let k: number;
    if (mode === 'focus') {
        const minScale = 0.3;
        const maxScale = isSmallScreen ? SCENE_FOCUS_MAX_SCALE_MOBILE : SCENE_FOCUS_MAX_SCALE_DESKTOP;
        const boostedScale = isSmallScreen
            ? Math.min(fitScale * SCENE_FOCUS_ZOOM_MULTIPLIER_MOBILE, scaleY * SCENE_FOCUS_MOBILE_VERTICAL_CAP)
            : fitScale * SCENE_FOCUS_ZOOM_MULTIPLIER_DESKTOP;
        k = Math.max(minScale, Math.min(boostedScale, maxScale));
        // Option A desktop Legend clearance: preserve 1.25x zoom when it fits vertically,
        // and apply a gentle vertical safety cap when top obstruction pushes the cluster past the safe band.
        if (hasDesktopTopObstruction && contentHeight * k > availableHeight) {
            k = Math.max(minScale, Math.min(k, scaleY));
        }
    } else {
        const maxScale = isSmallScreen ? 0.75 : 1;
        const minScale = Math.min(0.22, Math.max(0.05, fitScale));
        k = Math.max(minScale, Math.min(fitScale, maxScale));
    }

    const targetCenterX = paddingLeft + availableWidth / 2;
    const targetCenterY = paddingTop + availableHeight / 2;
    const tx = targetCenterX - cx * k;
    let ty = targetCenterY - cy * k;

    if (mode === 'focus' && hasDesktopTopObstruction && ty + minY * k < paddingTop) {
        const neededShift = paddingTop - (ty + minY * k);
        const bottomSlack = Math.max(0, (viewportHeight - paddingBottom) - (ty + maxY * k));
        ty += Math.min(neededShift, bottomSlack);
    }

    return { k, tx, ty };
}

/**
 * Interpolates zoom views linearly in world-center (cx, cy) and geometrically in
 * world extent (w = W / k), avoiding d3.interpolateZoom's double-eased hyperbolic
 * whip-zoom on narrow mobile viewports while zooming straight into (cx1, cy1)
 * with zero lateral drift on large scale changes (e.g. Fit -> Scene 1).
 */
export function interpolateWorldCenterZoom(
    a: [number, number, number],
    b: [number, number, number]
): (t: number) => [number, number, number] {
    const [cx0, cy0, w0] = a;
    const [cx1, cy1, w1] = b;
    const dx = cx1 - cx0;
    const dy = cy1 - cy0;
    const useGeoScale = w0 > 0 && w1 > 0;
    const ratio = useGeoScale ? w1 / w0 : 1;
    return (t: number): [number, number, number] => [
        cx0 + dx * t,
        cy0 + dy * t,
        useGeoScale ? w0 * Math.pow(ratio, t) : w0 + (w1 - w0) * t,
    ];
}

export function computeSceneJumpDuration(worldDistance: number, baseDuration: number = 700): number {
    const clampedBase = Math.max(0, baseDuration);
    if (!Number.isFinite(worldDistance) || worldDistance <= SCENE_HORIZONTAL_STRIDE) {
        return Math.round(clampedBase);
    }
    const maxDuration = Math.max(clampedBase, 900);
    const extra = Math.min(1, (worldDistance - SCENE_HORIZONTAL_STRIDE) / (SCENE_HORIZONTAL_STRIDE * 2)) * (maxDuration - clampedBase);
    return Math.round(clampedBase + extra);
}

export const INITIAL_RESIZE_REFRAME_WINDOW_MS = 600;

export interface InitialResizeReframeParams {
    isSmallScreen: boolean;
    hasInitialCentered: boolean;
    userHasManuallyZoomed: boolean;
    initialCenteredAt: number;
    now: number;
    nextWidth: number;
    nextIsCompactMode: boolean;
    lastCenteredViewport: { width: number; height: number; isCompactMode: boolean } | null;
}

export function shouldReframeOnInitialResize({
    isSmallScreen,
    hasInitialCentered,
    userHasManuallyZoomed,
    initialCenteredAt,
    now,
    nextWidth,
    nextIsCompactMode,
    lastCenteredViewport,
}: InitialResizeReframeParams): boolean {
    if (
        isSmallScreen ||
        !hasInitialCentered ||
        userHasManuallyZoomed ||
        initialCenteredAt <= 0 ||
        !lastCenteredViewport
    ) {
        return false;
    }
    if (now - initialCenteredAt >= INITIAL_RESIZE_REFRAME_WINDOW_MS) {
        return false;
    }
    return (
        Math.abs(nextWidth - lastCenteredViewport.width) >= 24 ||
        nextIsCompactMode !== lastCenteredViewport.isCompactMode
    );
}

// Define static virtual space to isolate physics from container resizes
const VIRTUAL_WIDTH = 2000;
const VIRTUAL_HEIGHT = 2000;
const VIRTUAL_CENTER_X = VIRTUAL_WIDTH / 2;
const VIRTUAL_CENTER_Y = VIRTUAL_HEIGHT / 2;

const roundCoord2 = (val: number): number => Math.round(val * 100) / 100;

export interface ScenePhysicsProfile {
    numNodes: number;
    numSeeds: number;
    isExpandedLayout: boolean;
    spacingMultiplier: number;
    globalGravityStrength: number;
    seedStrength: number;
    isFullyPinned: boolean;
}

const areArtistLabelNodesPinned = (nodes: Node[]): boolean => {
    const artistLabelNodes = nodes.filter(n => n.type === 'artist' || n.type === 'label');
    return artistLabelNodes.length > 0 &&
        artistLabelNodes.every(n => n.fx !== null && n.fx !== undefined && n.fy !== null && n.fy !== undefined);
};

export function computeScenePhysicsProfile(sceneNodes: Node[], seedArtists: string[]): ScenePhysicsProfile {
    const sceneNumNodes = sceneNodes.length;
    const sceneNumSeeds = Math.max(
        1,
        sceneNodes.filter((n) => n.type === 'artist' && isNodeSeedInOwnScene(n, seedArtists)).length
    );
    const isExpandedLayout = sceneNumSeeds > 1 || sceneNumNodes > 35;
    const rampT = Math.max(0, Math.min(1, (sceneNumNodes - 24) / 16));
    const spacingMultiplier = sceneNumSeeds > 1 ? 1.38 : 1.18 + rampT * (1.38 - 1.18);
    const globalGravityStrength = sceneNumSeeds > 1 ? 0.024 : 0.030 - rampT * (0.030 - 0.024);
    const seedStrength = sceneNumSeeds > 1 ? 0.12 : 0.4;
    const isFullyPinned =
        sceneNodes.length > 0 &&
        sceneNodes.every((n) => n.fx !== null && n.fx !== undefined && n.fy !== null && n.fy !== undefined);
    return {
        numNodes: sceneNumNodes,
        numSeeds: sceneNumSeeds,
        isExpandedLayout,
        spacingMultiplier,
        globalGravityStrength,
        seedStrength,
        isFullyPinned,
    };
}

export function computeArtistLinkDistance(weight: number, spacingMultiplier: number): number {
    return (320 - weight * 184) * spacingMultiplier;
}

export function computeArtistLinkStrength(weight: number, degS: number, degT: number): number {
    const minDeg = Math.min(Math.max(1, degS), Math.max(1, degT));
    return (0.1 + weight * 0.6) / Math.sqrt(Math.max(1, minDeg / 2));
}

export function computeNodeCollisionRadius(node: Node, displayLabel: string, artistTotalWeight: number): number {
    const textWidth = displayLabel.length * 6.0;
    const minRadius = node.type === 'artist' ? 50 : 28;
    const baseRadius = textWidth / 2 + 20;
    const centralityBonus = artistTotalWeight * 5;
    return Math.max(minRadius, baseRadius + centralityBonus);
}

/**
 * [Rule 21] Scene-Isolated Electrostatic Charge Force:
 * Partitions visibleNodes by `sceneIndex` and delegates each scene to its own native
 * D3 Barnes-Hut `forceManyBody` quadtree so adjacent scenes never repel each other across
 * the 1200px territory stride while preserving exact intra-scene repulsion.
 */
const createSceneIsolatedChargeForce = (chargeStrengthFn: (d: Node) => number): d3.Force<Node, Link> => {
    let sceneForces: d3.ForceManyBody<Node>[] = [];

    const force = ((alpha: number) => {
        for (let i = 0; i < sceneForces.length; i++) {
            sceneForces[i](alpha);
        }
    }) as d3.Force<Node, Link>;

    force.initialize = (nodes: Node[], random: () => number) => {
        const groups = new Map<number, Node[]>();
        for (const n of nodes) {
            const idx = typeof n.sceneIndex === 'number' ? n.sceneIndex : 0;
            const list = groups.get(idx);
            if (list) list.push(n);
            else groups.set(idx, [n]);
        }
        sceneForces = [];
        groups.forEach((sceneNodes) => {
            const mb = d3.forceManyBody<Node>().strength(chargeStrengthFn);
            mb.initialize(sceneNodes, random);
            sceneForces.push(mb);
        });
    };

    return force;
};

/**
 * [Rule 21] Scene-Isolated Centroid Centering Force:
 * Applies `d3.forceCenter(center.x, center.y).strength(strength)` independently to each
 * unpinned scene so multi-scene constellations receive the exact same 0.005 centroid balance
 * as standalone single-scene constellations without shifting frozen scenes during `+ Add Scene`.
 * Also skips individual nodes whose `fx != null` or `fy != null`.
 */
const createSceneIsolatedCenterForce = (strength: number): d3.Force<Node, Link> => {
    let sceneCenters: d3.ForceCenter<Node>[] = [];

    const force = ((alpha: number) => {
        for (let i = 0; i < sceneCenters.length; i++) {
            sceneCenters[i](alpha);
        }
    }) as d3.Force<Node, Link>;

    force.initialize = (nodes: Node[], random: () => number) => {
        const groups = new Map<number, Node[]>();
        for (const n of nodes) {
            const idx = typeof n.sceneIndex === 'number' ? n.sceneIndex : 0;
            const list = groups.get(idx);
            if (list) list.push(n);
            else groups.set(idx, [n]);
        }
        sceneCenters = [];
        groups.forEach((sceneNodes, sceneIdx) => {
            const isFullyPinned =
                sceneNodes.length > 0 &&
                sceneNodes.every((n) => n.fx !== null && n.fx !== undefined && n.fy !== null && n.fy !== undefined);
            if (isFullyPinned) return;
            const unpinnedNodes = sceneNodes.filter((n) => n.fx == null && n.fy == null);
            if (unpinnedNodes.length === 0) return;
            const center = getSceneCenterOffset(sceneIdx);
            const fc = d3.forceCenter<Node>(center.x, center.y).strength(strength);
            fc.initialize(unpinnedNodes, random);
            sceneCenters.push(fc);
        });
    };

    return force;
};

/**
 * [Phase B2.13] Centralized 2-Tier Resting Intra-Scene Link Opacity:
 *   • artist <-> artist: 0.22 + (weight * 0.22)  [0.24 - 0.44]
 *   • artist <-> label:  0.25 (shared deg > 1) / 0.18 (1-degree)
 *   • artist <-> genre / country / founded: 0.14 at rest
 */
export const computeRestingLinkOpacity = (
    l: any,
    sNode: Node | undefined,
    tNode: Node | undefined,
    nodeDegreesMap: Map<string, number>
): number => {
    const sType = sNode?.type || 'artist';
    const tType = tNode?.type || 'artist';
    if (sType === 'artist' && tType === 'artist') {
        const w = typeof l?.weight === 'number' ? Math.max(0.1, Math.min(1.0, l.weight)) : 0.5;
        return Math.round((0.22 + w * 0.22) * 100) / 100;
    }
    if (sType === 'label' || tType === 'label') {
        const labelNode = sType === 'label' ? sNode : tNode;
        const deg = labelNode ? (nodeDegreesMap.get(labelNode.id) ?? 1) : 1;
        return deg > 1 ? 0.25 : 0.18;
    }
    return 0.14;
};

const isNodeSeedInOwnScene = (node: Node, seedArtists: string[]): boolean => {
    if (node.type !== 'artist') return false;
    if (typeof node.isSceneSeed === 'boolean') return node.isSceneSeed;
    const canonicalId = stripSceneNamespace(node.canonicalId || node.id);
    return isNodeInSeedList(canonicalId || node.label || '', seedArtists);
};

const computeBridgePathD = (d: any, fallbackNodes?: Node[]): string => {
    let sNode = d?.source;
    let tNode = d?.target;

    if ((!sNode || typeof sNode === 'string' || sNode?.x === undefined) && fallbackNodes) {
        const sId = d?.sourceNodeId || (typeof sNode === 'string' ? sNode : sNode?.id);
        if (sId) {
            sNode = fallbackNodes.find(n => n.id === sId || n.id.toLowerCase() === String(sId).toLowerCase()) || sNode;
        }
    }

    if ((!tNode || typeof tNode === 'string' || tNode?.x === undefined) && fallbackNodes) {
        const tId = d?.targetNodeId || (typeof tNode === 'string' ? tNode : tNode?.id);
        if (tId) {
            tNode = fallbackNodes.find(n => n.id === tId || n.id.toLowerCase() === String(tId).toLowerCase()) || tNode;
        }
    }

    const x1 = sNode?.x;
    const y1 = sNode?.y;
    const x2 = tNode?.x;
    const y2 = tNode?.y;
    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined || isNaN(x1) || isNaN(y1) || isNaN(x2) || isNaN(y2)) {
        return '';
    }
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 12) return '';

    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    const absDx = Math.abs(dx);
    const arcLift = Math.min(200, Math.max(70, absDx * 0.15));
    const cy = my - arcLift;
    return `M ${x1},${y1} Q ${mx},${cy} ${x2},${y2}`;
};

interface MusicGraphProps {
    data: GraphData;
    libraryArtists: string[];
    seedArtists: string[];
    activeNodes?: Node[];
    pinnedNodes?: Set<string>;
    onNodeClick: (node: Node | null) => void;
    onMobileBannerStep?: (node: Node) => void;
    selectedNode: Node | null;
    peekedNode?: Node | null;
    isSmallScreen: boolean;
    isPassiveSelection?: boolean;
    isMagazineViewOpen?: boolean;
    activeFilters: Record<FilterKeys, boolean>;
    searchQuery: string;
    setSearchQuery: (query: string) => void;
    toggleFilter: (filter: FilterKeys) => void;
    legendConfig: Record<string, { label: string; shape: React.ReactNode }>;
    legendOrder: FilterKeys[];
    legendRef?: React.RefObject<HTMLDivElement | null>;
    compactFilterBtnRef?: React.RefObject<HTMLButtonElement | null>;
    onCompactModeChange?: (isCompact: boolean) => void;
    onInteraction?: () => void;
    onLegendInteraction?: () => void;
    isGuest?: boolean;
    detailsCache?: Map<string, NodeDetails>;
    isActive?: boolean;
    scenes?: ProjectScene[];
    activeSceneId?: string;
    crossSceneLinks?: CrossSceneLink[];
    focusedSceneCluster?: { sceneId: string; timestamp: number };
    cameraFocusedSceneId?: string | null;
    onCameraSceneFocusChange?: (sceneId: string | null) => void;
    onJumpToScene?: (sceneId: string) => void;
    sceneStopNumbers?: Record<string, number>;
    reorderCameraSignal?: { nonce: number; fitAll: boolean };
    dimmedSceneIds?: string[];
    dimmedDuplicateSceneIds?: string[];
    sceneDuplicateCounts?: Record<string, number>;
    onToggleDimScene?: (sceneId: string) => void;
    onToggleDimDuplicates?: (sceneId: string) => void;
    onSimulationComplete?: () => void;
    /** Phase A — Coordinate Memory: fired once when simulation settles, with the
     * final fx/fy positions of all artist and label nodes. Only artist/label nodes
     * are included (metadata petals are excluded — they are positioned relative to
     * their parent artists and do not need independent persistence). */
    onCoordinatesSettled?: (layout: CanvasNodeRef[]) => void;
}

const isSameNodeId = (id1: any, id2: any): boolean => {
    if (!id1 || !id2) return false;
    const s1 = String(id1).toLowerCase();
    const s2 = String(id2).toLowerCase();
    if (s1 === s2 || normalizeArtistId(s1) === normalizeArtistId(s2)) return true;
    const c1 = stripSceneNamespace(s1);
    const c2 = stripSceneNamespace(s2);
    return Boolean(c1 && c2 && (c1 === c2 || normalizeArtistId(c1) === normalizeArtistId(c2)));
};

export const isSameCanonicalEntityNode = (
    a: Pick<Node, 'id' | 'canonicalId' | 'label' | 'type'> | null | undefined,
    b: Pick<Node, 'id' | 'canonicalId' | 'label' | 'type'> | null | undefined
): boolean => {
    if (!a || !b || a.type !== b.type) return false;
    const aCanon = stripSceneNamespace(String(a.canonicalId || a.id || ''));
    const bCanon = stripSceneNamespace(String(b.canonicalId || b.id || ''));
    if (a.type === 'label') {
        const aLabelNorm = normalizeLabelId(a.label || aCanon);
        const bLabelNorm = normalizeLabelId(b.label || bCanon);
        if (aLabelNorm && bLabelNorm && aLabelNorm === bLabelNorm) return true;
    }
    return isSameNodeId(a.canonicalId || a.id, b.canonicalId || b.id);
};

export const isSelfBridgeSnippetLink = (
    link: Pick<Link, 'bridgeType'>,
    sourceNode: Pick<Node, 'id' | 'canonicalId' | 'label' | 'type'> | null | undefined,
    targetNode: Pick<Node, 'id' | 'canonicalId' | 'label' | 'type'> | null | undefined
): boolean => {
    if (link?.bridgeType === 'identity') return true;
    return isSameCanonicalEntityNode(sourceNode, targetNode);
};

const escapeRegExp = (string: string) => {
    return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};

export interface SnippetHighlightSegment {
    text: string;
    isMatch: boolean;
}

/**
 * Highlights at most the first valid occurrence of the subject node's own name
 * inside Zone 1 snippet copy while guarding against substring word bleed,
 * lowercase descriptive word matches (e.g. "Breakdown" vs. "metalcore breakdown"),
 * and punctuation-ending stylized names (e.g. "R.E.M.", "X CLUB.").
 */
export function splitSnippetSubjectHighlight(
    dna: string,
    target: string
): SnippetHighlightSegment[] {
    if (!dna) return [];
    const trimmedTarget = (target || '').trim();
    if (!trimmedTarget) return [{ text: dna, isMatch: false }];

    const startsWithAlphaNum = /^[\p{L}\p{N}]/u.test(trimmedTarget);
    const endsWithAlphaNum = /[\p{L}\p{N}]$/u.test(trimmedTarget);
    const targetHasUppercase = /\p{Lu}/u.test(trimmedTarget);

    const escaped = escapeRegExp(trimmedTarget);
    const pattern = `${startsWithAlphaNum ? '(?<![\\p{L}\\p{N}])' : ''}${escaped}${endsWithAlphaNum ? '(?![\\p{L}\\p{N}])' : ''}`;
    const regex = new RegExp(pattern, 'giu');

    let match: RegExpExecArray | null;
    while ((match = regex.exec(dna)) !== null) {
        const matchedText = match[0];
        if (!matchedText) break;

        if (targetHasUppercase && matchedText === matchedText.toLowerCase()) {
            continue;
        }

        const start = match.index;
        const end = start + matchedText.length;
        const segments: SnippetHighlightSegment[] = [];
        if (start > 0) {
            segments.push({ text: dna.slice(0, start), isMatch: false });
        }
        segments.push({ text: matchedText, isMatch: true });
        if (end < dna.length) {
            segments.push({ text: dna.slice(end), isMatch: false });
        }
        return segments;
    }

    return [{ text: dna, isMatch: false }];
}

/**
 * Resolves a cached `NodeDetails` entry for an Artist snippet from `detailsCache`
 * without triggering any network fetches. Used for both thumbnail URL resolution
 * and lazy-on-tap snippet audio preview anchoring.
 */
export function resolveSnippetArtistDetails(
    node: Pick<Node, 'id' | 'canonicalId' | 'type'> | null | undefined,
    detailsCache?: Map<string, NodeDetails> | null
): NodeDetails | null {
    if (!node || node.type !== 'artist' || !detailsCache || detailsCache.size === 0) {
        return null;
    }

    const candidates: string[] = [];
    const seen = new Set<string>();
    const addCandidate = (key?: string | null) => {
        if (!key || typeof key !== 'string') return;
        const trimmed = key.trim();
        if (!trimmed || seen.has(trimmed)) return;
        seen.add(trimmed);
        candidates.push(trimmed);
    };
    const addVariants = (raw?: string | null) => {
        if (!raw || typeof raw !== 'string') return;
        const trimmed = raw.trim();
        if (!trimmed) return;
        addCandidate(trimmed);
        addCandidate(trimmed.toLowerCase());
        const stripped = stripSceneNamespace(trimmed);
        if (stripped) {
            addCandidate(stripped);
            addCandidate(stripped.toLowerCase());
            const norm = normalizeArtistId(stripped);
            if (norm) addCandidate(norm);
            const canon = normalizeCanonicalEntityId(stripped);
            if (canon) addCandidate(canon);
            const bare = stripCountrySlug(norm || stripped.toLowerCase());
            if (bare) addCandidate(bare);
        }
    };

    addVariants(node.canonicalId);
    addVariants(node.id);

    for (const key of candidates) {
        const entry = detailsCache.get(key);
        if (entry) {
            return entry;
        }
    }

    return null;
}

/**
 * Resolves a validated cached album artwork URL for an Artist snippet from `detailsCache`
 * without triggering any network fetches. Returns `undefined` for non-artist nodes,
 * terminal `'not-found'` monograms, non-HTTP URLs, and disallowed hosts.
 */
export function resolveSnippetArtworkUrl(
    node: Node | null | undefined,
    detailsCache?: Map<string, NodeDetails> | null
): string | undefined {
    const entry = resolveSnippetArtistDetails(node, detailsCache);
    if (!entry) return undefined;
    const rawUrl = entry.imageUrl ?? (entry.details as any)?.imageUrl;
    if (typeof rawUrl !== 'string') return undefined;
    const trimmedUrl = rawUrl.trim();
    if (
        !trimmedUrl ||
        trimmedUrl.toLowerCase() === 'not-found' ||
        !/^https?:\/\//i.test(trimmedUrl) ||
        isDisallowedArtistImageHost(trimmedUrl)
    ) {
        return undefined;
    }
    return trimmedUrl;
}

const computeNodeDepths = (nodes: Node[], links: Link[], seedArtistsOrSet: Set<string> | string[]): Map<string, number> => {
    const seedList = Array.isArray(seedArtistsOrSet) ? seedArtistsOrSet : Array.from(seedArtistsOrSet);
    const depths = new Map<string, number>();
    const adj = new Map<string, string[]>();

    // Initialize adjacency list
    nodes.forEach(n => {
        adj.set(n.id, []);
    });

    links.forEach(l => {
        if (l.isCrossSceneBridge) return;
        const sourceId = typeof l.source === 'object' ? l.source.id : l.source;
        const targetId = typeof l.target === 'object' ? l.target.id : l.target;
        if (adj.has(sourceId) && adj.has(targetId)) {
            adj.get(sourceId)!.push(targetId);
            adj.get(targetId)!.push(sourceId);
        }
    });

    const queue: string[] = [];

    // Seed nodes get depth 0
    nodes.forEach(n => {
        const isSeed = isNodeSeedInOwnScene(n, seedList);
        if (isSeed) {
            depths.set(n.id, 0);
            queue.push(n.id);
        }
    });

    let head = 0;
    while (head < queue.length) {
        const currentId = queue[head++];
        const currentDepth = depths.get(currentId)!;

        const neighbors = adj.get(currentId) || [];
        for (const neighborId of neighbors) {
            if (!depths.has(neighborId)) {
                depths.set(neighborId, currentDepth + 1);
                queue.push(neighborId);
            }
        }
    }

    // Default depth for any disconnected nodes
    nodes.forEach(n => {
        if (!depths.has(n.id)) {
            depths.set(n.id, 2);
        }
    });

    return depths;
};

const EMPTY_SCENES: ProjectScene[] = [];
const EMPTY_DIMMED_SCENE_IDS: string[] = [];

const resolveNodeSceneId = (node?: { id?: string; sceneId?: string } | null): string | undefined => {
    if (!node) return undefined;
    if (node.sceneId) return node.sceneId;
    const idStr = String(node.id || '');
    if (idStr.includes('::')) return idStr.split('::')[0];
    return undefined;
};

const isNodeInDimmedScene = (
    node: { id?: string; sceneId?: string } | null | undefined,
    dimmedSet: Set<string>
): boolean => {
    if (dimmedSet.size === 0 || !node) return false;
    const sid = resolveNodeSceneId(node);
    return Boolean(sid && dimmedSet.has(sid));
};

const isNodeDimmedDuplicate = (
    node: { id?: string } | null | undefined,
    dimmedDupNodeIdsSet: Set<string>
): boolean => {
    if (dimmedDupNodeIdsSet.size === 0 || !node || !node.id) return false;
    return dimmedDupNodeIdsSet.has(String(node.id).toLowerCase());
};

const isLinkInDimmedScene = (
    link: any,
    sNode: { id?: string; sceneId?: string } | undefined,
    tNode: { id?: string; sceneId?: string } | undefined,
    dimmedSet: Set<string>
): boolean => {
    if (dimmedSet.size === 0) return false;
    const srcScene =
        link?.sourceSceneId ||
        resolveNodeSceneId(sNode) ||
        resolveNodeSceneId(typeof link?.source === 'object' ? link.source : { id: link?.source });
    const tgtScene =
        link?.targetSceneId ||
        resolveNodeSceneId(tNode) ||
        resolveNodeSceneId(typeof link?.target === 'object' ? link.target : { id: link?.target });
    return Boolean((srcScene && dimmedSet.has(srcScene)) || (tgtScene && dimmedSet.has(tgtScene)));
};

const isLinkDimmedDuplicate = (
    link: any,
    sNode: { id?: string } | undefined,
    tNode: { id?: string } | undefined,
    dimmedDupNodeIdsSet: Set<string>
): boolean => {
    if (dimmedDupNodeIdsSet.size === 0) return false;
    const sId = String(
        sNode?.id ||
        (typeof link?.source === 'object' ? link.source?.id : link?.source) ||
        link?.sourceNodeId ||
        ''
    ).toLowerCase();
    const tId = String(
        tNode?.id ||
        (typeof link?.target === 'object' ? link.target?.id : link?.target) ||
        link?.targetNodeId ||
        ''
    ).toLowerCase();
    return Boolean((sId && dimmedDupNodeIdsSet.has(sId)) || (tId && dimmedDupNodeIdsSet.has(tId)));
};

export const isNodeFilteredOut = (
    node: Pick<Node, 'type' | 'id' | 'canonicalId' | 'label' | 'isSeed' | 'isSceneSeed' | 'sceneId'> | null | undefined,
    activeFilters: Record<FilterKeys, boolean>,
    seedArtists: string[] = []
): boolean => {
    if (!node) return false;
    if (node.type === 'artist') {
        const isSeed = isNodeSeedInOwnScene(node as Node, seedArtists);
        return isSeed ? !activeFilters.seed : !activeFilters.recommended;
    }
    const nodeType = node.type as FilterKeys;
    return Object.prototype.hasOwnProperty.call(activeFilters, nodeType) && !activeFilters[nodeType];
};

export const isLinkFilteredOut = (
    link: any,
    sNode: Node | undefined,
    tNode: Node | undefined,
    activeFilters: Record<FilterKeys, boolean>,
    nodeById?: Map<string, Node>,
    seedArtists: string[] = []
): boolean => {
    const resolveEndpoint = (ep: any, explicit?: Node): Node | undefined => {
        if (explicit) return explicit;
        if (ep && typeof ep === 'object' && 'type' in ep) return ep as Node;
        if (nodeById && ep != null) return nodeById.get(String(ep));
        return undefined;
    };
    return (
        isNodeFilteredOut(resolveEndpoint(link?.source, sNode), activeFilters, seedArtists) ||
        isNodeFilteredOut(resolveEndpoint(link?.target, tNode), activeFilters, seedArtists)
    );
};

export const isMetadataLensNodeType = (type?: string): type is 'genre' | 'founded' | 'country' =>
    type === 'genre' || type === 'founded' || type === 'country';

/**
 * Resolves a canonical cross-scene sibling match key for metadata lens nodes ([Law 49]):
 * - `founded`: 4-digit year (e.g. "1980")
 * - `country`: ISO-2 country slug via `extractCountrySlug` (collapses "USA" / "US" / "United States" -> "us")
 * - `genre`: canonical `/genres/{genreId}` slug via `normalizeGenreId`
 */
export const getMetadataMatchKey = (
    node: Pick<Node, 'id' | 'canonicalId' | 'label' | 'type' | 'origin' | 'originGranularity' | 'cityKey' | 'countryIso'>
): string => {
    const raw = (node.label || stripSceneNamespace(String(node.canonicalId || node.id || ''))).trim();
    if (!raw) return '';

    if (node.type === 'founded') {
        const match = raw.match(/\b(19\d\d|20\d\d)\b/);
        return match ? match[1] : raw.toLowerCase();
    }
    if (node.type === 'country') {
        if (node.cityKey || isCityOriginNode(node)) {
            if (node.cityKey) return `city:${node.cityKey.toLowerCase()}`;
            const parsed = parseCanonicalOrigin(node.origin || raw, node.countryIso);
            if (parsed.cityKey) return `city:${parsed.cityKey}`;
            return `city:${raw.toLowerCase()}`;
        }
        const slug = extractCountrySlug(node.origin || raw);
        if (slug && slug !== 'global') return slug;
        return raw.toLowerCase();
    }
    if (node.type === 'genre') {
        return normalizeGenreId(raw) || raw.toLowerCase();
    }
    return raw.toLowerCase();
};

export interface MetadataCrossSceneSpotlight {
    matchKey: string;
    matchingSiblings: Node[];
    crossSceneTargets: Node[];
    connectedArtistIds: Set<string>;
    spotlightNodeIds: Set<string>;
    highlightedLinkKeys: Set<string>;
    uniqueArtistCount: number;
    sceneCount: number;
    countCue: string;
}

/**
 * Pure helper computing the on-demand spotlight set, star-topology cross-scene arc targets,
 * and unique artist/scene count cue when hovering or pinning a `genre`, `founded`, or `country` node.
 * Strictly ignores dimmed scenes and never mutates D3 physics links.
 */
export const computeMetadataCrossSceneSpotlight = (
    activeNode: Node,
    visibleNodes: Node[],
    visibleLinks: Link[],
    dimmedSceneIdsSet: Set<string> = new Set(),
    dimmedDuplicateNodeIdsSet: Set<string> = new Set()
): MetadataCrossSceneSpotlight => {
    const matchKey = getMetadataMatchKey(activeNode);
    const activeScene = resolveNodeSceneId(activeNode) || 'scene-1';

    const matchingSiblings = visibleNodes.filter((n) => {
        if (n.type !== activeNode.type) return false;
        if (isNodeInDimmedScene(n, dimmedSceneIdsSet) || isNodeDimmedDuplicate(n, dimmedDuplicateNodeIdsSet)) return false;
        return getMetadataMatchKey(n) === matchKey && matchKey.length > 0;
    });

    if (
        !matchingSiblings.some((n) => n.id === activeNode.id) &&
        !isNodeInDimmedScene(activeNode, dimmedSceneIdsSet) &&
        !isNodeDimmedDuplicate(activeNode, dimmedDuplicateNodeIdsSet)
    ) {
        matchingSiblings.unshift(activeNode);
    }

    const siblingIdSet = new Set(matchingSiblings.map((n) => String(n.id).toLowerCase()));
    const visibleNodeByLowerId = new Map<string, Node>();
    for (const n of visibleNodes) {
        visibleNodeByLowerId.set(String(n.id).toLowerCase(), n);
    }

    const crossSceneTargets = matchingSiblings.filter((n) => {
        if (n.id === activeNode.id) return false;
        const nScene = resolveNodeSceneId(n) || 'scene-1';
        return nScene !== activeScene;
    });

    const connectedArtistIds = new Set<string>();
    const uniqueCanonicalArtistKeys = new Set<string>();
    const highlightedLinkKeys = new Set<string>();

    for (const l of visibleLinks) {
        if (l.isCrossSceneBridge) continue;
        const sId = typeof l.source === 'object' ? (l.source as Node).id : String(l.source);
        const tId = typeof l.target === 'object' ? (l.target as Node).id : String(l.target);
        const sLower = sId.toLowerCase();
        const tLower = tId.toLowerCase();

        const isSourceSibling = siblingIdSet.has(sLower);
        const isTargetSibling = siblingIdSet.has(tLower);
        if (!isSourceSibling && !isTargetSibling) continue;

        const otherNode = visibleNodeByLowerId.get(isSourceSibling ? tLower : sLower);
        if (!otherNode || otherNode.type !== 'artist') continue;
        if (isNodeInDimmedScene(otherNode, dimmedSceneIdsSet) || isNodeDimmedDuplicate(otherNode, dimmedDuplicateNodeIdsSet)) continue;

        connectedArtistIds.add(otherNode.id.toLowerCase());
        const canonArtist = normalizeArtistId(stripSceneNamespace(otherNode.canonicalId || otherNode.id));
        if (canonArtist) uniqueCanonicalArtistKeys.add(canonArtist);
        highlightedLinkKeys.add([sLower, tLower].sort().join('--'));
    }

    const spotlightNodeIds = new Set<string>();
    matchingSiblings.forEach((n) => spotlightNodeIds.add(String(n.id).toLowerCase()));
    connectedArtistIds.forEach((id) => spotlightNodeIds.add(id));

    const distinctScenes = new Set<string>();
    matchingSiblings.forEach((n) => distinctScenes.add(resolveNodeSceneId(n) || 'scene-1'));
    const sceneCount = Math.max(1, distinctScenes.size);
    const uniqueArtistCount = uniqueCanonicalArtistKeys.size;
    const artistNoun = uniqueArtistCount === 1 ? 'artist' : 'artists';
    const countCue = sceneCount >= 2
        ? `${uniqueArtistCount} ${artistNoun} across ${sceneCount} scenes`
        : `${uniqueArtistCount} ${artistNoun} in this scene`;

    return {
        matchKey,
        matchingSiblings,
        crossSceneTargets,
        connectedArtistIds,
        spotlightNodeIds,
        highlightedLinkKeys,
        uniqueArtistCount,
        sceneCount,
        countCue,
    };
};

const resolveVisibleTwinNode = (
    rawNode: Node | null | undefined,
    visibleNodes: Node[],
    activeSceneId: string | undefined,
    dimmedSceneIdsSet: Set<string>,
    dimmedDuplicateNodeIdsSet: Set<string>,
    activeFilters: Record<FilterKeys, boolean>,
    seedArtists: string[]
): Node | null => {
    if (!rawNode) return null;
    const isSuppressed = (n: Node | null | undefined): boolean =>
        Boolean(
            n &&
            (isNodeInDimmedScene(n, dimmedSceneIdsSet) ||
                isNodeDimmedDuplicate(n, dimmedDuplicateNodeIdsSet) ||
                isNodeFilteredOut(n, activeFilters, seedArtists))
        );

    const rawIdStr = String(rawNode.id || '');
    const hasNs = rawIdStr.includes('::');
    const rawIdLower = rawIdStr.toLowerCase();
    const canonicalId = stripSceneNamespace(rawNode.canonicalId || rawIdStr).toLowerCase();

    if (hasNs) {
        const directMatch = visibleNodes.find(n => String(n.id).toLowerCase() === rawIdLower) || rawNode;
        if (!isSuppressed(directMatch)) {
            return directMatch;
        }
    }

    const matchingTwins = visibleNodes.filter(n => {
        if (rawNode.type && n.type && n.type !== rawNode.type) return false;
        const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
        return nCanon === canonicalId || isSameNodeId(n.id, rawNode.id);
    });

    const nonSuppressedTwins = matchingTwins.filter(n => !isSuppressed(n));
    if (nonSuppressedTwins.length > 0) {
        const activeTwin = activeSceneId
            ? nonSuppressedTwins.find(n => n.sceneId === activeSceneId || String(n.id).startsWith(activeSceneId + '::'))
            : undefined;
        if (activeTwin) return activeTwin;
        const sorted = [...nonSuppressedTwins].sort((a, b) => (a.sceneIndex ?? 999) - (b.sceneIndex ?? 999));
        return sorted[0];
    }

    if (hasNs) {
        return visibleNodes.find(n => String(n.id).toLowerCase() === rawIdLower) || rawNode;
    }
    if (matchingTwins.length > 0) {
        const activeTwin = activeSceneId
            ? matchingTwins.find(n => n.sceneId === activeSceneId || String(n.id).startsWith(activeSceneId + '::'))
            : undefined;
        if (activeTwin) return activeTwin;
        const sorted = [...matchingTwins].sort((a, b) => (a.sceneIndex ?? 999) - (b.sceneIndex ?? 999));
        return sorted[0];
    }
    return rawNode;
};

export interface BuildVisibleNavigableDeckParams {
    activeNodes?: Node[];
    visibleNodes: Node[];
    pinnedNodes?: Set<string>;
    activeSceneId?: string;
    dimmedSceneIdsSet: Set<string>;
    dimmedDuplicateNodeIdsSet: Set<string>;
    activeFilters: Record<FilterKeys, boolean>;
    seedArtists: string[];
}

export const buildVisibleNavigableDeck = ({
    activeNodes,
    visibleNodes,
    pinnedNodes,
    activeSceneId,
    dimmedSceneIdsSet,
    dimmedDuplicateNodeIdsSet,
    activeFilters,
    seedArtists,
}: BuildVisibleNavigableDeckParams): Node[] => {
    const sourceList = activeNodes && activeNodes.length > 0 ? activeNodes : visibleNodes;
    const entityNodes = sourceList.filter(n => n && (n.type === 'artist' || n.type === 'label'));

    const pinnedSeq = pinnedNodes && pinnedNodes.size > 0 ? Array.from(pinnedNodes) : [];
    const isPinnedEntry = (node: Node) => {
        if (!pinnedNodes || pinnedNodes.size === 0) return false;
        const rawId = String(node.id || '');
        const lowerId = rawId.toLowerCase();
        const canon = stripSceneNamespace(node.canonicalId || rawId);
        return (
            pinnedNodes.has(rawId) ||
            pinnedNodes.has(lowerId) ||
            pinnedNodes.has(canon) ||
            pinnedNodes.has(canon.toLowerCase())
        );
    };
    const getPinIndex = (node: Node) => {
        const rawId = String(node.id || '');
        const lowerId = rawId.toLowerCase();
        const canon = stripSceneNamespace(node.canonicalId || rawId);
        const canonLower = canon.toLowerCase();
        for (const candidate of [rawId, lowerId, canon, canonLower]) {
            const idx = pinnedSeq.indexOf(candidate);
            if (idx !== -1) return idx;
        }
        return Number.MAX_SAFE_INTEGER;
    };

    const ordered = [...entityNodes].sort((a, b) => {
        const aPinned = isPinnedEntry(a);
        const bPinned = isPinnedEntry(b);
        if (aPinned && !bPinned) return -1;
        if (!aPinned && bPinned) return 1;
        if (aPinned && bPinned) return getPinIndex(a) - getPinIndex(b);
        const isLabelA = a.type === 'label';
        const isLabelB = b.type === 'label';
        if (!isLabelA && isLabelB) return -1;
        if (isLabelA && !isLabelB) return 1;
        return 0;
    });

    const seenKeys = new Set<string>();
    const deck: Node[] = [];
    for (const entry of ordered) {
        const canonRaw = stripSceneNamespace(entry.canonicalId || entry.id);
        const canonKey = `${entry.type}::${normalizeCanonicalEntityId(canonRaw) || canonRaw.toLowerCase()}`;
        if (seenKeys.has(canonKey)) continue;

        const resolved = resolveVisibleTwinNode(
            entry,
            visibleNodes,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet,
            activeFilters,
            seedArtists
        );
        if (
            !resolved ||
            isNodeInDimmedScene(resolved, dimmedSceneIdsSet) ||
            isNodeDimmedDuplicate(resolved, dimmedDuplicateNodeIdsSet) ||
            isNodeFilteredOut(resolved, activeFilters, seedArtists)
        ) {
            continue;
        }
        seenKeys.add(canonKey);
        deck.push(resolved);
    }
    return deck;
};

export interface ResolveNavigableSnippetTargetParams {
    targetNodeId?: string;
    visibleNodes: Node[];
    activeFilters: Record<FilterKeys, boolean>;
    seedArtists: string[];
    dimmedSceneIdsSet: Set<string>;
    dimmedDuplicateNodeIdsSet: Set<string>;
    activeSceneId?: string;
    excludeNodeId?: string;
}

/**
 * Resolves a snippet Zone 2 targetNodeId to a navigable, non-filtered, non-dimmed canvas node.
 * When the direct target is a dimmed duplicate (e.g., Bridge Scene copy of a Root Artist)
 * or sits in a dimmed scene, resolves it to its primary visible canonical twin on the canvas.
 */
export const resolveNavigableSnippetTarget = ({
    targetNodeId,
    visibleNodes,
    activeFilters,
    seedArtists,
    dimmedSceneIdsSet,
    dimmedDuplicateNodeIdsSet,
    activeSceneId,
    excludeNodeId,
}: ResolveNavigableSnippetTargetParams): Node | null => {
    if (!targetNodeId || !Array.isArray(visibleNodes) || visibleNodes.length === 0) return null;
    const lowerTarget = targetNodeId.toLowerCase();
    const lowerExclude = excludeNodeId ? excludeNodeId.toLowerCase() : null;

    const directTarget =
        visibleNodes.find(n => String(n.id) === targetNodeId) ||
        visibleNodes.find(n => String(n.id).toLowerCase() === lowerTarget);
    if (!directTarget) return null;
    if (directTarget.type !== 'artist' && directTarget.type !== 'label') return null;

    const isDirectDimmedDup = isNodeDimmedDuplicate(directTarget, dimmedDuplicateNodeIdsSet);
    const isDirectDimmedScene = isNodeInDimmedScene(directTarget, dimmedSceneIdsSet);
    const isDirectFiltered = isNodeFilteredOut(directTarget, activeFilters, seedArtists);

    // Fast path: non-dimmed direct target strictly respects Legend filters and never jumps scenes.
    if (!isDirectDimmedDup && !isDirectDimmedScene) {
        if (isDirectFiltered) return null;
        if (lowerExclude && String(directTarget.id).toLowerCase() === lowerExclude) return null;
        return directTarget;
    }

    // Dimmed duplicate or dimmed-scene target: resolve to the best primary navigable canonical twin.
    const directIdLower = String(directTarget.id).toLowerCase();
    const navigableTwins = visibleNodes.filter(candidate => {
        if (!candidate || candidate.type !== directTarget.type) return false;
        const candIdLower = String(candidate.id || '').toLowerCase();
        if (!candIdLower || candIdLower === directIdLower) return false;
        if (lowerExclude && candIdLower === lowerExclude) return false;
        const isCanonicalMatch =
            isSameCanonicalEntityNode(directTarget, candidate) ||
            (directTarget.type === 'artist' && areDuplicateArtistNodes(directTarget, candidate));
        if (!isCanonicalMatch) return false;
        if (
            isNodeFilteredOut(candidate, activeFilters, seedArtists) ||
            isNodeInDimmedScene(candidate, dimmedSceneIdsSet) ||
            isNodeDimmedDuplicate(candidate, dimmedDuplicateNodeIdsSet)
        ) {
            return false;
        }
        return true;
    });

    if (navigableTwins.length === 0) return null;

    const sorted = [...navigableTwins].sort((a, b) => {
        const aSeed = a.type === 'artist' && isNodeSeedInOwnScene(a, seedArtists) ? 0 : 1;
        const bSeed = b.type === 'artist' && isNodeSeedInOwnScene(b, seedArtists) ? 0 : 1;
        if (aSeed !== bSeed) return aSeed - bSeed;
        if (activeSceneId) {
            const aActive = (a.sceneId === activeSceneId || String(a.id).startsWith(activeSceneId + '::')) ? 0 : 1;
            const bActive = (b.sceneId === activeSceneId || String(b.id).startsWith(activeSceneId + '::')) ? 0 : 1;
            if (aActive !== bActive) return aActive - bActive;
        }
        return (a.sceneIndex ?? 999) - (b.sceneIndex ?? 999);
    });

    return sorted[0];
};

const MusicGraph: React.FC<MusicGraphProps> = ({
    data, libraryArtists, seedArtists, activeNodes, pinnedNodes, onNodeClick, onMobileBannerStep, selectedNode, peekedNode, isSmallScreen,
    isPassiveSelection = false,
    isMagazineViewOpen = false,
    activeFilters, searchQuery, setSearchQuery, toggleFilter,
    legendConfig, legendOrder,
    legendRef, compactFilterBtnRef, onCompactModeChange, onInteraction, onLegendInteraction, isGuest,
    detailsCache, isActive = false, scenes = EMPTY_SCENES, activeSceneId, crossSceneLinks, focusedSceneCluster, cameraFocusedSceneId = null, onCameraSceneFocusChange, onJumpToScene, sceneStopNumbers, reorderCameraSignal, dimmedSceneIds = EMPTY_DIMMED_SCENE_IDS, dimmedDuplicateSceneIds = EMPTY_DIMMED_SCENE_IDS, sceneDuplicateCounts, onToggleDimScene, onToggleDimDuplicates, onSimulationComplete, onCoordinatesSettled
}) => {
    const dimmedSceneIdsSet = useMemo(() => new Set(dimmedSceneIds), [dimmedSceneIds]);
    const dimmedSceneIdsRef = useRef<Set<string>>(dimmedSceneIdsSet);
    dimmedSceneIdsRef.current = dimmedSceneIdsSet;
    const dimmedDuplicateSceneIdsSet = useMemo(() => new Set(dimmedDuplicateSceneIds), [dimmedDuplicateSceneIds]);
    const activeSceneIdRef = useRef(activeSceneId);
    activeSceneIdRef.current = activeSceneId;
    const isPassiveSelectionRef = useRef(isPassiveSelection);
    useEffect(() => {
        isPassiveSelectionRef.current = isPassiveSelection;
    }, [isPassiveSelection]);
    const svgRef = useRef<SVGSVGElement | null>(null);
    const onSimulationCompleteRef = useRef(onSimulationComplete);
    useEffect(() => {
        onSimulationCompleteRef.current = onSimulationComplete;
    }, [onSimulationComplete]);
    // Phase A — Coordinate Memory: stable ref so the simulation.on("end") closure
    // always calls the latest version of the callback without re-creating the sim.
    const onCoordinatesSettledRef = useRef(onCoordinatesSettled);
    useEffect(() => {
        onCoordinatesSettledRef.current = onCoordinatesSettled;
    }, [onCoordinatesSettled]);
    const simulationRef = useRef<d3.Simulation<Node, Link> | null>(null);
    const wasAllPinnedAtStartRef = useRef<boolean>(false);
    const lastSceneFingerprintRef = useRef<string>('');
    const zoomRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
    const zoomStartTransformRef = useRef<{ x: number; y: number; k: number } | null>(null);
    const onCameraSceneFocusChangeRef = useRef(onCameraSceneFocusChange);
    useEffect(() => {
        onCameraSceneFocusChangeRef.current = onCameraSceneFocusChange;
    }, [onCameraSceneFocusChange]);
    const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
    const [highlightedNodes, setHighlightedNodes] = useState<Set<string>>(new Set());
    const [isLegendExpanded, setIsLegendExpanded] = useState(false);
    const [isSceneConsoleExpanded, setIsSceneConsoleExpanded] = useState(false);
    const [isSearchExpanded, setIsSearchExpanded] = useState(false);
    const graphSearchInputRef = useRef<HTMLInputElement>(null);
    const compactLegendWrapperRef = useRef<HTMLDivElement | null>(null);
    const [isCompactMode, setIsCompactMode] = useState(false);
    const [hoveredLink, setHoveredLink] = useState<{
        nodeId?: string;
        sourceId: string;
        nodeType?: Node['type'];
        targetId?: string;
        context?: string;
        connections?: { context: string; targetName: string; targetNodeId?: string; targetNodeType?: Node['type']; isBridge?: boolean }[];
        fallbackMessage?: string;
        dna?: string;
        imageUrl?: string;
        gravityRows?: SnippetGravityRow[];
        metadataCue?: string;
        isPinned?: boolean;
        x: number;
        y: number;
        screenX?: number;
        screenY?: number;
    } | null>(null);
    const [hoverQuadrant, setHoverQuadrant] = useState<'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'>('top-right');
    const hoveredLinkRef = useRef(hoveredLink);
    hoveredLinkRef.current = hoveredLink;
    const activeHoveredLinkRef = useRef<{ link: Link } | null>(null);
    const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
    type PinnedDesktopLens = { node: Node; kind: 'metadata' | 'entity' } | null;
    const [pinnedLens, setPinnedLens] = useState<PinnedDesktopLens>(null);
    const pinnedLensRef = useRef<PinnedDesktopLens>(null);
    const setPinnedLensSync = useCallback((next: PinnedDesktopLens) => {
        pinnedLensRef.current = next;
        if (!next || (frozenPinnedTooltipPosRef.current && frozenPinnedTooltipPosRef.current.nodeId !== next.node.id)) {
            frozenPinnedTooltipPosRef.current = null;
        }
        setPinnedLens(next);
    }, []);
    const pinnedMetadataNodeId = pinnedLens?.kind === 'metadata' ? pinnedLens.node.id : null;
    const prevSelectedNodeIdRef = useRef<string | null>(selectedNode?.id ?? null);
    const [mobileSheetSnap, setMobileSheetSnap] = useState<'short' | 'tall'>('short');
    const [hasMobileOverflow, setHasMobileOverflow] = useState(false);
    const [mobileCanScrollMore, setMobileCanScrollMore] = useState(false);
    const mobileShortMaxPxRef = useRef<number>(250);
    const [failedSnippetImageUrls, setFailedSnippetImageUrls] = useState<Set<string>>(() => new Set());
    const markSnippetImageFailed = useCallback((url: string) => {
        if (!url) return;
        setFailedSnippetImageUrls(prev => {
            if (prev.has(url)) return prev;
            const next = new Set(prev);
            next.add(url);
            return next;
        });
    }, []);
    const mobileBannerRef = useRef<HTMLDivElement>(null);
    const mobileBannerScrollRef = useRef<HTMLDivElement | null>(null);
    const mobileHandleDragRef = useRef<{
        active: boolean;
        startY: number;
        lastY: number;
        lastTime: number;
        startHeight: number;
        startSnap: 'short' | 'tall';
        moved: boolean;
        rafId: number | null;
        source: 'touch' | 'pointer';
    } | null>(null);
    const suppressMobileHandleClickUntilRef = useRef<number>(0);
    const mobileBodySwipeRef = useRef<{
        startX: number;
        startY: number;
        axis: 'none' | 'x' | 'y';
        lastX: number;
    } | null>(null);
    const pendingMobileTapPanRef = useRef<{ nodeId: string; worldX: number; worldY: number; centerHorizontal?: boolean; centerVerticalInSafeBand?: boolean } | null>(null);
    const desktopTooltipRef = useRef<HTMLDivElement>(null);
    const [measuredTooltipHeight, setMeasuredTooltipHeight] = useState<number>(380);
    const measuredTooltipHeightRef = useRef<number>(380);
    const desktopTooltipCoordsRef = useRef<{ screenX: number; screenY: number } | null>(null);
    const frozenPinnedTooltipPosRef = useRef<{ nodeId: string; left: number; top: number; adjustedForHeight: boolean } | null>(null);
    const pendingCameraTargetTransformRef = useRef<{ x: number; y: number; k: number; centerCanvas?: boolean; targetCanvasX?: number; targetCanvasY?: number; expiresAt: number } | null>(null);
    const zoomViewportCacheRef = useRef<{
        left: number;
        top: number;
        right: number;
        bottom: number;
        width: number;
        height: number;
        viewportWidth: number;
        viewportHeight: number;
    } | null>(null);

    useEffect(() => {
        if (!hoveredLink || isSmallScreen) return;
        if (desktopTooltipRef.current) {
            const h = desktopTooltipRef.current.offsetHeight;
            if (h && Math.abs(h - measuredTooltipHeight) > 4) {
                measuredTooltipHeightRef.current = h;
                setMeasuredTooltipHeight(h);
            }
            const frozen = frozenPinnedTooltipPosRef.current;
            if (hoveredLink.isPinned && frozen && !frozen.adjustedForHeight && h > 0) {
                const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1200;
                const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
                const bounds = resolveDesktopTooltipBounds(
                    containerRef.current?.getBoundingClientRect(),
                    isCompactModeRef.current,
                    viewportW,
                    viewportH
                );
                const bottomEdge = bounds.maxBottom ?? (viewportH - 16);
                const maxTop = Math.max(bounds.minTop, bottomEdge - h);
                const clampedTop = Math.max(bounds.minTop, Math.min(frozen.top, maxTop));
                frozen.top = clampedTop;
                frozen.adjustedForHeight = true;
                desktopTooltipRef.current.style.top = `${clampedTop}px`;
            }
        }
    }, [hoveredLink, measuredTooltipHeight, isSmallScreen]);

    useLayoutEffect(() => {
        setMobileSheetSnap('short');
        if (mobileBannerRef.current) {
            mobileBannerRef.current.style.transition = '';
            mobileBannerRef.current.style.maxHeight = `${mobileShortMaxPxRef.current}px`;
        }
        if (mobileBannerScrollRef.current) {
            mobileBannerScrollRef.current.scrollTop = 0;
        }
        if (mobileHandleDragRef.current?.rafId != null) {
            cancelAnimationFrame(mobileHandleDragRef.current.rafId);
        }
        mobileHandleDragRef.current = null;
        mobileBodySwipeRef.current = null;
    }, [hoveredLink?.nodeId, hoveredLink?.sourceId, isSmallScreen]);
    const hoveredNodeIdRef = useRef<string | null>(null);
    const activeHoveredNodeRef = useRef<Node | null>(null);
    const scenesRef = useRef<ProjectScene[]>(scenes || []);
    scenesRef.current = scenes || [];
    const detailsCacheRef = useRef<Map<string, NodeDetails> | undefined>(detailsCache);
    detailsCacheRef.current = detailsCache;
    const crossSceneLinksRef = useRef<CrossSceneLink[] | undefined>(crossSceneLinks);
    crossSceneLinksRef.current = crossSceneLinks;
    const seedArtistsRef = useRef<string[]>(seedArtists);
    seedArtistsRef.current = seedArtists;

    const triggerNodeHoverRef = useRef<(d: Node, isProgrammatic?: boolean, overrideCanvasPos?: { canvasX: number; canvasY: number }) => void>(() => { });
    const clearNodeHoverRef = useRef<(options?: { forceClearPin?: boolean }) => void>(() => { });

    useEffect(() => {
        scenesRef.current = scenes || [];
        detailsCacheRef.current = detailsCache;
        crossSceneLinksRef.current = crossSceneLinks;
        const activeNode = pinnedLensRef.current?.node || activeHoveredNodeRef.current || selectedNode || peekedNode;
        if (hoveredLink && activeNode && triggerNodeHoverRef.current) {
            triggerNodeHoverRef.current(activeNode, false);
        }
    }, [scenes, detailsCache, crossSceneLinks]);

    useEffect(() => {
        hoveredNodeIdRef.current = hoveredNodeId;
    }, [hoveredNodeId]);

    const dismissPinnedDesktopLens = useCallback(() => {
        const current = pinnedLensRef.current;
        setPinnedLensSync(null);
        if (current?.kind === 'entity') {
            // Dismiss ONLY the floating tooltip while keeping Deep Cuts open & #F6E468 halo/arcs locked
            desktopTooltipCoordsRef.current = null;
            setHoveredLink(null);
            const activeNode = !isPassiveSelectionRef.current ? (selectedNodeRef.current || peekedNodeRef.current) : null;
            activeHoveredNodeRef.current = activeNode || null;
            return;
        }
        // Metadata lens: unpin spotlight completely (clears transient arcs/halo and restores active Entity if any)
        clearNodeHoverRef.current({ forceClearPin: true });
    }, [setPinnedLensSync]);

    // Clear any active pinned or hovered floating snippet/banner when entering Zine mode
    // so nothing remains portaled over the PDF print preview or pops back open on exit.
    useEffect(() => {
        if (!isMagazineViewOpen) return;
        pendingMobileTapPanRef.current = null;
        if (mobileHandleDragRef.current?.rafId != null) {
            cancelAnimationFrame(mobileHandleDragRef.current.rafId);
            mobileHandleDragRef.current = null;
        }
        mobileBodySwipeRef.current = null;
        setMobileSheetSnap('short');
        hoveredNodeIdRef.current = null;
        setHoveredNodeId(null);
        if (pinnedLensRef.current) {
            dismissPinnedDesktopLens();
            return;
        }
        desktopTooltipCoordsRef.current = null;
        frozenPinnedTooltipPosRef.current = null;
        setHoveredLink(null);
        clearNodeHoverRef.current({ forceClearPin: true });
    }, [isMagazineViewOpen, dismissPinnedDesktopLens]);

    // V48.0 ([Law 49]): Escape key dismisses any pinned desktop tooltip/lens cleanly
    useEffect(() => {
        if (!pinnedLens) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && pinnedLensRef.current) {
                if (e.defaultPrevented || document.querySelector('[data-modal-backdrop="true"], [data-zine-overlay="true"]')) {
                    return;
                }
                dismissPinnedDesktopLens();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [pinnedLens, dismissPinnedDesktopLens]);
    const containerRef = useRef<HTMLDivElement>(null);
    const isTrackingRef = useRef(false);
    const targetNodeIdRef = useRef<string | null>(null);
    const trackingTimerRef = useRef<d3.Timer | null>(null);
    const prevVisibleNodesLengthRef = useRef<number>(0);

    const stopTracking = useCallback(() => {
        isTrackingRef.current = false;
        targetNodeIdRef.current = null;
        if (pendingCameraTargetTransformRef.current?.centerCanvas) {
            pendingCameraTargetTransformRef.current = null;
        }
        if (trackingTimerRef.current) {
            trackingTimerRef.current.stop();
            trackingTimerRef.current = null;
        }
    }, []);

    const getLiveDesktopLegendBottom = useCallback((): number => {
        if (isSmallScreenRef.current || isCompactModeRef.current) return 0;
        const legendRect = legendRef?.current?.getBoundingClientRect();
        const canvasRect = containerRef.current?.getBoundingClientRect();
        if (legendRect && canvasRect && legendRect.height > 0 && canvasRect.height > 0) {
            return Math.max(0, Math.round(legendRect.bottom - canvasRect.top));
        }
        return DESKTOP_LEGEND_DEFAULT_HEIGHT;
    }, [legendRef]);

    const getDesktopSafeCameraBand = useCallback((): DesktopSafeCameraBand => {
        return computeDesktopSafeCameraBand({
            viewportWidth: dimensionsRef.current.width,
            viewportHeight: dimensionsRef.current.height,
            isSmallScreen: isSmallScreenRef.current,
            isCompactMode: isCompactModeRef.current,
            liveLegendBottomInCanvas: getLiveDesktopLegendBottom(),
        });
    }, [getLiveDesktopLegendBottom]);

    const resolveNodeTargetCanvasPos = useCallback((node: Node): { canvasX: number; canvasY: number } | undefined => {
        const pending = pendingCameraTargetTransformRef.current;
        if (!pending) return undefined;
        if (!isTrackingRef.current && Date.now() > pending.expiresAt) {
            pendingCameraTargetTransformRef.current = null;
            return undefined;
        }
        if (pending.centerCanvas && dimensionsRef.current.width > 0 && dimensionsRef.current.height > 0) {
            const band = getDesktopSafeCameraBand();
            return {
                canvasX: pending.targetCanvasX ?? band.centerX,
                canvasY: pending.targetCanvasY ?? band.centerY,
            };
        }
        if (typeof node.x === 'number' && typeof node.y === 'number' && !Number.isNaN(node.x) && !Number.isNaN(node.y)) {
            return { canvasX: pending.x + pending.k * node.x, canvasY: pending.y + pending.k * node.y };
        }
        return undefined;
    }, [getDesktopSafeCameraBand]);

    const startTracking = useCallback((nodeIdToTrack: string) => {
        isTrackingRef.current = true;
        targetNodeIdRef.current = nodeIdToTrack;
        const initialBand = getDesktopSafeCameraBand();
        pendingCameraTargetTransformRef.current = {
            x: 0,
            y: 0,
            k: 1,
            centerCanvas: true,
            targetCanvasX: initialBand.centerX,
            targetCanvasY: initialBand.centerY,
            expiresAt: Date.now() + 1400,
        };
        if (trackingTimerRef.current) return;
        trackingTimerRef.current = d3.timer(() => {
            if (!isTrackingRef.current || !targetNodeIdRef.current || !svgRef.current || !zoomRef.current) {
                stopTracking();
                return;
            }
            if (dimensionsRef.current.width === 0) return;

            // visibleNodesRef.current always contains the live, mutated physics coordinates
            const node = visibleNodesRef.current.find(n => n.id === targetNodeIdRef.current) ||
                visibleNodesRef.current.find(n => isSameNodeId(n.id, targetNodeIdRef.current));
            if (!node || isNaN(node.x!) || isNaN(node.y!)) return;

            const currentTransform = d3.zoomTransform(svgRef.current);
            const k = currentTransform.k;
            const liveBand = getDesktopSafeCameraBand();

            const targetTx = liveBand.centerX - k * node.x!;
            const targetTy = liveBand.centerY - k * node.y!;

            const dx = targetTx - currentTransform.x;
            const dy = targetTy - currentTransform.y;

            // Stop timer once converged to avoid idle VSync wakeups
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
                const lerpFactor = 0.08;
                const newTx = currentTransform.x + dx * lerpFactor;
                const newTy = currentTransform.y + dy * lerpFactor;

                zoomRef.current.transform(d3.select(svgRef.current), d3.zoomIdentity.translate(newTx, newTy).scale(k));
            } else {
                stopTracking();
            }
        });
    }, [stopTracking, getDesktopSafeCameraBand]);

    const syncDesktopTooltipPosition = useCallback((transform: d3.ZoomTransform, node: Node) => {
        if (isSmallScreenRef.current || !desktopTooltipRef.current || hoveredLinkRef.current?.isPinned) return;
        if (node.x === undefined || node.y === undefined || isNaN(node.x) || isNaN(node.y)) return;

        let viewport = zoomViewportCacheRef.current;
        if (!viewport) {
            const rect = containerRef.current?.getBoundingClientRect();
            viewport = {
                left: rect ? rect.left : 0,
                top: rect ? rect.top : 0,
                right: rect ? rect.right : 0,
                bottom: rect ? rect.bottom : 0,
                width: rect ? rect.width : 0,
                height: rect ? rect.height : 0,
                viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1200,
                viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
            };
        }

        const canvasX = transform.applyX(node.x);
        const canvasY = transform.applyY(node.y);
        const screenX = viewport.left + canvasX;
        const screenY = viewport.top + canvasY;

        desktopTooltipCoordsRef.current = { screenX, screenY };

        const bounds = resolveDesktopTooltipBounds(
            viewport,
            isCompactModeRef.current,
            viewport.viewportWidth,
            viewport.viewportHeight
        );
        const liveLegendBottom = !isCompactModeRef.current ? (legendRef?.current?.getBoundingClientRect().bottom ?? 0) : 0;
        const effectiveMinTop = liveLegendBottom > 0 ? Math.max(bounds.minTop, Math.round(liveLegendBottom + 12)) : bounds.minTop;
        const rightControlsMax = viewport.width > 0 ? Math.round(viewport.right - 68) : undefined;
        const effectiveMaxRight = rightControlsMax !== undefined
            ? (bounds.maxRight !== undefined ? Math.min(bounds.maxRight, rightControlsMax) : rightControlsMax)
            : bounds.maxRight;
        const measuredWidth = desktopTooltipRef.current.offsetWidth || 320;
        const { left, top } = computeDesktopTooltipPosition({
            nodeScreenX: screenX,
            nodeScreenY: screenY,
            tooltipHeight: measuredTooltipHeightRef.current || 380,
            tooltipWidth: measuredWidth,
            nodeRadius: 35,
            nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
            margin: 16,
            viewportWidth: viewport.viewportWidth,
            viewportHeight: viewport.viewportHeight,
            minTop: effectiveMinTop,
            minLeft: bounds.minLeft,
            maxRight: effectiveMaxRight,
            maxBottom: bounds.maxBottom,
        });

        desktopTooltipRef.current.style.left = `${left}px`;
        desktopTooltipRef.current.style.top = `${top}px`;
    }, []);

    const onNodeClickRef = useRef(onNodeClick);
    const onMobileBannerStepRef = useRef(onMobileBannerStep);
    const onInteractionRef = useRef(onInteraction);
    const selectedNodeRef = useRef(selectedNode);
    const peekedNodeRef = useRef(peekedNode);

    useEffect(() => {
        onNodeClickRef.current = onNodeClick;
        onMobileBannerStepRef.current = onMobileBannerStep;
        onInteractionRef.current = onInteraction;
        selectedNodeRef.current = selectedNode;
        peekedNodeRef.current = peekedNode;

        // No longer kicking the simulation on selection to maintain absolute stability.
    }, [onNodeClick, onMobileBannerStep, onInteraction, selectedNode, peekedNode]);

    // NOTE: The details useMemo + simulation restart was removed.
    // Previously, this restarted the simulation every time detailsCache changed
    // (because setDetailsCache creates a new Map reference on every write),
    // causing violent physics jitter on every node click.
    // The simulation tick handler already uses live x/y coordinates on the nodes;
    // no restart is needed for correct layout.

    useEffect(() => {
        if (!isActive) {
            simulationRef.current?.stop();
            stopTracking();
            desktopTooltipCoordsRef.current = null;
            frozenPinnedTooltipPosRef.current = null;
            zoomViewportCacheRef.current = null;
            setHoveredLink(null);
            return;
        }
        if (simulationRef.current) {
            // Coordinate Memory guard: if artist/label nodes already have fx/fy pinned from
            // a saved canvasLayout, use a minimal alpha to wake the tick handler without
            // running a full physics pass that would rotate/drift the settled web.
            const nodes = simulationRef.current.nodes();
            const artistLabelNodes = nodes.filter(n => n.type === 'artist' || n.type === 'label');
            const allPinned = artistLabelNodes.length > 0 &&
                artistLabelNodes.every(n => n.fx !== null && n.fx !== undefined &&
                    n.fy !== null && n.fy !== undefined);
            wasAllPinnedAtStartRef.current = allPinned;
            simulationRef.current.alpha(allPinned ? 0.001 : 0.3).restart();
        }
    }, [isActive, stopTracking]);

    useEffect(() => {
        return () => {
            simulationRef.current?.stop();
            stopTracking();
            if (mobileHandleDragRef.current?.rafId != null) {
                cancelAnimationFrame(mobileHandleDragRef.current.rafId);
                mobileHandleDragRef.current = null;
            }
        };
    }, [stopTracking]);



    useEffect(() => {
        if (!isLegendExpanded) {
            setIsSceneConsoleExpanded(false);
        }
    }, [isLegendExpanded]);

    useEffect(() => {
        if (!isCompactMode || !isLegendExpanded) return;
        const handleOutsideInteraction = (e: Event) => {
            const target = e.target as globalThis.Node | null;
            if (compactLegendWrapperRef.current && target && compactLegendWrapperRef.current.contains(target)) {
                return;
            }
            setIsLegendExpanded(false);
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (e.defaultPrevented || document.querySelector('[data-modal-backdrop="true"], [data-zine-overlay="true"]')) {
                    return;
                }
                e.preventDefault();
                setIsLegendExpanded(false);
            }
        };
        document.addEventListener('pointerdown', handleOutsideInteraction, true);
        document.addEventListener('mousedown', handleOutsideInteraction, true);
        window.addEventListener('keydown', handleKeyDown, true);
        return () => {
            document.removeEventListener('pointerdown', handleOutsideInteraction, true);
            document.removeEventListener('mousedown', handleOutsideInteraction, true);
            window.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [isCompactMode, isLegendExpanded]);

    const handleZoomIn = () => {
        if (svgRef.current && zoomRef.current) {
            userHasManuallyZoomedRef.current = true;
            onCameraSceneFocusChangeRef.current?.(null);
            d3.select(svgRef.current).interrupt().transition().duration(300).ease(d3.easeCubicOut).call(zoomRef.current.scaleBy, ZOOM_IN_STEP_MULTIPLIER);
        }
    };

    const handleZoomOut = () => {
        if (svgRef.current && zoomRef.current) {
            userHasManuallyZoomedRef.current = true;
            stopTracking();
            onCameraSceneFocusChangeRef.current?.(null);
            d3.select(svgRef.current).interrupt().transition().duration(300).ease(d3.easeCubicOut).call(zoomRef.current.scaleBy, ZOOM_OUT_STEP_MULTIPLIER);
        }
    };

    const handleCenter = () => {
        pendingCameraTargetTransformRef.current = null;
        if (pinnedLensRef.current || hoveredLinkRef.current?.isPinned) {
            setPinnedLensSync(null);
            if (clearNodeHoverRef.current) {
                clearNodeHoverRef.current({ forceClearPin: true });
            }
        }
        onCameraSceneFocusChangeRef.current?.(null);
        if (fitGraphToScreenRef.current) {
            fitGraphToScreenRef.current(750);
        }
    };

    const { visibleNodes, visibleLinks } = useMemo(() => {
        if (!data) return { visibleNodes: [], visibleLinks: [] };

        // All 6 legend pills (Root Artist, Artist, Label, Genre, Origin, Founded) use uniform
        // non-destructive 0.05 opacity + pointer-events: none knockback so toggling any pill
        // never removes DOM nodes, cascades to drop petals, or wakes simulation physics.
        const finalVisibleNodes = Array.from(
            data.nodes.reduce((acc, node) => {
                const nodeIdStrLower = String(node.id).toLowerCase();
                if (!acc.has(nodeIdStrLower)) {
                    acc.set(nodeIdStrLower, node);
                }
                return acc;
            }, new Map<string, Node>()).values()
        );
        const finalVisibleNodeIds = new Set(finalVisibleNodes.map(n => String((n as Node).id).toLowerCase()));
        const finalVisibleLinks = data.links
            .filter(link => {
                if (!link.source || !link.target) return false;
                const sourceId = String(typeof link.source === 'string' ? link.source : (link.source as Node).id || '').toLowerCase();
                const targetId = String(typeof link.target === 'string' ? link.target : (link.target as Node).id || '').toLowerCase();
                return sourceId && targetId && finalVisibleNodeIds.has(sourceId) && finalVisibleNodeIds.has(targetId);
            })
            .map(link => {
                // Preserve object references if they exist, otherwise use IDs
                // This prevents the 'undefined' coordinate bug in the tick function
                return {
                    ...link,
                    source: link.source,
                    target: link.target
                };
            });
        return { visibleNodes: finalVisibleNodes, visibleLinks: finalVisibleLinks };
    }, [data]);

    const visibleNodesRef = useRef(visibleNodes);
    const nodeDegreesRef = useRef<Map<string, number>>(new Map());
    const prevArtistIdsRef = useRef<Set<string>>(new Set());
    const prevLayoutSignatureRef = useRef<string>("");
    const prevGeometrySignatureRef = useRef<string>("");
    useEffect(() => {
        visibleNodesRef.current = visibleNodes;
    }, [visibleNodes, selectedNode, peekedNode]);

    const sceneDuplicateMap = useMemo(() => computeSceneDuplicateNodeMap(visibleNodes, visibleLinks), [visibleNodes, visibleLinks]);
    const liveDuplicateState = useMemo(
        () => computeLiveSceneDuplicateState(visibleNodes, visibleLinks, dimmedSceneIds, dimmedDuplicateSceneIds),
        [visibleNodes, visibleLinks, dimmedSceneIds, dimmedDuplicateSceneIds]
    );
    const resolvedSceneDuplicateCounts = useMemo(() => {
        if (sceneDuplicateCounts) return sceneDuplicateCounts;
        return liveDuplicateState.displayDuplicateCounts;
    }, [sceneDuplicateCounts, liveDuplicateState]);

    const dimmedDuplicateNodeIdsSet = liveDuplicateState.dimmedNodeIdsSet;
    const dimmedDuplicateNodeIdsRef = useRef<Set<string>>(dimmedDuplicateNodeIdsSet);
    dimmedDuplicateNodeIdsRef.current = dimmedDuplicateNodeIdsSet;

    const curatedSceneItems = useMemo(() => {
        return (scenes || [])
            .map((scene, idx) => ({
                scene,
                sceneKey: scene.sceneId || scene.id || `scene-${idx + 1}`,
                displayName: getSceneDisplayName(scene, idx),
                isMapped: (scene.graphData?.nodes?.length ?? 0) > 0,
            }))
            .filter((item) => item.isMapped);
    }, [scenes]);
    const curatedScenesCount = curatedSceneItems.length;
    const hasCuratedScenes = curatedScenesCount >= 1;
    const hasCuratedScenesRef = useRef(hasCuratedScenes);
    hasCuratedScenesRef.current = hasCuratedScenes;
    const hasMultiSceneControls = curatedScenesCount >= 2;
    const hasMultiSceneControlsRef = useRef(hasMultiSceneControls);
    hasMultiSceneControlsRef.current = hasMultiSceneControls;
    const visibleCuratedScenesCount = useMemo(
        () => curatedSceneItems.filter((item) => !dimmedSceneIdsSet.has(item.sceneKey)).length,
        [curatedSceneItems, dimmedSceneIdsSet]
    );
    const curatedSceneItemsRef = useRef(curatedSceneItems);
    curatedSceneItemsRef.current = curatedSceneItems;

    const atlasOverlayRef = useRef<HTMLDivElement | null>(null);
    const atlasLabelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());
    const atlasAnchorsRef = useRef<Map<string, AtlasSceneAnchor>>(new Map());
    const atlasReferenceFocusKRef = useRef<number>(0.95);
    const atlasSuppressed = useMemo(
        () =>
            shouldSuppressAtlasLabels({
                curatedScenesCount,
                isMagazineViewOpen,
                hoveredNodeId,
                hasHoveredLink: Boolean(hoveredLink),
                hasPinnedLens: Boolean(pinnedLens),
                searchQuery,
                isSmallScreen,
                hasMobileBannerOpen: Boolean(isSmallScreen && hoveredLink),
            }),
        [curatedScenesCount, isMagazineViewOpen, hoveredNodeId, hoveredLink, pinnedLens, searchQuery, isSmallScreen]
    );
    const atlasSuppressedRef = useRef(atlasSuppressed);
    atlasSuppressedRef.current = atlasSuppressed;

    const recomputeAtlasAnchorsAndFocusK = useCallback(() => {
        const items = curatedSceneItemsRef.current;
        if (items.length < 1) {
            atlasAnchorsRef.current = new Map();
            return;
        }
        const anchors = computeAtlasSceneAnchors(items, visibleNodesRef.current);
        atlasAnchorsRef.current = anchors;

        const widths: number[] = [];
        const heights: number[] = [];
        anchors.forEach((a) => {
            widths.push(a.width);
            heights.push(a.height);
        });
        widths.sort((a, b) => a - b);
        heights.sort((a, b) => a - b);
        const midIdx = Math.floor(widths.length / 2);
        const medianW = widths.length > 0 ? widths[midIdx] : 900;
        const medianH = heights.length > 0 ? heights[midIdx] : 800;

        const vw = dimensionsRef.current.width || (isSmallScreenRef.current ? 390 : 920);
        const vh = dimensionsRef.current.height || (isSmallScreenRef.current ? 780 : 760);
        const focusCam = computeCameraFraming({
            viewportWidth: vw,
            viewportHeight: vh,
            minX: 1000 - medianW / 2,
            maxX: 1000 + medianW / 2,
            minY: 1000 - medianH / 2,
            maxY: 1000 + medianH / 2,
            isSmallScreen: isSmallScreenRef.current,
            isCompactMode: isCompactModeRef.current,
            hasLeftMobileRail: isSmallScreenRef.current && hasMultiSceneControlsRef.current,
            mode: 'focus',
            topObstructionHeight: (!isSmallScreenRef.current && !isCompactModeRef.current) ? getLiveDesktopLegendBottom() : undefined,
        });
        atlasReferenceFocusKRef.current = focusCam.k;
    }, [getLiveDesktopLegendBottom]);

    const syncAtlasSceneLabels = useCallback((transform?: d3.ZoomTransform) => {
        const els = atlasLabelElsRef.current;
        if (els.size === 0) return;
        const t = transform ?? (svgRef.current ? d3.zoomTransform(svgRef.current) : d3.zoomIdentity);
        const baseZoomOpacity = atlasSuppressedRef.current
            ? 0
            : computeAtlasLabelOpacity(t.k, atlasReferenceFocusKRef.current);
        const desktopSafeTop =
            !isSmallScreenRef.current && !isCompactModeRef.current
                ? computeDesktopSafeCameraBand({
                      viewportWidth: dimensionsRef.current.width || 920,
                      viewportHeight: dimensionsRef.current.height || 760,
                      isSmallScreen: false,
                      isCompactMode: false,
                      liveLegendBottomInCanvas: getLiveDesktopLegendBottom(),
                  }).safeTop
                : 0;

        els.forEach((el, sceneKey) => {
            const anchor = atlasAnchorsRef.current.get(sceneKey);
            if (!anchor) {
                el.style.opacity = '0';
                return;
            }
            const screenX = t.x + anchor.anchorWorldX * t.k;
            const screenY = t.y + anchor.anchorWorldY * t.k - ATLAS_LABEL_SCREEN_LIFT;
            let legendFade = 1;
            if (desktopSafeTop > 0 && screenY < desktopSafeTop - 8) {
                const topFadeSpan = 20;
                legendFade = Math.max(0, Math.min(1, (screenY - (desktopSafeTop - 8 - topFadeSpan)) / topFadeSpan));
            }
            const dimMultiplier = dimmedSceneIdsRef.current.has(sceneKey) ? 0.35 : 1;
            const finalOpacity = baseZoomOpacity * legendFade * dimMultiplier;
            const { maxWidth, compact, badgeOnly } = computeAtlasLabelLayout(anchor.neighborWorldGap, t.k);
            el.style.transform = `translate3d(${Math.round(screenX * 10) / 10}px, ${Math.round(screenY * 10) / 10}px, 0) translate(-50%, -100%)`;
            el.style.opacity = String(Math.round(finalOpacity * 1000) / 1000);
            el.style.maxWidth = badgeOnly ? 'none' : `${maxWidth}px`;
            el.setAttribute('data-badge-only', badgeOnly ? 'true' : 'false');
            el.setAttribute('data-compact', compact ? 'true' : 'false');
        });
    }, [getLiveDesktopLegendBottom]);

    const recomputeAtlasAnchorsAndFocusKRef = useRef(recomputeAtlasAnchorsAndFocusK);
    recomputeAtlasAnchorsAndFocusKRef.current = recomputeAtlasAnchorsAndFocusK;
    const syncAtlasSceneLabelsRef = useRef(syncAtlasSceneLabels);
    syncAtlasSceneLabelsRef.current = syncAtlasSceneLabels;

    useEffect(() => {
        recomputeAtlasAnchorsAndFocusK();
        syncAtlasSceneLabels();
    }, [
        curatedSceneItems,
        visibleNodes,
        dimensions.width,
        dimensions.height,
        isSmallScreen,
        isCompactMode,
        atlasSuppressed,
        dimmedSceneIds,
        cameraFocusedSceneId,
        activeSceneId,
        recomputeAtlasAnchorsAndFocusK,
        syncAtlasSceneLabels,
    ]);

    useEffect(() => {
        if (!hasMultiSceneControls) {
            setIsSceneConsoleExpanded(false);
        }
    }, [hasMultiSceneControls]);

    useEffect(() => {
        setIsSceneConsoleExpanded(false);
    }, [isCompactMode]);

    // Auto-clear any pinned tooltip/lens if its scene becomes dimmed, its duplicate is dimmed,
    // its legend filter is turned off, search becomes active, or the node is removed from visibleNodes.
    useEffect(() => {
        const pinned = pinnedLensRef.current;
        if (!pinned) return;
        const stillVisible = visibleNodes.find((n) => n.id === pinned.node.id);
        const isFilteredOut = stillVisible ? isNodeFilteredOut(stillVisible, activeFilters, seedArtists) : true;
        if (
            !stillVisible ||
            isNodeInDimmedScene(stillVisible, dimmedSceneIdsSet) ||
            isNodeDimmedDuplicate(stillVisible, dimmedDuplicateNodeIdsSet) ||
            isFilteredOut ||
            searchQuery.trim().length > 0
        ) {
            setPinnedLensSync(null);
            clearNodeHoverRef.current({ forceClearPin: true });
        }
    }, [dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists, searchQuery, visibleNodes, setPinnedLensSync]);

    const selectionHighlightIds = useMemo(() => {
        if (isPassiveSelection) return null;
        const activeInteractionNode = resolveVisibleTwinNode(
            selectedNode || peekedNode,
            visibleNodes,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet,
            activeFilters,
            seedArtists
        );
        if (!activeInteractionNode) return null;
        const visibleNodeByIdMap = new Map<string, Node>(visibleNodes.map(n => [n.id, n]));
        const selectedIdStr = String(activeInteractionNode.id);
        const hasSceneNs = selectedIdStr.includes('::');
        const canonSelected = stripSceneNamespace(activeInteractionNode.canonicalId || selectedIdStr);

        const highlighted = new Set<string>([
            selectedIdStr,
            selectedIdStr.toLowerCase(),
        ]);

        if (!hasSceneNs) {
            highlighted.add(normalizeArtistId(selectedIdStr));
            highlighted.add(canonSelected);
            highlighted.add(canonSelected.toLowerCase());
            highlighted.add(normalizeArtistId(canonSelected));
            visibleNodes.forEach(n => {
                if (isSameNodeId(n.id, selectedIdStr)) {
                    highlighted.add(String(n.id));
                    highlighted.add(String(n.id).toLowerCase());
                }
            });
        }

        const primaryConnections = new Set<string>();
        visibleLinks.forEach(link => {
            const sRaw = String(typeof link.source === 'string' ? link.source : (link.source as Node).id);
            const tRaw = String(typeof link.target === 'string' ? link.target : (link.target as Node).id);
            const sNode = visibleNodeByIdMap.get(sRaw);
            const tNode = visibleNodeByIdMap.get(tRaw);
            if (
                isLinkInDimmedScene(link, sNode, tNode, dimmedSceneIdsSet) ||
                isLinkDimmedDuplicate(link, sNode, tNode, dimmedDuplicateNodeIdsSet) ||
                isLinkFilteredOut(link, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)
            ) {
                return;
            }
            const sourceId = sRaw;
            const targetId = tRaw;
            const canonSource = stripSceneNamespace(sourceId);
            const canonTarget = stripSceneNamespace(targetId);

            let isSourceSelected = false;
            let isTargetSelected = false;

            if (hasSceneNs) {
                isSourceSelected = sourceId.toLowerCase() === selectedIdStr.toLowerCase();
                isTargetSelected = targetId.toLowerCase() === selectedIdStr.toLowerCase();
            } else {
                isSourceSelected = highlighted.has(sourceId) || highlighted.has(sourceId.toLowerCase()) || highlighted.has(normalizeArtistId(canonSource));
                isTargetSelected = highlighted.has(targetId) || highlighted.has(targetId.toLowerCase()) || highlighted.has(normalizeArtistId(canonTarget));
            }

            if (isSourceSelected) {
                highlighted.add(targetId);
                highlighted.add(targetId.toLowerCase());
                primaryConnections.add(targetId);
                primaryConnections.add(targetId.toLowerCase());
                if (!hasSceneNs) {
                    highlighted.add(normalizeArtistId(canonTarget));
                    primaryConnections.add(normalizeArtistId(canonTarget));
                }
            }
            if (isTargetSelected) {
                highlighted.add(sourceId);
                highlighted.add(sourceId.toLowerCase());
                primaryConnections.add(sourceId);
                primaryConnections.add(sourceId.toLowerCase());
                if (!hasSceneNs) {
                    highlighted.add(normalizeArtistId(canonSource));
                    primaryConnections.add(normalizeArtistId(canonSource));
                }
            }
        });
        if (activeInteractionNode.type !== 'artist') return highlighted;
        visibleLinks.forEach(link => {
            // When scene-namespaced, do not expand 2nd-degree neighbors through cross-scene bridges
            // so that the other scene's intra-scene constellation stays dimmed.
            if (hasSceneNs && link.isCrossSceneBridge) return;

            const sRaw = String(typeof link.source === 'string' ? link.source : (link.source as Node).id);
            const tRaw = String(typeof link.target === 'string' ? link.target : (link.target as Node).id);
            const sNode = visibleNodeByIdMap.get(sRaw);
            const tNode = visibleNodeByIdMap.get(tRaw);
            if (
                isLinkInDimmedScene(link, sNode, tNode, dimmedSceneIdsSet) ||
                isLinkDimmedDuplicate(link, sNode, tNode, dimmedDuplicateNodeIdsSet) ||
                isLinkFilteredOut(link, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)
            ) {
                return;
            }
            const sourceId = sRaw;
            const targetId = tRaw;

            if (hasSceneNs) {
                const activeSceneId = activeInteractionNode.sceneId;
                const sourceNode = visibleNodes.find(n => n.id.toLowerCase() === sourceId.toLowerCase());
                const targetNode = visibleNodes.find(n => n.id.toLowerCase() === targetId.toLowerCase());
                if (activeSceneId && (sourceNode?.sceneId !== activeSceneId || targetNode?.sceneId !== activeSceneId)) {
                    return;
                }
            }

            const isSourcePrimary = primaryConnections.has(sourceId) || primaryConnections.has(sourceId.toLowerCase());
            const isTargetPrimary = primaryConnections.has(targetId) || primaryConnections.has(targetId.toLowerCase());

            if (isSourcePrimary) {
                highlighted.add(targetId);
                highlighted.add(targetId.toLowerCase());
                if (!hasSceneNs) highlighted.add(normalizeArtistId(stripSceneNamespace(targetId)));
            }
            if (isTargetPrimary) {
                highlighted.add(sourceId);
                highlighted.add(sourceId.toLowerCase());
                if (!hasSceneNs) highlighted.add(normalizeArtistId(stripSceneNamespace(sourceId)));
            }
        });
        return highlighted;
    }, [selectedNode, peekedNode, visibleLinks, visibleNodes, isPassiveSelection, activeSceneId, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists]);

    const selectionHighlightIdsRef = useRef<Set<string> | null>(null);
    useEffect(() => {
        selectionHighlightIdsRef.current = selectionHighlightIds;
    }, [selectionHighlightIds]);

    const highlightedNodesRef = useRef<Set<string>>(new Set());
    useEffect(() => {
        highlightedNodesRef.current = highlightedNodes;
    }, [highlightedNodes]);

    const searchQueryRef = useRef(searchQuery);
    useEffect(() => {
        searchQueryRef.current = searchQuery;
    }, [searchQuery]);

    useEffect(() => {
        const trimmedQuery = searchQuery.trim();
        if (!trimmedQuery) {
            setHighlightedNodes(new Set());
            return;
        }
        const query = trimmedQuery.toLowerCase();
        const newHighlighted = new Set<string>();
        visibleNodes.forEach(node => {
            // Mirror Legend filter 1:1: skip nodes inside dimmed scenes, dimmed duplicates, or filtered-out legend categories so search never pans to ghost nodes
            if (isNodeInDimmedScene(node, dimmedSceneIdsSet)) return;
            if (isNodeDimmedDuplicate(node, dimmedDuplicateNodeIdsSet)) return;
            if (isNodeFilteredOut(node, activeFilters, seedArtists)) return;
            // Match against both the display label (title-cased) and the raw canonical id slug
            const canonId = stripSceneNamespace(String(node.canonicalId || node.id));
            const displayName = (node.label || canonId).replace(/-/g, ' ');
            if (displayName.toLowerCase().includes(query) || canonId.toLowerCase().includes(query)) {
                newHighlighted.add(String(node.id));
                newHighlighted.add(String(node.id).toLowerCase());
                newHighlighted.add(canonId);
                newHighlighted.add(canonId.toLowerCase());
                newHighlighted.add(normalizeArtistId(canonId));
            }
        });
        setHighlightedNodes(newHighlighted);
    }, [searchQuery, visibleNodes, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists]);

    // Set tracking target when search highlight changes
    useEffect(() => {
        if (highlightedNodes.size > 0) {
            const [matchedId] = highlightedNodes;
            onCameraSceneFocusChangeRef.current?.(null);
            startTracking(String(matchedId));
        }
    }, [highlightedNodes, startTracking]);

    // Consolidated ResizeObserver: tracks both canvas dimensions and compact legend threshold (< 620px single-scene; < 680px multi-scene).
    // Strictly guarded on width > 0 && height > 0 so display:none subpage detours never zero state or flip compact mode.
    useEffect(() => {
        const targetEl = svgRef.current?.parentElement || containerRef.current;
        if (!targetEl) return;
        const resizeObserver = new ResizeObserver(entries => {
            if (entries[0]) {
                const { width, height } = entries[0].contentRect;
                if (width > 0 && height > 0) {
                    const prevWidth = dimensionsRef.current.width;
                    const prevHeight = dimensionsRef.current.height;
                    const didResize = Math.abs(width - prevWidth) > 1 || Math.abs(height - prevHeight) > 1;
                    dimensionsRef.current = { width, height };
                    setDimensions(prev => (prev.width === width && prev.height === height ? prev : { width, height }));
                    const threshold = hasMultiSceneControlsRef.current ? 680 : 620;
                    const next = width < threshold;
                    isCompactModeRef.current = next;
                    setIsCompactMode(prev => (prev === next ? prev : next));
                    if (didResize && !isSmallScreenRef.current && pinnedLensRef.current && hoveredLinkRef.current?.isPinned) {
                        frozenPinnedTooltipPosRef.current = null;
                        const pinnedId = pinnedLensRef.current.node.id;
                        const liveNode =
                            visibleNodesRef.current.find(n => n.id === pinnedId) ||
                            visibleNodesRef.current.find(n => isSameNodeId(n.id, pinnedId)) ||
                            pinnedLensRef.current.node;
                        const targetPos = resolveNodeTargetCanvasPos(liveNode);
                        const rect = containerRef.current?.getBoundingClientRect();
                        if (targetPos) {
                            desktopTooltipCoordsRef.current = {
                                screenX: (rect ? rect.left : 0) + targetPos.canvasX,
                                screenY: (rect ? rect.top : 0) + targetPos.canvasY,
                            };
                        } else if (svgRef.current && typeof liveNode.x === 'number' && typeof liveNode.y === 'number' && !Number.isNaN(liveNode.x) && !Number.isNaN(liveNode.y)) {
                            const t = d3.zoomTransform(svgRef.current);
                            desktopTooltipCoordsRef.current = {
                                screenX: (rect ? rect.left : 0) + t.applyX(liveNode.x),
                                screenY: (rect ? rect.top : 0) + t.applyY(liveNode.y),
                            };
                        }
                    }
                    if (
                        focusSceneClusterRef.current &&
                        shouldReframeOnInitialResize({
                            isSmallScreen: isSmallScreenRef.current,
                            hasInitialCentered: hasInitialCentered.current,
                            userHasManuallyZoomed: userHasManuallyZoomedRef.current,
                            initialCenteredAt: initialCenteredAtRef.current,
                            now: Date.now(),
                            nextWidth: width,
                            nextIsCompactMode: next,
                            lastCenteredViewport: lastCenteredViewportRef.current,
                        })
                    ) {
                        focusSceneClusterRef.current(activeSceneIdRef.current || 'scene-1', 0);
                    }
                }
            }
        });
        resizeObserver.observe(targetEl);
        return () => resizeObserver.disconnect();
    }, []);

    useEffect(() => {
        if (dimensions.width <= 0) return;
        const threshold = hasMultiSceneControls ? 680 : 620;
        const next = dimensions.width < threshold;
        isCompactModeRef.current = next;
        setIsCompactMode(prev => (prev === next ? prev : next));
    }, [dimensions.width, hasMultiSceneControls]);

    const dimensionsRef = useRef(dimensions);
    useEffect(() => {
        dimensionsRef.current = dimensions;
    }, [dimensions]);

    const isCompactModeRef = useRef(isCompactMode);
    useEffect(() => {
        isCompactModeRef.current = isCompactMode;
        onCompactModeChange?.(isCompactMode);
    }, [isCompactMode, onCompactModeChange]);

    const isSmallScreenRef = useRef(isSmallScreen);
    useEffect(() => {
        isSmallScreenRef.current = isSmallScreen;
    }, [isSmallScreen]);

    const fitGraphToScreenRef = useRef<((duration?: number) => boolean) | null>(null);

    const fitGraphToScreen = useCallback((duration: number = 1000): boolean => {
        if (!svgRef.current || !zoomRef.current || dimensionsRef.current.width === 0 || visibleNodesRef.current.length === 0) return false;
        stopTracking();
        const width = dimensionsRef.current.width;
        const height = dimensionsRef.current.height;

        const dimmedSet = dimmedSceneIdsRef.current;
        const dimmedDupSet = dimmedDuplicateNodeIdsRef.current;
        const nonDimmedNodes = dimmedSet.size > 0
            ? visibleNodesRef.current.filter(n => !isNodeInDimmedScene(n, dimmedSet))
            : visibleNodesRef.current;
        const activeVisibleNodes = dimmedDupSet.size > 0
            ? nonDimmedNodes.filter(n => !isNodeDimmedDuplicate(n, dimmedDupSet))
            : nonDimmedNodes;
        const targetNodes = activeVisibleNodes.length > 0
            ? activeVisibleNodes
            : (nonDimmedNodes.length > 0 ? nonDimmedNodes : visibleNodesRef.current);
        const { minX, maxX, minY, maxY, validCount: validNodesCount } = computeNodesVisualBounds(targetNodes);

        if (validNodesCount === 0) return false;

        const includeAtlasHeadroom = hasCuratedScenesRef.current;
        const { k, tx, ty } = computeCameraFraming({
            viewportWidth: width,
            viewportHeight: height,
            minX,
            maxX,
            minY: includeAtlasHeadroom ? minY - ATLAS_LABEL_WORLD_CLEARANCE : minY,
            maxY,
            isSmallScreen: isSmallScreenRef.current,
            isCompactMode: isCompactModeRef.current,
            hasLeftMobileRail: isSmallScreenRef.current && hasMultiSceneControlsRef.current,
            mode: 'fit',
            topObstructionHeight: (!isSmallScreenRef.current && !isCompactModeRef.current) ? getLiveDesktopLegendBottom() : undefined,
            extraTopScreenPadding: includeAtlasHeadroom ? ATLAS_LABEL_FIT_TOP_PADDING : undefined,
        });

        lastCenteredViewportRef.current = {
            width,
            height,
            isCompactMode: isCompactModeRef.current,
        };

        if (duration === 0) {
            zoomRef.current.transform(d3.select(svgRef.current), d3.zoomIdentity.translate(tx, ty).scale(k));
        } else {
            d3.select(svgRef.current).interrupt().transition().duration(duration).ease(d3.easeCubicInOut).call(zoomRef.current.transform as any, d3.zoomIdentity.translate(tx, ty).scale(k));
        }
        return true;
    }, []);

    const focusSceneCluster = useCallback((targetSceneId: string, duration: number = 750): boolean => {
        if (!svgRef.current || !zoomRef.current || dimensionsRef.current.width === 0) return false;
        stopTracking();
        const width = dimensionsRef.current.width;
        const height = dimensionsRef.current.height;

        let targetIndex = -1;
        if (scenes && scenes.length > 0) {
            targetIndex = scenes.findIndex((s, idx) => (s.sceneId || s.id || `scene-${idx + 1}`) === targetSceneId);
        }
        if (targetIndex === -1) {
            const match = targetSceneId.match(/^scene-(\d+)$/i);
            if (match) targetIndex = parseInt(match[1], 10) - 1;
        }

        const clusterNodes = visibleNodesRef.current.filter(n => {
            if (n.sceneId && n.sceneId === targetSceneId) return true;
            if (n.id && n.id.startsWith(targetSceneId + '::')) return true;
            if (targetIndex >= 0 && n.sceneIndex === targetIndex) return true;
            if (targetIndex === 0 && !n.sceneId && n.sceneIndex === undefined && !String(n.id || '').includes('::')) return true;
            return false;
        });

        let { minX, maxX, minY, maxY, validCount } = computeNodesVisualBounds(clusterNodes);

        if (validCount === 0) {
            // V45 / Rule 44: When target scene has 0 nodes (uncurated / idle) and settled nodes exist,
            // fit the existing settled scenes to screen so the constellation remains visible.
            const settledNodes = visibleNodesRef.current.filter(n => n.x !== undefined && n.y !== undefined && !isNaN(n.x) && !isNaN(n.y));
            if (settledNodes.length > 0) {
                return fitGraphToScreen(duration);
            }
            const fallbackIdx = targetIndex >= 0 ? targetIndex : 0;
            const center = getSceneCenterOffset(fallbackIdx);
            minX = center.x - 350;
            maxX = center.x + 350;
            minY = center.y - 350;
            maxY = center.y + 350;
        }

        let focusCenterX: number | undefined;
        let focusCenterY: number | undefined;
        if (isSmallScreenRef.current && validCount > 0) {
            const positionedSeeds = clusterNodes.filter(
                n =>
                    isNodeSeedInOwnScene(n, seedArtistsRef.current) &&
                    typeof n.x === 'number' &&
                    typeof n.y === 'number' &&
                    !isNaN(n.x) &&
                    !isNaN(n.y)
            );
            if (positionedSeeds.length > 0) {
                focusCenterX = positionedSeeds.reduce((sum, n) => sum + (n.x as number), 0) / positionedSeeds.length;
                focusCenterY = positionedSeeds.reduce((sum, n) => sum + (n.y as number), 0) / positionedSeeds.length;
            }
        }

        const { k, tx, ty } = computeCameraFraming({
            viewportWidth: width,
            viewportHeight: height,
            minX,
            maxX,
            minY,
            maxY,
            isSmallScreen: isSmallScreenRef.current,
            isCompactMode: isCompactModeRef.current,
            hasLeftMobileRail: isSmallScreenRef.current && hasMultiSceneControlsRef.current,
            mode: 'focus',
            focusCenterX,
            focusCenterY,
            topObstructionHeight: (!isSmallScreenRef.current && !isCompactModeRef.current) ? getLiveDesktopLegendBottom() : undefined,
        });

        lastCenteredViewportRef.current = {
            width,
            height,
            isCompactMode: isCompactModeRef.current,
        };

        if (duration === 0) {
            pendingCameraTargetTransformRef.current = null;
            zoomRef.current.transform(d3.select(svgRef.current), d3.zoomIdentity.translate(tx, ty).scale(k));
        } else {
            hasInitialCentered.current = true;
            const currentTransform = d3.zoomTransform(svgRef.current);
            const curCx = (width / 2 - currentTransform.x) / currentTransform.k;
            const curCy = (height / 2 - currentTransform.y) / currentTransform.k;
            const targetCx = (width / 2 - tx) / k;
            const targetCy = (height / 2 - ty) / k;
            const worldDist = Math.hypot(targetCx - curCx, targetCy - curCy);
            const effectiveDuration = computeSceneJumpDuration(worldDist, duration === 750 ? 700 : duration);
            pendingCameraTargetTransformRef.current = { x: tx, y: ty, k, expiresAt: Date.now() + effectiveDuration + 150 };
            d3.select(svgRef.current).interrupt().transition().duration(effectiveDuration).ease(d3.easeCubicInOut).call(zoomRef.current.transform as any, d3.zoomIdentity.translate(tx, ty).scale(k));
        }
        return true;
    }, [scenes, fitGraphToScreen, getLiveDesktopLegendBottom]);

    const focusSceneClusterRef = useRef(focusSceneCluster);
    useEffect(() => {
        focusSceneClusterRef.current = focusSceneCluster;
    }, [focusSceneCluster]);

    const lastFocusedClusterTimestampRef = useRef<number>(0);
    useEffect(() => {
        if (focusedSceneCluster && focusedSceneCluster.timestamp > lastFocusedClusterTimestampRef.current) {
            lastFocusedClusterTimestampRef.current = focusedSceneCluster.timestamp;
            if (pinnedLensRef.current || hoveredLinkRef.current?.isPinned) {
                setPinnedLensSync(null);
                if (clearNodeHoverRef.current) {
                    clearNodeHoverRef.current({ forceClearPin: true });
                }
            }
            focusSceneCluster(focusedSceneCluster.sceneId, 750);
        }
    }, [focusedSceneCluster, focusSceneCluster]);

    // Pure viewport pan on mobile when an initial node tap is obstructed by the top snippet or bottom nav bar,
    // or when stepping across Artists/Labels in the mobile banner rail.
    // Consumes pendingMobileTapPanRef once so expanding the sheet or background cache refreshes never re-pan.
    useLayoutEffect(() => {
        if (!isSmallScreen || !hoveredLink || !pendingMobileTapPanRef.current) return;
        if (hoveredLink.nodeId && pendingMobileTapPanRef.current.nodeId !== hoveredLink.nodeId) return;

        const req = pendingMobileTapPanRef.current;
        pendingMobileTapPanRef.current = null;

        if (!svgRef.current || !zoomRef.current || !containerRef.current || !mobileBannerRef.current) return;

        const containerRect = containerRef.current.getBoundingClientRect();
        const bannerRect = mobileBannerRef.current.getBoundingClientRect();
        const snippetBottom =
            bannerRect.height > 0
                ? bannerRect.bottom - containerRect.top
                : mobileBannerRef.current.offsetHeight;
        if (!Number.isFinite(snippetBottom) || snippetBottom <= 0) return;

        const navEl = typeof document !== 'undefined' ? document.querySelector('[data-testid="mobile-bottom-nav"]') : null;
        const navRect = navEl?.getBoundingClientRect();
        const fallbackHeight = containerRect.height > 0 ? containerRect.height : dimensionsRef.current.height;
        const bottomNavTop =
            navRect && navRect.height > 0
                ? navRect.top - containerRect.top
                : fallbackHeight - 64;

        const liveNode = visibleNodesRef.current.find(n => String(n.id) === req.nodeId);
        const worldX = typeof liveNode?.x === 'number' && !Number.isNaN(liveNode.x) ? liveNode.x : req.worldX;
        const worldY = typeof liveNode?.y === 'number' && !Number.isNaN(liveNode.y) ? liveNode.y : req.worldY;
        const transform = d3.zoomTransform(svgRef.current);
        const nodeScreenX = transform.x + transform.k * worldX;
        const nodeScreenY = transform.y + transform.k * worldY;
        const width = containerRect.width > 0 ? containerRect.width : dimensionsRef.current.width;

        let nextTx = transform.x;
        let nextTy = transform.y;

        if (req.centerVerticalInSafeBand && width > 0 && Number.isFinite(worldX) && Number.isFinite(worldY) && bottomNavTop > snippetBottom) {
            nextTx = width / 2 - transform.k * worldX;
            nextTy = (snippetBottom + bottomNavTop) / 2 - transform.k * worldY;
        } else {
            const pan = computeMobileSnippetObstructionPan({
                nodeScreenY,
                snippetBottom,
                bottomNavTop,
                currentTx: transform.x,
                currentTy: transform.y,
                currentK: transform.k,
            });

            nextTy = pan ? pan.nextTy : transform.y;

            if (req.centerHorizontal && width > 0 && Number.isFinite(worldX)) {
                if (Math.abs(nodeScreenX - width / 2) > 24 || nodeScreenX < 40 || nodeScreenX > width - 40) {
                    nextTx = width / 2 - transform.k * worldX;
                }
                // If node is off-screen below bottomNavTop (so obstruction check didn't trigger), center vertically inside the safe band too
                if (!pan && Number.isFinite(worldY) && nodeScreenY > bottomNavTop - 48) {
                    const safeCenterY = (snippetBottom + bottomNavTop) / 2;
                    nextTy = safeCenterY - transform.k * worldY;
                }
            }
        }

        if (Math.abs(nextTx - transform.x) < 1 && Math.abs(nextTy - transform.y) < 1) return;

        stopTracking();
        d3.select(svgRef.current)
            .transition()
            .duration(350)
            .ease(d3.easeCubicOut)
            .call(
                zoomRef.current.transform as any,
                d3.zoomIdentity.translate(nextTx, nextTy).scale(transform.k)
            );
    }, [hoveredLink?.nodeId, hoveredLink?.sourceId, isSmallScreen, stopTracking]);

    useEffect(() => {
        fitGraphToScreenRef.current = fitGraphToScreen;
    }, [fitGraphToScreen]);

    const hasInitialCentered = useRef(false);
    const userHasManuallyZoomedRef = useRef(false);
    const initialCenteredAtRef = useRef<number>(0);
    const lastCenteredViewportRef = useRef<{ width: number; height: number; isCompactMode: boolean } | null>(null);

    // Reset initial centering flag when nodes are completely emptied (e.g. project reset or curation start)
    useEffect(() => {
        if (!data?.nodes || data.nodes.length === 0) {
            hasInitialCentered.current = false;
            userHasManuallyZoomedRef.current = false;
            initialCenteredAtRef.current = 0;
            lastCenteredViewportRef.current = null;
        }
    }, [data?.nodes]);

    const detectedSceneCount = useMemo(() => {
        if (scenes && scenes.length > 0) return scenes.length;
        if (!data?.nodes || data.nodes.length === 0) return 1;
        const indices = data.nodes.map(n => n.sceneIndex ?? 0);
        return Math.max(1, Math.max(...indices) + 1);
    }, [scenes, data?.nodes]);

    const lastSceneCountRef = useRef(detectedSceneCount);

    // Count scenes that actually have mapped nodes or are completed
    const mappedSceneCount = useMemo(() => {
        if (scenes && scenes.length > 0) {
            return scenes.filter(s => (s.graphData?.nodes?.length ?? 0) > 0 || s.status === 'completed').length;
        }
        return 0;
    }, [scenes]);

    const prevMappedSceneCountRef = useRef(0);

    useEffect(() => {
        if (lastSceneCountRef.current !== detectedSceneCount) {
            const prevCount = lastSceneCountRef.current;
            lastSceneCountRef.current = detectedSceneCount;
            if (detectedSceneCount > prevCount) {
                const targetScene = activeSceneId || `scene-${detectedSceneCount}`;
                focusSceneCluster(targetScene, 750);
            } else if (fitGraphToScreenRef.current) {
                fitGraphToScreenRef.current(750);
            }
        }
    }, [detectedSceneCount, activeSceneId, focusSceneCluster]);

    // V45.1 (Phase B2.3): When upfront batch curation transitions mapped scenes from 0 -> >0,
    // automatically focus on Scene 1 so the Connections panel centers on the primary cluster immediately.
    useEffect(() => {
        if (prevMappedSceneCountRef.current === 0 && mappedSceneCount > 0) {
            prevMappedSceneCountRef.current = mappedSceneCount;
            if (zoomRef.current && dimensionsRef.current.width > 0) {
                const centered = focusSceneCluster(activeSceneId || 'scene-1', 0);
                if (centered && areArtistLabelNodesPinned(visibleNodesRef.current)) {
                    hasInitialCentered.current = true;
                    if (initialCenteredAtRef.current === 0) initialCenteredAtRef.current = Date.now();
                }
            } else {
                setTimeout(() => {
                    if (zoomRef.current && dimensionsRef.current.width > 0) {
                        const centered = focusSceneCluster(activeSceneId || 'scene-1', 0);
                        if (centered && areArtistLabelNodesPinned(visibleNodesRef.current)) {
                            hasInitialCentered.current = true;
                            if (initialCenteredAtRef.current === 0) initialCenteredAtRef.current = Date.now();
                        }
                    }
                }, 50);
            }
        } else {
            prevMappedSceneCountRef.current = mappedSceneCount;
        }
    }, [mappedSceneCount, activeSceneId, focusSceneCluster]);

    useEffect(() => {
        if (!svgRef.current || dimensions.width === 0) return;

        const svg = d3.select(svgRef.current);
        const seedArtistSet = new Set(seedArtists.map(a => normalizeArtistId(a)));
        const { width, height } = dimensions;

        const visibleNodeById = new Map<string, Node>();
        const visibleNodeByLowerId = new Map<string, Node>();
        visibleNodes.forEach(n => {
            if (n.x !== undefined && isNaN(n.x)) n.x = undefined;
            if (n.y !== undefined && isNaN(n.y)) n.y = undefined;
            if (n.fx !== undefined && n.fx !== null && isNaN(n.fx)) n.fx = null;
            if (n.fy !== undefined && n.fy !== null && isNaN(n.fy)) n.fy = null;
            visibleNodeById.set(n.id, n);
            visibleNodeByLowerId.set(String(n.id).toLowerCase(), n);
        });

        // Title-case formatter: converts raw id slugs (e.g. "buggin", "hardcore-punk")
        // to their display form ("Buggin", "Hardcore Punk") only for legacy cache docs
        // where the .label field was not populated at write time.
        const toDisplayLabel = (node: Node): string => {
            const canonRaw = stripSceneNamespace(String(node.canonicalId || node.id || ''));
            if (node.type === 'label') {
                return cleanLabelDisplayName(node.label || canonRaw);
            }
            if (node.type === 'genre') {
                return formatGenreDisplayLabel(node.label || canonRaw);
            }
            if (node.label && typeof node.label === 'string' && node.label.trim()) {
                return node.label.trim();
            }
            return canonRaw
                .replace(/-/g, ' ')
                .replace(/\b\w/g, c => c.toUpperCase());
        };

        const formatRelationContext = (contexts: string[]): string => {
            if (contexts.length === 0) {
                return "shares scene lineage with";
            }
            if (contexts.length === 1) {
                return contexts[0].trim();
            }

            const parts = contexts.map(c => {
                const trimmed = c.trim();
                const words = trimmed.split(/\s+/);
                if (words.length > 1) {
                    const lastWord = words[words.length - 1].toLowerCase();
                    if (['with', 'alongside', 'by', 'to', 'for', 'of', 'from'].includes(lastWord)) {
                        return {
                            base: words.slice(0, -1).join(' '),
                            prep: lastWord
                        };
                    }
                }
                return {
                    base: trimmed,
                    prep: ''
                };
            });

            const firstPrep = parts[0].prep;
            const allSamePrep = firstPrep !== '' && parts.every(p => p.prep === firstPrep);

            if (allSamePrep) {
                const bases = parts.map(p => p.base);
                let joinedBases = '';
                if (bases.length === 2) {
                    joinedBases = `${bases[0]} and ${bases[1]}`;
                } else {
                    joinedBases = `${bases.slice(0, -1).join(', ')}, and ${bases[bases.length - 1]}`;
                }
                return `${joinedBases} ${firstPrep}`;
            } else {
                const fullPhrases = parts.map(p => p.prep ? `${p.base} ${p.prep}` : p.base);
                if (fullPhrases.length === 2) {
                    return `${fullPhrases[0]} and ${fullPhrases[1]}`;
                } else {
                    return `${fullPhrases.slice(0, -1).join(', ')}, and ${fullPhrases[fullPhrases.length - 1]}`;
                }
            }
        };

        const triggerNodeHover = (d: Node, isProgrammatic = false, overrideCanvasPos?: { canvasX: number; canvasY: number }) => {
            if (isProgrammatic && isPassiveSelectionRef.current) return;
            const dimmedSet = dimmedSceneIdsRef.current;
            const dimmedDupSet = dimmedDuplicateNodeIdsRef.current;
            if (isNodeInDimmedScene(d, dimmedSet) || isNodeDimmedDuplicate(d, dimmedDupSet) || isNodeFilteredOut(d, activeFilters, seedArtists)) return;
            setHoveredNodeId(d.id);
            hoveredNodeIdRef.current = d.id;
            activeHoveredNodeRef.current = d;

            const isNodeCurrentlyPinned = Boolean(
                !isProgrammatic &&
                pinnedLensRef.current &&
                (pinnedLensRef.current.node.id.toLowerCase() === d.id.toLowerCase() ||
                    (!String(d.id).includes('::') && isSameNodeId(pinnedLensRef.current.node.id, d.id)))
            );

            const isMetadataNode = isMetadataLensNodeType(d.type);

            if (isMetadataNode) {
                // V48.0 ([Law 49]): On-demand metadata cross-scene spotlight & transient physics-free yellow arcs
                const spotlight = computeMetadataCrossSceneSpotlight(d, visibleNodes, visibleLinks, dimmedSet, dimmedDupSet);

                if (svgRef.current) {
                    const svg = d3.select(svgRef.current);
                    const linkGroup = svg.select(".main-container .link-group");

                    // Clear any prior transient metadata arcs before drawing star topology for `d`
                    linkGroup.selectAll("path.metadata-bridge-line").remove();

                    // Highlight intra-scene spokes connecting any matching sibling to its non-dimmed artists
                    svg.selectAll<SVGLineElement, Link>("line.visual-line")
                        .transition().duration(200)
                        .attr("stroke", (l: any) => {
                            if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                            const pairKey = [nodeId(l.source).toLowerCase(), nodeId(l.target).toLowerCase()].sort().join('--');
                            return spotlight.highlightedLinkKeys.has(pairKey) ? "#F6E468" : "#e4e4e7";
                        })
                        .attr("stroke-opacity", (l: any) => {
                            if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 0.05;
                            const pairKey = [nodeId(l.source).toLowerCase(), nodeId(l.target).toLowerCase()].sort().join('--');
                            return spotlight.highlightedLinkKeys.has(pairKey) ? 0.9 : 0.05;
                        });

                    // Dim resting Artist/Label cross-scene bridges while metadata lens arcs are active
                    svg.selectAll<SVGPathElement, Link>("path.bridge-visual-line")
                        .transition().duration(200)
                        .attr("stroke", "#e4e4e7")
                        .attr("stroke-opacity", 0.05)
                        .attr("stroke-width", 1.2);

                    // Render transient yellow star-topology arcs to non-dimmed siblings in other scenes (zero physics)
                    if (spotlight.crossSceneTargets.length > 0 && !linkGroup.empty()) {
                        const transientArcData = spotlight.crossSceneTargets.map((targetSibling) => ({
                            id: `${d.id}--${targetSibling.id}`,
                            source: d,
                            target: targetSibling,
                        }));
                        linkGroup.selectAll<SVGPathElement, any>("path.metadata-bridge-line")
                            .data(transientArcData, (arc: any) => arc.id)
                            .enter()
                            .append("path")
                            .attr("class", "metadata-bridge-line")
                            .attr("fill", "none")
                            .attr("stroke", "#F6E468")
                            .attr("stroke-width", 2.0)
                            .attr("stroke-dasharray", "6,4")
                            .attr("stroke-opacity", 0.95)
                            .style("pointer-events", "none")
                            .attr("d", (arc: any) => computeBridgePathD(arc, visibleNodesRef.current));
                    }

                    const isNodeInMetadataSpotlight = (n: Node) =>
                        spotlight.spotlightNodeIds.has(String(n.id).toLowerCase());

                    const allNodesSel = svg.selectAll<SVGGElement, Node>("g.node-element");
                    allNodesSel
                        .transition().duration(200)
                        .style("opacity", (n: any) => {
                            if (isNodeInDimmedScene(n, dimmedSet) || isNodeDimmedDuplicate(n, dimmedDupSet) || isNodeFilteredOut(n, activeFilters, seedArtists)) return 0.05;
                            return isNodeInMetadataSpotlight(n) ? 1 : 0.15;
                        });

                    allNodesSel.select("text.node-label")
                        .transition().duration(200)
                        .attr("fill", (n: Node) => {
                            if (isNodeInMetadataSpotlight(n)) return isNodeSeedInOwnScene(n, seedArtists) ? "#F6E468" : "#ffffff";
                            if (isNodeSeedInOwnScene(n, seedArtists)) return "#F6E468";
                            return (n.type === 'artist' || n.type === 'label') ? "#e4e4e7" : "#a1a1aa";
                        })
                        .attr("opacity", (n: Node) => isNodeInMetadataSpotlight(n) ? 1 : ((n.type === 'artist' || n.type === 'label') ? 1 : 0.8));

                    if (!isProgrammatic) {
                        const displayLabel = toDisplayLabel(d);
                        const tooltipTitle = (d.type === 'country' && isCityOriginNode(d) && d.origin)
                            ? d.origin
                            : displayLabel;
                        const genreDesc = d.type === 'genre' && d.narrativeSnippet
                            ? stripEmDashes(d.narrativeSnippet)
                            : undefined;
                        const isPinned = isNodeCurrentlyPinned;

                        if (isSmallScreenRef.current) {
                            desktopTooltipCoordsRef.current = null;
                            setHoveredLink({
                                nodeId: String(d.id),
                                sourceId: tooltipTitle,
                                nodeType: d.type,
                                metadataCue: spotlight.countCue,
                                dna: genreDesc,
                                isPinned,
                                x: 0,
                                y: 0,
                            });
                        } else {
                            const transform = d3.zoomTransform(svgRef.current);
                            const canvasX = transform.applyX(d.x ?? 0);
                            const canvasY = transform.applyY(d.y ?? 0);
                            const containerRect = containerRef.current?.getBoundingClientRect();
                            const screenX = containerRect ? containerRect.left + canvasX : canvasX;
                            const screenY = containerRect ? containerRect.top + canvasY : canvasY;
                            desktopTooltipCoordsRef.current = { screenX, screenY };

                            setHoveredLink({
                                sourceId: tooltipTitle,
                                nodeType: d.type,
                                metadataCue: spotlight.countCue,
                                dna: genreDesc,
                                isPinned,
                                x: canvasX,
                                y: canvasY,
                                screenX,
                                screenY,
                            });
                        }
                    } else {
                        desktopTooltipCoordsRef.current = null;
                        setHoveredLink(null);
                    }
                }
                return;
            }

            const hasSceneNs = String(d.id).includes('::');
            const isFirstDegreeLink = (l: any) => {
                const sId = nodeId(l.source);
                const tId = nodeId(l.target);
                if (hasSceneNs) {
                    return sId.toLowerCase() === d.id.toLowerCase() || tId.toLowerCase() === d.id.toLowerCase();
                }
                return isSameNodeId(sId, d.id) || isSameNodeId(tId, d.id);
            };

            const firstDegreeLinks = visibleLinks.filter(isFirstDegreeLink);

            const neighborNodeIds = new Set<string>();
            const dCanonId = stripSceneNamespace(d.canonicalId || d.id);
            neighborNodeIds.add(d.id.toLowerCase());
            if (!hasSceneNs) {
                neighborNodeIds.add(normalizeArtistId(dCanonId));
            }
            firstDegreeLinks.forEach(l => {
                if (
                    isLinkInDimmedScene(l, undefined, undefined, dimmedSet) ||
                    isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) ||
                    isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)
                ) {
                    return;
                }
                const sId = nodeId(l.source);
                const tId = nodeId(l.target);
                neighborNodeIds.add(sId.toLowerCase());
                neighborNodeIds.add(tId.toLowerCase());
                if (!hasSceneNs) {
                    neighborNodeIds.add(normalizeArtistId(stripSceneNamespace(sId)));
                    neighborNodeIds.add(normalizeArtistId(stripSceneNamespace(tId)));
                }
            });

            if (svgRef.current) {
                const svg = d3.select(svgRef.current);

                // Ensure any prior transient metadata lens arcs are cleared when hovering an Artist or Label
                svg.select(".main-container .link-group").selectAll("path.metadata-bridge-line").remove();

                // Highlight connected visual lines and dim others
                svg.selectAll<SVGLineElement, Link>("line.visual-line")
                    .transition().duration(200)
                    .attr("stroke", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                        const isConnected = isFirstDegreeLink(l);
                        return isConnected ? "#F6E468" : "#e4e4e7";
                    })
                    .attr("stroke-opacity", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 0.05;
                        const isConnected = isFirstDegreeLink(l);
                        return isConnected ? 0.9 : 0.05;
                    });

                // Highlight connected Cross-Scene Bridge Lines on active node hover
                svg.selectAll<SVGPathElement, Link>("path.bridge-visual-line")
                    .transition().duration(200)
                    .attr("stroke", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                        const isConnected = isFirstDegreeLink(l);
                        return isConnected ? "#F6E468" : "#e4e4e7";
                    })
                    .attr("stroke-opacity", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 0.05;
                        const isConnected = isFirstDegreeLink(l);
                        return isConnected ? 0.95 : 0.05;
                    })
                    .attr("stroke-width", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 1.2;
                        const isConnected = isFirstDegreeLink(l);
                        return isConnected ? 2.0 : 1.2;
                    });

                const isNodeInHoverSpotlight = (n: Node) => {
                    const nCanon = stripSceneNamespace(n.canonicalId || n.id);
                    return hasSceneNs
                        ? neighborNodeIds.has(n.id.toLowerCase())
                        : (neighborNodeIds.has(n.id.toLowerCase()) || neighborNodeIds.has(normalizeArtistId(nCanon)));
                };

                // Spotlight constellation nodes and dim others
                const allNodesSel = svg.selectAll<SVGGElement, Node>("g.node-element");
                allNodesSel
                    .transition().duration(200)
                    .style("opacity", (n: any) => {
                        if (isNodeInDimmedScene(n, dimmedSet) || isNodeDimmedDuplicate(n, dimmedDupSet) || isNodeFilteredOut(n, activeFilters, seedArtists)) return 0.05;
                        return isNodeInHoverSpotlight(n) ? 1 : 0.15;
                    });

                // Elevate spotlighted labels (including contextual metadata) to full brightness on hover
                allNodesSel.select("text.node-label")
                    .transition().duration(200)
                    .attr("fill", (n: Node) => {
                        if (isNodeInHoverSpotlight(n)) return isNodeSeedInOwnScene(n, seedArtists) ? "#F6E468" : "#ffffff";
                        if (isNodeSeedInOwnScene(n, seedArtists)) return "#F6E468";
                        return (n.type === 'artist' || n.type === 'label') ? "#e4e4e7" : "#a1a1aa";
                    })
                    .attr("opacity", (n: Node) => isNodeInHoverSpotlight(n) ? 1 : ((n.type === 'artist' || n.type === 'label') ? 1 : 0.8));

                if (d.type === 'artist' || d.type === 'label') {
                    const isDirectNodeMatch = (id: string) =>
                        id === d.id || (!String(d.id).includes('::') && isSameNodeId(id, d.id));
                    const directEntityLinks = visibleLinks.filter(l => {
                        const sId = nodeId(l.source);
                        const tId = nodeId(l.target);
                        if (!isDirectNodeMatch(sId) && !isDirectNodeMatch(tId)) return false;
                        const otherId = isDirectNodeMatch(sId) ? tId : sId;
                        const otherNode = visibleNodeByLowerId.get(otherId.toLowerCase());
                        if (!otherNode) return false;
                        if (isSelfBridgeSnippetLink(l, d, otherNode)) return false;
                        if (d.type === 'artist') {
                            return otherNode.type === 'artist';
                        }
                        // For Label nodes: show connected Artists (same-label cross-scene identity twins are excluded above)
                        return otherNode.type === 'artist' || (Boolean(l.isCrossSceneBridge) && otherNode.type === 'label');
                    });

                    // Aggregate all connections and group them
                    const sourceDisplayLabel = toDisplayLabel(d);
                    const fullNodesForFallback = (data?.nodes || visibleNodes).map(n => ({
                        id: n.id,
                        type: n.type,
                        label: toDisplayLabel(n),
                    }));
                    const fullLinksForFallback = data?.links || visibleLinks;

                    // V48.0: Resolve the hovered node's OWN scene essay first so Scene 2+ fallback bullets never scan Scene 1
                    const nodeSceneId = resolveNodeSceneId(d);
                    const nodeSceneRationale =
                        (nodeSceneId
                            ? scenesRef.current.find(s => (s.sceneId || s.id) === nodeSceneId)?.synthesisRationale
                            : undefined) ||
                        data?.synthesisRationale;

                    const connectionsByTarget = new Map<string, { node: Node; contexts: string[]; legacyContext?: string; isBridge?: boolean }>();
                    directEntityLinks.forEach(l => {
                        const sId = nodeId(l.source);
                        const tId = nodeId(l.target);
                        const isSource = isDirectNodeMatch(sId);
                        const otherId = isSource ? tId : sId;
                        const otherNode = visibleNodeByLowerId.get(otherId.toLowerCase());
                        if (!otherNode) return;

                        const normOtherId = otherNode.id;
                        const isBridgeLink = Boolean(l.isCrossSceneBridge) || Boolean(d.sceneId && otherNode.sceneId && d.sceneId !== otherNode.sceneId);
                        if (!connectionsByTarget.has(normOtherId)) {
                            connectionsByTarget.set(normOtherId, { node: otherNode, contexts: [], isBridge: isBridgeLink });
                        }
                        const entry = connectionsByTarget.get(normOtherId)!;
                        if (isBridgeLink) {
                            entry.isBridge = true;
                        }
                        const rawContextStr = isSource ? l.forwardContext : l.inverseContext;
                        const sanitizedContext = sanitizeDirectionalLinkContext(
                            rawContextStr,
                            sourceDisplayLabel,
                            toDisplayLabel(otherNode)
                        );
                        if (sanitizedContext && !entry.contexts.includes(sanitizedContext)) {
                            entry.contexts.push(sanitizedContext);
                        } else if (l.context && !entry.legacyContext) {
                            entry.legacyContext = l.context;
                        }
                    });

                    const connections = Array.from(connectionsByTarget.values()).map(({ node, contexts, legacyContext, isBridge }) => {
                        const resolvedContexts = contexts.length > 0
                            ? contexts
                            : [
                                resolveFallbackRelationContext({
                                    sourceNode: { id: d.id, type: d.type, label: sourceDisplayLabel },
                                    targetNode: { id: node.id, type: node.type, label: toDisplayLabel(node) },
                                    allNodes: fullNodesForFallback,
                                    allLinks: fullLinksForFallback,
                                    synthesisRationale: nodeSceneRationale,
                                    legacyLinkContext: legacyContext,
                                })
                            ];
                        const rawContext = formatRelationContext(resolvedContexts);
                        const capitalizedContext = rawContext.charAt(0).toUpperCase() + rawContext.slice(1);
                        const isCrossScenePeer = isBridge || Boolean(d.sceneId && node.sceneId && d.sceneId !== node.sceneId);
                        const targetName = isCrossScenePeer
                            ? resolveCrossSceneTargetName(node, scenesRef.current, toDisplayLabel(node))
                            : toDisplayLabel(node);
                        return {
                            context: capitalizedContext,
                            targetName,
                            targetNodeId: String(node.id),
                            targetNodeType: node.type,
                            isBridge: Boolean(isCrossScenePeer)
                        };
                    });

                    // Prioritize cross-scene bridge relationships first so they are never clipped below the fold
                    connections.sort((a, b) => {
                        if (a.isBridge && !b.isBridge) return -1;
                        if (!a.isBridge && b.isBridge) return 1;
                        return 0;
                    });

                    // Fetch DNA/Recommendation Reason using canonical ID (with normalizeLabelId parity for Labels)
                    const liveDetailsCache = detailsCacheRef.current || detailsCache;
                    const canonId = stripSceneNamespace(d.canonicalId || d.id);
                    const normId = normalizeArtistId(canonId);
                    const labelNormId = d.type === 'label' ? normalizeLabelId(d.label || canonId) : '';
                    const rawNodeDna = d.narrativeSnippet ||
                        (labelNormId ? liveDetailsCache?.get(labelNormId)?.recommendationReason : undefined) ||
                        liveDetailsCache?.get(canonId)?.recommendationReason ||
                        liveDetailsCache?.get(canonId.toLowerCase())?.recommendationReason ||
                        liveDetailsCache?.get(normId)?.recommendationReason ||
                        liveDetailsCache?.get(d.id)?.recommendationReason;
                    const nodeDna = rawNodeDna ? stripEmDashes(rawNodeDna) : undefined;
                    const snippetImageUrl = d.type === 'artist' ? resolveSnippetArtworkUrl(d, liveDetailsCache) : undefined;

                    // V49.0: Read-only Map Snippet Gravity rows (all artists excluding self, own scene first, <=2 rows)
                    const gravityRows =
                        d.type === 'artist'
                            ? computeSnippetGravityRows({
                                node: d,
                                graphData: data,
                                detailsCache: liveDetailsCache,
                                scenes: scenesRef.current,
                                seedArtists,
                                crossSceneLinks: crossSceneLinksRef.current,
                                activeSceneId,
                            })
                            : [];

                    // Check raw connections for fallback type
                    const hasRawConnections = data.links.some(l => {
                        const sId = nodeId(l.source);
                        const tId = nodeId(l.target);
                        return sId === d.id || tId === d.id;
                    });

                    let fallbackMessage = "";
                    if (directEntityLinks.length === 0 && !hasRawConnections) {
                        fallbackMessage = "[Indirect recommendation]";
                    }

                    if ((connections.length > 0 || nodeDna || fallbackMessage || gravityRows.length > 0) && !isProgrammatic) {
                        if (isSmallScreenRef.current) {
                            desktopTooltipCoordsRef.current = null;
                            setHoveredLink({
                                nodeId: String(d.id),
                                sourceId: toDisplayLabel(d),
                                nodeType: d.type,
                                connections: connections.length > 0 ? connections : undefined,
                                fallbackMessage: fallbackMessage || undefined,
                                dna: nodeDna || undefined,
                                imageUrl: snippetImageUrl,
                                gravityRows: gravityRows.length > 0 ? gravityRows : undefined,
                                x: 0,
                                y: 0,
                            });
                        } else {
                            const transform = d3.zoomTransform(svgRef.current);
                            const canvasX = overrideCanvasPos ? overrideCanvasPos.canvasX : transform.applyX(d.x ?? 0);
                            const canvasY = overrideCanvasPos ? overrideCanvasPos.canvasY : transform.applyY(d.y ?? 0);
                            const containerRect = containerRef.current?.getBoundingClientRect();
                            const screenX = containerRect ? containerRect.left + canvasX : canvasX;
                            const screenY = containerRect ? containerRect.top + canvasY : canvasY;
                            desktopTooltipCoordsRef.current = { screenX, screenY };

                            setHoveredLink({
                                nodeId: String(d.id),
                                sourceId: toDisplayLabel(d),
                                nodeType: d.type,
                                connections: connections.length > 0 ? connections : undefined,
                                fallbackMessage: fallbackMessage || undefined,
                                dna: nodeDna || undefined,
                                imageUrl: snippetImageUrl,
                                gravityRows: gravityRows.length > 0 ? gravityRows : undefined,
                                isPinned: isNodeCurrentlyPinned,
                                x: canvasX,
                                y: canvasY,
                                screenX,
                                screenY
                            });
                        }
                    } else {
                        desktopTooltipCoordsRef.current = null;
                        setHoveredLink(null);
                    }
                } else {
                    desktopTooltipCoordsRef.current = null;
                    setHoveredLink(null);
                }
            }
        };

        const clearNodeHover = (options?: { forceClearPin?: boolean }) => {
            const dimmedSet = dimmedSceneIdsRef.current;
            const dimmedDupSet = dimmedDuplicateNodeIdsRef.current;

            // If a desktop tooltip/lens is pinned (Metadata OR Entity), mouseleave restores it cleanly.
            // If we are ALREADY displaying that exact pinned tooltip, return early for zero flicker
            // when moving the cursor off the node onto its pinned portal card to click × or scroll.
            if (!options?.forceClearPin && pinnedLensRef.current) {
                const pinnedEntry = pinnedLensRef.current;
                const pinned = visibleNodesRef.current.find(n => n.id === pinnedEntry.node.id) || pinnedEntry.node;
                const isPinnedFilteredOut = isNodeFilteredOut(pinned, activeFilters, seedArtists);
                if (pinned && !isNodeInDimmedScene(pinned, dimmedSet) && !isNodeDimmedDuplicate(pinned, dimmedDupSet) && !isPinnedFilteredOut) {
                    const alreadyShowingPinned = Boolean(
                        activeHoveredNodeRef.current &&
                        activeHoveredNodeRef.current.id.toLowerCase() === pinned.id.toLowerCase() &&
                        hoveredLinkRef.current?.isPinned
                    );
                    if (alreadyShowingPinned) {
                        return;
                    }
                    triggerNodeHover(pinned, false);
                    return;
                }
                setPinnedLensSync(null);
            } else if (options?.forceClearPin && pinnedLensRef.current) {
                setPinnedLensSync(null);
            }

            if (svgRef.current) {
                d3.select(svgRef.current).select(".main-container .link-group").selectAll("path.metadata-bridge-line").remove();
            }

            const rawActiveNode = !isPassiveSelectionRef.current ? (selectedNodeRef.current || peekedNodeRef.current) : null;
            const resolvedActiveNode = resolveVisibleTwinNode(
                rawActiveNode,
                visibleNodesRef.current,
                activeSceneId,
                dimmedSet,
                dimmedDupSet,
                activeFilters,
                seedArtists
            );
            const activeNode =
                resolvedActiveNode &&
                !isNodeInDimmedScene(resolvedActiveNode, dimmedSet) &&
                !isNodeDimmedDuplicate(resolvedActiveNode, dimmedDupSet) &&
                !isNodeFilteredOut(resolvedActiveNode, activeFilters, seedArtists)
                    ? resolvedActiveNode
                    : null;
            if (activeNode) {
                triggerNodeHover(activeNode, true);
                desktopTooltipCoordsRef.current = null;
                setHoveredLink(null);
                return;
            }

            setHoveredNodeId(null);
            activeHoveredNodeRef.current = null;
            desktopTooltipCoordsRef.current = null;
            setHoveredLink(null);

            if (svgRef.current) {
                const svg = d3.select(svgRef.current);

                // Restore node opacities
                const isSearchActive = searchQueryRef.current.trim().length > 0;
                const hlNodes = highlightedNodesRef.current;
                const isRawActiveSuppressed = Boolean(
                    resolvedActiveNode &&
                    (isNodeInDimmedScene(resolvedActiveNode, dimmedSet) || isNodeDimmedDuplicate(resolvedActiveNode, dimmedDupSet) || isNodeFilteredOut(resolvedActiveNode, activeFilters, seedArtists))
                );
                const selHighlight = isRawActiveSuppressed ? null : selectionHighlightIdsRef.current;

                const allNodesSel = svg.selectAll<SVGGElement, Node>("g.node-element");
                allNodesSel
                    .transition().duration(200)
                    .style("opacity", (n: any) => {
                        if (isNodeInDimmedScene(n, dimmedSet) || isNodeDimmedDuplicate(n, dimmedDupSet) || isNodeFilteredOut(n, activeFilters, seedArtists)) return 0.05;

                        if (isSearchActive) {
                            if (hlNodes.size === 0) return 0.05;
                            const isMatch = hlNodes.has(n.id) ||
                                hlNodes.has(String(n.id).toLowerCase()) ||
                                hlNodes.has(normalizeArtistId(String(n.id)));
                            return isMatch ? 1 : 0.05;
                        }

                        if (selHighlight) return selHighlight.has(n.id) ? 1 : 0.15;
                        return 1;
                    });

                allNodesSel.select("text.node-label")
                    .transition().duration(200)
                    .attr("fill", (n: Node) => {
                        if (isNodeSeedInOwnScene(n, seedArtists)) return "#F6E468";
                        const isSearchMatch = isSearchActive && (hlNodes.has(n.id) || hlNodes.has(String(n.id).toLowerCase()) || hlNodes.has(normalizeArtistId(String(n.id))));
                        const isSelMatch = Boolean(selHighlight && selHighlight.has(n.id));
                        if (isSearchMatch || isSelMatch) return "#ffffff";
                        return (n.type === 'artist' || n.type === 'label') ? "#e4e4e7" : "#a1a1aa";
                    })
                    .attr("opacity", (n: Node) => {
                        const isSearchMatch = isSearchActive && (hlNodes.has(n.id) || hlNodes.has(String(n.id).toLowerCase()) || hlNodes.has(normalizeArtistId(String(n.id))));
                        const isSelMatch = Boolean(selHighlight && selHighlight.has(n.id));
                        if (isSearchMatch || isSelMatch) return 1;
                        return (n.type === 'artist' || n.type === 'label') ? 1 : 0.8;
                    });

                // Restore visual line strokes and 2-tier resting opacities
                svg.selectAll<SVGLineElement, Link>("line.visual-line")
                    .transition().duration(200)
                    .attr("stroke", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                        if (isSearchActive) {
                            const s = typeof l.source === 'string' ? l.source : l.source.id;
                            const t = typeof l.target === 'string' ? l.target : l.target.id;
                            const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                            const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                            return (isMatchS && isMatchT) ? "#F6E468" : "#e4e4e7";
                        }
                        return "#e4e4e7";
                    })
                    .attr("stroke-opacity", (l: any) => {
                        const s = typeof l.source === 'string' ? l.source : l.source.id;
                        const t = typeof l.target === 'string' ? l.target : l.target.id;

                        const sNode = visibleNodeById.get(s);
                        const tNode = visibleNodeById.get(t);
                        if (isLinkInDimmedScene(l, sNode, tNode, dimmedSet) || isLinkDimmedDuplicate(l, sNode, tNode, dimmedDupSet) || isLinkFilteredOut(l, sNode, tNode, activeFilters, visibleNodeById, seedArtists)) return 0.05;

                        if (isSearchActive) {
                            if (hlNodes.size === 0) return 0.05;
                            const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                            const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                            return (isMatchS && isMatchT) ? 0.6 : 0.05;
                        }

                        if (selHighlight) return (selHighlight.has(s) && selHighlight.has(t)) ? 0.6 : 0.05;
                        return computeRestingLinkOpacity(l, sNode, tNode, nodeDegreesRef.current);
                    });

                // Restore Cross-Scene Bridge Lines to neutral grey (or 0.05 if either endpoint is dimmed, filtered out, or excluded by search)
                svg.selectAll<SVGPathElement, Link>("path.bridge-visual-line")
                    .transition().duration(200)
                    .attr("stroke", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                        if (isSearchActive) {
                            const s = typeof l.source === 'string' ? l.source : l.source.id;
                            const t = typeof l.target === 'string' ? l.target : l.target.id;
                            const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                            const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                            return (isMatchS && isMatchT) ? "#F6E468" : "#e4e4e7";
                        }
                        return "#e4e4e7";
                    })
                    .attr("stroke-width", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 1.2;
                        if (isSearchActive) {
                            const s = typeof l.source === 'string' ? l.source : l.source.id;
                            const t = typeof l.target === 'string' ? l.target : l.target.id;
                            const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                            const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                            return (isMatchS && isMatchT) ? 2.0 : 1.2;
                        }
                        return 1.2;
                    })
                    .attr("stroke-opacity", (l: any) => {
                        if (isLinkInDimmedScene(l, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(l, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(l, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 0.05;
                        if (isSearchActive) {
                            if (hlNodes.size === 0) return 0.05;
                            const s = typeof l.source === 'string' ? l.source : l.source.id;
                            const t = typeof l.target === 'string' ? l.target : l.target.id;
                            const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                            const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                            return (isMatchS && isMatchT) ? 0.9 : 0.05;
                        }
                        return 0.35;
                    });
            }
        };

        triggerNodeHoverRef.current = triggerNodeHover;
        clearNodeHoverRef.current = clearNodeHover;

        let container = svg.select<SVGGElement>("g.main-container");
        if (container.empty()) {
            svg.selectAll("*").remove();
            // Glow filter removed to maintain true color fidelity
            container = svg.append("g").attr("class", "main-container");
            container.append("g").attr("class", "link-group").attr("stroke", "#e4e4e7");
            container.append("g").attr("class", "node-group");
            const zoom = d3.zoom<SVGSVGElement, unknown>()
                .clickDistance(6)
                .scaleExtent([0.1, 4])
                .extent(() => [
                    [0, 0],
                    [Math.max(1, dimensionsRef.current.width || 1), Math.max(1, dimensionsRef.current.height || 1)],
                ])
                .interpolate(interpolateWorldCenterZoom as any)
                .on("zoom", (event) => {
                    container.attr("transform", event.transform);

                    if (event.sourceEvent && zoomStartTransformRef.current) {
                        const s = zoomStartTransformRef.current;
                        const moved = Math.hypot(event.transform.x - s.x, event.transform.y - s.y) > 2 || Math.abs(event.transform.k - s.k) > 0.001;
                        if (moved) {
                            zoomStartTransformRef.current = null;
                            onCameraSceneFocusChangeRef.current?.(null);
                        }
                    }

                    syncAtlasSceneLabelsRef.current(event.transform);

                    // Mobile banner is pinned at top: 0 and never reads node screen coordinates.
                    // Pinned desktop snippets stay stationary across pan/zoom; unpinned transient hover follows its node.
                    if (isSmallScreenRef.current || hoveredLinkRef.current?.isPinned) return;
                    const tooltipNode = activeHoveredNodeRef.current;
                    if (tooltipNode && svgRef.current) {
                        syncDesktopTooltipPosition(event.transform, tooltipNode);
                    }
                })
                .on("start", (event) => {
                    // Disable auto-tracking if the user initiates a manual pan/zoom
                    if (event.sourceEvent) {
                        userHasManuallyZoomedRef.current = true;
                        pendingCameraTargetTransformRef.current = null;
                        zoomStartTransformRef.current = {
                            x: event.transform.x,
                            y: event.transform.y,
                            k: event.transform.k,
                        };
                        stopTracking();
                        if (
                            (event.sourceEvent.type === 'mousedown' || event.sourceEvent.type === 'pointerdown') &&
                            !isSmallScreenRef.current &&
                            !pinnedLensRef.current &&
                            !hoveredLinkRef.current?.isPinned &&
                            activeHoveredNodeRef.current
                        ) {
                            desktopTooltipCoordsRef.current = null;
                            setHoveredLink(null);
                        }
                    }
                    if (!isSmallScreenRef.current && !hoveredLinkRef.current?.isPinned && activeHoveredNodeRef.current && containerRef.current) {
                        const rect = containerRef.current.getBoundingClientRect();
                        zoomViewportCacheRef.current = {
                            left: rect.left,
                            top: rect.top,
                            right: rect.right,
                            bottom: rect.bottom,
                            width: rect.width,
                            height: rect.height,
                            viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1200,
                            viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 800,
                        };
                    }
                })
                .on("end", () => {
                    zoomStartTransformRef.current = null;
                    zoomViewportCacheRef.current = null;
                });
            svg.call(zoom).on("dblclick.zoom", null);
            zoomRef.current = zoom;

            // Execute initial camera centering immediately AFTER zoomRef.current is bound
            if (!hasInitialCentered.current && visibleNodes.length > 0) {
                const centered = focusSceneCluster(activeSceneId || 'scene-1', 0);
                if (centered && areArtistLabelNodesPinned(visibleNodes)) {
                    hasInitialCentered.current = true;
                    if (initialCenteredAtRef.current === 0) initialCenteredAtRef.current = Date.now();
                }
            }

            // Custom conditional double-click zoom to restore background zooming without hijacking mobile node taps
            svg.on("dblclick", (event) => {
                const isNode = event.target && event.target.closest && event.target.closest('.node-element');
                if (isNode) return;
                onCameraSceneFocusChangeRef.current?.(null);
                d3.select(svgRef.current).interrupt().transition().duration(250).ease(d3.easeCubicOut).call(zoom.scaleBy, event.shiftKey ? 0.5 : 2, d3.pointer(event));
            });
        }

        svg.on("click", (event) => {
            if (event.target === svgRef.current) {
                // V48.0 ([Law 49]): Clicking canvas background while a metadata lens is pinned
                // unpins only the metadata lens without disturbing the user's active Deep Cut.
                if (pinnedLensRef.current?.kind === 'metadata') {
                    setPinnedLensSync(null);
                    hoveredNodeIdRef.current = null;
                    setHoveredNodeId(null);
                    clearNodeHover({ forceClearPin: true });
                    return;
                }
                setPinnedLensSync(null);
                pendingMobileTapPanRef.current = null;
                hoveredNodeIdRef.current = null;
                setHoveredNodeId(null);
                activeHoveredNodeRef.current = null;
                desktopTooltipCoordsRef.current = null;
                setHoveredLink(null);
                stopTracking();
                onNodeClickRef.current(null);
                clearNodeHover({ forceClearPin: true });
            }
        });

        svg.on("mouseleave", () => {
            if (!isSmallScreen) {
                clearNodeHover();
            }
        });

        if (!simulationRef.current) {
            const simulation = d3.forceSimulation<Node, Link>()
                .force("link", d3.forceLink<Node, Link>().id((d: any) => String(d.id)).strength(0.3))
                .force("charge", createSceneIsolatedChargeForce(() => -600))
                .force("collide", d3.forceCollide().radius(40))
                .velocityDecay(0.36)
                .alphaMin(0.001)
                .alphaDecay(0.022)
                .on("tick", () => {
                    if (!svgRef.current) return;
                    const currentContainer = d3.select(svgRef.current).select(".main-container");
                    if (currentContainer.empty()) return;

                    currentContainer.select(".link-group").selectAll<SVGLineElement, Link>("line.visual-line")
                        .style("display", (d: any) => (isNaN((d.source as any).x) || isNaN((d.source as any).y) || isNaN((d.target as any).x) || isNaN((d.target as any).y)) ? "none" : null)
                        .attr("x1", (d: any) => {
                            const val = (d.source as any).x;
                            return isNaN(val) ? 0 : val;
                        })
                        .attr("y1", (d: any) => {
                            const val = (d.source as any).y;
                            return isNaN(val) ? 0 : val;
                        })
                        .attr("x2", (d: any) => {
                            const val = (d.target as any).x;
                            return isNaN(val) ? 0 : val;
                        })
                        .attr("y2", (d: any) => {
                            const val = (d.target as any).y;
                            return isNaN(val) ? 0 : val;
                        });

                    currentContainer.select(".link-group").selectAll<SVGPathElement, Link>("path.bridge-visual-line")
                        .style("display", (d: any) => (isNaN((d.source as any).x) || isNaN((d.source as any).y) || isNaN((d.target as any).x) || isNaN((d.target as any).y)) ? "none" : null)
                        .attr("d", (d: any) => computeBridgePathD(d, visibleNodesRef.current));

                    currentContainer.select(".link-group").selectAll<SVGPathElement, any>("path.metadata-bridge-line")
                        .attr("d", (d: any) => computeBridgePathD(d, visibleNodesRef.current));

                    // Update unpinned transient hovered node tooltip on desktop only via DOM ref (pinned snippets stay stationary)
                    const liveTooltipNode = activeHoveredNodeRef.current;
                    if (!isSmallScreenRef.current && !hoveredLinkRef.current?.isPinned && liveTooltipNode && svgRef.current) {
                        syncDesktopTooltipPosition(d3.zoomTransform(svgRef.current), liveTooltipNode);
                    }

                    currentContainer.select(".node-group").selectAll<SVGGElement, Node>("g.node-element")
                        .style("display", (d: any) => (isNaN(d.x) || isNaN(d.y)) ? "none" : null)
                        .attr("transform", (d: any) => {
                            const x = isNaN(d.x) ? 0 : (d.x ?? 0);
                            const y = isNaN(d.y) ? 0 : (d.y ?? 0);
                            return `translate(${x},${y})`;
                        });

                    if (!wasAllPinnedAtStartRef.current && hasCuratedScenesRef.current) {
                        recomputeAtlasAnchorsAndFocusKRef.current();
                        syncAtlasSceneLabelsRef.current();
                    }
                })
                .on("end", () => {
                    // [Rule 21] & [Rule 44]: When all artist/label nodes entered this pass already pinned
                    // from Coordinate Memory (1-tick render wake or Legend pill filter toggle),
                    // skip post-settle overlap mutation, rounding/pinning, and read-only Firestore writes.
                    // Do NOT return early so onSimulationCompleteRef and attemptInitialCentering() below always execute.
                    if (!wasAllPinnedAtStartRef.current) {
                        const nodes = simulation.nodes();
                        const currentLinks = (simulation.force("link") as d3.ForceLink<Node, Link>)?.links() || [];

                        // Resolve any remaining node and text-label collisions across clusters before pinning coordinates ([Rule 21])
                        resolveSceneNodeOverlaps(nodes, currentLinks);

                        // Pin all nodes once the simulation settles to maintain absolute coordinate stability
                        nodes.forEach(n => {
                            if (n.x !== undefined && n.y !== undefined) {
                                n.x = roundCoord2(n.x);
                                n.y = roundCoord2(n.y);
                                n.fx = n.x;
                                n.fy = n.y;
                            }
                        });

                        // Flush updated post-overlap coordinates directly to the live SVG DOM elements
                        // so the settled visual layout immediately matches the saved canvasLayout pixel-for-pixel
                        if (svgRef.current) {
                            const currentContainer = d3.select(svgRef.current).select(".main-container");
                            if (!currentContainer.empty()) {
                                currentContainer.select(".node-group").selectAll<SVGGElement, Node>("g.node-element")
                                    .style("display", (d: any) => (isNaN(d.x) || isNaN(d.y)) ? "none" : null)
                                    .attr("transform", (d: any) => {
                                        const x = isNaN(d.x) ? 0 : (d.x ?? 0);
                                        const y = isNaN(d.y) ? 0 : (d.y ?? 0);
                                        return `translate(${x},${y})`;
                                    });

                                currentContainer.select(".link-group").selectAll<SVGLineElement, Link>("line.visual-line")
                                    .style("display", (d: any) => (isNaN((d.source as any).x) || isNaN((d.source as any).y) || isNaN((d.target as any).x) || isNaN((d.target as any).y)) ? "none" : null)
                                    .attr("x1", (d: any) => {
                                        const val = (d.source as any).x;
                                        return isNaN(val) ? 0 : val;
                                    })
                                    .attr("y1", (d: any) => {
                                        const val = (d.source as any).y;
                                        return isNaN(val) ? 0 : val;
                                    })
                                    .attr("x2", (d: any) => {
                                        const val = (d.target as any).x;
                                        return isNaN(val) ? 0 : val;
                                    })
                                    .attr("y2", (d: any) => {
                                        const val = (d.target as any).y;
                                        return isNaN(val) ? 0 : val;
                                    });

                                currentContainer.select(".link-group").selectAll<SVGPathElement, Link>("path.bridge-visual-line")
                                    .style("display", (d: any) => (isNaN((d.source as any).x) || isNaN((d.source as any).y) || isNaN((d.target as any).x) || isNaN((d.target as any).y)) ? "none" : null)
                                    .attr("d", (d: any) => computeBridgePathD(d, visibleNodesRef.current));
                            }
                        }

                        // Phase A — Coordinate Memory: collect ALL settled node positions
                        // (artists, labels, and all metadata petals: genre, country, founded).
                        // Zero Coordinate Amnesia requires every node type to be pinned.
                        if (onCoordinatesSettledRef.current) {
                            const settledLayout: CanvasNodeRef[] = nodes
                                .filter(n => n.fx !== undefined && n.fx !== null
                                    && n.fy !== undefined && n.fy !== null)
                                .map(n => ({
                                    nodeId: n.id,
                                    x: roundCoord2(n.x as number),
                                    y: roundCoord2(n.y as number),
                                    fx: n.fx !== undefined && n.fx !== null ? roundCoord2(n.fx) : null,
                                    fy: n.fy !== undefined && n.fy !== null ? roundCoord2(n.fy) : null,
                                }));
                            if (settledLayout.length > 0) {
                                onCoordinatesSettledRef.current(settledLayout);
                            }
                        }
                    }

                    // Notify parent that simulation has settled regardless of initial zoom state
                    recomputeAtlasAnchorsAndFocusKRef.current();
                    syncAtlasSceneLabelsRef.current();
                    if (onSimulationCompleteRef.current) {
                        onSimulationCompleteRef.current();
                    }

                    const attemptInitialCentering = () => {
                        if (dimensionsRef.current.width === 0 || !svgRef.current || !zoomRef.current) {
                            return false;
                        }
                        if (focusSceneClusterRef.current) {
                            return focusSceneClusterRef.current(activeSceneIdRef.current || 'scene-1', 0);
                        }
                        return false;
                    };

                    if (!hasInitialCentered.current) {
                        if (userHasManuallyZoomedRef.current) {
                            hasInitialCentered.current = true;
                        } else {
                            setTimeout(() => {
                                if (userHasManuallyZoomedRef.current) {
                                    hasInitialCentered.current = true;
                                    return;
                                }
                                const centered = attemptInitialCentering();
                                if (centered) {
                                    hasInitialCentered.current = true;
                                    if (initialCenteredAtRef.current === 0) initialCenteredAtRef.current = Date.now();
                                }
                            }, 50);
                        }
                    }
                });
            simulationRef.current = simulation;
        }

        const simulation = simulationRef.current;

        // Map of artist positions for easy lookup
        const artistPositions = new Map<string, { x: number, y: number }>();
        visibleNodes.forEach(n => {
            if (n.type === 'artist' && n.x !== undefined && !isNaN(n.x) && n.y !== undefined && !isNaN(n.y)) {
                artistPositions.set(n.id, { x: n.x, y: n.y });
            }
        });

        // --- LIVE COORDINATE HANDSHAKE ---
        // Extract the live coordinates from the current simulation state before we overwrite them.
        // This prevents stale JSON coordinates from 'teleporting' active nodes back in time.
        // Guard against scene re-indexing collisions (e.g., scene-5 being re-indexed to scene-3):
        // If the scene structure or order changed, discard live physics state so incoming composite
        // coordinates are honored instead of stale simulation coordinates from a previous scene.
        const currentSceneFingerprint = scenes.map(s => {
            const sid = s.sceneId || s.id || '';
            const seeds = s.curatedSeedArtists || s.seedArtists || '';
            const custom = s.customName || '';
            const filtersSig = s.discoveryFilters ? JSON.stringify(s.discoveryFilters) : '';
            const firstNode = s.graphData?.nodes?.[0] ? stripSceneNamespace(s.graphData.nodes[0].canonicalId || s.graphData.nodes[0].id) : '';
            const nodeCount = s.graphData?.nodes?.length ?? 0;
            return `${sid}:${seeds}:${custom}:${filtersSig}:${nodeCount}:${firstNode}`;
        }).join('|');
        const isSceneStructureChanged = lastSceneFingerprintRef.current !== currentSceneFingerprint;
        lastSceneFingerprintRef.current = currentSceneFingerprint;

        const currentLiveNodes = isSceneStructureChanged ? [] : simulation.nodes();
        const livePhysicsState = new Map<string, { x?: number, y?: number, vx?: number, vy?: number, fx?: number | null, fy?: number | null }>();
        currentLiveNodes.forEach(n => {
            livePhysicsState.set(n.id, { x: n.x, y: n.y, vx: n.vx, vy: n.vy, fx: n.fx, fy: n.fy });
        });

        visibleNodes.forEach(n => {
            // If the node already exists in the live physics engine, verify it is within its scene's territory before inheriting
            const liveState = livePhysicsState.get(n.id);
            if (liveState && liveState.x !== undefined && liveState.y !== undefined && !isNaN(liveState.x) && !isNaN(liveState.y)) {
                const nodeSceneIdx = n.sceneIndex ?? 0;
                const sceneCenter = getSceneCenterOffset(nodeSceneIdx);
                const dx = Math.abs(liveState.x - sceneCenter.x);
                const dy = Math.abs(liveState.y - sceneCenter.y);
                const isWithinTerritory = dx <= SCENE_TERRITORY_MAX_DX && dy <= SCENE_TERRITORY_MAX_DY;
                if (isWithinTerritory) {
                    n.x = liveState.x;
                    n.y = liveState.y;
                    n.vx = liveState.vx;
                    n.vy = liveState.vy;
                    n.fx = liveState.fx;
                    n.fy = liveState.fy;
                    return; // Skip fallback initialization
                }
            }

            // --- NEW NODE INITIALIZATION ---
            if (n.x === undefined || isNaN(n.x) || n.y === undefined || isNaN(n.y)) {
                // Sprout metadata nodes from their parent artist positions to avoid layout drift
                if (n.type !== 'artist') {
                    const connectedArtists: { x: number, y: number }[] = [];
                    visibleLinks.forEach(l => {
                        const s = typeof l.source === 'object' ? l.source.id : l.source;
                        const t = typeof l.target === 'object' ? l.target.id : l.target;
                        if (s === n.id && artistPositions.has(t)) {
                            connectedArtists.push(artistPositions.get(t)!);
                        } else if (t === n.id && artistPositions.has(s)) {
                            connectedArtists.push(artistPositions.get(s)!);
                        }
                    });

                    if (connectedArtists.length > 0) {
                        const avgX = connectedArtists.reduce((sum, p) => sum + p.x, 0) / connectedArtists.length;
                        const avgY = connectedArtists.reduce((sum, p) => sum + p.y, 0) / connectedArtists.length;
                        const sceneCenter = getSceneCenterOffset(n.sceneIndex ?? 0);
                        // Sprout metadata petals along an outward arc from scene center through parent artist
                        const outwardAngle = Math.atan2(avgY - sceneCenter.y, avgX - sceneCenter.x);
                        const typeOffset = n.type === 'founded' ? -0.45 : (n.type === 'genre' ? 0 : 0.45);
                        const hashOffset = ((String(n.id).charCodeAt(0) % 5) - 2) * 0.08;
                        const sproutAngle = outwardAngle + typeOffset + hashOffset;
                        const sproutRadius = n.type === 'founded' ? 72 : (n.type === 'genre' ? 82 : 78);
                        n.x = avgX + sproutRadius * Math.cos(sproutAngle);
                        n.y = avgY + sproutRadius * Math.sin(sproutAngle);
                        n.vx = 0;
                        n.vy = 0;
                        return;
                    }
                }

                // Fallback placement near the node's own Scene center offset
                const sceneCenter = getSceneCenterOffset(n.sceneIndex ?? 0);
                n.x = sceneCenter.x + (Math.random() - 0.5) * 100;
                n.y = sceneCenter.y + (Math.random() - 0.5) * 100;
                n.vx = 0;
                n.vy = 0;
            }
        });

        simulation.nodes(visibleNodes);
        (simulation.force("link") as d3.ForceLink<Node, Link>).links(visibleLinks);

        // Compute connection degrees for all visible nodes
        // Exclude non-artist metadata links from nodeTotalWeights so high-degree genre/country hubs
        // (e.g. nu-metal, united-states) do not inflate their collideForce.radius.
        const nodeDegrees = new Map<string, number>();
        const artistArtistDegrees = new Map<string, number>();
        const nodeTotalWeights = new Map<string, number>();
        visibleLinks.forEach(l => {
            if (l.isCrossSceneBridge) return;
            const s = typeof l.source === 'object' ? l.source.id : l.source;
            const t = typeof l.target === 'object' ? l.target.id : l.target;
            nodeDegrees.set(s, (nodeDegrees.get(s) || 0) + 1);
            nodeDegrees.set(t, (nodeDegrees.get(t) || 0) + 1);

            const sNode = visibleNodeById.get(s);
            const tNode = visibleNodeById.get(t);
            if (sNode?.type === 'artist' && tNode?.type === 'artist') {
                artistArtistDegrees.set(s, (artistArtistDegrees.get(s) || 0) + 1);
                artistArtistDegrees.set(t, (artistArtistDegrees.get(t) || 0) + 1);
                const weight = l.weight ?? 0.5;
                nodeTotalWeights.set(s, (nodeTotalWeights.get(s) || 0) + weight);
                nodeTotalWeights.set(t, (nodeTotalWeights.get(t) || 0) + weight);
            }
        });
        nodeDegreesRef.current = nodeDegrees;

        const forceX = d3.forceX<Node>();
        const forceY = d3.forceY<Node>();
        const collideForce = simulation.force("collide") as d3.ForceCollide<Node>;

        // 1. Per-Scene Seed Anchoring & Gravity Profiles ([Rule 21])
        // Compute node count and root count independently per sceneIndex so a 1-root, 34-node scene
        // settles with identical link distances and gravity whether standalone or in a 5-scene board.
        const sceneProfiles = new Map<number, ScenePhysicsProfile>();
        const nodesByScene = new Map<number, Node[]>();
        for (const n of visibleNodes) {
            const idx = typeof n.sceneIndex === 'number' ? n.sceneIndex : 0;
            const list = nodesByScene.get(idx);
            if (list) list.push(n);
            else nodesByScene.set(idx, [n]);
        }
        nodesByScene.forEach((sceneNodes, idx) => {
            sceneProfiles.set(idx, computeScenePhysicsProfile(sceneNodes, seedArtists));
        });

        const getSceneProfile = (d?: Node | null): ScenePhysicsProfile => {
            const idx = d && typeof d.sceneIndex === 'number' ? d.sceneIndex : 0;
            return (
                sceneProfiles.get(idx) || {
                    numNodes: visibleNodes.length,
                    numSeeds: 1,
                    isExpandedLayout: false,
                    spacingMultiplier: 1.18,
                    globalGravityStrength: 0.030,
                    seedStrength: 0.4,
                    isFullyPinned: false,
                }
            );
        };

        forceX.strength((d: Node) => {
            const profile = getSceneProfile(d);
            const isSeed = isNodeSeedInOwnScene(d, seedArtists);
            return isSeed ? profile.seedStrength : profile.globalGravityStrength;
        }).x((d: Node) => getSceneCenterOffset(d.sceneIndex ?? 0).x);

        forceY.strength((d: Node) => {
            const profile = getSceneProfile(d);
            const isSeed = isNodeSeedInOwnScene(d, seedArtists);
            return isSeed ? profile.seedStrength : profile.globalGravityStrength;
        }).y((d: Node) => getSceneCenterOffset(d.sceneIndex ?? 0).y);

        simulation.force('center', createSceneIsolatedCenterForce(0.005));

        // 2 & 3. Scene-Isolated Balanced Repulsion: Spaced but cohesive ([Rule 21])
        simulation.force('charge', createSceneIsolatedChargeForce((d: Node) => {
            if (d.type === 'artist') {
                const isSeed = isNodeSeedInOwnScene(d, seedArtists);
                return isSeed ? -960 : -620; // Moderated repulsion
            }

            // Metadata petals
            const deg = nodeDegrees.get(d.id) ?? 1;
            if (deg > 1) {
                return -140; // Moderated repulsion for shared metadata nodes
            }

            // Private petals stay close but have sufficient repulsion to avoid text collisions
            switch (d.type) {
                case 'founded': return -130;
                case 'label': return -140;
                case 'genre': return -150;
                case 'country': return -130;
                default: return -130;
            }
        }));

        // 4. Automatic Collision Protection
        collideForce.radius((d: Node) => computeNodeCollisionRadius(d, toDisplayLabel(d), nodeTotalWeights.get(d.id) || 0));

        simulation.force('x', forceX).force('y', forceY);

        // BFS depth computation
        const depths = computeNodeDepths(visibleNodes, visibleLinks, seedArtists);

        // Condensed dynamic link distances (with per-scene density scaling)
        (simulation.force("link") as d3.ForceLink<Node, Link>).distance(d => {
            const s = d.source as Node;
            const t = d.target as Node;
            const sceneSpacingMultiplier = getSceneProfile(s).spacingMultiplier;

            // If one of the nodes is a metadata node
            if (s.type !== 'artist' || t.type !== 'artist') {
                const metaNode = s.type !== 'artist' ? s : t;
                const deg = nodeDegrees.get(metaNode.id) ?? 1;

                if (deg > 1) {
                    return 160 * sceneSpacingMultiplier; // Shared metadata floats wider in complex layouts
                }

                // Private petal: keep tight and category-specific
                switch (metaNode.type) {
                    case 'founded': return 72;
                    case 'label': return 78;
                    case 'genre': return 82;
                    case 'country': return 82;
                    default: return 78;
                }
            }

            // Artist-to-Artist links: scale core skeleton using AI semantic weight
            const weight = d.weight ?? 0.5;
            return computeArtistLinkDistance(weight, sceneSpacingMultiplier);
        });

        // Re-tensioned dynamic link strengths (0 for Cross-Scene Bridge Lines so clusters stay independent)
        (simulation.force("link") as d3.ForceLink<Node, Link>).strength(d => {
            if (d.isCrossSceneBridge) return 0;
            const s = d.source as Node;
            const t = d.target as Node;

            if (s.type !== 'artist' || t.type !== 'artist') {
                const metaNode = s.type !== 'artist' ? s : t;
                const deg = nodeDegrees.get(metaNode.id) ?? 1;

                if (deg > 1) {
                    return 0.08; // Holds shared metadata in place without collapsing artists
                }
                return 0.35; // Elastic tether lets petals separate from labels without collapsing into artist
            }

            const weight = d.weight ?? 0.5;
            const degS = artistArtistDegrees.get(s.id) ?? 1;
            const degT = artistArtistDegrees.get(t.id) ?? 1;
            return computeArtistLinkStrength(weight, degS, degT); // Degree-damped semantic spring
        });

        const colorScale = d3.scaleOrdinal(zceneCategoricalPalette);

        const getNodeColor = (node: Node) => {
            if (node.type === 'artist') {
                return isNodeSeedInOwnScene(node, seedArtists) ? nodeTypeColorMap.seed : nodeTypeColorMap.ai;
            }
            if (!node.type) return zceneFallbackColor;
            return nodeTypeColorMap[node.type] || colorScale(node.type);
        };

        const nodeElements = container.select(".node-group").selectAll<SVGGElement, Node>("g.node-element")
            .data(visibleNodes, (d: any) => String(d.id))
            .join(
                enter => {
                    const g = enter.append("g")
                        .attr("class", "node-element")
                        .attr("cursor", "pointer");

                    // Expanded invisible hit-box for forgiving touch/hover targets
                    g.append("circle")
                        .attr("class", "hit-box")
                        .attr("r", 35)
                        .attr("fill", "transparent")
                        .style("pointer-events", "all");

                    // Subtle halo ring for Root Artists and actively selected node
                    g.append("circle")
                        .attr("class", "node-halo")
                        .attr("r", 22)
                        .attr("fill", "none")
                        .attr("stroke", "transparent")
                        .attr("stroke-width", 0)
                        .style("pointer-events", "none");

                    g.append("text")
                        .attr("class", "node-icon material-symbols-outlined")
                        .attr("text-anchor", "middle")
                        .attr("dominant-baseline", "central")
                        .style("font-variation-settings", "'FILL' 1")
                        .style("pointer-events", "none")
                        .style("user-select", "none");

                    g.append("text")
                        .attr("class", "node-label")
                        .attr("text-anchor", "middle")
                        .attr("fill", "#e4e4e7")
                        .style("font-weight", "500")
                        .style("pointer-events", "none")
                        .style("text-shadow", isSmallScreenRef.current ? "none" : "0 1px 2px rgba(0,0,0,0.8)");
                    return g;
                }
            );

        // Bind event handlers on the merged selection so they always have the latest closures
        nodeElements
            .on("click", (event, d) => {
                event.stopPropagation();
                if (isNodeInDimmedScene(d, dimmedSceneIdsRef.current) || isNodeDimmedDuplicate(d, dimmedDuplicateNodeIdsRef.current) || isNodeFilteredOut(d, activeFilters, seedArtists)) return;
                if (window.navigator && window.navigator.vibrate) {
                    window.navigator.vibrate(10);
                }

                // V48.0 ([Law 49]): Metadata nodes (genre, founded, country) act strictly as canvas-only
                // pin/unpin spotlight lenses — never navigating to Deep Cuts or triggering Firestore fetches.
                if (isMetadataLensNodeType(d.type)) {
                    const isAlreadyPinned = Boolean(
                        pinnedLensRef.current?.kind === 'metadata' && pinnedLensRef.current.node.id === d.id
                    );
                    if (isAlreadyPinned) {
                        setPinnedLensSync(null);
                        clearNodeHoverRef.current({ forceClearPin: true });
                    } else {
                        if (isSmallScreenRef.current) {
                            pendingMobileTapPanRef.current = {
                                nodeId: String(d.id),
                                worldX: d.x ?? 0,
                                worldY: d.y ?? 0,
                            };
                            setMobileSheetSnap('short');
                            if (mobileBannerRef.current) {
                                mobileBannerRef.current.style.transition = '';
                                mobileBannerRef.current.style.maxHeight = `${mobileShortMaxPxRef.current}px`;
                            }
                            if (mobileBannerScrollRef.current) {
                                mobileBannerScrollRef.current.scrollTop = 0;
                            }
                        }
                        setPinnedLensSync({ node: d, kind: 'metadata' });
                        triggerNodeHoverRef.current(d, false);
                    }
                    onInteractionRef.current?.();
                    return;
                }

                const isTouch = isSmallScreen || (typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);

                if (isTouch) {
                    // Clicking an Artist or Label on touch automatically unpins any active metadata lens
                    if (pinnedLensRef.current) {
                        setPinnedLensSync(null);
                    }
                    const currentHoveredNodeId = hoveredNodeIdRef.current;

                    // If first tap on this node, only trigger the connection snippet overlay
                    if (!currentHoveredNodeId || !isSameNodeId(currentHoveredNodeId, d.id)) {
                        if (isSmallScreenRef.current) {
                            pendingMobileTapPanRef.current = {
                                nodeId: String(d.id),
                                worldX: d.x ?? 0,
                                worldY: d.y ?? 0,
                            };
                            setMobileSheetSnap('short');
                            if (mobileBannerRef.current) {
                                mobileBannerRef.current.style.transition = '';
                                mobileBannerRef.current.style.maxHeight = `${mobileShortMaxPxRef.current}px`;
                            }
                            if (mobileBannerScrollRef.current) {
                                mobileBannerScrollRef.current.scrollTop = 0;
                            }
                        }
                        triggerNodeHoverRef.current(d);
                        onInteractionRef.current?.();
                        return; // Do not trigger Deep Cut navigation
                    }
                    // If second tap on the same active node, proceed to navigation
                } else {
                    // Desktop: re-clicking the same pinned Entity toggles off its floating tooltip
                    // (returning to free-roam hover while keeping Deep Cuts & #F6E468 halo/arcs active);
                    // clicking a different or unpinned Entity pins its floating tooltip alongside Deep Cuts.
                    const isAlreadyPinnedEntity = Boolean(
                        pinnedLensRef.current?.kind === 'entity' &&
                        (pinnedLensRef.current.node.id.toLowerCase() === d.id.toLowerCase() ||
                            (!String(d.id).includes('::') && isSameNodeId(pinnedLensRef.current.node.id, d.id)))
                    );
                    if (isAlreadyPinnedEntity) {
                        dismissPinnedDesktopLens();
                        onInteractionRef.current?.();
                        return;
                    }
                    setPinnedLensSync({ node: d, kind: 'entity' });
                    startTracking(d.id);
                    const safeBand = getDesktopSafeCameraBand();
                    const overrideCanvasPos =
                        dimensionsRef.current.width > 0 && dimensionsRef.current.height > 0
                            ? { canvasX: safeBand.centerX, canvasY: safeBand.centerY }
                            : undefined;
                    triggerNodeHoverRef.current(d, false, overrideCanvasPos);
                    onNodeClickRef.current(d);
                    onInteractionRef.current?.();
                    return;
                }

                startTracking(d.id);
                onNodeClickRef.current(d);
                onInteractionRef.current?.();
            })
            .on("mouseenter", (event, d) => {
                if (!isSmallScreen) {
                    if (pinnedLensRef.current) return;
                    if (isNodeInDimmedScene(d, dimmedSceneIdsRef.current) || isNodeDimmedDuplicate(d, dimmedDuplicateNodeIdsRef.current) || isNodeFilteredOut(d, activeFilters, seedArtists)) return;
                    if (containerRef.current && (d.type === 'artist' || d.type === 'label' || isMetadataLensNodeType(d.type))) {
                        const rect = containerRef.current.getBoundingClientRect();
                        const x = event.clientX - rect.left;
                        const y = event.clientY - rect.top;
                        const isLeft = x < rect.width / 2;
                        const isTop = y < rect.height / 2;
                        let quadrant: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' = 'top-right';
                        if (isLeft && isTop) {
                            quadrant = 'bottom-right';
                        } else if (!isLeft && isTop) {
                            quadrant = 'bottom-left';
                        } else if (isLeft && !isTop) {
                            quadrant = 'top-right';
                        } else if (!isLeft && !isTop) {
                            quadrant = 'top-left';
                        }
                        setHoverQuadrant(quadrant);
                    }
                    triggerNodeHoverRef.current(d);
                }
            })

            .on("mouseleave", (event, d) => {
                if (!isSmallScreen) {
                    clearNodeHoverRef.current();
                }
            });

        nodeElements
            .attr("class", d => `node-element ${d.isLoading || d.isPending ? 'animate-pulse' : ''}`);

        nodeElements.select("circle.node-halo")
            .attr("r", d => isNodeSeedInOwnScene(d, seedArtists) ? 22 : 20)
            .attr("fill", d => isNodeSeedInOwnScene(d, seedArtists) ? "rgba(246, 228, 104, 0.08)" : "none")
            .attr("stroke", d => isNodeSeedInOwnScene(d, seedArtists) ? "rgba(246, 228, 104, 0.35)" : "transparent")
            .attr("stroke-width", d => isNodeSeedInOwnScene(d, seedArtists) ? 1.5 : 0);

        nodeElements.select("text.node-icon")
            .attr("fill", d => getNodeColor(d))
            .attr("opacity", d => d.isLoading || d.isPending ? 0.35 : 1)
            .style("font-size", d => {
                const isSeed = isNodeSeedInOwnScene(d, seedArtists);
                if (isSeed) return "32px";
                if (d.type === 'artist') {
                    const aaDeg = artistArtistDegrees.get(d.id) ?? 0;
                    const sceneProfile = getSceneProfile(d);
                    const isMultiPodBridge = sceneProfile.numSeeds > 1 && (d.group || 1) > sceneProfile.numSeeds;
                    return (aaDeg >= 4 || isMultiPodBridge) ? "28px" : "25px";
                }
                if (d.type === 'label') {
                    const deg = nodeDegrees.get(d.id) ?? 1;
                    return deg >= 3 ? "26px" : "22px";
                }
                if (d.type === 'country' || d.type === 'founded') return "21px";
                return "20px";
            })
            .text(d => {
                const isSeed = isNodeSeedInOwnScene(d, seedArtists);
                if (isSeed) return 'album';
                if (d.type === 'artist') return 'equalizer';
                if (d.type === 'genre') return 'library_music';
                if (d.type === 'label') return 'label';
                if (d.type === 'country') return 'location_on';
                if (d.type === 'founded') return 'event';
                return 'circle';
            });

        // Add loading spinner for loading nodes
        nodeElements.each(function (d) {
            const g = d3.select(this);
            g.select(".loading-spinner").remove();
            if (d.isLoading) {
                g.append("foreignObject")
                    .attr("class", "loading-spinner")
                    .attr("x", -12)
                    .attr("y", -12)
                    .attr("width", 24)
                    .attr("height", 24)
                    .append("xhtml:div")
                    .attr("class", "flex items-center justify-center w-full h-full")
                    .html('<div class="animate-spin text-primary"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-loader-2"><path d="M12 2v4"/><path d="m16.2 7.8 2.9-2.9"/><path d="M18 12h4"/><path d="m16.2 16.2 2.9 2.9"/><path d="M12 18v4"/><path d="m4.9 19.1 2.9-2.9"/><path d="M2 12h4"/><path d="m4.9 4.9 2.9 2.9"/></svg></div>');
            }
        });



        const isSearchActive = searchQueryRef.current.trim().length > 0;
        const hlNodes = highlightedNodesRef.current;
        const selHighlight = selectionHighlightIdsRef.current;

        nodeElements.select("text.node-label")
            .attr("y", d => isNodeSeedInOwnScene(d, seedArtists) ? 27 : 25)
            .attr("fill", d => {
                if (isNodeSeedInOwnScene(d, seedArtists)) return "#F6E468";
                if (isSearchActive && (hlNodes.has(d.id) || hlNodes.has(String(d.id).toLowerCase()) || hlNodes.has(normalizeArtistId(String(d.id))))) return "#ffffff";
                if (selHighlight && selHighlight.has(d.id)) return "#ffffff";
                return (d.type === 'artist' || d.type === 'label') ? "#e4e4e7" : "#a1a1aa";
            })
            .attr("opacity", d => {
                if (isSearchActive && (hlNodes.has(d.id) || hlNodes.has(String(d.id).toLowerCase()) || hlNodes.has(normalizeArtistId(String(d.id))))) return 1;
                if (selHighlight && selHighlight.has(d.id)) return 1;
                return (d.type === 'artist' || d.type === 'label') ? 1 : 0.8;
            })
            .style("font-size", d => {
                if (isNodeSeedInOwnScene(d, seedArtists)) return "13px";
                return (d.type === 'artist' || d.type === 'label') ? "12px" : "11px";
            })
            .style("font-weight", d => {
                if (isNodeSeedInOwnScene(d, seedArtists)) return "600";
                return (d.type === 'artist' || d.type === 'label') ? "500" : "400";
            })
            .text(d => toDisplayLabel(d));

        const dimmedSet = dimmedSceneIdsRef.current;
        const dimmedDupSet = dimmedDuplicateNodeIdsRef.current;

        nodeElements
            .attr("cursor", d => (isNodeInDimmedScene(d, dimmedSet) || isNodeDimmedDuplicate(d, dimmedDupSet) || isNodeFilteredOut(d, activeFilters, seedArtists)) ? "default" : "pointer")
            .style("opacity", d => {
                if (isNodeInDimmedScene(d, dimmedSet) || isNodeDimmedDuplicate(d, dimmedDupSet) || isNodeFilteredOut(d, activeFilters, seedArtists)) return 0.05;

                if (isSearchActive) {
                    if (hlNodes.size === 0) return 0.05;
                    const isMatch = hlNodes.has(d.id) ||
                        hlNodes.has(String(d.id).toLowerCase()) ||
                        hlNodes.has(normalizeArtistId(String(d.id)));
                    return isMatch ? 1 : 0.05;
                }

                if (selHighlight) return selHighlight.has(d.id) ? 1 : 0.15;
                return 1;
            });

        nodeElements.select("circle.hit-box").style("pointer-events", d => isNodeInDimmedScene(d, dimmedSet) || isNodeDimmedDuplicate(d, dimmedDupSet) || isNodeFilteredOut(d, activeFilters, seedArtists) ? "none" : "all");

        const nodeId = (n: any) => String(typeof n === 'string' ? n : n.id);
        const intraSceneLinks = visibleLinks.filter(l => !l.isCrossSceneBridge);
        const bridgeLinks = visibleLinks.filter(l => Boolean(l.isCrossSceneBridge));

        container.select(".link-group").selectAll<SVGLineElement, Link>("line.visual-line")
            .data(intraSceneLinks, (d: any) => `${nodeId(d.source)}-${nodeId(d.target)}`)
            .join("line")
            .attr("class", "visual-line")
            .attr("stroke", (d: any) => {
                if (isLinkInDimmedScene(d, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(d, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(d, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                if (isSearchActive) {
                    const s = nodeId(d.source);
                    const t = nodeId(d.target);
                    const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                    const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? "#F6E468" : "#e4e4e7";
                }
                const rawSelectionNode = !isPassiveSelection ? (selectedNode || peekedNode) : (peekedNode || null);
                const resolvedSel = resolveVisibleTwinNode(rawSelectionNode, visibleNodes, activeSceneId, dimmedSet, dimmedDupSet, activeFilters, seedArtists);
                const activeNode = (resolvedSel && !isNodeInDimmedScene(resolvedSel, dimmedSet) && !isNodeDimmedDuplicate(resolvedSel, dimmedDupSet) && !isNodeFilteredOut(resolvedSel, activeFilters, seedArtists) ? resolvedSel : null) || (!isPassiveSelection && activeHoveredNodeRef.current && !isNodeInDimmedScene(activeHoveredNodeRef.current, dimmedSet) && !isNodeDimmedDuplicate(activeHoveredNodeRef.current, dimmedDupSet) && !isNodeFilteredOut(activeHoveredNodeRef.current, activeFilters, seedArtists) ? activeHoveredNodeRef.current : null);
                if (activeNode && !isNodeInDimmedScene(activeNode, dimmedSet) && !isNodeDimmedDuplicate(activeNode, dimmedDupSet)) {
                    const s = nodeId(d.source);
                    const t = nodeId(d.target);
                    if (isSameNodeId(s, activeNode.id) || isSameNodeId(t, activeNode.id)) {
                        return "#F6E468";
                    }
                }
                return "#e4e4e7";
            })
            .attr("stroke-width", 1)
            .attr("stroke-opacity", (d: any) => {
                const s = nodeId(d.source);
                const t = nodeId(d.target);

                const sNode = visibleNodeById.get(s);
                const tNode = visibleNodeById.get(t);
                if (isLinkInDimmedScene(d, sNode, tNode, dimmedSet) || isLinkDimmedDuplicate(d, sNode, tNode, dimmedDupSet) || isLinkFilteredOut(d, sNode, tNode, activeFilters, visibleNodeById, seedArtists)) return 0.05;

                if (isSearchActive) {
                    if (hlNodes.size === 0) return 0.05;
                    const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                    const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? 0.6 : 0.05;
                }

                const rawSelectionNode = !isPassiveSelection ? (selectedNode || peekedNode) : (peekedNode || null);
                const resolvedSel = resolveVisibleTwinNode(rawSelectionNode, visibleNodes, activeSceneId, dimmedSet, dimmedDupSet, activeFilters, seedArtists);
                const activeNode = (resolvedSel && !isNodeInDimmedScene(resolvedSel, dimmedSet) && !isNodeDimmedDuplicate(resolvedSel, dimmedDupSet) && !isNodeFilteredOut(resolvedSel, activeFilters, seedArtists) ? resolvedSel : null) || (!isPassiveSelection && activeHoveredNodeRef.current && !isNodeInDimmedScene(activeHoveredNodeRef.current, dimmedSet) && !isNodeDimmedDuplicate(activeHoveredNodeRef.current, dimmedDupSet) && !isNodeFilteredOut(activeHoveredNodeRef.current, activeFilters, seedArtists) ? activeHoveredNodeRef.current : null);
                if (activeNode && !isNodeInDimmedScene(activeNode, dimmedSet) && !isNodeDimmedDuplicate(activeNode, dimmedDupSet)) {
                    return (isSameNodeId(s, activeNode.id) || isSameNodeId(t, activeNode.id)) ? 0.9 : 0.05;
                }

                if (selHighlight) return (selHighlight.has(s) && selHighlight.has(t)) ? 0.3 : 0.05;
                return computeRestingLinkOpacity(d, sNode, tNode, nodeDegreesRef.current);
            })
            .attr("stroke-dasharray", "3,3")
            .style("pointer-events", "none");

        // Cross-Scene Curved Bridge Lines (Default rest: neutral grey #e4e4e7, stroke-opacity 0.4, stroke-width 1.2)
        container.select(".link-group").selectAll<SVGPathElement, Link>("path.bridge-visual-line")
            .data(bridgeLinks, (d: any) => `bridge:${nodeId(d.source)}-${nodeId(d.target)}`)
            .join("path")
            .attr("class", "bridge-visual-line")
            .attr("fill", "none")
            .attr("stroke", (d: any) => {
                if (isLinkInDimmedScene(d, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(d, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(d, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return "#e4e4e7";
                if (isSearchActive) {
                    const s = nodeId(d.source);
                    const t = nodeId(d.target);
                    const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                    const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? "#F6E468" : "#e4e4e7";
                }
                return "#e4e4e7";
            })
            .attr("stroke-width", (d: any) => {
                if (isLinkInDimmedScene(d, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(d, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(d, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 1.2;
                if (isSearchActive) {
                    const s = nodeId(d.source);
                    const t = nodeId(d.target);
                    const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                    const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? 2.0 : 1.2;
                }
                return 1.2;
            })
            .attr("stroke-dasharray", "6,4")
            .attr("stroke-opacity", (d: any) => {
                if (isLinkInDimmedScene(d, undefined, undefined, dimmedSet) || isLinkDimmedDuplicate(d, undefined, undefined, dimmedDupSet) || isLinkFilteredOut(d, undefined, undefined, activeFilters, visibleNodeById, seedArtists)) return 0.05;
                if (isSearchActive) {
                    if (hlNodes.size === 0) return 0.05;
                    const s = nodeId(d.source);
                    const t = nodeId(d.target);
                    const isMatchS = hlNodes.has(s) || hlNodes.has(String(s).toLowerCase());
                    const isMatchT = hlNodes.has(t) || hlNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? 0.9 : 0.05;
                }
                return 0.4;
            })
            .attr("d", (d: any) => computeBridgePathD(d, visibleNodes))
            .style("pointer-events", "none");

        // Check if the set of artists has structurally changed
        const currentArtists = visibleNodes.filter(n => n.type === 'artist');
        const currentArtistIds = new Set(currentArtists.map(n => n.id));

        let isStructuralChange = false;
        if (currentArtistIds.size !== prevArtistIdsRef.current.size) {
            isStructuralChange = true;
        } else {
            for (const id of currentArtistIds) {
                if (!prevArtistIdsRef.current.has(id)) {
                    isStructuralChange = true;
                    break;
                }
            }
        }
        prevArtistIdsRef.current = currentArtistIds;

        // Check if layout or filters changed (ignoring pure dimension resizes)
        const allArtistsHaveExplicitSeedFlag =
            currentArtists.length > 0 && currentArtists.every(n => typeof n.isSceneSeed === 'boolean');
        const seedSignature = allArtistsHaveExplicitSeedFlag
            ? currentArtists.filter(n => n.isSceneSeed).map(n => n.id).join(',')
            : seedArtists.join(',');
        const geometrySignature = `${visibleNodes.map(n => n.id).join(',')}|${visibleLinks.map(l => `${nodeId(l.source)}-${nodeId(l.target)}`).join(',')}|${seedSignature}`;
        const isGeometryChange = prevGeometrySignatureRef.current !== geometrySignature;
        prevGeometrySignatureRef.current = geometrySignature;

        const layoutSignature = `${geometrySignature}|${JSON.stringify(activeFilters)}`;
        const isLayoutChange = prevLayoutSignatureRef.current !== layoutSignature;
        prevLayoutSignatureRef.current = layoutSignature;

        // Check if the number of nodes actually changed, rather than just their properties (like active state)
        const isLengthChange = visibleNodes.length !== prevVisibleNodesLengthRef.current;
        prevVisibleNodesLengthRef.current = visibleNodes.length;

        // Pure legend filter toggles never mutate graph geometry; skip simulation wake to guarantee zero node drift.
        if (isLayoutChange && isGeometryChange) {
            // Only trigger a high-energy restart and unpin nodes if the graph structure was actually modified
            // (nodes added/removed). If it was just a metadata change (like selecting a node which changes its class),
            // use a gentle wake (alpha = 0.2) and preserve pinned positions to prevent gravity wells.
            const restartAlpha = isLengthChange ? (isStructuralChange ? 1.0 : 0.2) : 0.2;

            if (isLengthChange) {
                // Unpin nodes so they can settle into the new layout —
                // BUT only unpin nodes that don't already have saved canvasLayout coordinates.
                // Nodes with valid fx/fy were loaded from Firestore and must NOT be cleared;
                // clearing them destroys Coordinate Memory and forces a random re-layout.
                visibleNodes.forEach(n => {
                    const hasSavedCoords = n.fx !== null && n.fx !== undefined &&
                        n.fy !== null && n.fy !== undefined;
                    if (!hasSavedCoords) {
                        n.fx = null;
                        n.fy = null;
                    }
                });

                // If ALL artist/label nodes are pinned (full canvasLayout restore), use a
                // near-zero alpha: the simulation just needs one tick to render, not to run physics.
                const artistLabelNodes = visibleNodes.filter(n => n.type === 'artist' || n.type === 'label');
                const allPinned = artistLabelNodes.length > 0 &&
                    artistLabelNodes.every(n => n.fx !== null && n.fx !== undefined &&
                        n.fy !== null && n.fy !== undefined);
                wasAllPinnedAtStartRef.current = allPinned;
                simulation.alpha(allPinned ? 0.001 : restartAlpha).alphaTarget(0).restart();
            } else {
                const artistLabelNodes = visibleNodes.filter(n => n.type === 'artist' || n.type === 'label');
                const allPinned = artistLabelNodes.length > 0 &&
                    artistLabelNodes.every(n => n.fx !== null && n.fx !== undefined &&
                        n.fy !== null && n.fy !== undefined);
                wasAllPinnedAtStartRef.current = allPinned;
                simulation.alpha(allPinned ? 0.001 : restartAlpha).alphaTarget(0).restart();
            }
        }
        // Used dimensions.width > 0 to trigger initial mount safely while preserving physics isolation during resizes
    }, [visibleNodes, visibleLinks, seedArtists, activeFilters, dimensions.width > 0]);

    const getSceneClusterCenter = useCallback((targetSceneId: string) => {
        let targetIndex = -1;
        if (scenes && scenes.length > 0) {
            targetIndex = scenes.findIndex((s, idx) => (s.sceneId || s.id || `scene-${idx + 1}`) === targetSceneId);
        }
        if (targetIndex === -1) {
            const match = targetSceneId.match(/^scene-(\d+)$/i);
            if (match) targetIndex = parseInt(match[1], 10) - 1;
        }

        const clusterNodes = visibleNodesRef.current.filter(n => {
            if (n.sceneId && n.sceneId === targetSceneId) return true;
            if (n.id && n.id.startsWith(targetSceneId + '::')) return true;
            if (targetIndex >= 0 && n.sceneIndex === targetIndex) return true;
            return false;
        });

        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        let validCount = 0;
        clusterNodes.forEach(n => {
            if (n.x !== undefined && n.y !== undefined && !isNaN(n.x) && !isNaN(n.y)) {
                if (n.x < minX) minX = n.x;
                if (n.x > maxX) maxX = n.x;
                if (n.y < minY) minY = n.y;
                if (n.y > maxY) maxY = n.y;
                validCount++;
            }
        });

        if (validCount > 0) {
            return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, validCount };
        }
        const fallbackIdx = targetIndex >= 0 ? targetIndex : 0;
        const center = getSceneCenterOffset(fallbackIdx);
        return { cx: center.x, cy: center.y, validCount: 0 };
    }, [scenes]);

    const resolveNodeSceneKey = useCallback((node: Node | null | undefined): string | null => {
        if (!node) return null;
        const rawId = String(node.id || '');
        const prefix = rawId.includes('::') ? rawId.split('::')[0] : undefined;
        const candidate = node.sceneId || prefix;
        const liveScenes = scenesRef.current;
        if (candidate && liveScenes.length > 0) {
            const matched = liveScenes.find((s, i) => (s.sceneId || s.id || `scene-${i + 1}`) === candidate);
            if (matched) {
                const idx = liveScenes.indexOf(matched);
                return matched.sceneId || matched.id || `scene-${idx + 1}`;
            }
        }
        if (typeof node.sceneIndex === 'number' && node.sceneIndex >= 0 && node.sceneIndex < liveScenes.length) {
            const s = liveScenes[node.sceneIndex];
            return s.sceneId || s.id || `scene-${node.sceneIndex + 1}`;
        }
        return candidate || null;
    }, []);

    const resolveTargetNodeAndScene = useCallback((node: Node | null) => {
        if (!node) return null;
        const rawId = String(node.id || '');
        const canonicalId = stripSceneNamespace(node.canonicalId || rawId).toLowerCase();

        // Check if node already has explicit sceneId or scene-k:: prefix
        let targetSceneId = node.sceneId;
        if (!targetSceneId) {
            const match = rawId.match(/^(scene-\d+)::/i);
            if (match) targetSceneId = match[1];
        }

        // Look up candidate matching nodes in visibleNodesRef.current
        const candidates = visibleNodesRef.current.filter(n => {
            if (node.type && n.type && n.type !== node.type) return false;
            const nCanon = stripSceneNamespace(n.canonicalId || n.id).toLowerCase();
            return nCanon === canonicalId || isSameNodeId(n.id, node.id);
        });

        if (candidates.length === 0) {
            return { targetSceneId: targetSceneId || activeSceneId || 'scene-1', targetNode: null };
        }

        const bestNode = resolveVisibleTwinNode(
            node,
            visibleNodesRef.current,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet,
            activeFilters,
            seedArtists
        ) || candidates[0];

        const resolvedSceneId =
            resolveNodeSceneKey(bestNode) ||
            targetSceneId ||
            activeSceneId ||
            'scene-1';

        return { targetSceneId: resolvedSceneId, targetNode: bestNode };
    }, [activeSceneId, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists, resolveNodeSceneKey]);

    const lastCameraFollowedNodeIdRef = useRef<string | null>(null);
    const lastReorderCameraNonceRef = useRef<number>(0);

    const isSnippetTargetNavigable = useCallback((targetNodeId?: string, excludeNodeId?: string): Node | null => {
        const nodesForLookup = visibleNodesRef.current.length > 0 ? visibleNodesRef.current : visibleNodes;
        return resolveNavigableSnippetTarget({
            targetNodeId,
            visibleNodes: nodesForLookup,
            activeFilters,
            seedArtists,
            dimmedSceneIdsSet: dimmedSceneIdsRef.current,
            dimmedDuplicateNodeIdsSet: dimmedDuplicateNodeIdsRef.current,
            activeSceneId,
            excludeNodeId,
        });
    }, [activeFilters, seedArtists, activeSceneId, visibleNodes, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet]);

    const handleSnippetConnectionClick = useCallback((targetNodeId?: string) => {
        const targetNode = isSnippetTargetNavigable(
            targetNodeId,
            activeHoveredNodeRef.current?.id || hoveredLinkRef.current?.nodeId
        );
        if (!targetNode) return;

        if (isSmallScreenRef.current) {
            if (pinnedLensRef.current) {
                setPinnedLensSync(null);
            }
            setMobileSheetSnap('short');
            if (mobileBannerRef.current) {
                mobileBannerRef.current.style.transition = '';
                mobileBannerRef.current.style.maxHeight = `${mobileShortMaxPxRef.current}px`;
            }
            if (mobileBannerScrollRef.current) {
                mobileBannerScrollRef.current.scrollTop = 0;
            }
            pendingMobileTapPanRef.current = {
                nodeId: String(targetNode.id),
                worldX: targetNode.x ?? 0,
                worldY: targetNode.y ?? 0,
                centerHorizontal: true,
            };
            triggerNodeHoverRef.current(targetNode);
            if (hasMultiSceneControlsRef.current) {
                const targetSceneKey = resolveNodeSceneKey(targetNode);
                if (targetSceneKey) {
                    onCameraSceneFocusChangeRef.current?.(targetSceneKey);
                }
            }
            onInteractionRef.current?.();
            return;
        }

        // Desktop: smoothly pan camera to target node, transfer pinned tooltip to its centered destination, and sync Deep Cuts
        frozenPinnedTooltipPosRef.current = null;
        lastCameraFollowedNodeIdRef.current = String(targetNode.id || '');
        stopTracking();

        let overrideCanvasPos: { canvasX: number; canvasY: number } | undefined;
        if (
            svgRef.current &&
            zoomRef.current &&
            dimensionsRef.current.width > 0 &&
            dimensionsRef.current.height > 0 &&
            typeof targetNode.x === 'number' &&
            typeof targetNode.y === 'number' &&
            !Number.isNaN(targetNode.x) &&
            !Number.isNaN(targetNode.y)
        ) {
            const band = getDesktopSafeCameraBand();
            const currentK = d3.zoomTransform(svgRef.current).k;
            const targetK = currentK < 0.65 ? 0.85 : currentK;
            const targetTx = band.centerX - targetK * targetNode.x;
            const targetTy = band.centerY - targetK * targetNode.y;
            pendingCameraTargetTransformRef.current = {
                x: targetTx,
                y: targetTy,
                k: targetK,
                centerCanvas: true,
                targetCanvasX: band.centerX,
                targetCanvasY: band.centerY,
                expiresAt: Date.now() + 650,
            };
            d3.select(svgRef.current)
                .transition()
                .duration(500)
                .ease(d3.easeCubicOut)
                .call(zoomRef.current.transform as any, d3.zoomIdentity.translate(targetTx, targetTy).scale(targetK));
            overrideCanvasPos = { canvasX: band.centerX, canvasY: band.centerY };
        }

        setPinnedLensSync({ node: targetNode, kind: 'entity' });
        triggerNodeHoverRef.current(targetNode, false, overrideCanvasPos);
        if (hasMultiSceneControlsRef.current) {
            const targetSceneKey = resolveNodeSceneKey(targetNode);
            if (targetSceneKey) {
                onCameraSceneFocusChangeRef.current?.(targetSceneKey);
            }
        }
        onNodeClickRef.current(targetNode);
        onInteractionRef.current?.();
    }, [isSnippetTargetNavigable, setPinnedLensSync, stopTracking, resolveNodeSceneKey, getDesktopSafeCameraBand]);

    // V47.20: Full-constellation camera fit after 0-Token Scene Reordering.
    // Runs immediately BEFORE Smart Camera Follow so pre-seeding lastCameraFollowedNodeIdRef
    // (when actively selected) prevents remapped selection from fighting or canceling fitGraphToScreen(750),
    // while fitAll: false on mobile suppresses background camera jumps (Law 44).
    useEffect(() => {
        if (!reorderCameraSignal || reorderCameraSignal.nonce <= lastReorderCameraNonceRef.current) return;
        lastReorderCameraNonceRef.current = reorderCameraSignal.nonce;
        const activeNode = selectedNode || peekedNode;
        if (!isPassiveSelection && activeNode) {
            lastCameraFollowedNodeIdRef.current = String(activeNode.id || '');
        }
        stopTracking();
        if (reorderCameraSignal.fitAll && !isSmallScreenRef.current) {
            onCameraSceneFocusChangeRef.current?.(null);
            fitGraphToScreen(750);
        }
    }, [reorderCameraSignal, selectedNode, peekedNode, isPassiveSelection, fitGraphToScreen, stopTracking]);

    // Smart Camera Follow: direct camera across Scenarios A, B, and C when navigating DEEP CUTS or selecting nodes
    useEffect(() => {
        const isSearchActive = searchQuery.trim().length > 0;
        if (isSearchActive) return;

        const activeNode = selectedNode || peekedNode;
        if (!activeNode) {
            stopTracking();
            lastCameraFollowedNodeIdRef.current = null;
            return;
        }

        // Guardrail 2: On initial load / passive selection, Scene 1 framing is handled by focusSceneCluster on mount
        if (isPassiveSelection) {
            return;
        }

        const activeIdStr = String(activeNode.id || '');
        if (lastCameraFollowedNodeIdRef.current === activeIdStr) {
            return;
        }
        if (
            isSmallScreenRef.current &&
            hoveredLinkRef.current?.nodeId &&
            (hoveredLinkRef.current.nodeId.toLowerCase() === activeIdStr.toLowerCase() ||
                isSameNodeId(hoveredLinkRef.current.nodeId, activeIdStr))
        ) {
            lastCameraFollowedNodeIdRef.current = activeIdStr;
            return;
        }
        lastCameraFollowedNodeIdRef.current = activeIdStr;

        if (!svgRef.current || !zoomRef.current || dimensionsRef.current.width === 0) return;

        const resolution = resolveTargetNodeAndScene(activeNode);
        if (!resolution) return;
        const { targetSceneId, targetNode } = resolution;

        const transform = d3.zoomTransform(svgRef.current);
        const currentK = transform.k;
        const { width, height } = dimensionsRef.current;
        const worldCenterX = (width / 2 - transform.x) / currentK;
        const worldCenterY = (height / 2 - transform.y) / currentK;

        const targetClusterCenter = getSceneClusterCenter(targetSceneId);
        const distToTargetCluster = Math.hypot(worldCenterX - targetClusterCenter.cx, worldCenterY - targetClusterCenter.cy);

        // Scenario A (Zoomed Out Overview) or Scenario B (Camera Centered on Another Scene)
        if (currentK < 0.65 || distToTargetCluster > 500) {
            stopTracking();
            focusSceneCluster(targetSceneId, 750);
            if (hasMultiSceneControlsRef.current) {
                onCameraSceneFocusChangeRef.current?.(targetSceneId);
            }
            return;
        }

        // Scenario C (Zoomed In Within the Same Scene)
        if (targetNode && typeof targetNode.x === 'number' && typeof targetNode.y === 'number' && !isNaN(targetNode.x) && !isNaN(targetNode.y)) {
            const sx = transform.x + currentK * targetNode.x;
            const sy = transform.y + currentK * targetNode.y;
            const band = getDesktopSafeCameraBand();
            const margin = 80;
            const topMargin = band.isLegendActive ? band.topPanThreshold : margin;
            const rightMargin = band.isLegendActive ? Math.max(margin, band.safeRight) : margin;
            const isOffScreen = sx < margin || sx > width - rightMargin || sy < topMargin || sy > height - margin;

            if (isOffScreen) {
                stopTracking();
                const targetTx = band.centerX - currentK * targetNode.x;
                const targetTy = band.centerY - currentK * targetNode.y;
                pendingCameraTargetTransformRef.current = {
                    x: targetTx,
                    y: targetTy,
                    k: currentK,
                    centerCanvas: true,
                    targetCanvasX: band.centerX,
                    targetCanvasY: band.centerY,
                    expiresAt: Date.now() + 700,
                };
                d3.select(svgRef.current)
                    .interrupt()
                    .transition()
                    .duration(550)
                    .ease(d3.easeCubicOut)
                    .call(zoomRef.current.transform as any, d3.zoomIdentity.translate(targetTx, targetTy).scale(currentK));
            }
        }
    }, [selectedNode, peekedNode, searchQuery, isPassiveSelection, resolveTargetNodeAndScene, getSceneClusterCenter, focusSceneCluster, stopTracking, getDesktopSafeCameraBand]);

    // Pin Hover Box and highlight connections when selectedNode or peekedNode changes
    useEffect(() => {
        const nextSelectedId = selectedNode?.id ?? null;
        const selectedChanged = prevSelectedNodeIdRef.current !== nextSelectedId;
        prevSelectedNodeIdRef.current = nextSelectedId;

        if (isPassiveSelection) {
            if (pinnedLensRef.current || hoveredLinkRef.current?.isPinned) {
                setPinnedLensSync(null);
            }
            if (clearNodeHoverRef.current) clearNodeHoverRef.current({ forceClearPin: true });
            setHoveredLink(null);
            return;
        }

        const activeNode = selectedNode || peekedNode;
        const currentPin = pinnedLensRef.current;

        // Metadata lenses are canvas-only spotlights and clear on external selectedNode changes.
        // Entity snippet locks are intent-based: they persist across < / > stepping (both open DEEP CUTS
        // and collapsed full-wide mode) until explicitly unlocked (empty-canvas click, re-click, Escape, scene jump, or Fit).
        if (selectedChanged && currentPin?.kind === 'metadata') {
            const matchesPinned = Boolean(
                activeNode &&
                (currentPin.node.id.toLowerCase() === activeNode.id.toLowerCase() ||
                    (!String(activeNode.id).includes('::') && isSameNodeId(currentPin.node.id, activeNode.id)))
            );
            if (!matchesPinned) {
                setPinnedLensSync(null);
            }
        }

        const postMetaPin = pinnedLensRef.current;
        if (
            postMetaPin?.kind === 'metadata' &&
            !isNodeInDimmedScene(postMetaPin.node, dimmedSceneIdsSet) &&
            !isNodeDimmedDuplicate(postMetaPin.node, dimmedDuplicateNodeIdsSet) &&
            !isNodeFilteredOut(postMetaPin.node, activeFilters, seedArtists)
        ) {
            return;
        }

        const resolvedActiveNode = resolveVisibleTwinNode(
            activeNode,
            visibleNodes,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet,
            activeFilters,
            seedArtists
        );

        const isResolvedVisible = Boolean(
            resolvedActiveNode &&
            !isNodeInDimmedScene(resolvedActiveNode, dimmedSceneIdsSet) &&
            !isNodeDimmedDuplicate(resolvedActiveNode, dimmedDuplicateNodeIdsSet) &&
            !isNodeFilteredOut(resolvedActiveNode, activeFilters, seedArtists)
        );

        if (selectedChanged && currentPin?.kind === 'entity') {
            const matchesPinned = Boolean(
                resolvedActiveNode &&
                (currentPin.node.id.toLowerCase() === resolvedActiveNode.id.toLowerCase() ||
                    (!String(resolvedActiveNode.id).includes('::') && isSameNodeId(currentPin.node.id, resolvedActiveNode.id)))
            );
            if (!matchesPinned) {
                if (resolvedActiveNode && isResolvedVisible) {
                    setPinnedLensSync({ node: resolvedActiveNode, kind: 'entity' });
                } else {
                    setPinnedLensSync(null);
                }
            }
        }

        const activePin = pinnedLensRef.current;
        if (isResolvedVisible && resolvedActiveNode && triggerNodeHoverRef.current) {
            const isPinnedEntityMatch = Boolean(
                activePin?.kind === 'entity' &&
                (activePin.node.id.toLowerCase() === resolvedActiveNode.id.toLowerCase() ||
                    (!String(resolvedActiveNode.id).includes('::') && isSameNodeId(activePin.node.id, resolvedActiveNode.id)))
            );
            const isMobileBannerEntityMatch = Boolean(
                isSmallScreenRef.current &&
                hoveredLinkRef.current?.nodeId &&
                (hoveredLinkRef.current.nodeId.toLowerCase() === resolvedActiveNode.id.toLowerCase() ||
                    isSameNodeId(hoveredLinkRef.current.nodeId, resolvedActiveNode.id))
            );
            const destinationCanvasPos = isPinnedEntityMatch && !isSmallScreenRef.current
                ? resolveNodeTargetCanvasPos(resolvedActiveNode)
                : undefined;
            // Keep intent-locked Desktop Entity snippet (transferring across < / > steps) and active Mobile Entity banner open;
            // use programmatic spotlight (no tooltip) when unlocked.
            triggerNodeHoverRef.current(resolvedActiveNode, !(isPinnedEntityMatch || isMobileBannerEntityMatch), destinationCanvasPos);
        } else if (clearNodeHoverRef.current) {
            clearNodeHoverRef.current();
        }
    }, [selectedNode, peekedNode, isPassiveSelection, activeSceneId, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists, visibleNodes, setPinnedLensSync, resolveNodeTargetCanvasPos]);

    // Dedicated Halo Ring Effect: highlights both actively selected Entities and pinned Metadata lenses
    useEffect(() => {
        if (!svgRef.current) return;
        const svg = d3.select(svgRef.current);
        const container = svg.select<SVGGElement>("g.main-container");
        if (container.empty()) return;
        const nodeElements = container.select(".node-group").selectAll<SVGGElement, Node>("g.node-element");

        const isSearchActive = searchQuery.trim().length > 0;
        const rawSelectionNode = !isPassiveSelection ? (selectedNode || peekedNode) : (peekedNode || null);
        const resolvedSelectionNode = resolveVisibleTwinNode(
            rawSelectionNode,
            visibleNodes,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet,
            activeFilters,
            seedArtists
        );
        const isSelectionSuppressed = Boolean(
            resolvedSelectionNode &&
            (isNodeInDimmedScene(resolvedSelectionNode, dimmedSceneIdsSet) ||
                isNodeDimmedDuplicate(resolvedSelectionNode, dimmedDuplicateNodeIdsSet) ||
                isNodeFilteredOut(resolvedSelectionNode, activeFilters, seedArtists))
        );
        const activeEntityNode = (!isSearchActive && !isSelectionSuppressed) ? resolvedSelectionNode : null;
        const activePinnedId = !isSearchActive ? pinnedMetadataNodeId : null;

        const isHaloActive = (d: Node): boolean => {
            if (isNodeInDimmedScene(d, dimmedSceneIdsSet) || isNodeDimmedDuplicate(d, dimmedDuplicateNodeIdsSet) || isNodeFilteredOut(d, activeFilters, seedArtists)) return false;
            if (activePinnedId && d.id.toLowerCase() === activePinnedId.toLowerCase()) return true;
            if (!activeEntityNode) return false;
            const hasActiveNs = String(activeEntityNode.id).includes('::');
            return hasActiveNs
                ? activeEntityNode.id.toLowerCase() === d.id.toLowerCase()
                : isSameNodeId(activeEntityNode.id, d.id);
        };

        nodeElements.select("circle.node-halo")
            .attr("r", d => isNodeSeedInOwnScene(d, seedArtists) ? 22 : (isMetadataLensNodeType(d.type) ? 16 : 20))
            .attr("fill", d => {
                if (isHaloActive(d)) return "rgba(246, 228, 104, 0.14)";
                return isNodeSeedInOwnScene(d, seedArtists) ? "rgba(246, 228, 104, 0.08)" : "none";
            })
            .attr("stroke-width", d => {
                if (isHaloActive(d)) return 2;
                return isNodeSeedInOwnScene(d, seedArtists) ? 1.5 : 0;
            })
            .attr("stroke", d => {
                if (isHaloActive(d)) return "rgba(246, 228, 104, 0.85)";
                return isNodeSeedInOwnScene(d, seedArtists) ? "rgba(246, 228, 104, 0.35)" : "transparent";
            });
    }, [pinnedMetadataNodeId, selectedNode, peekedNode, isPassiveSelection, searchQuery, activeSceneId, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists, visibleNodes]);

    useEffect(() => {
        if (!svgRef.current) return;
        const svg = d3.select(svgRef.current);
        const container = svg.select<SVGGElement>("g.main-container");
        if (container.empty()) return;
        const nodeElements = container.select(".node-group").selectAll<SVGGElement, Node>("g.node-element");
        const visibleNodeByIdMap = new Map<string, Node>(visibleNodes.map(n => [n.id, n]));

        const isSearchActive = searchQuery.trim().length > 0;
        const rawSelectionNode = (!isPassiveSelection ? (selectedNode || peekedNode) : (peekedNode || null));
        const resolvedSelectionNode = resolveVisibleTwinNode(
            rawSelectionNode,
            visibleNodes,
            activeSceneId,
            dimmedSceneIdsSet,
            dimmedDuplicateNodeIdsSet,
            activeFilters,
            seedArtists
        );
        const isActiveSelectionDimmed = Boolean(resolvedSelectionNode && isNodeInDimmedScene(resolvedSelectionNode, dimmedSceneIdsSet));
        const isActiveSelectionDuplicateDimmed = Boolean(resolvedSelectionNode && isNodeDimmedDuplicate(resolvedSelectionNode, dimmedDuplicateNodeIdsSet));
        const isActiveSelectionFilteredOut = Boolean(resolvedSelectionNode && isNodeFilteredOut(resolvedSelectionNode, activeFilters, seedArtists));
        const isActiveSelectionSuppressed = isActiveSelectionDimmed || isActiveSelectionDuplicateDimmed || isActiveSelectionFilteredOut;
        const effectiveSelHighlight = isActiveSelectionSuppressed ? null : selectionHighlightIds;
        if (
            activeHoveredNodeRef.current &&
            (isNodeInDimmedScene(activeHoveredNodeRef.current, dimmedSceneIdsSet) ||
                isNodeDimmedDuplicate(activeHoveredNodeRef.current, dimmedDuplicateNodeIdsSet) ||
                isNodeFilteredOut(activeHoveredNodeRef.current, activeFilters, seedArtists))
        ) {
            activeHoveredNodeRef.current = null;
            hoveredNodeIdRef.current = null;
            setHoveredNodeId(null);
            setHoveredLink(null);
        }

        nodeElements.attr("cursor", d => (isNodeInDimmedScene(d, dimmedSceneIdsSet) || isNodeDimmedDuplicate(d, dimmedDuplicateNodeIdsSet) || isNodeFilteredOut(d, activeFilters, seedArtists)) ? "default" : "pointer");
        nodeElements.select("circle.hit-box").style("pointer-events", d => isNodeInDimmedScene(d, dimmedSceneIdsSet) || isNodeDimmedDuplicate(d, dimmedDuplicateNodeIdsSet) || isNodeFilteredOut(d, activeFilters, seedArtists) ? "none" : "all");

        const activeHoverNode =
            (!isActiveSelectionSuppressed ? resolvedSelectionNode : null) ||
            (!isPassiveSelection &&
                activeHoveredNodeRef.current &&
                !isNodeInDimmedScene(activeHoveredNodeRef.current, dimmedSceneIdsSet) &&
                !isNodeDimmedDuplicate(activeHoveredNodeRef.current, dimmedDuplicateNodeIdsSet) &&
                !isNodeFilteredOut(activeHoveredNodeRef.current, activeFilters, seedArtists)
                ? activeHoveredNodeRef.current
                : null);

        // Compute 1st-degree spotlight neighborhood matching programmatic triggerNodeHover 1:1
        // so clicking an Entity and moving the mouse away produces zero opacity snap.
        let activeSpotlightNodeIds: Set<string> | null = null;
        const activeHasNs = Boolean(activeHoverNode && String(activeHoverNode.id).includes('::'));
        if (!isSearchActive && activeHoverNode) {
            activeSpotlightNodeIds = new Set<string>([activeHoverNode.id.toLowerCase()]);
            if (!activeHasNs) {
                activeSpotlightNodeIds.add(normalizeArtistId(stripSceneNamespace(activeHoverNode.canonicalId || activeHoverNode.id)));
            }
            visibleLinks.forEach(l => {
                const s = typeof l.source === 'string' ? l.source : (l.source as Node).id;
                const t = typeof l.target === 'string' ? l.target : (l.target as Node).id;
                const sNode = visibleNodeByIdMap.get(s);
                const tNode = visibleNodeByIdMap.get(t);
                if (isLinkInDimmedScene(l, sNode, tNode, dimmedSceneIdsSet) || isLinkDimmedDuplicate(l, sNode, tNode, dimmedDuplicateNodeIdsSet) || isLinkFilteredOut(l, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)) {
                    return;
                }
                const isFirstDegree = activeHasNs
                    ? (s.toLowerCase() === activeHoverNode.id.toLowerCase() || t.toLowerCase() === activeHoverNode.id.toLowerCase())
                    : (isSameNodeId(s, activeHoverNode.id) || isSameNodeId(t, activeHoverNode.id));
                if (isFirstDegree) {
                    activeSpotlightNodeIds!.add(s.toLowerCase());
                    activeSpotlightNodeIds!.add(t.toLowerCase());
                    if (!activeHasNs) {
                        activeSpotlightNodeIds!.add(normalizeArtistId(stripSceneNamespace(s)));
                        activeSpotlightNodeIds!.add(normalizeArtistId(stripSceneNamespace(t)));
                    }
                }
            });
        }

        const isNodeInActiveSpotlight = (d: Node): boolean => {
            if (!activeSpotlightNodeIds) return false;
            if (activeHasNs) return activeSpotlightNodeIds.has(d.id.toLowerCase());
            const dCanon = stripSceneNamespace(d.canonicalId || d.id);
            return activeSpotlightNodeIds.has(d.id.toLowerCase()) || activeSpotlightNodeIds.has(normalizeArtistId(dCanon));
        };

        nodeElements
            .transition().duration(300)
            .style("opacity", d => {
                if (isNodeInDimmedScene(d, dimmedSceneIdsSet) || isNodeDimmedDuplicate(d, dimmedDuplicateNodeIdsSet) || isNodeFilteredOut(d, activeFilters, seedArtists)) return 0.05;

                // Search priority: If search query is non-empty, it takes absolute top priority
                if (isSearchActive) {
                    if (highlightedNodes.size === 0) return 0.05;
                    const isMatch = highlightedNodes.has(d.id) ||
                        highlightedNodes.has(String(d.id).toLowerCase()) ||
                        highlightedNodes.has(normalizeArtistId(String(d.id)));
                    return isMatch ? 1 : 0.05;
                }

                if (activeSpotlightNodeIds) {
                    return isNodeInActiveSpotlight(d) ? 1 : 0.15;
                }

                if (effectiveSelHighlight) {
                    return effectiveSelHighlight.has(d.id) ? 1 : 0.15;
                }
                return 1;
            });

        nodeElements.select("text.node-label")
            .transition().duration(300)
            .attr("fill", d => {
                if (isNodeSeedInOwnScene(d, seedArtists)) return "#F6E468";
                const isSearchMatch = isSearchActive && (highlightedNodes.has(d.id) || highlightedNodes.has(String(d.id).toLowerCase()) || highlightedNodes.has(normalizeArtistId(String(d.id))));
                const isSpotlightMatch = activeSpotlightNodeIds
                    ? isNodeInActiveSpotlight(d)
                    : Boolean(effectiveSelHighlight && effectiveSelHighlight.has(d.id));
                if (isSearchMatch || isSpotlightMatch) return "#ffffff";
                return (d.type === 'artist' || d.type === 'label') ? "#e4e4e7" : "#a1a1aa";
            })
            .attr("opacity", d => {
                const isSearchMatch = isSearchActive && (highlightedNodes.has(d.id) || highlightedNodes.has(String(d.id).toLowerCase()) || highlightedNodes.has(normalizeArtistId(String(d.id))));
                const isSpotlightMatch = activeSpotlightNodeIds
                    ? isNodeInActiveSpotlight(d)
                    : Boolean(effectiveSelHighlight && effectiveSelHighlight.has(d.id));
                if (isSearchMatch || isSpotlightMatch) return 1;
                return (d.type === 'artist' || d.type === 'label') ? 1 : 0.8;
            });

        container.select(".link-group").selectAll<SVGLineElement, Link>("line.visual-line")
            .transition().duration(300)
            .attr("stroke", (d: any) => {
                const s = typeof d.source === 'string' ? d.source : d.source.id;
                const t = typeof d.target === 'string' ? d.target : d.target.id;
                const sNode = visibleNodeByIdMap.get(s);
                const tNode = visibleNodeByIdMap.get(t);
                if (isLinkInDimmedScene(d, sNode, tNode, dimmedSceneIdsSet) || isLinkDimmedDuplicate(d, sNode, tNode, dimmedDuplicateNodeIdsSet) || isLinkFilteredOut(d, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)) return "#e4e4e7";
                if (isSearchActive) {
                    const isMatchS = highlightedNodes.has(s) || highlightedNodes.has(String(s).toLowerCase());
                    const isMatchT = highlightedNodes.has(t) || highlightedNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? "#F6E468" : "#e4e4e7";
                }
                if (!activeHoverNode) return "#e4e4e7";
                const isFirstDegree = activeHasNs
                    ? (s.toLowerCase() === activeHoverNode.id.toLowerCase() || t.toLowerCase() === activeHoverNode.id.toLowerCase())
                    : (isSameNodeId(s, activeHoverNode.id) || isSameNodeId(t, activeHoverNode.id));
                return isFirstDegree ? "#F6E468" : "#e4e4e7";
            })
            .attr("stroke-opacity", (d: any) => {
                const s = typeof d.source === 'string' ? d.source : d.source.id;
                const t = typeof d.target === 'string' ? d.target : d.target.id;

                const sNode = visibleNodeByIdMap.get(s);
                const tNode = visibleNodeByIdMap.get(t);
                if (isLinkInDimmedScene(d, sNode, tNode, dimmedSceneIdsSet) || isLinkDimmedDuplicate(d, sNode, tNode, dimmedDuplicateNodeIdsSet) || isLinkFilteredOut(d, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)) return 0.05;

                if (isSearchActive) {
                    if (highlightedNodes.size === 0) return 0.05;
                    const isMatchS = highlightedNodes.has(s) || highlightedNodes.has(String(s).toLowerCase());
                    const isMatchT = highlightedNodes.has(t) || highlightedNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? 0.6 : 0.05;
                }

                if (activeHoverNode) {
                    const isFirstDegree = activeHasNs
                        ? (s.toLowerCase() === activeHoverNode.id.toLowerCase() || t.toLowerCase() === activeHoverNode.id.toLowerCase())
                        : (isSameNodeId(s, activeHoverNode.id) || isSameNodeId(t, activeHoverNode.id));
                    return isFirstDegree ? 0.9 : 0.05;
                }

                if (effectiveSelHighlight) return (effectiveSelHighlight.has(s) && effectiveSelHighlight.has(t)) ? 0.3 : 0.05;
                return computeRestingLinkOpacity(d, sNode, tNode, nodeDegreesRef.current);
            });

        // Cross-Scene Bridge Lines: Default rest (neutral grey #e4e4e7, opacity 0.35, width 1.2; 0.05 if either endpoint is dimmed, filtered out, or excluded by search)
        // Active hover or selection (non-dimmed and non-filtered) illuminates connected bridges in yellow #F6E468
        container.select(".link-group").selectAll<SVGPathElement, Link>("path.bridge-visual-line")
            .transition().duration(300)
            .attr("stroke", (d: any) => {
                const s = typeof d.source === 'string' ? d.source : d.source.id;
                const t = typeof d.target === 'string' ? d.target : d.target.id;
                const sNode = visibleNodeByIdMap.get(s);
                const tNode = visibleNodeByIdMap.get(t);
                if (isLinkInDimmedScene(d, sNode, tNode, dimmedSceneIdsSet) || isLinkDimmedDuplicate(d, sNode, tNode, dimmedDuplicateNodeIdsSet) || isLinkFilteredOut(d, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)) return "#e4e4e7";
                if (isSearchActive) {
                    const isMatchS = highlightedNodes.has(s) || highlightedNodes.has(String(s).toLowerCase());
                    const isMatchT = highlightedNodes.has(t) || highlightedNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? "#F6E468" : "#e4e4e7";
                }
                if (!activeHoverNode) return "#e4e4e7";
                const isConnected = activeHasNs
                    ? (s.toLowerCase() === activeHoverNode.id.toLowerCase() || t.toLowerCase() === activeHoverNode.id.toLowerCase())
                    : (isSameNodeId(s, activeHoverNode.id) || isSameNodeId(t, activeHoverNode.id));
                return isConnected ? "#F6E468" : "#e4e4e7";
            })
            .attr("stroke-opacity", (d: any) => {
                const s = typeof d.source === 'string' ? d.source : d.source.id;
                const t = typeof d.target === 'string' ? d.target : d.target.id;
                const sNode = visibleNodeByIdMap.get(s);
                const tNode = visibleNodeByIdMap.get(t);
                if (isLinkInDimmedScene(d, sNode, tNode, dimmedSceneIdsSet) || isLinkDimmedDuplicate(d, sNode, tNode, dimmedDuplicateNodeIdsSet) || isLinkFilteredOut(d, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)) return 0.05;
                if (isSearchActive) {
                    if (highlightedNodes.size === 0) return 0.05;
                    const isMatchS = highlightedNodes.has(s) || highlightedNodes.has(String(s).toLowerCase());
                    const isMatchT = highlightedNodes.has(t) || highlightedNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? 0.9 : 0.05;
                }
                if (!activeHoverNode) return 0.35;
                const isConnected = activeHasNs
                    ? (s.toLowerCase() === activeHoverNode.id.toLowerCase() || t.toLowerCase() === activeHoverNode.id.toLowerCase())
                    : (isSameNodeId(s, activeHoverNode.id) || isSameNodeId(t, activeHoverNode.id));
                return isConnected ? 0.95 : 0.05;
            })
            .attr("stroke-width", (d: any) => {
                const s = typeof d.source === 'string' ? d.source : d.source.id;
                const t = typeof d.target === 'string' ? d.target : d.target.id;
                const sNode = visibleNodeByIdMap.get(s);
                const tNode = visibleNodeByIdMap.get(t);
                if (isLinkInDimmedScene(d, sNode, tNode, dimmedSceneIdsSet) || isLinkDimmedDuplicate(d, sNode, tNode, dimmedDuplicateNodeIdsSet) || isLinkFilteredOut(d, sNode, tNode, activeFilters, visibleNodeByIdMap, seedArtists)) return 1.2;
                if (isSearchActive) {
                    const isMatchS = highlightedNodes.has(s) || highlightedNodes.has(String(s).toLowerCase());
                    const isMatchT = highlightedNodes.has(t) || highlightedNodes.has(String(t).toLowerCase());
                    return (isMatchS && isMatchT) ? 2.0 : 1.2;
                }
                if (!activeHoverNode) return 1.2;
                const isConnected = activeHasNs
                    ? (s.toLowerCase() === activeHoverNode.id.toLowerCase() || t.toLowerCase() === activeHoverNode.id.toLowerCase())
                    : (isSameNodeId(s, activeHoverNode.id) || isSameNodeId(t, activeHoverNode.id));
                return isConnected ? 2.0 : 1.2;
            });

        // Re-apply an active pinned metadata lens after filter changes so it isn't clobbered by resting transitions
        const pinnedMeta = pinnedLensRef.current?.kind === 'metadata' ? pinnedLensRef.current.node : null;
        if (!isSearchActive && pinnedMeta && !isNodeInDimmedScene(pinnedMeta, dimmedSceneIdsSet) && !isNodeDimmedDuplicate(pinnedMeta, dimmedDuplicateNodeIdsSet) && !isNodeFilteredOut(pinnedMeta, activeFilters, seedArtists)) {
            triggerNodeHoverRef.current?.(pinnedMeta, false);
        }
    }, [selectionHighlightIds, highlightedNodes, activeFilters, visibleNodes, visibleLinks, selectedNode, peekedNode, searchQuery, seedArtists, isPassiveSelection, activeSceneId, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet]);

    const mobileNavigableDeck = useMemo(
        () =>
            buildVisibleNavigableDeck({
                activeNodes,
                visibleNodes,
                pinnedNodes,
                activeSceneId,
                dimmedSceneIdsSet,
                dimmedDuplicateNodeIdsSet,
                activeFilters,
                seedArtists,
            }),
        [activeNodes, visibleNodes, pinnedNodes, activeSceneId, dimmedSceneIdsSet, dimmedDuplicateNodeIdsSet, activeFilters, seedArtists]
    );

    const mobileDeckIndex = useMemo(() => {
        if (!hoveredLink?.nodeId || mobileNavigableDeck.length === 0) return -1;
        const targetLower = hoveredLink.nodeId.toLowerCase();
        const exactIdx = mobileNavigableDeck.findIndex(n => String(n.id || '').toLowerCase() === targetLower);
        if (exactIdx !== -1) return exactIdx;
        return mobileNavigableDeck.findIndex(n => isSameNodeId(n.id, hoveredLink.nodeId));
    }, [hoveredLink?.nodeId, mobileNavigableDeck]);

    const activeMobileDeckNode = mobileDeckIndex >= 0 ? mobileNavigableDeck[mobileDeckIndex] : undefined;
    const activeMobileSceneName = useMemo(() => {
        if (!scenes || scenes.length <= 1 || !activeMobileDeckNode) return null;
        const byIdIdx = activeMobileDeckNode.sceneId
            ? scenes.findIndex((s, i) => (s.sceneId || s.id || `scene-${i + 1}`) === activeMobileDeckNode.sceneId)
            : -1;
        const resolvedIdx = byIdIdx >= 0
            ? byIdIdx
            : (typeof activeMobileDeckNode.sceneIndex === 'number' && activeMobileDeckNode.sceneIndex >= 0 && activeMobileDeckNode.sceneIndex < scenes.length
                ? activeMobileDeckNode.sceneIndex
                : -1);
        if (resolvedIdx < 0) return null;
        return getSceneDisplayName(scenes[resolvedIdx], resolvedIdx);
    }, [scenes, activeMobileDeckNode]);

    const viewportHeightPx = typeof window !== 'undefined' && window.innerHeight > 0 ? window.innerHeight : 667;
    const canvasHeightPx = dimensions.height > 0 ? dimensions.height : Math.max(300, viewportHeightPx - 56);
    const mobileShortMaxPx = Math.min(250, Math.round(viewportHeightPx * 0.38));
    mobileShortMaxPxRef.current = mobileShortMaxPx;
    const mobileTallMaxPx = Math.min(Math.round(viewportHeightPx * 0.65), Math.max(mobileShortMaxPx + 80, canvasHeightPx - 110));
    const isMobileMetadataBanner = Boolean(hoveredLink && isMetadataLensNodeType(hoveredLink.nodeType));
    const showMobileTopPagingRail = Boolean(isSmallScreen && hoveredLink && !isMobileMetadataBanner && mobileNavigableDeck.length > 1);
    const shortBodyBudgetPx = Math.max(80, mobileShortMaxPx - (showMobileTopPagingRail ? 36 : 0));

    const syncMobileScrollMetrics = useCallback((overrideSnap?: 'short' | 'tall') => {
        const scrollEl = mobileBannerScrollRef.current;
        if (!isSmallScreen || !hoveredLink || !scrollEl) {
            setHasMobileOverflow(false);
            setMobileCanScrollMore(false);
            return;
        }
        const nextHasOverflow = scrollEl.scrollHeight > shortBodyBudgetPx + 4;
        setHasMobileOverflow(nextHasOverflow);

        const effectiveSnap = overrideSnap ?? mobileSheetSnap;
        const targetBannerMaxPx = effectiveSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx;
        const chromePx = (showMobileTopPagingRail ? 36 : 0) + (nextHasOverflow ? 32 : 0);
        const fallbackClientHeight = Math.max(80, targetBannerMaxPx - chromePx);
        const effectiveClientHeight = scrollEl.clientHeight > 0 ? scrollEl.clientHeight : fallbackClientHeight;
        const remainingClip = scrollEl.scrollHeight - scrollEl.scrollTop - effectiveClientHeight;
        setMobileCanScrollMore(nextHasOverflow && remainingClip > 4);
    }, [isSmallScreen, hoveredLink, shortBodyBudgetPx, mobileSheetSnap, mobileTallMaxPx, mobileShortMaxPx, showMobileTopPagingRail]);

    useLayoutEffect(() => {
        if (mobileBannerRef.current && !mobileHandleDragRef.current?.active) {
            mobileBannerRef.current.style.maxHeight = `${mobileSheetSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`;
        }
    }, [hoveredLink, isSmallScreen, mobileSheetSnap, mobileShortMaxPx, mobileTallMaxPx]);

    useLayoutEffect(() => {
        syncMobileScrollMetrics();
        const scrollEl = mobileBannerScrollRef.current;
        if (!isSmallScreen || !hoveredLink || !scrollEl || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(() => syncMobileScrollMetrics());
        observer.observe(scrollEl);
        return () => observer.disconnect();
    }, [syncMobileScrollMetrics, failedSnippetImageUrls, isSmallScreen, hoveredLink]);

    const stepMobileBanner = useCallback((delta: -1 | 1) => {
        if (!isSmallScreenRef.current || mobileNavigableDeck.length <= 1) return;
        const currentNodeId = hoveredLinkRef.current?.nodeId;
        if (!currentNodeId) return;
        const currentLower = currentNodeId.toLowerCase();
        let currentIdx = mobileNavigableDeck.findIndex(n => String(n.id || '').toLowerCase() === currentLower);
        if (currentIdx === -1) {
            currentIdx = mobileNavigableDeck.findIndex(n => isSameNodeId(n.id, currentNodeId));
        }
        if (currentIdx === -1) return;
        const nextIdx = currentIdx + delta;
        if (nextIdx < 0 || nextIdx >= mobileNavigableDeck.length) return;
        const nextNode = mobileNavigableDeck[nextIdx];

        if (pinnedLensRef.current) {
            setPinnedLensSync(null);
        }
        setMobileSheetSnap('short');
        if (mobileBannerRef.current) {
            mobileBannerRef.current.style.transition = '';
            mobileBannerRef.current.style.maxHeight = `${mobileShortMaxPxRef.current}px`;
        }
        if (mobileBannerScrollRef.current) {
            mobileBannerScrollRef.current.scrollTop = 0;
        }
        lastCameraFollowedNodeIdRef.current = String(nextNode.id || '');
        pendingMobileTapPanRef.current = {
            nodeId: String(nextNode.id),
            worldX: nextNode.x ?? 0,
            worldY: nextNode.y ?? 0,
            centerHorizontal: true,
            centerVerticalInSafeBand: true,
        };
        triggerNodeHoverRef.current(nextNode, false);
        onMobileBannerStepRef.current?.(nextNode);
        if (hasMultiSceneControlsRef.current) {
            const nextSceneKey = resolveNodeSceneKey(nextNode);
            if (nextSceneKey) {
                onCameraSceneFocusChangeRef.current?.(nextSceneKey);
            }
        }
        onInteractionRef.current?.();
    }, [mobileNavigableDeck, setPinnedLensSync, resolveNodeSceneKey]);

    const renderSceneVisibilityPill = (
        item: { sceneKey: string; displayName: string },
        compact: boolean
    ) => {
        const isSceneDimmed = dimmedSceneIdsSet.has(item.sceneKey);
        const isDuplicatesDimmed = dimmedDuplicateSceneIdsSet.has(item.sceneKey);
        const dupCount = resolvedSceneDuplicateCounts[item.sceneKey] ?? 0;
        const isLastVisibleScene = !isSceneDimmed && visibleCuratedScenesCount <= 1;

        return (
            <LegendCompoundPill
                key={item.sceneKey}
                sceneKey={item.sceneKey}
                displayName={item.displayName}
                duplicateCount={dupCount}
                isSceneDimmed={isSceneDimmed}
                isDuplicatesDimmed={isDuplicatesDimmed}
                isLastVisibleScene={isLastVisibleScene}
                compact={compact}
                fullWidth={compact}
                onToggleDimScene={(key) => {
                    onToggleDimScene?.(key);
                    onLegendInteraction?.();
                }}
                onToggleDimDuplicates={(key) => {
                    onToggleDimDuplicates?.(key);
                    onLegendInteraction?.();
                }}
            />
        );
    };

    return (
        <div
            ref={containerRef}
            className="w-full h-full relative overflow-hidden bg-transparent touch-none"
            style={{ cursor: 'grab', touchAction: 'none', contain: 'layout paint' }}
            onMouseLeave={() => {
                if (!isSmallScreen) {
                    clearNodeHoverRef.current();
                }
            }}
        >
            <svg ref={svgRef} className="w-full h-full touch-none" />

            {hasCuratedScenes && (
                <div
                    ref={atlasOverlayRef}
                    data-testid="atlas-scene-labels-overlay"
                    data-suppressed={atlasSuppressed ? 'true' : 'false'}
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 overflow-hidden z-[5] print:hidden"
                >
                    {curatedSceneItems.map((item, idx) => {
                        const stopNum = sceneStopNumbers?.[item.sceneKey] ?? (idx + 1);
                        const labelText = resolveAtlasSceneLabel(item.scene, stopNum);
                        const isBridge = item.scene.isAutoBridge === true;
                        const isDimmed = dimmedSceneIdsSet.has(item.sceneKey);
                        const badgeTone = isBridge
                            ? 'bg-zinc-900/90 border-dashed border-zinc-600/80 text-zinc-300'
                            : 'bg-zinc-900/90 border-zinc-700/80 text-zinc-400';
                        const titleTone = isDimmed ? 'text-zinc-500' : 'text-zinc-300/90';
                        return (
                            <div
                                key={item.sceneKey}
                                ref={(node) => {
                                    if (node) atlasLabelElsRef.current.set(item.sceneKey, node);
                                    else atlasLabelElsRef.current.delete(item.sceneKey);
                                }}
                                data-testid={`atlas-scene-label-${item.sceneKey}`}
                                data-bridge={isBridge ? 'true' : 'false'}
                                data-badge-only="false"
                                data-compact="false"
                                className="group absolute top-0 left-0 flex items-center justify-center gap-1.5 will-change-transform transition-opacity duration-150"
                                style={{ opacity: 0, textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}
                            >
                                <span
                                    data-testid={`atlas-scene-badge-${item.sceneKey}`}
                                    className={`w-5 h-5 group-data-[compact=true]:w-4 group-data-[compact=true]:h-4 rounded-full flex items-center justify-center text-[10px] group-data-[compact=true]:text-[9px] font-mono font-bold tabular-nums shrink-0 border ${badgeTone}`}
                                >
                                    {stopNum}
                                </span>
                                <span
                                    data-testid={`atlas-scene-title-${item.sceneKey}`}
                                    className={`text-xs group-data-[compact=true]:text-[10px] font-medium leading-tight tracking-normal line-clamp-2 break-words group-data-[badge-only=true]:hidden ${titleTone}`}
                                >
                                    {labelText}
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}

            {!isMagazineViewOpen && hoveredLink && !isSmallScreen && typeof document !== 'undefined' && (() => {
                const isMetadataTooltip = isMetadataLensNodeType(hoveredLink.nodeType);
                const isCompactMetadataCard = isMetadataTooltip && !hoveredLink.dna;
                const resolvedTooltipWidth = isCompactMetadataCard ? 260 : 320;
                const tooltipHeight = measuredTooltipHeightRef.current || measuredTooltipHeight || (isCompactMetadataCard ? 56 : 380);
                const liveCoords = desktopTooltipCoordsRef.current;
                const resolvedX = liveCoords?.screenX ?? hoveredLink.screenX;
                const resolvedY = liveCoords?.screenY ?? hoveredLink.screenY;
                const canvasRect = containerRef.current?.getBoundingClientRect();
                const nodeScreenX = resolvedX ?? (canvasRect ? canvasRect.left + hoveredLink.x : hoveredLink.x);
                const nodeScreenY = resolvedY ?? (canvasRect ? canvasRect.top + hoveredLink.y : hoveredLink.y);
                const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1200;
                const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
                const bounds = resolveDesktopTooltipBounds(canvasRect, isCompactMode, viewportW, viewportH);
                const liveLegendBottom = !isCompactMode ? (legendRef?.current?.getBoundingClientRect().bottom ?? 0) : 0;
                const effectiveMinTop = liveLegendBottom > 0 ? Math.max(bounds.minTop, Math.round(liveLegendBottom + 12)) : bounds.minTop;
                const rightControlsMax = canvasRect && canvasRect.width > 0 ? Math.round(canvasRect.right - 68) : undefined;
                const effectiveMaxRight = rightControlsMax !== undefined
                    ? (bounds.maxRight !== undefined ? Math.min(bounds.maxRight, rightControlsMax) : rightControlsMax)
                    : bounds.maxRight;
                const maxCardHeight = bounds.maxBottom !== undefined
                    ? Math.min(520, Math.max(220, bounds.maxBottom - effectiveMinTop))
                    : 520;

                const isPinnedDesktop = Boolean(hoveredLink.isPinned);
                const pinnedNodeId = pinnedLensRef.current?.node?.id;
                let portalLeft: number;
                let portalTop: number;
                if (isPinnedDesktop && pinnedNodeId && frozenPinnedTooltipPosRef.current?.nodeId === pinnedNodeId) {
                    portalLeft = frozenPinnedTooltipPosRef.current.left;
                    portalTop = frozenPinnedTooltipPosRef.current.top;
                } else {
                    const computedPos = computeDesktopTooltipPosition({
                        nodeScreenX,
                        nodeScreenY,
                        tooltipHeight,
                        tooltipWidth: resolvedTooltipWidth,
                        nodeRadius: 35,
                        nodeGap: DESKTOP_TOOLTIP_NODE_GAP,
                        margin: 16,
                        viewportWidth: viewportW,
                        viewportHeight: viewportH,
                        minTop: effectiveMinTop,
                        minLeft: bounds.minLeft,
                        maxRight: effectiveMaxRight,
                        maxBottom: bounds.maxBottom,
                    });
                    portalLeft = computedPos.left;
                    portalTop = computedPos.top;
                    if (isPinnedDesktop && pinnedNodeId) {
                        frozenPinnedTooltipPosRef.current = {
                            nodeId: pinnedNodeId,
                            left: portalLeft,
                            top: portalTop,
                            adjustedForHeight: false,
                        };
                    }
                }

                return createPortal(
                    <div
                        ref={desktopTooltipRef}
                        style={{
                            position: 'fixed',
                            left: `${portalLeft}px`,
                            top: `${portalTop}px`,
                            width: isCompactMetadataCard ? 'auto' : '320px',
                            maxWidth: '320px',
                            maxHeight: `${maxCardHeight}px`,
                            pointerEvents: isPinnedDesktop ? 'auto' : 'none',
                            zIndex: 60,
                        }}
                        className="bg-zinc-950/95 border border-zinc-700/80 shadow-[0_8px_30px_rgb(0,0,0,0.8)] backdrop-blur-md rounded-xl flex flex-col text-left max-h-[520px] overflow-hidden print:hidden"
                        data-testid="musicgraph-desktop-hover-tooltip"
                    >
                        <div className="overflow-y-auto shrink min-h-0 flex flex-col gap-1.5 px-3.5 py-2.5 scrollbar-thin scrollbar-thumb-zinc-800">
                            {isMetadataTooltip ? (
                                <>
                                    <div className="min-w-0 w-full shrink-0">
                                        <div className="text-xs leading-snug min-w-0 break-words">
                                            <span className="text-primary font-medium">{hoveredLink.sourceId}</span>
                                            {hoveredLink.metadataCue && (
                                                <>
                                                    <span className="text-zinc-600 mx-1.5">·</span>
                                                    <span className="text-zinc-300 font-normal">{hoveredLink.metadataCue}</span>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    {hoveredLink.nodeType === 'genre' && hoveredLink.dna && (
                                        <p className="text-xs leading-normal font-normal text-zinc-400 m-0">
                                            {hoveredLink.dna}
                                        </p>
                                    )}
                                </>
                            ) : (() => {
                                const hasDna = Boolean(hoveredLink.dna);
                                const resolvedSnippetImageUrl =
                                    hoveredLink.nodeType === 'artist' &&
                                    hasDna &&
                                    hoveredLink.imageUrl &&
                                    !failedSnippetImageUrls.has(hoveredLink.imageUrl)
                                        ? hoveredLink.imageUrl
                                        : undefined;
                                const snippetDetails =
                                    hoveredLink.nodeType === 'artist' && hoveredLink.nodeId
                                        ? resolveSnippetArtistDetails(
                                              { id: hoveredLink.nodeId, type: 'artist' },
                                              detailsCacheRef.current || detailsCache
                                          )
                                        : null;
                                const snippetHeroTarget = resolveHeroPreviewTarget(snippetDetails);
                                const isSnippetClassical = isPreRecordingClassicalComposer(
                                    snippetDetails?.details?.genre,
                                    snippetDetails?.details?.founded
                                );
                                const hasSnippetAudioAnchor = Boolean(
                                    hoveredLink.nodeType === 'artist' &&
                                    hoveredLink.nodeId &&
                                    snippetDetails &&
                                    (
                                        snippetDetails.previewUrl ||
                                        (snippetHeroTarget.collectionId && snippetHeroTarget.collectionId > 0) ||
                                        (!isSnippetClassical && Number(snippetDetails.itunesArtistId) > 0)
                                    )
                                );
                                const hasGravity = Boolean(hoveredLink.gravityRows && hoveredLink.gravityRows.length > 0);
                                const hasZone2 = Boolean((hoveredLink.connections && hoveredLink.connections.length > 0) || hoveredLink.fallbackMessage);

                                return (
                                    <>
                                        {/* Zone 1: Spiderweb DNA (Narrative First) */}
                                        {hasDna && (
                                            <div data-testid="snippet-zone-1-dna" className="min-w-0 w-full shrink-0">
                                                <div className="flex items-start gap-2.5 min-w-0">
                                                    {resolvedSnippetImageUrl && (
                                                        <div
                                                            data-testid="snippet-artist-thumbnail"
                                                            className="relative isolate w-11 h-11 rounded-lg bg-zinc-900 overflow-hidden shrink-0"
                                                        >
                                                            <img
                                                                src={resolvedSnippetImageUrl}
                                                                alt={hoveredLink.sourceId}
                                                                decoding="async"
                                                                className="w-full h-full object-cover block scale-[1.05]"
                                                                onError={() => markSnippetImageFailed(resolvedSnippetImageUrl)}
                                                            />
                                                            <div
                                                                aria-hidden="true"
                                                                className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12"
                                                            />
                                                            {hasSnippetAudioAnchor && snippetDetails && hoveredLink.nodeId && (
                                                                <AudioPreviewPlayer
                                                                    variant="snippet"
                                                                    interactive={isPinnedDesktop}
                                                                    nodeId={hoveredLink.nodeId}
                                                                    artistName={hoveredLink.sourceId}
                                                                    artworkUrl={resolvedSnippetImageUrl}
                                                                    previewUrl={snippetDetails.previewUrl}
                                                                    previewTrackName={snippetDetails.previewTrackName}
                                                                    previewCollectionId={snippetDetails.previewCollectionId}
                                                                    itunesArtistId={isSnippetClassical ? undefined : snippetDetails.itunesArtistId}
                                                                    heroCollectionId={snippetHeroTarget.collectionId}
                                                                    heroAlbumName={snippetHeroTarget.albumName}
                                                                    onPreviewResolved={(res) => {
                                                                        snippetDetails.previewUrl = res.previewUrl;
                                                                        snippetDetails.previewTrackName = res.previewTrackName;
                                                                        if (res.previewCollectionId && res.previewCollectionId > 0) {
                                                                            snippetDetails.previewCollectionId = res.previewCollectionId;
                                                                        }
                                                                        if (res.itunesArtistId && !isSnippetClassical && !(Number(snippetDetails.itunesArtistId) > 0)) {
                                                                            snippetDetails.itunesArtistId = res.itunesArtistId;
                                                                        }
                                                                    }}
                                                                />
                                                            )}
                                                        </div>
                                                    )}
                                                    <p className="text-xs leading-normal font-normal text-zinc-400 m-0 min-w-0 flex-1 break-words">
                                                        {splitSnippetSubjectHighlight(hoveredLink.dna || '', hoveredLink.sourceId || '').map((segment, i) =>
                                                            segment.isMatch ? (
                                                                <span key={i} className="text-primary font-normal">{segment.text}</span>
                                                            ) : (
                                                                <React.Fragment key={i}>{segment.text}</React.Fragment>
                                                            )
                                                        )}
                                                    </p>
                                                </div>
                                            </div>
                                        )}

                                        {/* Zone 1.5: Read-Only Gravity Strip (Between Editorial Hook and Connection Bullets) */}
                                        {hasGravity && (
                                            <div
                                                data-testid="snippet-zone-1-5-gravity"
                                                className={`${hasDna ? 'pt-1.5 border-t border-zinc-800/60 ' : ''}min-w-0 w-full shrink-0${hasZone2 ? ' pb-1.5 border-b border-zinc-800/60' : ''}`}
                                            >
                                                <SnippetGravityStrip rows={hoveredLink.gravityRows!} />
                                            </div>
                                        )}

                                        {/* Zone 2: Direct Connections / Fallback */}
                                        {hasZone2 && (
                                            <div
                                                data-testid="snippet-zone-2-connections"
                                                className={`${!hasDna && !hasGravity ? 'min-w-0 w-full' : hasGravity ? 'pt-0.5' : 'mt-1 pt-1.5'}`}
                                            >
                                                <div className="flex flex-col gap-1 min-w-0">
                                                    {hoveredLink.connections && hoveredLink.connections.length > 0 ? (
                                                        hoveredLink.connections.map((c, i) => {
                                                            const resolvedTarget = isPinnedDesktop ? isSnippetTargetNavigable(c.targetNodeId, hoveredLink.nodeId) : null;
                                                            const canClickTarget = Boolean(resolvedTarget);
                                                            return (
                                                                <div key={i} className="text-xs leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                    <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                    <span className="min-w-0 break-words">
                                                                        <span className="text-zinc-400 font-normal">{c.context}</span>{" "}
                                                                        {canClickTarget ? (
                                                                            <button
                                                                                type="button"
                                                                                data-testid={`snippet-connection-link-${c.targetNodeId}`}
                                                                                data-resolved-target-id={resolvedTarget!.id}
                                                                                onClick={(e) => {
                                                                                    e.stopPropagation();
                                                                                    handleSnippetConnectionClick(c.targetNodeId);
                                                                                }}
                                                                                className="pointer-events-auto inline text-left text-primary font-normal hover:underline decoration-primary/70 underline-offset-2 focus-visible:outline-none focus-visible:underline cursor-pointer"
                                                                            >
                                                                                {c.targetName}
                                                                            </button>
                                                                        ) : (
                                                                            <span className="text-primary font-normal">{c.targetName}</span>
                                                                        )}
                                                                    </span>
                                                                </div>
                                                            );
                                                        })
                                                    ) : hoveredLink.fallbackMessage ? (
                                                        <div className="text-xs italic text-zinc-500 font-normal leading-normal shrink-0">
                                                            {hoveredLink.fallbackMessage}
                                                        </div>
                                                    ) : null}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                );
                            })()}
                        </div>
                    </div>,
                    document.body
                );
            })()}

            {!isMagazineViewOpen && hoveredLink && isSmallScreen && (() => {
                const isMetadataBanner = isMetadataLensNodeType(hoveredLink.nodeType);
                const dismissMobileBanner = () => {
                    if (mobileHandleDragRef.current?.rafId != null) {
                        cancelAnimationFrame(mobileHandleDragRef.current.rafId);
                    }
                    mobileHandleDragRef.current = null;
                    mobileBodySwipeRef.current = null;
                    setMobileSheetSnap('short');
                    setHasMobileOverflow(false);
                    setMobileCanScrollMore(false);
                    pendingMobileTapPanRef.current = null;
                    setPinnedLensSync(null);
                    activeHoveredNodeRef.current = null;
                    hoveredNodeIdRef.current = null;
                    desktopTooltipCoordsRef.current = null;
                    setHoveredNodeId(null);
                    setHoveredLink(null);
                    clearNodeHoverRef.current({ forceClearPin: true });
                };

                const startHandleDrag = (clientY: number, source: 'touch' | 'pointer', e?: React.SyntheticEvent) => {
                    e?.stopPropagation();
                    if (mobileHandleDragRef.current?.rafId != null) {
                        cancelAnimationFrame(mobileHandleDragRef.current.rafId);
                    }
                    const bannerEl = mobileBannerRef.current;
                    const measuredHeight = bannerEl ? bannerEl.getBoundingClientRect().height : 0;
                    const fallbackHeight = mobileSheetSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx;
                    const startHeight = measuredHeight > 0 ? measuredHeight : fallbackHeight;
                    if (bannerEl) {
                        bannerEl.style.transition = 'none';
                    }
                    mobileHandleDragRef.current = {
                        active: true,
                        startY: clientY,
                        lastY: clientY,
                        lastTime: Date.now(),
                        startHeight,
                        startSnap: mobileSheetSnap,
                        moved: false,
                        rafId: null,
                        source,
                    };
                };

                const moveHandleDrag = (clientY: number, source: 'touch' | 'pointer', e?: React.SyntheticEvent) => {
                    const drag = mobileHandleDragRef.current;
                    if (!drag || !drag.active || drag.source !== source) return;
                    e?.stopPropagation();
                    const dy = clientY - drag.startY;
                    if (Math.abs(dy) >= 6) {
                        drag.moved = true;
                    }
                    drag.lastY = clientY;
                    drag.lastTime = Date.now();
                    const nextHeight = Math.round(Math.max(88, Math.min(mobileTallMaxPx + 24, drag.startHeight + dy)));
                    if (drag.rafId == null && mobileBannerRef.current) {
                        drag.rafId = requestAnimationFrame(() => {
                            if (mobileBannerRef.current && mobileHandleDragRef.current) {
                                mobileBannerRef.current.style.maxHeight = `${nextHeight}px`;
                                mobileHandleDragRef.current.rafId = null;
                            }
                        });
                    }
                };

                const cancelHandleDrag = (source: 'touch' | 'pointer') => {
                    const drag = mobileHandleDragRef.current;
                    if (!drag || drag.source !== source) return;
                    if (drag.rafId != null) {
                        cancelAnimationFrame(drag.rafId);
                    }
                    mobileHandleDragRef.current = null;
                    if (mobileBannerRef.current) {
                        mobileBannerRef.current.style.transition = '';
                        mobileBannerRef.current.style.maxHeight = `${mobileSheetSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`;
                    }
                    syncMobileScrollMetrics();
                };

                const endHandleDrag = (clientY: number, source: 'touch' | 'pointer', e?: React.SyntheticEvent) => {
                    const drag = mobileHandleDragRef.current;
                    if (!drag || !drag.active || drag.source !== source) return;
                    e?.stopPropagation();
                    if (drag.rafId != null) {
                        cancelAnimationFrame(drag.rafId);
                    }
                    mobileHandleDragRef.current = null;
                    suppressMobileHandleClickUntilRef.current = Date.now() + 300;

                    const dy = clientY - drag.startY;
                    const dt = Math.max(16, Date.now() - drag.lastTime);
                    const vy = (clientY - drag.lastY) / dt;

                    if (mobileBannerRef.current) {
                        mobileBannerRef.current.style.transition = '';
                    }

                    if (!drag.moved || Math.abs(dy) < 8) {
                        const toggledSnap: 'short' | 'tall' = drag.startSnap === 'tall' ? 'short' : 'tall';
                        if (mobileBannerRef.current) {
                            mobileBannerRef.current.style.maxHeight = `${toggledSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`;
                        }
                        setMobileSheetSnap(toggledSnap);
                        syncMobileScrollMetrics(toggledSnap);
                        return;
                    }

                    if (drag.startSnap === 'short') {
                        if (dy <= -36 || vy < -0.5) {
                            dismissMobileBanner();
                            return;
                        }
                        const targetSnap: 'short' | 'tall' = (dy >= 40 || vy > 0.35) ? 'tall' : 'short';
                        if (mobileBannerRef.current) {
                            mobileBannerRef.current.style.maxHeight = `${targetSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`;
                        }
                        setMobileSheetSnap(targetSnap);
                        syncMobileScrollMetrics(targetSnap);
                        return;
                    }

                    const targetSnap: 'short' | 'tall' = (dy <= -40 || vy < -0.35) ? 'short' : 'tall';
                    if (mobileBannerRef.current) {
                        mobileBannerRef.current.style.maxHeight = `${targetSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`;
                    }
                    setMobileSheetSnap(targetSnap);
                    syncMobileScrollMetrics(targetSnap);
                };

                const isPrevDisabled = mobileDeckIndex <= 0;
                const isNextDisabled = mobileDeckIndex < 0 || mobileDeckIndex >= mobileNavigableDeck.length - 1;
                const canStepForward = mobileDeckIndex >= 0 && mobileDeckIndex < mobileNavigableDeck.length - 1;
                const canStepBackward = mobileDeckIndex > 0;

                return (
                    <div
                        ref={mobileBannerRef}
                        data-sheet-snap={mobileSheetSnap}
                        onTransitionEnd={(e) => {
                            if (e.propertyName === 'max-height') {
                                syncMobileScrollMetrics();
                            }
                        }}
                        style={{
                            position: 'absolute',
                            top: 0,
                            left: 0,
                            right: 0,
                            pointerEvents: 'auto',
                            zIndex: 50,
                            maxHeight: `${mobileSheetSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`,
                        }}
                        className="bg-zinc-950/98 md:bg-zinc-950/95 border-b border-zinc-700/80 shadow-[0_8px_30px_rgb(0,0,0,0.8)] md:backdrop-blur-md w-full flex flex-col text-left overflow-hidden transition-[max-height] duration-200 ease-out print:hidden"
                        data-testid="musicgraph-mobile-banner"
                    >
                        {showMobileTopPagingRail && (
                            <div
                                data-testid="mobile-snippet-paging-rail"
                                className="h-9 px-3 border-b border-zinc-800/70 flex items-center justify-between gap-2 shrink-0 select-none"
                            >
                                <button
                                    type="button"
                                    data-testid="mobile-snippet-prev"
                                    aria-label="Previous entity"
                                    disabled={isPrevDisabled}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        stepMobileBanner(-1);
                                    }}
                                    className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 active:scale-90 transition-all disabled:opacity-20 shrink-0 cursor-pointer"
                                >
                                    <span className="material-symbols-outlined !text-[18px]">chevron_left</span>
                                </button>
                                <div
                                    data-testid="mobile-snippet-paging-label"
                                    className="min-w-0 flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-zinc-400"
                                >
                                    {scenes && scenes.length > 1 && activeMobileSceneName && (
                                        <>
                                            <span className="truncate min-w-0 text-zinc-300">{activeMobileSceneName}</span>
                                            <span className="text-zinc-600 shrink-0" aria-hidden="true">·</span>
                                        </>
                                    )}
                                    <span className="shrink-0 tabular-nums">
                                        {mobileDeckIndex >= 0 ? mobileDeckIndex + 1 : 1} / {mobileNavigableDeck.length}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    data-testid="mobile-snippet-next"
                                    aria-label="Next entity"
                                    disabled={isNextDisabled}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        stepMobileBanner(1);
                                    }}
                                    className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 active:scale-90 transition-all disabled:opacity-20 shrink-0 cursor-pointer"
                                >
                                    <span className="material-symbols-outlined !text-[18px]">chevron_right</span>
                                </button>
                            </div>
                        )}

                        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
                            <div
                                ref={mobileBannerScrollRef}
                                data-testid="musicgraph-mobile-banner-body"
                                style={{ overscrollBehaviorY: 'contain' }}
                                onScroll={() => syncMobileScrollMetrics()}
                                onTouchStart={(e) => {
                                    if (!showMobileTopPagingRail) return;
                                    const t = e.touches?.[0];
                                    if (!t) return;
                                    mobileBodySwipeRef.current = {
                                        startX: t.clientX,
                                        startY: t.clientY,
                                        lastX: t.clientX,
                                        axis: 'none',
                                    };
                                }}
                                onTouchMove={(e) => {
                                    const swipe = mobileBodySwipeRef.current;
                                    if (!swipe || !showMobileTopPagingRail) return;
                                    const t = e.touches?.[0];
                                    if (!t) return;
                                    const dx = t.clientX - swipe.startX;
                                    const dy = t.clientY - swipe.startY;
                                    if (swipe.axis === 'none') {
                                        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                                            swipe.axis = 'x';
                                        } else if (Math.abs(dy) > 10) {
                                            swipe.axis = 'y';
                                        }
                                    }
                                    if (swipe.axis === 'x') {
                                        e.stopPropagation();
                                        swipe.lastX = t.clientX;
                                    }
                                }}
                                onTouchEnd={(e) => {
                                    const swipe = mobileBodySwipeRef.current;
                                    mobileBodySwipeRef.current = null;
                                    if (!swipe || !showMobileTopPagingRail) return;
                                    const t = e.changedTouches?.[0];
                                    const endX = t ? t.clientX : swipe.lastX;
                                    const endY = t ? t.clientY : swipe.startY;
                                    const dx = endX - swipe.startX;
                                    const dy = endY - swipe.startY;
                                    const isHorizontalSwipe =
                                        swipe.axis === 'x' ||
                                        (swipe.axis === 'none' && Math.abs(dx) >= 44 && Math.abs(dx) > Math.abs(dy) * 1.25);
                                    if (isHorizontalSwipe && Math.abs(dx) >= 44) {
                                        e.stopPropagation();
                                        if (dx < 0 && canStepForward) {
                                            stepMobileBanner(1);
                                        } else if (dx > 0 && canStepBackward) {
                                            stepMobileBanner(-1);
                                        }
                                    }
                                }}
                                onTouchCancel={() => {
                                    mobileBodySwipeRef.current = null;
                                }}
                                className="overflow-y-auto flex-1 min-h-0 px-4 py-3 flex flex-col gap-1.5 scrollbar-hide touch-pan-y"
                            >
                                {isMetadataBanner ? (
                                    <>
                                        <div className="text-[13px] leading-snug min-w-0 break-words shrink-0">
                                            <span className="text-primary font-medium">{hoveredLink.sourceId}</span>
                                            {hoveredLink.metadataCue && (
                                                <>
                                                    <span className="text-zinc-600 mx-1.5">·</span>
                                                    <span className="text-zinc-300 font-normal">{hoveredLink.metadataCue}</span>
                                                </>
                                            )}
                                        </div>
                                        {hoveredLink.nodeType === 'genre' && hoveredLink.dna && (
                                            <p className="text-[13px] leading-normal font-normal text-zinc-400 m-0">
                                                {hoveredLink.dna}
                                            </p>
                                        )}
                                    </>
                                ) : (() => {
                                    const hasDna = Boolean(hoveredLink.dna);
                                    const resolvedSnippetImageUrl =
                                        hoveredLink.nodeType === 'artist' &&
                                        hasDna &&
                                        hoveredLink.imageUrl &&
                                        !failedSnippetImageUrls.has(hoveredLink.imageUrl)
                                            ? hoveredLink.imageUrl
                                            : undefined;
                                    const snippetDetails =
                                        hoveredLink.nodeType === 'artist' && hoveredLink.nodeId
                                            ? resolveSnippetArtistDetails(
                                                  { id: hoveredLink.nodeId, type: 'artist' },
                                                  detailsCacheRef.current || detailsCache
                                              )
                                            : null;
                                    const snippetHeroTarget = resolveHeroPreviewTarget(snippetDetails);
                                    const isSnippetClassical = isPreRecordingClassicalComposer(
                                        snippetDetails?.details?.genre,
                                        snippetDetails?.details?.founded
                                    );
                                    const hasSnippetAudioAnchor = Boolean(
                                        hoveredLink.nodeType === 'artist' &&
                                        hoveredLink.nodeId &&
                                        snippetDetails &&
                                        (
                                            snippetDetails.previewUrl ||
                                            (snippetHeroTarget.collectionId && snippetHeroTarget.collectionId > 0) ||
                                            (!isSnippetClassical && Number(snippetDetails.itunesArtistId) > 0)
                                        )
                                    );
                                    const hasGravity = Boolean(hoveredLink.gravityRows && hoveredLink.gravityRows.length > 0);
                                    const hasZone2 = Boolean((hoveredLink.connections && hoveredLink.connections.length > 0) || hoveredLink.fallbackMessage);

                                    return (
                                        <>
                                            {/* Zone 1: Spiderweb DNA (Narrative First) */}
                                            {hasDna && (
                                                <div data-testid="snippet-zone-1-dna" className="min-w-0 w-full shrink-0">
                                                    <div className="flex items-start gap-2.5 min-w-0">
                                                        {resolvedSnippetImageUrl && (
                                                            <div
                                                                data-testid="snippet-artist-thumbnail"
                                                                className="relative isolate w-11 h-11 rounded-lg bg-zinc-900 overflow-hidden shrink-0"
                                                            >
                                                                <img
                                                                    src={resolvedSnippetImageUrl}
                                                                    alt={hoveredLink.sourceId}
                                                                    decoding="async"
                                                                    className="w-full h-full object-cover block scale-[1.05]"
                                                                    onError={() => markSnippetImageFailed(resolvedSnippetImageUrl)}
                                                                />
                                                                <div
                                                                    aria-hidden="true"
                                                                    className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12"
                                                                />
                                                                {hasSnippetAudioAnchor && snippetDetails && hoveredLink.nodeId && (
                                                                    <AudioPreviewPlayer
                                                                        variant="snippet"
                                                                        interactive={true}
                                                                        nodeId={hoveredLink.nodeId}
                                                                        artistName={hoveredLink.sourceId}
                                                                        artworkUrl={resolvedSnippetImageUrl}
                                                                        previewUrl={snippetDetails.previewUrl}
                                                                        previewTrackName={snippetDetails.previewTrackName}
                                                                        previewCollectionId={snippetDetails.previewCollectionId}
                                                                        itunesArtistId={isSnippetClassical ? undefined : snippetDetails.itunesArtistId}
                                                                        heroCollectionId={snippetHeroTarget.collectionId}
                                                                        heroAlbumName={snippetHeroTarget.albumName}
                                                                        onPreviewResolved={(res) => {
                                                                            snippetDetails.previewUrl = res.previewUrl;
                                                                            snippetDetails.previewTrackName = res.previewTrackName;
                                                                            if (res.previewCollectionId && res.previewCollectionId > 0) {
                                                                                snippetDetails.previewCollectionId = res.previewCollectionId;
                                                                            }
                                                                            if (res.itunesArtistId && !isSnippetClassical && !(Number(snippetDetails.itunesArtistId) > 0)) {
                                                                                snippetDetails.itunesArtistId = res.itunesArtistId;
                                                                            }
                                                                        }}
                                                                    />
                                                                )}
                                                            </div>
                                                        )}
                                                        <p className="text-[13px] leading-normal font-normal text-zinc-400 m-0 min-w-0 flex-1 break-words">
                                                            {splitSnippetSubjectHighlight(hoveredLink.dna || '', hoveredLink.sourceId || '').map((segment, i) =>
                                                                segment.isMatch ? (
                                                                    <span key={i} className="text-primary font-normal">{segment.text}</span>
                                                                ) : (
                                                                    <React.Fragment key={i}>{segment.text}</React.Fragment>
                                                                )
                                                            )}
                                                        </p>
                                                    </div>
                                                </div>
                                            )}

                                            {/* Zone 1.5: Read-Only Gravity Strip (Between Editorial Hook and Connection Bullets) */}
                                            {hasGravity && (
                                                <div
                                                    data-testid="snippet-zone-1-5-gravity"
                                                    className={`${hasDna ? 'pt-1.5 border-t border-zinc-800/60 ' : ''}min-w-0 w-full shrink-0${hasZone2 ? ' pb-1.5 border-b border-zinc-800/60' : ''}`}
                                                >
                                                    <SnippetGravityStrip rows={hoveredLink.gravityRows!} />
                                                </div>
                                            )}

                                            {/* Zone 2: Direct Connections / Fallback */}
                                            {hasZone2 && (
                                                <div
                                                    data-testid="snippet-zone-2-connections"
                                                    className={`${!hasDna && !hasGravity ? 'min-w-0 w-full' : hasGravity ? 'pt-0.5' : 'mt-1 pt-1.5'}`}
                                                >
                                                    <div className="flex flex-col gap-1 min-w-0">
                                                        {hoveredLink.connections && hoveredLink.connections.length > 0 ? (
                                                            hoveredLink.connections.map((c, i) => {
                                                                const resolvedTarget = isSnippetTargetNavigable(c.targetNodeId, hoveredLink.nodeId);
                                                                const canClickTarget = Boolean(resolvedTarget);
                                                                return (
                                                                    <div key={i} className="text-[13px] leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                        <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                        <span className="min-w-0 break-words">
                                                                            <span className="text-zinc-400 font-normal">{c.context}</span>{" "}
                                                                            {canClickTarget ? (
                                                                                <button
                                                                                    type="button"
                                                                                    data-testid={`snippet-connection-link-${c.targetNodeId}`}
                                                                                    data-resolved-target-id={resolvedTarget!.id}
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        handleSnippetConnectionClick(c.targetNodeId);
                                                                                    }}
                                                                                    className="pointer-events-auto inline text-left text-primary font-normal hover:underline active:opacity-80 decoration-primary/70 underline-offset-2 focus-visible:outline-none focus-visible:underline cursor-pointer"
                                                                                >
                                                                                    {c.targetName}
                                                                                </button>
                                                                            ) : (
                                                                                <span className="text-primary font-normal">{c.targetName}</span>
                                                                            )}
                                                                        </span>
                                                                    </div>
                                                                );
                                                            })
                                                        ) : hoveredLink.fallbackMessage ? (
                                                            <div className="text-[13px] italic text-zinc-500 font-normal leading-normal shrink-0">
                                                                {hoveredLink.fallbackMessage}
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            )}
                                        </>
                                    );
                                })()}
                            </div>

                            {mobileCanScrollMore && (
                                <div
                                    data-testid="mobile-snippet-overflow-fade"
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-transparent"
                                />
                            )}
                        </div>

                        {/* Overflow-only real working bottom drag handle (Short <-> Tall, or swipe up from Short to dismiss) */}
                        {hasMobileOverflow && (
                            <button
                                type="button"
                                data-testid="mobile-snippet-dismiss-handle"
                                aria-label={mobileSheetSnap === 'tall' ? 'Collapse snippet' : 'Expand snippet'}
                                aria-expanded={mobileSheetSnap === 'tall'}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    if (Date.now() < suppressMobileHandleClickUntilRef.current) return;
                                    const nextSnap: 'short' | 'tall' = mobileSheetSnap === 'tall' ? 'short' : 'tall';
                                    if (mobileBannerRef.current) {
                                        mobileBannerRef.current.style.transition = '';
                                        mobileBannerRef.current.style.maxHeight = `${nextSnap === 'tall' ? mobileTallMaxPx : mobileShortMaxPx}px`;
                                    }
                                    setMobileSheetSnap(nextSnap);
                                    syncMobileScrollMetrics(nextSnap);
                                }}
                                onTouchStart={(e) => {
                                    const t = e.touches?.[0];
                                    if (t) startHandleDrag(t.clientY, 'touch', e);
                                }}
                                onTouchMove={(e) => {
                                    const t = e.touches?.[0];
                                    if (t) moveHandleDrag(t.clientY, 'touch', e);
                                }}
                                onTouchEnd={(e) => {
                                    const t = e.changedTouches?.[0];
                                    if (t) endHandleDrag(t.clientY, 'touch', e);
                                }}
                                onTouchCancel={() => cancelHandleDrag('touch')}
                                onPointerDown={(e) => {
                                    if (e.pointerType === 'touch') return;
                                    startHandleDrag(e.clientY, 'pointer', e);
                                }}
                                onPointerMove={(e) => {
                                    if (e.pointerType === 'touch') return;
                                    moveHandleDrag(e.clientY, 'pointer', e);
                                }}
                                onPointerUp={(e) => {
                                    if (e.pointerType === 'touch') return;
                                    endHandleDrag(e.clientY, 'pointer', e);
                                }}
                                onPointerCancel={(e) => {
                                    if (e.pointerType === 'touch') return;
                                    cancelHandleDrag('pointer');
                                }}
                                className="pointer-events-auto h-8 w-full shrink-0 flex items-center justify-center cursor-ns-resize touch-none select-none focus-visible:outline-none group border-t border-zinc-800/40 bg-zinc-950/95"
                            >
                                <span
                                    aria-hidden="true"
                                    className="w-8 h-1 rounded-full bg-zinc-700/80 group-hover:bg-zinc-500 group-active:bg-zinc-500 transition-colors"
                                />
                            </button>
                        )}
                    </div>
                );
            })()}

            <div
                data-testid="musicgraph-zoom-controls"
                className={`absolute ${isSmallScreen ? 'bottom-[calc(env(safe-area-inset-bottom)+5rem+var(--zcene-audio-pill-offset,0px))] right-4 gap-2 transition-[bottom] duration-200' : 'bottom-6 right-6 gap-3'} flex flex-col z-30`}
            >
                <button onClick={handleCenter} className={CanvasControlStyles}>
                    <span className="material-symbols-outlined !text-[20px]">center_focus_strong</span>
                </button>
                <button onClick={handleZoomIn} className={CanvasControlStyles}>
                    <span className="material-symbols-outlined !text-[20px]">add</span>
                </button>
                <button onClick={handleZoomOut} className={CanvasControlStyles}>
                    <span className="material-symbols-outlined !text-[20px]">remove</span>
                </button>
            </div>
            {/* Legend / filter ribbon.
             Two rendering paths, driven purely by canvas width:
             - !isCompactMode (canvas >= 620px single-scene; >= 680px multi-scene) -> top centered unified Legend container.
             -  isCompactMode -> tap-to-reveal floating drawer, bottom-left.
               Applies to both compressed desktop panel configs AND genuine mobile viewports. */}
            <div
                ref={legendRef}
                data-testid="musicgraph-legend-container"
                className={`absolute ${!isCompactMode && isSceneConsoleExpanded ? 'z-50' : 'z-30'} pointer-events-none flex flex-col ${isCompactMode
                    ? `${isSmallScreen ? 'bottom-[calc(env(safe-area-inset-bottom)+5rem+var(--zcene-audio-pill-offset,0px))] left-4 transition-[bottom] duration-200' : 'bottom-6 left-6'} items-start`
                    : 'top-6 left-1/2 -translate-x-1/2 items-center w-full max-w-[95%]'
                    }`}
            >
                {!isCompactMode ? (
                    /* Wide canvas: single-row ribbon (expands in-place on multi-scene boards) */
                    <div className={`${LegendPillTokens.container} pointer-events-auto`}>
                        <div className={LegendPillTokens.row}>
                            {legendOrder.map(f => (
                                <button
                                    key={f}
                                    type="button"
                                    aria-pressed={Boolean(activeFilters[f])}
                                    onClick={() => { toggleFilter(f); if (onLegendInteraction) onLegendInteraction(); }}
                                    className={`${LegendPillTokens.entityPillBase} ${
                                        activeFilters[f]
                                            ? LegendPillTokens.entityPillActive
                                            : LegendPillTokens.entityPillDimmed
                                    }`}
                                >
                                    {legendConfig[f]?.shape}
                                    <span>{legendConfig[f]?.label}</span>
                                </button>
                            ))}
                            {hasMultiSceneControls && (
                                <button
                                    type="button"
                                    data-testid="legend-scene-console-toggle"
                                    aria-expanded={isSceneConsoleExpanded}
                                    aria-label={isSceneConsoleExpanded ? 'Hide scene visibility controls' : 'Show scene visibility controls'}
                                    title={isSceneConsoleExpanded ? 'Hide scenes' : 'Filter scenes'}
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setIsSceneConsoleExpanded(prev => {
                                            const next = !prev;
                                            if (next && !searchQuery.trim()) {
                                                setIsSearchExpanded(false);
                                            }
                                            return next;
                                        });
                                        if (onLegendInteraction) onLegendInteraction();
                                    }}
                                    className={`${LegendPillTokens.drawerToggleBase} ${
                                        isSceneConsoleExpanded
                                            ? LegendPillTokens.drawerToggleExpanded
                                            : LegendPillTokens.drawerToggleIdle
                                    }`}
                                >
                                    <span className={`material-symbols-outlined !text-[18px] transition-transform duration-200 ${isSceneConsoleExpanded ? 'rotate-180' : ''}`}>
                                        expand_more
                                    </span>
                                </button>
                            )}
                        </div>

                        {hasMultiSceneControls && (
                            <div
                                data-testid="legend-scene-console-desktop"
                                data-expanded={isSceneConsoleExpanded ? 'true' : 'false'}
                                className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                                    isSceneConsoleExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                                }`}
                            >
                                <div className="overflow-hidden min-h-0">
                                    {isSceneConsoleExpanded && (
                                        <div className={`${LegendPillTokens.sceneList} justify-center`}>
                                            {curatedSceneItems.map((item) => renderSceneVisibilityPill(item, false))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    /* Narrow canvas: tap-to-reveal drawer (mobile OR compressed desktop panels) */
                    <div
                        ref={compactLegendWrapperRef}
                        className="flex flex-col items-start pointer-events-none w-full relative"
                    >
                        {isSmallScreen && hasMultiSceneControls && (
                            <div
                                data-testid="mobile-scene-jump-stack"
                                role="group"
                                aria-label="Jump to scene"
                                className={`flex flex-col gap-2 mb-2 relative z-30 transition-opacity duration-200 ${
                                    isLegendExpanded ? 'opacity-0 pointer-events-none' : 'opacity-100 pointer-events-auto'
                                }`}
                            >
                                {curatedSceneItems.map((item, idx) => {
                                    const isFocused = cameraFocusedSceneId === item.sceneKey;
                                    const stopNum = sceneStopNumbers?.[item.sceneKey] ?? (idx + 1);
                                    return (
                                        <button
                                            key={item.sceneKey}
                                            type="button"
                                            data-testid={`mobile-scene-jump-${item.sceneKey}`}
                                            data-focused={isFocused ? 'true' : 'false'}
                                            aria-label={`Jump to ${item.displayName}`}
                                            aria-pressed={isFocused}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                if (hoveredLinkRef.current || pinnedLensRef.current) {
                                                    setPinnedLensSync(null);
                                                    pendingMobileTapPanRef.current = null;
                                                    if (clearNodeHoverRef.current) {
                                                        clearNodeHoverRef.current({ forceClearPin: true });
                                                    }
                                                    setHoveredLink(null);
                                                }
                                                if (onJumpToScene) {
                                                    onJumpToScene(item.sceneKey);
                                                } else {
                                                    focusSceneCluster(item.sceneKey, 750);
                                                    onCameraSceneFocusChangeRef.current?.(item.sceneKey);
                                                }
                                            }}
                                            className={`${isFocused ? CanvasSceneJumpSelectedStyles : CanvasControlStyles} font-mono text-xs font-semibold tabular-nums`}
                                        >
                                            {stopNum}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        <button
                            ref={compactFilterBtnRef}
                            type="button"
                            data-testid="legend-compact-filter-button"
                            onClick={(e) => { e.stopPropagation(); setIsLegendExpanded(prev => !prev); if (onLegendInteraction) onLegendInteraction(); }}
                            className={`${isLegendExpanded ? CanvasControlActiveStyles : CanvasControlStyles} pointer-events-auto relative z-40`}
                        >
                            <span className="material-symbols-outlined !text-[20px]">{isLegendExpanded ? 'close' : 'filter_list'}</span>
                        </button>

                        <div
                            data-testid="legend-compact-popup"
                            className={`${LegendPillTokens.compactDrawer} pointer-events-auto transition-all duration-300 origin-bottom-left absolute bottom-16 left-0 z-50 ${isLegendExpanded ? 'opacity-100 translate-y-0 scale-100' : 'opacity-0 translate-y-4 scale-90 pointer-events-none invisible'}`}
                        >
                            <div className={LegendPillTokens.compactEntityGrid}>
                                {legendOrder.map(f => (
                                    <button
                                        key={f}
                                        type="button"
                                        aria-pressed={Boolean(activeFilters[f])}
                                        onClick={() => { toggleFilter(f); if (onLegendInteraction) onLegendInteraction(); }}
                                        className={`${LegendPillTokens.compactEntityItemBase} ${
                                            activeFilters[f]
                                                ? LegendPillTokens.compactEntityItemActive
                                                : LegendPillTokens.compactEntityItemDimmed
                                        }`}
                                    >
                                        <span className="shrink-0 w-5 h-5 flex items-center justify-center">
                                            {legendConfig[f]?.shape}
                                        </span>
                                        <span className="truncate">{legendConfig[f]?.label}</span>
                                    </button>
                                ))}
                            </div>

                            {hasMultiSceneControls && (
                                <>
                                    <div
                                        data-testid="legend-scene-console-compact"
                                        data-expanded={isSceneConsoleExpanded ? 'true' : 'false'}
                                        className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                                            isSceneConsoleExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
                                        }`}
                                    >
                                        <div className="overflow-hidden min-h-0">
                                            {isSceneConsoleExpanded && (
                                                <div className={LegendPillTokens.compactSceneGrid}>
                                                    {curatedSceneItems.map((item) => renderSceneVisibilityPill(item, true))}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    <div className="mt-2">
                                        <Button
                                            type="button"
                                            data-testid="legend-scene-console-toggle-compact"
                                            aria-expanded={isSceneConsoleExpanded}
                                            variant="secondary"
                                            size="sm"
                                            fullWidth
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setIsSceneConsoleExpanded(prev => !prev);
                                                if (onLegendInteraction) onLegendInteraction();
                                            }}
                                        >
                                            <span>{isSceneConsoleExpanded ? 'Less' : 'More'}</span>
                                        </Button>
                                    </div>
                                </>
                            )}
                        </div>
                    </div>
                )}
            </div>

            <div
                data-testid="musicgraph-search-container"
                style={{ top: !isCompactMode ? 84 : 24 }}
                className={`absolute ${isSmallScreen ? 'right-4' : 'right-6'} z-40 flex justify-end transition-all duration-300`}
            >
                <div
                    className={`group relative h-9 flex items-center transition-all duration-300 ease-in-out overflow-hidden rounded-xl border border-zinc-700 bg-zinc-900/95 md:bg-zinc-900/80 md:backdrop-blur-md shadow-xl origin-right ${isSearchExpanded ? 'w-64 focus-within:ring-1 focus-within:ring-primary' : 'w-9 cursor-pointer'}`}
                    onClick={(e) => {
                        if (!isSearchExpanded) {
                            e.stopPropagation();
                            setIsSceneConsoleExpanded(false);
                            setIsSearchExpanded(true);
                            setTimeout(() => graphSearchInputRef.current?.focus(), 50);
                        }
                    }}
                >
                    <span className={`material-symbols-outlined absolute left-2 top-1/2 -translate-y-1/2 transition-colors duration-300 z-10 pointer-events-none ${isSearchExpanded ? 'text-zinc-500 !text-[20px]' : 'text-zinc-400 group-hover:text-white !text-[20px]'}`}>
                        search
                    </span>

                    <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                        ref={graphSearchInputRef}
                        type="search"
                        maxLength={INPUT_LIMITS.SEARCH_QUERY}
                        placeholder="Find in connections..."
                        value={searchQuery}
                        onChange={(e) => {
                            setSearchQuery(e.target.value);
                            if (pinnedLensRef.current) {
                                setPinnedLensSync(null);
                                clearNodeHoverRef.current({ forceClearPin: true });
                            }
                            if (selectedNode) onNodeClick(null);
                        }}
                        onFocus={() => {
                            setIsSceneConsoleExpanded(false);
                            if (pinnedLensRef.current) {
                                setPinnedLensSync(null);
                                clearNodeHoverRef.current({ forceClearPin: true });
                            }
                            if (selectedNode) onNodeClick(null);
                        }}
                        onBlur={() => { if (!searchQuery.trim()) setIsSearchExpanded(false); }}
                        className={`w-full h-full appearance-none bg-transparent text-white placeholder:text-zinc-500 focus:outline-none transition-opacity duration-300 pl-10 pr-[38px] text-sm ${isSearchExpanded ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'}`}
                    />

                    <div className={`absolute right-[3px] top-1/2 -translate-y-1/2 flex items-center z-10 transition-opacity duration-300 ${isSearchExpanded ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
                        {searchQuery && (
                            <button
                                onMouseDown={(e) => { e.preventDefault(); setSearchQuery(''); graphSearchInputRef.current?.focus(); }}
                                className="w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-[10px] text-zinc-400 hover:text-white hover:bg-zinc-800/50 transition-colors leading-none"
                                aria-label="Clear search"
                            >
                                <span className="material-symbols-outlined !text-[18px]">close</span>
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default React.memo(MusicGraph);
