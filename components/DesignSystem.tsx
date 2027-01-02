/**
 * PURPOSE: VISUAL & BEHAVIORAL STANDARD
 * This is the source of truth for all UI components, interaction patterns, and visual specs.
 * Any proposed changes to layout, spacing, or component behavior must align with these specs
 * to ensure consistency across the Zcene application.
 */
import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { View, Project } from '../types';
import { computeLiveSceneDuplicateState } from '../shared/multiSceneUtils';
import {
  STICKY_NOTE_COLOR_LIST,
  resolveStickyNoteColor,
  type StickyNoteColorKey,
} from '../shared/stickyNoteColors';
import * as d3 from 'd3';
import { ZceneLogo, InstagramIcon, ZceneAbbreviatedLogo, FaviconLogo, LegendSymbol, SortControls, Spinner, HelpIcon, MicIcon, StackIcon, LibraryIcon, VisibilityIcon, VisibilityOffIcon, LoadingSpinner, DETAIL_THINKING_STEPS, GRAPH_THINKING_STEPS, BandcampIcon, TokenIcon, ZceneTokenIcon } from './Icons';
import { ZceneSplashLockup, SPLASH_SURFACE_STYLE } from './SplashScreen';
import ViewToggle from './ViewToggle';
import Header from './Header';
import { AdminViewToggle } from './ui/AdminViewToggle';
import { SegmentedTextToggle } from './ui/SegmentedTextToggle';
import { InfoTooltip } from './ui/InfoTooltip';
import { SaveAsPdfButton, PrintMasthead, usePrintDocument } from './ui/PrintSystem';
import {
  ModalContainer,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalFooterLink,
  ModalCloseButton,
  ModalReceiptCard,
  ModalReceiptRow,
  MODAL_TITLE_CLASS,
  MODAL_RAIL_X_CLASS,
  MODAL_RECEIPT_CARD_CLASS,
} from './ui/Dialog';
import { TOP_UP_PRESET_QUANTITIES, formatGbpFromTokens, MIN_TOP_UP_TOKENS } from '../shared/tokenEconomy';
import { PROJECT_TABLE_COLUMNS, ProjectCardMetricRows, ProjectTimestampDisplay, ProjectTableMetricValue, ProjectStatusBadge, ProjectMobileListCard } from './ui/ProjectMetrics';
import { HairlineDivider, HairlineRow } from './ui/HairlineRow';
import { DATA_TABLE_TOKENS, ResponsiveTableFrame } from './ui/DataTable';
import {
  DocsPageShell,
  DocsDesktopSidebar,
  DocsMobileBreadcrumbBar,
  DocsSectionSheet,
  DocsNavGroup,
  useSectionScrollSpy,
} from './ui/DocsSidebarNav';
import {
  ToolbarSearch,
  ZineViewMenu,
  PinSlotPopover,
  StickyNotePopover,
  PersonalNoteComposer,
  type PersonalNoteComposerProps,
  type PersonalNoteComposerHandle,
  LayoutSizes,
  TypographyTokens,
  SurfaceBorderTokens,
  CanvasControlBaseStyles,
  CanvasControlStyles,
  CanvasControlActiveStyles,
  CanvasSceneJumpSelectedStyles,
  CanvasSceneJumpActiveStyles,
  RailGhostButtonBaseStyles,
  RailGhostButtonStyles,
  RailGhostButtonSelectedStyles,
  RailGhostButtonActiveStyles,
  HeaderGhostIconButtonBaseStyles,
  HeaderGhostIconButtonStyles,
  HeaderGhostIconButtonOpenStyles,
  RailTooltip,
  LegendPillTokens,
  LegendCompoundPill,
  InputSizes,
  Input,
  Checkbox,
  ButtonOpticalPadding,
  Button,
  ContextualIndicator,
  Callout,
  type CalloutProps,
  type CalloutTone,
  type CalloutDensity,
  Pill,
  type PillProps,
  type PillTone,
  type PillVariant,
  type PillSize,
  BackButton,
  LINK_INLINE_CLASS,
  LINK_UTILITY_CLASS,
  Select,
  MarkerAnnotationSurface,
  MarkerLoop,
  MarkerUnderline,
  MarkerInkPopover,
  useMarkerSoloDismissal,
  MARKER_LOOP_PATHS,
  MARKER_UNDERLINE_PATHS,
  MAX_VISIBLE_MARKER_STROKES,
  type MarkerAnnotationLayer,
  type MarkerInkActivatePayload,
  type MarkerAnnotationSurfaceProps,
  type MarkerLoopProps,
  type MarkerUnderlineProps,
  type ZineSortBy,
  type ZineTypeFilter,
  type ZineTypeCounts,
  type ZineSceneOption,
  type ZineOverlapOption,
} from './ui/Primitives';
export {
  ToolbarSearch,
  type ToolbarSearchProps,
  ZineViewMenu,
  type ZineViewMenuProps,
  PinSlotPopover,
  type PinSlotPopoverProps,
  StickyNotePopover,
  type StickyNotePopoverProps,
  PersonalNoteComposer,
  type PersonalNoteComposerProps,
  type PersonalNoteComposerHandle,
  type ZineSortBy,
  type ZineTypeFilter,
  type ZineTypeCounts,
  type ZineSceneOption,
  type ZineOverlapOption,
  LayoutSizes,
  TypographyTokens,
  SurfaceBorderTokens,
  CanvasControlBaseStyles,
  CanvasControlStyles,
  CanvasControlActiveStyles,
  CanvasSceneJumpSelectedStyles,
  CanvasSceneJumpActiveStyles,
  RailGhostButtonBaseStyles,
  RailGhostButtonStyles,
  RailGhostButtonSelectedStyles,
  RailGhostButtonActiveStyles,
  HeaderGhostIconButtonBaseStyles,
  HeaderGhostIconButtonStyles,
  HeaderGhostIconButtonOpenStyles,
  RailTooltip,
  LegendPillTokens,
  type LegendCompoundPillProps,
  LegendCompoundPill,
  InputSizes,
  type InputProps,
  Input,
  type CheckboxProps,
  Checkbox,
  type ButtonProps,
  ButtonOpticalPadding,
  Button,
  type ContextualIndicatorProps,
  ContextualIndicator,
  type CalloutProps,
  type CalloutTone,
  type CalloutDensity,
  Callout,
  type PillProps,
  type PillTone,
  type PillVariant,
  type PillSize,
  Pill,
  type BackButtonProps,
  BackButton,
  type SelectProps,
  Select,
  MarkerAnnotationSurface,
  MarkerLoop,
  MarkerUnderline,
  MarkerInkPopover,
  useMarkerSoloDismissal,
  MARKER_LOOP_PATHS,
  MARKER_UNDERLINE_PATHS,
  MAX_VISIBLE_MARKER_STROKES,
  type MarkerAnnotationLayer,
  type MarkerInkActivatePayload,
  type MarkerAnnotationSurfaceProps,
  type MarkerLoopProps,
  type MarkerUnderlineProps,
} from './ui/Primitives';
import {
  MARKER_INK_TOKEN_LIST,
  type MarkerColorKey,
  computeHexContrastRatio,
  resolveMarkerInkToken,
} from '../shared/markerInkTokens';
import { ArrowLeft, MoreVertical, Pin, Plus, Trash2 } from 'lucide-react';
import { GravityDots, SnippetGravityStrip } from './GravityReadout';
import { TelemetryOverviewCards, DiscoveryLedgerTable, UserTelemetry } from './UsageAnalyticsPage';
import { INPUT_LIMITS } from '../shared/inputLimits';
import { CountryFilterDropdown, ArtistVerificationCard, DisambiguationRadio, EscapeHatchCombobox, CurationFailureModal, CurationPersonalNoteModal } from './SharedModals';
import { translateError } from '../services/errorTranslationLayer';
import { DashboardProjectCard } from './DashboardProjectCard';
import { extractInitials, generateDeterministicGradient, nodeTypeColorMap } from '../utils/formatters';

const ColorSwatch: React.FC<{ name: string; hex: string; className?: string; style?: React.CSSProperties; description?: string }> = ({ name, hex, className = "", style, description }) => {
    return (
        <div className="group cursor-pointer zcene-print-keep">
            <div 
                className={`w-full h-24 rounded-none border border-zinc-700 transition-transform group-hover:scale-[1.02] print-preserve-surface ${className}`}
                style={style}
            ></div>
            <div className="text-left mt-2">
                <p className={`font-medium text-zinc-200 transition-colors group-hover:text-primary`}>{name}</p>
                <p className="text-sm text-zinc-400 font-mono">{hex}</p>
                {description && <p className="text-[11px] text-zinc-500 mt-1 leading-normal">{description}</p>}
            </div>
        </div>
    );
}

const IconDisplay: React.FC<{
  icon: React.ReactNode;
  name: string;
  pxSize: string;
  description: string;
  implementation: string;
  overrideIconClass?: string;
}> = ({ icon, name, pxSize, description, implementation, overrideIconClass = "!text-[20px]" }) => (
    <div className={`flex items-start gap-4 p-4 border ${SurfaceBorderTokens.structuralDivider} rounded-none hover:border-zinc-500 transition-colors bg-zinc-900/20 zcene-print-keep`}>
        <div className={`text-zinc-300 w-12 h-12 flex items-center justify-center bg-zinc-800 rounded-none flex-shrink-0 print-preserve-surface [&_.material-symbols-outlined]:${overrideIconClass} [&_svg]:w-5 [&_svg]:h-5`}>
            {icon}
        </div>
        <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
                <h4 className="font-medium text-white truncate">{name}</h4>
                <Pill tone="primary" variant="soft" size="xs" preserveCase className="shrink-0">{pxSize}</Pill>
            </div>
            <p className="text-sm text-zinc-400 mt-1 leading-relaxed">{description}</p>
            <p className="text-[10px] text-zinc-500 font-mono mt-2 bg-zinc-800 px-2 py-1 rounded-none inline-block">App Implementation: {implementation}</p>
        </div>
    </div>
);

const INK_LAB_BASE_LAYERS: readonly MarkerAnnotationLayer[] = [
  { id: 'dc-post-hardcore', name: 'DC Post-Hardcore', color: 'teal' },
  { id: 'midwest-emo', name: 'Midwest Emo', color: 'purple' },
  { id: 'dischord-90s', name: '90s Dischord & Touch & Go', color: 'orange' },
];

export const MarkerInkLabDemo: React.FC = () => {
  const [surfaceMode, setSurfaceMode] = useState<'dark' | 'paper'>('dark');
  const [primaryColor, setPrimaryColor] = useState<MarkerColorKey>('teal');
  const [activeLayerIds, setActiveLayerIds] = useState<Record<string, boolean>>({
    'dc-post-hardcore': true,
    'midwest-emo': true,
    'dischord-90s': true,
  });
  const [spotlightMarkerId, setSpotlightMarkerId] = useState<string | null>(null);
  const [inkPopoverState, setInkPopoverState] = useState<MarkerInkActivatePayload | null>(null);

  const layers = useMemo<MarkerAnnotationLayer[]>(
    () =>
      INK_LAB_BASE_LAYERS.map((layer) =>
        layer.id === 'dc-post-hardcore' ? { ...layer, color: primaryColor } : layer
      ),
    [primaryColor]
  );

  const activeFor = (ids: readonly string[]): MarkerAnnotationLayer[] =>
    layers.filter((layer) => ids.includes(layer.id) && activeLayerIds[layer.id]);

  const toggleLayer = (id: string) => {
    setActiveLayerIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const clearSolo = useCallback(() => {
    setSpotlightMarkerId(null);
    setInkPopoverState(null);
  }, []);

  const handleInkActivate = useCallback(
    (payload: MarkerInkActivatePayload) => {
      if (payload.markers.length === 1) {
        const targetId = payload.markers[0].id;
        if (spotlightMarkerId === targetId) {
          clearSolo();
        } else {
          setSpotlightMarkerId(targetId);
          setInkPopoverState(payload);
        }
        return;
      }
      setInkPopoverState((prev) =>
        prev && prev.anchorEl === payload.anchorEl ? null : payload
      );
    },
    [spotlightMarkerId, clearSolo]
  );

  useMarkerSoloDismissal(Boolean(spotlightMarkerId || inkPopoverState), clearSolo);

  const isPaper = surfaceMode === 'paper';

  return (
    <div className="space-y-6" data-testid="marker-ink-lab">
      <div className="flex flex-col gap-2">
        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>
          Tactile Editorial Annotations (Ink Lab)
        </h3>
        <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
          Live editorial annotation primitives (<code className="text-xs font-mono text-zinc-300">&lt;MarkerLoop /&gt;</code> and{' '}
          <code className="text-xs font-mono text-zinc-300">&lt;MarkerUnderline /&gt;</code>) consumed across Deep Cuts, Zine View, and PDF exports via paired dark-mode and white-paper PDF ink tokens from{' '}
          <code className="text-xs font-mono text-zinc-300">shared/markerInkTokens.ts</code>. Deterministic FNV-1a seeding keeps every pen stroke identical between screen and PDF export with zero layout shift and neutral underlying text.
        </p>
      </div>

      {/* 6-Theme Paired Ink Matrix */}
      <div
        data-testid="marker-ink-matrix"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
      >
        {MARKER_INK_TOKEN_LIST.map((token) => {
          const darkContrast = computeHexContrastRatio(token.darkInkHex, '#111113');
          const paperContrast = computeHexContrastRatio(token.printInkHex, '#ffffff');
          return (
            <div
              key={token.key}
              data-testid={`marker-ink-matrix-${token.key}`}
              className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 space-y-3 zcene-print-keep"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">{token.label}</span>
                <span className="text-[10px] font-mono text-zinc-500">{token.key}</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#111113] border border-zinc-800 p-2.5 space-y-1.5 print-preserve-surface">
                  <span className="block text-[9px] font-mono uppercase tracking-wider text-zinc-400">
                    Dark UI
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 10"
                    className="w-full h-3 overflow-visible"
                    preserveAspectRatio="none"
                  >
                    <path
                      d={MARKER_UNDERLINE_PATHS[0]}
                      fill="none"
                      stroke={token.darkInkHex}
                      strokeWidth={2}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-zinc-200">{token.darkInkHex}</span>
                    <span className="text-zinc-400">{darkContrast.toFixed(1)}:1</span>
                  </div>
                </div>
                <div className="rounded-lg bg-white border border-zinc-300 p-2.5 space-y-1.5 print-preserve-surface">
                  <span className="block text-[9px] font-mono uppercase tracking-wider text-zinc-600">
                    PDF Paper
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 100 10"
                    className="w-full h-3 overflow-visible"
                    preserveAspectRatio="none"
                  >
                    <path
                      d={MARKER_UNDERLINE_PATHS[1]}
                      fill="none"
                      stroke={token.printInkHex}
                      strokeWidth={2}
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-zinc-900">{token.printInkHex}</span>
                    <span className="text-zinc-600">{paperContrast.toFixed(1)}:1</span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive Controls Bar */}
      <div
        data-testid="marker-ink-lab-controls"
        className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-4 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500 mr-1">
              Layers
            </span>
            {layers.map((layer) => {
              const isActive = Boolean(activeLayerIds[layer.id]);
              const token = resolveMarkerInkToken(layer.color);
              const chipDotHex = isPaper ? token.printInkHex : token.darkInkHex;
              return (
                <button
                  key={layer.id}
                  type="button"
                  data-testid={`marker-ink-lab-toggle-${layer.id}`}
                  aria-pressed={isActive}
                  onClick={() => toggleLayer(layer.id)}
                  onMouseEnter={() => setSpotlightMarkerId(layer.id)}
                  onMouseLeave={() => setSpotlightMarkerId(null)}
                  onFocus={() => setSpotlightMarkerId(layer.id)}
                  onBlur={() => setSpotlightMarkerId(null)}
                  className={`inline-flex items-center gap-2 h-8 px-3 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-zinc-800 border-zinc-600 text-white'
                      : 'bg-zinc-950/60 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${isActive ? 'opacity-100' : 'opacity-35'}`}
                    style={{ backgroundColor: chipDotHex }}
                  />
                  <span>{layer.name}</span>
                </button>
              );
            })}
          </div>

          <div
            role="group"
            aria-label="Preview surface"
            className="inline-flex items-center rounded-xl border border-zinc-700 bg-zinc-950 p-1 gap-1"
          >
            <button
              type="button"
              data-testid="marker-ink-lab-surface-dark"
              aria-pressed={!isPaper}
              onClick={() => setSurfaceMode('dark')}
              className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                !isPaper
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Dark UI
            </button>
            <button
              type="button"
              data-testid="marker-ink-lab-surface-paper"
              aria-pressed={isPaper}
              onClick={() => setSurfaceMode('paper')}
              className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                isPaper
                  ? 'bg-white text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              White-Paper PDF Preview
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-800/70">
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500 mr-1">
            DC Layer Ink
          </span>
          {MARKER_INK_TOKEN_LIST.map((token) => {
            const selected = primaryColor === token.key;
            return (
              <button
                key={token.key}
                type="button"
                data-testid={`marker-ink-lab-color-${token.key}`}
                aria-label={`Set DC Post-Hardcore color to ${token.label}`}
                aria-pressed={selected}
                onClick={() => setPrimaryColor(token.key)}
                className={`w-6 h-6 rounded-full flex items-center justify-center border transition-transform cursor-pointer ${
                  selected
                    ? 'border-white scale-110'
                    : 'border-zinc-700 hover:border-zinc-500'
                }`}
                title={`${token.label} (Dark ${token.darkInkHex} / Paper ${token.printInkHex})`}
              >
                <span
                  className="w-3.5 h-3.5 rounded-full"
                  style={{
                    backgroundColor: isPaper ? token.printInkHex : token.darkInkHex,
                  }}
                />
              </button>
            );
          })}
          <span className="text-[11px] text-zinc-500 ml-1">
          Hover a layer chip to preview, or click/tap any circled or underlined ink term below to open the contextual popover and solo that Marker (hiding all other active strokes).
          </span>
        </div>
      </div>

      {/* Live Realistic Music Zine Specimen */}
      <MarkerAnnotationSurface
        surface={surfaceMode}
        spotlightMarkerId={spotlightMarkerId}
        onMarkerInkActivate={handleInkActivate}
        testId="marker-ink-lab-surface"
        className={`rounded-xl border p-5 sm:p-6 space-y-6 overflow-visible transition-colors ${
          isPaper
            ? 'bg-white border-zinc-300 text-zinc-900'
            : 'bg-zinc-950 border-zinc-800 text-zinc-200 print-preserve-surface'
        }`}
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span
            className={`text-[10px] font-semibold uppercase tracking-[0.2em] ${
              isPaper ? 'text-zinc-600' : 'text-zinc-500'
            }`}
          >
            Zine Specimen · Fugazi (Phase 1 Lab)
          </span>
          <span
            className={`text-[10px] font-mono ${
              isPaper ? 'text-zinc-600' : 'text-zinc-500'
            }`}
          >
            {isPaper ? 'Print Ink Mode (--marker-ink-print)' : 'Dark UI Ink Mode (--marker-ink-dark)'}
          </span>
        </div>

        {/* 5-Field Metadata Grid (generous padding prevents left-edge -8px loop clipping) */}
        <div
          data-testid="marker-ink-lab-metadata"
          className={`grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-5 py-4 border-y overflow-visible ${
            isPaper ? 'border-zinc-200' : 'border-zinc-800/70'
          }`}
        >
          <div className="min-w-0 overflow-visible">
            <h4
              className={`font-semibold mb-2 text-[10px] uppercase tracking-[0.2em] ${
                isPaper ? 'text-zinc-500' : 'text-zinc-500'
              }`}
            >
              Label
            </h4>
            <p className={`text-sm font-normal break-words leading-snug ${isPaper ? 'text-zinc-900' : 'text-zinc-200'}`}>
              <span>Victory, </span>
              <MarkerLoop
                testId="ink-lab-loop-label"
                seedText="Dischord Records"
                markers={activeFor(['dc-post-hardcore', 'dischord-90s'])}
              >
                Dischord Records
              </MarkerLoop>
            </p>
          </div>
          <div className="min-w-0 overflow-visible">
            <h4 className="font-semibold mb-2 text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Genre
            </h4>
            <p className={`text-sm font-normal break-words leading-snug ${isPaper ? 'text-zinc-900' : 'text-zinc-200'}`}>
              <MarkerLoop
                testId="ink-lab-loop-genre"
                seedText="Post-Hardcore"
                markers={activeFor(['dc-post-hardcore'])}
              >
                Post-Hardcore
              </MarkerLoop>
            </p>
          </div>
          <div className="min-w-0 overflow-visible">
            <h4 className="font-semibold mb-2 text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Style
            </h4>
            <p className={`text-sm font-normal break-words leading-snug ${isPaper ? 'text-zinc-900' : 'text-zinc-200'}`}>
              <MarkerLoop
                testId="ink-lab-loop-style"
                seedText="Angular, Melodic"
                markers={activeFor(['midwest-emo'])}
              >
                Angular, Melodic
              </MarkerLoop>
            </p>
          </div>
          <div className="min-w-0 overflow-visible">
            <h4 className="font-semibold mb-2 text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Origin
            </h4>
            <p className={`text-sm font-normal break-words leading-snug ${isPaper ? 'text-zinc-900' : 'text-zinc-200'}`}>
              <MarkerLoop
                testId="ink-lab-loop-origin"
                seedText="Washington, D.C., United States"
                markers={activeFor(['dc-post-hardcore'])}
              >
                Washington, D.C., United States
              </MarkerLoop>
            </p>
          </div>
          <div className="min-w-0 overflow-visible">
            <h4 className="font-semibold mb-2 text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              Founded
            </h4>
            <p className={`text-sm font-normal break-words leading-snug ${isPaper ? 'text-zinc-900' : 'text-zinc-200'}`}>
              <MarkerLoop
                testId="ink-lab-loop-founded"
                seedText="1987"
                markers={activeFor(['dc-post-hardcore', 'dischord-90s'])}
              >
                1987
              </MarkerLoop>
            </p>
          </div>
          <div className="hidden sm:block min-w-0" aria-hidden="true" />
        </div>

        {/* Running Zine Prose Specimen */}
        <div
          data-testid="marker-ink-lab-prose"
          className={`max-w-2xl space-y-4 text-sm sm:text-base leading-relaxed font-sans ${
            isPaper ? 'text-zinc-800' : 'text-zinc-300'
          }`}
        >
          <p>
            Emerging in{' '}
            <MarkerUnderline
              testId="ink-lab-ul-1987"
              seedText="1987"
              markers={activeFor(['dc-post-hardcore'])}
            >
              1987
            </MarkerUnderline>
            , Fugazi rewired the{' '}
            <MarkerUnderline
              testId="ink-lab-ul-underground"
              seedText="Washington, D.C. underground"
              markers={activeFor(['dc-post-hardcore'])}
            >
              Washington, D.C. underground
            </MarkerUnderline>{' '}
            by keeping pressing costs low through{' '}
            <MarkerUnderline
              testId="ink-lab-ul-dischord"
              seedText="Dischord Records"
              markers={activeFor(['dc-post-hardcore', 'dischord-90s'])}
            >
              Dischord Records
            </MarkerUnderline>
            . Their{' '}
            <MarkerUnderline
              testId="ink-lab-ul-angular"
              seedText="angular"
              markers={activeFor(['midwest-emo'])}
            >
              angular
            </MarkerUnderline>{' '}
            guitars and dub-inflected bass lines shaped{' '}
            <MarkerUnderline
              testId="ink-lab-ul-post-hardcore"
              seedText="Post-Hardcore"
              markers={activeFor(['dc-post-hardcore'])}
            >
              Post-Hardcore
            </MarkerUnderline>{' '}
            playing well beyond local geography.
          </p>
          <p>
            Decades later, the legacy of Dischord Records still echoes through{' '}
            <MarkerUnderline
              testId="ink-lab-ul-midwest-emo"
              seedText="Midwest Emo"
              markers={activeFor(['midwest-emo'])}
            >
              Midwest Emo
            </MarkerUnderline>{' '}
            and ringing basement venues across the country. Repeated mentions of Dischord Records and Post-Hardcore stay clean to demonstrate the first-occurrence-per-section prose cap.
          </p>
        </div>

        <p className={`text-[11px] font-mono ${isPaper ? 'text-zinc-600' : 'text-zinc-500'}`}>
          Overlap cap: max 2 strokes per phrase (soloed 3rd+ Marker promotes to visible). Tap any ink mark to inspect or solo.
        </p>
      </MarkerAnnotationSurface>
      <MarkerInkPopover
        anchorEl={inkPopoverState?.anchorEl ?? null}
        markers={inkPopoverState?.markers ?? []}
        spotlightMarkerId={spotlightMarkerId}
        onSelectMarker={(id) => setSpotlightMarkerId((prev) => (prev === id ? null : id))}
        onClearSolo={clearSolo}
        onClosePopover={() => setInkPopoverState(null)}
      />
    </div>
  );
};

const InteractiveFilterableSelectDemo: React.FC = () => {
  const [selectedCountry, setSelectedCountry] = useState('United States');
  return (
    <div className="space-y-4 overflow-visible">
      <div className="flex items-center justify-between">
        <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Searchable &amp; Filterable Country Select</p>
        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">Interactive Demo</span>
      </div>
      <div className="relative overflow-visible">
        <CountryFilterDropdown value={selectedCountry} onChange={setSelectedCountry} />
      </div>
      <p className="text-xs text-zinc-500 leading-relaxed">
        Fully interactive search dropdown component used in the Live AI Validation modal. Type any query to filter the ~200 international country directory in real time, or click to select directly.
      </p>
    </div>
  );
};

const PasswordInputDemo: React.FC = () => {
  const [value, setValue] = useState('');
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Live Demo</p>
        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">Interactive Demo</span>
      </div>
      <div className="relative">
        <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
          type={show ? 'text' : 'password'}
          value={value}
          onChange={e => setValue(e.target.value)}
          placeholder="Enter a password…"
          className="w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-4 pr-11 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none"
        />
        <button
          type="button"
          tabIndex={-1}
          onClick={() => setShow(v => !v)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 transition-colors"
        >
          {show
            ? <VisibilityOffIcon className="w-4 h-4" />
            : <VisibilityIcon className="w-4 h-4" />
          }
        </button>
      </div>
      <p className="text-xs text-zinc-500 leading-relaxed">
        Type something, then click the Eye icon to reveal/hide. Notice text never overlaps the toggle button thanks to <code className="text-primary bg-zinc-900 px-1 rounded">pr-11</code>.
      </p>
    </div>
  );
};

const DualThumbRangeSliderDemo: React.FC = () => {
  const [minVal, setMinVal] = useState(1989);
  const [maxVal, setMaxVal] = useState(2024);
  const minBound = 1965;
  const maxBound = 2027;
  const span = maxBound - minBound;
  const minPercent = ((minVal - minBound) / span) * 100;
  const maxPercent = ((maxVal - minBound) / span) * 100;
  const isActive = minVal !== minBound || maxVal !== maxBound;

  const handleReset = () => {
    setMinVal(minBound);
    setMaxVal(maxBound);
  };

  return (
    <div className="p-8 bg-zinc-900/50 border border-zinc-800 space-y-4">
      <div className="flex justify-between items-center">
        <label className="text-sm font-medium text-zinc-200">Founded Era Filter</label>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-mono px-2 py-0.5 rounded-xl ${isActive ? 'text-primary bg-primary/10 font-semibold' : 'text-zinc-500 bg-zinc-800'}`}>
            {minVal} – {maxVal}
          </span>
          {isActive && (
            <button
              type="button"
              onClick={handleReset}
              className="text-[9px] font-mono uppercase tracking-wider text-zinc-400 hover:text-white px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 transition-colors"
              title="Reset Founded range"
            >
              Reset
            </button>
          )}
        </div>
      </div>
      <div className="relative h-6 flex items-center select-none">
        <div className="w-full h-1.5 bg-zinc-950 border border-zinc-800 rounded-full relative overflow-hidden">
          <div
            className={`absolute top-0 bottom-0 rounded-full transition-colors ${isActive ? 'bg-primary' : 'bg-zinc-600/50'}`}
            style={{ left: `${minPercent}%`, width: `${Math.max(0, maxPercent - minPercent)}%` }}
          />
        </div>
        <input
          type="range"
          min={minBound}
          max={maxBound}
          step={1}
          value={minVal}
          aria-label="Minimum Founded Year"
          onChange={e => setMinVal(Math.min(Number(e.target.value), maxVal))}
          className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-none [&::-moz-range-thumb]:cursor-grab"
          style={{ zIndex: minVal > maxBound - 5 ? 5 : 3 }}
        />
        <input
          type="range"
          min={minBound}
          max={maxBound}
          step={1}
          value={maxVal}
          aria-label="Maximum Founded Year"
          onChange={e => setMaxVal(Math.max(Number(e.target.value), minVal))}
          className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-none [&::-moz-range-thumb]:cursor-grab"
          style={{ zIndex: 4 }}
        />
      </div>
      <div className="flex justify-between text-[9px] font-mono text-zinc-600">
        <span>1965</span>
        <span>1980</span>
        <span>1995</span>
        <span>2010</span>
        <span>2027</span>
      </div>
    </div>
  );
};



interface TypographyScaleRowProps {
    role: string;
    sample: string;
    className: string;
    classSpec: string;
    pixelSize: string;
    weight: string;
    usage: string;
}

const TypographyScaleRow: React.FC<TypographyScaleRowProps> = ({ role, sample, className, classSpec, pixelSize, weight, usage }) => (
    <div className={`grid grid-cols-1 md:grid-cols-12 gap-4 items-start ${SurfaceBorderTokens.panelHeaderDivider} pb-6 last:border-0 last:pb-0 hover:bg-zinc-800/20 transition-colors p-2 -mx-2 rounded-none`}>
        <div className="md:col-span-3">
            <h5 className="text-sm font-medium text-zinc-400">{role}</h5>
            <p className="text-xs text-zinc-500 mt-1 font-mono">{pixelSize} • {weight}</p>
        </div>
        <div className="md:col-span-5 overflow-hidden">
            <p className={`${className} truncate`}>{sample}</p>
        </div>
        <div className="md:col-span-4 space-y-2">
            <code className="text-xs bg-zinc-950 text-primary px-2 py-1 rounded-none border border-zinc-800 block w-fit">
                {classSpec}
            </code>
            <p className="text-sm text-zinc-500 leading-relaxed">{usage}</p>
        </div>
    </div>
);

const SpacingExample: React.FC<{ title: string; gapClass: string; gapLabel: string; usage: string }> = ({ title, gapClass, gapLabel, usage }) => (
    <div className={`p-6 border ${SurfaceBorderTokens.structuralDivider} rounded-none bg-zinc-900/30 flex flex-col h-full hover:border-primary/20 transition-colors`}>
        <div className="flex items-baseline justify-between mb-4 border-b border-zinc-700 pb-2">
            <h4 className="text-base font-medium text-zinc-200">{title}</h4>
            <code className="text-xs text-zinc-500 font-mono">{gapLabel}</code>
        </div>
        <p className="text-sm text-zinc-400 mb-6 flex-grow">{usage}</p>
        <div className={`flex ${gapClass} p-4 rounded-none border border-dashed border-zinc-700 bg-zinc-950 relative overflow-hidden mt-auto`}>
             <div className="absolute inset-0 opacity-10 pointer-events-none bg-[repeating-linear-gradient(45deg,#F6E468_0,#F6E468_1px,transparent_0,transparent_50%)] bg-[length:10px_10px]"></div>
             <div className="h-14 flex-1 bg-zinc-800 rounded-none border border-zinc-600 flex flex-col items-center justify-center relative z-10 shadow-sm min-w-0">
                <span className="text-xs text-zinc-400 font-medium truncate px-2">A</span>
             </div>
             <div className="h-14 flex-1 bg-zinc-800 rounded-none border border-zinc-600 flex flex-col items-center justify-center relative z-10 shadow-sm min-w-0">
                <span className="text-xs text-zinc-400 font-medium truncate px-2">B</span>
             </div>
        </div>
    </div>
);

interface StyleGuidePageProps {
    onNavigate: (view: View) => void;
    isActive: boolean;
    onShowToast?: (message: string) => void;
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

// Static living-specimen fixture for <DashboardProjectCard /> (zero network/Firestore reads; computes 2 scenes, 3 roots, 24 artists, 8 labels, 7 deep cuts)
const DEMO_DESIGN_SYSTEM_PROJECT: Project = {
    id: 'ds-demo-midwest-emo',
    name: 'Midwest Emo Roots',
    seedArtists: 'Sunny Day Real Estate::Mineral::American Football',
    status: 'completed',
    updatedAt: new Date('2026-06-27T08:09:00Z').getTime(),
    createdAt: new Date('2026-06-27T08:00:00Z').getTime(),
    activeNodes: [
        'scene-1::sunny-day-real-estate-us',
        'scene-1::mineral-us',
        'scene-1::artist-1',
        'scene-1::artist-2',
        'scene-1::artist-3',
        'scene-2::american-football-us',
        'scene-2::artist-13',
    ],
    scenes: [
        {
            sceneId: 'scene-1',
            sceneIndex: 0,
            title: '90s Pacific Northwest & Texas Emo',
            seedArtists: 'Sunny Day Real Estate::Mineral',
            seedIds: ['sunny-day-real-estate-us', 'mineral-us'],
            synthesisRationale: '',
            centerOffset: { x: 0, y: 0 },
            status: 'ready',
            updatedAt: new Date('2026-06-27T08:09:00Z').getTime(),
            graphData: {
                nodes: [
                    { id: 'scene-1::sunny-day-real-estate-us', canonicalId: 'sunny-day-real-estate-us', label: 'Sunny Day Real Estate', type: 'artist', isSeed: true },
                    { id: 'scene-1::mineral-us', canonicalId: 'mineral-us', label: 'Mineral', type: 'artist', isSeed: true },
                    ...Array.from({ length: 12 }, (_, idx) => ({
                        id: `scene-1::artist-${idx + 1}`,
                        canonicalId: `artist-${idx + 1}`,
                        label: `Artist ${idx + 1}`,
                        type: 'artist',
                    })),
                    ...Array.from({ length: 4 }, (_, idx) => ({
                        id: `scene-1::label-${idx + 1}`,
                        canonicalId: `label-${idx + 1}`,
                        label: `Label ${idx + 1}`,
                        type: 'label',
                    })),
                ],
                links: [],
            },
        } as any,
        {
            sceneId: 'scene-2',
            sceneIndex: 1,
            title: 'Champaign-Urbana Math Emo',
            seedArtists: 'American Football',
            seedIds: ['american-football-us'],
            synthesisRationale: '',
            centerOffset: { x: 1000, y: 0 },
            status: 'ready',
            updatedAt: new Date('2026-06-27T08:09:00Z').getTime(),
            graphData: {
                nodes: [
                    { id: 'scene-2::american-football-us', canonicalId: 'american-football-us', label: 'American Football', type: 'artist', isSeed: true },
                    ...Array.from({ length: 12 }, (_, idx) => ({
                        id: `scene-2::artist-${idx + 13}`,
                        canonicalId: `artist-${idx + 13}`,
                        label: `Artist ${idx + 13}`,
                        type: 'artist',
                    })),
                    ...Array.from({ length: 4 }, (_, idx) => ({
                        id: `scene-2::label-${idx + 5}`,
                        canonicalId: `label-${idx + 5}`,
                        label: `Label ${idx + 5}`,
                        type: 'label',
                    })),
                ],
                links: [],
            },
        } as any,
    ],
};

const DEMO_DISAMBIGUATION_CANDIDATES = [
    {
        id: 'spaced-us-buffalo',
        name: 'Spaced',
        origin: 'Buffalo, United States',
        genre: 'Hardcore Punk',
        disambiguationSnippet: 'High-energy hardcore punk band formed in Buffalo, New York (Revelation Records).',
    },
    {
        id: 'spaced-uk-london',
        name: 'Spaced',
        origin: 'London, United Kingdom',
        genre: 'Shoegaze / Indie',
        disambiguationSnippet: 'Atmospheric guitar trio active in East London DIY venues.',
    },
];

const DEMO_LEGEND_ENTITY_ITEMS = [
    { key: 'seed', label: 'Root Artist', icon: 'album', color: nodeTypeColorMap.seed, sizeClass: '!text-[17px]' },
    { key: 'recommended', label: 'Artist', icon: 'equalizer', color: nodeTypeColorMap.ai, sizeClass: '!text-[17px]' },
    { key: 'label', label: 'Label', icon: 'label', color: nodeTypeColorMap.label, sizeClass: '!text-[16px]' },
    { key: 'genre', label: 'Genre', icon: 'library_music', color: nodeTypeColorMap.genre, sizeClass: '!text-[15px]' },
    { key: 'country', label: 'Origin', icon: 'location_on', color: nodeTypeColorMap.country, sizeClass: '!text-[17px]' },
    { key: 'founded', label: 'Founded', icon: 'event', color: nodeTypeColorMap.founded, sizeClass: '!text-[16px]' },
];

const DEMO_LEGEND_SCENES = [
    { sceneKey: 'scene-1', displayName: 'Alternative Rock' },
    { sceneKey: 'scene-2', displayName: 'Bridge Scene' },
    { sceneKey: 'scene-3', displayName: 'Hardcore Punk' },
];

const DEMO_LEGEND_NODES = [
    // Scene 1 (Alternative Rock): 4 shared artists with Bridge Scene
    { id: 'scene-1::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-1', label: 'Radiohead', type: 'artist' as const, group: 1 },
    { id: 'scene-1::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-1', label: 'Blur', type: 'artist' as const, group: 2 },
    { id: 'scene-1::muse-gb', canonicalId: 'muse-gb', sceneId: 'scene-1', label: 'Muse', type: 'artist' as const, group: 2 },
    { id: 'scene-1::portishead-gb', canonicalId: 'portishead-gb', sceneId: 'scene-1', label: 'Portishead', type: 'artist' as const, group: 2 },
    // Scene 2 (Bridge Scene): 4 overlaps from Scene 1 + 5 overlaps from Scene 3
    { id: 'scene-2::radiohead-gb', canonicalId: 'radiohead-gb', sceneId: 'scene-2', label: 'Radiohead', type: 'artist' as const, group: 1 },
    { id: 'scene-2::blur-gb', canonicalId: 'blur-gb', sceneId: 'scene-2', label: 'Blur', type: 'artist' as const, group: 2 },
    { id: 'scene-2::muse-gb', canonicalId: 'muse-gb', sceneId: 'scene-2', label: 'Muse', type: 'artist' as const, group: 2 },
    { id: 'scene-2::portishead-gb', canonicalId: 'portishead-gb', sceneId: 'scene-2', label: 'Portishead', type: 'artist' as const, group: 2 },
    { id: 'scene-2::madball-us', canonicalId: 'madball-us', sceneId: 'scene-2', label: 'Madball', type: 'artist' as const, group: 1 },
    { id: 'scene-2::sick-of-it-all-us', canonicalId: 'sick-of-it-all-us', sceneId: 'scene-2', label: 'Sick Of It All', type: 'artist' as const, group: 2 },
    { id: 'scene-2::agnostic-front-us', canonicalId: 'agnostic-front-us', sceneId: 'scene-2', label: 'Agnostic Front', type: 'artist' as const, group: 2 },
    { id: 'scene-2::snapcase-us', canonicalId: 'snapcase-us', sceneId: 'scene-2', label: 'Snapcase', type: 'artist' as const, group: 2 },
    { id: 'scene-2::earth-crisis-us', canonicalId: 'earth-crisis-us', sceneId: 'scene-2', label: 'Earth Crisis', type: 'artist' as const, group: 2 },
    // Scene 3 (Hardcore Punk): 5 shared artists with Bridge Scene
    { id: 'scene-3::madball-us', canonicalId: 'madball-us', sceneId: 'scene-3', label: 'Madball', type: 'artist' as const, group: 1 },
    { id: 'scene-3::sick-of-it-all-us', canonicalId: 'sick-of-it-all-us', sceneId: 'scene-3', label: 'Sick Of It All', type: 'artist' as const, group: 2 },
    { id: 'scene-3::agnostic-front-us', canonicalId: 'agnostic-front-us', sceneId: 'scene-3', label: 'Agnostic Front', type: 'artist' as const, group: 2 },
    { id: 'scene-3::snapcase-us', canonicalId: 'snapcase-us', sceneId: 'scene-3', label: 'Snapcase', type: 'artist' as const, group: 2 },
    { id: 'scene-3::earth-crisis-us', canonicalId: 'earth-crisis-us', sceneId: 'scene-3', label: 'Earth Crisis', type: 'artist' as const, group: 2 },
];

const InteractiveLegendConsoleDemo: React.FC = () => {
    const [activeEntities, setActiveEntities] = useState<Record<string, boolean>>({
        seed: true,
        recommended: true,
        label: true,
        genre: true,
        country: true,
        founded: true,
    });
    const [desktopExpanded, setDesktopExpanded] = useState(true);
    const [compactExpanded, setCompactExpanded] = useState(true);
    const [dimmedScenes, setDimmedScenes] = useState<string[]>([]);
    const [dimmedDups, setDimmedDups] = useState<string[]>(['scene-2']);

    const liveDemoDupState = useMemo(
        () => computeLiveSceneDuplicateState(DEMO_LEGEND_NODES, [], dimmedScenes, dimmedDups),
        [dimmedScenes, dimmedDups]
    );

    const toggleSceneDim = (sceneKey: string) => {
        setDimmedScenes(prev => {
            if (prev.includes(sceneKey)) return prev.filter(id => id !== sceneKey);
            if (prev.length >= DEMO_LEGEND_SCENES.length - 1) return prev;
            return [...prev, sceneKey];
        });
    };
    const toggleDupDim = (sceneKey: string) => {
        setDimmedDups(prev => {
            if (prev.includes(sceneKey)) return prev.filter(id => id !== sceneKey);
            if (dimmedScenes.includes(sceneKey)) return prev;
            if ((liveDemoDupState.activeDuplicateCounts[sceneKey] ?? 0) <= 0) return prev;
            return [...prev, sceneKey];
        });
    };

    const visibleScenesCount = DEMO_LEGEND_SCENES.length - dimmedScenes.length;

    return (
        <div className="space-y-8">
            <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                    <p className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Desktop Expandable Bar (h-8 Compound Pills)</p>
                    <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 rounded-full border border-primary/20">Interactive Demo</span>
                </div>
                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl flex justify-center overflow-x-auto print-preserve-surface">
                    <div className={LegendPillTokens.container}>
                        <div className={LegendPillTokens.row}>
                            {DEMO_LEGEND_ENTITY_ITEMS.map(item => (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setActiveEntities(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                                    className={`${LegendPillTokens.entityPillBase} ${
                                        activeEntities[item.key]
                                            ? LegendPillTokens.entityPillActive
                                            : LegendPillTokens.entityPillDimmed
                                    }`}
                                >
                                    <span
                                        className={`material-symbols-outlined ${item.sizeClass}`}
                                        style={{ color: item.color, fontVariationSettings: "'FILL' 1" }}
                                    >
                                        {item.icon}
                                    </span>
                                    <span className="whitespace-nowrap">{item.label}</span>
                                </button>
                            ))}
                            <button
                                type="button"
                                aria-expanded={desktopExpanded}
                                onClick={() => setDesktopExpanded(prev => !prev)}
                                className={`${LegendPillTokens.drawerToggleBase} ${
                                    desktopExpanded ? LegendPillTokens.drawerToggleExpanded : LegendPillTokens.drawerToggleIdle
                                }`}
                                title={desktopExpanded ? 'Hide scenes' : 'Show scenes'}
                            >
                                <span className={`material-symbols-outlined !text-[18px] transition-transform duration-200 ${desktopExpanded ? 'rotate-180' : ''}`}>
                                    expand_more
                                </span>
                            </button>
                        </div>
                        {desktopExpanded && (
                            <div className={`${LegendPillTokens.sceneList} justify-center`}>
                                {DEMO_LEGEND_SCENES.map(item => {
                                    const isDimmed = dimmedScenes.includes(item.sceneKey);
                                    return (
                                        <LegendCompoundPill
                                            key={item.sceneKey}
                                            sceneKey={item.sceneKey}
                                            displayName={item.displayName}
                                            duplicateCount={liveDemoDupState.displayDuplicateCounts[item.sceneKey] ?? 0}
                                            isSceneDimmed={isDimmed}
                                            isDuplicatesDimmed={dimmedDups.includes(item.sceneKey)}
                                            isLastVisibleScene={!isDimmed && visibleScenesCount <= 1}
                                            onToggleDimScene={toggleSceneDim}
                                            onToggleDimDuplicates={toggleDupDim}
                                        />
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="space-y-3">
                <p className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Compact / Mobile Drawer (Slimline Secondary More / Less)</p>
                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl flex justify-center print-preserve-surface">
                    <div className={LegendPillTokens.compactDrawer}>
                        <div className={LegendPillTokens.compactEntityGrid}>
                            {DEMO_LEGEND_ENTITY_ITEMS.map(item => (
                                <button
                                    key={item.key}
                                    type="button"
                                    onClick={() => setActiveEntities(prev => ({ ...prev, [item.key]: !prev[item.key] }))}
                                    className={`${LegendPillTokens.compactEntityItemBase} ${
                                        activeEntities[item.key]
                                            ? LegendPillTokens.compactEntityItemActive
                                            : LegendPillTokens.compactEntityItemDimmed
                                    }`}
                                >
                                    <span
                                        className={`material-symbols-outlined ${item.sizeClass} shrink-0`}
                                        style={{ color: item.color, fontVariationSettings: "'FILL' 1" }}
                                    >
                                        {item.icon}
                                    </span>
                                    <span className="truncate">{item.label}</span>
                                </button>
                            ))}
                        </div>
                        {compactExpanded && (
                            <div className={LegendPillTokens.compactSceneGrid}>
                                {DEMO_LEGEND_SCENES.map(item => {
                                    const isDimmed = dimmedScenes.includes(item.sceneKey);
                                    return (
                                        <LegendCompoundPill
                                            key={item.sceneKey}
                                            compact
                                            fullWidth
                                            sceneKey={item.sceneKey}
                                            displayName={item.displayName}
                                            duplicateCount={liveDemoDupState.displayDuplicateCounts[item.sceneKey] ?? 0}
                                            isSceneDimmed={isDimmed}
                                            isDuplicatesDimmed={dimmedDups.includes(item.sceneKey)}
                                            isLastVisibleScene={!isDimmed && visibleScenesCount <= 1}
                                            onToggleDimScene={toggleSceneDim}
                                            onToggleDimDuplicates={toggleDupDim}
                                        />
                                    );
                                })}
                            </div>
                        )}
                        <div className="mt-2">
                            <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                fullWidth
                                aria-expanded={compactExpanded}
                                onClick={() => setCompactExpanded(prev => !prev)}
                            >
                                {compactExpanded ? 'Less' : 'More'}
                            </Button>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export const StyleGuidePage: React.FC<StyleGuidePageProps> = ({ 
    onNavigate, 
    isActive, 
    onShowToast, 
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
    const [demoViewMode, setDemoViewMode] = useState<'grid' | 'list'>('grid');
    const [demoAdminToggle, setDemoAdminToggle] = useState(false);
    const [demoChatToggle, setDemoChatToggle] = useState<'instant' | 'live'>('instant');
    const [demoProfileActive, setDemoProfileActive] = useState(false);
    const [demoExpandedRow, setDemoExpandedRow] = useState<string | null>(null);
    const [demoMobileBannerExpanded, setDemoMobileBannerExpanded] = useState(false);
    const [demoMobileNavTab, setDemoMobileNavTab] = useState<'artists' | 'spiderweb' | 'details'>('spiderweb');
    const [selectedOnboardingStep, setSelectedOnboardingStep] = useState<string>('step1');
    const [demoGraphLinkActive, setDemoGraphLinkActive] = useState(false);
    const [demoBridgeLineActive, setDemoBridgeLineActive] = useState(false);
    const [demoInlineSearchEmpty, setDemoInlineSearchEmpty] = useState('');
    const [demoInlineSearchFilled, setDemoInlineSearchFilled] = useState('Spaced');
    const [demoMobileSearchQuery, setDemoMobileSearchQuery] = useState('');
    const [demoMobileSearchOpen, setDemoMobileSearchOpen] = useState(false);
    const [demoMobileActiveQuery, setDemoMobileActiveQuery] = useState('Fugazi');
    const [demoMobileActiveOpen, setDemoMobileActiveOpen] = useState(false);
    const [demoZineMenuOpen, setDemoZineMenuOpen] = useState(true);
    const [demoZineScope, setDemoZineScope] = useState<string>('all');
    const [demoZineType, setDemoZineType] = useState<ZineTypeFilter>('all');
    const [demoZineSort, setDemoZineSort] = useState<ZineSortBy>('default');
    const [demoSingleZineMenuOpen, setDemoSingleZineMenuOpen] = useState(false);
    const [demoSingleZineSort, setDemoSingleZineSort] = useState<ZineSortBy>('default');
    const [demoMobileZineMenuOpen, setDemoMobileZineMenuOpen] = useState(false);
    const [demoMobileZineScope, setDemoMobileZineScope] = useState<string>('all');
    const [demoCalloutDismissed, setDemoCalloutDismissed] = useState(false);
    const [demoMobileZineType, setDemoMobileZineType] = useState<ZineTypeFilter>('all');
    const [demoMobileZineSort, setDemoMobileZineSort] = useState<ZineSortBy>('default');
    const [demoPinSlot, setDemoPinSlot] = useState<number>(3);
    const [demoStickyNote, setDemoStickyNote] = useState<string>('Saw them open for SPACED, unreal live energy.');
    const [demoStickyNoteColor, setDemoStickyNoteColor] = useState<StickyNoteColorKey>('yellow');
    const [demoInlinePersonalNote, setDemoInlinePersonalNote] = useState<string>('My new favorite band');
    const [demoPinRemoved, setDemoPinRemoved] = useState<boolean>(false);

    const demoZineScenes: ZineSceneOption[] = useMemo(
        () => [
            { sceneKey: 'scene-1', label: 'NYCHC', count: 19 },
            { sceneKey: 'scene-2', label: 'Bridge Scene', count: 12 },
            { sceneKey: 'scene-3', label: 'Brit Indie', count: 17 },
        ],
        []
    );
    const demoZineOverlaps: ZineOverlapOption[] = useMemo(
        () => [
            { overlapKey: 'overlap:scene-1+scene-2', sceneKeys: ['scene-1', 'scene-2'], label: 'NYCHC & Bridge Scene', count: 3 },
            { overlapKey: 'overlap:scene-2+scene-3', sceneKeys: ['scene-2', 'scene-3'], label: 'Bridge Scene & Brit Indie', count: 3 },
        ],
        []
    );
    const getDemoTypeCounts = (scope: string): ZineTypeCounts => {
        if (scope === 'scene-1') return { all: 19, artists: 12, labels: 7 };
        if (scope === 'scene-2') return { all: 12, artists: 8, labels: 4 };
        if (scope === 'scene-3') return { all: 17, artists: 10, labels: 7 };
        if (scope === 'bridges:all') return { all: 6, artists: 4, labels: 2 };
        if (scope === 'overlap:scene-1+scene-2') return { all: 3, artists: 2, labels: 1 };
        if (scope === 'overlap:scene-2+scene-3') return { all: 3, artists: 2, labels: 1 };
        return { all: 54, artists: 34, labels: 20 };
    };
    const [demoCardMenuId, setDemoCardMenuId] = useState<string | null>(null);
    const [demoCrateCardMenuId, setDemoCrateCardMenuId] = useState<string | null>(null);
    const [demoRouteMenuOpen, setDemoRouteMenuOpen] = useState<boolean>(false);
    const [demoQaConnectionMenuOpen, setDemoQaConnectionMenuOpen] = useState<boolean>(false);
    const [demoRouteActiveStop, setDemoRouteActiveStop] = useState<1 | 2>(1);
    const [demoMobileJumpStop, setDemoMobileJumpStop] = useState<number>(1);
    const [demoCollapsedLeftStop, setDemoCollapsedLeftStop] = useState<number>(1);
    const [demoRouteAnchorsOpen, setDemoRouteAnchorsOpen] = useState<boolean>(true);
    const [demoFilterCountry, setDemoFilterCountry] = useState<string>('United Kingdom');
    const [demoSelectedCandidateId, setDemoSelectedCandidateId] = useState<string>('spaced-us-buffalo');
    const [demoVerifyEscapeOpen, setDemoVerifyEscapeOpen] = useState<boolean>(false);
    const [demoDocsActiveId, setDemoDocsActiveId] = useState<string>('docs-navigation');
    const [demoDocsSheetOpen, setDemoDocsSheetOpen] = useState<boolean>(false);
    const [demoTokenGateMode, setDemoTokenGateMode] = useState<'standard' | 'admin' | 'low'>('standard');
    const [demoTopUpQty, setDemoTopUpQty] = useState<number>(100);
    const [demoTopUpWaiver, setDemoTopUpWaiver] = useState<boolean>(false);
    const [demoRenameInput, setDemoRenameInput] = useState<string>('Baltimore Hardcore Roots');
    const [demoValidationMode, setDemoValidationMode] = useState<'verified' | 'escape' | 'collision' | 'unverified' | 'technical' | 'scope_updated' | 'cancel_guard'>('escape');
    const [demoFailureMode, setDemoFailureMode] = useState<'full' | 'partial' | 'coverage'>('full');
    const [demoCurationNotePhase, setDemoCurationNotePhase] = useState<'curating' | 'ready'>('curating');
    const [demoEscapeOrigin, setDemoEscapeOrigin] = useState<string>('');
    const [demoEscapeGenre, setDemoEscapeGenre] = useState<string>('');
    const containerRef = useRef<HTMLDivElement>(null);

    const demoDocsGroups: DocsNavGroup[] = useMemo(
        () => [
            {
                label: 'Foundations',
                items: [
                    { id: 'introduction', title: 'Introduction' },
                    { id: 'color-palette', title: 'Color Palette' },
                    { id: 'typography', title: 'Typography' },
                ],
            },
            {
                label: 'Components',
                items: [
                    { id: 'dialogs', title: 'Dialogs' },
                    { id: 'docs-navigation', title: 'Docs Navigation' },
                    { id: 'tables-lists', title: 'Tables & Lists' },
                ],
            },
            {
                label: 'Archived',
                items: [{ id: 'advertisement', title: 'Advertisement', badge: 'Inactive' }],
            },
        ],
        []
    );

    const demoDocsActiveTitle =
        demoDocsGroups
            .flatMap((g) => g.items)
            .find((item) => item.id === demoDocsActiveId)?.title || 'Docs Navigation';

    const sectionGroups: DocsNavGroup[] = useMemo(
        () => [
            {
                label: 'Foundations',
                items: [
                    { id: 'introduction', title: 'Introduction' },
                    { id: 'border-radius', title: 'Border Radius' },
                    { id: 'color-palette', title: 'Color Palette' },
                    { id: 'iconography', title: 'Iconography' },
                    { id: 'layout-spacing', title: 'Layout & Spacing' },
                    { id: 'logo', title: 'Logo' },
                    { id: 'tone-of-voice', title: 'Tone of Voice' },
                    { id: 'typography', title: 'Typography' },
                    { id: 'visuals', title: 'Visuals' },
                ],
            },
            {
                label: 'Components',
                items: [
                    { id: 'alerts-callouts', title: 'Alerts & Callouts' },
                    { id: 'badges-tags', title: 'Pills' },
                    { id: 'buttons', title: 'Buttons' },
                    { id: 'cards-crates', title: 'Cards & Crates' },
                    { id: 'contextual-indicators', title: 'Contextual Indicators' },
                    { id: 'dialogs', title: 'Dialogs' },
                    { id: 'docs-navigation', title: 'Docs Navigation' },
                    { id: 'dropdown-menus', title: 'Dropdown Menus' },
                    { id: 'form-controls', title: 'Form Controls' },
                    { id: 'inputs', title: 'Inputs' },
                    { id: 'links', title: 'Links' },
                    { id: 'loaders-status', title: 'Loaders & Status' },
                    { id: 'note-composer', title: 'Note Composer' },
                    { id: 'pagination', title: 'Pagination' },
                    { id: 'sliders', title: 'Sliders' },
                    { id: 'lists', title: 'Tables & Lists' },
                    { id: 'toasts', title: 'Toasts' },
                    { id: 'toggles', title: 'Toggles' },
                ],
            },
            {
                label: 'Workspace & Patterns',
                items: [
                    { id: 'artist-metadata', title: 'Artist Metadata' },
                    { id: 'bio-scannability', title: 'Bio Scannability' },
                    { id: 'spiderweb-controls', title: 'Connections Controls' },
                    { id: 'spiderweb-legends', title: 'Connections Legends' },
                    { id: 'deep-connections', title: 'Q&A' },
                    { id: 'discovery-filters', title: 'Discovery Filters' },
                    { id: 'error-messages', title: 'Error Messages' },
                    { id: 'graph-links-bridge-lines', title: 'Graph Links & Bridge Lines' },
                    { id: 'interactive-states', title: 'Interactive States' },
                    { id: 'mobile-navigation', title: 'Mobile Navigation Bar' },
                    { id: 'onboarding-flow', title: 'Onboarding Flow' },
                    { id: 'taste-compatibility', title: 'Gravity & Markers' },
                    { id: 'telemetry-blocks', title: 'Telemetry Blocks' },
                    { id: 'viewports', title: 'Viewports' },
                    { id: 'zine-photo-picker', title: 'Zine Photo Picker' },
                    { id: 'album-cover-switcher', title: 'Cover Art Switcher' },
                    { id: 'audio', title: 'Audio & Narration' },
                ],
            },
            {
                label: 'Archived',
                items: [
                    { id: 'advertisement', title: 'Advertisement', badge: 'Inactive' },
                ],
            },
        ],
        []
    );

    const sectionIds = useMemo(
        () => sectionGroups.flatMap((group) => group.items.map((item) => item.id)),
        [sectionGroups]
    );

    const { activeSectionId, scrollToSection } = useSectionScrollSpy({
        containerRef,
        sectionIds,
        isActive,
        syncHash: true,
    });

    const { handlePrint } = usePrintDocument({
        title: 'Design System',
        fallbackTitle: 'Design System',
    });

    const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, sectionId: string) => {
        e.preventDefault();
        scrollToSection(sectionId);
    };

    return (
        <DocsPageShell
            scrollContainerRef={containerRef}
            groups={sectionGroups}
            activeSectionId={activeSectionId}
            onSelectSection={(id) => scrollToSection(id)}
            sidebarWidthClassName="w-60"
            sidebarAriaLabel="Design System Sections"
            sheetTitle="Design System Sections"
            mainClassName="space-y-24"
            printMasthead={<PrintMasthead documentTitle="DESIGN SYSTEM" testId="design-print-masthead" />}
            header={
                <Header
                    user={user}
                    onLogoClick={onLogoClick}
                    onBack={onClose || onLogoClick}
                    view="subpage"
                    subpageTitle="Design System"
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
                <footer className="w-full p-8 text-zinc-400 text-sm z-10 relative bg-neutral-900 flex-shrink-0 border-t border-neutral-800 print:hidden">
                    <div className="container mx-auto text-center">
                        <ZceneLogo className="h-8 w-auto text-primary mx-auto mb-4" />
                        <p className="text-zinc-600">© 2027 Zcene Admin Console. Restricted access authorization design system.</p>
                    </div>
                </footer>
            }
        >

                    {/* ==================== FOUNDATIONS ==================== */}

                    <section id="introduction">
                        <div className="mb-10 border-b border-zinc-700 pb-8">
                            <div className="flex items-start justify-between gap-4 mb-4">
                                <h1 className={TypographyTokens.destinationTitle}>Design System</h1>
                                <SaveAsPdfButton
                                    onClick={handlePrint}
                                    testId="design-save-pdf-btn"
                                    title="Save Design System as PDF"
                                />
                            </div>
                            <p className="text-zinc-400 leading-relaxed max-w-3xl text-base">
                                This style guide documents the layout patterns, visual tokens, and UI components that form the Zcene experience. It is our unified language for blending retro underground authenticity with modern, softened architectural geometry and premium interaction.
                                <br /><br />
                                <strong className="text-zinc-300 font-medium">Governance Intent:</strong> This is the source of truth for all UI components, interaction patterns, and visual specs. Any proposed changes to layout, spacing, or component behavior must align with these specs to ensure consistency across the Zcene application.
                            </p>
                        </div>
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Introduction</h2>
                        <div className="space-y-8">
                            <div className="bg-zinc-900/50 border border-zinc-800 p-8 rounded-xl">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Zcene Design Philosophy: Neo-Retro Fusion</h3>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-4xl">
                                    The Zcene design system is built on a deliberate harmony between <strong>Nostalgic Audio Culture</strong> and <strong>Modern Fluid Architecture</strong>. 
                                    We embrace the textured depth, high-contrast borders, and technical data typography of early web subcultures while encasing the application in soft, rounded structural containers and fluid interactive feedback.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl space-y-4">
                                    <div className="flex items-center gap-3 text-white font-medium">
                                        <span className="material-symbols-outlined text-zinc-500">grid_view</span>
                                        Softened Retro Structure
                                    </div>
                                    <ul className="space-y-2 text-sm text-zinc-400 list-disc pl-5">
                                        <li><strong>Curved Envelopes:</strong> Primary layout panels, modals, and structural containers use a standardized 16px radius (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">rounded-2xl</code>), softening the application's silhouette.</li>
                                        <li><strong>Architectural Grids:</strong> Defined borders and visible panels structure the workspace with purpose and clarity.</li>
                                        <li><strong>Monospace Metadata:</strong> Technical metadata, taxonomy tags, and coordinate telemetry preserve authentic audio cataloging heritage.</li>
                                    </ul>
                                </div>
                                <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl space-y-4">
                                    <div className="flex items-center gap-3 text-white font-medium">
                                        <span className="material-symbols-outlined text-primary">touch_app</span>
                                        Modern Premium Interaction
                                    </div>
                                    <ul className="space-y-2 text-sm text-zinc-400 list-disc pl-5">
                                        <li><strong>Concentric Hierarchy:</strong> Clickable components and inner controls scale smoothly from 8px inner frames to 12px buttons (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">rounded-xl</code>) and fluid pills.</li>
                                        <li><strong>Fluid Typography:</strong> Editorial music biographies and narrative context scale responsively using dynamic type rules.</li>
                                        <li><strong>Atmospheric Depth:</strong> Subtle backdrop blurs, rich textured fills, and luminous glows establish sophisticated spatial hierarchy.</li>
                                    </ul>
                                </div>
                            </div>

                            <div className="p-8 border border-primary/20 bg-primary/5 rounded-xl">
                                <h4 className="text-sm font-semibold text-primary uppercase tracking-widest mb-4">Concentric Radius Hierarchy</h4>
                                <p className="text-sm text-zinc-300 leading-relaxed">
                                    In Zcene, <strong>Border Radius establishes spatial and concentric depth rather than a rigid structural-versus-interactive binary</strong>. 
                                    Large structural containers, dialogs, and primary layout panels adopt generous rounded geometry (16px / <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">rounded-2xl</code>) to ground the interface in a soft, premium frame. 
                                    Nested within, interactive components (buttons, search inputs, filters) utilize tailored inner radii (12px / <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">rounded-xl</code> down to 8px / <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">rounded-lg</code>) to establish natural concentric harmony, inviting tactile engagement against atmospheric retro textures and monospace data.
                                </p>
                            </div>

                            <div className="p-8 border border-zinc-700 bg-zinc-900/30 rounded-xl mt-8">
                                <h4 className="text-sm font-semibold text-zinc-300 uppercase tracking-widest mb-4">The Depth Hierarchy Matrix</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed space-y-4">
                                    <span className="block mb-2">To preserve tactile depth, Zcene enforces a strict <strong>Void vs. Surface</strong> logic:</span>
                                    <span className="block mb-2"><strong className="text-white">The Void (bg-black / bg-zinc-950):</strong> Reserved strictly for recessed areas designed to receive input (Search bars, Add Artist fields) or elements that should recede visually (inactive/spent states).</span>
                                    <span className="block"><strong className="text-white">The Surface (bg-zinc-900):</strong> Reserved for elevated interactive components (Secondary Buttons, Nav Utilities, Available AI Chips, Dropdowns). Surfaces must visibly sit above the void.</span>
                                </p>
                            </div>
                        </div>
                    </section>

                    <section id="border-radius">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Border Radius & Structural Geometry</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene uses a balanced, 3-tier concentric border radius system (plus <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">rounded-full</code> for pills, avatars, and swatches) that pairs modern softened geometry with raw retro audio texture and monospace telemetry.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                <div className={`p-6 bg-zinc-900 border ${SurfaceBorderTokens.structuralDivider} rounded-2xl flex flex-col gap-4`}>
                                    <div className="h-16 w-16 bg-primary rounded-2xl flex items-center justify-center text-brand-black font-semibold">16px</div>
                                    <div>
                                        <h4 className="text-sm font-semibold text-white uppercase tracking-widest">Structural (rounded-2xl)</h4>
                                        <p className="text-xs text-zinc-500 mt-1">Used for all <strong>Primary Layout Panels</strong> (Roots, Connections, Deep Cuts), <strong>Dialog Windows</strong>, <strong>DataTable Frames</strong>, <strong>Telemetry Cards</strong>, and <strong>Crates Project Cards</strong> (16px card + 12px <code className="text-[10px] text-primary">p-3</code> crate bezel = 28px concentric crate paired with 12px <code className="text-[10px] text-primary">rounded-t-xl</code> genre tabs).</p>
                                        <ul className="text-[10px] text-zinc-600 mt-2 space-y-1 list-disc pl-3 uppercase tracking-wider font-semibold">
                                            <li>Three main layout panel wrappers</li>
                                            <li>Modal and dialog window containers</li>
                                            <li>Crates project grid cards (16px)</li>
                                            <li>DataTable &amp; telemetry cards</li>
                                        </ul>
                                    </div>
                                </div>
                                <div className={`p-6 bg-zinc-900 border ${SurfaceBorderTokens.structuralDivider} rounded-2xl flex flex-col gap-4`}>
                                    <div className="h-16 w-16 bg-primary rounded-xl flex items-center justify-center text-brand-black font-semibold">12px</div>
                                    <div>
                                        <h4 className="text-sm font-semibold text-white uppercase tracking-widest">Tactile Interactive (rounded-xl)</h4>
                                        <p className="text-xs text-zinc-500 mt-1">Used for <strong>Clickable Controls</strong> (buttons, inputs, search fields, toggles). Creates concentric visual harmony inside parent containers.</p>
                                        <ul className="text-[10px] text-zinc-600 mt-2 space-y-1 list-disc pl-3 uppercase tracking-wider font-semibold">
                                            <li>Primary and secondary action buttons</li>
                                            <li>Search inputs and form controls</li>
                                            <li>Canvas floating toolbars &amp; ribbon</li>
                                            <li>Dropdown menus, tooltips &amp; Deep Cuts section frames</li>
                                        </ul>
                                    </div>
                                </div>
                                <div className={`p-6 bg-zinc-900 border ${SurfaceBorderTokens.structuralDivider} rounded-2xl flex flex-col gap-4`}>
                                    <div className="h-16 w-16 bg-primary rounded-lg flex items-center justify-center text-brand-black font-semibold">6px / 8px</div>
                                    <div>
                                        <h4 className="text-sm font-semibold text-white uppercase tracking-widest">Concentric Inner (6px / 8px)</h4>
                                        <p className="text-xs text-zinc-500 mt-1">Used for custom <strong>Nested Controls</strong> (inner button frames, sliding badges, and item selection indicators) to maintain optical concentric rhythm.</p>
                                        <ul className="text-[10px] text-zinc-600 mt-2 space-y-1 list-disc pl-3 uppercase tracking-wider font-semibold">
                                            <li>ViewToggle inner button frames (8px)</li>
                                            <li>Sliding active status badges (6px)</li>
                                            <li>List item hover states (8px)</li>
                                            <li>Status counters &amp; micro badges</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            <div className="p-6 sm:p-8 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-5 zcene-print-keep" data-testid="design-system-concentric-shells">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Derived Concentric Shells (Outer = Inner + Padding)</h3>
                                    <code className="text-[11px] font-mono text-primary bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800">R_outer = R_inner + Padding</code>
                                </div>
                                <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                    When a padded control tray wraps inner buttons or cards, derive the outer shell radius from the inner corner radius plus the tray padding so both curves stay optically parallel without pinching. Inside <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-2xl</code> (16px) modals, apply the modal ceiling rule: keep nested frames at or below 16px (for example, verification cards follow <strong>16px Dialog → 12px Card → 8px Inner Row / Compact Callout</strong> via <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-2xl → rounded-xl → rounded-lg</code>) rather than inflating a child frame beyond its parent dialog.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="text-xs font-mono font-semibold text-primary">12px = 8px + 4px</span>
                                        <p className="text-xs font-medium text-white">Mobile Nav &amp; ViewToggle</p>
                                        <p className="text-[11px] text-zinc-400"><code>rounded-xl</code> shell with <code>p-1</code> wrapping <code>rounded-lg</code> tabs.</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="text-xs font-mono font-semibold text-primary">16px = 8px + 8px</span>
                                        <p className="text-xs font-medium text-white">PinSlotPopover &amp; Low-Balance Box</p>
                                        <p className="text-[11px] text-zinc-400"><code>rounded-2xl</code> shell with <code>p-2</code> / <code>p-3</code> wrapping <code>rounded-lg</code> controls.</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="text-xs font-mono font-semibold text-primary">20px = 12px + 8px</span>
                                        <p className="text-xs font-medium text-white">Connections Legend Bar &amp; Drawer</p>
                                        <p className="text-[11px] text-zinc-400"><code>rounded-[20px]</code> shell with <code>p-2</code> wrapping governed <code>rounded-xl</code> chips.</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="text-xs font-mono font-semibold text-primary">28px = 16px + 12px</span>
                                        <p className="text-xs font-medium text-white">Crates Shell &amp; Dropzone</p>
                                        <p className="text-[11px] text-zinc-400"><code>rounded-[28px]</code> crate with <code>p-3</code> framing <code>rounded-2xl</code> project cards.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="color-palette">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Color Palette</h2>
                        <div className="space-y-16">
                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Primary & Brand</h3>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                                    <ColorSwatch name="Primary" hex="#F6E468" className="bg-primary" />
                                    <ColorSwatch name="Scene Accent" hex="var(--scene-accent)" style={{ backgroundColor: 'var(--scene-accent, #F6E468)' }} description="Dynamic context-aware color driven by image extraction. Strictly restricted to ambient atmospheric glows behind artwork. Functional UI controls remain yellow." />
                                    <ColorSwatch name="White" hex="#FFFFFF" className="bg-white" />
                                    <ColorSwatch name="Brand Black" hex="#111113" className="bg-brand-black" />
                                </div>
                            </div>
                            
                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Backgrounds</h3>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                                    <ColorSwatch name="Dark" hex="#111113" className="bg-background-dark" />
                                    <ColorSwatch name="Light" hex="#f6f6f8" className="bg-background-light" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>UI & Text</h3>
                                <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
                                    <ColorSwatch name="Recessed Surface" hex="#09090b" className="bg-zinc-950" />
                                    <ColorSwatch name="UI Background" hex="#18181b" className="bg-zinc-900" />
                                    <ColorSwatch name="UI Border" hex="#52525b" className="bg-zinc-600" />
                                    <ColorSwatch name="Console Partition" hex="#1f1f22" className="bg-zinc-850" />
                                    <ColorSwatch name="Light Text" hex="#e4e4e7" className="bg-zinc-200" />
                                    <ColorSwatch name="Subtle Light" hex="#a1a1aa" className="bg-zinc-400" />
                                    <ColorSwatch name="Dark Text" hex="#27272a" className="bg-zinc-800" />
                                    <ColorSwatch name="Subtle Dark" hex="#52525b" className="bg-zinc-600" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>States & Accents</h3>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
                                    <ColorSwatch name="Error" hex="#ef4444" className="bg-red-500" />
                                    <ColorSwatch name="Library Tag" hex="#0ea5e9" className="bg-sky-500" />
                                    <ColorSwatch name="Discovery Node" hex="#a855f7" className="bg-purple-500" />
                                    <ColorSwatch name="Root Artist Node" hex="#10b981" className="bg-emerald-500" />
                                    <ColorSwatch name="Warning / Unsaved State Orange" hex="#f97316" className="bg-[#f97316]" style={{ backgroundColor: '#f97316' }} description="Indicates guest status, unsaved shared view workspaces, or critical session warnings." />
                                </div>
                            </div>

                            <div>
                                <div className="mb-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Zcene Categorical Palette</h3>
                                    <p className="text-sm text-zinc-400 mt-2 leading-relaxed max-w-2xl">
                                        These vibrant "Markers" colors are the universal source of truth for all sequential UI mappings. Paired dark-mode and white-paper print ink tokens live in <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">shared/markerInkTokens.ts</code> so hand-drawn editorial annotations, Crates, and D3 Connections nodes stay legible on both dark screens and white PDF exports.
                                    </p>
                                </div>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-6">
                                    <ColorSwatch name="Purple" hex="#A855F7" className="bg-purple-500" />
                                    <ColorSwatch name="Teal" hex="#2DD4BF" className="bg-teal-400" />
                                    <ColorSwatch name="Electric Sky" hex="#38BDF8" className="bg-sky-400" />
                                    <ColorSwatch name="Vivid Indigo" hex="#6366F1" className="bg-indigo-500" />
                                    <ColorSwatch name="Pink" hex="#EC4899" className="bg-pink-500" />
                                    <ColorSwatch name="Electric Orange" hex="#f97316" className="bg-orange-500" />
                                </div>
                            </div>

                            <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-4 print-preserve-surface">
                                <div className="flex items-center gap-2">
                                    <span className="w-2 h-2 rounded-full bg-primary" />
                                    <h3 className="text-sm font-semibold text-white uppercase tracking-widest">Yellow Accent (#F6E468) Restraint &amp; Usage Contract</h3>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-zinc-400 leading-relaxed">
                                    <div className="space-y-1.5">
                                        <p className="text-zinc-200 font-semibold">Strong Yellow Outlines</p>
                                        <p>Strictly reserved for active form inputs (<code className="text-primary font-mono">focus:ring-primary</code>), active graph nodes &amp; 1st-degree/cross-scene edges (<code className="text-primary font-mono">#F6E468</code>), and explicit <code className="text-primary font-mono">variant=&quot;accent&quot;</code> mode toggles.</p>
                                    </div>
                                    <div className="space-y-1.5">
                                        <p className="text-zinc-200 font-semibold">Subtle Focus Indicators</p>
                                        <p>Borderless rail toggles stay flat (<code className="text-primary font-mono">bg-transparent text-primary</code>, revealing <code className="text-zinc-300 font-mono">bg-zinc-800</code> on hover only). Quiet yellow tints (<code className="text-primary font-mono">bg-primary/15 text-primary</code>) are reserved for the camera-focused multi-scene stop badge in <strong>ROOTS</strong> and <code className="text-primary font-mono">Pill tone=&quot;primary&quot;</code> metadata chips.</p>
                                    </div>
                                    <div className="space-y-1.5">
                                        <p className="text-zinc-200 font-semibold">Calm Neutral Containers</p>
                                        <p><strong>ROOTS</strong> scene cards never wear full-card <code className="text-zinc-300 font-mono">border-primary</code> outlines in either creation or post-curation modes. Crates <code className="text-zinc-300 font-mono">&lt;DashboardProjectCard /&gt;</code>, idle <code className="text-zinc-300 font-mono">&lt;CreateProjectCard /&gt;</code> tiles, and the header Token Balance button (<code className="text-zinc-300 font-mono">bg-zinc-900 border-zinc-700</code> matching <code className="text-zinc-300 font-mono">My Stack</code> and <code className="text-zinc-300 font-mono">Markers</code> via <code className="text-zinc-300 font-mono">SurfaceBorderTokens.interactiveChrome</code>) likewise stay calm neutral, reserving yellow strictly for <code className="text-primary font-mono">&lt;ZceneTokenIcon /&gt;</code> inside, keyboard <code className="text-primary font-mono">focus-visible</code> indicators, and active curation lock status.</p>
                                    </div>
                                </div>
                            </div>

                            <div
                                data-testid="design-system-surface-border-contract"
                                className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-5 print-preserve-surface zcene-print-keep"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-sm font-semibold text-white uppercase tracking-widest">3-Tier Surface &amp; Border Contract</h3>
                                    <code className="text-[11px] font-mono text-primary bg-zinc-900 px-2 py-0.5 rounded border border-zinc-800">SurfaceBorderTokens</code>
                                </div>
                                <p className="text-xs text-zinc-400 leading-relaxed max-w-3xl">
                                    Single source of truth exported from <code className="text-zinc-300 font-mono">components/ui/surfaceTokens.ts</code> and re-exported by <code className="text-zinc-300 font-mono">Primitives.tsx</code> and <code className="text-zinc-300 font-mono">DesignSystem.tsx</code>. Opaque borders stop background grain bleed over textured shells.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Tier 1: Interactive Chrome</p>
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className={`h-9 inline-flex items-center justify-center rounded-xl text-zinc-200 px-2.5 gap-1.5 text-xs font-mono font-semibold ${SurfaceBorderTokens.interactiveChrome}`}>
                                                <ZceneTokenIcon className="w-[18px] h-[18px] text-primary shrink-0" />
                                                149
                                            </span>
                                            <span className={`h-9 inline-flex items-center justify-center rounded-xl text-zinc-400 pl-2.5 pr-3.5 gap-2 text-xs font-medium ${SurfaceBorderTokens.interactiveChrome}`}>
                                                <StackIcon className="!text-[18px]" />
                                                My Stack
                                            </span>
                                            <span className={`w-9 h-9 inline-flex items-center justify-center rounded-full text-xs font-medium text-zinc-100 ${SurfaceBorderTokens.interactiveChrome}`}>
                                                SL
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-mono text-zinc-500 break-words">bg-zinc-900 border-zinc-700 hover:bg-zinc-800 hover:border-zinc-600</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Tier 2: Recessed Input &amp; Well</p>
                                        <div className="flex items-center gap-2">
                                            <span className={`h-9 flex-1 min-w-0 inline-flex items-center rounded-xl px-3 text-xs text-zinc-500 ${SurfaceBorderTokens.recessedInput}`}>
                                                Search Zcenes...
                                            </span>
                                            <span className={`h-9 w-[54px] shrink-0 inline-flex items-center justify-center rounded-xl p-0.5 ${SurfaceBorderTokens.recessedWell}`}>
                                                <span className="h-full w-1/2 rounded-[9px] bg-zinc-800" />
                                                <span className="h-full w-1/2" />
                                            </span>
                                        </div>
                                        <p className="text-[11px] font-mono text-zinc-500 break-words">bg-zinc-950 border-zinc-700 (inputs add focus:ring-primary)</p>
                                    </div>
                                    <div className="p-4 rounded-xl bg-zinc-900/40 border border-zinc-800 space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Tier 3: Dividers &amp; Hairlines</p>
                                        <div className="space-y-3 py-1">
                                            <div className={`border-t ${SurfaceBorderTokens.structuralDivider} pt-2 text-[11px] font-mono text-zinc-400`}>
                                                Structural &amp; Menu Divider
                                            </div>
                                            <HairlineRow
                                                className="text-[11px] font-mono text-zinc-400"
                                                items={[<span key="a">SCENE</span>, <span key="b">ZINE</span>, <span key="c">ZCENE</span>]}
                                            />
                                        </div>
                                        <p className="text-[11px] font-mono text-zinc-500 break-words">border-zinc-800 structural | border-zinc-700/80 inline hairline</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="iconography">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Iconography</h2>
                        
                        <div className="space-y-16">
                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Icon Size Scale</h3>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
                                    Zcene uses two standardized icon sizes to ensure visual clarity and consistent touch targets across the interface. Standard UI icons are optimized at <strong>18px</strong> for a refined, modern aesthetic.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mt-8">
                                    <IconDisplay icon={<span className="material-symbols-outlined !text-[14px]">check_circle</span>} name="Metadata & Inline" pxSize="14px" description="Used for compact inline badges, Library selection checks, and quiet metadata cues." implementation="!text-[14px]" overrideIconClass="!text-[14px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">left_panel_open</span>} name="Standard UI" pxSize="18px" description="Primary interactive controls, sidebar toggles, and toolbar actions." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<InstagramIcon />} name="Interactive Social" pxSize="18px" description="Custom SVG platform links matched to our 18px stroke weight." implementation="w-4.5 h-4.5" overrideIconClass="!text-[18px]" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Navigation, Panels &amp; Canvas Controls</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <IconDisplay icon={<ArrowLeft size={18} strokeWidth={2} />} name="Back (Header)" pxSize="18px" description="Canonical top-left header navigation on Projects and Subpages, routing deterministically back to the prior workspace, Crates, or Landing." implementation="<BackButton /> (<ArrowLeft size={18} strokeWidth={2} />)" overrideIconClass="" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">left_panel_open</span>} name="Left Panel Open" pxSize="18px" description="Structural sidebar toggle: expands Left Roots Panel." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">left_panel_close</span>} name="Left Panel Close" pxSize="18px" description="Structural sidebar toggle: collapses Left Roots Panel." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">right_panel_open</span>} name="Right Panel Open" pxSize="18px" description="Structural sidebar toggle: expands Right Deep Cuts Panel." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">right_panel_close</span>} name="Right Panel Close" pxSize="18px" description="Structural sidebar toggle: collapses Right Deep Cuts Panel." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">close</span>} name="Close / Dismiss" pxSize="18px" description="Closes modals, exits Zine overlay, clears search, or dismisses cards." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">center_focus_strong</span>} name="Center Focus" pxSize="18px" description="Resets graph zoom and centers the Connections canvas." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">add</span>} name="Zoom In / Create" pxSize="18px" description="Increases graph magnification or creates a new Zcene / scene." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">remove</span>} name="Zoom Out" pxSize="18px" description="Decreases graph magnification on the Connections canvas." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">visibility_off</span>} name="Dim Scene" pxSize="18px" description="Ephemerally dims a scene cluster on the canvas without mutating saved data." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">join_inner</span>} name="Dim Duplicate Artists" pxSize="18px" description="Ephemerally dims duplicate artists (and orphaned metadata) inside a multi-scene cluster or marks a Bridge Scene." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">visibility</span>} name="Restore / Inspect" pxSize="18px" description="Restores a dimmed scene or opens Admin read-only wallet inspection." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">arrow_upward</span>} name="Scene Move Up" pxSize="18px" description="Reorders a curated Scene card one stop earlier (left on canvas) in ROOTS." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">arrow_downward</span>} name="Scene Move Down" pxSize="18px" description="Reorders a curated Scene card one stop later (right on canvas) in ROOTS." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">filter_list</span>} name="Legend / Filter Toggle" pxSize="18px" description="Opens mobile Connections legend and discovery filter controls." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">grid_view</span>} name="Grid View" pxSize="18px" description="Switches Crates & Trash project lists to artwork Card View." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">list</span>} name="List View" pxSize="18px" description="Switches Crates & Trash to 9-col Table (desktop) or Compact List Cards (mobile)." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">schedule</span>} name="Sort by Recent" pxSize="18px" description="Orders Zcenes and library items by most recently updated." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">sort_by_alpha</span>} name="Sort Alphabetically" pxSize="18px" description="Orders Zcenes and library items alphabetically (A–Z)." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">sort</span>} name="Sort Crates Menu" pxSize="20px" description="Borderless Material sort trigger next to Your Crates opening the Most recent / A-Z sort dropdown." implementation="!text-[20px]" overrideIconClass="!text-[20px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">more_vert</span>} name="Overflow Actions" pxSize="18px" description="Opens contextual menus on project cards, table rows, scene pills, and mobile header." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Zine, Editorial &amp; Audio Actions</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <IconDisplay icon={<span className="material-symbols-outlined">auto_stories</span>} name="Open Zine" pxSize="18px" description="Opens the full-screen Magazine View / Zine editorial layout from Deep Cuts." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">picture_as_pdf</span>} name="Save as PDF" pxSize="18px" description="Triggers print-clean Zine PDF export from the Zine sticky toolbar." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">edit_square</span>} name="Zine Edit Mode" pxSize="18px" description="Toggles Zine editorial mode for headlines, Personal Notes, and photo slots." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">edit</span>} name="Rename" pxSize="18px" description="Renames projects and scenes inline across the workspace and Crates." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<Plus size={18} strokeWidth={2.25} />} name="Add Note" pxSize="18px" description="Empty-state Zine Edit button pairing a single Plus icon with Add Note (no double note-plus glyph)." implementation="&lt;Plus size={18} /&gt;" overrideIconClass="" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">edit</span>} name="Edit Note" pxSize="18px" description="Saved-state Zine Edit button matching Edit Title (pencil + Edit Note); opens Note Composer where the far-left borderless trash icon removes the note." implementation="!text-[14px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">sticky_note_2</span>} name="Deep Cut Sticky Note" pxSize="18px" description="Per-card sleeve note on Artist and Label cards, placed between Marker and Pin. Uses Bordered Variant Selected Toggle Status (SurfaceBorderTokens.cardActionSelected: bg-zinc-900 border-zinc-700 text-primary) when populated, matching active Pin with zero yellow fill/border halo. Opens StickyNotePopover powered by PersonalNoteComposer (variant='compact', voice dictation) and prints as a top-right warm-yellow rounded sticky-note box beside the card title in Save as PDF." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">add_photo_alternate</span>} name="Add Editorial Image" pxSize="18px" description="Attaches a curated https:// editorial photo above a Zine text block." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<Pin size={18} />} name="Pin Deep Cut" pxSize="18px" description="Pins a Deep Cut card to the top of the workspace details stack." implementation="&lt;Pin size={18} /&gt;" overrideIconClass="" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">play_circle</span>} name="Audio Preview" pxSize="18px" description="Plays zero-token 30-second track previews lazily on tap via the singleton GlobalAudioController with 4-way live synchronization across Map Snippet thumbnails, Deep Cuts Hero artwork, matching Selected Works rows, and the unified Floating Audio Pill (z-[1060], print:hidden). Strict mutual exclusion pauses Zine narration with a resume bookmark; outbound YouTube/Bandcamp links pause playback with the pill open for resume; playback stops on clip end, dismiss, beforeprint, or Save as PDF." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">headphones</span>} name="Zine Narration" pxSize="18px" description="On-demand per-chapter editorial narration using Google Cloud Text-to-Speech Chirp 3: HD (en-US-Chirp3-HD-Charon) with content-hashed Firebase Storage caching (0T user cost). Triggered from quiet inline rounded-xl per-chapter Listen buttons beside each Zine section dateline; narrates strictly the curated essay body, skipping Personal Notes and custom titles." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<MicIcon />} name="Speech-to-Text" pxSize="18px" description="Starts continuous voice dictation in Q&A Deep Web & Personal Note." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined" style={{ fontVariationSettings: "'FILL' 1" }}>stop</span>} name="Stop Dictation" pxSize="18px" description="Stops active continuous dictation recording (paired with Mic)." implementation="!text-[18px] FILL 1" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">arrow_upward</span>} name="Submit Query" pxSize="18px" description="Sends text prompts inside Q&A Deep Web chat." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">refresh</span>} name="Re-run / Refresh" pxSize="18px" description="Re-runs curation with adjusted discovery filters." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">content_copy</span>} name="Copy / Duplicate" pxSize="18px" description="Duplicates a Zcene or copies artist/album names to clipboard." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Library, Stack &amp; Project Lifecycle</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <IconDisplay icon={<StackIcon className="!text-[18px]" />} name="My Stack (layers)" pxSize="18px" description="Opens the user's saved artists & labels discovery stack." implementation="&lt;StackIcon className=&quot;!text-[18px]&quot; /&gt;" overrideIconClass="" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">archive</span>} name="Archive from Stack" pxSize="18px" description="Moves an active My Stack item into permanent Stack Archive provenance." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<LibraryIcon className="!text-[18px]" />} name="Music Library (queue_music)" pxSize="18px" description="Opens the user's imported personal music library in ROOTS." implementation="&lt;LibraryIcon className=&quot;!text-[18px]&quot; /&gt;" overrideIconClass="" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">upload</span>} name="Import Library" pxSize="18px" description="Initiates a local music library JSON/CSV file import." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">search</span>} name="Search" pxSize="18px" description="Standard leading icon and mobile takeover trigger for ToolbarSearch." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">auto_delete</span>} name="30-Day Trash" pxSize="18px" description="30-day Trash empty-state marker for trashed Zcenes eligible for 0T restoration." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">restore</span>} name="Restore (0T)" pxSize="18px" description="Restores a trashed Zcene or archived Stack item at zero token cost." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">delete</span>} name="Move to Trash" pxSize="18px" description="Soft-deletes a Zcene into the 30-day Trash retention window." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">delete_forever</span>} name="Delete Forever" pxSize="18px" description="Permanently deletes a trashed Zcene or removes an archived discovery." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Token Economy, Verification &amp; Auth</h3>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <IconDisplay icon={<ZceneTokenIcon className="w-5 h-5 text-primary" />} name="Zcene Token (Z-Coin)" pxSize="18px" description="Bespoke 24x24 inline SVG Z-coin (<ZceneTokenIcon /> / <TokenIcon />) marking header wallet balance, Top-Up actions, token gates, and prepaid token docs." implementation="&lt;ZceneTokenIcon /&gt;" overrideIconClass="" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">account_balance_wallet</span>} name="Low-Balance Gate" pxSize="18px" description="Displayed in TokenConfirmationDialog when wallet balance is insufficient." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">checklist</span>} name="Confirm Your Artists" pxSize="18px" description="Header icon for ConsolidatedValidationModal pre-flight verification." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">monitoring</span>} name="Discovery Ledger" pxSize="18px" description="Navigates to Token Activity, Stack Archive, and Admin Control Room." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">redeem</span>} name="Admin Token Grant" pxSize="18px" description="Marks atomic goodwill/support token credit grants in Admin Analytics." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<HelpIcon />} name="Help / Escape Hatch" pxSize="18px" description="Triggers contextual help and 'Not this artist?' origin verification." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">stylus_highlighter</span>} name="Markers (stylus_highlighter)" pxSize="18px" description="Represents saved Markers, header quick-access trigger, and adding artist attributes to Markers." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<VisibilityIcon className="w-[18px] h-[18px]" />} name="Show Password" pxSize="18px" description="Toggles password fields to visible inside authentication gates." implementation="&lt;VisibilityIcon className=&quot;w-[18px] h-[18px]&quot; /&gt;" overrideIconClass="" />
                                    <IconDisplay icon={<VisibilityOffIcon className="w-[18px] h-[18px]" />} name="Hide Password" pxSize="18px" description="Paired with Show Password when the field is currently revealed." implementation="&lt;VisibilityOffIcon className=&quot;w-[18px] h-[18px]&quot; /&gt;" overrideIconClass="" />
                                </div>
                            </div>

                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Sharing &amp; Platform Integrations</h3>
                                <p className="text-base text-zinc-400 leading-relaxed max-w-3xl mb-8">
                                    For third-party integrations where native Material symbols are insufficient, we utilize custom SVG components matched strictly to our <strong>18px</strong> Standard UI scale.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                                    <IconDisplay icon={<span className="material-symbols-outlined">share</span>} name="Social Share" pxSize="18px" description="Triggers the native share sheet or copies a 0T guest share link." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">check</span>} name="Confirmation Check" pxSize="18px" description="Replaces share/copy icons after success and marks selected options." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<span className="material-symbols-outlined">public</span>} name="Official Website" pxSize="18px" description="Links external artist domains and regional origin metadata." implementation="!text-[18px]" overrideIconClass="!text-[18px]" />
                                    <IconDisplay icon={<InstagramIcon />} name="Instagram" pxSize="18px" description="Social link used in page footers and official merch inquiries." implementation="w-4.5 h-4.5" overrideIconClass="!text-[18px]" />
                                    <IconDisplay 
                                        icon={<BandcampIcon className="w-[18px] h-[18px]" />} 
                                        name="BandcampIcon" 
                                        pxSize="18px" 
                                        description="Custom SVG integration used in Artist Catalogs to link external artist stores." 
                                        implementation="<BandcampIcon className='w-[18px] h-[18px]' />" 
                                        overrideIconClass="" 
                                    />
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="layout-spacing">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Layout & Spacing</h2>
                        
                        <div className="space-y-12">
                            <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
                                Zcene enforces a <strong className="text-white">Two-Tier Spatial Contract</strong> defined in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">LayoutSizes</code>: a fluid <strong className="text-white">App Shell Rail</strong> for chrome and workspaces, paired with <strong className="text-white">Centered Editorial &amp; Subpage Containers</strong> for reading, tables, and documentation.
                            </p>

                            {/* Two-Tier Spatial Contract Rules */}
                            <div className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary`}>Two-Tier Spatial Contract &amp; Gutter Guidelines</h3>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-base font-semibold text-white">Tier 1: App Shell Rail &amp; Workspace Frame</h4>
                                            <span className="px-2.5 py-1 text-[10px] font-mono uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 rounded-full">Fluid 16px Rail</span>
                                        </div>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Landing Header (<code className="text-zinc-300">HomePage</code>), Global <code className="text-zinc-300">Header</code> (<code className="text-zinc-300">h-16</code>), <code className="text-zinc-300">/crates</code> (Grid &amp; List), Desktop Workspace (<code className="text-zinc-300">GraphPage</code>), and the decoupled Zine sticky toolbar + floating <code className="text-zinc-300">Close</code>/<code className="text-zinc-300">Top</code> portal lock to a fluid 16px edge rail so logos, toolbars, panels, and avatars stay optically aligned across every transition.
                                        </p>
                                        <div className="p-3 bg-zinc-900 rounded-lg border border-zinc-800 font-mono text-xs text-emerald-300 overflow-x-auto space-y-1">
                                            <div>LayoutSizes.shellRailX = &quot;{LayoutSizes.shellRailX}&quot;</div>
                                            <div>LayoutSizes.workspaceFrame = &quot;{LayoutSizes.workspaceFrame}&quot;</div>
                                            <div>LayoutSizes.cratesMainPadding = &quot;{LayoutSizes.cratesMainPadding}&quot;</div>
                                            <div>LayoutSizes.cratesHeadingStack = &quot;{LayoutSizes.cratesHeadingStack}&quot;</div>
                                            <div>LayoutSizes.cratesGridTopClearance = &quot;{LayoutSizes.cratesGridTopClearance}&quot;</div>
                                        </div>
                                        <ul className="text-xs text-zinc-400 space-y-1.5 list-disc list-outside pl-4">
                                            <li><strong className="text-zinc-200">Equal Bento Frame:</strong> Left, right, bottom, and internal gutters between <code className="text-zinc-300">Roots</code>, <code className="text-zinc-300">Connections</code>, and <code className="text-zinc-300">Deep Cuts</code> are all 16px (<code className="text-zinc-300">px-4 pb-4 gap-4</code>), matching <code className="text-zinc-300">rounded-2xl</code> corners.</li>
                                            <li><strong className="text-zinc-200">Crates Two-Band Rhythm:</strong> Sticky <code className="text-zinc-300">&lt;Header view=&quot;dashboard&quot; /&gt;</code> hosts desktop <code className="text-zinc-300">Search Zcenes...</code> and Grid/List beside global nav with calm neutral chrome (on mobile, compact Search takeover sits beside Z-coin, the <code className="text-zinc-300">&#8942;</code> overflow menu holding <code className="text-zinc-300">Switch to List View / Grid View</code>, and Avatar). Below, <code className="text-zinc-300">&lt;main&gt;</code> consumes <code className="text-zinc-300">LayoutSizes.cratesMainPadding</code> (<code className="text-zinc-300">{LayoutSizes.cratesMainPadding}</code>) for breathing room beneath the mobile divider; one consolidated heading row pairs <code className="text-zinc-300">Your Crates</code> + borderless Material <code className="text-zinc-300">sort</code> dropdown with <code className="text-zinc-300">+ New Zcene</code> above <code className="text-zinc-300">{LayoutSizes.cratesHeadingStack}</code> and Grid View <code className="text-zinc-300">{LayoutSizes.cratesGridTopClearance}</code> preserving folder tab clearance.</li>
                                            <li><strong className="text-zinc-200">Zine Sticky Toolbar:</strong> Decoupled <code className="text-zinc-300">h-16 px-4</code> bar sits full-bleed above the centered editorial spread.</li>
                                        </ul>
                                    </div>

                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h4 className="text-base font-semibold text-white">Tier 2: Editorial &amp; Subpage Containers</h4>
                                            <span className="px-2.5 py-1 text-[10px] font-mono uppercase bg-primary/20 text-primary border border-primary/40 rounded-full">Centered Frame</span>
                                        </div>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Reading, table, documentation, and magazine spread surfaces stay intentionally bounded beneath the full-width <code className="text-zinc-300">Header</code> or Zine toolbar to preserve optimal line length and scan ergonomics.
                                        </p>
                                        <div className="p-3 bg-zinc-900 rounded-lg border border-zinc-800 font-mono text-xs text-amber-300 overflow-x-auto space-y-1">
                                            <div>LayoutSizes.subpageContainer = &quot;{LayoutSizes.subpageContainer}&quot;</div>
                                            <div>LayoutSizes.subpageMainPadding = &quot;{LayoutSizes.subpageMainPadding}&quot;</div>
                                            <div>LayoutSizes.subpageHeaderShell = &quot;{LayoutSizes.subpageHeaderShell}&quot;</div>
                                            <div>LayoutSizes.zineCanvasPadding = &quot;{LayoutSizes.zineCanvasPadding}&quot;</div>
                                            <div>LayoutSizes.zineEditorialMax = &quot;{LayoutSizes.zineEditorialMax}&quot;</div>
                                        </div>
                                        <ul className="text-xs text-zinc-400 space-y-1.5 list-disc list-outside pl-4">
                                            <li><strong className="text-zinc-200">Management &amp; Docs:</strong> <code className="text-zinc-300">/analytics</code> &amp; <code className="text-zinc-300">/trash</code> (<code className="text-zinc-300">max-w-6xl</code>), <code className="text-zinc-300">DocsPageShell</code> (<code className="text-zinc-300">/help</code>, <code className="text-zinc-300">/design</code>, <code className="text-zinc-300">/engine</code>), and <code className="text-zinc-300">/terms</code> (<code className="text-zinc-300">max-w-3xl</code>).</li>
                                            <li><strong className="text-zinc-200">Zine Editorial Spread:</strong> <code className="text-zinc-300">#magazine-scroll-container</code> retains <code className="text-zinc-300">px-4 md:px-6 lg:px-8</code> and <code className="text-zinc-300">max-w-[1400px] mx-auto</code> for magazine columns, cards, and sticky pill margin clearance.</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <SpacingExample title="Panel & Frame Gutters" gapClass="gap-4" gapLabel="gap-4 / px-4 / pb-4 (16px)" usage="Uniform 16px bento gutter between Roots, Connections, and Deep Cuts and outer desktop workspace edges." />
                                <SpacingExample title="Tight List" gapClass="gap-1.5" gapLabel="gap-1.5 (6px)" usage="Used for root artist lists." />
                            </div>

                            <div className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-4">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary`}>Pass 10: Runtime Performance &amp; Bundle Architecture</h3>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Shared primitives live in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">components/ui/Primitives.tsx</code> (re-exported by <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">DesignSystem.tsx</code>), allowing <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">StyleGuidePage</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">UsageAnalyticsPage</code>, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">HelpPage</code> to split into separate lazy chunks. Panel-mode Deep Cuts mount an active window (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">[viewedIndex - 1, viewedIndex + 1]</code> plus selected and audio-playing cards), while closing desktop Zine switches deterministically to panel mode on Frame 1 with a fixed <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">h-16</code> Header (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">print:hidden</code>).
                                </p>
                            </div>
                        </div>
                    </section>

                    <section id="logo">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Logo</h2>
                        <div className="grid grid-cols-1 gap-12 bg-zinc-900 p-8 sm:p-12 rounded-xl border border-zinc-800 print-preserve-surface print-allow-break">
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-12">
                                <div className="space-y-4">
                                    <ZceneLogo className="h-10 w-auto text-primary" />
                                    <p className="text-xs text-zinc-500 font-mono">Standard Horizontal Lock-up</p>
                                </div>
                                <div className="space-y-4">
                                    <FaviconLogo className="h-10 w-10 text-primary" />
                                    <p className="text-xs text-zinc-500 font-mono">Favicon / App Icon</p>
                                </div>
                                <div className="space-y-4">
                                    <img
                                        src="/zcene-media-artwork-1024.png"
                                        alt="Zcene OS Media Artwork 1024x1024"
                                        className="h-12 w-12 rounded-xl border border-zinc-700 object-cover"
                                    />
                                    <p className="text-xs text-zinc-500 font-mono">OS Media Artwork (1024x1024 Dark Safe-Zone)</p>
                                </div>
                            </div>
                            
                            <div className="space-y-6 pt-8 border-t border-zinc-800">
                                <div className={`flex flex-col gap-4 bg-zinc-950 p-6 rounded-xl border ${SurfaceBorderTokens.structuralDivider}`}>
                                    <div className="flex items-center h-9">
                                        <ZceneLogo className="h-8 w-auto text-primary" />
                                    </div>
                                    <div className="pt-4 border-t border-zinc-800/50 space-y-2">
                                        <h4 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Root Views Only (Landing / &amp; /crates)</h4>
                                        <HairlineRow
                                            wrap
                                            dividerClassName="border-zinc-700/80"
                                            className="text-xs text-zinc-400 font-mono"
                                            items={[
                                                <span key="component">&lt;BrandHeaderLogo /&gt;</span>,
                                                <span key="size">ZceneLogo h-8 w-auto (32px desktop &amp; mobile)</span>,
                                                <span key="a11y">h-9 accessible button</span>,
                                                <span key="clean">No tagline or mantra in header</span>,
                                            ]}
                                        />
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="flex flex-col gap-4 bg-zinc-950 p-6 rounded-xl border border-zinc-800">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <BackButton onClick={() => {}} label="Back to Crates" />
                                            <span className="text-lg font-medium text-white truncate tracking-tight">Refused, At the Drive-In</span>
                                        </div>
                                        <div className="pt-4 border-t border-zinc-800/50">
                                            <h4 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1">Project Routes (/p/:id, /z/:id)</h4>
                                            <p className="text-xs text-zinc-400 font-mono">Top-left &larr; BackButton + editable/guest Project Title</p>
                                        </div>
                                    </div>

                                    <div className="flex flex-col gap-4 bg-zinc-950 p-6 rounded-xl border border-zinc-800">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <BackButton onClick={() => {}} label="Back" />
                                            <span className="text-lg font-medium text-white truncate tracking-tight">Design System</span>
                                        </div>
                                        <div className="pt-4 border-t border-zinc-800/50">
                                            <h4 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1">Subpage Routes (/design, /engine, /help, /analytics, /trash, /terms)</h4>
                                            <p className="text-xs text-zinc-400 font-mono">Top-left &larr; BackButton + active subpage title span (desktop &amp; mobile)</p>
                                        </div>
                                    </div>
                                </div>
                                
                                <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                    The full <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">Zcene</code> wordmark (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">&lt;BrandHeaderLogo /&gt;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">h-8 w-auto</code>) anchors both root views (<strong>Landing /</strong> and <strong>/crates</strong>) at identical coordinates for a seamless transition. The circular <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">FaviconLogo</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Zc</code>) is reserved strictly for browser favicon and app-icon contexts, and the <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">SCENE | ZINE | ZCENE</code> mantra stays exclusively on the Splash / Loading Lockup. Inside any active Project or Subpage, the top-left slot swaps to the canonical borderless <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">&lt;BackButton /&gt;</code> paired with the active Project Title or Subpage name (<strong>Design System</strong>, <strong>Engine</strong>, <strong>Help</strong>, <strong>Discovery Ledger</strong>, <strong>Trash</strong>, <strong>Terms of Service</strong>), routing deterministically to the prior workspace, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">/crates</code> (signed in), or Landing (guest) without invoking raw browser history. Full-screen <strong>Zine View</strong> behaves as an overlay over the active project and retains its <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Close &times;</code> action.
                                </p>
                            </div>

                            <div className="space-y-4 pt-8 border-t border-zinc-800">
                                <div
                                    data-testid="design-system-splash-specimen"
                                    className="rounded-xl border border-zinc-800 overflow-hidden bg-zinc-950 print-preserve-surface zcene-print-keep"
                                >
                                    <div
                                        className="px-6 py-12 sm:py-16 flex flex-col items-center justify-center"
                                        style={SPLASH_SURFACE_STYLE}
                                    >
                                        <ZceneSplashLockup animateMantra={false} />
                                    </div>
                                    <div className="px-6 py-4 border-t border-zinc-800/70 bg-zinc-950 space-y-2">
                                        <h4 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">
                                            Splash / Loading Lockup (Auth, Crates Sync &amp; Beta Gate)
                                        </h4>
                                        <HairlineRow
                                            wrap
                                            dividerClassName="border-zinc-700/80"
                                            className="text-xs text-zinc-400 font-mono"
                                            items={[
                                                <span key="asset">zcene-full-v5.json (335x170 transparent SVG Lottie, 60fps)</span>,
                                                <span key="mantra">Mantra: font-mono text-[11px] font-medium uppercase tracking-[0.28em] text-zinc-500</span>,
                                                <span key="hairline">HairlineRow border-zinc-700/80</span>,
                                                <span key="motion">300ms opacity fade-in (prefers-reduced-motion static frame-0 fallback)</span>,
                                            ]}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="tone-of-voice">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Tone of Voice</h2>
                        <div className="space-y-12">
                            <div className="p-8 bg-zinc-900 border border-zinc-800 rounded-xl">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Verbal Identity</h3>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
                                    Zcene speaks like a knowledgeable, slightly edgy music curator. We value discovery over data and human connection over algorithms, even though AI is our engine. Our language is atmospheric, precise, and empowering.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-lg font-medium text-white">Immersive & Visual</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        We use metaphors of sight and space. We "uncover," "map," and "explore" Connections. We don't just show lists; we build connections and offer a Deep Cut into the artists you love. The dark UI is reflected in a mood that feels like a late-night record store session.
                                    </p>
                                </div>
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-lg font-medium text-white">Authoritative & Precise</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        We avoid generic fluff. Instead of "popular rock," we identify "90s East Coast Hardcore." We are the expert friend who knows the connections you didn't, providing clarity without being pedantic. We focus on cultural significance over sales statistics.
                                    </p>
                                </div>
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-lg font-medium text-white">Empowering (The Author)</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        The user is the Author of their own discovery. We use active verbs: "Create your Zcene," "Curate your journey," "Manage your artists." The AI is a tool, but the user provides the Roots and the direction. You are in control of the filters and focus.
                                    </p>
                                </div>
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-lg font-medium text-white">Discovery over Algorithms</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        We challenge the "endless playlist" fatigue. Action-oriented copy focuses on meaningful discovery. Instead of "Please click here to add this artist," we use "Add Artist." UI labels are concise and metadata-focused, encouraging manual exploration.
                                    </p>
                                </div>
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3 md:col-span-2">
                                    <h4 className="text-lg font-medium text-white">US English &amp; Clean Editorial Punctuation (Standard)</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Zcene uses US English grammar and spelling as its default verbal identity. This includes the use of "z" instead of "s" in words like <strong>analyzing</strong> or <strong>organizing</strong>, and omitting the "u" in words like <strong>color</strong>. Across all UI text, Zine essays, Label snippets, and Genre definitions, we use standard editorial punctuation (commas, colons, semicolons, periods, and middle dots for compact metadata cues) and strictly avoid em-dashes.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="typography">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Typography Scale</h2>
                        <p className="text-sm text-zinc-400 mb-12 max-w-2xl leading-relaxed">
                            Our typography system balances 1990s aesthetic impact with modern legibility, governed via <code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 font-mono">TypographyTokens</code> in <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">components/ui/typographyTokens.ts</code>. We use Medium weight (<code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 font-mono">font-medium</code>) across Landing headlines (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">landingHero</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">landingSection</code>), Title Case Medium weight (<code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 font-mono">{TypographyTokens.destinationTitle}</code>) for all 7 primary destination page headings (Your Crates, Help, Trash, The Discovery Ledger, Engine, Design System, Terms of Service), stepped docs hierarchy (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">docsSectionTitle</code> &gt; <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">docsSubsectionTitle</code>), and wide-tracked all-caps workspace panel headers (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">panelTitle</code>) for &quot;ROOTS&quot;, &quot;CONNECTIONS&quot;, and &quot;DEEP CUTS&quot;.
                        </p>
                        <div className="space-y-16">
                            {/* Font Families */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-12">
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Primary Brand Font</h4>
                                    <p className="text-3xl font-medium text-white">Poppins</p>
                                    <p className="text-sm text-zinc-400 leading-relaxed">Used for headlines, UI controls, and standard body copy. A modern geometric sans-serif that balances clarity with an edgy, professional character.</p>
                                </div>
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-xs font-semibold text-purple-400 uppercase tracking-widest">Secondary Insight Font</h4>
                                    <p className="text-3xl font-serif italic text-white">System Serif</p>
                                    <p className="text-sm text-zinc-400 leading-relaxed">Used exclusively for Curator Insights within the Deep Cuts cards. It provides a tactile, editorial contrast to the technical Poppins interface.</p>
                                </div>
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3">
                                    <h4 className="text-xs font-semibold text-amber-300 uppercase tracking-widest">Handwritten Note Font</h4>
                                    <p className="text-3xl font-handwriting text-white">Kalam</p>
                                    <p className="text-sm text-zinc-400 leading-relaxed">Used for tactile Deep Cut Post-it curator notes across Workspace, Zine spreads, and PDF exports. Gives personal sleeve notes a warm handwritten voice.</p>
                                </div>
                            </div>

                            {/* Desktop Scale */}
                            <div>
                                <div className="flex items-center gap-3 mb-8">
                                    <span className="material-symbols-outlined text-primary !text-3xl">desktop_windows</span>
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Desktop Scale</h3>
                                        <p className="text-sm text-zinc-500 font-mono">lg+ (1024px)</p>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                     <TypographyScaleRow role="Hero Title (H1)" sample="Be the Author" className="text-7xl font-medium tracking-tighter text-white" classSpec={TypographyTokens.landingHero} pixelSize="72px" weight="Medium (500)" usage="Landing page headlines (HomePage.tsx). Aligned to live Medium weight." />
                                     <TypographyScaleRow role="Section Title (H2)" sample="Discover Music" className="text-5xl font-medium tracking-tight text-white" classSpec={TypographyTokens.landingSection} pixelSize="48px" weight="Medium (500)" usage="Major Landing page section headers (HomePage.tsx). Aligned to live Medium weight." />
                                     <TypographyScaleRow role="Destination Page Title" sample="Your Crates" className="text-2xl font-medium tracking-tight text-white" classSpec={TypographyTokens.destinationTitle} pixelSize="24px" weight="Medium (500)" usage="Single source of truth for all 7 destination page H1 headings: Your Crates, Trash, The Discovery Ledger, Help, Engine, Design System, and Terms of Service." />
                                     <TypographyScaleRow role="Docs Section Title (H2)" sample="Typography Scale" className="text-xl font-medium tracking-tight text-white" classSpec={TypographyTokens.docsSectionTitle} pixelSize="20px" weight="Medium (500)" usage="Major section H2 headings on /help, /design, /engine, and /terms (H1 > H2)." />
                                     <TypographyScaleRow role="Docs Subsection Title (H3)" sample="Secondary Buttons" className="text-lg font-medium text-zinc-200" classSpec={TypographyTokens.docsSubsectionTitle} pixelSize="18px" weight="Medium (500)" usage="Subsection H3 headings inside docs, design system, and analytics (H1 > H2 > H3)." />
                                     <TypographyScaleRow role="Lead / Subtitle" sample="Combine the power of AI..." className="text-2xl font-medium" classSpec={TypographyTokens.landingLead} pixelSize="24px" weight="Medium (500)" usage="Introductory text." />
                                     <TypographyScaleRow role="Panel Title (H3 / Workspace H2)" sample="Deep Cuts" className={TypographyTokens.panelTitle} classSpec={TypographyTokens.panelTitle} pixelSize="16px" weight="Medium (500)" usage="Static across breakpoints for ROOTS, CONNECTIONS, and DEEP CUTS workspace panel headers." />
                                     <TypographyScaleRow role="Body (Content)" sample="The quick brown fox jumps over the lazy dog." className="text-base text-zinc-300 leading-relaxed font-normal" classSpec="text-base font-normal" pixelSize="16px" weight="Regular (400)" usage="Standard Body Copy, bios, and descriptions." />
                                     <TypographyScaleRow role="Data Value" sample="Emo / Indie Rock" className="text-sm font-normal text-zinc-200" classSpec="text-sm font-normal" pixelSize="14px" weight="Regular" usage="Key data points within cards and details panels. Kept static at 14px across all breakpoints to ensure optimum scannability without layout fracturing." />
                                     <TypographyScaleRow role="System Timestamp / Data" sample="27/06/2026 • 8:09 am" className="font-mono text-xs text-zinc-300 font-normal" classSpec="font-mono text-xs font-normal" pixelSize="12px" weight="Regular (400)" usage="Standardized across project cards, ledger timestamps, and chat logs." />
                                     <TypographyScaleRow role="Body (Small)" sample="The quick brown fox jumps over the lazy dog." className="text-sm text-zinc-400 font-normal" classSpec="text-sm font-normal" pixelSize="14px" weight="Regular (400)" usage="Compact UI Elements." />
                                     <TypographyScaleRow role="Body (Tiny)" sample="The quick brown fox jumps over the lazy dog." className="text-xs text-zinc-500 font-normal" classSpec="text-xs font-normal" pixelSize="12px" weight="Regular (400)" usage="Metadata and secondary labels." />
                                     <TypographyScaleRow role="Deep Cut Post-it Note" sample="Saw them open in a packed basement." className={`${TypographyTokens.stickyNote} text-zinc-100`} classSpec={TypographyTokens.stickyNote} pixelSize="15px" weight="Regular (400)" usage="Tactile Kalam handwritten copy on matte colorable Post-it Deep Cut notes (screen & 9.5pt PDF print)." />
                                </div>
                            </div>

                            {/* Mobile Scale */}
                            <div>
                                <div className="flex items-center gap-3 mb-8">
                                    <span className="material-symbols-outlined text-primary !text-3xl">smartphone</span>
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Mobile Scale</h3>
                                        <p className="text-sm text-zinc-500 font-mono">&lt;lg</p>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                     <TypographyScaleRow role="Hero Title (H1)" sample="Be the Author" className="text-4xl font-medium tracking-tighter text-white" classSpec={TypographyTokens.landingHero} pixelSize="36px" weight="Medium (500)" usage="Landing page headlines (HomePage.tsx)." />
                                     <TypographyScaleRow role="Section Title (H2)" sample="Discover Music" className="text-3xl font-medium tracking-tight text-white" classSpec={TypographyTokens.landingSection} pixelSize="30px" weight="Medium (500)" usage="Major Landing page section headers (HomePage.tsx)." />
                                     <TypographyScaleRow role="Destination Page Title" sample="Your Crates" className="text-xl font-medium tracking-tight text-white" classSpec={TypographyTokens.destinationTitle} pixelSize="20px" weight="Medium (500)" usage="Primary destination page headings on mobile viewports, scaling up to 24px at sm+." />
                                     <TypographyScaleRow role="Docs Section Title (H2)" sample="Typography Scale" className="text-lg font-medium tracking-tight text-white" classSpec={TypographyTokens.docsSectionTitle} pixelSize="18px" weight="Medium (500)" usage="Major section H2 headings on mobile viewports, scaling up to 20px at sm+." />
                                     <TypographyScaleRow role="Docs Subsection Title (H3)" sample="Secondary Buttons" className="text-base font-medium text-zinc-200" classSpec={TypographyTokens.docsSubsectionTitle} pixelSize="16px" weight="Medium (500)" usage="Subsection H3 headings on mobile viewports, scaling up to 18px at sm+." />
                                     <TypographyScaleRow role="Lead / Subtitle" sample="Combine the power of AI..." className="text-lg font-medium" classSpec={TypographyTokens.landingLead} pixelSize="18px" weight="Medium (500)" usage="Introductory text." />
                                     <TypographyScaleRow role="Panel Title (H3 / Workspace H2)" sample="Deep Cuts" className={TypographyTokens.panelTitle} classSpec={TypographyTokens.panelTitle} pixelSize="16px" weight="Medium (500)" usage="Static across breakpoints for ROOTS, CONNECTIONS, and DEEP CUTS workspace panel headers." />
                                     <TypographyScaleRow role="Body (Content)" sample="The quick brown fox jumps over the lazy dog." className="text-sm text-zinc-300 font-normal" classSpec="text-sm font-normal" pixelSize="14px" weight="Regular (400)" usage="Max readability." />
                                     <TypographyScaleRow role="Mobile Compact Reading" sample="A defining force in modern beatdown hardcore, originating from Michigan." className="text-[13px] text-zinc-400 leading-normal font-normal" classSpec="text-[13px] font-normal" pixelSize="13px" weight="Regular (400)" usage="Dedicated edge-case token for dense multi-line reading inside mobile Connections top-drop snippet banners (Zone 1 lead DNA, Zone 2 bullets and fallback, and metadata/genre lines). Desktop snippets stay at text-xs (12px)." />
                                </div>
                            </div>

                            {/* Shared Styles */}
                            <div>
                                <div className="flex items-center gap-3 mb-8">
                                    <span className="material-symbols-outlined text-primary !text-3xl">link</span>
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Shared Styles</h3>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                     <TypographyScaleRow role="Caption / Tiny" sample="METADATA • 2025" className="text-xs font-medium uppercase tracking-widest text-zinc-500" classSpec="text-xs" pixelSize="12px" weight="Medium (500)" usage="Metadata, tags, and timestamps (Same on all breakpoints)." />
                                     <TypographyScaleRow role="Micro / Label" sample="GENRE" className="text-[10px] font-medium uppercase tracking-[0.2em] text-zinc-500" classSpec="text-[10px] font-medium" pixelSize="10px" weight="Medium (500)" usage="High-density metadata labels and small caps category headers." />
                                </div>
                            </div>

                            {/* Editorial / Fluid Scale */}
                            <div>
                                <div className="flex items-center gap-3 mb-8">
                                    <span className="material-symbols-outlined text-purple-400 !text-3xl">auto_awesome</span>
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Editorial / Fluid Scale</h3>
                                        <p className="text-sm text-zinc-500 font-mono">Responsive clamp()</p>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                     <TypographyScaleRow role="Hero Fluid Bio" sample="Formed in 1995 in Kansas City..." className="text-[clamp(1rem,1.2vw,1.125rem)] font-normal text-zinc-300" classSpec="text-[clamp(...)]" pixelSize="16px - 18px" weight="Regular (400)" usage="Refined fluid typography for hero bios, ensuring elegance on wide viewports." />
                                     <TypographyScaleRow role="Deep Cuts Panel Quote" sample="A foundational cornerstone of the mid-90s..." className="text-base md:text-lg italic font-serif tracking-tight leading-snug text-zinc-100" classSpec="text-base md:text-lg font-serif italic" pixelSize="16px / 18px" weight="Regular (400)" usage="Curator summary quote in Deep Cuts panel mode (16px mobile, 18px desktop). Keeps serif editorial impact below the 20px panel title while reclaiming vertical space above the floating Zine button." />
                                </div>
                            </div>

                            {/* Magazine View Typography Rules */}
                            <div className="mt-12 p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                <div className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary">auto_stories</span>
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Magazine View Typography Rules</h3>
                                </div>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    To restore the large-format editorial impact of the magazine layout, typography sizes are standardized and kept static (non-dynamic) to prevent text shrinkage and layout inconsistencies across cards:
                                </p>
                                <ul className="space-y-2 text-sm text-zinc-400 list-disc pl-5">
                                    <li><strong>Main Artist Header:</strong> Standardized to <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-3xl lg:text-5xl font-bold tracking-tight</code> (30px mobile &lt;lg, 48px desktop lg+). Longer names wrap naturally between words instead of mid-word fracturing.</li>
                                    <li><strong>Curator Summary Quote:</strong> In Zine View, standardized to <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-xl font-serif italic leading-tight text-zinc-100</code> (20px static) for full editorial drama. In Deep Cuts panel mode, stepped down to <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-base md:text-lg font-serif italic leading-snug text-zinc-100</code> (16px mobile, 18px desktop) so the quote sits cleanly below the 20px panel title. Placed tightly beneath metadata tags to eliminate empty layout spacers.</li>
                                </ul>
                            </div>

                            {/* Data & Transactional Typography Guidelines */}
                            <div className="mt-6 p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                <div className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary">data_object</span>
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Data & Transactional Typography Guidelines</h3>
                                </div>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    To ensure strict visual alignment and consistent number geometry across all views and ledgers, chronological and monetary metrics are standardized to use the monospace typeface:
                                </p>
                                <ul className="space-y-2 text-sm text-zinc-400 list-disc pl-5">
                                    <li><strong>Primary Typography (Poppins):</strong> Standard UI text, labels, page titles, and interactive actions.</li>
                                    <li><strong>Data Typography (JetBrains Mono / font-mono):</strong> Standardized for chronological timestamps, currencies, metric summaries, and ledger arrays. This ensures exact, tabular digit alignment (e.g. narrow vs. round &apos;0&apos; characters).</li>
                                </ul>
                            </div>
                        </div>
                    </section>

                    <section id="visuals">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Visuals</h2>
                        
                        <div className="space-y-12">
                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Intent & Aesthetic</h3>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
                                    Zcene features use high-fidelity, atmospheric visuals to demonstrate the platform's immersive nature.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Artist Feature Visual</h3>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Demonstrates the <strong>Root Management</strong> interface. It visualizes the transition from manual entry or library selection to an actionable state. The primary CTA uses an animated pulse when root artists are pending.
                                    </p>
                                <div className="space-y-4">
                                        <div className="rounded-xl overflow-hidden border border-zinc-800">
                                            <img src="https://storage.googleapis.com/zcene-prod-assets/Artist%20background.png" alt="Artist Feature Background" className="w-full h-48 object-cover opacity-60" />
                                            <div className="p-4 bg-zinc-900 grid grid-cols-2 gap-4">
                                                <div>
                                                    <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Overlay</p>
                                                    <p className="text-xs text-zinc-300">Gradient (Dark to Transparent)</p>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Aspect Ratio</p>
                                                    <p className="text-xs text-zinc-300">16:9 (Desktop) / 3:4 (Mobile)</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-6 md:col-span-2">
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Album Artwork Frame &amp; Contextual Hover Effect</h3>
                                        <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl mt-2">
                                            Hero artist album sleeves in both <strong>Deep Cuts</strong> and <strong>Zine View</strong> use a soft outer contextual halo driven by <code className="text-xs font-mono text-primary bg-zinc-950 px-1.5 py-0.5 rounded">--scene-accent</code> paired with a crisp neutral glass bezel on <code className="text-xs font-mono text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded">z-[25]</code>. Hovering activates the halo, bezel, micro-bleed inward zoom, audio play disc, and cover-swap trigger through a shared <code className="text-xs font-mono text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded">group/artwork</code> wrapper while keeping the sleeve frame stationary so anchored popovers never shift.
                                        </p>
                                    </div>

                                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                                        {/* Interactive Zero-Network-Fetch Specimens */}
                                        <div className="zcene-print-keep grid grid-cols-1 sm:grid-cols-2 gap-6">
                                            {[
                                                {
                                                    id: 'bright',
                                                    label: 'Bright Accent',
                                                    caption: 'High-chroma red sleeve (hover to inspect)',
                                                    accent: 'rgb(225, 45, 57)',
                                                    sleeveBg: 'linear-gradient(135deg, #b91c1c 0%, #450a0a 58%, #18181b 100%)',
                                                },
                                                {
                                                    id: 'muted',
                                                    label: 'Muted Accent',
                                                    caption: 'Low-chroma charcoal sleeve (hover to inspect)',
                                                    accent: 'rgb(113, 113, 122)',
                                                    sleeveBg: 'linear-gradient(135deg, #52525b 0%, #27272a 55%, #09090b 100%)',
                                                },
                                            ].map((specimen) => (
                                                <div
                                                    key={specimen.id}
                                                    data-testid={`ds-artwork-specimen-${specimen.id}`}
                                                    className="print-preserve-surface rounded-xl border border-zinc-800 bg-zinc-900/70 p-6 flex flex-col items-center gap-4 overflow-hidden"
                                                    style={{ '--scene-accent': specimen.accent } as React.CSSProperties}
                                                >
                                                    <div className="group/artwork relative mx-auto w-fit cursor-pointer">
                                                        <div
                                                            aria-hidden="true"
                                                            className="absolute inset-[-18%] rounded-full blur-2xl pointer-events-none print:hidden z-0 opacity-30 group-hover/artwork:opacity-55 group-hover/artwork:scale-105 transition-[opacity,transform,scale] duration-500 ease-out"
                                                            style={{ background: 'radial-gradient(circle at center, var(--scene-accent, transparent) 0%, transparent 72%)' }}
                                                        />
                                                        <div className="w-36 h-36 flex-shrink-0 mx-auto bg-zinc-950 overflow-hidden isolate relative rounded-xl z-10 shadow-[0_12px_36px_0px_rgba(0,0,0,0.85),0_3px_8px_0px_rgba(0,0,0,0.65)]">
                                                            <div
                                                                className="relative w-full h-full scale-[1.07] group-hover/artwork:scale-[1.10] transition-[transform,scale] duration-300 ease-out z-20 flex items-center justify-center"
                                                                style={{ background: specimen.sleeveBg }}
                                                            >
                                                                <span className="material-symbols-outlined !text-[40px] text-white/20 select-none">album</span>
                                                            </div>
                                                            <div
                                                                aria-hidden="true"
                                                                className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-black/60 group-hover/artwork:ring-white/25 transition-colors duration-300 print:ring-zinc-300"
                                                            />
                                                            <div className="absolute inset-0 z-30 flex items-center justify-center pointer-events-none print:hidden">
                                                                <div className="w-11 h-11 rounded-full bg-black/35 border border-white/15 flex items-center justify-center transition-transform duration-200 group-hover/artwork:scale-105">
                                                                    <span className="material-symbols-outlined !text-[20px] text-white/90 translate-x-[1px]">play_arrow</span>
                                                                </div>
                                                            </div>
                                                            <div className="absolute bottom-1.5 right-1.5 z-40 w-7 h-7 rounded-md bg-zinc-950/80 border border-white/15 backdrop-blur-sm text-zinc-200 flex items-center justify-center transition-opacity duration-150 opacity-75 md:opacity-0 md:group-hover/artwork:opacity-100 print:hidden">
                                                                <span className="material-symbols-outlined !text-[15px] leading-none">photo_library</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="text-center space-y-0.5 relative z-10">
                                                        <p className="text-xs font-medium text-white">{specimen.label}</p>
                                                        <p className="text-[11px] text-zinc-400">{specimen.caption}</p>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>

                                        {/* Layer Stack & Token Rules */}
                                        <div className="space-y-4">
                                            <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-2.5 zcene-print-keep">
                                                <h4 className="text-xs font-semibold text-zinc-300 uppercase tracking-widest">6-Layer Z-Index Stack</h4>
                                                <ul className="space-y-1.5 text-xs text-zinc-400 leading-relaxed font-mono">
                                                    <li><span className="text-primary">z-0</span> Ambient Halo: <span className="text-zinc-300">inset-[-18%] rounded-full blur-2xl opacity-30 group-hover/artwork:opacity-55 group-hover/artwork:scale-105 print:hidden</span></li>
                                                    <li><span className="text-primary">z-10</span> Sleeve Frame: <span className="text-zinc-300">rounded-xl overflow-hidden isolate</span> (stationary)</li>
                                                    <li><span className="text-primary">z-20</span> Artwork Image: <span className="text-zinc-300">scale-[1.07] group-hover/artwork:scale-[1.10] transition-[opacity,transform,scale] duration-300 ease-out (parent-only clip, bg-zinc-950 frame)</span></li>
                                                    <li><span className="text-primary">z-[25]</span> Inset Edge Seal: <span className="text-zinc-300">rounded-[inherit] ring-1 ring-inset ring-black/60 group-hover/artwork:ring-white/25 print:ring-zinc-300</span></li>
                                                    <li><span className="text-primary">z-30</span> Audio Preview Disc: <span className="text-zinc-300">group-hover/artwork:scale-105 (Hero) / w-7 h-7 sleeve disc (Map Snippet) print:hidden</span></li>
                                                    <li><span className="text-primary">z-40</span> Cover Switcher Trigger: <span className="text-zinc-300">bottom-1.5 right-1.5 w-7 h-7 rounded-md print:hidden</span></li>
                                                </ul>
                                            </div>
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                                <div className="p-4 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                                    <h4 className="text-xs font-semibold text-white uppercase tracking-wider">Concentric Corner Geometry</h4>
                                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                                        Hero sleeves use <code className="text-zinc-300 font-mono">rounded-xl</code> (12px) with a 6px corner inset (<code className="text-zinc-300 font-mono">bottom-1.5 right-1.5</code>) and a <code className="text-zinc-300 font-mono">rounded-md</code> (6px) cover trigger so corners stay concentric (<code className="text-zinc-300 font-mono">6 + 6 = 12</code>). Compact 44px snippet and picker thumbnails stay <code className="text-zinc-300 font-mono">rounded-lg</code> (8px) with a dedicated <code className="text-zinc-300 font-mono">z-[25]</code> inset bezel.
                                                    </p>
                                                </div>
                                                <div className="p-4 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                                    <h4 className="text-xs font-semibold text-white uppercase tracking-wider">Micro-Bleed Scale &amp; Print Safety</h4>
                                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                                        Hero sleeves rest at <code className="text-zinc-300 font-mono">scale-[1.07]</code> to trim baked-in 1 to 3% square JPEG scan borders before hovering zooms smoothly inward to <code className="text-zinc-300 font-mono">scale-[1.10]</code> via Tailwind v4 <code className="text-zinc-300 font-mono">transition-[opacity,transform,scale]</code> inside a <code className="text-zinc-300 font-mono">bg-zinc-950</code> <code className="text-zinc-300 font-mono">isolate</code> parent clip (omitting <code className="text-zinc-300 font-mono">rounded-[inherit]</code> on the image to eliminate sub-pixel edge fringing). Selected Works, Cover Art Switcher (<code className="text-zinc-300 font-mono">transition-[transform,scale]</code>), and Connections snippet thumbnails apply <code className="text-zinc-300 font-mono">scale-[1.05]</code>, and Crates project cards rest at <code className="text-zinc-300 font-mono">scale-[1.06]</code> before zooming smoothly inward to <code className="text-zinc-300 font-mono">group-hover:scale-[1.09]</code> via <code className="text-zinc-300 font-mono">transition-[transform,scale] duration-300 ease-out</code> across single-cover and 2-image split-cover cards (paired with a neutral <code className="text-zinc-300 font-mono">hover:border-white/25</code> edge and keyboard-only <code className="text-zinc-300 font-mono">focus-visible</code> yellow focus), while <code className="text-zinc-300 font-mono">16:10</code> Zine editorial photos stay at <code className="text-zinc-300 font-mono">scale-100</code>. Placing the <code className="text-zinc-300 font-mono">ring-black/60</code> resting edge seal (<code className="text-zinc-300 font-mono">ring-white/25</code> on hover) on <code className="text-zinc-300 font-mono">z-[25]</code> neutralizes surviving bright perimeter pixels without over-cropping edge-hugging typography, while <code className="text-zinc-300 font-mono">print:hidden</code> and <code className="text-zinc-300 font-mono">print:ring-zinc-300</code> keep PDF exports crisp on white paper.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Connections Feature Visual</h3>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        The core interactive experience. This visual uses a live, simplified D3 simulation to show real-time physics, node categorization symbols, and the floating legend UI.
                                    </p>
                                    <div className="grid grid-cols-2 gap-4">
                                        <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Simulation</p>
                                            <p className="text-xs text-zinc-300">D3 Force-Directed</p>
                                        </div>
                                        <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Layout Engine</p>
                                            <p className="text-xs text-zinc-300">Hub-based Radial Mapping</p>
                                        </div>
                                        <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800 col-span-2">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">UI Overlay</p>
                                            <p className="text-xs text-zinc-300">Glass-morphism Legend Pill</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="space-y-6 md:col-span-2">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Deep Cut Feature Visual</h3>
                                    <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                        Documentation for the <strong>AI Insight Engine</strong>. It showcases the conversational interface, metadata categorization, and the carousel-based navigation for exploring multiple results.
                                    </p>
                                    <div className="rounded-xl overflow-hidden border border-zinc-800">
                                        <img src="https://storage.googleapis.com/zcene-prod-assets/Deep%20Cut%20background.png" alt="Deep Cut Background" className="w-full h-64 object-cover opacity-60" />
                                        <div className="p-6 bg-zinc-900 grid grid-cols-1 md:grid-cols-3 gap-8">
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1">Chat UI</p>
                                                <p className="text-xs text-zinc-300">Bubble-based Thread</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1">Metadata</p>
                                                <p className="text-xs text-zinc-300">Pill-style Type Labels</p>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1">Navigation</p>
                                                <p className="text-xs text-zinc-300">Carousel-based pagination</p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                            
                            <div className="rounded-xl overflow-hidden border border-zinc-800">
                                 <div 
                                    className="w-full h-48"
                                    style={{
                                      backgroundImage: 'linear-gradient(rgba(17, 17, 19, 0.8), rgba(17, 17, 19, 0.8)), url("https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg")',
                                      backgroundSize: 'cover',
                                      backgroundPosition: 'center'
                                    }}
                                 />
                                 <div className="p-4 bg-zinc-900 text-xs font-mono text-zinc-500">Texture: Organic Grid Overlays (with 80% dark wash overlay)</div>
                            </div>
                        </div>
                    </section>

                    {/* ==================== COMPONENTS ==================== */}

                    <section id="alerts-callouts" data-testid="design-system-alerts-callouts">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Alerts &amp; Callouts</h2>

                        <div className="space-y-12">
                            <div className="space-y-3 max-w-3xl">
                                <p className="text-base text-zinc-400 leading-relaxed">
                                    Persistent, in-flow notices embedded inside modals, cards, and page sections. Backed by the shared <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">&lt;Callout /&gt;</code> primitive in <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">components/ui/Primitives.tsx</code>. All four semantic tones share one surface grammar: translucent <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">*-500/10</code> fill, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">border-*-500/30</code> stroke, leading semantic icon, bold <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">*-300</code> title, and uniform high-contrast <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">text-zinc-200</code> body copy.
                                </p>
                            </div>

                            {/* 4-Tone Semantic Matrix */}
                            <div className="space-y-4">
                                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-zinc-800 pb-3">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Semantic Tone Matrix (Default Density)</h3>
                                    <span className="text-xs font-mono text-zinc-500">rounded-xl · p-3.5 · gap-2.5</span>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-zinc-950 border border-zinc-800 rounded-2xl p-5 print-preserve-surface">
                                    <Callout tone="info" title="Info">
                                        Shared artist metadata is read from the Global Archive first to avoid redundant lookups.
                                    </Callout>
                                    <Callout tone="positive" title="Tokens returned">
                                        Every token from this run is back in your balance, and nothing half-baked was saved.
                                    </Callout>
                                    <Callout tone="warning" title="Unused Token Balance Forfeiture">
                                        Any remaining unused tokens or active Deep Web passes are permanently forfeited upon voluntary deletion.
                                    </Callout>
                                    <Callout tone="error" title="Action required">
                                        We could not complete this request. Review the details below and try again.
                                    </Callout>
                                </div>
                            </div>

                            {/* Compact Density, Action Slot & Dismissible Specimen */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <div className="p-5 bg-zinc-900/30 border border-zinc-800 rounded-2xl space-y-4 print-preserve-surface">
                                    <div className="flex items-center justify-between gap-2">
                                        <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Compact Density</h4>
                                        <code className="text-[11px] font-mono text-zinc-400">density=&quot;compact&quot; · rounded-lg p-2.5</code>
                                    </div>
                                    <div className="space-y-3">
                                        <Callout tone="warning" density="compact">
                                            Couldn&apos;t verify this artist. Check the spelling or try another act.
                                        </Callout>
                                        <Callout tone="error" density="compact">
                                            Payment authorization failed. Verify your card details and retry.
                                        </Callout>
                                        <Callout tone="positive" density="compact">
                                            Granted 25T to account wallet.
                                        </Callout>
                                    </div>
                                </div>

                                <div className="p-5 bg-zinc-900/30 border border-zinc-800 rounded-2xl space-y-4 print-preserve-surface">
                                    <div className="flex items-center justify-between gap-2">
                                        <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Action &amp; Dismiss Slots</h4>
                                        <code className="text-[11px] font-mono text-zinc-400">action · onDismiss</code>
                                    </div>
                                    <div className="space-y-3">
                                        <Callout
                                            tone="error"
                                            title="2 curation failures in the last 24h"
                                            action={
                                                <Button type="button" variant="secondary" size="sm">
                                                    Inspect Failures
                                                </Button>
                                            }
                                        >
                                            <span className="font-mono text-zinc-300">+10T refunded · $0.0142 sunk API cost</span>
                                        </Callout>
                                        {demoCalloutDismissed ? (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => setDemoCalloutDismissed(false)}
                                            >
                                                Restore Dismissible Callout
                                            </Button>
                                        ) : (
                                            <Callout
                                                tone="info"
                                                title="Preview mode active"
                                                onDismiss={() => setDemoCalloutDismissed(true)}
                                            >
                                                Dismissible notices expose an accessible close button with keyboard focus styling.
                                            </Callout>
                                        )}
                                    </div>
                                </div>
                            </div>

                            {/* Division of Responsibility & Print Contract */}
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-4 zcene-print-keep">
                                <h3 className="text-sm font-semibold text-primary uppercase tracking-widest">Division of Responsibility &amp; Print Contract</h3>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-zinc-400 leading-relaxed">
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="font-semibold text-white block">Alerts &amp; Callouts</span>
                                        <p>Persistent, in-flow inline notices inside modals, cards, or pages. Automatically emit <code>role=&quot;alert&quot;</code> for <code>error</code> and <code>role=&quot;status&quot;</code> for other tones.</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="font-semibold text-white block">Toasts (#toasts)</span>
                                        <p>Transient, floating confirmations (3s to 8s) anchored at the top viewport edge for non-blocking background feedback.</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1.5">
                                        <span className="font-semibold text-white block">Error Messages (#error-messages)</span>
                                        <p>System-level error architecture, severity tiers (Global Overlay vs. Inline Panel vs. Toast), and the humanized error translation layer.</p>
                                    </div>
                                </div>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    Use <code>flush</code> for edge-to-edge modal footer strips (<code>Cancel Credit Guard</code>, <code>Scope Updated</code>, <code>Remove Guidance</code>) so they share the exact same semantic surface, border, icon, and <code>text-zinc-200</code> body tokens as inline cards. In <code>@media print</code>, live callouts inside <code>.zcene-print-root</code> automatically remap to ink-friendly light editorial tints (<code>#f0f9ff</code>, <code>#ecfdf5</code>, <code>#fefce8</code>, <code>#fef2f2</code>) with darkened semantic borders and text. Wrap reference specimens in <code>.print-preserve-surface</code> so dark UI previews stay verbatim in PDF exports.
                                </p>
                            </div>
                        </div>
                    </section>

                    <section id="badges-tags">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Pills</h2>

                        <div className="space-y-12">
                            {/* Block 1: 3-Way Shape Contract */}
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-xs font-semibold text-primary uppercase tracking-widest">3-Way Shape Contract</h3>
                                    <code className="text-[11px] font-mono text-zinc-300 bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800">
                                        &lt;Pill /&gt; (Primitives.tsx)
                                    </code>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-zinc-400 leading-relaxed">
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-white">Non-Interactive Pills</span>
                                            <Pill tone="primary" variant="outlined" size="xs" mono preserveCase>rounded-full</Pill>
                                        </div>
                                        <p>Earn-a-Pill contract: pills are reserved for high-signal differentiators (<code>ROOT</code>, <code>LIBRARY</code>, <code>ESSENTIAL</code>), exception/lifecycle statuses (<code>Unmapped</code>, <code>Mapping...</code>, <code>Failed</code>, Trash countdowns), and ledger/telemetry stamps. Routine metadata uses print-safe <code>border-l</code> <code>&lt;HairlineRow /&gt;</code> typography.</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-white">Numeric Counters</span>
                                            <ContextualIndicator size="sm" state="action">3</ContextualIndicator>
                                        </div>
                                        <p>Distinct proportional rounded-square counters via <code>&lt;ContextualIndicator /&gt;</code> (ROOTS, Deep Cuts, Anchors).</p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-2">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-white">Interactive Controls</span>
                                            <span className="px-2 py-0.5 rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-200 text-[10px] font-medium">rounded-lg / xl</span>
                                        </div>
                                        <p>Clickable buttons, Connections Legend toggles, Gravity root switchers, filter chips, and dropdowns.</p>
                                    </div>
                                </div>
                            </div>

                            {/* Block 2: Canonical <Pill /> Tone, Variant & Size Matrix */}
                            <div className="space-y-4">
                                <div className="border-b border-zinc-800 pb-3 space-y-1">
                                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Canonical Pill Matrix (5 Tones · 3 Variants · 2 Sizes)</h3>
                                        <span className="text-xs font-mono text-zinc-500">sm: h-5 (20px) px-2.5 · xs: h-[18px] px-2</span>
                                    </div>
                                    <p className="text-xs text-zinc-400">
                                        Casing &amp; optical rule: uppercase default (<code>font-semibold uppercase</code>, <code>10px</code>/<code>9px</code>) for fixed system stamps, statuses, and metrics; add <code>preserveCase</code> (<code>font-medium normal-case tracking-normal</code>, <code>11px</code>/<code>10px</code> with <code>pb-px</code> optical lift) for dynamic proper names and natural-language chips.
                                    </p>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    <div className="p-5 border border-zinc-800 rounded-xl bg-zinc-900/20 space-y-3 zcene-print-keep">
                                        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 p-2 rounded-lg print-preserve-surface">
                                            <Pill tone="neutral" variant="outlined" size="sm">UNMAPPED</Pill>
                                            <Pill tone="neutral" variant="outlined" size="sm">ARCHIVED</Pill>
                                            <Pill tone="neutral" variant="soft" size="xs">LABEL</Pill>
                                        </div>
                                        <h4 className="font-medium text-white text-sm">Neutral (Soft &amp; Outlined)</h4>
                                        <p className="text-xs text-zinc-400 leading-relaxed">UNMAPPED / ARCHIVED statuses, neutral ledger scopes, and Stack type tags. Routine Deep Cuts, Zine, Confirm Your Artists, and checked Music Library scene labels use <code>border-l</code> hairlines instead of pills (dropping redundant <code>ARTIST</code> while keeping <code>LABEL</code>).</p>
                                    </div>

                                    <div className="p-5 border border-zinc-800 rounded-xl bg-zinc-900/20 space-y-3 zcene-print-keep">
                                        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 p-2 rounded-lg print-preserve-surface">
                                            <Pill tone="primary" variant="outlined" size="xs">ROOT</Pill>
                                            <Pill tone="primary" variant="outlined" size="xs" mono>ESSENTIAL</Pill>
                                            <Pill tone="primary" variant="soft" size="xs">CACHE HIT</Pill>
                                            <Pill tone="primary" variant="outlined" size="sm" mono>EDITING</Pill>
                                        </div>
                                        <h4 className="font-medium text-white text-sm">Primary (Yellow Accent)</h4>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Root anchor micro-pills (explicit amber ink in PDF print), Selected Works <code>ESSENTIAL</code> callouts, Admin <code>CACHE HIT</code> telemetry, and active <code>EDITING</code> mode stamps. Completed list rows use quiet plain <code>Mapped</code> text instead of a yellow pill.</p>
                                    </div>

                                    <div className="p-5 border border-zinc-800 rounded-xl bg-zinc-900/20 space-y-3 zcene-print-keep">
                                        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 p-2 rounded-lg print-preserve-surface">
                                            <Pill tone="success" variant="outlined" size="xs">LIBRARY</Pill>
                                            <Pill tone="success" variant="outlined" size="xs">ACTIVE</Pill>
                                            <Pill tone="success" variant="outlined" size="sm" mono>ADMIN · 0T</Pill>
                                            <Pill tone="success" variant="outlined" size="sm" mono>SUPPORT CREDIT</Pill>
                                        </div>
                                        <h4 className="font-medium text-white text-sm">Success (Emerald)</h4>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Uploaded Library match micro-pills (explicit emerald ink in PDF print), Active status, Admin 0T bypass, and positive Top-Up / Refund telemetry.</p>
                                    </div>

                                    <div className="p-5 border border-zinc-800 rounded-xl bg-zinc-900/20 space-y-3 zcene-print-keep">
                                        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 p-2 rounded-lg print-preserve-surface">
                                            <Pill tone="warning" variant="outlined" size="sm">COLLISION DETECTED</Pill>
                                            <Pill tone="warning" variant="outlined" size="sm" className="animate-pulse">MAPPING...</Pill>
                                            <Pill tone="warning" variant="outlined" size="xs" mono>24 DAYS LEFT</Pill>
                                        </div>
                                        <h4 className="font-medium text-white text-sm">Warning (Amber)</h4>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Disambiguation warnings, active Mapping pulse, Trash retention countdowns, and Stale Reaper alerts.</p>
                                    </div>

                                    <div className="p-5 border border-zinc-800 rounded-xl bg-zinc-900/20 space-y-3 zcene-print-keep">
                                        <div className="flex flex-wrap items-center gap-1.5 bg-zinc-950 p-2 rounded-lg print-preserve-surface">
                                            <Pill tone="danger" variant="outlined" size="sm">FAILED</Pill>
                                            <Pill tone="danger" variant="soft" size="sm">DISABLED</Pill>
                                            <Pill tone="danger" variant="outlined" size="sm" mono>SUNK COST AUDIT</Pill>
                                        </div>
                                        <h4 className="font-medium text-white text-sm">Danger (Rose)</h4>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Failed curations, Purged status, disabled JIT guardrails, and Admin Sunk Cost Audit callouts.</p>
                                    </div>
                                </div>
                            </div>

                            {/* Block 2B: Earn-a-Pill & Border-Based Hairline Contract */}
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4 zcene-print-keep">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="text-xs font-semibold text-primary uppercase tracking-widest">Earn-a-Pill &amp; Border-Based Hairline Contract</h3>
                                    <code className="text-[11px] font-mono text-zinc-300 bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800">
                                        &lt;HairlineRow /&gt; (HairlineRow.tsx)
                                    </code>
                                </div>
                                <p className="text-xs text-zinc-400 leading-relaxed max-w-3xl">
                                    All routine metadata separators use explicit <code>border-l</code> <code>1px</code> vertical hairlines (never background fills) so <code>print-color-adjust: economy</code> preserves them cleanly in PDF exports. Both <strong>Confirm Your Artists</strong> and checked <strong>Music Library</strong> rows render multi-scene provenance with <code>&lt;HairlineRow wrap /&gt;</code>, while inline <code>origin • genre</code> metadata renders as plain muted text and high-signal stamps (<code>COLLISION DETECTED</code>, <code>EDITING</code>, <code>CACHE HIT</code>) keep pill treatment.
                                </p>
                                <div className="p-3.5 bg-zinc-950 border border-zinc-800 rounded-lg space-y-2.5 print-preserve-surface">
                                    <div className="flex flex-wrap items-center gap-2">
                                        <HairlineRow
                                            wrap
                                            dividerClassName="border-zinc-700"
                                            className="text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                                            items={[
                                                <span key="s1" className="text-zinc-200 font-semibold">BEATDOWN HARDCORE</span>,
                                                <span key="s2">SCENE 2</span>,
                                                <span key="l">LABEL</span>,
                                            ]}
                                        />
                                        <Pill tone="primary" variant="outlined" size="xs" className="shrink-0">ROOT</Pill>
                                        <Pill tone="success" variant="outlined" size="xs" className="shrink-0">LIBRARY</Pill>
                                    </div>
                                    <div className="text-[10px] font-mono text-zinc-500">
                                        <ProjectTimestampDisplay formattedDate="27/06/2026 • 8:09 am" dividerClassName="border-zinc-700/80" />
                                    </div>
                                </div>
                            </div>

                            {/* Block 3: Project Metrics & Status (2 Compact Cards) */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <div className={`flex flex-col p-5 border ${SurfaceBorderTokens.structuralDivider} rounded-xl bg-zinc-900/20 space-y-4 zcene-print-keep`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <h4 className="font-medium text-white">Crates Flat-Card Hairline Metrics</h4>
                                        <code className="text-[10px] font-mono text-primary bg-zinc-950 px-1.5 py-0.5 rounded">&lt;ProjectCardMetricRows /&gt;</code>
                                    </div>
                                    <div className="p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 print-preserve-surface">
                                        <ProjectCardMetricRows
                                            sceneCount={2}
                                            rootArtistsCount={3}
                                            recommendedCount={24}
                                            labelCount={8}
                                            deepCutsCount={7}
                                            showResults={true}
                                        />
                                    </div>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Option B two-row editorial layout on flat tinted Grid Cards: row 1 holds scope (<code>SCENES</code>, <code>ROOTS</code>) and row 2 holds results (<code>ARTISTS</code>, <code>LABELS</code>, <code>DEEP CUTS</code>) separated by <code>border-l</code> hairlines with crisp white text and subtle <code>1px</code> text-shadow. Zero capsule fills, gradients, or frosted footer bars.
                                    </p>
                                </div>

                                <div className={`flex flex-col p-5 border ${SurfaceBorderTokens.structuralDivider} rounded-xl bg-zinc-900/20 space-y-4 zcene-print-keep`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <h4 className="font-medium text-white">Project Lifecycle Statuses</h4>
                                        <code className="text-[10px] font-mono text-primary bg-zinc-950 px-1.5 py-0.5 rounded">&lt;ProjectStatusBadge /&gt;</code>
                                    </div>
                                    <div className="flex items-center flex-wrap gap-2.5 p-3.5 bg-zinc-950 rounded-xl border border-zinc-800 print-preserve-surface">
                                        <ProjectStatusBadge status="completed" variant="table" />
                                        <HairlineDivider className="border-zinc-700/80" />
                                        <ProjectStatusBadge status="draft" variant="table" />
                                        <ProjectStatusBadge status="curating" variant="table" />
                                        <ProjectStatusBadge status="failed" variant="table" />
                                        <ProjectStatusBadge status="trashed" daysLeft={24} variant="table" />
                                    </div>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Completed Desktop and Mobile List rows render quiet plain <code>Mapped</code> text (no pill). Outlined <code>rounded-full</code> pills are reserved strictly for lifecycle exceptions: <code>Unmapped</code>, <code>Mapping...</code>, <code>Failed</code>, and Trash retention countdowns.
                                    </p>
                                </div>
                            </div>

                            {/* Block 4: Typographic Watermark Fallback */}
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Typographic Watermark Fallback</h4>
                                <div className="space-y-3">
                                    <p className="text-sm text-zinc-400">Used when a project (Zcene) or artist lacks a valid image. Extracts 1-3 initials and maps them to a subtle, dark gradient with massive, low-opacity text bleeding off the edges to provide texture.</p>
                                    <div className="bg-black/20 p-3 rounded-lg border border-white/5 space-y-1.5 w-fit">
                                        <p className="text-xs font-mono text-zinc-500"><span className="text-zinc-300">Background:</span> bg-gradient-to-br from-zinc-800/40 to-zinc-900/80</p>
                                        <p className="text-xs font-mono text-zinc-500"><span className="text-zinc-300">Typography:</span> text-8xl font-black uppercase</p>
                                        <p className="text-xs font-mono text-zinc-500"><span className="text-zinc-300">Opacity:</span> text-white/10 (Crates) / text-white/5 (sidebar)</p>
                                        <p className="text-xs font-mono text-zinc-500"><span className="text-zinc-300">Alignment:</span> absolute bottom-0 right-0 translate-y-[14%] translate-x-[8%] leading-none</p>
                                    </div>
                                </div>
                                <div className="flex gap-4 mt-4">
                                    <div className="w-24 h-24 rounded-lg bg-gradient-to-br from-zinc-800/40 to-zinc-900/80 border border-white/5 overflow-hidden relative">
                                        <span className="text-5xl font-black text-white/10 uppercase select-none absolute bottom-0 right-0 translate-y-[14%] translate-x-[8%] leading-none">WOC</span>
                                    </div>
                                    <div className="w-24 h-24 rounded-lg bg-gradient-to-br from-zinc-800/40 to-zinc-900/80 border border-white/5 overflow-hidden relative">
                                        <span className="text-5xl font-black text-white/10 uppercase select-none absolute bottom-0 right-0 translate-y-[14%] translate-x-[8%] leading-none">SS</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="buttons">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Buttons</h2>
                        
                        <div className="space-y-24">
                            {/* Button Size Scale */}
                            <div className="p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Button Size Scale</h3>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-3xl mb-8">
                                    Zcene uses a unified 36px (<code className="text-zinc-300">h-9</code>) visual height across desktop and mobile controls while preserving a <strong className="text-white">44px minimum touch target</strong> on mobile via an invisible vertical touch halo (<code className="text-zinc-300">before:-inset-y-1</code>). All interactive buttons use a <strong className="text-white">rounded-xl (12px)</strong> radius for a modern, accessible feel.
                                </p>
                                
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                    <div className="space-y-4 min-w-0 zcene-print-keep">
                                        <div className="h-20 flex items-center justify-center bg-zinc-950 rounded-xl border border-zinc-800 print-preserve-surface">
                                            <Button variant="secondary" size="sm">Small Utility</Button>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest">Small (Utility)</h4>
                                            <p className="text-xs text-zinc-500 mt-1 font-mono"><code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">h-8</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">px-3.5</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">text-xs</code> (32px height) | Radius: 12px (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">rounded-xl</code>)</p>
                                            <p className="text-xs text-zinc-400 mt-2">Used for inline Save / Cancel pairs, tight metadata actions, secondary panel controls, and inline list-expansion toggles without pill-like collapse.</p>
                                        </div>
                                    </div>

                                    <div className="space-y-4 min-w-0 zcene-print-keep">
                                        <div className="h-20 flex items-center justify-center bg-zinc-950 rounded-xl border border-zinc-800 print-preserve-surface">
                                            <Button variant="primary" size="md">Standard CTA</Button>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest">Medium (Standard)</h4>
                                            <p className="text-xs text-zinc-500 mt-1 font-mono"><code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">h-9</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">px-6</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">text-sm</code> (36px visual / 44px mobile touch via <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">before:-inset-y-1</code>) | Radius: 12px (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">rounded-xl</code>)</p>
                                            <p className="text-xs text-zinc-400 mt-2">The default size for most system actions, modal footers, and sidebar controls.</p>
                                        </div>
                                    </div>

                                    <div className="space-y-4 min-w-0 zcene-print-keep">
                                        <div className="h-20 flex items-center justify-center bg-zinc-950 rounded-xl border border-zinc-800 print-preserve-surface">
                                            <button type="button" className="bg-white text-brand-black px-8 py-4 text-base sm:text-lg rounded-xl font-medium">Hero Action</button>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest">Large (Hero)</h4>
                                            <p className="text-xs text-zinc-500 mt-1 font-mono"><code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">px-8</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">py-4</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">text-base sm:text-lg</code> (56px-60px height) | Radius: 12px (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">rounded-xl</code>)</p>
                                            <p className="text-xs text-zinc-400 mt-2">Used exclusively for Landing Page Hero call-to-action sections.</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div className="p-4 bg-primary/5 border border-primary/20 rounded-xl">
                                        <div className="flex items-center gap-2 text-primary mb-1">
                                            <span className="material-symbols-outlined !text-[18px]">info</span>
                                            <span className="text-xs font-semibold uppercase tracking-wider">Accessibility Note</span>
                                        </div>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            <code className="text-zinc-300">&lt;Button size=&quot;md&quot;&gt;</code> renders a unified 36px (<code className="text-zinc-300">h-9</code>) visual height across desktop and mobile with a built-in vertical-only mobile touch halo (<code className="text-zinc-300">before:inset-x-0 before:-inset-y-1 md:before:content-none</code>) providing a 44px tap target without horizontal bleed between adjacent modal buttons, while compact secondary disclosures stay at <code className="text-zinc-300">h-8</code>.
                                        </p>
                                    </div>
                                    <div className="p-4 bg-zinc-950/80 border border-zinc-800 rounded-xl">
                                        <div className="flex items-center gap-2 text-zinc-200 mb-1">
                                            <span className="material-symbols-outlined !text-[18px] text-primary">unfold_more</span>
                                            <span className="text-xs font-semibold uppercase tracking-wider">Inline List Expansion</span>
                                        </div>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Progressive list disclosures reuse <code className="text-primary bg-zinc-900 px-1 py-0.5 rounded">&lt;Button variant=&quot;secondary&quot; size=&quot;sm&quot;&gt;</code> (<code className="text-zinc-300">h-8 px-3.5 rounded-xl</code>, no chevron): <code className="text-zinc-300">Show N more</code> / <code className="text-zinc-300">Show less</code> on <strong>Selected Works</strong> and <strong>Key Catalog Releases</strong>, and <code className="text-zinc-300">Show more (N remaining)</code> on Usage Analytics tables, distinct from full-section <code className="text-zinc-300">expand_more</code> accordions (<strong>Artist Catalog</strong>, <strong>Q&amp;A</strong>). Connections mobile top-drop banners replace button expansion with an overflow-only bottom drag handle and top <code className="text-zinc-300">&lt; ... &gt;</code> entity paging rail.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Toolbar Buttons & Optical Icon Padding */}
                            <div className="p-8 bg-zinc-900/30 rounded-xl border border-zinc-800 space-y-6">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Toolbar Buttons &amp; Optical Icon Padding</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: h-9 (36px Toolbar Parity)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Leading Icon: pl-3 pr-4 gap-1.5</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Trailing Icon: pl-4 pr-3 gap-1.5</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 max-w-3xl leading-relaxed">
                                    Buttons sitting inside unified toolbars alongside <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">ToolbarSearch</code>, <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">&lt;ZineViewMenu /&gt;</code>, or desktop controls use <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">size="toolbar"</code> (<code className="text-zinc-300">h-9</code>) for exact 36px baseline alignment, while standalone form and modal inputs remain <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">InputSizes.md</code> (<code className="text-zinc-300">h-10</code>). Because open-stroke icons (<code className="text-zinc-300">check</code>, <code className="text-zinc-300">edit</code>, <code className="text-zinc-300">close</code>) carry internal em-box side-bearing, pass <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">iconPosition="left"</code> or <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">"right"</code> to trim 4px from the icon edge. Mode toggles (<code className="text-zinc-300">Edit</code> / <code className="text-zinc-300">Done</code>) omit numeric badges and apply <code className="text-zinc-300">-ml-0.5</code> on the leading glyph when centered inside fixed-width mobile buttons (<code className="text-zinc-300">w-[88px]</code>). Floating overlay CTAs (<code className="text-zinc-300">Zine</code> in Deep Cuts and mobile Zine <code className="text-zinc-300">Close</code>) also use <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">size="toolbar"</code> (<code className="text-zinc-300">h-9</code>) with <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">iconPosition="left"</code> (<code className="text-zinc-300">pl-3 pr-4 gap-1.5</code>) and <code className="text-zinc-300">relative before:absolute before:inset-[-4px] before:content-['']</code> to stay visually sleek at 36px while preserving a full 44px mobile touch target.
                                </p>
                                <div className="flex flex-wrap items-center gap-3 bg-zinc-950 p-5 rounded-xl border border-zinc-800 print-preserve-surface">
                                    <Button variant="secondary" size="toolbar" iconPosition="left" className="min-w-[88px]">
                                        <span className="material-symbols-outlined !text-[18px] -ml-0.5">edit</span>
                                        <span>Edit</span>
                                    </Button>
                                    <Button variant="accent" size="toolbar" iconPosition="left" className="min-w-[88px]">
                                        <span className="material-symbols-outlined !text-[18px] -ml-0.5">check</span>
                                        <span>Done</span>
                                    </Button>
                                    <Button variant="primary" size="toolbar" iconPosition="right">
                                        <span>Close</span>
                                        <span className="material-symbols-outlined !text-[18px]">close</span>
                                    </Button>
                                </div>
                            </div>

                            {/* Save as PDF Action (<SaveAsPdfButton />) */}
                            <div className="p-8 bg-zinc-900/30 rounded-xl border border-zinc-800 space-y-6 zcene-print-keep" data-testid="design-system-save-pdf-spec">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Save as PDF Action (&lt;SaveAsPdfButton /&gt;)</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">components/ui/PrintSystem.tsx</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Always print:hidden</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Secondary · h-9</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 max-w-3xl leading-relaxed">
                                    Shared secondary PDF export control matching Zine View across documentation, legal, and statement pages. Desktop renders the full bordered button with <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">picture_as_pdf</code> and <code className="text-zinc-300">Save as PDF</code> label; mobile below <code className="text-zinc-300">sm</code> (640px) compacts to a <code className="text-zinc-300">36x36</code> icon button with a 44px touch halo. Never placed inside the global <code className="text-zinc-300">&lt;Header /&gt;</code>: place right-aligned opposite the page <code className="text-zinc-300">H1</code> on <code className="text-zinc-300">/engine</code>, <code className="text-zinc-300">/design</code>, <code className="text-zinc-300">/help</code>, and <code className="text-zinc-300">/terms</code>; on <code className="text-zinc-300">/analytics</code> place it alongside <code className="text-zinc-300">Admin | Preview</code> in Admin view and right-aligned on the <code className="text-zinc-300">Token Activity | Stack Archive</code> row in User and Preview views.
                                </p>
                                <div className="flex flex-wrap items-center gap-6 bg-zinc-950 p-5 rounded-xl border border-zinc-800 print-preserve-surface">
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Desktop (sm+)</p>
                                        <Button variant="secondary" size="toolbar" iconPosition="left" type="button" tabIndex={-1} className="pointer-events-none">
                                            <span className="material-symbols-outlined !text-[18px] -ml-0.5">picture_as_pdf</span>
                                            <span>Save as PDF</span>
                                        </Button>
                                    </div>
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Mobile (&lt; 640px)</p>
                                        <Button variant="secondary" size="toolbar" type="button" tabIndex={-1} className="w-9 !px-0 justify-center pointer-events-none">
                                            <span className="material-symbols-outlined !text-[18px]">picture_as_pdf</span>
                                        </Button>
                                    </div>
                                    <div className="text-[11px] font-mono text-zinc-400 space-y-1">
                                        <div>Production primitive: <code className="text-primary">&lt;SaveAsPdfButton onClick=&#123;handlePrint&#125; /&gt;</code></div>
                                        <div>Print preview note: live button instances always carry <code className="text-zinc-200">print:hidden</code>.</div>
                                    </div>
                                </div>
                            </div>

                            {/* Primary CTAs */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Primary System CTAs</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 36px (h-9) · 44px mobile touch (before:-inset-y-1)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-6</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    High-impact buttons used for definitive system actions like generating or updating a graph. To ensure maximum visual hierarchy, primary CTAs use pure White, isolating the Brand Yellow for identity and selection states.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900 p-8 rounded-xl border border-zinc-800 print-preserve-surface">
                                     <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status</p>
                                        <Button type="button" variant="primary" size="md" fullWidth>
                                            <span>Create Zcene</span>
                                            <ContextualIndicator size="md" state="on-light">0</ContextualIndicator>
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-white border border-zinc-200"></span>
                                                bg-white
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-brand-black border border-zinc-800"></span>
                                                text-brand-black
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover Status</p>
                                        <Button type="button" variant="primary" size="md" fullWidth className="opacity-90">
                                            <span>Create Zcene</span>
                                            <ContextualIndicator size="md" state="on-light">2</ContextualIndicator>
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                hover:opacity-90
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                transition-opacity
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                        <Button type="button" variant="primary" size="md" fullWidth disabled>
                                            <span>Create Zcene</span>
                                            <ContextualIndicator size="md" state="on-light">0</ContextualIndicator>
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                disabled:opacity-50
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Accent / Active Buttons (Tier 2: Active Modes & Signature Actions) */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Accent / Active Buttons</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Tier 2: Surgical Yellow Active</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Surface: bg-zinc-900</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Border: border-zinc-700</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Sits between <strong>Primary</strong> (pure White definitive submits such as <strong>Create Zcene</strong>, <strong>Save</strong>, and active <strong>+</strong> / <strong>&uarr;</strong> submit icons) and <strong>Secondary</strong> (dark zinc supporting controls). Uses the neutral dark container <code className="text-xs text-primary bg-zinc-950 px-1.5 py-0.5 rounded font-mono">SurfaceBorderTokens.interactiveChromeSelected</code> (<code className="text-xs text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">{SurfaceBorderTokens.interactiveChromeSelected}</code>) via <code className="text-xs text-primary bg-zinc-950 px-1.5 py-0.5 rounded font-mono">variant="accent"</code> with brand yellow strictly isolated to the leading icon glyph (zero translucent yellow button fills) for active modes and filters (<strong>Done</strong> in Edit Zine, active <strong>Filter</strong>, active mobile Search, active <strong>Listen</strong>, and <strong>View Active Curation</strong>).
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900 p-8 rounded-xl border border-zinc-800 print-preserve-surface">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Active Mode (Toolbar)</p>
                                        <div className="flex items-center gap-2.5">
                                            <Button variant="accent" size="toolbar" iconPosition="left" className="min-w-[88px]">
                                                <span className="material-symbols-outlined !text-[18px] -ml-0.5">check</span>
                                                <span>Done</span>
                                            </Button>
                                            <Button variant="accent" size="toolbar" iconPosition="left">
                                                <span className="material-symbols-outlined !text-[18px]">tune</span>
                                                <span>Filter</span>
                                            </Button>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                Button variant="accent"
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Active Icon Toggle (32x32)</p>
                                        <div className="flex items-center gap-3">
                                            <span className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 leading-none ${SurfaceBorderTokens.cardActionSelected}`}>
                                                <span className="material-symbols-outlined !text-lg">tune</span>
                                            </span>
                                            <span className="w-8 h-8 rounded-xl border border-zinc-500 bg-zinc-800 text-primary flex items-center justify-center shrink-0 leading-none scale-105">
                                                <span className="material-symbols-outlined !text-lg">tune</span>
                                            </span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                w-8 h-8 rounded-xl
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                SurfaceBorderTokens.cardActionSelected
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                        <div className="w-fit">
                                            <Button variant="accent" size="toolbar" iconPosition="left" disabled className="min-w-[88px]">
                                                <span className="material-symbols-outlined !text-[18px] -ml-0.5">check</span>
                                                <span>Done</span>
                                            </Button>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                Button variant="accent" disabled
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="mt-6 p-6 bg-zinc-900/60 rounded-xl border border-zinc-800 space-y-4 print-preserve-surface" data-testid="design-system-quiet-reset-spec">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest">Quiet Reset / Clear Actions</h4>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">SurfaceBorderTokens.quietResetAction</span>
                                    </div>
                                    <p className="text-xs text-zinc-400 leading-relaxed max-w-3xl">
                                        Borderless, unboxed neutral utility links shared across <code className="text-zinc-300 font-mono">ZineViewMenu</code> headers, <code className="text-zinc-300 font-mono">FOUNDED</code> / <code className="text-zinc-300 font-mono">ERA</code> slider rails, <code className="text-zinc-300 font-mono">Reset Anchors</code>, <code className="text-zinc-300 font-mono">Filter by Genre</code> <code className="text-zinc-300 font-mono">Clear</code>, and <code className="text-zinc-300 font-mono">ArtworkSwitcherPopover</code> <code className="text-zinc-300 font-mono">Reset to default</code>. Always calm <code className="text-zinc-300 font-mono">text-zinc-400 hover:text-white</code> (never yellow or amber).
                                    </p>
                                    <div className="flex flex-wrap items-center gap-6 bg-zinc-950 px-5 py-3.5 rounded-xl border border-zinc-800">
                                        <button type="button" className={SurfaceBorderTokens.quietResetAction}>Reset</button>
                                        <button type="button" className={SurfaceBorderTokens.quietResetAction}>Clear</button>
                                        <button type="button" className={SurfaceBorderTokens.quietResetAction}>Reset Anchors</button>
                                        <button type="button" className={SurfaceBorderTokens.quietResetAction}>Reset to default</button>
                                    </div>
                                </div>
                            </div>

                            {/* Secondary Buttons (Bordered Utility & Catalog Actions) */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Secondary Buttons</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 36px (h-9) · 44px mobile touch (before:-inset-y-1)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-6</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Solid dark-background buttons with defined 1px borders used as our standard secondary interactive buttons across the application, including panel utility actions and external catalog links (e.g. <strong>Official Website</strong>, <strong>Watch on YouTube</strong> in the Deep Cuts panel). They provide distinct visual substance and structure.
                                    <br /><br />
                                    While these buttons default to center alignment, they fully support structural overrides (e.g., <code className="text-zinc-300">w-full justify-start</code>) for contextual uses like vertical catalog menus. This ensures layout flexibility without creating bespoke tokens.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900 p-8 rounded-xl border border-zinc-800 print-preserve-surface">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status</p>
                                        <Button variant="secondary" className="w-full justify-start">
                                            <span className="material-symbols-outlined !text-[18px]">public</span>
                                            <span>Official Website</span>
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                Button variant="secondary"
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover / Active Status</p>
                                        <Button variant="secondary" className="w-full justify-start border-zinc-600 bg-zinc-800 text-white scale-95">
                                            <span className="material-symbols-outlined !text-[18px]">play_circle</span>
                                            <span>Watch on YouTube</span>
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-zinc-600"></span>
                                                hover styles via Button component
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                        <Button variant="secondary" disabled className="w-full justify-start">
                                            <span className="material-symbols-outlined !text-[18px]">public</span>
                                            <span>Official Website</span>
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                Button variant="secondary" disabled
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Instant Q&A Query Chips */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Instant Q&amp;A Query Chips</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 9999px / rounded-full</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-4 py-1.5</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 12px / text-xs</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Specialized context-aware controls used in the Deep Cuts investigation panel. On Artist cards, the interactive connection dropdown leads above the preset pills so users can immediately inspect any direct peer, Project Root, or cross-scene artist, followed by available (outline) and spent (dimmed) pills.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Interactive Connection Dropdown</p>
                                        <div className={`relative w-full max-w-full ${demoQaConnectionMenuOpen ? 'z-50' : 'z-10'}`}>
                                            <button
                                                type="button"
                                                onClick={() => setDemoQaConnectionMenuOpen(prev => !prev)}
                                                aria-haspopup="listbox"
                                                aria-expanded={demoQaConnectionMenuOpen}
                                                className={`w-fit max-w-full inline-flex items-center gap-2 px-4 py-1.5 text-xs border rounded-full transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 ${
                                                    demoQaConnectionMenuOpen
                                                        ? `${SurfaceBorderTokens.interactiveChromeOpen} text-white`
                                                        : `${SurfaceBorderTokens.interactiveChrome} text-zinc-300 hover:text-white`
                                                }`}
                                            >
                                                <span className="truncate">What is the connection to...</span>
                                                <span className={`material-symbols-outlined !text-[14px] shrink-0 text-zinc-400 transition-transform duration-150 ${demoQaConnectionMenuOpen ? 'rotate-180' : ''}`}>expand_more</span>
                                            </button>
                                            {demoQaConnectionMenuOpen && (
                                                <div
                                                    role="listbox"
                                                    aria-label="Select artist to compare"
                                                    className="absolute left-0 top-full mt-1.5 z-[70] min-w-60 w-max max-w-full rounded-xl border border-zinc-700 bg-zinc-950 shadow-2xl antialiased"
                                                >
                                                    <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5 rounded-xl bg-zinc-950 scrollbar-thin scrollbar-thumb-zinc-800">
                                                        <div className="px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                                                            Direct Connections
                                                        </div>
                                                        {['Spaced', 'Buggin'].map(peer => (
                                                            <button
                                                                key={peer}
                                                                type="button"
                                                                role="option"
                                                                onClick={() => setDemoQaConnectionMenuOpen(false)}
                                                                className="w-full text-left px-3.5 py-2.5 rounded-lg text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-200 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                                                            >
                                                                <span className="truncate min-w-0">{peer}</span>
                                                            </button>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                w-fit max-w-full · min-w-60 popover
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                focus:ring-primary
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Available Action</p>
                                        <button className="px-4 py-1.5 text-xs text-zinc-400 border border-zinc-700 bg-zinc-900 rounded-full hover:bg-zinc-800 hover:text-white transition-colors">
                                            What sound do they have?
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                bg-zinc-900 border-zinc-700
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-400 border border-zinc-500"></span>
                                                text-zinc-400
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Spent / Clicked Status</p>
                                        <button className="px-4 py-1.5 text-xs text-zinc-600 border border-zinc-800 rounded-full bg-zinc-950 flex items-center gap-1.5 cursor-default">
                                            Their role here?
                                            <span className="material-symbols-outlined !text-[12px]">check</span>
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-950 border border-zinc-800"></span>
                                                bg-zinc-950 border-zinc-800
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-600 border border-zinc-700"></span>
                                                text-zinc-600
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Tertiary / Ghost Buttons */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Tertiary / Ghost Buttons</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 36px (h-9) · 44px mobile touch (before:-inset-y-1)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-6 (or !px-4 in modal footers)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Transparent text-only buttons used for low-emphasis secondary/tertiary interactions and modal dismissals (e.g. <strong>Cancel</strong> buttons in dialogs and prompt overlays, trimmed with <code className="text-zinc-300">!px-4</code> where footer horizontal space is tight). Designed to recede visually so Primary and Secondary actions retain focus.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status</p>
                                        <Button type="button" variant="ghost" size="md" fullWidth>
                                            Cancel
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-400 border border-zinc-500"></span>
                                                text-zinc-400
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover / Active Status</p>
                                        <Button type="button" variant="ghost" size="md" fullWidth className="bg-zinc-800/50 text-white">
                                            Cancel
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-transparent"></span>
                                                hover:bg-zinc-800/50
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-white border border-zinc-300"></span>
                                                hover:text-white
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                        <Button type="button" variant="ghost" size="md" fullWidth disabled>
                                            Cancel
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-600 border border-zinc-700"></span>
                                                text-zinc-600
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                opacity-50
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Support Outline */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Brand Support Action</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 36px (h-9) · 44px mobile touch</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-6 (or px-3.5 sm)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / 12px</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    The outline variant reserved for high-level secondary actions on dark surfaces. It maintains crisp visibility without competing with primary white CTAs or workspace controls.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status</p>
                                        <div className="w-fit">
                                            <Button variant="outline">
                                                Explore Features
                                            </Button>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-transparent border border-white"></span>
                                                Button variant="outline"
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover Status</p>
                                        <Button type="button" variant="outline" className="bg-white/10">
                                            Explore Features
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-white/10 border border-white"></span>
                                                hover:bg-white/10
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Compact Header Utility Controls */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Compact Header Utility Controls</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 28px (h-7)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-2.5</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 11px</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Compact panel sub-header utility controls used where full <code className="text-zinc-300">h-8</code> buttons would crowd tight section titles. <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Library [1084]</code> and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Import Library</code> in the Roots panel standardize on <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">h-7 px-2.5 rounded-xl text-[11px]</code>.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                     <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status (Populated)</p>
                                        <button type="button" className="h-7 flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white transition-all text-[11px] font-medium whitespace-nowrap">
                                            <LibraryIcon className="w-3.5 h-3.5 text-zinc-400" />
                                            <span>Library</span>
                                            <ContextualIndicator size="sm" state="passive">1084</ContextualIndicator>
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                h-7 px-2.5 rounded-xl
                                            </span>
                                        </div>
                                     </div>
                                     <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover Status (Empty Library)</p>
                                        <button type="button" className="h-7 flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-600 bg-zinc-800 text-white transition-all text-[11px] font-medium whitespace-nowrap">
                                            <span className="material-symbols-outlined !text-[14px]">upload</span>
                                            <span>Import Library</span>
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-zinc-600"></span>
                                                bg-zinc-800 border-zinc-600
                                            </span>
                                        </div>
                                     </div>
                                     <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                        <button type="button" disabled className="h-7 flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-800 bg-zinc-900/50 text-zinc-500 opacity-50 cursor-not-allowed text-[11px] font-medium whitespace-nowrap">
                                            <LibraryIcon className="w-3.5 h-3.5 text-zinc-500" />
                                            <span>Library</span>
                                            <ContextualIndicator size="sm" state="passive">0</ContextualIndicator>
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                disabled:opacity-50
                                            </span>
                                        </div>
                                     </div>
                                </div>
                            </div>

                            {/* Scene Tags (Interactive) */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Scene Tags (Interactive)</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 34px</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-4 py-1.5</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm (icon: 14px)</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Used within Deep Cuts <strong>Scene Circle</strong> to let users stash related artists or jump directly to artists already on the map. Uses title-case <code className="text-zinc-300">text-sm</code> labels with <code className="text-zinc-300">StackIcon</code> (off-map stashable) or monochrome <code className="text-zinc-300">bg-zinc-800</code> + yellow <code className="text-zinc-300">check_circle</code> (active on map).
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Stashable (Off-Map)</p>
                                        <button type="button" className="border border-zinc-800 bg-zinc-900/50 text-zinc-400 hover:text-white hover:bg-zinc-800 hover:border-zinc-700 py-1.5 px-4 transition-all text-sm flex items-center gap-1.5 rounded-xl cursor-pointer">
                                            <span className="truncate tracking-normal">Sunny Day Real Estate</span>
                                            <StackIcon className="!text-[14px] opacity-70" />
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-800"></span>
                                                border-zinc-800 bg-zinc-900/50
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover / Active</p>
                                        <button type="button" className="border border-zinc-700 bg-zinc-800 text-white py-1.5 px-4 transition-all text-sm flex items-center gap-1.5 rounded-xl scale-95">
                                            <span className="truncate tracking-normal">Sunny Day Real Estate</span>
                                            <StackIcon className="!text-[14px] opacity-70" />
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-zinc-700"></span>
                                                bg-zinc-800 border-zinc-700
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">In Graph (Jump to Node)</p>
                                        <button type="button" className="border border-zinc-700 bg-zinc-800 text-white hover:bg-zinc-700 py-1.5 px-4 transition-all text-sm flex items-center gap-1.5 rounded-xl cursor-pointer">
                                            <span className="truncate tracking-normal">Jimmy Eat World</span>
                                            <span className="material-symbols-outlined !text-[14px] text-primary">check_circle</span>
                                        </button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-zinc-700"></span>
                                                bg-zinc-800 text-white
                                            </span>
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-primary border border-primary/20"></span>
                                                check_circle text-primary
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Bordered Variant */}
                            <div className="mt-16 mb-16">
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Bordered Variant</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Size: 32x32px (w-8 h-8)</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl leading-relaxed">
                                    Used for structural actions like Deep Cuts utilities (e.g. Save to My Stack, Markers, Sticky Note, Pin). Idle controls consume <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.cardActionIdle</code> (<code className="text-zinc-300">border-zinc-800 text-zinc-400</code>) and active/populated toggles consume <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.cardActionSelected</code> (<code className="text-zinc-300">bg-zinc-900 border-zinc-700 text-primary</code>).
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                    <div className="flex flex-col items-center gap-4">
                                        <button className={`w-8 h-8 flex flex-shrink-0 items-center justify-center border rounded-xl leading-none shadow-lg transition-colors ${SurfaceBorderTokens.cardActionIdle}`}>
                                            <span className="material-symbols-outlined !text-[18px]">settings</span>
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-950 border border-zinc-800"></span>
                                                    border-zinc-800
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-400 border border-zinc-500"></span>
                                                    text-zinc-400
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-center gap-4">
                                        <button className="w-8 h-8 flex flex-shrink-0 items-center justify-center border border-zinc-700 rounded-xl leading-none text-white bg-zinc-800 transition-colors shadow-lg">
                                            <span className="material-symbols-outlined !text-[18px]">settings</span>
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover / Active Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-zinc-700"></span>
                                                    bg-zinc-800 border-zinc-700
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-white border border-zinc-300"></span>
                                                    text-white
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-center gap-4">
                                        <button className={`w-8 h-8 flex flex-shrink-0 items-center justify-center border rounded-xl leading-none shadow-lg transition-colors ${SurfaceBorderTokens.cardActionSelected}`}>
                                            <span className="material-symbols-outlined !text-[18px]">settings</span>
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Selected Toggle Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-700"></span>
                                                    bg-zinc-900 border-zinc-700
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-primary border border-primary/80"></span>
                                                    text-primary
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-center gap-4">
                                        <button disabled className="w-8 h-8 flex flex-shrink-0 items-center justify-center border border-zinc-800 rounded-xl leading-none text-zinc-600 bg-zinc-900 shadow-lg opacity-50 cursor-not-allowed">
                                            <span className="material-symbols-outlined !text-[18px]">settings</span>
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-900 border border-zinc-800"></span>
                                                    bg-zinc-900 border-zinc-800
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-600 border border-zinc-700"></span>
                                                    text-zinc-600
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Borderless Variant */}
                            <div className="mb-16">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Borderless Variant (&lt;BackButton /&gt; &amp; Icon Toggles)</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Size: w-9 h-9 md:w-8 md:h-8</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Touch Buffer: before:inset-[-4px]</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Icon: 18px</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-8 max-w-3xl leading-relaxed">
                                    Canonical primitive for the top-left header <code className="text-zinc-300">&lt;BackButton /&gt;</code> (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">&lt;ArrowLeft size=&#123;18&#125; strokeWidth=&#123;2&#125; /&gt;</code>) and the mobile <code className="text-zinc-300">&lt;Header /&gt;</code> 3-dot overflow trigger (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">&lt;MoreVertical size=&#123;18&#125; /&gt;</code>) via governed tokens <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">HeaderGhostIconButtonStyles</code> / <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">HeaderGhostIconButtonOpenStyles</code> (<code className="text-zinc-300">w-9 h-9 rounded-xl</code> with <code className="text-zinc-300">before:inset-[-4px]</code> for a full 44x44px touch target). Also governs panel expand/collapse toggles, collapsed rail scene jumps and steppers (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">RailGhostButtonStyles</code> / <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">RailGhostButtonSelectedStyles</code>), and card menus. Completely flat at rest with zero border or fill, revealing a crisp <code className="text-zinc-300">bg-zinc-800 text-white</code> pill on hover, active, or open state, with a <code className="text-primary">focus-visible:ring-1 focus-visible:ring-primary/70</code> keyboard ring. Selected rail toggles signal focus solely via <code className="text-primary">text-primary</code>. Destructive composer actions (such as Note Composer&apos;s far-left <code className="text-zinc-300">Trash2</code> remove icon) follow this borderless <code className="text-zinc-300">32x32px</code> pattern (<code className="text-zinc-300">text-zinc-500 hover:text-red-400 hover:bg-zinc-800/80</code>) so they stay visually quiet beside primary <code className="text-zinc-300">Save</code> actions.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8 bg-zinc-900/30 p-8 rounded-xl border border-zinc-800">
                                    <div className="flex flex-col items-center gap-4">
                                        <div className="flex items-center gap-2">
                                            <BackButton onClick={() => {}} label="Back" />
                                            <button type="button" className={HeaderGhostIconButtonStyles} aria-label="Menu" title="Menu">
                                                <MoreVertical size={18} />
                                            </button>
                                        </div>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status (Header Ghost)</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-400 border border-zinc-500"></span>
                                                    text-zinc-400
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-center gap-4">
                                        <button type="button" className={HeaderGhostIconButtonOpenStyles} aria-label="Open menu">
                                            <MoreVertical size={18} />
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover / Active / Open Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-transparent"></span>
                                                    bg-zinc-800
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-white border border-zinc-300"></span>
                                                    text-white
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-center gap-4">
                                        <button type="button" className={`${RailGhostButtonSelectedStyles} font-mono text-xs font-semibold tabular-nums`} aria-label="Selected scene 1">
                                            1
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Selected Toggle Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-transparent border border-zinc-700"></span>
                                                    bg-transparent
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-primary border border-primary/80"></span>
                                                    text-primary
                                                </span>
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-800 border border-transparent"></span>
                                                    hover:bg-zinc-800
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex flex-col items-center gap-4">
                                        <button type="button" disabled className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-600 opacity-50 cursor-not-allowed">
                                            <ArrowLeft size={18} strokeWidth={2} />
                                        </button>
                                        <div className="flex flex-col items-center gap-2">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                            <div className="flex flex-wrap justify-center gap-1.5">
                                                <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                    <span className="w-2 h-2 rounded-sm bg-zinc-600 border border-zinc-700"></span>
                                                    text-zinc-600
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Destructive Buttons */}
                            <div className="space-y-8">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Destructive Buttons</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 36px (h-9) · 44px mobile touch (before:-inset-y-1)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-6</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    Irreversible confirmations (<strong>Delete Forever</strong>, <strong>Move to Trash</strong>, <strong>Exit without Saving</strong>, <strong>Clear</strong>) use <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded font-mono">&lt;Button variant=&quot;destructive&quot; size=&quot;md&quot;&gt;</code> (<code className="text-zinc-300">bg-red-500 hover:bg-red-600 text-white</code>). Secondary soft-red outlined triggers (<strong>Clear Library</strong>, <strong>Overwrite Existing</strong>, <strong>Remove</strong>) pair <code className="text-zinc-300">border-red-500/50 bg-red-500/10 text-red-400</code> with explicit <code className="text-zinc-300">h-9 rounded-xl</code> height parity (or <code className="text-zinc-300">h-8 rounded-xl</code> inside cards) and a vertical 44px mobile touch halo (<code className="text-zinc-300">before:-inset-y-1</code>).
                                </p>
                                <div className="bg-zinc-900/30 p-8 rounded-xl border border-zinc-800 space-y-6">
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Default Status</p>
                                        <Button type="button" variant="destructive" size="md" fullWidth>
                                            Delete Forever
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-red-500 border border-red-400"></span>
                                                bg-red-500 text-white
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Hover Status</p>
                                        <Button type="button" variant="destructive" size="md" fullWidth className="bg-red-600">
                                            Delete Forever
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                                <span className="w-2 h-2 rounded-sm bg-red-600 border border-red-500"></span>
                                                hover:bg-red-600
                                            </span>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled Status</p>
                                        <Button type="button" variant="destructive" size="md" fullWidth disabled>
                                            Delete Forever
                                        </Button>
                                        <div className="flex flex-wrap gap-1.5 pt-2">
                                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500">
                                                disabled:opacity-50
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="border-t border-zinc-800/80 pt-6 space-y-4" data-testid="design-system-soft-destructive-specimen">
                                    <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Secondary Soft-Red Outlined Trigger (Clear Library / Remove)</p>
                                    <div className="flex flex-wrap items-center gap-3">
                                        <button
                                            type="button"
                                            className="relative h-9 px-4 text-xs font-medium rounded-xl border border-red-500/50 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-[color,background-color,border-color,opacity,transform] touch-manipulation inline-flex items-center justify-center active:scale-95 shrink-0 leading-none cursor-pointer before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                                        >
                                            Clear Library
                                        </button>
                                        <button
                                            type="button"
                                            className="h-8 pl-2.5 pr-3.5 gap-1.5 text-xs font-medium rounded-xl border border-red-500/50 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-[color,background-color,border-color,opacity,transform] touch-manipulation inline-flex items-center justify-center active:scale-95 shrink-0 leading-none cursor-pointer"
                                        >
                                            <span className="material-symbols-outlined !text-[14px]">close</span>
                                            <span>Remove</span>
                                        </button>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <span className="px-1.5 py-0.5 rounded-md bg-zinc-950 border border-zinc-800 text-[9px] font-mono text-zinc-500 flex items-center gap-1.5">
                                            <span className="w-2 h-2 rounded-sm bg-red-500/15 border border-red-500/50"></span>
                                            border-red-500/50 bg-red-500/10 text-red-400
                                        </span>
                                    </div>
                                </div>
                                </div>
                            </div>

                            {/* Pinned Split-Flex Footer Placement Logic */}
                            <div className="p-8 bg-zinc-950 rounded-xl border border-zinc-800">
                                <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest mb-4">Placement Strategy: Pinned Split-Flex Footer</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                    Inside the 3-zone split-flex ROOTS panel, the primary <strong>Create / Update Zcene</strong> CTA is permanently pinned in a non-scrolling footer (<code className="text-xs bg-zinc-900 text-primary px-1.5 py-0.5 font-mono">roots-pinned-cta-footer</code>) beneath the scrollable Route / Stops scene card stack.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mt-6">
                                    <div className="space-y-2">
                                        <p className="text-sm text-primary font-semibold">Behavior</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Scene cards and Anchors scroll independently in the middle flex-1 region while the primary Create / Update Zcene button remains anchored and reachable without scrolling past long scene stacks.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <p className="text-sm text-zinc-500 font-semibold">Safe-Area Docking</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">On mobile viewports, safe-area bottom padding docks the pinned CTA footer cleanly above the floating bottom navigation bar, while portaled dropdowns auto flip-up above the footer at z-[90].</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="cards-crates">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Cards &amp; Crates</h2>
                        <div className="space-y-16">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Crates Grid View organizes Zcene projects into record-crate genre compartments housing live <code className="text-xs text-primary bg-zinc-950 px-1.5 py-0.5 rounded font-mono">&lt;DashboardProjectCard /&gt;</code> tiles. For tabular &amp; compact list views of the same project data, see{' '}
                                <a href="#lists" onClick={(e) => handleNavClick(e, 'lists')} className="text-primary hover:underline">
                                    Tables &amp; Lists
                                </a>.
                            </p>

                            {/* Project Card: Grid View Preview (Live <DashboardProjectCard />) */}
                            <div className="space-y-4">
                                <div className="border-b border-zinc-800 pb-4">
                                    <div className="flex items-center gap-3">
                                        <span className="material-symbols-outlined text-primary">grid_view</span>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Project Card: Grid View Preview</h3>
                                    </div>
                                    <p className="text-sm text-zinc-400 mt-2 leading-relaxed max-w-3xl">
                                        Live <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;DashboardProjectCard /&gt;</code> specimen (<code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">rounded-2xl</code>, 16px card radius with <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">rounded-[15px]</code> inner artwork and uniform flat <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">bg-zinc-950/55</code> tint, zero gradients or frosted footers). Hover uses smooth artwork zoom (<code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">scale-[1.06]</code> to <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">group-hover:scale-[1.09]</code> via <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">transition-[transform,scale] duration-300 ease-out</code>) paired with a neutral <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">hover:border-white/25</code> edge, while reserving yellow strictly for keyboard <code className="text-xs text-primary bg-zinc-800 px-1 rounded">focus-visible</code> accessibility. Card metrics render via <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ProjectCardMetricRows /&gt;</code> in two compact hairline rows (<code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">SCENES | ROOTS</code> above <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">ARTISTS | LABELS | DEEP CUTS</code>) with crisp white text and subtle <code>1px</code> text-shadow, paired with a hairline <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">EDITED</code> date and time timestamp. Completed cards suppress a redundant <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Mapped</code> chip via <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ProjectStatusBadge variant=&quot;card&quot; /&gt;</code>, reserving card header status badges for <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Unmapped</code>, active <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">curating</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Failed</code>, and Trash <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">N DAYS LEFT</code>.
                                    </p>
                                </div>

                                {/* Live Production Card Specimen */}
                                <div className="w-full md:w-fit">
                                    <DashboardProjectCard
                                        project={DEMO_DESIGN_SYSTEM_PROJECT}
                                        onSelectProject={() => {}}
                                        activeMenuId={demoCardMenuId}
                                        setActiveMenuId={setDemoCardMenuId}
                                        handleRenameClick={() => {}}
                                        setProjectToDelete={() => {}}
                                        onShareProject={() => {}}
                                        onDuplicateProject={() => {}}
                                    />
                                    <p className="text-[10px] text-zinc-500 font-mono mt-2">
                                        Row 1: SCENES | ROOTS · Row 2: ARTISTS | LABELS | DEEP CUTS
                                    </p>
                                </div>
                            </div>

                            {/* ── Genre Compartment Folder Tab System ── */}
                            <div className="space-y-8">
                                <div className="border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Genre Compartment Folder Tab System</h3>
                                    <p className="text-sm text-zinc-400 mt-2 leading-relaxed max-w-3xl">
                                        Used in the Crates Grid View to organize projects into colored genre crates. It employs a skeuomorphic folder-like layout with an index tab aligned on the top-left edge and a subtle 20% tinted shell (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">${'{'}crateColor{'}'}33</code>). To maintain a seamless folder join, both the tab and compartment share <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">border-zinc-800</code>.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                                    {/* Visual Harmonization Specs */}
                                    <div className="space-y-4">
                                        <h4 className="text-base font-medium text-white flex items-center gap-2">
                                            <span className="material-symbols-outlined text-primary">analytics</span>
                                            Visual &amp; Code Configuration
                                        </h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            The folder compartment relies on absolute positioning of the index tab relative to the compartment container. The left edge of the tab is offset by <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">left-[-1px]</code>, overlaying and hiding the container&apos;s top-left corner border. By enforcing a solid <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">border-zinc-800</code> on both components, the seam merges cleanly.
                                        </p>
                                        <p className="text-sm text-zinc-400 leading-relaxed mt-3">
                                            To prevent trailing voids on ultra-wide desktop monitors while guaranteeing strict container margins on mobile and tablet screens, crate folders use <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">w-full md:w-fit max-w-full min-w-0</code>. Card grid columns map responsively and stay capped at 3 columns inside crates (1 column on mobile, 2 on <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">md:</code> 768px+, 3 on <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">xl:</code> 1280px+) with balanced vinyl-sleeve card bounds: single-column <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">w-full h-[212px]</code> (~3:2) on mobile and <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">md:w-[276px] md:h-[220px]</code> (~5:4) with <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">p-4</code> padding and two single-line hairline metric rows (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">ProjectCardMetricRows</code>) on desktop. At 1280px and 1440px, two 2-card crates (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">594px</code> each) or a 3-card + 1-card crate (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">886px + 302px</code>) pair side-by-side cleanly (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">1220px</code> total). <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">&lt;CreateProjectCard /&gt;</code> mirrors the 1-card crate silhouette (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">h-[236px] md:h-[244px] w-full md:w-[300px]</code>), uses neutral hover (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">hover:border-zinc-600</code>) when idle, and reserves yellow (<code className="text-xs bg-zinc-950 text-primary px-1 rounded">border-primary/40 hover:border-primary/70</code>) for active curation lock and keyboard <code className="text-xs bg-zinc-950 text-primary px-1 rounded">focus-visible</code>; Trash Grid View matches card spacing with <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">xl:grid-cols-4 gap-4 w-full md:w-fit</code>. Concentric corner math holds cleanly across both mobile and desktop: 16px card (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">rounded-2xl</code>) + 12px bezel padding (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">p-3</code>) yields exact 28px outer crate corners (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">rounded-tr-[28px] rounded-b-[28px]</code>), keeping <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">rounded-tl-none</code> under the 12px (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">rounded-t-xl</code>) genre tab. Under V49.11, <code className="text-xs bg-zinc-950 text-primary px-1 rounded">packCratesForRecentGrid</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">utils/cratePacking.ts</code>) applies Option A horizontal shelf packing strictly on <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">Recent</code> Grid View via <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">ResizeObserver</code> exact widths (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">302px / 594px / 886px</code> + <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">32px</code> gap), keeping the most recently edited crate anchored top-left, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">&lt;CreateProjectCard /&gt;</code> trailing, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">Recent</code> List strictly chronological, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1 rounded">A-Z</code> strictly alphabetical in both views, while <code className="text-xs bg-zinc-950 text-primary px-1 rounded">getDefaultCrateColorForBucket</code> hashes genre names deterministically so uncustomized crate colors stay stable across sorts, views, and resizes.
                                        </p>
                                        <div className="space-y-4 pt-2">
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Compartment Container Classes</p>
                                                <code className="text-xs font-mono text-primary bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 block overflow-x-auto whitespace-nowrap">
                                                    w-full md:w-fit max-w-full rounded-tr-[28px] rounded-b-[28px] rounded-tl-none border border-zinc-800 p-3 relative min-w-0
                                                </code>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Card Wrapper Classes</p>
                                                <code className="text-xs font-mono text-primary bg-zinc-950 border border-zinc-800 rounded-lg px-4 py-3 block overflow-x-auto whitespace-nowrap">
                                                    grid gap-3 md:gap-4 w-full md:w-fit max-w-full (mapped: grid-cols-1 md:grid-cols-2 xl:grid-cols-3)
                                                </code>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Index Tab Classes</p>
                                                <code className="text-xs font-mono text-primary bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 block overflow-x-auto whitespace-nowrap">
                                                    w-[160px] border-t border-l border-r border-zinc-800 rounded-t-xl text-[9px] font-mono absolute -top-[24.5px] left-[-1px] pl-3 pr-1.5 py-1 h-[25px]
                                                </code>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Live Colored Crate Compartment Visual Preview */}
                                    <div className="space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Live Colored Crate Preview</p>
                                        <div className="p-8 bg-zinc-900 rounded-2xl border border-zinc-800 flex justify-center print-preserve-surface">
                                            <div
                                                className="w-full md:w-fit max-w-full rounded-tr-[28px] rounded-b-[28px] rounded-tl-none border border-zinc-800 p-3 relative mt-6 min-w-0"
                                                style={{ backgroundColor: '#ec489933' }}
                                            >
                                                {/* Colored Index Tab */}
                                                <div
                                                    className="w-[160px] text-white border-t border-l border-r border-zinc-800 rounded-t-xl text-[9px] font-mono absolute -top-[24.5px] left-[-1px] pl-3 pr-1.5 py-1 flex items-center justify-between h-[25px] z-10 select-none"
                                                    style={{ backgroundColor: '#ec4899' }}
                                                >
                                                    <div className="truncate text-ellipsis whitespace-nowrap uppercase tracking-widest font-bold">
                                                        POST HARDCORE
                                                    </div>
                                                    <div className="flex items-center">
                                                        <span className="material-symbols-outlined !text-[16px] text-white/80">more_horiz</span>
                                                    </div>
                                                </div>

                                                {/* Live DashboardProjectCard inside this tinted crate compartment */}
                                                <div className="grid grid-cols-1 gap-3 md:gap-4 w-full md:w-fit">
                                                    <DashboardProjectCard
                                                        project={DEMO_DESIGN_SYSTEM_PROJECT}
                                                        onSelectProject={() => {}}
                                                        activeMenuId={demoCrateCardMenuId}
                                                        setActiveMenuId={setDemoCrateCardMenuId}
                                                        handleRenameClick={() => {}}
                                                        setProjectToDelete={() => {}}
                                                        onShareProject={() => {}}
                                                        onDuplicateProject={() => {}}
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* ── Crate Color Picker Popover & Swatch System ── */}
                            <div className="space-y-8">
                                <div className="border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Crate Color Picker Popover &amp; Swatch System</h3>
                                    <p className="text-sm text-zinc-400 mt-2 leading-relaxed max-w-3xl">
                                        Triggered by clicking or tapping a genre crate tab. Uses 24px (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">w-6 h-6</code>) color swatches with active ring indicators and checkmarks. To prevent horizontal viewport clipping on mobile screens (&lt; 400px), crate color picker popovers MUST be anchored at <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">left-0</code> relative to the index tab (rather than <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">right-0</code>), ensuring the popover expands inward across the crate folder container.
                                    </p>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                                    {/* Color Swatch Configuration */}
                                    <div className="space-y-4">
                                        <h4 className="text-base font-medium text-white flex items-center gap-2">
                                            <span className="material-symbols-outlined text-primary">palette</span>
                                            Swatch &amp; Popover Configuration
                                        </h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Swatches use 24×24px visual bounds with invisible <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">before:inset-[-4px]</code> touch expansion buffers. With <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">gap-2.5</code> (10px) spacing, this leaves a clean 2px non-overlapping hit buffer between adjacent swatches. Active swatches display a high-contrast white focus ring and contrast-checked micro icon.
                                        </p>
                                        <div className="space-y-4 pt-2">
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Popover Container Classes</p>
                                                <code className="text-xs font-mono text-primary bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 block overflow-x-auto whitespace-nowrap">
                                                    absolute top-full left-0 mt-1.5 p-2.5 bg-brand-black border border-white/10 rounded-xl shadow-2xl z-[70] flex items-center gap-2.5 max-w-[calc(100vw-2rem)]
                                                </code>
                                            </div>
                                            <div>
                                                <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Swatch Button Classes</p>
                                                <code className="text-xs font-mono text-primary bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 block overflow-x-auto whitespace-nowrap">
                                                    w-6 h-6 rounded-full shrink-0 relative cursor-pointer before:absolute before:inset-[-4px] ring-2 ring-white
                                                </code>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Live Popover Specimen */}
                                    <div className="space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Live Popover Specimen</p>
                                        <div className="p-8 bg-zinc-900 rounded-2xl border border-zinc-800 flex justify-center print-preserve-surface">
                                            <div className="relative pt-6">
                                                {/* Specimen Index Tab */}
                                                <div className="w-[160px] bg-[#ec4899] text-white border-t border-l border-r border-zinc-800 rounded-t-xl text-[9px] font-mono absolute top-0 left-0 pl-3 pr-1.5 py-1 flex items-center justify-between h-[25px] select-none">
                                                    <div className="truncate text-ellipsis whitespace-nowrap uppercase tracking-widest font-bold">
                                                        POST HARDCORE
                                                    </div>
                                                    <div className="flex items-center">
                                                        <span className="material-symbols-outlined !text-[16px]">more_horiz</span>
                                                    </div>
                                                </div>

                                                {/* Specimen Open Popover */}
                                                <div className="p-2.5 bg-brand-black border border-white/10 rounded-xl shadow-2xl shadow-black flex items-center gap-2.5 mt-2">
                                                    {[
                                                        { name: 'purple', class: 'bg-[#a855f7]' },
                                                        { name: 'teal', class: 'bg-[#2dd4bf]' },
                                                        { name: 'sky', class: 'bg-[#38bdf8]' },
                                                        { name: 'indigo', class: 'bg-[#6366f1]' },
                                                        { name: 'pink', class: 'bg-[#ec4899]', active: true },
                                                        { name: 'orange', class: 'bg-[#f97316]' },
                                                        { name: 'black', class: 'bg-[#18181b] border border-zinc-700' },
                                                        { name: 'white', class: 'bg-[#f4f4f5]' }
                                                    ].map(s => (
                                                        <div
                                                            key={s.name}
                                                            className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center relative cursor-pointer ${s.class} ${s.active ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105' : 'opacity-85'}`}
                                                        >
                                                            {s.active && (
                                                                <span className="material-symbols-outlined !text-[13px] font-bold text-white">
                                                                    check
                                                                </span>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="contextual-indicators">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Contextual Indicators</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Standardized counters rendered via <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">&lt;ContextualIndicator /&gt;</code> in headers, utility bars, Anchors drawers, and primary CTAs. All three sizes follow strict monochrome Action / Passive color logic with proportional rounded-square radii (~25% to 30% corner ratio) so Small, Medium, and Large share the same crisp silhouette instead of collapsing into circles.
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                 <div className={`p-6 bg-zinc-900 border ${SurfaceBorderTokens.structuralDivider} rounded-xl flex flex-col items-center gap-4`}>
                                    <ContextualIndicator size="lg" state="action">12</ContextualIndicator>
                                    <div className="text-center">
                                        <p className="text-sm font-medium text-white">Large (32px)</p>
                                        <p className="text-xs text-zinc-500 mt-1">Action State | rounded-lg (8px)</p>
                                    </div>
                                 </div>
                                 <div className={`p-6 bg-zinc-900 border ${SurfaceBorderTokens.structuralDivider} rounded-xl flex flex-col items-center gap-4`}>
                                    <ContextualIndicator size="md" state="action">8</ContextualIndicator>
                                    <div className="text-center">
                                        <p className="text-sm font-medium text-white">Medium (20px)</p>
                                        <p className="text-xs text-zinc-500 mt-1">Action State | rounded-md (6px)</p>
                                    </div>
                                 </div>
                                 <div className={`p-6 bg-zinc-900 border ${SurfaceBorderTokens.structuralDivider} rounded-xl flex flex-col items-center gap-4`}>
                                    <ContextualIndicator size="sm" state="passive">3</ContextualIndicator>
                                    <div className="text-center">
                                        <p className="text-sm font-medium text-white">Small (18px)</p>
                                        <p className="text-xs text-zinc-500 mt-1">Passive State | rounded-[5px] (5px)</p>
                                    </div>
                                 </div>
                            </div>
                            
                            <div className="p-8 bg-zinc-950 rounded-xl border border-zinc-800">
                                <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest mb-4">Implementation Logic</h4>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-2">
                                        <p className="text-sm text-white font-semibold">Action State</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Used when new data is available or the user needs to take a primary action (e.g., Update Zcene, Unread Deep Cut cards, active Anchors). Always uses high-contrast monochrome tones. The ROOTS header, collapsed left rail, and mobile Roots tab reflect deduplicated board-wide unique root artists (matching Crates and Overarching Zine ROOT ARTISTS pills), while the primary Create / Update Zcene CTA and individual Scene card headers remain clean without per-card or duplicate root-count badges.</p>
                                    </div>
                                    <div className="space-y-2">
                                        <p className="text-sm text-zinc-500 font-semibold">Passive State</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">Used for static counts or previously viewed items (e.g., settled ROOTS counts, Read Deep Cut cards, Library totals). Uses subdued zinc tones.</p>
                                    </div>
                                </div>
                                <div className="mt-6 pt-5 border-t border-zinc-800/80 space-y-2">
                                    <p className="text-sm text-primary font-semibold">Collapsed Rail Contrast: Bordered Passive vs. Borderless Ghost</p>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Inside the 64px collapsed desktop rails, <code className="text-xs bg-zinc-900 text-zinc-300 px-1.5 py-0.5 font-mono">&lt;ContextualIndicator size=&quot;lg&quot; /&gt;</code> retains its crisp <code className="text-xs bg-zinc-900 text-zinc-300 px-1.5 py-0.5 font-mono">border-2</code> passive count silhouette at the bottom so it reads unmistakably distinct from the borderless ghost navigation controls (<code className="text-xs bg-zinc-900 text-primary px-1.5 py-0.5 font-mono">RailGhostButtonStyles</code>) centered above it. See <a href="#viewports" onClick={(e) => handleNavClick(e, 'viewports')} className="text-primary hover:underline">Viewports → Desktop Collapsed Rail Anatomy</a>.
                                    </p>
                                </div>
                                <div className="mt-6 pt-5 border-t border-zinc-800/80 space-y-4">
                                    <div className="space-y-2">
                                        <p className="text-sm text-primary font-semibold">Neutral Header Token Balance Button (&lt;ZceneTokenIcon /&gt;)</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Wallet balance buttons inside navigation headers consume <code className="text-xs bg-zinc-900 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.interactiveChrome</code> (<code className="text-xs bg-zinc-900 text-zinc-300 px-1.5 py-0.5 font-mono">h-9 rounded-xl bg-zinc-900 border border-zinc-700</code>), matching <code className="text-xs bg-zinc-900 text-zinc-300 px-1.5 py-0.5 font-mono">My Stack</code> and <code className="text-xs bg-zinc-900 text-zinc-300 px-1.5 py-0.5 font-mono">Markers</code> 1:1 while reserving Brand Yellow strictly for the bespoke <code className="text-xs bg-zinc-900 text-primary px-1.5 py-0.5 font-mono">&lt;ZceneTokenIcon /&gt;</code> inside so 3 to 4 digit balances (<code className="text-xs text-zinc-300 font-mono">149</code> to <code className="text-xs text-zinc-300 font-mono">9999</code>) lock cleanly onto one line.
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 p-4 bg-zinc-900/60 border border-zinc-800 rounded-xl print-preserve-surface zcene-print-keep">
                                        <span className={`h-9 inline-flex items-center justify-center rounded-xl ${SurfaceBorderTokens.interactiveChrome} text-zinc-200 shadow-lg px-2.5 gap-1.5 leading-none`}>
                                            <ZceneTokenIcon className="w-[18px] h-[18px] text-primary shrink-0" />
                                            <span className="text-xs font-mono font-semibold text-white whitespace-nowrap">149</span>
                                        </span>
                                        <span className={`h-9 inline-flex items-center justify-center rounded-xl ${SurfaceBorderTokens.interactiveChrome} text-zinc-400 shadow-lg pl-2.5 pr-3.5 gap-2 leading-none`}>
                                            <StackIcon className="!text-[18px]" />
                                            <span className="text-xs font-medium">My Stack</span>
                                        </span>
                                        <span className={`h-9 inline-flex items-center justify-center rounded-xl ${SurfaceBorderTokens.interactiveChrome} text-zinc-400 shadow-lg pl-2.5 pr-3.5 gap-2 leading-none`}>
                                            <span className="material-symbols-outlined !text-[18px]">stylus_highlighter</span>
                                            <span className="text-xs font-medium">Markers</span>
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="dialogs">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Dialogs</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Dialogs utilize a viewport-aware responsive architecture built on shared primitives in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">components/ui/Dialog.tsx</code>. On mobile viewports, modals render as a bottom-anchored slide-up sheet (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-t-2xl</code>). On desktop viewports, they render as centered dialogs (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-2xl</code>) above the atmospheric backdrop.
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Visual Anatomy</h3>
                                    <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 space-y-8 print-preserve-surface print-allow-break">
                                        <div>
                                            <h4 className="text-sm font-medium text-zinc-400 mb-3">Desktop (Centered)</h4>
                                            <div className="bg-zinc-900/50 p-4 rounded-lg border border-zinc-800 flex items-center justify-center min-h-[200px]">
                                                <ModalContainer inline className="max-w-[320px]">
                                                    <ModalHeader>
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">info</span>
                                                            <h3 className={MODAL_TITLE_CLASS}>Modal Title</h3>
                                                        </div>
                                                        <ModalCloseButton />
                                                    </ModalHeader>
                                                    <ModalBody>
                                                        Desktop content description area. Recessed receipt boxes inside match the <code className="text-xs text-zinc-300">bg-zinc-950/80</code> void style.
                                                    </ModalBody>
                                                    <ModalFooter>
                                                        <Button type="button" variant="ghost" size="md" className="!px-4">Cancel</Button>
                                                        <Button type="button" variant="primary" size="md">
                                                            <span className="material-symbols-outlined !text-[16px]">check</span>
                                                            <span>Action</span>
                                                        </Button>
                                                    </ModalFooter>
                                                </ModalContainer>
                                            </div>
                                        </div>

                                        <div>
                                            <h4 className="text-sm font-medium text-zinc-400 mb-3">Mobile (Bottom Sheet)</h4>
                                            <div className="bg-zinc-900/50 rounded-lg border border-zinc-800 flex flex-col justify-end min-h-[250px] relative overflow-hidden max-w-[350px] mx-auto">
                                                <div className="absolute inset-0 bg-black/60" />
                                                <div className="bg-background-dark border border-zinc-600 border-b-0 rounded-t-2xl overflow-hidden relative w-full">
                                                    <ModalHeader>
                                                        <div className="flex items-center gap-2 min-w-0">
                                                            <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">info</span>
                                                            <h3 className={MODAL_TITLE_CLASS}>Modal Title</h3>
                                                        </div>
                                                        <ModalCloseButton />
                                                    </ModalHeader>
                                                    <ModalBody>
                                                        Mobile bottom-anchored content. Uses <code className="text-xs text-zinc-300">rounded-t-2xl</code> and safe-area footer padding.
                                                    </ModalBody>
                                                    <ModalFooter className="pb-6 sm:pb-6 sm:rounded-b-none">
                                                        <Button type="button" variant="ghost" size="md" className="!px-4">Cancel</Button>
                                                        <Button type="button" variant="primary" size="md">
                                                            <span className="material-symbols-outlined !text-[16px]">check</span>
                                                            <span>Action</span>
                                                        </Button>
                                                    </ModalFooter>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="pt-4 border-t border-zinc-800/80 space-y-3">
                                            <h4 className="text-sm font-medium text-zinc-400">Footer Variants (Desktop &amp; 375px Mobile)</h4>
                                            <div className="space-y-3 max-w-[360px] mx-auto">
                                                <div className="space-y-1.5">
                                                    <span className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">Standard: &lt;ModalFooter&gt;</span>
                                                    <div className={`rounded-xl overflow-hidden border ${SurfaceBorderTokens.structuralDivider}`}>
                                                        <ModalFooter className="border-t-0 sm:rounded-b-none">
                                                            <Button type="button" variant="ghost" size="md" className="!px-4 whitespace-nowrap">Cancel</Button>
                                                            <Button type="button" variant="primary" size="md" className="whitespace-nowrap">Confirm</Button>
                                                        </ModalFooter>
                                                    </div>
                                                </div>
                                                <div className="space-y-1.5">
                                                    <span className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">Split Utility: &lt;ModalFooter leftAction=&#123;&lt;ModalFooterLink&gt;&#125;&gt;</span>
                                                    <div className={`rounded-xl overflow-hidden border ${SurfaceBorderTokens.structuralDivider}`}>
                                                        <ModalFooter
                                                            className="border-t-0 sm:rounded-b-none"
                                                            leftAction={<ModalFooterLink>Token Pricing</ModalFooterLink>}
                                                        >
                                                            <Button type="button" variant="ghost" size="md" className="!px-4 whitespace-nowrap">Cancel</Button>
                                                            <Button type="button" variant="primary" size="md" className="whitespace-nowrap">Confirm</Button>
                                                        </ModalFooter>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Technical Specs</h3>
                                    <div className="space-y-4">
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Backdrop &amp; Canonical Shell Width</h4>
                                            <p className="text-sm text-zinc-400">Wraps content in <code className="text-xs text-zinc-300">&lt;ModalBackdrop&gt;</code> and <code className="text-xs text-zinc-300">&lt;ModalContainer&gt;</code> with <code className="text-xs text-zinc-300">bg-background-dark</code>, <code className="text-xs text-zinc-300">border-zinc-600</code>, <code className="text-xs text-zinc-300">rounded-t-2xl sm:rounded-2xl</code>, and strict <code className="text-xs text-zinc-300">overflow-hidden</code> clipping. Every production modal shares one canonical desktop width (<code className="text-xs text-zinc-300">max-w-lg</code>, 512px via <code className="text-xs text-zinc-300">MODAL_MAX_WIDTH_CLASS</code>) and expands full-width as a bottom sheet on mobile.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Header, Title &amp; Close Button</h4>
                                            <p className="text-sm text-zinc-400">Every dialog band (<code className="text-xs text-zinc-300">&lt;ModalHeader&gt;</code>, <code className="text-xs text-zinc-300">&lt;ModalBody&gt;</code>, <code className="text-xs text-zinc-300">&lt;ModalErrorBanner&gt;</code>, and <code className="text-xs text-zinc-300">&lt;ModalFooter&gt;</code>) shares one horizontal rail via <code className="text-xs text-zinc-300">MODAL_RAIL_X_CLASS</code> (<code className="text-xs text-zinc-300">{MODAL_RAIL_X_CLASS}</code>: 16px mobile, 20px desktop). <code className="text-xs text-zinc-300">&lt;ModalHeader&gt;</code> uses <code className="text-xs text-zinc-300">py-3 bg-zinc-900 border-b border-zinc-700</code>, standardized <code className="text-xs text-zinc-300">MODAL_TITLE_CLASS</code> (<code className="text-xs text-zinc-300">text-base sm:text-lg font-medium text-white truncate</code>), <code className="text-xs text-zinc-300">&lt;TokenIcon /&gt;</code> from <code className="text-xs text-zinc-300">Icons.tsx</code>, and <code className="text-xs text-zinc-300">&lt;ModalCloseButton /&gt;</code> (<code className="text-xs text-zinc-300">w-8 h-8 rounded-xl</code>) aligned flush with the right rail without negative margin.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Recessed Receipt Card (<code className="text-xs text-zinc-300">&lt;ModalReceiptCard&gt;</code>)</h4>
                                            <p className="text-sm text-zinc-400">Both transactional token modals share <code className="text-xs text-zinc-300">&lt;ModalReceiptCard&gt;</code> (<code className="text-xs text-zinc-300">bg-zinc-950/80 border border-zinc-800 rounded-xl p-3.5 sm:p-4 space-y-2.5</code>) and <code className="text-xs text-zinc-300">&lt;ModalReceiptRow divided /&gt;</code> (<code className="text-xs text-zinc-300">pt-2.5 border-t border-zinc-800/80</code>), keeping read-only token receipts cleanly recessed inside the <code className="text-xs text-zinc-300">#111113</code> dialog body. Pinned errors render outside <code className="text-xs text-zinc-300">&lt;ModalBody&gt;</code> via <code className="text-xs text-zinc-300">&lt;ModalErrorBanner /&gt;</code> (<code className="text-xs text-red-400">text-red-400 bg-red-950/30 border-red-800/50</code>).</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Footer &amp; Split Utility</h4>
                                            <p className="text-sm text-zinc-400"><code className="text-xs text-zinc-300">&lt;ModalFooter&gt;</code> uses <code className="text-xs text-zinc-300">MODAL_RAIL_X_CLASS</code> (<code className="text-xs text-zinc-300">px-4 sm:px-5</code>) with <code className="text-xs text-zinc-300">pt-3 bg-zinc-900 border-t border-zinc-700</code> and safe-area bottom padding. Split footers (<code className="text-xs text-zinc-300">MyStackDialog</code>, <code className="text-xs text-zinc-300">SimulatedStripeModal</code>, <code className="text-xs text-zinc-300">TokenConfirmationDialog</code>) align on a single row via <code className="text-xs text-zinc-300">flex items-center justify-between gap-2 w-full</code> with concise primary CTA labels and <code className="text-xs text-zinc-300">!px-4</code> Cancel so 375px viewports retain horizontal breathing room without stacking. <code className="text-xs text-zinc-300">&lt;ModalFooterLink&gt;</code> renders as a Tier 2 quiet monochrome utility link (<code className="text-xs text-zinc-300">LINK_UTILITY_CLASS</code>) flush with the left rail, with no background box, hover brighten plus <code className="text-xs text-zinc-300">underline-offset-4</code>, and vertical-only <code className="text-xs text-zinc-300">h-9 before:-inset-y-1</code> (<code className="text-xs text-zinc-300">44px</code> mobile touch height). Adjacent buttons use unified <code className="text-xs text-zinc-300">36px</code> (<code className="text-xs text-zinc-300">h-9</code>) <code className="text-xs text-zinc-300">&lt;Button size=&quot;md&quot;&gt;</code> with <code className="text-xs text-zinc-300">gap-2</code> (8px) horizontal buffer inside <code className="text-xs text-zinc-300">overflow-hidden</code> modal shells.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Animation &amp; Destructive Alerts</h4>
                                            <p className="text-sm text-zinc-400">Modals enter via <code className="text-xs text-zinc-300">animate-slide-up-sheet sm:animate-fade-in-down</code> (<code className="text-xs text-zinc-300">200ms</code>). Destructive dialogs (Move to Trash, Delete Forever, Clear Library, Delete Account, Exit Preview) pair a <code className="text-red-400">text-red-400</code> header icon with <code className="text-xs text-zinc-300">&lt;Button variant=&quot;destructive&quot;&gt;</code>.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-8 border-t border-zinc-800 space-y-6" data-testid="design-system-modal-variants">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Live Modal Variants</h3>
                                        <p className="text-sm text-zinc-400 mt-1 max-w-3xl">
                                            Inline specimens built directly from <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded border border-zinc-800">&lt;ModalContainer inline&gt;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">&lt;ModalReceiptCard&gt;</code>, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">&lt;TokenIcon /&gt;</code> so receipt surfaces, borders, widths, and dividers stay locked across production dialogs.
                                        </p>
                                    </div>
                                    <span className="text-[10px] font-mono text-primary bg-primary/10 px-2.5 py-1 border border-primary/20 rounded-full w-fit shrink-0">
                                        Shared Dialog Primitives
                                    </span>
                                </div>

                                <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
                                    {/* Variant 1: Standard Dialog */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Standard Dialog</span>
                                            <span className="text-[10px] font-mono text-zinc-500">max-w-lg (512px)</span>
                                        </div>
                                        <div className="flex justify-center">
                                            <ModalContainer inline>
                                                <ModalHeader>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">edit</span>
                                                        <h3 className={MODAL_TITLE_CLASS}>Rename Zcene</h3>
                                                    </div>
                                                    <ModalCloseButton />
                                                </ModalHeader>
                                                <ModalBody className="space-y-1.5">
                                                    <div className="flex items-center justify-between">
                                                        <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Name</span>
                                                        <span className="text-[10px] font-mono text-zinc-500">{demoRenameInput.length}/80</span>
                                                    </div>
                                                    <input
                                                        type="text"
                                                        value={demoRenameInput}
                                                        onChange={(e) => setDemoRenameInput(e.target.value)}
                                                        aria-label="Preview Zcene Name"
                                                        className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none"
                                                    />
                                                </ModalBody>
                                                <ModalFooter>
                                                    <Button type="button" variant="ghost" size="md" className="!px-4">Cancel</Button>
                                                    <Button type="button" variant="primary" size="md" disabled={!demoRenameInput.trim()}>Save</Button>
                                                </ModalFooter>
                                            </ModalContainer>
                                        </div>
                                    </div>

                                    {/* Variant 2: Token Confirmation Receipt */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Token Confirmation Receipt</span>
                                            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                                                {(['standard', 'admin', 'low'] as const).map((mode) => (
                                                    <button
                                                        key={mode}
                                                        type="button"
                                                        onClick={() => setDemoTokenGateMode(mode)}
                                                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono uppercase transition-colors cursor-pointer ${
                                                            demoTokenGateMode === mode
                                                                ? 'bg-zinc-800 text-white'
                                                                : 'text-zinc-500 hover:text-zinc-300'
                                                        }`}
                                                    >
                                                        {mode === 'low' ? 'Low Balance' : mode}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex justify-center">
                                            <ModalContainer inline>
                                                <ModalHeader>
                                                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                        {demoTokenGateMode === 'low' ? (
                                                            <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">account_balance_wallet</span>
                                                        ) : (
                                                            <TokenIcon />
                                                        )}
                                                        <h3 className={MODAL_TITLE_CLASS}>
                                                            {demoTokenGateMode === 'low' ? 'Top Up Required to Continue' : 'Confirm Token Cost'}
                                                        </h3>
                                                        {demoTokenGateMode === 'admin' && (
                                                            <Pill tone="success" variant="outlined" size="sm" mono className="shrink-0">
                                                                Admin · 0T
                                                            </Pill>
                                                        )}
                                                    </div>
                                                    <ModalCloseButton />
                                                </ModalHeader>
                                                <ModalBody className="space-y-4 text-sm text-zinc-400">
                                                    <div className="space-y-1.5">
                                                        <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">
                                                            Selected Artists
                                                        </span>
                                                        <HairlineRow
                                                            wrap
                                                            dividerClassName="border-zinc-700"
                                                            className="text-sm font-medium text-white"
                                                            items={['Nations Afire', 'Anberlin'].map((artist) => (
                                                                <span key={artist} title={artist}>
                                                                    {artist}
                                                                </span>
                                                            ))}
                                                        />
                                                    </div>

                                                    <ModalReceiptCard>
                                                        <div className="space-y-1.5">
                                                            <div className="flex items-center justify-between gap-2 font-mono text-xs">
                                                                <span className="text-zinc-400 whitespace-nowrap">Scenes:</span>
                                                                <span className="text-zinc-200 text-right">3 Scenes (2 Root · 1 Bridge)</span>
                                                            </div>
                                                            <p className="text-[11px] text-zinc-500 leading-relaxed">
                                                                Auto-bridge scenes, Overarching Zine &amp; cross-scene links included at 0T
                                                            </p>
                                                        </div>
                                                        <ModalReceiptRow
                                                            divided
                                                            label="Token Cost:"
                                                            value="10 Tokens"
                                                            valueClassName="text-primary font-bold text-sm"
                                                        />
                                                        <ModalReceiptRow
                                                            divided
                                                            label="Wallet Balance:"
                                                            labelClassName="text-zinc-500 whitespace-nowrap"
                                                            valueClassName="text-zinc-200 text-right"
                                                            value={
                                                                demoTokenGateMode === 'admin' ? (
                                                                    <strong className="text-emerald-400 text-right">Admin Bypass · 0T Charged</strong>
                                                                ) : demoTokenGateMode === 'low' ? (
                                                                    <>
                                                                        5T <span className="text-zinc-500">·</span>{' '}
                                                                        <strong className="text-amber-400 font-semibold">Need +5T more</strong>
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        40T <span className="text-zinc-500">&rarr;</span>{' '}
                                                                        <strong className="text-primary">30 Tokens</strong>
                                                                    </>
                                                                )
                                                            }
                                                        />
                                                    </ModalReceiptCard>

                                                    <p className="text-[11px] text-zinc-500 leading-relaxed">
                                                        Includes a 1-Token artist lookup if uncached; the remaining balance is only charged when you confirm generation.
                                                    </p>
                                                </ModalBody>
                                                <ModalFooter leftAction={<ModalFooterLink>Token Pricing</ModalFooterLink>}>
                                                    <Button type="button" variant="ghost" size="md" className="!px-4 whitespace-nowrap">Cancel</Button>
                                                    <Button type="button" variant="primary" size="md" className="whitespace-nowrap">
                                                        {demoTokenGateMode === 'low' ? 'Top Up Tokens' : 'Confirm'}
                                                    </Button>
                                                </ModalFooter>
                                            </ModalContainer>
                                        </div>
                                    </div>

                                    {/* Variant 3: Token Top-Up */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Token Top-Up</span>
                                            <span className="text-[10px] font-mono text-zinc-500">max-w-lg (512px)</span>
                                        </div>
                                        <div className="flex justify-center">
                                            <ModalContainer inline>
                                                <ModalHeader>
                                                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                                        <TokenIcon />
                                                        <h3 className={MODAL_TITLE_CLASS}>Top Up Zcene Tokens</h3>
                                                        <Pill tone="warning" variant="outlined" size="sm" mono className="shrink-0">
                                                            Stripe Sim
                                                        </Pill>
                                                    </div>
                                                    <ModalCloseButton />
                                                </ModalHeader>
                                                <ModalBody className="space-y-4 text-sm text-zinc-400">
                                                    <div className="grid grid-cols-3 gap-2.5">
                                                        {TOP_UP_PRESET_QUANTITIES.map((presetQty) => {
                                                            const isSelected = demoTopUpQty === presetQty;
                                                            return (
                                                                <button
                                                                    key={presetQty}
                                                                    type="button"
                                                                    onClick={() => setDemoTopUpQty(presetQty)}
                                                                    className={`relative flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
                                                                        isSelected
                                                                            ? 'bg-primary/15 border-primary text-white shadow-[0_0_20px_rgba(246,228,104,0.15)]'
                                                                            : 'bg-zinc-900/70 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                                                                    }`}
                                                                >
                                                                    <span className="text-lg font-semibold text-white">{formatGbpFromTokens(presetQty)}</span>
                                                                    <span className="text-xs font-mono text-primary font-semibold mt-0.5">{presetQty} Tokens</span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <div className="flex items-center justify-between text-xs text-zinc-400">
                                                            <span>Custom token quantity</span>
                                                            <span className="font-mono text-[11px] text-zinc-500">Min {MIN_TOP_UP_TOKENS}T · £0.10 / Token</span>
                                                        </div>
                                                        <input
                                                            type="number"
                                                            min={MIN_TOP_UP_TOKENS}
                                                            value={demoTopUpQty}
                                                            onChange={(e) => setDemoTopUpQty(Math.max(0, Number(e.target.value) || 0))}
                                                            aria-label="Preview Custom Token Quantity"
                                                            className="w-full h-9 appearance-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-sm font-mono text-white focus:outline-none focus:border-primary"
                                                        />
                                                    </div>
                                                    <ModalReceiptCard>
                                                        <ModalReceiptRow
                                                            label="Top-Up:"
                                                            value={`${demoTopUpQty} Tokens`}
                                                            valueClassName="text-zinc-200 font-medium"
                                                        />
                                                        <ModalReceiptRow
                                                            label="Total:"
                                                            value={formatGbpFromTokens(demoTopUpQty)}
                                                            valueClassName="text-primary font-bold text-sm"
                                                        />
                                                        <ModalReceiptRow
                                                            divided
                                                            label="Wallet Balance:"
                                                            labelClassName="text-zinc-500 whitespace-nowrap"
                                                            valueClassName="text-zinc-200 text-right"
                                                            value={
                                                                <>
                                                                    40T <span className="text-zinc-500">&rarr;</span>{' '}
                                                                    <strong className="text-primary">{40 + demoTopUpQty} Tokens</strong>
                                                                </>
                                                            }
                                                        />
                                                    </ModalReceiptCard>
                                                    <Checkbox
                                                        checked={demoTopUpWaiver}
                                                        onChange={(e) => setDemoTopUpWaiver(e.target.checked)}
                                                        className="gap-2.5 py-0.5 select-none"
                                                        label={
                                                            <span className="block text-[11px] text-zinc-400 leading-relaxed">
                                                                I request immediate digital delivery of these Zcene tokens and accept the <span className="text-primary font-medium">Terms of Service</span>.
                                                            </span>
                                                        }
                                                    />
                                                </ModalBody>
                                                <ModalFooter leftAction={<ModalFooterLink>Token Activity</ModalFooterLink>}>
                                                    <Button type="button" variant="ghost" size="md" className="!px-4 whitespace-nowrap">Cancel</Button>
                                                    <Button type="button" variant="primary" size="md" disabled={!demoTopUpWaiver || demoTopUpQty < MIN_TOP_UP_TOKENS} className="whitespace-nowrap">Confirm</Button>
                                                </ModalFooter>
                                            </ModalContainer>
                                        </div>
                                    </div>

                                    {/* Variant 4: Destructive Confirmation */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Destructive Confirmation</span>
                                            <span className="text-[10px] font-mono text-zinc-500">max-w-lg · text-red-400 + destructive CTA</span>
                                        </div>
                                        <div className="flex justify-center">
                                            <ModalContainer inline>
                                                <ModalHeader>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="material-symbols-outlined text-red-400 !text-[18px] shrink-0">delete_forever</span>
                                                        <h3 className={MODAL_TITLE_CLASS}>Delete Zcene Forever?</h3>
                                                    </div>
                                                    <ModalCloseButton />
                                                </ModalHeader>
                                                <ModalBody className="space-y-4">
                                                    <p className="leading-relaxed text-zinc-300 break-words">
                                                        Are you sure you want to permanently delete <span className="font-semibold text-white">Nations Afire + Anberlin</span>? This removes the connection map and the Zine for good and cannot be undone.
                                                    </p>
                                                </ModalBody>
                                                <ModalFooter>
                                                    <Button type="button" variant="ghost" size="md" className="!px-4">Cancel</Button>
                                                    <Button type="button" variant="destructive" size="md">Delete Forever</Button>
                                                </ModalFooter>
                                            </ModalContainer>
                                        </div>
                                    </div>
                                </div>

                                    {/* Variant 5 (Full-Width): Confirm Your Artists + Searchable Escape Hatch */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4 print-preserve-surface print-allow-break" data-testid="design-system-validation-modal-preview">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Confirm Your Artists (max-w-lg)</span>
                                                <span className="text-xs text-zinc-400">Unified verification cards, Escape Hatch comboboxes, multi-artist Remove recovery, technical-error refund notices, live scope and cost updates, and inline Cancel Credit Guard.</span>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                                                {(['verified', 'escape', 'collision', 'unverified', 'technical', 'scope_updated', 'cancel_guard'] as const).map((mode) => (
                                                    <button
                                                        key={mode}
                                                        type="button"
                                                        data-testid={`ds-validation-tab-${mode}`}
                                                        onClick={() => setDemoValidationMode(mode)}
                                                        className={`px-2.5 py-1 rounded-md text-[10px] font-mono uppercase transition-colors cursor-pointer ${
                                                            demoValidationMode === mode
                                                                ? 'bg-zinc-800 text-white'
                                                                : 'text-zinc-500 hover:text-zinc-300'
                                                        }`}
                                                    >
                                                        {mode === 'escape'
                                                            ? 'Escape Hatch'
                                                            : mode === 'collision'
                                                                ? 'Collision'
                                                                : mode === 'unverified'
                                                                    ? 'Unverified'
                                                                    : mode === 'technical'
                                                                        ? 'Technical Error'
                                                                        : mode === 'scope_updated'
                                                                            ? 'Scope Updated'
                                                                            : mode === 'cancel_guard'
                                                                                ? 'Cancel Guard'
                                                                                : 'Verified'}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex justify-center">
                                            <ModalContainer inline>
                                                <ModalHeader>
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">checklist</span>
                                                        <h3 className={MODAL_TITLE_CLASS}>Confirm Your Artists</h3>
                                                    </div>
                                                    <ModalCloseButton />
                                                </ModalHeader>
                                                <ModalBody className="space-y-4 text-sm text-zinc-400">
                                                    {demoValidationMode === 'collision' ? (
                                                        <div className={`flex flex-col gap-2.5 ${MODAL_RECEIPT_CARD_CLASS}`}>
                                                            <div className="flex flex-col">
                                                                <HairlineRow
                                                                    wrap
                                                                    dividerClassName="border-zinc-700/80"
                                                                    className="mb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                                                                    items={[
                                                                        <span key="s1" title="Scene 1">Scene 1</span>,
                                                                        <span key="s2" title="Bridge Scene">Bridge Scene</span>,
                                                                    ]}
                                                                />
                                                                <div className="flex items-center justify-between gap-2 min-w-0">
                                                                    <span className="text-white font-medium text-base truncate min-w-0">Spaced</span>
                                                                    <Pill tone="warning" variant="outlined" size="sm" className="shrink-0">
                                                                        COLLISION DETECTED
                                                                    </Pill>
                                                                </div>
                                                            </div>
                                                            <p className="text-xs text-zinc-400 font-normal">
                                                                More than one artist uses this name. Pick the right one:
                                                            </p>
                                                            <div className="flex flex-col gap-2">
                                                                {DEMO_DISAMBIGUATION_CANDIDATES.map((candidate) => (
                                                                    <DisambiguationRadio
                                                                        key={candidate.id}
                                                                        candidate={candidate}
                                                                        parentArtistName="Spaced"
                                                                        isSelected={demoSelectedCandidateId === candidate.id}
                                                                        onSelect={() => setDemoSelectedCandidateId(candidate.id)}
                                                                    />
                                                                ))}
                                                            </div>
                                                        </div>
                                                    ) : demoValidationMode === 'unverified' ? (
                                                        <ArtistVerificationCard
                                                            name="Unknown Demo Band"
                                                            origin=""
                                                            sceneLabels={['Scene 1']}
                                                            onNotThisArtist={() => setDemoValidationMode('escape')}
                                                        />
                                                    ) : demoValidationMode === 'technical' ? (
                                                        <div className="flex flex-col gap-3.5">
                                                            <ArtistVerificationCard
                                                                name="Afraid To Die"
                                                                origin="United Kingdom"
                                                                genre="Hardcore Punk"
                                                                sceneLabels={['Scene 1', 'Bridge Scene']}
                                                                onNotThisArtist={() => setDemoValidationMode('escape')}
                                                            />
                                                            <ArtistVerificationCard
                                                                name="Banjax Brigade"
                                                                origin=""
                                                                sceneLabels={['Scene 2', 'Bridge Scene']}
                                                                verificationError="Catalog verification is temporarily busy. Your 1 token was refunded. Please try again in a moment."
                                                                onNotThisArtist={() => setDemoValidationMode('escape')}
                                                                onRemove={() => setDemoValidationMode('scope_updated')}
                                                            />
                                                        </div>
                                                    ) : demoValidationMode === 'cancel_guard' ? (
                                                        <div className="flex flex-col gap-3.5">
                                                            <ArtistVerificationCard
                                                                name="Afraid To Die"
                                                                origin="United Kingdom"
                                                                genre="Hardcore Punk"
                                                                sceneLabels={['Scene 1', 'Bridge Scene']}
                                                                onNotThisArtist={() => setDemoValidationMode('escape')}
                                                            />
                                                            <ArtistVerificationCard
                                                                name="Banjax Brigade"
                                                                origin=""
                                                                sceneLabels={['Scene 2', 'Bridge Scene']}
                                                                verificationError={`Couldn't verify "Banjax Brigade". Zcene only maps artists with an established catalog. Check the spelling or try another act.`}
                                                                onNotThisArtist={() => setDemoValidationMode('escape')}
                                                                onRemove={() => setDemoValidationMode('scope_updated')}
                                                            />
                                                        </div>
                                                    ) : demoValidationMode === 'scope_updated' ? (
                                                        <ArtistVerificationCard
                                                            name="Afraid To Die"
                                                            origin="United Kingdom"
                                                            genre="Hardcore Punk"
                                                            onNotThisArtist={() => setDemoValidationMode('escape')}
                                                        />
                                                    ) : (
                                                        <ArtistVerificationCard
                                                            name="Afraid To Die"
                                                            origin="United Kingdom"
                                                            genre="Hardcore Punk"
                                                            sceneLabels={['Scene 1', 'Bridge Scene']}
                                                            isEditing={demoValidationMode === 'escape'}
                                                            onNotThisArtist={() => setDemoValidationMode('escape')}
                                                            editorSlot={
                                                                <div className="mt-3 pt-3 border-t border-zinc-800/80 flex flex-col gap-3.5">
                                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                                        <EscapeHatchCombobox
                                                                            id="ds-escape-origin"
                                                                            label="Origin / Country (required)"
                                                                            value={demoEscapeOrigin}
                                                                            onChange={setDemoEscapeOrigin}
                                                                            placeholder="e.g. United Kingdom"
                                                                            mode="origin"
                                                                            testIdPrefix="ds-escape-origin"
                                                                        />
                                                                        <EscapeHatchCombobox
                                                                            id="ds-escape-genre"
                                                                            label="Genre (optional)"
                                                                            value={demoEscapeGenre}
                                                                            onChange={setDemoEscapeGenre}
                                                                            placeholder="e.g. Post-Punk"
                                                                            mode="genre"
                                                                            testIdPrefix="ds-escape-genre"
                                                                        />
                                                                    </div>
                                                                    <div className="flex items-center justify-between gap-2">
                                                                        <span className="text-xs text-zinc-500 font-mono">1-Token lookup</span>
                                                                        <div className="flex justify-end gap-2">
                                                                            <Button type="button" variant="ghost" size="sm" onClick={() => setDemoValidationMode('verified')} className="!px-3">Back</Button>
                                                                            <Button type="button" variant="primary" size="sm" disabled={!demoEscapeOrigin.trim()} onClick={() => setDemoValidationMode('verified')}>Apply</Button>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            }
                                                        />
                                                    )}
                                                </ModalBody>
                                                {demoValidationMode === 'scope_updated' && (
                                                    <Callout
                                                        tone="info"
                                                        flush
                                                        density="compact"
                                                        icon={
                                                            <span
                                                                aria-hidden="true"
                                                                className="material-symbols-outlined text-sky-400 !text-[16px] mt-0.5 shrink-0"
                                                            >
                                                                tune
                                                            </span>
                                                        }
                                                        action={
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="sm"
                                                                onClick={() => setDemoValidationMode('cancel_guard')}
                                                                className="!h-7 !px-2.5 text-zinc-200 hover:text-white shrink-0"
                                                            >
                                                                Undo
                                                            </Button>
                                                        }
                                                    >
                                                        <span className="leading-snug">Proceeding with 1 scene (single-scene Zcene, Bridge Scene removed) · 5T total (4T remaining after 1T credit)</span>
                                                    </Callout>
                                                )}
                                                <div className="px-4 sm:px-5 py-2.5 bg-zinc-950/60 border-t border-zinc-800/80 flex items-center gap-2 text-xs text-zinc-400">
                                                    <span className="material-symbols-outlined text-primary !text-[16px] shrink-0">hourglass_top</span>
                                                    <div className="flex items-center gap-1.5 flex-wrap">
                                                        <span>Estimated time:</span>
                                                        <span className="text-zinc-200 font-medium">
                                                            {demoValidationMode === 'technical' || demoValidationMode === 'cancel_guard'
                                                                ? '~9–15 minutes (3 scenes queued, safe to leave tab)'
                                                                : '~3–5 minutes'}
                                                        </span>
                                                    </div>
                                                </div>
                                                {demoValidationMode === 'technical' && (
                                                    <Callout tone="info" flush density="compact">
                                                        <span className="leading-snug">Remove unverified artists above to continue with your verified scene.</span>
                                                    </Callout>
                                                )}
                                                {demoValidationMode === 'cancel_guard' && (
                                                    <Callout tone="warning" flush density="compact">
                                                        <span className="leading-relaxed">Canceling now forfeits your 1T lookup credit. Remove unverified artists above to continue with your verified scene instead.</span>
                                                    </Callout>
                                                )}
                                                <ModalFooter>
                                                    {demoValidationMode === 'cancel_guard' ? (
                                                        <>
                                                            <Button type="button" variant="ghost" size="md" className="!px-4 text-zinc-300 hover:text-white" onClick={() => setDemoValidationMode('unverified')}>Cancel Anyway</Button>
                                                            <Button type="button" variant="primary" size="md" onClick={() => setDemoValidationMode('verified')}>Keep Editing</Button>
                                                        </>
                                                    ) : (
                                                        <>
                                                            <Button type="button" variant="ghost" size="md" className="!px-4">Cancel</Button>
                                                            <Button
                                                                type="button"
                                                                variant="primary"
                                                                size="md"
                                                                disabled={demoValidationMode === 'escape' || demoValidationMode === 'unverified' || demoValidationMode === 'technical'}
                                                                className={demoValidationMode === 'escape' || demoValidationMode === 'unverified' || demoValidationMode === 'technical' ? 'opacity-50 cursor-not-allowed' : ''}
                                                            >
                                                                Confirm &amp; Generate
                                                            </Button>
                                                        </>
                                                    )}
                                                </ModalFooter>
                                            </ModalContainer>
                                        </div>
                                    </div>

                                    {/* Variant 6 (Full-Width): Curation Failure & Refund */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4 print-preserve-surface print-allow-break" data-testid="design-system-failure-modal-preview">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Curation Failure &amp; Refund (max-w-lg)</span>
                                                <span className="text-xs text-zinc-400">Persistent failure dialog with plain-language status copy, single-source emerald refund receipt card, and explicit dismissal.</span>
                                            </div>
                                            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                                                {(['full', 'partial', 'coverage'] as const).map((mode) => (
                                                    <button
                                                        key={mode}
                                                        type="button"
                                                        onClick={() => setDemoFailureMode(mode)}
                                                        className={`px-2.5 py-1 rounded-md text-[10px] font-mono uppercase transition-colors cursor-pointer ${
                                                            demoFailureMode === mode
                                                                ? 'bg-zinc-800 text-white'
                                                                : 'text-zinc-500 hover:text-zinc-300'
                                                        }`}
                                                    >
                                                        {mode === 'partial' ? 'Partial Failure' : mode === 'coverage' ? 'Coverage Limit' : 'Full Failure'}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex justify-center">
                                            <CurationFailureModal
                                                isOpen
                                                inline
                                                isPartial={demoFailureMode === 'partial'}
                                                message={
                                                    demoFailureMode === 'partial'
                                                        ? translateError('timed out').userFriendlyMessage
                                                        : demoFailureMode === 'coverage'
                                                            ? translateError('UNVERIFIED_SEED_ENTITY').userFriendlyMessage
                                                            : translateError('CATALOG_VERIFICATION_TIMEOUT').userFriendlyMessage
                                                }
                                                onDismiss={() => {}}
                                                onBackToDashboard={() => {}}
                                            />
                                        </div>
                                    </div>

                                    {/* Variant 7 (Full-Width): Curation Personal Note Modal + Governed Composer */}
                                    <div className="bg-zinc-950 p-5 sm:p-6 rounded-xl border border-zinc-800 space-y-4 print-preserve-surface print-allow-break" data-testid="design-system-curation-note-modal-preview">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <div>
                                                <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Curation Personal Note (max-w-lg)</span>
                                                <span className="text-xs text-zinc-400">Optional top-level Project Personal Note for first-time initial builds (both Direct Cache Hits and cloud curations; never on updates, add-scene runs, forks, or shared views). Reuses the governed PersonalNoteComposer primitive (0/600 counter, clear &times;, voice dictation) with 1-click Open Zcene dismissal when ready.</span>
                                            </div>
                                            <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 rounded-lg p-0.5">
                                                {(['curating', 'ready'] as const).map((phase) => (
                                                    <button
                                                        key={phase}
                                                        type="button"
                                                        data-testid={`design-system-curation-note-tab-${phase}`}
                                                        onClick={() => setDemoCurationNotePhase(phase)}
                                                        className={`px-2.5 py-1 rounded-md text-[10px] font-mono uppercase transition-colors cursor-pointer ${
                                                            demoCurationNotePhase === phase
                                                                ? 'bg-zinc-800 text-white'
                                                                : 'text-zinc-500 hover:text-zinc-300'
                                                        }`}
                                                    >
                                                        {phase === 'ready' ? 'Your Zcene is ready' : 'Curating'}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div className="flex justify-center">
                                            <CurationPersonalNoteModal
                                                isOpen
                                                inline
                                                phase={demoCurationNotePhase}
                                                expectedSpeed="deep"
                                                onSaveNote={() => {}}
                                                onSkip={() => {}}
                                            />
                                        </div>
                                    </div>
                            </div>

                            <div className="pt-8 border-t border-zinc-800">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-4`}>Tabbed Profile Manager</h3>
                                <p className="text-sm text-zinc-400 max-w-3xl leading-relaxed mb-8">
                                    The Markers modal (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">MyTasteDialog</code>) utilizes a horizontal tab bar allowing up to 5 distinct musical contexts to be saved and quickly toggled.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                    <div className="space-y-4">
                                        <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 flex items-center justify-center min-h-[120px]">
                                            <div className="bg-zinc-900/50 border border-zinc-800 px-3 py-2 flex flex-wrap items-center gap-1.5 w-full">
                                                <button className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors bg-zinc-800 text-white border border-zinc-600">
                                                    <div className="flex items-center gap-1.5">
                                                        <div className="w-2 h-2 rounded-full bg-[#2dd4bf]" />
                                                        Hardcore
                                                    </div>
                                                </button>
                                                <button className="px-3 py-1.5 rounded-lg text-xs font-medium transition-colors text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 border border-transparent">
                                                    <div className="flex items-center gap-1.5">
                                                        <div className="w-2 h-2 rounded-full bg-[#f97316] opacity-30" />
                                                        Soft Rock
                                                    </div>
                                                </button>
                                                <button className="px-2 py-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors flex items-center border border-transparent">
                                                    <span className="material-symbols-outlined !text-[16px]">add</span>
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Specifications</h4>
                                        <ul className="text-sm text-zinc-400 list-disc list-outside pl-4 space-y-3">
                                            <li><strong>Tab Layout:</strong> Uses <code className="text-zinc-400">flex-wrap</code> to cleanly wrap up to 5 marker tabs on narrow viewports without clipping.</li>
                                            <li><strong>Active State:</strong> The selected tab uses a solid <code className="text-zinc-400">bg-zinc-800</code> fill and a subtle <code className="text-zinc-400">border-zinc-600</code>.</li>
                                            <li><strong>Color Swatches:</strong> Each marker maps to <code className="text-zinc-400">MODAL_PROFILE_COLORS</code> (Purple, Teal, Sky, Indigo, Pink, Orange) indicated by a small <code className="text-zinc-400">w-2 h-2</code> dot next to the name. Inactive markers fade this dot to <code className="text-zinc-400">opacity-30</code>.</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            <div className="pt-8 border-t border-zinc-800 mt-12">
                                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Artist Verification &amp; Disambiguation Cards</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">Modal: ConsolidatedValidationModal</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Components: ArtistVerificationCard · DisambiguationRadio</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-6 leading-relaxed max-w-3xl">
                                    Live production components from <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded border border-zinc-800">SharedModals.tsx</code> rendered inside <strong>Confirm Your Artists</strong>. All verification states (Verified, Unverified, Escape Hatch, and Collision) share the neutral <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">MODAL_RECEIPT_CARD_CLASS</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">rounded-xl</code>) shell inside the <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">rounded-2xl</code> dialog. Multi-scene drafts deduplicate shared roots via <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">getDedupeKey</code>, displaying scene provenance as a <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">10px</code> mono uppercase <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">&lt;HairlineRow wrap /&gt;</code> eyebrow above the <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">16px</code> artist title row so header pills (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">CACHE HIT</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">EDITING</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">COLLISION DETECTED</code>) stay aligned with the title. Homonym collisions keep warning color inside the amber <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">COLLISION DETECTED</code> pill while active <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">rounded-lg</code> <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded border border-zinc-800">&lt;DisambiguationRadio /&gt;</code> selection uses elevated neutral zinc + Brand Yellow (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">border-primary/70</code>). Exact-name homonyms suppress the repeated artist name and promote origin/genre to the primary <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">14px</code> line, while variant spellings keep both lines. Curation failure refund notices render via <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">&lt;Callout tone=&quot;positive&quot; /&gt;</code>. Errored cards in multi-artist batches surface a soft-red outlined secondary <strong>Remove</strong> action (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">border-red-500/50 bg-red-500/10 text-red-400</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded border border-zinc-800">h-8 rounded-xl</code>) alongside <strong>Not this artist?</strong> below the warning callout, while single-artist failures omit <strong>Remove</strong>.
                                </p>
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                    {/* Standard Verified Artist Card */}
                                    <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Standard Verified Card</p>
                                        <ArtistVerificationCard
                                            name="Spaced"
                                            origin="Buffalo, USA"
                                            genre="Hardcore Punk"
                                            sceneLabels={['Scene 1', 'Bridge Scene']}
                                            showCacheHit={true}
                                            isEditing={demoVerifyEscapeOpen}
                                            onNotThisArtist={() => setDemoVerifyEscapeOpen(true)}
                                            editorSlot={
                                                <div className="mt-3 pt-3 border-t border-zinc-800/80 flex flex-col gap-2.5">
                                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                                        Inline escape-hatch editor opens here for custom Origin / Genre re-query without nested card borders.
                                                    </p>
                                                    <div className="flex justify-end">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="sm"
                                                            onClick={() => setDemoVerifyEscapeOpen(false)}
                                                            className="!px-3"
                                                        >
                                                            Back
                                                        </Button>
                                                    </div>
                                                </div>
                                            }
                                        />
                                    </div>

                                    {/* Collision / Disambiguation State */}
                                    <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Collision Disambiguation State (Interactive)</p>
                                        <div className={`flex flex-col gap-2.5 ${MODAL_RECEIPT_CARD_CLASS}`}>
                                            <div className="flex flex-col">
                                                <HairlineRow
                                                    wrap
                                                    dividerClassName="border-zinc-700/80"
                                                    className="mb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                                                    items={[
                                                        <span key="s1" title="Scene 1">Scene 1</span>,
                                                        <span key="s2" title="Bridge Scene">Bridge Scene</span>,
                                                    ]}
                                                />
                                                <div className="flex items-center justify-between gap-2 min-w-0">
                                                    <span className="text-white font-medium text-base truncate min-w-0">Spaced</span>
                                                    <Pill tone="warning" variant="outlined" size="sm" className="shrink-0">
                                                        COLLISION DETECTED
                                                    </Pill>
                                                </div>
                                            </div>
                                            <p className="text-xs text-zinc-400 font-normal">
                                                More than one artist uses this name. Pick the right one:
                                            </p>
                                            <div className="flex flex-col gap-2">
                                                {DEMO_DISAMBIGUATION_CANDIDATES.map((candidate) => (
                                                    <DisambiguationRadio
                                                        key={candidate.id}
                                                        candidate={candidate}
                                                        parentArtistName="Spaced"
                                                        isSelected={demoSelectedCandidateId === candidate.id}
                                                        onSelect={() => setDemoSelectedCandidateId(candidate.id)}
                                                    />
                                                ))}
                                            </div>
                                            <div className="mt-0.5 pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                                                <span className="group text-xs text-zinc-400 hover:text-primary transition-colors inline-flex items-center gap-1.5 font-normal cursor-pointer">
                                                    <span className="material-symbols-outlined !text-[14px] no-underline">help_outline</span>
                                                    <span className="underline decoration-zinc-700 group-hover:decoration-primary/60 underline-offset-4">Not listed? Specify another origin</span>
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="docs-navigation" className="scroll-mt-6">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Docs Navigation</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Shared documentation shell and scroll-spy primitive (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">components/ui/DocsSidebarNav.tsx</code>) powering <strong>Help</strong> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/help</code>), <strong>Design System</strong> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/design</code>), and <strong>Engine</strong> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/engine</code>). Enforces a split-flex pinned <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&lt;Header view=&quot;subpage&quot; /&gt;</code> owning the sole top-left <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&larr;</code> Back icon button and active subpage title, paired with a sticky desktop section sidebar and a full-width Zcene-native mobile section bar + dark bottom sheet with zero native <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&lt;select&gt;</code> dropdowns and zero duplicate in-page back buttons.
                            </p>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                                {/* Live Mobile Breadcrumb Bar + Interactive Bottom Sheet Specimen */}
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Mobile Breadcrumb &amp; Section Sheet</h3>
                                        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">&lt; 1024px</span>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Pinned directly beneath <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">&lt;Header /&gt;</code> outside the scroll pane (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">z-[90]</code>) and spans full width once navigation moves into the top-left header <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">&larr;</code> button. Tap the live breadcrumb trigger below to open <code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 rounded font-mono">&lt;DocsSectionSheet /&gt;</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">z-[200]</code>).
                                    </p>
                                    <div className="p-6 bg-zinc-950 rounded-2xl border border-zinc-800 flex justify-center print-preserve-surface">
                                        <div className="w-full max-w-[375px] rounded-2xl border border-zinc-800 bg-background-dark overflow-hidden shadow-xl">
                                            <div className="h-12 px-4 border-b border-zinc-800/70 flex items-center justify-between bg-background-dark">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="w-7 h-7 flex items-center justify-center rounded-xl text-zinc-400">
                                                        <ArrowLeft size={16} strokeWidth={2} />
                                                    </span>
                                                    <span className="text-sm font-medium text-white truncate">Design System</span>
                                                </div>
                                                <span className="w-2 h-2 rounded-full bg-primary/70 shrink-0" />
                                            </div>
                                            <DocsMobileBreadcrumbBar
                                                activeTitle={demoDocsActiveTitle}
                                                isOpen={demoDocsSheetOpen}
                                                onOpen={() => setDemoDocsSheetOpen(true)}
                                                className="px-4 py-2.5 bg-background-dark/95 border-b border-zinc-800 flex items-center"
                                                triggerAriaLabel="Preview Docs Section Sheet"
                                            />
                                            <div className="p-4 space-y-2">
                                                <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Active Section Preview</p>
                                                <p className="text-base font-medium text-white">{demoDocsActiveTitle}</p>
                                                <p className="text-xs text-zinc-500">Tap the full-width breadcrumb pill above to switch sections via the Zcene dark bottom sheet.</p>
                                            </div>
                                        </div>
                                    </div>
                                    <DocsSectionSheet
                                        isOpen={demoDocsSheetOpen}
                                        onClose={() => setDemoDocsSheetOpen(false)}
                                        groups={demoDocsGroups}
                                        activeSectionId={demoDocsActiveId}
                                        onSelectSection={(id) => setDemoDocsActiveId(id)}
                                        title="Preview Sections"
                                    />
                                </div>

                                {/* Live Sticky Desktop Sidebar Specimen */}
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Sticky Desktop Section Sidebar</h3>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">&ge; 1024px</span>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Flex-column <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">&lt;aside&gt;</code> (<code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 rounded font-mono">sticky top-6 self-start</code>) keeps section links clean without redundant in-page back buttons while the inner <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">&lt;nav&gt;</code> scrolls with container-scoped auto-follow, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">px-1 -mx-1</code> horizontal gutter, and <code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 rounded font-mono">focus-visible:ring-inset</code> keyboard focus rings so outlines never crop against the left scroll edge.
                                    </p>
                                    <div className="p-6 bg-zinc-950 rounded-2xl border border-zinc-800 flex justify-center print-preserve-surface">
                                        <DocsDesktopSidebar
                                            groups={demoDocsGroups}
                                            activeSectionId={demoDocsActiveId}
                                            onSelectSection={(id) => setDemoDocsActiveId(id)}
                                            autoFollow={false}
                                            ariaLabel="Docs Sidebar Preview"
                                            className="w-full max-w-[260px] flex flex-col max-h-[290px] rounded-xl border border-zinc-800 bg-zinc-900/50 p-3 overflow-hidden"
                                            footer={
                                                <div className="text-[10px] text-zinc-500 font-mono pl-2">
                                                    Optional Pinned Footer Slot
                                                </div>
                                            }
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Architecture & Scroll-Spy Contract */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                <div className="p-5 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-2">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Split-Flex Pinned Header</p>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Outer shell locks to <code className="text-zinc-300">h-full overflow-hidden flex flex-col</code> with pinned <code className="text-zinc-300">&lt;Header view=&quot;subpage&quot; /&gt;</code> (<code className="text-zinc-300">z-[100]</code>) displaying the top-left <code className="text-primary">&larr;</code> Back button and subpage title above a dedicated <code className="text-zinc-300">flex-1 min-h-0 overflow-y-auto</code> scroll pane with unified <code className="text-primary">24px</code> (<code className="text-zinc-300">scroll-mt-6</code>) section offset.
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-2">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-primary">useSectionScrollSpy</p>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Container-scoped section queries, <code className="text-zinc-300">rAF</code>-throttled passive scroll + resize listeners, <code className="text-zinc-300">700ms</code> programmatic-scroll lock (released immediately on <code className="text-zinc-300">wheel</code>/<code className="text-zinc-300">touchstart</code>), bottom-of-container clamp, and 2× <code className="text-zinc-300">rAF</code> hash sync (<code className="text-zinc-300">/help#token-economy</code>).
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-2 zcene-print-keep">
                                    <p className="text-[10px] font-bold uppercase tracking-widest text-primary">Zero Duplicate Controls</p>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        <code className="text-zinc-300">&lt;Header /&gt;</code> owns the sole top-left <code className="text-primary">&larr;</code> Back control across all subpages (<code className="text-zinc-300">/design</code>, <code className="text-zinc-300">/engine</code>, <code className="text-zinc-300">/help</code>, <code className="text-zinc-300">/analytics</code>, <code className="text-zinc-300">/trash</code>, <code className="text-zinc-300">/terms</code>), eliminating redundant in-page back buttons while keeping <code className="text-zinc-300">navRef.scrollTop</code> auto-follow isolated from <code className="text-zinc-300">&lt;main&gt;</code> scroll.
                                    </p>
                                </div>
                            </div>

                            {/* Shared Print System & Specimen Preservation Contract */}
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-4 zcene-print-keep" data-testid="design-system-print-contract">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="text-xs font-bold uppercase tracking-widest text-primary">Shared Print System &amp; Specimen Preservation</p>
                                    <code className="text-[11px] font-mono text-zinc-300 bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800">components/ui/PrintSystem.tsx</code>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-zinc-400 leading-relaxed">
                                    <div className="space-y-1">
                                        <p className="text-zinc-200 font-semibold">Viewport Unlock &amp; Editorial Root</p>
                                        <p>Apply <code className="text-zinc-300">.zcene-print-unlock</code> on route and scroll wrappers so PDF export paginates naturally across pages, and <code className="text-zinc-300">.zcene-print-root</code> on <code className="text-zinc-300">&lt;main&gt;</code> for ink-friendly light editorial output with <code className="text-zinc-300">&lt;PrintMasthead /&gt;</code> (<code className="text-zinc-300">ZCENE · DOCUMENT</code>).</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-zinc-200 font-semibold">Dark Specimen Protection</p>
                                        <p>Wrap color swatches, dark button trays, inline modal previews, and UI mockups in <code className="text-primary">.print-preserve-surface</code> (<code className="text-zinc-300">print-color-adjust: exact</code>) so visual specimens stay faithful while surrounding documentation prose prints crisp black-on-white.</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-zinc-200 font-semibold">Print Lifecycle Guardrails</p>
                                        <p><code className="text-zinc-300">usePrintDocument</code> swaps <code className="text-zinc-300">document.title</code> for clean PDF filenames and flushes unpaginated statement rows via <code className="text-zinc-300">isPrinting</code>, clearing strictly on <code className="text-zinc-300">afterprint</code> or <code className="text-zinc-300">matchMedia(&apos;print&apos;)</code> exit without short timers.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="dropdown-menus">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Dropdown Menus</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Dropdown menus provide quick access to secondary utilities, account actions, and system features without cluttering the main header space.
                            </p>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Unified Dropdown Anatomy</h3>
                                    <div className="bg-zinc-950 p-8 rounded-xl border border-zinc-800 flex justify-center">
                                        <div className="w-60 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5">
                                            <div className="px-3.5 py-2.5 border-b border-white/5">
                                                <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500 font-bold mb-1">Signed In As</p>
                                                <p className="text-sm font-medium text-zinc-200 truncate">user@example.com</p>
                                            </div>
                                            
                                            {/* Group 1: Wallet & Workspace */}
                                            <div className="p-0.5 space-y-0.5">
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <TokenIcon className="w-[18px] h-[18px] text-zinc-500 shrink-0" />
                                                    Top Up Tokens
                                                </div>
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">monitoring</span>
                                                    Discovery Ledger
                                                </div>
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">delete</span>
                                                    Trash
                                                </div>
                                            </div>

                                            <div className="border-t border-zinc-800/80 my-1" />

                                            {/* Group 2: Account & Resources */}
                                            <div className="p-0.5 space-y-0.5">
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">manage_accounts</span>
                                                    Account
                                                </div>
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">help</span>
                                                    Help
                                                </div>
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">policy</span>
                                                    Terms &amp; Privacy
                                                </div>
                                            </div>

                                            <div className="border-t border-zinc-800/80 my-1" />

                                            {/* Group 3: Session */}
                                            <div className="p-0.5 space-y-0.5">
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-2.5 whitespace-nowrap">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">logout</span>
                                                    Sign Out
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mt-12 mb-6`}>Sort Dropdown (Your Crates)</h3>
                                    <div className="bg-zinc-950 p-8 rounded-xl border border-zinc-800 flex flex-col items-center gap-4 print-preserve-surface zcene-print-keep">
                                        <div className={`w-48 overflow-hidden ${SurfaceBorderTokens.dropdownPanel} p-1.5 space-y-0.5`}>
                                            <div className={`w-full text-left px-3.5 py-2.5 text-sm font-medium ${SurfaceBorderTokens.dropdownOptionSelected} rounded-lg flex items-center justify-between gap-2`}>
                                                <span>Most recent</span>
                                                <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">check</span>
                                            </div>
                                            <div className={`w-full text-left px-3.5 py-2.5 text-sm font-medium ${SurfaceBorderTokens.dropdownOptionIdle} rounded-lg flex items-center justify-between gap-2`}>
                                                <span>A-Z</span>
                                            </div>
                                        </div>
                                        <p className="text-[11px] font-mono text-zinc-500 text-center">Triggered by borderless Material sort icon next to Your Crates</p>
                                    </div>

                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mt-12 mb-6`}>Mobile Overflow Menu (&#8942; on /crates)</h3>
                                    <div className="bg-zinc-950 p-8 rounded-xl border border-zinc-800 flex flex-col items-center gap-4 print-preserve-surface zcene-print-keep">
                                        <div className="w-56 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 space-y-0.5">
                                            <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-3">
                                                <StackIcon className="!text-[18px] text-zinc-500" />
                                                <span>My Stack</span>
                                            </div>
                                            <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-3">
                                                <span className="material-symbols-outlined !text-[18px] text-zinc-500">stylus_highlighter</span>
                                                <span>Markers</span>
                                            </div>
                                            <div className="border-t border-zinc-800/80 my-1.5 w-full" />
                                            <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 rounded-lg flex items-center gap-3">
                                                <span className="material-symbols-outlined !text-[18px] text-zinc-500">format_list_bulleted</span>
                                                <span>Switch to List View</span>
                                            </div>
                                        </div>
                                        <p className="text-[11px] font-mono text-zinc-500 text-center">View toggle shown strictly on /crates when activeProjects &gt; 0</p>
                                    </div>

                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mt-12 mb-6`}>Multi-Select Filter Dropdown</h3>
                                    <div className="bg-zinc-950 p-8 rounded-xl border border-zinc-800 flex justify-center">
                                        <div className="w-56 rounded-xl border border-zinc-700 bg-zinc-950 flex flex-col relative z-20">
                                            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-800 rounded-t-xl">
                                                <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Filter by Genre</span>
                                                <button className={SurfaceBorderTokens.quietResetAction}>Clear</button>
                                            </div>
                                            <div className="max-h-56 overflow-y-auto p-1.5 space-y-0.5 rounded-b-xl bg-zinc-950">
                                                <label className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${SurfaceBorderTokens.dropdownOptionIdle}`}>
                                                    <span className="material-symbols-outlined !text-[18px] flex-shrink-0 transition-colors text-zinc-600">check_box_outline_blank</span>
                                                    <span className="text-sm select-none truncate">acoustic</span>
                                                </label>
                                                <label className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${SurfaceBorderTokens.dropdownOptionSelected}`}>
                                                    <span className="material-symbols-outlined !text-[18px] flex-shrink-0 transition-colors text-primary">check_box</span>
                                                    <span className="text-sm select-none truncate font-medium">emo</span>
                                                </label>
                                                <label className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg cursor-pointer transition-colors ${SurfaceBorderTokens.dropdownOptionIdle}`}>
                                                    <span className="material-symbols-outlined !text-[18px] flex-shrink-0 transition-colors text-zinc-600">check_box_outline_blank</span>
                                                    <span className="text-sm select-none truncate">punk</span>
                                                </label>
                                            </div>
                                        </div>
                                    </div>

                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mt-12 mb-6`}>Route / Stops Scene Cards &amp; Action Menu</h3>
                                    <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 w-full relative">
                                        <div className="flex flex-col gap-6 items-start">
                                            {/* Top Showcase: Live ROOTS Rail Preview (Core + Auto-Inserted Bridge + Expanded Anchors) */}
                                            <div className="bg-zinc-900 rounded-xl border border-zinc-800 p-4 space-y-3 w-full max-w-sm">
                                                {/* Global Top Strip: Scenes + Single Global Library Utility Button */}
                                                <div className="pb-2.5 border-b border-zinc-800/80 flex items-center justify-between">
                                                    <h4 className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">Scenes</h4>
                                                    <button type="button" className="h-7 flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white transition-all text-[11px] font-medium leading-none cursor-pointer group">
                                                        <span className="material-symbols-outlined !text-[14px]">queue_music</span>
                                                        <span>Library</span>
                                                        <span className="text-[10px] font-mono px-1 rounded bg-zinc-800 text-zinc-400 group-hover:text-zinc-200">1084</span>
                                                    </button>
                                                </div>

                                                {/* Vertical Route / Stops Stack */}
                                                <div className="flex flex-col">
                                                    {/* Stop 1: Compact Curated Core Scene Card with Interactive Kebab Menu */}
                                                    <div
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={() => setDemoRouteActiveStop(1)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDemoRouteActiveStop(1); } }}
                                                        className={`relative rounded-xl border bg-zinc-950 pl-3 pr-4 py-3 transition-all cursor-pointer select-none ${
                                                            demoRouteActiveStop === 1 ? 'border-zinc-700 hover:border-zinc-600' : 'border-zinc-800 hover:border-zinc-700'
                                                        } ${demoRouteMenuOpen ? 'z-30' : 'z-10'}`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold border shrink-0 ${
                                                                    demoRouteActiveStop === 1
                                                                        ? 'bg-primary/15 border-primary/50 text-primary'
                                                                        : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                                                                }`}>1</span>
                                                                <span className={`text-xs font-medium truncate ${demoRouteActiveStop === 1 ? 'text-white' : 'text-zinc-200'}`}>NYCHC</span>
                                                            </div>
                                                            <div className="flex items-center gap-0.5 shrink-0 -my-1" onClick={(e) => e.stopPropagation()}>
                                                                <div className="relative z-20">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setDemoRouteMenuOpen(prev => !prev)}
                                                                        aria-expanded={demoRouteMenuOpen}
                                                                        aria-label="Options for NYCHC"
                                                                        className={`w-8 h-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                                                                            demoRouteMenuOpen
                                                                                ? 'text-white bg-zinc-800'
                                                                                : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
                                                                        }`}
                                                                    >
                                                                        <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                                    </button>
                                                                    {demoRouteMenuOpen && (
                                                                        <>
                                                                            <div
                                                                                className="fixed inset-0 z-10"
                                                                                onClick={() => setDemoRouteMenuOpen(false)}
                                                                            />
                                                                            <div className="absolute right-0 top-full mt-1.5 z-30 w-60 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black text-left space-y-0.5">
                                                                                <button type="button" onClick={() => setDemoRouteMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">edit_square</span>
                                                                                    Edit
                                                                                </button>
                                                                                <button type="button" onClick={() => setDemoRouteMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">edit</span>
                                                                                    Rename
                                                                                </button>
                                                                                <button type="button" onClick={() => setDemoRouteMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">visibility_off</span>
                                                                                    Dim Scene
                                                                                </button>
                                                                                <button type="button" onClick={() => setDemoRouteMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">join_inner</span>
                                                                                    Dim Duplicate Artists
                                                                                </button>
                                                                                <button type="button" disabled className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-500 opacity-40 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-not-allowed">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">arrow_upward</span>
                                                                                    Move Up
                                                                                </button>
                                                                                <button type="button" onClick={() => setDemoRouteMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">arrow_downward</span>
                                                                                    Move Down
                                                                                </button>
                                                                                <div className="my-2 border-t border-zinc-800/80" />
                                                                                <button type="button" onClick={() => setDemoRouteMenuOpen(false)} className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-[#ef4444] hover:bg-red-500/10 rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer">
                                                                                    <span className="material-symbols-outlined !text-[18px] text-[#ef4444] shrink-0">delete</span>
                                                                                    Remove
                                                                                </button>
                                                                            </div>
                                                                        </>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="pl-[30px] mt-1 space-y-1.5">
                                                            <p className="text-[11px] leading-snug text-zinc-400 line-clamp-3 break-words">Madball</p>
                                                            <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
                                                                <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 leading-none">13 Artists</p>
                                                                <span aria-hidden="true" className="text-[10px] font-mono text-zinc-700 leading-none">·</span>
                                                                <p className="text-[10px] font-mono uppercase tracking-wider text-primary/75 leading-none">2 Anchors</p>
                                                            </div>
                                                        </div>
                                                    </div>

                                                    <div className="pl-[13px]">
                                                        <div className="w-5 flex justify-center">
                                                            <div className="w-px h-2.5 bg-zinc-700/80" />
                                                        </div>
                                                    </div>

                                                    {/* Stop 2: Auto-Inserted Collapsed Bridge Scene (Interactive Unselected <-> Camera-Focused) */}
                                                    <div
                                                        role="button"
                                                        tabIndex={0}
                                                        onClick={() => setDemoRouteActiveStop(2)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setDemoRouteActiveStop(2); } }}
                                                        className={`rounded-xl border border-dashed bg-zinc-800/60 pl-3 pr-4 py-3 transition-all cursor-pointer select-none ${
                                                            demoRouteActiveStop === 2
                                                                ? 'border-zinc-500 hover:bg-zinc-800/80'
                                                                : 'border-zinc-600/80 hover:border-zinc-500 hover:bg-zinc-800/80'
                                                        }`}
                                                    >
                                                        <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold border border-dashed shrink-0 ${
                                                                    demoRouteActiveStop === 2
                                                                        ? 'bg-primary/15 border-primary/60 text-primary'
                                                                        : 'bg-zinc-900 border-zinc-600/80 text-zinc-300'
                                                                }`}>2</span>
                                                                <span className={`text-xs font-medium truncate ${demoRouteActiveStop === 2 ? 'text-white' : 'text-zinc-200'}`}>Bridge Scene</span>
                                                            </div>
                                                            <div className="flex items-center gap-0.5 shrink-0 -my-1">
                                                                <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                                                                    <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="pl-[30px] mt-1 space-y-1.5">
                                                            <p className="text-[11px] leading-snug text-zinc-400 line-clamp-3 break-words">Madball · Radiohead</p>
                                                            <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 leading-none">6 Unique Artists</p>
                                                        </div>
                                                    </div>

                                                    <div className="pl-[13px]">
                                                        <div className="w-5 flex justify-center">
                                                            <div className="w-px h-2.5 bg-zinc-700/80" />
                                                        </div>
                                                    </div>

                                                    {/* Stop 3: Expanded Scene Card with Nested Roots & Live ANCHORS Accordion */}
                                                    <div className="rounded-xl border border-zinc-800 bg-zinc-950">
                                                        <div className="pl-3 pr-4 py-3 flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold bg-zinc-900 border border-zinc-800 text-zinc-500 shrink-0">3</span>
                                                                <span className="text-xs font-medium text-zinc-200 truncate">Brit Indie</span>
                                                            </div>
                                                            <div className="flex items-center gap-0.5 shrink-0 -my-1">
                                                                <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                                                                    <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="px-3 pb-3 pt-1 border-t border-zinc-800/70 space-y-2">
                                                            <div className="relative pt-1.5">
                                                                <div className="relative">
                                                                    <input
                                                                        readOnly
                                                                        value=""
                                                                        placeholder="Add root artist"
                                                                        className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-4 pr-11 text-sm font-normal text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none"
                                                                    />
                                                                    <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                                        <div className="flex items-center justify-center rounded-xl w-8 h-8 flex-shrink-0 bg-transparent text-zinc-500 leading-none">
                                                                            <span className="material-symbols-outlined !text-lg">add</span>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            <div className="h-8 w-full min-w-0 flex items-center justify-between gap-2 pl-3.5 pr-1 rounded-lg bg-zinc-800/70 border border-zinc-800 text-white">
                                                                <span className="flex-1 min-w-0 text-[13px] font-normal select-none truncate">Radiohead</span>
                                                                <div className="text-zinc-400 w-8 h-7 flex items-center justify-center rounded-lg shrink-0">
                                                                    <span className="material-symbols-outlined !text-[16px]">close</span>
                                                                </div>
                                                            </div>

                                                            {/* Interactive ANCHORS Accordion inside Expanded Card */}
                                                            <div className="pt-2">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setDemoRouteAnchorsOpen(prev => !prev)}
                                                                    className="flex items-center gap-2 text-[10px] font-medium text-zinc-400 hover:text-zinc-200 transition-colors uppercase tracking-widest cursor-pointer"
                                                                >
                                                                    <span className={`material-symbols-outlined !text-sm transition-transform duration-200 ${demoRouteAnchorsOpen ? 'rotate-180' : ''}`}>expand_more</span>
                                                                    <span>Anchors</span>
                                                                    <ContextualIndicator size="md" state="action">1</ContextualIndicator>
                                                                </button>
                                                                {demoRouteAnchorsOpen && (
                                                                    <div className="mt-2.5 pt-2.5 border-t border-zinc-800/80 space-y-2.5">
                                                                        <div className="flex items-center justify-between text-[9px] font-mono uppercase tracking-widest text-zinc-500">
                                                                            <span>Hard Guardrails</span>
                                                                            <span className="text-primary">1985 - 2027</span>
                                                                        </div>
                                                                        <div className="flex flex-wrap gap-1.5">
                                                                            <span className="text-[10px] px-2 py-0.5 rounded-md border border-primary/40 bg-primary/10 text-primary font-medium">United Kingdom</span>
                                                                            <span className="text-[10px] px-2 py-0.5 rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400">Genre</span>
                                                                            <span className="text-[10px] px-2 py-0.5 rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400">Label</span>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>

                                                <Button type="button" variant="secondary" iconPosition="left" fullWidth className="cursor-pointer">
                                                    <span className="material-symbols-outlined !text-[18px]">add</span>
                                                    <span>Add Scene</span>
                                                </Button>
                                            </div>

                                            {/* Bottom Showcase: Bridge Scene States & Dismissed-Gap Fallback */}
                                            <div className="bg-zinc-900 rounded-xl border border-zinc-800 p-4 space-y-4 w-full max-w-sm">
                                                <div className="pb-2.5 border-b border-zinc-800/80 flex items-center justify-between">
                                                    <h4 className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">Bridge Scene States</h4>
                                                    <span className="text-[10px] font-mono text-zinc-500">Auto &amp; Manual</span>
                                                </div>

                                                {/* State 1: Untouched Unselected Bridge Scene */}
                                                <div className="space-y-1.5">
                                                    <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">Untouched · Unselected</span>
                                                    <div className="rounded-xl border border-dashed border-zinc-600/80 bg-zinc-800/60 pl-3 pr-4 py-3 select-none">
                                                        <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold border border-dashed bg-zinc-900 border-zinc-600/80 text-zinc-300 shrink-0">2</span>
                                                                <span className="text-xs font-medium text-zinc-200 truncate">Bridge Scene</span>
                                                            </div>
                                                            <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0 -my-1">
                                                                <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                            </span>
                                                        </div>
                                                        <div className="pl-[30px] mt-1">
                                                            <p className="text-[11px] leading-snug text-zinc-400 truncate">Madball · Radiohead</p>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* State 2: Untouched Camera-Focused Bridge Scene */}
                                                <div className="space-y-1.5">
                                                    <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">Untouched · Camera-Focused (Neutral Dashed + Yellow Stop Badge)</span>
                                                    <div className="rounded-xl border border-dashed border-zinc-500 bg-zinc-800/60 pl-3 pr-4 py-3 select-none">
                                                        <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold border border-dashed bg-primary/15 border-primary/60 text-primary shrink-0">2</span>
                                                                <span className="text-xs font-medium text-white truncate">Bridge Scene</span>
                                                            </div>
                                                            <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0 -my-1">
                                                                <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                            </span>
                                                        </div>
                                                        <div className="pl-[30px] mt-1">
                                                            <p className="text-[11px] leading-snug text-zinc-400 truncate">Madball · Radiohead</p>
                                                        </div>
                                                    </div>
                                                </div>

                                                {/* State 3: 0-Node Editorial Bridge (Direct Connection -> Zine Anchor) */}
                                                <div className="space-y-1.5">
                                                    <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">0-Node Editorial Bridge (Unnumbered · Click Opens Zine Anchor)</span>
                                                    <div className="rounded-xl border border-dashed border-zinc-600/80 bg-zinc-800/40 hover:border-zinc-500 hover:bg-zinc-800/60 pl-3 pr-4 py-3 select-none transition-colors cursor-pointer">
                                                        <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className="w-5 h-5 rounded-full flex items-center justify-center border border-dashed bg-zinc-900 border-zinc-600/80 text-zinc-400 shrink-0">
                                                                    <span className="material-symbols-outlined !text-[12px]">link</span>
                                                                </span>
                                                                <span className="text-xs font-medium text-zinc-300 truncate">Bridge Scene</span>
                                                            </div>
                                                            <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0 -my-1">
                                                                <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                            </span>
                                                        </div>
                                                        <div className="pl-[30px] mt-1 space-y-1.5">
                                                            <p className="text-[11px] leading-snug text-zinc-400 truncate">Bridges Left &amp; Right</p>
                                                            <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 leading-none">DIRECT CONNECTION · Read in Zine</p>
                                                        </div>
                                                    </div>
                                                    <p className="text-[10px] text-zinc-500 leading-snug">Also supports <code className="text-[10px] bg-zinc-950 text-zinc-400 px-1 rounded font-mono">NO DIRECT BRIDGE · Read in Zine</code> and <code className="text-[10px] bg-zinc-950 text-zinc-400 px-1 rounded font-mono">BRIDGE SKIPPED · Read in Zine</code>. Clicking opens Zine directly at <code className="text-[10px] bg-zinc-950 text-zinc-400 px-1 rounded font-mono">[data-zine-anchor=&quot;section:&#36;&#123;sceneKey&#125;&quot;]</code> without mutating <code className="text-[10px] bg-zinc-950 text-zinc-400 px-1 rounded font-mono">activeSceneId</code>.</p>
                                                </div>

                                                {/* State 4: Dismissed-Gap Manual "+ Add Bridge Scene" Fallback (Calm Neutral) */}
                                                <div className="space-y-1.5">
                                                    <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">Dismissed-Gap Fallback (Inserts Collapsed)</span>
                                                    <div className="pl-3 pr-4 py-2.5 rounded-xl border border-dashed border-zinc-700/80 bg-zinc-950/60 hover:border-zinc-500/90 hover:bg-zinc-900/70 flex items-center justify-between gap-2 text-left transition-all group">
                                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                            <span className="w-5 h-5 rounded-full flex items-center justify-center shrink-0 bg-zinc-900 border border-zinc-800 text-zinc-400 group-hover:text-zinc-200 group-hover:border-zinc-700">
                                                                <span className="material-symbols-outlined !text-[14px]">join_inner</span>
                                                            </span>
                                                            <div className="min-w-0 flex-1">
                                                                <div className="text-xs font-medium text-zinc-300 group-hover:text-white truncate">Add Bridge Scene</div>
                                                                <p className="text-[11px] text-zinc-400 truncate mt-0.5">Connect NYCHC &amp; Brit Indie</p>
                                                            </div>
                                                        </div>
                                                        <span className="w-8 h-8 rounded-xl border border-zinc-700/80 bg-zinc-900 text-zinc-400 group-hover:bg-zinc-800 group-hover:border-zinc-600 group-hover:text-white group-hover:scale-105 flex items-center justify-center shrink-0 transition-all leading-none">
                                                            <span className="material-symbols-outlined !text-lg">add</span>
                                                        </span>
                                                    </div>
                                                </div>

                                                {/* State 5: Uncommitted / Optional Empty Draft (Hollow Solid) */}
                                                <div className="space-y-1.5">
                                                    <span className="block text-[9px] font-mono uppercase tracking-widest text-zinc-500">Uncommitted / Optional Empty Draft (Hollow Solid)</span>
                                                    <div className="rounded-xl border border-zinc-700/80 bg-transparent select-none">
                                                        <div className="pl-3 pr-4 py-3 flex items-center justify-between gap-2 min-h-[20px]">
                                                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                                                <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold border bg-zinc-900 border-zinc-700 text-zinc-400 shrink-0">2</span>
                                                                <span className="text-xs font-medium text-zinc-300 truncate">Scene 2</span>
                                                            </div>
                                                            <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0 -my-1">
                                                                <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                                            </span>
                                                        </div>
                                                        <div className="px-3 pb-3 pt-1 border-t border-zinc-800/70 space-y-2">
                                                            <div className="relative pt-1.5">
                                                                <div className="relative">
                                                                    <input
                                                                        readOnly
                                                                        value=""
                                                                        placeholder="Add 2nd artist (optional)"
                                                                        className="w-full h-10 appearance-none rounded-xl border border-zinc-800 bg-zinc-900 py-2 pl-4 pr-11 text-sm font-normal text-white placeholder:text-zinc-500 focus:border-zinc-700 focus:ring-1 focus:ring-primary focus:outline-none"
                                                                    />
                                                                    <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                                                        <div className="flex items-center justify-center rounded-xl w-8 h-8 flex-shrink-0 bg-transparent text-zinc-500 leading-none">
                                                                            <span className="material-symbols-outlined !text-lg">add</span>
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="text-xs text-zinc-400 leading-relaxed max-w-2xl p-4 rounded-xl border border-zinc-800 bg-zinc-900/40">
                                                <strong className="text-zinc-200">Creation &harr; Post-Curation Unity &amp; Truthful Camera Sync:</strong> Both creation drafts and post-curation scene cards keep calm neutral zinc borders and white/zinc titles; full-card yellow outlines are prohibited. Only the circular stop badge lights up (<code className="text-primary font-mono">bg-primary/15 border-primary/50 text-primary</code>) when the camera is actively framed on that scene in a <strong>multi-scene</strong> Zcene. Manual pan, zoom, <code className="text-zinc-300 font-mono">+</code>/<code className="text-zinc-300 font-mono">-</code>, or <code className="text-zinc-300 font-mono">Fit</code> clears the indicator truthfully, and single-scene Zcenes never stay highlighted.
                                            </div>
                                        </div>
                                    </div>

                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mt-12 mb-6`}>Sectioned Toolbar Popover &amp; Audio-Safe Sheet</h3>
                                    <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 space-y-5 w-full overflow-visible">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">Component: ZineViewMenu</span>
                                            <span className="text-[10px] font-mono text-zinc-500">h-10 · w-72 / w-60 · z-[10050]</span>
                                        </div>
                                        <div className="flex flex-wrap items-start gap-6">
                                            <ZineViewMenu
                                                scenes={demoZineScenes}
                                                overlaps={demoZineOverlaps}
                                                totalCount={54}
                                                bridgesCount={6}
                                                selectedScope={demoZineScope}
                                                onSelectScope={setDemoZineScope}
                                                typeFilter={demoZineType}
                                                onSelectTypeFilter={setDemoZineType}
                                                typeCounts={getDemoTypeCounts(demoZineScope)}
                                                showTypeFilter={true}
                                                sortBy={demoZineSort}
                                                onSelectSort={setDemoZineSort}
                                                showLineageSort={true}
                                                showSoundSort={true}
                                                onReset={() => {
                                                    setDemoZineScope('all');
                                                    setDemoZineType('all');
                                                    setDemoZineSort('default');
                                                }}
                                                isMobile={false}
                                                isOpen={demoZineMenuOpen}
                                                onOpenChange={setDemoZineMenuOpen}
                                                inlinePreview={true}
                                            />
                                            <ZineViewMenu
                                                scenes={[demoZineScenes[0]]}
                                                overlaps={[]}
                                                totalCount={19}
                                                bridgesCount={0}
                                                selectedScope="all"
                                                onSelectScope={() => {}}
                                                typeFilter="all"
                                                onSelectTypeFilter={() => {}}
                                                typeCounts={{ all: 19, artists: 19, labels: 0 }}
                                                showTypeFilter={false}
                                                sortBy={demoSingleZineSort}
                                                onSelectSort={setDemoSingleZineSort}
                                                showLineageSort={true}
                                                showSoundSort={true}
                                                onReset={() => setDemoSingleZineSort('default')}
                                                isMobile={false}
                                                isOpen={demoSingleZineMenuOpen}
                                                onOpenChange={setDemoSingleZineMenuOpen}
                                            />
                                        </div>
                                        <p className="text-xs text-zinc-500 leading-relaxed">
                                            Left: Live inline <strong className="text-zinc-300">Filter</strong> preview (<code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">w-72</code>, <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">inlinePreview</code>) leading with <strong className="text-zinc-300">Sort Order</strong> (<code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">Default / Lineage (Closest) / Sound (Closest) / A–Z / Z–A</code>) above the fold, followed by <strong className="text-zinc-300">Scenes</strong>, dynamic <strong className="text-zinc-300">Cross-Scenes</strong>, and scoped <strong className="text-zinc-300">Type</strong> (<code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">All / Artists / Labels</code>) as consistent checkmark rows. Right: Automatic <strong className="text-zinc-300">Sort</strong> adaptation (<code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">w-60</code>) when no filter sections apply.
                                        </p>
                                    </div>

                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mt-12 mb-6`}>Pinned Card Slot-Picker Popover</h3>
                                    <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 space-y-5 w-full overflow-visible">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">Component: PinSlotPopover</span>
                                            <span className="text-[10px] font-mono text-zinc-500">w-[156px] (4 cols) / w-[192px] (5 cols) · z-[10050]</span>
                                        </div>
                                        <div className="flex flex-wrap items-start gap-6">
                                            <div className="space-y-2">
                                                <div className="flex items-center gap-2">
                                                    <div className={`relative w-8 h-8 flex items-center justify-center border rounded-xl ${SurfaceBorderTokens.cardActionSelected}`}>
                                                        <Pin className="w-[18px] h-[18px]" />
                                                        {!demoPinRemoved && (
                                                            <div className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 bg-zinc-900 border border-zinc-700 text-[9px] font-bold text-white rounded-full">
                                                                {demoPinSlot}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <span className="text-xs text-zinc-400">
                                                        {demoPinRemoved ? 'Card unpinned (demo).' : `Currently pinned at slot #${demoPinSlot} of 6.`}
                                                    </span>
                                                    {demoPinRemoved && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setDemoPinRemoved(false);
                                                                setDemoPinSlot(3);
                                                            }}
                                                            className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                                                        >
                                                            Restore pin
                                                        </button>
                                                    )}
                                                </div>
                                                <PinSlotPopover
                                                    isOpen={!demoPinRemoved}
                                                    onClose={() => {}}
                                                    currentSlot={demoPinSlot}
                                                    totalSlots={6}
                                                    onSelectSlot={(idx) => setDemoPinSlot(idx + 1)}
                                                    onUnpin={() => setDemoPinRemoved(true)}
                                                    inlinePreview={true}
                                                    popoverTestId="design-system-pin-slot-popover"
                                                />
                                            </div>
                                            <div className="space-y-2 text-xs text-zinc-400 max-w-sm leading-relaxed">
                                                <p><strong className="text-zinc-200">Interaction Rules:</strong> Unpinned cards pin in 1 click. When exactly 1 card is pinned, clicking the badge unpins immediately. When 2+ cards are pinned, clicking the badge opens this <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">document.body</code>-portaled popover in both Deep Cuts and Zine View.</p>
                                                <p><strong className="text-zinc-200">Tokens &amp; Safety:</strong> <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">rounded-xl bg-zinc-950/95 border-zinc-700/80 shadow-2xl z-[10050]</code>, adaptive <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">grid-cols-4</code> (2 to 8 pins) or <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">grid-cols-5</code> (9+ pins, <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">max-h-[200px]</code>), viewport-clamped with auto flip-up, closes on outside click, Escape, or scroll, and never dispatches <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">zcene:stop-audio</code>.</p>
                                            </div>
                                        </div>
                                        <p className="pt-4 border-t border-zinc-800/80 text-xs text-zinc-400">
                                            See <a href="#note-composer" className={LINK_INLINE_CLASS}>Note Composer</a> for the governed <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">StickyNotePopover</code> and <code className="text-[11px] bg-zinc-900 text-zinc-300 px-1 py-0.5 rounded font-mono">PersonalNoteComposer</code> specifications.
                                        </p>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Design Guidelines</h3>
                                    <div className="space-y-4">
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Grouping &amp; Hierarchy</h4>
                                            <p className="text-sm text-zinc-400">Unified signed-in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">AccountMenu</code> dropdowns organize 7 core rows (8 for Admin) into 3 compact groups (Wallet &amp; Workspace, Account &amp; Resources, and Session) under a <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">SIGNED IN AS</code> eyebrow, separated by quiet hairline dividers (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">border-t border-zinc-800/80 my-1</code>) with zero section subheaders. Infrequent preferences (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Ready Chime</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Walkthrough</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Cookie Settings</code>) and destructive <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Delete Account</code> live inside the <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">AccountModal</code> dialog.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Border Radius &amp; Monogram Trigger</h4>
                                            <p className="text-sm text-zinc-400">Account dropdown containers use <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">rounded-xl</code> (12px) with a minimum <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">w-60</code> (240px) width and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">p-1.5</code> inner padding, pairing with a calm monochrome circular initials monogram (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">w-9 h-9 rounded-full</code>, 44px touch halo, no external Google photo, no yellow ring, and no green online dot). Compact context menus without trailing value badges (e.g., card actions <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-56</code>, Scene Switcher <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-60</code>) may remain narrower.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Typography & Sizing</h4>
                                            <p className="text-sm text-zinc-400">Labels use comfortable <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-sm font-medium</code> (14px) styling with 18px icons and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">px-3.5 py-2.5</code> (40px to 42px row height) to ensure universal accessibility across both desktop and mobile viewports, with metadata labels in tiny caps (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-[9px] font-bold uppercase</code>) like SIGNED IN AS. <strong>Single-Line + Right-Badge Guardrail:</strong> Every menu button carrying a label and trailing badge (e.g., <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Ready Chime</code> + <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">On</code>/<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Off</code>) MUST apply <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">whitespace-nowrap</code> on the row/label wrapper and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">whitespace-nowrap shrink-0</code> on leading icons and trailing pills. The container uses <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">antialiased</code> font smoothing.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Icon Hover States</h4>
                                            <p className="text-sm text-zinc-400">Context menu icons MUST remain neutral gray (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-zinc-500</code>) on hover. Hover states should only trigger subtle row background/text changes (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">hover:bg-zinc-800 hover:text-zinc-200</code>) without altering icon color.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Item Ordering</h4>
                                            <p className="text-sm text-zinc-400">Menu items follow a strict hierarchy: Primary Action (e.g. Edit) &rarr; Secondary Action (e.g. Share) &rarr; Destructive Action (e.g. Delete, using <code className="text-xs bg-zinc-950 text-[#ef4444] px-1.5 py-0.5 font-mono">text-[#ef4444]</code>). Account deletion is housed safely inside <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">AccountModal</code> Danger Zone instead of the everyday header dropdown.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Sign-In Action CTA</h4>
                                            <p className="text-sm text-zinc-400">Signed-out headers across Landing, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">/help</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">/terms</code>, and shared <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">/z/:id</code> previews replace the legacy guest silhouette avatar and dropdown with a direct white <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Sign in</code> button (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Button variant=&quot;primary&quot; size=&quot;toolbar&quot;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">rounded-xl</code>, zero doorway icon). On shared <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">/z/:id</code> boards (which have no footer), a ghost <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">⋮</code> utility menu sits directly to the left of <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Sign in</code> exposing <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Help</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Terms &amp; Privacy</code>, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Cookie Settings</code> (plus <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Share</code> above a divider on mobile). All sign-in buttons (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Sign in</code> and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Sign in to save</code>) omit doorway icons; left-aligned menu rows such as <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Sign Out</code> retain icons for list rhythm.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Selected &amp; Multi-Select Rows</h4>
                                            <p className="text-sm text-zinc-400">All selectable dropdown menus and sheets (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">ZineViewMenu</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">/crates</code> Sort, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Filter by Genre</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">CountryFilterDropdown</code>, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">DocsSectionSheet</code>) share <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.dropdownOptionSelected</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">{SurfaceBorderTokens.dropdownOptionSelected}</code>) and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.dropdownOptionIdle</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">{SurfaceBorderTokens.dropdownOptionIdle}</code>). Pair selected rows with a <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-primary</code> <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">check</code> or <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">check_box</code> glyph and opaque neutral count pills (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-900 border-zinc-700 text-zinc-200</code>), avoiding translucent yellow row washes. Open triggers with default/idle values stay neutral (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.interactiveChromeOpen</code>) with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">focus-visible:ring-1 focus-visible:ring-primary/70</code>, and active closed triggers use <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.interactiveChromeSelected</code> with brand yellow strictly on the leading icon glyph and an opaque neutral count badge (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-800 border-zinc-700 text-zinc-200</code>). Inline <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Reset</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Clear</code> actions use <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">SurfaceBorderTokens.quietResetAction</code>.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Stacking Context & Rendering</h4>
                                            <p className="text-sm text-zinc-400">To prevent WebKit GPU clipping bugs, <strong>never use <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">overflow-hidden</code> on an absolute container</strong> that holds a nested scrollable element. Instead, apply <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">rounded-t-xl</code> and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">rounded-b-xl</code> explicitly to the top and bottom inner children. Always wrap the trigger in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">relative z-10</code> to elevate the stacking context safely above adjacent flex/scroll layers. <strong>Parent Container Elevation:</strong> When an absolute dropdown menu overflows its parent card, folder container, or table row, the parent wrapper must dynamically elevate its stacking context (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">z-50</code> when <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">activeMenuId</code> is active within it, pairing with <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">z-[70]</code> on the open menu container) to prevent later DOM siblings (such as subsequent folder tabs or table rows) from painting over the open menu.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Route / Stops Scene Cards &amp; Portaled Kebab Menu</h4>
                                            <p className="text-sm text-zinc-400">ROOTS stacks scenes vertically as circular numbered stops (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">rounded-full 1, 2, 3</code>) inside a 3-zone split-flex shell (pinned <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Scenes + Library</code> header, scrollable card stack where all uncommitted empty scenes including initial Scene 1, auto-teased Scene 2, and newly added empty scenes render on a hollow solid-bordered surface (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-transparent border-zinc-700/80</code> active / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">border-zinc-800</code> inactive, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-900</code> input matching UI Background, neutral badge <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-900 border-zinc-700 text-zinc-400</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">text-zinc-300</code> title, unified primary focus ring (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">focus:ring-1 focus:ring-primary</code>) across all ROOTS inputs, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">"Add 2nd artist (optional)"</code> placeholder) before snapping to committed solid Recessed Surface (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-950</code>, <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">border-primary</code>) once at least one root artist is added, running a one-shot auto-tease on a fresh uncurated board when Scene 1 gains its first root by collapsing Scene 1 and expanding optional Scene 2 (which stays quietly unfocused so it never competes with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Create Zcene</code>, while non-teased <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">0 -&gt; 1</code> commits on Scenes 2..5 auto-collapse and blur via <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">suppressNextAutoExpandRef</code> even across Bridge-shift re-indexing while keeping intentional <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">1 -&gt; 2+</code> re-opened multi-root edits and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">1 -&gt; 0</code> removals open alongside the input-first card layout and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Add root artist</code> placeholder (on unmapped draft boards where <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">!hasAnyMappedScene</code>, collapsed active cards settle into the calm dark/charcoal surface <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">border-zinc-800</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">border-zinc-600/80</code> and show <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">border-primary</code> only when expanded, while mapped boards preserve <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">border-primary</code> on collapsed active cards), and desktop-only intentional auto-focus activates Scene 1 on fresh blank project arrival and newly added scenes on explicit <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">+ Add Scene</code> clicks via <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">preventScroll: true</code> without dismissing onboarding, and mobile/coarse-pointer viewports suppress auto-focus) while reserving <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">border-dashed</code> strictly for Bridge Scenes and auto-pruning empty draft scenes on <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Create / Update Zcene</code>), plus auto-inserting a collapsed <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Bridge Scene</code> between adjacent disjoint stops (styled with a full-width WCAG AA/AAA charcoal dashed surface <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-800/60 border-dashed</code> in both unselected (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">border-zinc-600/80</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">bg-zinc-900 border-dashed text-zinc-300</code> badge, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">text-zinc-200</code> title, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">text-zinc-400</code> subtitle) and active (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">border-primary shadow-sm</code>, <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">bg-primary/15 border-dashed border-primary/60 text-primary</code> badge, <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-primary</code> title) states until edited, remaining strictly non-editable dashed connectors (never graduating to 10T custom scenes on anchor filter or root customization) with smart <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Bridge Scene 1 / 2</code> numbering and falling back to the dashed <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">+ Add Bridge Scene</code> slot if dismissed (which also inserts collapsed), plus a permanently pinned <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Create / Update Zcene</code> footer). Curated standalone scenes adopt a short AI-generated <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">curatedSceneName</code> (1-3 words, max 20 chars) while <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">customName</code> stays strictly reserved for explicit user <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Rename</code> input and default Bridge labels. Draft scene cards act as expandable builder accordions (clicking or pressing Enter/Space toggles expansion without header chevrons, while right-side actions and the expanded body stop propagation), whereas curated scene cards act as collapsed map navigation tabs (first click selects and centers the scene cluster while keeping the card collapsed; clicking an already-active curated card again, pressing Enter/Space, or opening <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">more_vert -&gt; Edit</code> toggles it open for editing). Card headers lock stop circles, titles, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">more_vert</code> actions to a top rail (omitting per-card and CTA root-count pills so board-wide totals live strictly in <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">ROOTS [N]</code> across the header, collapsed rail, and mobile tab) so collapsed cards can wrap root artists up to 3 lines (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">line-clamp-3</code>) with a quiet borderless <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">text-[10px] font-mono uppercase tracking-wider</code> micro-line on the canonical 10px Micro / Label floor showing <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">N UNIQUE ARTISTS</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">text-zinc-500</code>) on curated Bridge Scenes (mirroring Zine <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">UNIQUE ARTISTS</code>) and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">N ANCHORS</code> (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-primary/75</code>) composed cleanly in a single flex-wrap row without vertical jump on expand/collapse. Expanded cards render slimmer <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-8</code> (32px) nested root rows beneath the <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-10</code> input with an internal <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">close</code> button aligned beneath <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">+</code> and a clean <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Anchors</code> drawer (whose hairline divider appears only when expanded) using the canonical square Contextual Indicator (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-5 min-w-5 rounded-md</code>). Both the <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">w-60</code> <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">more_vert</code> menu (offering <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Edit / Collapse</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Rename</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Move Up / Move Down</code>, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Remove</code> on draft and curated scenes (Bridge Scenes remain strictly non-editable dashed connectors showing <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Bridges left &amp; right</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">0T Bundled</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">5T Solo</code> on drafts, unnumbered <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">link</code> icon badges with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">DIRECT CONNECTION · Read in Zine</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">NO DIRECT BRIDGE · Read in Zine</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">BRIDGE SKIPPED · Read in Zine</code> on 0-node outcomes (Direct Connection / No Direct Bridge / Bridge Skipped; clicking jumps directly to <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">[data-zine-anchor=&quot;section:&#36;&#123;sceneKey&#125;&quot;]</code> without calling <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">onSelectScene</code>, while <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">computeVisualSceneNumberMap</code> keeps dense visual numbering <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">1, 2</code> across populated stops), Remove-only draft menus with zero orphan divider, and safe post-curation Rename without 10T graduation), plus neutral <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Dim Scene / Show Scene</code> and live active-duplicate guarded <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Dim Duplicate Artists / Show Duplicate Artists</code> map visibility toggles once curated) and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">#seed-autocomplete-list</code> portal to <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">document.body</code> at <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">z-[90]</code> with auto flip-up near the pinned footer to eliminate scroll clipping.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Header Utility Button Parity</h4>
                                            <p className="text-sm text-zinc-400">Compact top-strip utility buttons (such as <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Library [1084]</code> and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Import Library</code>) share identical compact button architecture (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">h-7 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white text-[11px] font-medium leading-none</code>) with monospace count badges (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">text-[10px] font-mono px-1 rounded bg-zinc-800 text-zinc-400</code>). Stack-level actions like <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">+ Add Scene</code> below the Route stack use the canonical full-width Secondary Button (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">&lt;Button variant="secondary" fullWidth /&gt;</code>).</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Zine Sectioned Popover &amp; Audio-Safe Mobile Sheet</h4>
                                            <p className="text-sm text-zinc-400">Zine toolbars replace native OS selects with <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">&lt;ZineViewMenu /&gt;</code> using a consistent single-word <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Filter</code> (when multi-scene or mixed Artists &amp; Labels exist) or <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Sort</code> (sort-only) <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-9</code> trigger across both desktop and mobile. On desktop, it opens a <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">w-72</code> (or <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-60</code> sort-only) dark popover with zero outer <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">overflow-hidden</code> and one unified scrollable checkmark-row list leading with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Sort Order</code> above the fold (tiered <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Default / A–Z / Z–A</code> plus conditional <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">Lineage (Closest) / Sound (Closest)</code> Gravity sorting placed directly after <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Default</code>, auto-hidden when <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Type: Labels</code> or unscored, preserving pinned numbers from <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">pinnedNodes</code>), followed by strict exclusive <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Scenes</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Cross-Scenes</code>, and scoped <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Type</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">All / Artists / Labels</code>), with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">whitespace-nowrap shrink-0</code> count pills and a header <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Reset</code> action (use <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Reset</code> for default-restoring menus and sliders, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Clear</code> for emptyable checkbox or text filters like <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">Filter by Genre</code>). Below <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">md:</code> (&lt;768px), the same trigger portals an audio-safe dark bottom sheet to <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">document.body</code> at <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">z-[10050]</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">min-h-[44px]</code> touch rows, zero sticky footer). Modals and sheets across the app preserve active 30-second audio previews.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="form-controls">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Form Controls</h2>
                        <div className="space-y-12">
                            {/* Checkbox Variant */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Checkbox</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Component: Checkbox</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-6 leading-relaxed max-w-2xl">
                                    Zcene uses a fully custom Checkbox built with Tailwind <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">peer</code> utilities over a visually hidden native input to maintain accessibility while enforcing brand styling.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-zinc-900/30 p-8 rounded-2xl border border-zinc-800">
                                    <div className={`space-y-4 p-4 bg-zinc-900/60 rounded-xl border ${SurfaceBorderTokens.structuralDivider} h-fit`}>
                                        <Checkbox label="Default unchecked state" />
                                        <Checkbox checked readOnly label="Checked state" />
                                        <Checkbox disabled label="Disabled state" className="opacity-50 pointer-events-none" />
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Implementation</p>
                                        <pre className="text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-xl p-4 overflow-x-auto leading-relaxed font-mono">{
`<Checkbox 
  label="I agree to the terms"
  checked={isChecked}
  onChange={(e) => setIsChecked(e.target.checked)}
/>`
                                        }</pre>
                                    </div>
                                </div>
                            </div>

                            {/* Selection Radio Cross-Reference */}
                            <div className="p-6 bg-zinc-900/30 rounded-2xl border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                <div className="space-y-1.5">
                                    <div className="flex items-center gap-2">
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Selection Radio Rows</h3>
                                        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">DisambiguationRadio</span>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                                        Single-choice radio cards (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">&lt;DisambiguationRadio /&gt;</code>) are used when resolving artist homonym collisions inside <strong>Confirm Your Artists</strong>.
                                    </p>
                                </div>
                                <a
                                    href="#dialogs"
                                    onClick={(e) => handleNavClick(e, 'dialogs')}
                                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-700 bg-zinc-950 text-xs font-medium text-primary hover:border-primary/60 transition-colors whitespace-nowrap shrink-0 self-start sm:self-center"
                                >
                                    <span>Inspect Live Specimen</span>
                                    <span className="material-symbols-outlined !text-[16px]">arrow_forward</span>
                                </a>
                            </div>
                        </div>
                    </section>

                    <section id="inputs">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Inputs & Dropdowns</h2>
                        <div className="space-y-24">
                            {/* Input Size Scale */}
                            <div className="p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800">
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary`}>Input & Select Size Scale</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Component: Select, InputSizes</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Variants: sm, md</span>
                                    </div>
                                </div>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                    <div className="space-y-4">
                                        <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col gap-4 justify-center">
                                            <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                                                type="text" 
                                                placeholder="Compact Input (sm)" 
                                                className={`w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none ${InputSizes.sm.base} px-3`} 
                                            /> 
                                            <Select variant="sm" defaultValue="none">
                                                <option value="none">Compact Select (sm)</option>
                                            </Select>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest">Compact (sm)</h4>
                                            <p className="text-xs text-zinc-500 mt-1 font-mono"><code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">py-1.5</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">text-xs</code></p>
                                            <p className="text-xs text-zinc-400 mt-2">Used for tight inline controls, such as headers and sub-nav filters.</p>
                                        </div>
                                    </div>

                                    <div className="space-y-4">
                                        <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col gap-4 justify-center">
                                            <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                                                type="text" 
                                                placeholder="Standard Input (md)" 
                                                className={`w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none ${InputSizes.md.base} px-4`} 
                                            /> 
                                            <Select variant="md" defaultValue="none">
                                                <option value="none">Standard Select (md)</option>
                                            </Select>
                                        </div>
                                        <div>
                                            <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest">Standard (md)</h4>
                                            <p className="text-xs text-zinc-500 mt-1 font-mono"><code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">h-10</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">py-2</code> <code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">text-sm</code></p>
                                            <p className="text-xs text-zinc-400 mt-2">The default size for all main forms and primary layout inputs.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Fully-Featured Search Input */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Fully-Featured Search Input</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">Component: ToolbarSearch</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Optimum: 256px (max-w-64)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Wide: 320px (sm:w-80)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Breakpoint: md (768px / isSmallScreen)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Unified Height: h-9 (36px)</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Copy: &ldquo;Find in &lt;view&gt;...&rdquo;</span>
                                    </div>
                                </div>
                                <div className="space-y-8 bg-zinc-900/30 p-8 rounded-2xl border border-zinc-800">
                                    <div className="space-y-2.5 max-w-3xl">
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Unified toolbar search primitive used across <strong>Crates</strong> (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">size=&quot;control&quot;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-9</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">&quot;Search Zcenes...&quot;</code>), <strong>Stack Archive</strong> (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">size=&quot;control&quot;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-9</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">&quot;Find in archive...&quot;</code>), <strong>Admin Author P&amp;L</strong> (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">width=&quot;wide&quot;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">sm:w-80</code>), and <strong>Zine</strong> (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">size=&quot;toolbar&quot;</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-9</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">&quot;Find in zine...&quot;</code>), with backward-compatible <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">size</code> resolving uniformly to <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">h-9</code> (36px). Built on <strong>The Void</strong> (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">bg-zinc-950</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">border-zinc-700</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">focus:ring-1 focus:ring-primary</code>). Always open inline at <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">md:</code> (&ge;768px); collapses below <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">md:</code> into a secondary <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-9 h-9</code> icon button (with 44px touch halo) that opens a full-width <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">absolute inset-0</code> toolbar takeover (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">z-20</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">z-30</code>) with zero vertical layout shift.
                                        </p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            <strong className="text-zinc-200">Governed Width Tokens:</strong> Desktop inline search defaults to <code className="text-[11px] bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">width=&quot;optimum&quot;</code> (<code className="text-[11px] bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-full flex-1 min-w-0 max-w-64</code> &rarr; <strong>256px</strong>) so compact toolbars stay balanced at tight <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">768px</code> widths. Use <code className="text-[11px] bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">width=&quot;wide&quot;</code> (<code className="text-[11px] bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-full sm:w-80 sm:shrink-0</code> &rarr; <strong>320px</strong>) for table/ledger identity filters alongside a section header (e.g. Admin Control Room <strong>Author P&amp;L</strong>), <code className="text-[11px] bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">width=&quot;full&quot;</code> for standalone full-width modal rows, or <code className="text-[11px] bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">width=&quot;custom&quot;</code> with explicit <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">className</code> sizing when a layout requires a bespoke cap. Mobile <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">absolute inset-0</code> takeovers always span 100% width.
                                        </p>
                                    </div>

                                    {/* Desktop Inline Specimens */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                        <div className="space-y-3">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Desktop Inline: Empty State (256px Optimum)</p>
                                            <ToolbarSearch
                                                value={demoInlineSearchEmpty}
                                                onChange={setDemoInlineSearchEmpty}
                                                placeholder="Search Zcenes..."
                                                isMobile={false}
                                                size="toolbar"
                                            />
                                        </div>
                                        <div className="space-y-3">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Desktop Inline: Filled State (Clear Available)</p>
                                            <ToolbarSearch
                                                value={demoInlineSearchFilled}
                                                onChange={setDemoInlineSearchFilled}
                                                placeholder="Find in zine..."
                                                isMobile={false}
                                                size="toolbar"
                                            />
                                        </div>
                                    </div>

                                    {/* Interactive Mobile In-Place Takeover Specimens */}
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 border-t border-zinc-800/80">
                                        <div className="space-y-3">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Mobile In-Place Takeover (375px Interactive Preview)</p>
                                            <div className="relative h-16 max-w-[375px] rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                                    <ToolbarSearch
                                                        value={demoMobileSearchQuery}
                                                        onChange={setDemoMobileSearchQuery}
                                                        placeholder="Find in zine..."
                                                        isMobile={true}
                                                        isMobileOpen={demoMobileSearchOpen}
                                                        onMobileOpenChange={(open) => {
                                                            setDemoMobileSearchOpen(open);
                                                            if (open) setDemoMobileZineMenuOpen(false);
                                                        }}
                                                        size="toolbar"
                                                        overlayClassName="z-20 px-4 rounded-xl bg-zinc-950/95 backdrop-blur-md"
                                                    />
                                                    <div
                                                        className={`flex items-center min-w-0 transition-opacity duration-150 ${demoMobileSearchOpen ? 'opacity-0 pointer-events-none' : ''}`}
                                                        aria-hidden={demoMobileSearchOpen ? true : undefined}
                                                        inert={demoMobileSearchOpen}
                                                    >
                                                        <ZineViewMenu
                                                            scenes={demoZineScenes}
                                                            overlaps={demoZineOverlaps}
                                                            totalCount={54}
                                                            bridgesCount={6}
                                                            selectedScope={demoMobileZineScope}
                                                            onSelectScope={setDemoMobileZineScope}
                                                            typeFilter={demoMobileZineType}
                                                            onSelectTypeFilter={setDemoMobileZineType}
                                                            typeCounts={getDemoTypeCounts(demoMobileZineScope)}
                                                            showTypeFilter={true}
                                                            sortBy={demoMobileZineSort}
                                                            onSelectSort={setDemoMobileZineSort}
                                                            onReset={() => {
                                                                setDemoMobileZineScope('all');
                                                                setDemoMobileZineType('all');
                                                                setDemoMobileZineSort('default');
                                                            }}
                                                            isMobile={true}
                                                            isOpen={demoMobileZineMenuOpen}
                                                            onOpenChange={setDemoMobileZineMenuOpen}
                                                        />
                                                    </div>
                                                </div>
                                                <div
                                                    className={`flex items-center gap-2 shrink-0 transition-opacity duration-150 ${demoMobileSearchOpen ? 'opacity-0 pointer-events-none' : ''}`}
                                                    aria-hidden={demoMobileSearchOpen ? true : undefined}
                                                    inert={demoMobileSearchOpen}
                                                >
                                                    <Button variant="secondary" size="toolbar" type="button" className="w-9 !px-0 justify-center relative before:absolute before:inset-[-4px] before:content-['']" aria-label="Demo Save as PDF">
                                                        <span className="material-symbols-outlined !text-[18px]">picture_as_pdf</span>
                                                    </Button>
                                                    <Button variant="secondary" size="toolbar" iconPosition="left" type="button" className="w-[88px]">
                                                        <span className="material-symbols-outlined !text-[18px] -ml-0.5">edit</span>
                                                        <span>Edit</span>
                                                    </Button>
                                                </div>
                                            </div>
                                            <p className="text-xs text-zinc-500">Tap the search icon for the synchronous <code className="text-zinc-300 font-mono">absolute inset-0</code> takeover (marks sibling <code className="text-zinc-300 font-mono">Filter</code>, <code className="text-zinc-300 font-mono">PDF</code>, and <code className="text-zinc-300 font-mono">Edit</code> controls <code className="text-zinc-300 font-mono">inert</code>), or tap <strong className="text-zinc-300">Filter</strong> to open the audio-safe <code className="text-zinc-300 font-mono">z-[10050]</code> bottom sheet.</p>
                                        </div>

                                        <div className="space-y-3">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Mobile Collapsed: Active Filter Indicator</p>
                                            <div className="relative h-16 max-w-[375px] rounded-xl border border-zinc-800 bg-zinc-950/70 px-4 flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                    <ToolbarSearch
                                                        value={demoMobileActiveQuery}
                                                        onChange={setDemoMobileActiveQuery}
                                                        placeholder="Find in zine..."
                                                        isMobile={true}
                                                        isMobileOpen={demoMobileActiveOpen}
                                                        onMobileOpenChange={setDemoMobileActiveOpen}
                                                        size="toolbar"
                                                        overlayClassName="z-20 px-4 rounded-xl bg-zinc-950/95 backdrop-blur-md"
                                                    />
                                                    <span className="text-xs text-zinc-400">
                                                        Active query: <code className="text-primary font-mono">&ldquo;{demoMobileActiveQuery || 'none'}&rdquo;</code>
                                                    </span>
                                                </div>
                                            </div>
                                            <p className="text-xs text-zinc-500">If collapsed while a query is active, the icon button elevates with <code className="text-zinc-300 font-mono">border-primary/70 text-primary bg-primary/10</code> and a <code className="text-zinc-300 font-mono">bg-primary</code> status dot so filters are never invisible.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Blended Autocomplete Dropdown (ROOTS Panel) */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Blended Autocomplete Dropdown (ROOTS & Root Input)</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">Debounce: 200ms</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Prefix Cache: 100 entries</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Unified Relevance-Ranked List</span>
                                    </div>
                                </div>
                                <div className="p-6 bg-zinc-900/30 rounded-2xl border border-zinc-800 space-y-4">
                                    <p className="text-sm text-zinc-300 leading-relaxed max-w-3xl">
                                        The ROOTS <strong>Add root artist</strong> autocomplete merges three sources into one deduplicated, relevance-ranked list with no section headers and no right-hand genre text: a user&apos;s uploaded personal music library (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">libraryArtists</code>), the global Firestore catalog (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">/artists</code>), and the lazy-loaded static Wikidata directory (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">/catalog/v1/&#123;xx&#125;.json</code>).
                                    </p>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                                        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-primary uppercase tracking-widest mb-2">Unified Dropdown &amp; Free-Text Row</p>
                                            <div className="mb-2 rounded-lg border border-zinc-800 bg-zinc-950 overflow-hidden divide-y divide-zinc-800/40">
                                                <div className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary bg-zinc-800 border-b border-zinc-800/80">+ Add &ldquo;Typed Artist&rdquo;</div>
                                                <div className="w-full px-3.5 py-2 text-sm flex items-center justify-between gap-2.5 text-zinc-200">
                                                    <span className="truncate font-medium">The Times</span>
                                                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-500 shrink-0 ml-2">
                                                        <span className="material-symbols-outlined !text-[12px]" aria-hidden="true">queue_music</span>
                                                        <span>Library</span>
                                                    </span>
                                                </div>
                                                <div className="w-full px-3.5 py-2 text-sm flex items-center justify-between gap-2.5 text-zinc-200">
                                                    <span className="truncate font-medium">The Band</span>
                                                </div>
                                            </div>
                                            <p className="text-xs text-zinc-400 leading-relaxed">Opens at 2+ characters so 1-letter typing stays calm (plain <kbd className="text-[9px] bg-zinc-800 text-zinc-300 px-1 py-0.5 rounded font-mono">Enter</kbd> and <code className="text-[11px] text-zinc-300 font-mono">+</code> still submit 1-letter acts like <em>X</em>). No section headers and no right-hand genre text. Pinned <code className="text-[11px] text-zinc-300 font-mono">+ Add &ldquo;[typed]&rdquo;</code> appears whenever the input has no exact match (and no <code className="text-[11px] text-zinc-300 font-mono">;</code>). Full click and <kbd className="text-[9px] bg-zinc-800 text-zinc-300 px-1 py-0.5 rounded font-mono">ArrowDown</kbd> / <kbd className="text-[9px] bg-zinc-800 text-zinc-300 px-1 py-0.5 rounded font-mono">ArrowUp</kbd> / <kbd className="text-[9px] bg-zinc-800 text-zinc-300 px-1 py-0.5 rounded font-mono">Enter</kbd> parity.</p>
                                        </div>
                                        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest mb-1">Word-Prefix Relevance Ranking</p>
                                            <p className="text-xs text-zinc-400 leading-relaxed">Uses <code className="text-[11px] text-zinc-300 font-mono">shared/artistWordPrefixMatch.ts</code> to rank the unified list purely by relevance: exact match, then start-of-name prefix (ignoring a leading &ldquo;The&rdquo;), then later-word prefix, then A-Z. For example, <code className="text-[11px] text-zinc-300 font-mono">the time</code> ranks <em>The Times</em> ahead of <em>The Life and Times</em>; <code className="text-[11px] text-zinc-300 font-mono">beet</code> finds Beethoven, <code className="text-[11px] text-zinc-300 font-mono">beat</code> finds The Beatles, and <code className="text-[11px] text-zinc-300 font-mono">ban</code> rejects Caliban and Suburban Scum.</p>
                                        </div>
                                        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest mb-1">Global Archive &amp; Static Catalog</p>
                                            <p className="text-xs text-zinc-400 leading-relaxed">Queries canonical non-stub <code className="text-[11px] text-zinc-300 font-mono">/artists</code> docs via debounced 200ms <code className="text-[11px] text-zinc-300 font-mono">searchTokens</code> word/surname prefix matching (<code className="text-[11px] text-zinc-300 font-mono">array-contains</code> via <code className="text-[11px] text-zinc-300 font-mono">buildArtistSearchTokens</code> with <code className="text-[11px] text-zinc-300 font-mono">documentId()</code> fallback when &lt; <code className="text-[11px] text-zinc-300 font-mono">limitCount</code>) and an in-memory 100-entry session cache, plus lazy-loaded 2-char word-prefix shards (<code className="text-[11px] text-zinc-300 font-mono">services/staticArtistCatalog.ts</code>, <code className="text-[11px] text-zinc-300 font-mono">/catalog/v1/&#123;xx&#125;.json</code> built from Wikidata <code className="text-[11px] text-zinc-300 font-mono">P2850</code> + English Wikipedia). Merged with <code className="text-[11px] text-zinc-300 font-mono">libraryArtists</code> by <code className="text-[11px] text-zinc-300 font-mono">normalizeArtistMatchKey</code>, preserving <code className="text-[11px] text-zinc-300 font-mono">isInLibrary: true</code> (subtle <code className="text-[11px] text-zinc-300 font-mono">Library</code> indicator) and suppressing already-selected roots.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Dropdowns */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Dropdowns & Selects</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 40px / h-10</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-4</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm</span>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-zinc-900/30 p-8 rounded-2xl border border-zinc-800">
                                    <div className="space-y-4">
                                        <div className="flex items-center justify-between gap-2">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Standard Select</p>
                                            <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Legacy · Non-Toolbar</span>
                                        </div>
                                        <div className="relative">
                                            <select className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-300 py-2 px-4 text-sm focus:ring-1 focus:ring-primary focus:outline-none cursor-pointer">
                                                <option>Sort by Relevance</option>
                                                <option>Sort by Date</option>
                                                <option>Sort by Name</option>
                                            </select>
                                            <span className="material-symbols-outlined pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 !text-[18px]">arrow_drop_down</span>
                                        </div>
                                        <p className="text-xs text-zinc-500 leading-relaxed">
                                            Legacy native select wrapper (<code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Select</code> / <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">InputSizes</code> retained for backwards compatibility). Production dark-theme toolbars must use custom popovers and sheets (<code className="text-[11px] bg-zinc-950 text-primary px-1 py-0.5 rounded font-mono">&lt;ZineViewMenu /&gt;</code>) rather than native OS dropdown menus.
                                        </p>
                                    </div>

                                    <InteractiveFilterableSelectDemo />
                                </div>
                                <div className="mt-8 border border-zinc-800 bg-zinc-900/30 p-8 rounded-2xl">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                        <div className="space-y-4">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Control Bar Trigger (36px · Library &amp; Crates)</p>
                                            <button type="button" className={`flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-200 px-3 ${LayoutSizes.controlBar} text-xs font-medium transition-colors`}>
                                                <span className="material-symbols-outlined !text-[14px]">filter_list</span>
                                                Filter List
                                                <span className="material-symbols-outlined !text-[14px]">expand_more</span>
                                            </button>
                                            <p className="text-xs text-zinc-500 leading-relaxed">
                                                Compact popover triggers used alongside segmented toggles (such as the &ldquo;All Genres&rdquo; filter) explicitly use <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">{LayoutSizes.controlBar}</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">36px</code>) for vertical parity.
                                            </p>
                                        </div>
                                        <div className="space-y-4">
                                            <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Zine Toolbar Trigger (36px · Desktop Popover + Mobile Sheet)</p>
                                            <div className="flex flex-wrap items-center gap-2.5">
                                                <span className="h-9 rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-300 text-sm pl-3 pr-2 inline-flex items-center gap-1.5 font-medium">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-400">tune</span>
                                                    Filter
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-400">arrow_drop_down</span>
                                                </span>
                                                <span className="h-9 rounded-xl border border-primary/60 bg-primary/10 text-primary text-sm pl-3 pr-2 inline-flex items-center gap-1.5 font-medium">
                                                    <span className="material-symbols-outlined !text-[18px] text-primary">tune</span>
                                                    Bridge Scene
                                                    <span className="text-[10px] font-mono bg-primary/15 border border-primary/30 text-primary px-1.5 py-0.5 rounded leading-none">2</span>
                                                    <span className="material-symbols-outlined !text-[18px] text-primary">arrow_drop_down</span>
                                                </span>
                                                <span className="h-9 rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-300 text-sm pl-3 pr-2 inline-flex items-center gap-1.5 font-medium">
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-400">swap_vert</span>
                                                    Sort
                                                    <span className="material-symbols-outlined !text-[18px] text-zinc-400">arrow_drop_down</span>
                                                </span>
                                            </div>
                                            <p className="text-xs text-zinc-500 leading-relaxed">
                                                Powered by <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">&lt;ZineViewMenu /&gt;</code> at <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">h-9</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">36px</code>) to align flush with <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">ToolbarSearch</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">Save as PDF</code>, and <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 font-mono">Edit</code>. Renders <strong className="text-zinc-300">Filter</strong> whenever Scenes or mixed <strong className="text-zinc-300">Type</strong> filters apply, falls back to <strong className="text-zinc-300">Sort</strong> on single-type single-scene Zines, and opens a <code className="text-xs bg-zinc-950 text-primary px-1 py-0.5 font-mono">z-[10050]</code> audio-safe sheet on mobile.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Input States */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Input States</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Radius: 12px / rounded-xl</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Height: 40px / h-10</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Padding: px-4 py-2</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Font: 14px / text-sm</span>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Focus State</p>
                                        <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                                            type="text" 
                                            defaultValue="Active Focus" 
                                            className="w-full h-10 appearance-none rounded-xl border border-primary bg-zinc-950 py-2 px-4 text-sm text-white ring-1 ring-primary outline-none" 
                                        />
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Error State</p>
                                        <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                                            type="text" 
                                            defaultValue="Invalid Entry" 
                                            className="w-full h-10 appearance-none rounded-xl border-red-500 bg-zinc-950 py-2 px-4 text-sm text-white focus:ring-1 focus:ring-red-500 outline-none" 
                                        />
                                        <p className="text-[10px] text-red-500 font-medium">Please enter a valid artist name.</p>
                                    </div>
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Disabled State</p>
                                        <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                                            disabled
                                            type="text" 
                                            placeholder="Locked Input" 
                                            className="w-full h-10 appearance-none rounded-xl border border-zinc-800 bg-zinc-950 py-2 px-4 text-sm text-zinc-600 cursor-not-allowed outline-none" 
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Password Input Variant */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Password Input</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">type=&quot;password&quot; / &quot;text&quot;</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Icons: VisibilityIcon / VisibilityOffIcon</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-6 leading-relaxed max-w-2xl">
                                    All password inputs must include a show/hide toggle using the <strong>VisibilityIcon</strong> and <strong>VisibilityOffIcon</strong> from <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">components/Icons.tsx</code>.
                                    The input is wrapped in a <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">relative</code> container. <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">pr-11</code> is added to the input to prevent text from sliding under the button.
                                    The toggle button uses <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">tabIndex={-1}</code> to keep tab order on the submit action.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8 bg-zinc-900/30 p-8 rounded-2xl border border-zinc-800">
                                    <PasswordInputDemo />
                                    <div className="space-y-4">
                                        <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">Implementation</p>
                                        <pre className="text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-xl p-4 overflow-x-auto leading-relaxed font-mono">{
`const [show, setShow] = useState(false);

<div className="relative">
  <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
    type={show ? 'text' : 'password'}
    className="... pr-11"
  />
  <button
    type="button"
    tabIndex={-1}
    onClick={() => setShow(v => !v)}
    className="absolute right-3 top-1/2
               -translate-y-1/2 ..."
  >
    {show
      ? <VisibilityOffIcon className="w-4 h-4" />
      : <VisibilityIcon className="w-4 h-4" />
    }
  </button>
</div>`
                                        }</pre>
                                    </div>
                                </div>
                            </div>

                            {/* Input Character Limits & Overflow Guardrails */}
                            <div>
                                <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Input Character Limits &amp; Overflow Guardrails</h3>
                                    <div className="flex flex-wrap gap-2">
                                        <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">Source: shared/inputLimits.ts</span>
                                        <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Shared INPUT_LIMITS</span>
                                    </div>
                                </div>
                                <p className="text-sm text-zinc-400 mb-6 leading-relaxed max-w-3xl">
                                    Every user-editable text field binds to <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">INPUT_LIMITS</code> so UI <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">maxLength</code> caps, save-time clamping, and validation stay synchronized. Truncated dynamic headings pair <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">min-w-0</code> + <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">truncate</code> (or <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">break-words</code> on wrapped prose/modals) with native <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">title</code> hover reveals where no custom tooltip or copy prompt exists.
                                </p>
                                <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-900/30">
                                    <table className="w-full text-left border-collapse text-xs">
                                        <thead>
                                            <tr className="border-b border-zinc-800 bg-zinc-950/60 text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                                                <th className="py-3 px-4">Token</th>
                                                <th className="py-3 px-4">Cap</th>
                                                <th className="py-3 px-4">Surfaces Covered</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">PROJECT_TITLE</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.PROJECT_TITLE}</td>
                                                <td className="py-2.5 px-4">Header inline rename &amp; Crates Rename modal (live counter)</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">SCENE_NAME</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.SCENE_NAME}</td>
                                                <td className="py-2.5 px-4">ROOTS Scene Rename modal (live counter) &amp; App rename clamp</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">MARKER_NAME</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.MARKER_NAME}</td>
                                                <td className="py-2.5 px-4">Markers modal Name input (live counter, trim + Marker N fallback)</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">ZINE_TITLE / CAPTION / INTRO</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.ZINE_TITLE} / {INPUT_LIMITS.ZINE_CAPTION} / {INPUT_LIMITS.ZINE_INTRO}</td>
                                                <td className="py-2.5 px-4">Zine headlines, image captions, and Personal Note (with dictation clamp)</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">DEEP_WEB_CHAT</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.DEEP_WEB_CHAT}</td>
                                                <td className="py-2.5 px-4">Q&amp;A Deep Web textarea (soft counter at 400+ chars, aligned with server.js)</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">ROOT_ARTIST_QUERY / SEARCH_QUERY</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.ROOT_ARTIST_QUERY} / {INPUT_LIMITS.SEARCH_QUERY}</td>
                                                <td className="py-2.5 px-4">ROOTS artist entry, ToolbarSearch, Library search, and Connections search</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">FILTER_TERM / FILTER_LIST</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.FILTER_TERM} / {INPUT_LIMITS.FILTER_LIST}</td>
                                                <td className="py-2.5 px-4">Discovery Filters, Markers criteria, Escape Hatch, and FilterGuidanceModal</td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 px-4 font-mono text-primary">EMAIL / ADMIN_GRANT_REASON / IMAGE_URL / ACCESS_CODE</td>
                                                <td className="py-2.5 px-4 font-mono">{INPUT_LIMITS.EMAIL} / {INPUT_LIMITS.ADMIN_GRANT_REASON} / {INPUT_LIMITS.IMAGE_URL} / {INPUT_LIMITS.ACCESS_CODE}</td>
                                                <td className="py-2.5 px-4">Admin Grant &amp; Author search, Zine image URL, and GlobalWall access gate</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="links">
                        <div className="flex items-baseline justify-between border-b-2 border-primary/50 pb-2 mb-8">
                            <h2 className={TypographyTokens.docsSectionTitle}>Links</h2>
                            <code className="text-[10px] text-zinc-500 font-mono bg-zinc-950 px-2 py-1 rounded-xl">2-Tier System</code>
                        </div>
                        <div className="space-y-8">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene standardizes links into a 2-tier system exported from <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">components/ui/Primitives.tsx</code>. Brand yellow is reserved for inline prose and entity mentions, while standalone chrome and modal footer actions stay quiet monochrome with hover-only underlines so alignment never drifts.
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {/* Tier 1: Inline Accent Links */}
                                <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl space-y-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs text-zinc-400 font-semibold uppercase tracking-widest">Tier 1: Inline Accent Links</p>
                                        <code className="text-[10px] text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full font-mono">LINK_INLINE_CLASS</code>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-lg space-y-3 text-sm text-zinc-400 leading-relaxed">
                                        <p>
                                            Read the{' '}
                                            <a href="#links" onClick={(e) => e.preventDefault()} className={`${LINK_INLINE_CLASS} font-medium`}>
                                                Terms of Service
                                            </a>{' '}
                                            or contact{' '}
                                            <a href="#links" onClick={(e) => e.preventDefault()} className={`${LINK_INLINE_CLASS} font-mono`}>
                                                support@zcene.online
                                            </a>{' '}
                                            for billing help.
                                        </p>
                                        <p className="text-zinc-300">
                                            Auto-linked entity mention:{' '}
                                            <span className="inline text-left text-primary font-normal hover:underline decoration-primary/70 underline-offset-2 focus-visible:outline-none focus-visible:underline cursor-pointer">
                                                Nations Afire
                                            </span>{' '}
                                            shared touring bills with{' '}
                                            <span className="inline text-left text-primary font-normal hover:underline decoration-primary/70 underline-offset-2 focus-visible:outline-none focus-visible:underline cursor-pointer">
                                                Anberlin
                                            </span>.
                                        </p>
                                    </div>
                                    <p className="text-xs text-zinc-500 leading-relaxed">
                                        Used inside body copy, legal waivers, Help/Terms cross-links, support emails, and Q&amp;A artist mentions. High contrast keeps links scannable without cluttering paragraphs with permanent underlines.
                                    </p>
                                </div>

                                {/* Tier 2: Quiet Utility Links */}
                                <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl space-y-4">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-xs text-zinc-400 font-semibold uppercase tracking-widest">Tier 2: Quiet Utility Links</p>
                                        <code className="text-[10px] text-zinc-300 bg-zinc-900 px-2 py-0.5 border border-zinc-700 rounded-full font-mono">LINK_UTILITY_CLASS</code>
                                    </div>
                                    <div className="p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-lg space-y-4">
                                        <div className="space-y-1.5">
                                            <span className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">Modal Footer (&lt;ModalFooterLink&gt;)</span>
                                            <div className="flex flex-wrap items-center gap-6">
                                                <ModalFooterLink onClick={() => {}}>Token Activity</ModalFooterLink>
                                                <ModalFooterLink onClick={() => {}}>Token Pricing</ModalFooterLink>
                                                <ModalFooterLink onClick={() => {}}>Stack Archive</ModalFooterLink>
                                            </div>
                                        </div>
                                        <div className="pt-3 border-t border-zinc-800/80 space-y-1.5">
                                            <span className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">Global Footer Chrome</span>
                                            <div className="flex flex-wrap items-center gap-6 text-sm font-medium">
                                                <a href="#links" onClick={(e) => e.preventDefault()} className={LINK_UTILITY_CLASS}>Help</a>
                                                <a href="#links" onClick={(e) => e.preventDefault()} className={LINK_UTILITY_CLASS}>Terms of Service</a>
                                            </div>
                                        </div>
                                    </div>
                                    <p className="text-xs text-zinc-500 leading-relaxed">
                                        Standalone links in split modal footers and global navigation. Flush left rail, zero background box, brightens to white with <code className="text-xs text-zinc-300 font-mono">underline-offset-4</code> on hover, and carries <code className="text-xs text-zinc-300 font-mono">h-9 before:-inset-y-1</code> (44px mobile tap height) in modal footers.
                                    </p>
                                </div>
                            </div>

                            <div className="p-5 bg-zinc-950/60 border border-zinc-800 rounded-xl space-y-2 text-xs text-zinc-400 leading-relaxed">
                                <p>
                                    <strong className="text-zinc-200">Links vs Ghost Buttons vs Outbound Action Cards:</strong> Use <strong className="text-zinc-200">Ghost Buttons</strong> (<code className="text-zinc-300 font-mono">variant=&quot;ghost&quot;</code>, <code className="text-zinc-300 font-mono">hover:bg-zinc-800/50</code>) for dialog actions like <code className="text-zinc-300 font-mono">Cancel</code>, <strong className="text-zinc-200">Tier 2 Utility Links</strong> (<code className="text-zinc-300 font-mono">&lt;ModalFooterLink&gt;</code>) for quiet navigation links in chrome, and <strong className="text-zinc-200">Outbound Action Cards</strong> (<code className="text-zinc-300 font-mono">bg-zinc-900 border-zinc-700 h-9 rounded-xl</code>) for external destination rows like <code className="text-zinc-300 font-mono">YouTube</code>, <code className="text-zinc-300 font-mono">Bandcamp</code>, <code className="text-zinc-300 font-mono">Wikipedia</code>, and <code className="text-zinc-300 font-mono">Official Website</code> in Deep Cuts.
                                </p>
                                <p>
                                    <strong className="text-zinc-200">Card Escape-Hatch Exception:</strong> Compact secondary triggers inside dense verification cards (<code className="text-zinc-300 font-mono">Not this artist?</code>, <code className="text-zinc-300 font-mono">Not listed? Specify another origin</code>) intentionally pair <code className="text-zinc-300 font-mono">help_outline</code> with a subtle resting <code className="text-zinc-300 font-mono">decoration-zinc-700</code> underline so they are not misread as static metadata.
                                </p>
                            </div>
                        </div>
                    </section>

                    <section id="loaders-status">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Loaders & Status</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene uses procedural thinking loaders to provide transparency during AI generation cycles. There are two primary variants based on the task complexity and duration.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Global Thinking Loader</h3>
                                    <div className="p-12 bg-zinc-900/50 rounded-xl border border-zinc-800 flex flex-col items-center justify-center gap-4">
                                        <LoadingSpinner
                                            steps={GRAPH_THINKING_STEPS}
                                            subtext="Mapping your Zcene connections... This usually takes 3–5 minutes to find the best musical paths."
                                        />
                                    </div>
                                    <p className="text-sm text-zinc-500 leading-relaxed">Wired directly to live <code className="text-xs text-primary bg-zinc-950 px-1.5 py-0.5 rounded font-mono">GRAPH_THINKING_STEPS</code> during primary connections graph curation. Completion chime playback is controlled via Header <code className="text-xs text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">Ready Chime</code> (<code className="text-xs text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">zcene_ready_chime_enabled</code>, defaulted ON). Toggling <code className="text-xs text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">Ready Chime</code> from Off to On plays an immediate preview chime without interrupting active 30-second audio previews.</p>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>In-Panel Detail Loader</h3>
                                    <div className="p-12 bg-zinc-900/50 rounded-xl border border-zinc-800 flex flex-col items-center justify-center">
                                        <LoadingSpinner
                                            steps={DETAIL_THINKING_STEPS}
                                            subtext="Typically takes 20–30 seconds to dig for details."
                                        />
                                    </div>
                                    <p className="text-sm text-zinc-500 leading-relaxed">Wired directly to live <code className="text-xs text-primary bg-zinc-950 px-1.5 py-0.5 rounded font-mono">DETAIL_THINKING_STEPS</code> inside the Deep Cut sidebar for entity deep-dives and grounding verification.</p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="note-composer">
                        <div className="flex flex-col md:flex-row md:items-center justify-between border-b-2 border-primary/50 pb-2 mb-8 gap-4">
                            <h2 className={TypographyTokens.docsSectionTitle}>Note Composer</h2>
                            <div className="flex flex-wrap gap-2">
                                <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">PersonalNoteComposer</span>
                                <span className="text-[10px] font-mono text-primary bg-primary/10 px-2 py-0.5 border border-primary/20 rounded-full">StickyNotePopover</span>
                                <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Caps: 600 / 280</span>
                                <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">Voice Dictation</span>
                            </div>
                        </div>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Single governed plain-text note authoring primitive shared across Zine/Scene Personal Notes (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">variant=&quot;default&quot;</code>, 600 chars), <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">CurationPersonalNoteModal</code>, and per-entity Deep Cut Sticky Notes (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">variant=&quot;compact&quot;</code>, 280 chars).
                            </p>

                            {/* Specimen 1: Editorial Inline Composer (600 chars) */}
                            <div className="p-6 sm:p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800 space-y-6">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Editorial Inline Composer (Zine &amp; Scene Notes)</h3>
                                    <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">variant=&quot;editorial&quot; · 0/600</span>
                                </div>
                                <div className="max-w-2xl">
                                    <PersonalNoteComposer
                                        variant="editorial"
                                        value={demoInlinePersonalNote}
                                        onChange={setDemoInlinePersonalNote}
                                        maxLength={600}
                                        label="Personal Note"
                                        placeholder="A memory, a gig, or a quick intro for your Zine..."
                                        textareaSizeClass="text-base md:text-lg"
                                        textareaTestId="design-system-inline-note-composer"
                                        onRemove={demoInlinePersonalNote ? () => setDemoInlinePersonalNote('') : undefined}
                                        removeAriaLabel="Remove note"
                                        footerRight={
                                            <>
                                                <Button type="button" variant="ghost" size="sm" onClick={() => setDemoInlinePersonalNote('My new favorite band')}>
                                                    Cancel
                                                </Button>
                                                <Button type="button" variant="primary" size="sm">
                                                    Save
                                                </Button>
                                            </>
                                        }
                                    />
                                </div>
                            </div>

                            {/* Specimen 2: Visible Deep Cut Post-it Note */}
                            {(() => {
                                const demoPostItToken = resolveStickyNoteColor(demoStickyNoteColor);
                                const demoPostItStyle: React.CSSProperties = {
                                    backgroundColor: demoPostItToken.paperHex,
                                    color: demoPostItToken.inkHex,
                                    clipPath: 'polygon(0 0, calc(100% - 10px) 0, 100% 10px, 100% 100%, 0 100%)',
                                };
                                const demoDogEar = (
                                    <svg
                                        aria-hidden="true"
                                        viewBox="0 0 10 10"
                                        className="pointer-events-none absolute top-0 right-0 w-[10px] h-[10px]"
                                        style={{ filter: 'drop-shadow(-1px 1px 1px rgba(0, 0, 0, 0.18))' }}
                                    >
                                        <polygon points="0,0 0,10 10,10" fill={demoPostItToken.foldHex} />
                                    </svg>
                                );
                                return (
                                    <div className="p-6 sm:p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800 space-y-6 print-preserve-surface" data-testid="design-system-curator-note-specimen">
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4">
                                            <div>
                                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Visible Deep Cut Post-it Note</h3>
                                                <p className="text-xs text-zinc-400 mt-1">Renders above GRAVITY (directly below scene/root/library pills) as a sharp-cornered hug-width matte paper slip with a 10px 45° dog-ear fold, Kalam handwritten ink (#18181b), instant swatch switching, and print:hidden paired with a 1:1 top-right PDF Post-it.</p>
                                            </div>
                                            <span className="text-[10px] font-mono text-zinc-400 bg-zinc-950 px-2 py-0.5 border border-zinc-800 rounded-full">print:hidden · 7 matte papers</span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2.5" role="radiogroup" aria-label="Preview Post-it paper color">
                                            {STICKY_NOTE_COLOR_LIST.map((swatch) => {
                                                const isSelected = demoStickyNoteColor === swatch.key;
                                                return (
                                                    <button
                                                        key={swatch.key}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={isSelected}
                                                        title={swatch.label}
                                                        onClick={() => setDemoStickyNoteColor(swatch.key)}
                                                        style={{ backgroundColor: swatch.paperHex }}
                                                        className={`w-6 h-6 rounded-full shrink-0 flex items-center justify-center relative cursor-pointer transition-transform hover:scale-110 active:scale-95 before:absolute before:inset-[-4px] before:content-[''] ${
                                                            isSelected
                                                                ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105'
                                                                : 'opacity-90 hover:opacity-100'
                                                        }`}
                                                    >
                                                        {isSelected && (
                                                            <span
                                                                className="material-symbols-outlined !text-[13px] font-bold leading-none"
                                                                style={{ color: swatch.inkHex }}
                                                            >
                                                                check
                                                            </span>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                            <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 ml-1">
                                                {demoPostItToken.label} ({demoPostItToken.paperHex})
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                                            <div className="space-y-2">
                                                <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Owner Interactive (Click to edit)</p>
                                                <button
                                                    type="button"
                                                    style={demoPostItStyle}
                                                    className="relative block w-fit max-w-full text-left rounded-none pl-3.5 pr-5 py-2.5 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.65)] hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary transition-[filter] cursor-pointer touch-manipulation"
                                                >
                                                    {demoDogEar}
                                                    <p className={`${TypographyTokens.stickyNote} whitespace-pre-wrap break-words`}>
                                                        {demoStickyNote || 'Flatspot has not missed once in 5 years.'}
                                                    </p>
                                                </button>
                                            </div>
                                            <div className="space-y-2">
                                                <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Shared /z/:id Read-Only (Selectable prose)</p>
                                                <aside
                                                    style={demoPostItStyle}
                                                    className="relative block w-fit max-w-full text-left rounded-none pl-3.5 pr-5 py-2.5 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.65)] select-text"
                                                >
                                                    {demoDogEar}
                                                    <p className={`${TypographyTokens.stickyNote} whitespace-pre-wrap break-words`}>
                                                        {demoStickyNote || 'Flatspot has not missed once in 5 years.'}
                                                    </p>
                                                </aside>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}

                            {/* Specimen 3: Compact Deep Cut Sticky Note Popover (280 chars) */}
                            <div className="p-6 sm:p-8 bg-zinc-900/50 rounded-2xl border border-zinc-800 space-y-6">
                                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Compact Deep Cut Sticky Note Popover</h3>
                                        <p className="text-xs text-zinc-400 mt-1">Bordered Variant Selected Toggle Status matches active Pin (dark zinc container with yellow glyph only, no yellow fill/border halo).</p>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <span className={`w-8 h-8 rounded-xl border flex items-center justify-center ${SurfaceBorderTokens.cardActionIdle}`} title="Save to My Stack">
                                            <StackIcon className="!text-[18px]" />
                                        </span>
                                        <span className={`w-8 h-8 rounded-xl border flex items-center justify-center ${SurfaceBorderTokens.cardActionIdle}`} title="Add to Markers">
                                            <span className="material-symbols-outlined !text-[18px]">stylus_highlighter</span>
                                        </span>
                                        <span className={`w-8 h-8 rounded-xl border flex items-center justify-center ${SurfaceBorderTokens.cardActionSelected}`} title="Edit note">
                                            <span className="material-symbols-outlined !text-[18px]">sticky_note_2</span>
                                        </span>
                                        <span className={`relative w-8 h-8 rounded-xl border flex items-center justify-center ${SurfaceBorderTokens.cardActionSelected}`} title="Pin #1">
                                            <Pin className="w-[18px] h-[18px]" />
                                            <span className="absolute -top-1 -right-1 flex items-center justify-center w-4 h-4 bg-zinc-900 border border-zinc-700 text-[9px] font-bold text-white rounded-full">1</span>
                                        </span>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Owner Edit Mode (variant=&quot;compact&quot; · 0/280)</p>
                                        <StickyNotePopover
                                            isOpen={true}
                                            onClose={() => {}}
                                            entityName="SPACED"
                                            note={demoStickyNote}
                                            noteColor={demoStickyNoteColor}
                                            isReadOnly={false}
                                            onSave={(next, color) => {
                                                setDemoStickyNote(next || '');
                                                if (color) {
                                                    setDemoStickyNoteColor(color);
                                                } else if (next) {
                                                    setDemoStickyNoteColor('yellow');
                                                }
                                            }}
                                            inlinePreview={true}
                                            popoverTestId="design-system-sticky-note-owner"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <p className="text-[10px] font-mono uppercase tracking-widest text-zinc-500">Shared /z/:id Read-Only Mode</p>
                                        <StickyNotePopover
                                            isOpen={true}
                                            onClose={() => {}}
                                            entityName="SPACED"
                                            note={demoStickyNote || 'Flatspot has not missed once in 5 years.'}
                                            isReadOnly={true}
                                            isSignedIn={true}
                                            inlinePreview={true}
                                            popoverTestId="design-system-sticky-note-readonly"
                                        />
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-zinc-800/80 text-xs text-zinc-400 leading-relaxed">
                                    <p><strong className="text-zinc-200">Slim Headers:</strong> Owner mode shows <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">NOTE</code> + <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">0/280</code> (no header <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">×</code> clashing with inline clear). Read-Only mode shows <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">NOTE</code> + single <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">×</code>.</p>
                                    <p><strong className="text-zinc-200">Dictation &amp; Portal Safety:</strong> Detached-target guard and <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">stopPropagation</code> protect clear/mic taps. <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Save</code> runs <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">flushAndStop()</code>; <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Cancel</code>, <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Remove</code>, <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Escape</code>, outside tap, and unmount run <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">stopDiscard()</code>.</p>
                                    <p><strong className="text-zinc-200">Insets &amp; Destructive Hierarchy:</strong> Textarea uses <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">block</code> + <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">pb-12</code> with <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">right-2.5 bottom-2.5</code> matching Q&amp;A dictation parity. Footer keeps strictly <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Cancel</code> and <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Save</code> on the right and a quiet far-left borderless <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Trash2</code> (<code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">text-zinc-500 hover:text-red-400</code>) that yields cleanly to <code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">Listening...</code> while recording. In PDF export, populated notes print as a matching sharp 10px dog-ear matte Post-it (<code className="text-[11px] bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">max-width: 72mm</code>, Kalam 9.5pt dark ink) beside the Artist or Label title with zero NOTE kicker or rounded borders.</p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="pagination">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Pagination</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Used for navigating through multiple entity detail cards within the Deep Cut panel. It combines directional icon buttons with a progress-bar style indicator for high-density navigation.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Visual Anatomy</h3>
                                    <div className="p-8 bg-zinc-950 rounded-xl border border-zinc-800 flex flex-col items-center justify-center gap-6">
                                        <div className={`relative z-50 flex justify-between items-center w-full max-w-sm px-4 py-0.5 md:py-2 border ${SurfaceBorderTokens.structuralDivider} bg-zinc-900 rounded-xl gap-3`}>
                                            <button className="relative before:absolute before:-inset-x-1.5 before:-top-0.5 before:-bottom-2.5 before:content-[''] md:before:hidden w-8 h-8 flex flex-shrink-0 items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition-colors">
                                                <span className="material-symbols-outlined !text-[18px]">chevron_left</span>
                                            </button>
                                            
                                            {/* Dots Track Wrapper */}
                                            <div className="flex-1 flex justify-center items-center overflow-hidden px-4">
                                                <div className="relative flex items-center overflow-hidden w-full h-6 max-w-[140px] md:max-w-[200px] lg:max-w-[260px]">
                                                    <div className="flex items-center justify-center flex-nowrap overflow-x-auto scrollbar-hide [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] w-full h-full px-1">
                                                        <div className="flex items-center justify-center h-full px-[2px] cursor-pointer group">
                                                            <div className="h-1 w-4 bg-primary transition-all rounded-full flex-shrink-0" />
                                                        </div>
                                                        <div className="flex items-center justify-center h-full px-[2px] cursor-pointer group">
                                                            <div className="h-1 w-1 bg-zinc-600 group-hover:bg-zinc-400 transition-all rounded-full flex-shrink-0" />
                                                        </div>
                                                        <div className="flex items-center justify-center h-full px-[2px] cursor-pointer group">
                                                            <div className="h-1 w-1 bg-zinc-600 group-hover:bg-zinc-400 transition-all rounded-full flex-shrink-0" />
                                                        </div>
                                                        <div className="flex items-center justify-center h-full px-[2px] cursor-pointer group">
                                                            <div className="h-1 w-1 bg-zinc-600 group-hover:bg-zinc-400 transition-all rounded-full flex-shrink-0" />
                                                        </div>
                                                        <div className="flex items-center justify-center h-full px-[2px] cursor-pointer group">
                                                            <div className="h-1 w-1 bg-zinc-600 group-hover:bg-zinc-400 transition-all rounded-full flex-shrink-0" />
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            <button className="relative before:absolute before:-inset-x-1.5 before:-top-0.5 before:-bottom-2.5 before:content-[''] md:before:hidden w-8 h-8 flex flex-shrink-0 items-center justify-center text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-xl transition-colors">
                                                <span className="material-symbols-outlined !text-[18px]">chevron_right</span>
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Design Standards</h3>
                                    <div className="space-y-4">
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Alignment & Layout</h4>
                                            <p className="text-sm text-zinc-400">Uses a symmetrical flex layout with <strong>flex justify-between items-center w-full px-4 py-0.5 md:py-2 bg-zinc-900</strong> (36px mobile rail matching the mobile snippet <strong>h-9</strong> paging rail; 48px desktop bar for hover breathing room). The back arrow sits on the left, the forward arrow on the right, and the dot progression track is centered symmetrically between them.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Responsive Clamping & Edge Fade</h4>
                                            <p className="text-sm text-zinc-400">The dot track is clamped to <strong>max-w-[80px] sm:max-w-[120px]</strong>. A right-aligned gradient overlay (<strong>bg-gradient-to-r from-transparent to-zinc-900</strong>) smoothly fades out overflowing dots without wrapping.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Control Elements</h4>
                                            <p className="text-sm text-zinc-400">Active indicator: <strong>w-4 bg-primary</strong>. Control buttons use <strong>w-8 h-8</strong> dimensions with an invisible mobile 44px touch halo (<strong>before:-inset-x-1.5 before:-top-0.5 before:-bottom-2.5 md:before:hidden</strong>) that stays clear of the top overflow boundary.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="sliders">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Sliders</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Range controls allow users to tune bounded temporal intervals (Founded Year Ranges) in the Roots Anchors panel and Markers modal with real-time bidirectional constraint handling.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Visual Specification</h3>
                                    <div className="space-y-6">
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Dual-Thumb Track &amp; Highlight</h4>
                                            <p className="text-sm text-zinc-400">Uses <strong className="text-zinc-200">bg-zinc-950</strong> container with <strong className="text-zinc-200">border border-zinc-800</strong> at a height of <strong className="text-zinc-200">6px</strong> (<code>h-1.5</code>). Active sub-range is highlighted with <strong className="text-primary font-mono">bg-primary</strong>, falling back to <strong className="text-zinc-400 font-mono">bg-zinc-600/50</strong> when idle.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Solid Yellow Thumbs</h4>
                                            <p className="text-sm text-zinc-400">Both WebKit and Gecko thumbs use a solid <strong className="text-primary font-mono">bg-primary</strong> fill without borders (<code>w-3.5 h-3.5 rounded-full shadow-md cursor-grab</code>). Concentrically centered on the track.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Stacking &amp; Z-Index Layering</h4>
                                            <p className="text-sm text-zinc-400">To prevent thumb entrapment at the upper bound, the minimum thumb dynamically elevates its stacking order (<code>style=&#123;&#123; zIndex: minVal &gt; maxBound - 5 ? 5 : 3 &#125;&#125;</code>) while the maximum thumb resides at <code>z-[4]</code>.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="lists">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Tables &amp; Lists</h2>
                        <div className="space-y-16">

                            {/* ── Unified Responsive Table System (DataTable.tsx) ── */}
                            <div className="space-y-8">
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-2xl space-y-4">
                                    <div className="flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex items-center gap-2.5">
                                            <span className="material-symbols-outlined text-primary">table_rows</span>
                                            <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Responsive Table System (<code className="text-sm text-primary font-mono">DataTable.tsx</code>)</h3>
                                        </div>
                                        <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-zinc-950 text-zinc-300 border border-zinc-800">
                                            9 Production Tables · Single Source of Truth
                                        </span>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                        Every tabular view across Zcene (<strong>Crates</strong>, <strong>Trash</strong>, Standard User <strong>Token Activity</strong> &amp; <strong>Stack Archive</strong>, and Admin <strong>Author P&amp;L</strong> plus nested <strong>Author Receipts</strong> &amp; <strong>Deep Web Q&amp;A Log</strong>, <strong>JIT Auto-Healing</strong>, and <strong>Failed Curations</strong>) shares one governed visual system via <code className="text-xs text-primary bg-zinc-950 px-1.5 py-0.5 rounded font-mono">&lt;ResponsiveTableFrame /&gt;</code>, <code className="text-xs text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">DATA_TABLE_TOKENS</code>, and <code className="text-xs text-zinc-300 bg-zinc-950 px-1.5 py-0.5 rounded font-mono">useCompactTable(isSmallScreen)</code>. For live Admin &amp; Ledger table specimens built on these same tokens, see{' '}
                                        <a href="#telemetry-blocks" onClick={(e) => handleNavClick(e, 'telemetry-blocks')} className="text-primary hover:underline">
                                            Telemetry Blocks
                                        </a>.
                                    </p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-zinc-400 leading-relaxed">
                                        <div className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-300">Outer Frame &amp; Header</p>
                                            <p>Primary: <code className="text-primary">rounded-2xl border border-zinc-800 bg-zinc-900</code>. Nested drawer tables: <code className="text-zinc-300">rounded-xl</code>. Header row: <code className="text-zinc-300">bg-zinc-950 text-[10px] uppercase tracking-widest text-zinc-400</code>.</p>
                                        </div>
                                        <div className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-300">Zebra Rows &amp; Typography</p>
                                            <p>Alternating <code className="text-zinc-300">bg-zinc-900</code> / <code className="text-zinc-300">bg-zinc-950/40</code> with <code className="text-zinc-300">hover:bg-white/5</code>. Unified primary titles (<code className="text-zinc-300">text-sm font-medium text-white</code>) and tabular mono metrics (<code className="text-zinc-300">text-xs font-mono tabular-nums</code>).</p>
                                        </div>
                                        <div className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-300">&lt; 1024px Connected Stacking</p>
                                            <p>Single-branch fold below <code className="text-primary">1024px</code> eliminates narrow-tablet (<code className="text-zinc-300">768–1023px</code>) horizontal clipping while keeping global <code className="text-zinc-300">isSmallScreen</code> (<code className="text-zinc-300">&lt; 768px</code>) unchanged.</p>
                                        </div>
                                        <div className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-xl space-y-1">
                                            <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-300">Overflow-Visible Corner Guardrail</p>
                                            <p>Stacked frames stay <code className="text-zinc-300">overflow-visible</code> so row menus and crate color pickers never clip; first/last rows apply exact <code className="text-primary">15px</code> (<code className="text-zinc-300">11px</code> nested) inner corner rounding.</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="border-b border-zinc-800 pb-4">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Project Table &amp; Compact List: Discovery Metric Layout</h3>
                                    <p className="text-sm text-zinc-400 mt-2 leading-relaxed max-w-3xl">
                                        Responsive project list views consume shared <code className="text-xs text-primary bg-zinc-800 px-1 rounded">ProjectMetrics.tsx</code> primitives (<code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">&lt;ProjectTableMetricValue /&gt;</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">&lt;ProjectStatusBadge /&gt;</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">&lt;ProjectMobileListCard /&gt;</code>, and <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">PROJECT_TABLE_COLUMNS</code>) inside <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ResponsiveTableFrame /&gt;</code> so discovery metrics stay in 1:1 lockstep across Crates, Trash, and this living guide.
                                    </p>
                                </div>

                                {/* ── Table Row Preview (Live 9-Column ProjectMetrics Primitives) ── */}
                                <div className="space-y-4">
                                    <div className="flex items-center gap-3">
                                        <span className="material-symbols-outlined text-zinc-400">list</span>
                                        <h4 className="text-base font-medium text-zinc-200">Project List: Table View Preview (&ge; 1024px)</h4>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                                        On laptop and desktop viewports (<code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">&ge; 1024px</code>), table view renders all 9 governed columns from <code className="text-xs text-primary bg-zinc-800 px-1 rounded">PROJECT_TABLE_COLUMNS</code> (<code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Title</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Modified</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Scenes</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Roots</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Artists</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Labels</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Deep Cuts</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Status</code>, <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">Actions</code>) inside a single solid-dark <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">bg-zinc-900</code> frame with inline colored crate tabs. Plain editorial titles, hairline date and time timestamps (<code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ProjectTimestampDisplay /&gt;</code>), tabular monospace counts via <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ProjectTableMetricValue /&gt;</code>, and quiet plain <code>Mapped</code> text keep status pills strictly reserved for exceptions.
                                    </p>

                                    {/* 9-Column Compact Desktop Table Specimen */}
                                    <ResponsiveTableFrame mode="desktop">
                                        <table className="w-full text-left border-collapse min-w-[780px]">
                                            <thead>
                                                <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                    {PROJECT_TABLE_COLUMNS.map((col) => (
                                                        <th
                                                            key={col.key}
                                                            className={`py-3.5 font-semibold ${col.headerClassName} ${
                                                                col.align === 'center' ? 'text-center' : col.align === 'right' ? 'text-right' : ''
                                                            }`}
                                                        >
                                                            {col.label}
                                                        </th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody className={DATA_TABLE_TOKENS.tbody}>
                                                {/* Inline Colored Crate Tab Divider Row */}
                                                <tr className="select-none bg-zinc-900">
                                                    <td colSpan={9} className="pt-5 pb-0 px-4 align-bottom bg-zinc-900 border-none">
                                                        <div
                                                            className="w-[150px] sm:w-[160px] border-t border-l border-r border-zinc-800 rounded-t-xl pl-3 pr-1.5 py-1.5 font-mono tracking-widest text-[9px] sm:text-[10px] uppercase font-bold relative -mb-[1px] text-white"
                                                            style={{ backgroundColor: '#ec4899' }}
                                                        >
                                                            POST HARDCORE
                                                        </div>
                                                    </td>
                                                </tr>
                                                {/* Mapped row */}
                                                <tr className="group cursor-pointer border-b border-zinc-800/30">
                                                    <td className="py-3.5 pl-4 pr-3 font-medium text-white bg-zinc-900 group-hover:bg-white/5 group-hover:text-primary transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <span className="block truncate max-w-[200px] text-sm">Midwest Emo Roots</span>
                                                    </td>
                                                    <td className="py-3.5 px-3 text-zinc-400 text-xs font-mono font-normal bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10 whitespace-nowrap">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectTimestampDisplay formattedDate="27/06/2026 • 8:09 am" dividerClassName="border-zinc-700/80" />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectTableMetricValue value={2} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectTableMetricValue value={3} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectTableMetricValue value={24} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectTableMetricValue value={8} mutedWhenZero />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectTableMetricValue value={7} />
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <ProjectStatusBadge status="completed" variant="table" />
                                                    </td>
                                                    <td className="py-3.5 pl-2 pr-4 text-right bg-zinc-900 group-hover:bg-white/5 transition-colors relative z-10">
                                                        <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />
                                                        <div className="w-9 h-9 rounded-lg text-zinc-500 inline-flex items-center justify-center relative before:absolute before:inset-[-4px] before:content-['']">
                                                            <span className="material-symbols-outlined !text-xl">more_vert</span>
                                                        </div>
                                                    </td>
                                                </tr>
                                                {/* Unmapped row */}
                                                <tr className="group cursor-pointer border-b border-zinc-800/30 last:border-b-0">
                                                    <td className="py-3.5 pl-4 pr-3 font-medium text-zinc-300 bg-zinc-950/40 group-hover:bg-white/5 group-hover:text-primary transition-colors">
                                                        <span className="block truncate max-w-[200px] text-sm">New Zcene Draft</span>
                                                    </td>
                                                    <td className="py-3.5 px-3 text-zinc-400 text-xs font-mono font-normal bg-zinc-950/40 group-hover:bg-white/5 transition-colors whitespace-nowrap">New Project</td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <ProjectTableMetricValue value={1} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <ProjectTableMetricValue value={1} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <ProjectTableMetricValue value={null} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <ProjectTableMetricValue value={null} />
                                                    </td>
                                                    <td className="py-3.5 px-2.5 text-center bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <ProjectTableMetricValue value={null} />
                                                    </td>
                                                    <td className="py-3.5 px-3 text-center bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <ProjectStatusBadge status="draft" variant="table" />
                                                    </td>
                                                    <td className="py-3.5 pl-2 pr-4 text-right bg-zinc-950/40 group-hover:bg-white/5 transition-colors">
                                                        <div className="w-9 h-9 rounded-lg text-zinc-500 inline-flex items-center justify-center relative before:absolute before:inset-[-4px] before:content-['']">
                                                            <span className="material-symbols-outlined !text-xl">more_vert</span>
                                                        </div>
                                                    </td>
                                                </tr>
                                            </tbody>
                                        </table>
                                    </ResponsiveTableFrame>
                                    <p className="text-[10px] text-zinc-500 font-mono">
                                        Row 1: completed (inline crate tab seam, hairline timestamp, SCENES through DEEP CUTS tabular counts, quiet plain Mapped text). Row 2: unmapped draft (empty metric cells render muted -, exception pill).
                                    </p>

                                    {/* Mobile & Narrow-Tablet Distraction-Free List Frame Specimen (Live <ProjectMobileListCard />) */}
                                    <div className="pt-6 space-y-4">
                                        <div className="flex items-center gap-3">
                                            <span className="material-symbols-outlined text-zinc-400">smartphone</span>
                                            <h4 className="text-base font-medium text-zinc-200">Project List: Mobile &amp; Narrow-Tablet View (&lt; 1024px)</h4>
                                        </div>
                                        <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                                            Full desktop/mobile feature parity: both <strong>Crates</strong> and <strong>Trash</strong> keep the Grid/List <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">&lt;ViewToggle /&gt;</code> active across every viewport. Below <code className="text-xs text-zinc-300 bg-zinc-800 px-1 rounded">1024px</code> (<code className="text-xs text-primary bg-zinc-800 px-1 rounded">useCompactTable(isSmallScreen)</code>), List View folds cleanly into one distraction-free solid-dark <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ResponsiveTableFrame mode=&quot;mobile&quot; /&gt;</code> with inline crate tabs and flat <code className="text-xs text-primary bg-zinc-800 px-1 rounded">&lt;ProjectMobileListCard /&gt;</code> rows featuring hairline timestamps, inline plain <code>Mapped</code> text on completed rows, and a <code>divide-x</code> 5-column metric strip.
                                        </p>
                                        <ResponsiveTableFrame mode="mobile" className="max-w-md">
                                            <div className="bg-zinc-900 px-3.5 pt-4 pb-0 border-b border-zinc-800/80 rounded-t-[15px]">
                                                <div
                                                    className="w-[150px] border-t border-l border-r border-zinc-800 rounded-t-xl px-3 py-1.5 font-mono tracking-widest text-[9px] uppercase font-bold text-white relative -mb-[1px]"
                                                    style={{ backgroundColor: '#ec4899' }}
                                                >
                                                    POST HARDCORE
                                                </div>
                                            </div>
                                            <ProjectMobileListCard
                                                title="Midwest Emo Roots"
                                                formattedDate="27/06/2026 • 8:09 am"
                                                sceneCount={2}
                                                rootArtistsCount={3}
                                                recommendedCount={24}
                                                labelCount={8}
                                                deepCutsCount={7}
                                                status="completed"
                                                onClick={() => {}}
                                                className={DATA_TABLE_TOKENS.getStackedRowClass(0, 2, { hasTopHeader: true })}
                                                actionMenuSlot={
                                                    <div className="w-8 h-8 rounded-lg text-zinc-500 inline-flex items-center justify-center">
                                                        <span className="material-symbols-outlined !text-xl">more_vert</span>
                                                    </div>
                                                }
                                            />
                                            <ProjectMobileListCard
                                                title="New Zcene Draft"
                                                formattedDate="New Project"
                                                sceneCount={1}
                                                rootArtistsCount={1}
                                                recommendedCount={null}
                                                labelCount={null}
                                                deepCutsCount={null}
                                                status="draft"
                                                onClick={() => {}}
                                                className={DATA_TABLE_TOKENS.getStackedRowClass(1, 2, { hasTopHeader: true })}
                                                actionMenuSlot={
                                                    <div className="w-8 h-8 rounded-lg text-zinc-500 inline-flex items-center justify-center">
                                                        <span className="material-symbols-outlined !text-xl">more_vert</span>
                                                    </div>
                                                }
                                            />
                                        </ResponsiveTableFrame>
                                    </div>
                                </div>
                            </div>{/* end discovery metric layout block */}

                            {/* Metadata Key-Value List */}
                            <div>
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200 mb-6`}>Metadata Key-Value List</h3>
                                <div className="bg-zinc-950 p-6 rounded-xl border border-zinc-800 max-w-md">
                                    <div className="flex justify-between items-baseline border-b border-zinc-800/50 pb-1.5">
                                        <span className="font-semibold text-zinc-200 uppercase tracking-tighter text-sm">Something to Write Home About</span>
                                        <span className="text-zinc-500 flex-shrink-0 font-mono text-[10px]">1999</span>
                                    </div>
                                    <div className="flex justify-between items-baseline border-b border-zinc-800/50 pb-1.5 mt-2">
                                        <span className="font-semibold text-zinc-200 uppercase tracking-tighter text-sm">Guilt Show</span>
                                        <span className="text-zinc-500 flex-shrink-0 font-mono text-[10px]">2004</span>
                                    </div>
                                </div>
                            </div>

                        </div>
                    </section>

                    <section id="toasts">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Toasts</h2>
                        <div className="space-y-4">
                            <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                Transient feedback banners render inside a full-width centered wrapper (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">fixed top-4 inset-x-0 z-[10000] flex justify-center px-4 pointer-events-none</code>) so confirmations remain crisp and unobstructed above modals (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">z-[2000]</code>) and full-screen Zine views. Standard pills size to content (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 font-mono">w-fit max-w-full sm:max-w-[560px]</code>) without a leading checkmark icon, giving mobile viewports full horizontal breathing room.
                            </p>
                            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                                <div className="flex flex-col items-center justify-center p-6 sm:p-8 bg-zinc-950 rounded-xl border border-zinc-800 gap-3">
                                     <div className="w-fit max-w-full sm:max-w-[560px] bg-brand-black text-primary px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-primary/50">
                                        <span className="flex-1 min-w-0 text-sm font-medium leading-snug line-clamp-2 break-words">Root artist registered in the curation queue</span>
                                        <button className="relative w-5 h-5 shrink-0 flex items-center justify-center transition-opacity leading-none opacity-60 hover:opacity-100 before:absolute before:inset-[-8px] before:content-['']">
                                            <span className="material-symbols-outlined !text-[16px]">close</span>
                                        </button>
                                     </div>
                                     <span className="text-[11px] text-zinc-500 font-mono">Standard Transient Toast (3s)</span>
                                </div>
                                <div className="flex flex-col items-center justify-center p-6 sm:p-8 bg-zinc-950 rounded-xl border border-zinc-800 gap-3">
                                     <div className="w-fit max-w-full sm:max-w-[560px] bg-brand-black text-primary px-4 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-primary/50">
                                        <span className="flex-1 min-w-0 text-sm font-medium leading-snug line-clamp-2 break-words">Your Zcene is ready: My Chemical Romance + Radiohead</span>
                                        <span className="px-2.5 py-1 rounded-lg bg-primary/15 border border-primary/40 text-primary text-xs font-semibold whitespace-nowrap shrink-0">Open</span>
                                        <button className="relative w-5 h-5 shrink-0 flex items-center justify-center transition-opacity leading-none opacity-60 hover:opacity-100 before:absolute before:inset-[-8px] before:content-['']">
                                            <span className="material-symbols-outlined !text-[16px]">close</span>
                                        </button>
                                     </div>
                                     <span className="text-[11px] text-zinc-500 font-mono">Cross-View Ready Toast + Open CTA (8s, permission-free)</span>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="toggles">
                        <div className="flex items-baseline justify-between border-b-2 border-primary/50 pb-2 mb-8">
                            <h2 className={TypographyTokens.docsSectionTitle}>Toggles</h2>
                            <code className="text-[10px] text-zinc-500 font-mono bg-zinc-950 px-2 py-1 rounded-xl">rounded-xl</code>
                        </div>
                        
                        <div className="space-y-12">
                            <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
                                Custom toggle components are utilized across the application to facilitate smooth visual transitions and switches between various modes (such as switching views or active filters).
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-8 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-6 flex flex-col min-h-[200px]">
                                    <div className="flex items-center justify-between w-full border-b border-zinc-800/80 pb-3">
                                        <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Interactive Toggle Preview</span>
                                        <div className="flex flex-wrap gap-1.5">
                                            <span className="text-[9px] font-mono text-zinc-400 bg-zinc-950 px-1.5 py-0.5 border border-zinc-800 rounded-full">Radius: Outer rounded-xl (12px) / Inner rounded-[10px]</span>
                                            <span className="text-[9px] font-mono text-zinc-400 bg-zinc-950 px-1.5 py-0.5 border border-zinc-800 rounded-full">Height: 36px</span>
                                            <span className="text-[9px] font-mono text-zinc-400 bg-zinc-950 px-1.5 py-0.5 border border-zinc-800 rounded-full">Padding: None (Flush)</span>
                                            <span className="text-[9px] font-mono text-zinc-400 bg-zinc-950 px-1.5 py-0.5 border border-zinc-800 rounded-full">Font: 18px (icon)</span>
                                        </div>
                                    </div>
                                    <div className="flex-1 flex flex-col items-center justify-center gap-6">
                                        <ViewToggle
                                            value={demoViewMode}
                                            onChange={(v) => setDemoViewMode(v as 'grid' | 'list')}
                                            options={[
                                                { id: 'grid', icon: 'grid_view', label: 'Grid View' },
                                                { id: 'list', icon: 'list', label: 'List View' }
                                            ]}
                                        />
                                        <div className="text-center">
                                            <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1">Interactive Demo</p>
                                            <p className="text-sm font-medium text-primary capitalize">{demoViewMode} View</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Tactile Specifications</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Interactive selector controls use a custom <strong>12px border-radius</strong> (<code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5 rounded-xl">rounded-xl</code>) outer container, concentric with our softened <strong>16px</strong> structural layout containers. The active icon is highlighted by a flush, morphing solid sliding fill that aligns cleanly with the outer container's border stroke, avoiding internal double-bordering.
                                    </p>
                                    <ul className="text-xs text-zinc-500 space-y-2 list-disc list-outside pl-4">
                                        <li><strong>Icon-only minimalism:</strong> No text labels: identity is communicated purely through Material Symbol icons (Grid View = Card View, List = Table / Mobile List Cards, Schedule = Recent, Sort By Alpha = Alphabetical).</li>
                                        <li><strong>Flush Outer &amp; Inner Radius:</strong> The outer toggle container uses a <code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5 rounded-xl">rounded-xl</code> (12px) border radius with <code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5 rounded-xl">overflow-hidden</code> and zero padding. To sit perfectly flush against a 1px border, the inner sliding badge dynamically morphs its border radius between left (<code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5">11px 0 0 11px</code>) and right (<code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5">0 11px 11px 0</code>) depending on its active state.</li>
                                        <li><strong>Badge Styling:</strong> Internal rings and shadows have been intentionally stripped from the solid <code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5">bg-zinc-800</code> badge to maintain a stark, clean structural appearance.</li>
                                        <li><strong>Global Height Parity:</strong> Toggles are 36px tall (<code className="text-[10px] text-zinc-300">h-9</code>), matching our desktop CTAs, <code className="text-[10px] text-zinc-300">ToolbarSearch</code>, <code className="text-[10px] text-zinc-300">ZineViewMenu</code>, Header controls, and Canvas controls for side-by-side flex alignment.</li>
                                        <li><strong>Spring animation:</strong> Badge translates via <code className="text-[10px] text-primary bg-zinc-900 px-1 py-0.5 rounded-xl">stiffness: 480 / damping: 38</code>, snappy and responsive, not floaty.</li>
                                        <li><strong>Crates &amp; Trash Parity:</strong> Both Crates and Trash render Sort and Grid/List toggles across desktop and mobile (<code className="text-[10px] text-zinc-300">70px</code> each, fitting cleanly on a single 375px toolbar row).</li>
                                    </ul>
                                </div>
                            </div>

                            <div className="space-y-6 mt-12 border-t border-zinc-800/80 pt-12">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Segmented Text Toggle</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    An interactive text-based segmented toggle control used for switching modes like &quot;Instant&quot; and &quot;Deep Web&quot;. Features proportional 50/50 sizing, concentric border radiuses, and spring animations similar to the Admin toggle.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="p-8 bg-zinc-900/40 border border-zinc-800 rounded-xl flex flex-col items-center justify-center min-h-[160px] gap-4">
                                        <SegmentedTextToggle 
                                            value={demoChatToggle} 
                                            onChange={(v) => setDemoChatToggle(v as 'instant' | 'live')}
                                            options={[
                                                { id: 'instant', label: 'Instant' },
                                                { id: 'live', label: 'Deep Web' }
                                            ]}
                                        />
                                        <p className="text-xs text-zinc-500 font-mono">Current state: {demoChatToggle === 'instant' ? 'Instant' : 'Deep Web Live'}</p>
                                    </div>
                                    <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-4 text-xs text-zinc-500 leading-relaxed">
                                        <h4 className="font-semibold text-zinc-400 uppercase tracking-widest">Specifications</h4>
                                        <ul className="list-disc list-outside pl-4 space-y-2">
                                            <li><strong>Typography:</strong> Uses <code>text-[11px] uppercase tracking-wider font-semibold</code> for clarity.</li>
                                            <li><strong>Animation:</strong> Spring-based text slider matching the physics of the main toggles.</li>
                                            <li><strong>Dual Mode:</strong> Specifically designed for the Q&amp;A chat to clearly demarcate Free/Local from Paid/Live states.</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-6 mt-12 border-t border-zinc-800/80 pt-12">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Standard Toggle Switch</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    A simple, standard switch used for generic boolean states like the Taste Profile "Active" toggle.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="p-8 bg-zinc-900/40 border border-zinc-800 rounded-xl flex flex-col items-center justify-center min-h-[160px] gap-6">
                                        <div className="flex flex-col items-end gap-1.5">
                                            <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Active</label>
                                            <button 
                                                onClick={() => setDemoProfileActive(!demoProfileActive)}
                                                className="w-10 h-5 rounded-full relative transition-colors bg-zinc-800"
                                            >
                                                <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${demoProfileActive ? 'translate-x-5 bg-primary' : 'bg-zinc-400'}`} />
                                            </button>
                                        </div>
                                    </div>
                                    <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-4 text-xs text-zinc-500 leading-relaxed">
                                        <h4 className="font-semibold text-zinc-400 uppercase tracking-widest">Specifications</h4>
                                        <ul className="list-disc list-outside pl-4 space-y-2">
                                            <li><strong>Track:</strong> Uses <code className="text-zinc-400">bg-zinc-800</code> for a dark, recessed track.</li>
                                            <li><strong>Handle:</strong> The toggle handle is <code className="text-zinc-400">bg-zinc-400</code> when off, and illuminates to <code className="text-zinc-400">bg-primary</code> (brand yellow) when active.</li>
                                            <li><strong>Animation:</strong> Uses simple CSS transitions for handle translation and color fading.</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* ==================== WORKSPACE & PATTERNS ==================== */}

                    <section id="artist-metadata">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Artist Metadata</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Artist profiles feature a standardized 5-field metadata grid (Label, Genre, Style, Origin, Founded) paired with a binary touring Status disclosure. Metadata values remain strictly neutral (<code>text-zinc-200</code>) with zero text color tinting, framed directly by organic hand-drawn <strong>Markers</strong> ink loops with zero bar-meter clutter.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-6">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Touring Status States</h4>
                                    
                                    <div className="space-y-8">
                                        {/* Active State */}
                                        <div className="space-y-2">
                                            <h5 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Active (Summary)</h5>
                                            <p className="text-sm font-normal text-zinc-200 underline underline-offset-4 decoration-primary/30 cursor-pointer hover:decoration-primary transition-all w-fit">Active events</p>
                                        </div>

                                        {/* Expanded State */}
                                        <div className="space-y-2">
                                            <h5 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Active (Expanded)</h5>
                                            <div className="space-y-2">
                                                <p className="text-sm font-normal text-zinc-200 underline underline-offset-4 decoration-primary/30 cursor-pointer hover:decoration-primary transition-all w-fit">Active events</p>
                                                <p className="text-sm text-zinc-400 leading-relaxed max-w-xs">
                                                    Currently on a North American tour through Summer 2026. European dates announced for Fall.
                                                </p>
                                            </div>
                                        </div>

                                        {/* Inactive State */}
                                        <div className="space-y-2">
                                            <h5 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Inactive</h5>
                                            <p className="text-sm font-normal text-zinc-200 italic">No upcoming events</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Design Intent</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        The "Status" field often contains long, unpredictable strings of text from external sources. By forcing a simplified "Active events" label, we ensure the 4-column metadata grid remains aligned and scannable.
                                    </p>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        The "Active events" label itself acts as a toggle link, using <strong>underline-offset-4</strong> and <strong>decoration-primary/30</strong> to signal interactivity without adding extra visual noise like "Show more" labels.
                                    </p>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        To ensure optimum scannability without layout fracturing, metadata values are kept static at <strong>14px</strong> (using <code className="text-zinc-300">text-sm font-normal text-zinc-200</code>) across all breakpoints.
                                    </p>
                                </div>
                            </div>

                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-5 zcene-print-keep">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Unified Sticky Deep Cuts Header, Entity Kicker &amp; Pill-Free Zine Mastheads</h4>
                                    <code className="text-[11px] font-mono text-zinc-300 bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800">
                                        DetailsPanel.tsx (V49.9)
                                    </code>
                                </div>
                                <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-xl space-y-3 print-preserve-surface max-w-md">
                                    <div className="flex items-start justify-between gap-3">
                                        <h5 className="text-lg font-medium text-white leading-snug">Black Rebel Motorcycle Club</h5>
                                        <div className="flex items-center gap-1 shrink-0 text-zinc-400">
                                            <span className="w-7 h-7 rounded-lg border border-zinc-800 flex items-center justify-center"><StackIcon className="!text-[15px]" /></span>
                                            <span className="w-7 h-7 rounded-lg border border-zinc-800 flex items-center justify-center"><span className="material-symbols-outlined !text-[15px]">stylus_highlighter</span></span>
                                            <span className="w-7 h-7 rounded-lg border border-zinc-800 flex items-center justify-center"><span className="material-symbols-outlined !text-[15px]">push_pin</span></span>
                                        </div>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 pb-2.5 border-b border-zinc-800/60">
                                        <HairlineRow
                                            wrap
                                            dividerClassName="border-zinc-700"
                                            className="text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                                            items={[
                                                <span key="scene">NOISE ROCK</span>,
                                                <span key="bridge">BRIDGE SCENE</span>,
                                            ]}
                                        />
                                        <Pill tone="primary" variant="outlined" size="xs" className="shrink-0">ROOT</Pill>
                                        <Pill tone="success" variant="outlined" size="xs" className="shrink-0">LIBRARY</Pill>
                                    </div>
                                    <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-zinc-500">Gravity</p>
                                </div>
                                <ul className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-zinc-400 leading-relaxed">
                                    <li className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-lg space-y-1">
                                        <span className="text-white font-medium block">Unified Sticky Header</span>
                                        Opens cleanly at <code>scrollTop = 0</code> with unwrapped titles beside <code>items-start</code> actions (zero pre-scroll hack). Collapses to single-line <code>truncate</code> when <code>scrollTop &gt; 12</code>, restores at <code>&lt;= 2</code>, and reserves lost height via <code>marginBottom</code>.
                                    </li>
                                    <li className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-lg space-y-1">
                                        <span className="text-white font-medium block">Hairline Entity Kicker</span>
                                        Renders named single-scene and multi-scene labels joined by <code>border-l</code> hairlines (drops <code>ARTIST</code>, keeps <code>LABEL</code>) plus <code>xs</code> outlined <code>ROOT</code>/<code>LIBRARY</code> micro-pills, separated from <code>GRAVITY</code> by an inset <code>border-t border-zinc-800/60</code>.
                                    </li>
                                    <li className="p-3.5 bg-zinc-950/70 border border-zinc-800/80 rounded-lg space-y-1">
                                        <span className="text-white font-medium block">Pill-Free Zine Mastheads</span>
                                        Overarching and Chapter mastheads use 100% pill-free <code>border-l</code> hairline datelines with a wrapping <code>ROOTS</code> subline. Multi-column Zine cards align top headings on <code>items-start</code> and flow internally with natural <code>space-y-6</code> spacing so wrapped titles and root cards without Gravity never leave empty gaps.
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </section>

                    <section id="bio-scannability">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Bio Scannability</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                To ensure artist biographies are easily digestible, Zcene employs four key scannability techniques. These break up long "walls of text" and create visual rhythm.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Techniques</h4>
                                    <ul className="space-y-4">
                                        <li>
                                            <span className="text-white font-medium block">Chunking</span>
                                            <span className="text-sm text-zinc-400">Breaking large information into smaller, digestible units.</span>
                                        </li>
                                        <li>
                                            <span className="text-white font-medium block">Text Segmentation</span>
                                            <span className="text-sm text-zinc-400">Dividing text into meaningful units like short paragraphs.</span>
                                        </li>
                                        <li>
                                            <span className="text-white font-medium block">Formatting</span>
                                            <span className="text-sm text-zinc-400">Using medium weight and bullet points to create white space and highlight key terms.</span>
                                        </li>
                                        <li>
                                            <span className="text-white font-medium block">Semantic Splitting</span>
                                            <span className="text-sm text-zinc-400">Splitting text based on meaning to keep related content together.</span>
                                        </li>
                                    </ul>
                                </div>

                                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Implementation Example</h4>
                                    <div className="markdown-bio text-sm leading-relaxed text-zinc-300">
                                        <p><strong>The Get Up Kids</strong> were a defining force in the <strong>second wave of emo</strong> during the late 1990s. Their sound balanced raw emotional intensity with infectious pop-punk melodies.</p>
                                        <p>Key stylistic traits include:</p>
                                        <ul className="list-disc list-outside pl-4 space-y-1">
                                            <li>Interlocking guitar melodies</li>
                                            <li>Earnest, high-energy vocals</li>
                                            <li>Dynamic song structures</li>
                                        </ul>
                                        <p>Their 1999 album <em>Something to Write Home About</em> remains a cornerstone of the genre, influencing countless bands in the decades that followed.</p>
                                    </div>
                                </div>
                            </div>

                            <div className="p-8 border border-primary/20 bg-primary/5 rounded-xl space-y-4">
                                <h4 className="text-sm font-semibold text-primary uppercase tracking-widest">Architecture Rule: Markdown Preservation &amp; Bio Scannability</h4>
                                <p className="text-sm text-zinc-300 leading-relaxed">
                                    To achieve this native formatting, the backend sanitization pipeline (<code className="text-[10px] bg-zinc-900/80 px-1.5 py-0.5 rounded-none font-mono text-zinc-400">sanitizeBioText</code>) MUST preserve standard Markdown elements (such as <code className="text-[10px] bg-zinc-900/80 px-1.5 py-0.5 rounded-none font-mono text-zinc-400">**</code> for bolding and literal newlines for paragraph/list breaks) within the payload before saving to Firestore. Stripping these markers at the data layer will permanently break the frontend's ability to render structural chunking via the <code className="text-[10px] bg-zinc-900/80 px-1.5 py-0.5 rounded-none font-mono text-zinc-400">&lt;Markdown&gt;</code> component and the <code className="text-[10px] bg-zinc-900/80 px-1.5 py-0.5 rounded-none font-mono text-zinc-400">.markdown-bio</code> CSS class.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                                    <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-lg space-y-1.5">
                                        <h5 className="text-xs font-semibold text-white">Adaptive Bullet Unpacking</h5>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Adaptive depth (2–4 bullets based strictly on verified ground truth; never padded with filler). Clumped single bullets are deterministically unpacked into separate capitalized bullet points.
                                        </p>
                                    </div>
                                    <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-lg space-y-1.5">
                                        <h5 className="text-xs font-semibold text-white">Lead-In Capitalization</h5>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Citation brackets are stripped cleanly while consuming trailing spaces, and bullet lead-in lines (<code className="text-[10px] font-mono text-primary">Key stylistic traits include:</code>) deterministically retain initial capitalization.
                                        </p>
                                    </div>
                                    <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-lg space-y-1.5">
                                        <h5 className="text-xs font-semibold text-white">Zero-Hallucination Grounding</h5>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Strict deterministic filters (<code className="text-[10px] font-mono text-zinc-300">sanitizeNotableArtists</code>) strip sentence pills and category descriptors, while <code className="text-[10px] font-mono text-zinc-300">members</code> enforcement bans guest musicians and touring mates.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="spiderweb-controls">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Connections Controls</h2>
                        <p className="text-base text-zinc-300 leading-relaxed max-w-3xl mb-12">
                            The Connections canvas employs a dedicated set of floating controls utilizing the <code>CanvasControlStyles</code> primitive. These controls ensure consistent interaction models for zoom, centering, filtering, and search logic overlaying the D3 canvas.
                        </p>
                        
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-10 mb-24">
                            {/* Standard Controls */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Standard Canvas Controls</h3>
                                <div className="p-8 bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col items-center justify-center gap-6 min-h-[240px] relative overflow-hidden bg-[url('https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg')] bg-cover bg-center">
                                    <div className="absolute inset-0 bg-zinc-900/80 backdrop-blur-sm"></div>
                                    <div className="relative z-10 flex gap-4">
                                        <button className={CanvasControlStyles}>
                                            <span className="material-symbols-outlined !text-[20px]">center_focus_strong</span>
                                        </button>
                                        <button className={CanvasControlStyles}>
                                            <span className="material-symbols-outlined !text-[20px]">add</span>
                                        </button>
                                        <button className={CanvasControlStyles}>
                                            <span className="material-symbols-outlined !text-[20px]">remove</span>
                                        </button>
                                        <button className={CanvasControlStyles}>
                                            <span className="material-symbols-outlined !text-[20px]">search</span>
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <p className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Base Primitive</p>
                                    <p className="text-sm text-zinc-400">All canvas controls utilize a standardized <code>w-9 h-9 rounded-xl bg-zinc-900/80 backdrop-blur-md border border-zinc-700</code> visual baseline, establishing a unified boxy aesthetic. Desktop anchors Search, zoom/recenter (<code>gap-3</code>), and compact legend controls at <code>right-6</code> / <code>left-6</code> (24px) and <code>bottom-6</code>, while mobile (&lt; 768px) locks Search and the zoom stack (<code>gap-2</code>) flush on <code>right-4</code> (16px) and the compact filter trigger on <code>left-4</code> (16px), aligned with the <code>w-[calc(100%-2rem)]</code> bottom tab bar on an exact 44px (36px + 8px) vertical touch pitch.</p>
                                </div>
                            </div>

                            {/* Active State (Filter) */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Active State Toggle</h3>
                                <div className="p-8 bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col items-center justify-center gap-6 min-h-[240px] relative overflow-hidden bg-[url('https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg')] bg-cover bg-center">
                                    <div className="absolute inset-0 bg-zinc-900/80 backdrop-blur-sm"></div>
                                    <div className="relative z-10 flex gap-4">
                                        <button className={CanvasControlActiveStyles}>
                                            <span className="material-symbols-outlined !text-[20px]">close</span>
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <p className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Hover / Active Drawer State</p>
                                    <p className="text-sm text-zinc-400">When toggled (e.g. expanding the filter drawer), controls shift to monochrome <code>bg-zinc-800 border-zinc-600 text-white</code> to communicate active UI focus, matching Bordered Variant Hover / Active Status (not Selected Toggle Status).</p>
                                </div>
                            </div>

                            {/* Mobile Multi-Scene Jump Stack */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Mobile Scene-Jump Stack</h3>
                                <div className="p-8 bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col items-start justify-end min-h-[240px] relative overflow-hidden bg-[url('https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg')] bg-cover bg-center">
                                    <div className="absolute inset-0 bg-zinc-900/80 backdrop-blur-sm"></div>
                                    <div className="relative z-10 flex flex-col items-start">
                                        <div className="flex flex-col gap-2 mb-2">
                                            {[1, 2, 3].map((stop) => {
                                                const isFocused = demoMobileJumpStop === stop;
                                                return (
                                                    <button
                                                        key={stop}
                                                        type="button"
                                                        onClick={() => setDemoMobileJumpStop(stop)}
                                                        className={`${isFocused ? CanvasSceneJumpSelectedStyles : CanvasControlStyles} font-mono text-xs font-semibold tabular-nums`}
                                                    >
                                                        {stop}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <button type="button" className={CanvasControlStyles}>
                                            <span className="material-symbols-outlined !text-[20px]">filter_list</span>
                                        </button>
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <p className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Mobile Multi-Scene Only</p>
                                    <p className="text-sm text-zinc-400">Gated strictly on <code>isSmallScreen &amp;&amp; curatedScenesCount &gt;= 2</code> (never on desktop or single-scene boards). Uniform <code>CanvasControlStyles</code> squares (no dashed borders for Bridge Scenes) stack at <code>gap-2</code> with <code>mb-2</code> above <code>filter_list</code>, matching the right-hand <code>Fit / + / -</code> stack (<code>gap-2</code> on mobile, <code>gap-3</code> on desktop) from the same bottom baseline for an exact 44px (36px + 8px) center-to-center touch pitch. Focused stop conforms to Bordered Variant Selected Toggle Status: keeps the resting dark glass container and signals focus purely via <code>text-primary</code> (<code>bg-zinc-900/95 border-zinc-700 text-primary</code>), reserving <code>bg-zinc-800</code> for hover/active only. Node-stepping arrows are intentionally omitted on mobile: the snippet top paging rail owns node-to-node stepping.</p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="spiderweb-legends">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Connections Legends</h2>
                        
                        <div className="space-y-12">
                            <div>
                                <p className="text-base text-zinc-400 mb-8 leading-relaxed max-w-3xl">
                                    The legend provides visual decoding of node types and acts as a non-destructive behavioral filter for the connections map. All 6 pills apply unified <strong>0.05 opacity + <code className="text-zinc-300">pointer-events: none</code> knockback</strong> with zero DOM pruning and zero D3 physics wake. It is <strong>fully responsive</strong>, automatically switching to a compact mobile panel if the viewport or container becomes too narrow for the horizontal bar.
                                </p>
                                <div className="grid grid-cols-2 md:grid-cols-3 gap-8 bg-zinc-900 p-8 rounded-none border border-zinc-800 print-preserve-surface">
                                     <div className="flex items-center gap-3 group cursor-pointer">
                                         <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center group-hover:bg-zinc-700 transition-colors" style={{ color: nodeTypeColorMap.seed }}>
                                             <span className="material-symbols-outlined text-[28px]" style={{ fontVariationSettings: "'FILL' 1" }}>album</span>
                                         </div>
                                         <span className="text-sm font-medium">Root Artist</span>
                                     </div>
                                     <div className="flex items-center gap-3 group cursor-pointer">
                                         <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center group-hover:bg-zinc-700 transition-colors" style={{ color: nodeTypeColorMap.ai }}>
                                             <span className="material-symbols-outlined text-[28px]" style={{ fontVariationSettings: "'FILL' 1" }}>equalizer</span>
                                         </div>
                                         <span className="text-sm font-medium">Artist</span>
                                     </div>
                                     <div className="flex items-center gap-3 group cursor-pointer">
                                         <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center group-hover:bg-zinc-700 transition-colors" style={{ color: nodeTypeColorMap.label }}>
                                             <span className="material-symbols-outlined text-[24px]" style={{ fontVariationSettings: "'FILL' 1" }}>label</span>
                                         </div>
                                         <span className="text-sm font-medium">Label</span>
                                     </div>
                                     <div className="flex items-center gap-3 group cursor-pointer">
                                         <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center group-hover:bg-zinc-700 transition-colors" style={{ color: nodeTypeColorMap.genre }}>
                                             <span className="material-symbols-outlined text-[20px]" style={{ fontVariationSettings: "'FILL' 1" }}>library_music</span>
                                         </div>
                                         <span className="text-sm font-medium">Genre</span>
                                     </div>
                                     <div className="flex items-center gap-3 group cursor-pointer">
                                         <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center group-hover:bg-zinc-700 transition-colors" style={{ color: nodeTypeColorMap.country }}>
                                             <span className="material-symbols-outlined text-[26px]" style={{ fontVariationSettings: "'FILL' 1" }}>location_on</span>
                                         </div>
                                         <span className="text-sm font-medium">Origin</span>
                                     </div>
                                     <div className="flex items-center gap-3 group cursor-pointer">
                                         <div className="w-10 h-10 bg-zinc-800 rounded-xl flex items-center justify-center group-hover:bg-zinc-700 transition-colors" style={{ color: nodeTypeColorMap.founded }}>
                                             <span className="material-symbols-outlined text-[24px]" style={{ fontVariationSettings: "'FILL' 1" }}>event</span>
                                         </div>
                                         <span className="text-sm font-medium">Founded</span>
                                     </div>
                                </div>
                                <div className="mt-6 p-6 border border-zinc-800 bg-zinc-900/20 rounded-none">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest mb-4">Responsive Behavior</h4>
                                    <ul className="space-y-3 text-sm text-zinc-400">
                                        <li className="flex items-start gap-2">
                                            <span className="text-primary font-bold">•</span>
                                            <span><strong>Desktop:</strong> Horizontal bar centered at the top using <code>LegendPillTokens</code> (<code>h-8</code> pills with canonical <code>border-zinc-700</code> borders, collapsing below <code>620px</code> on single-scene boards or below <code>680px</code> on multi-scene boards). Multi-scene boards append an inline <code>expand_more</code> trigger right after <code>Founded</code> (no vertical divider) to reveal flex-wrapped <code>LegendCompoundPill</code> controls (scene name + live active-duplicate inset <code>join_inner</code> chips that hide when all overlaps are dimmed elsewhere to prevent ghosting the sole bright copy, and restore cleanly when revealed) with explicit chevron, Search, or viewport dismissal only.</span>
                                        </li>
                                        <li className="flex items-start gap-2">
                                            <span className="text-primary font-bold">•</span>
                                            <span><strong>Compact/Mobile:</strong> Collapses into a single <code className="text-zinc-300">filter_list</code> <code>CanvasControlStyles</code> toggle positioned at the <strong>bottom-left</strong> (without notification dots). The <code>w-[304px]</code> floating drawer owns <strong>visibility filtering exclusively</strong> (entity types, scene dimming, duplicate dimming; never scene camera jumps), opens via its toggle button (gracefully fading out the scene-jump stack beneath it), and collapses cleanly on outside clicks, <code>Escape</code>, or the bottom-left <code>close</code> button, displaying a 2-column entity pill grid, a matching 2-column grid of <code>fullWidth</code> <code>LegendCompoundPill</code> controls whose live active-duplicate <code>join_inner</code> chips hide when inactive to preserve scene title width alongside ellipsis truncation, and a slimline <code>&lt;Button variant=&quot;secondary&quot; size=&quot;sm&quot; fullWidth&gt;</code> <code>More</code> / <code>Less</code> toggle underneath.</span>
                                        </li>
                                    </ul>
                                </div>
                                <div className="mt-6">
                                    <InteractiveLegendConsoleDemo />
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Connections Hover Container</h3>
                                    <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                        A contextual container displayed over graph nodes on hover and pinned on desktop click across both Entity (Root Artist, Artist, Label) and Metadata (Genre, Origin, Founded) nodes. It renders high-contrast relational context with flush full-width alignment across Zone 1, Zone 1.5, and Zone 2 (no right-hand close gutter), dismissing cleanly via <code>Escape</code>, re-click, or empty-canvas click on desktop, and empty-canvas tap or a centered bottom grab-handle pill on mobile.
                                    </p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                        <div className="space-y-8">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Visual Component Previews</h4>
                                            
                                            {/* Desktop Variant */}
                                            <div className="space-y-3">
                                                <h5 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Desktop Variant (Floating Card, Pinned State)</h5>
                                                <div className="p-8 bg-zinc-900 border border-zinc-800 flex items-center justify-center min-h-[260px] rounded-lg print-preserve-surface">
                                                     <div className="w-[320px] bg-zinc-950/95 border border-zinc-700/80 backdrop-blur-md rounded-xl flex flex-col text-left shadow-[0_8px_30px_rgb(0,0,0,0.8)] overflow-hidden">
                                                         <div className="overflow-y-auto shrink min-h-0 flex flex-col gap-1.5 px-3.5 py-2.5 scrollbar-thin scrollbar-thumb-zinc-800">
                                                             <div className="min-w-0 w-full shrink-0">
                                                                  <div className="flex items-start gap-2.5 min-w-0">
                                                                      <div className="relative isolate w-11 h-11 rounded-lg bg-zinc-900 overflow-hidden shrink-0">
                                                                          <img
                                                                              src="https://storage.googleapis.com/zcene-prod-assets/Artist%20background.png"
                                                                              alt="Never Hungrier artwork preview"
                                                                              className="w-full h-full object-cover block"
                                                                          />
                                                                          <div
                                                                              aria-hidden="true"
                                                                              className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12"
                                                                          />
                                                                      </div>
                                                                      <p className="text-xs leading-normal font-normal text-zinc-400 m-0 min-w-0 flex-1 break-words">A defining force in modern beatdown hardcore, originating from Michigan.</p>
                                                                  </div>
                                                             </div>
                                                             <div className="flex flex-col gap-1 mt-1 pt-1.5">
                                                                 <div className="text-xs leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                     <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                     <span>
                                                                         <span className="text-zinc-400 font-normal">Performs in the genre of</span>{" "}
                                                                         <span className="text-primary font-normal">Beatdown Hardcore</span>
                                                                     </span>
                                                                 </div>
                                                                 <div className="text-xs leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                     <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                     <span>
                                                                         <span className="text-zinc-400 font-normal">Releases music on</span>{" "}
                                                                         <span className="text-primary font-normal">Triple B Records</span>
                                                                     </span>
                                                                 </div>
                                                             </div>
                                                         </div>
                                                     </div>
                                                </div>
                                            </div>

                                            {/* Mobile Variant */}
                                            <div className="space-y-3">
                                                <h5 className="text-xs font-semibold text-zinc-400 uppercase tracking-wider">Mobile Variant (Top Drop Banner)</h5>
                                                <div className="bg-zinc-900/30 border border-zinc-800 flex flex-col items-center justify-start h-[360px] relative overflow-hidden rounded-lg">
                                                     <div
                                                         style={{ maxHeight: demoMobileBannerExpanded ? '290px' : '220px' }}
                                                         className="w-full bg-zinc-950/95 border-b border-zinc-700/80 backdrop-blur-md flex flex-col text-left shadow-[0_8px_30px_rgb(0,0,0,0.8)] absolute top-0 left-0 overflow-hidden transition-[max-height] duration-200 ease-out"
                                                     >
                                                         <div className="h-9 px-3 border-b border-zinc-800/70 flex items-center justify-between gap-2 shrink-0 select-none">
                                                             <button
                                                                 type="button"
                                                                 aria-label="Previous entity"
                                                                 className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 active:scale-90 transition-all shrink-0 cursor-pointer"
                                                             >
                                                                 <span className="material-symbols-outlined !text-[18px]">chevron_left</span>
                                                             </button>
                                                             <div className="min-w-0 flex items-center justify-center gap-1.5 text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                                                                 <span className="truncate min-w-0 text-zinc-300">Alternative Rock</span>
                                                                 <span className="text-zinc-600 shrink-0" aria-hidden="true">·</span>
                                                                 <span className="shrink-0 tabular-nums">1 / 55</span>
                                                             </div>
                                                             <button
                                                                 type="button"
                                                                 aria-label="Next entity"
                                                                 className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800/80 active:scale-90 transition-all shrink-0 cursor-pointer"
                                                             >
                                                                 <span className="material-symbols-outlined !text-[18px]">chevron_right</span>
                                                             </button>
                                                         </div>
                                                         <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
                                                             <div className="overflow-y-auto flex-1 min-h-0 px-4 py-3 flex flex-col gap-1.5 scrollbar-hide touch-pan-y">
                                                                 <div className="min-w-0 w-full shrink-0">
                                                                      <div className="flex items-start gap-2.5 min-w-0">
                                                                          <div className="relative isolate w-11 h-11 rounded-lg bg-zinc-900 overflow-hidden shrink-0">
                                                                              <img
                                                                                  src="https://storage.googleapis.com/zcene-prod-assets/Artist%20background.png"
                                                                                  alt="Never Hungrier artwork preview"
                                                                                  className="w-full h-full object-cover block"
                                                                              />
                                                                              <div
                                                                                  aria-hidden="true"
                                                                                  className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12"
                                                                              />
                                                                          </div>
                                                                          <p className="text-[13px] leading-normal font-normal text-zinc-400 m-0 min-w-0 flex-1 break-words">A defining force in modern beatdown hardcore, originating from Michigan.</p>
                                                                      </div>
                                                                 </div>
                                                                 <div className="flex flex-col gap-1 mt-1 pt-1.5">
                                                                     <div className="text-[13px] leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                         <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                         <span>
                                                                             <span className="text-zinc-400 font-normal">Performs in the genre of</span>{" "}
                                                                             <span className="text-primary font-normal">Beatdown Hardcore</span>
                                                                         </span>
                                                                     </div>
                                                                     <div className="text-[13px] leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                         <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                         <span>
                                                                             <span className="text-zinc-400 font-normal">Releases music on</span>{" "}
                                                                             <span className="text-primary font-normal">Triple B Records</span>
                                                                         </span>
                                                                     </div>
                                                                     <div className="text-[13px] leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                         <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                         <span>
                                                                             <span className="text-zinc-400 font-normal">Signed to</span>{" "}
                                                                             <span className="text-primary font-normal">Closed Casket Activities</span>
                                                                         </span>
                                                                     </div>
                                                                     <div className="text-[13px] leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                         <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                         <span>
                                                                             <span className="text-zinc-400 font-normal">Shared early LA scene with</span>{" "}
                                                                             <span className="text-primary font-normal">God's Hate</span>
                                                                         </span>
                                                                     </div>
                                                                     <div className="text-[13px] leading-snug font-normal text-zinc-400 flex gap-1 min-w-0">
                                                                         <span className="text-zinc-500 font-normal shrink-0">•</span>
                                                                         <span>
                                                                             <span className="text-zinc-400 font-normal">Toured extensively with</span>{" "}
                                                                             <span className="text-primary font-normal">Terror</span>
                                                                         </span>
                                                                     </div>
                                                                 </div>
                                                             </div>
                                                             {!demoMobileBannerExpanded && (
                                                                 <div
                                                                     aria-hidden="true"
                                                                     className="pointer-events-none absolute inset-x-0 bottom-0 h-7 bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-transparent"
                                                                 />
                                                             )}
                                                         </div>
                                                         <button
                                                             type="button"
                                                             aria-label={demoMobileBannerExpanded ? 'Collapse snippet' : 'Expand snippet'}
                                                             aria-expanded={demoMobileBannerExpanded}
                                                             onClick={() => setDemoMobileBannerExpanded(prev => !prev)}
                                                             className="pointer-events-auto h-8 w-full shrink-0 flex items-center justify-center cursor-ns-resize touch-none select-none group border-t border-zinc-800/40 bg-zinc-950/95"
                                                         >
                                                             <span aria-hidden="true" className="w-8 h-1 rounded-full bg-zinc-700/80 group-hover:bg-zinc-500 group-active:bg-zinc-500 transition-colors" />
                                                         </button>
                                                     </div>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="space-y-6">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Specifications & Class Tokens</h4>
                                            <ul className="space-y-3 text-sm text-zinc-400">
                                                <li><strong>Background Architecture:</strong> Outer card uses <code>bg-zinc-950/95 border border-zinc-700/80 backdrop-blur-md overflow-hidden</code> while inner <code>overflow-y-auto</code> scroll wrapper carries <code>gap-1.5 px-3.5 py-2.5</code> so all zones align flush without a right-hand close gutter.</li>
                                                <li><strong>Border Radius:</strong> <code>rounded-xl</code> (12px) for consistent, modern container framing.</li>
                                                <li><strong>Desktop Click-to-Pin, Locked Hover Isolation &amp; Flush Alignment:</strong> Clicking any Entity or Metadata node pins the desktop card with flush full-width alignment across Zone 1, Zone 1.5, and Zone 2 so text wrapping stays identical between hover preview and pinned states. While pinned, brushing neighboring nodes during cursor travel or pan/zoom is suppressed (zero hover-hijacking) until the user clicks another node to transfer the pin or dismisses via <code>Escape</code>, re-click, or empty-canvas click (keeping Deep Cuts and <code>#F6E468</code> arcs active on Entity <code>Escape</code> or re-click).</li>
                                                <li><strong>Stacking Band &amp; Modal Isolation:</strong> Portals to <code>document.body</code> at <code>zIndex: 60</code> so floating cards stay unclipped above the <code>z-50</code> <code>ROOTS</code> and <code>DEEP CUTS</code> split panes while remaining strictly underneath portaled <code>&lt;ModalBackdrop&gt;</code> modals (<code>z-[100]+</code>, with <code>TokenConfirmationDialog</code>, <code>FullRationaleModal</code>, and <code>SynthesisConstrainedModal</code> at <code>z-[1200]</code> strictly above Desktop/Mobile Zine overlays at <code>z-[1000]</code>, and below <code>ProfileModal</code> at <code>z-[2000]</code> and <code>SimulatedStripeModal</code> at <code>z-[2200]</code>, <code>data-modal-backdrop=&quot;true&quot;</code>), <code>&lt;Header&gt;</code> dropdowns (<code>z-[100]</code>), and full-screen Desktop/Mobile Zine overlays (<code>z-[1000]</code>, <code>data-zine-overlay=&quot;true&quot;</code>). Global <code>Escape</code> unpinning automatically yields whenever a modal or Zine overlay is open.</li>
                                                <li><strong>Artist Album Artwork Thumbnail:</strong> Artist snippets with DNA copy and a validated cached <code>detailsCache</code> artwork URL render a pure visual <code>44px</code> square thumbnail (<code>relative isolate w-11 h-11 rounded-lg bg-zinc-900 overflow-hidden shrink-0</code> with a dedicated <code>z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12</code> overlay above the image, zero play overlay) beside the lead blurb inside a <code>flex items-start gap-2.5</code> row on both desktop and mobile. Non-artist nodes (Labels, Genres, Origins, Founded), missing DNA copy, <code>not-found</code> monograms, disallowed Wikimedia/Wikipedia hosts, and failed <code>onError</code> images omit the thumbnail cleanly with zero CLS and zero extra network fetches.</li>
                                                <li><strong>Relational Contexts &amp; Clickable Connected Entities:</strong> Uses <code>text-xs leading-snug</code> (12px) on desktop and <code>text-[13px] leading-snug</code> (13px Mobile Compact Reading) on mobile top-drop banners, with <code>text-zinc-400 font-normal</code> for structural descriptions and <code>text-primary font-normal</code> for connected entity names. Inside Zone 2 of mobile banners and pinned desktop tooltips, visible navigable artists and labels render as interactive yellow links (<code>pointer-events-auto</code>, underline on hover) that smoothly center the target node on the canvas (keeping mobile in Connections with horizontal and obstruction-safe vertical pan, while re-pinning and syncing Deep Cuts on desktop with zero layout persistence churn). Same-entity cross-scene identity twins (<code>bridgeType: &apos;identity&apos;</code> or matching canonical artist/label) are excluded from Zone 2 bullets while distinct cross-scene <code>sonic_lineage</code> peers remain prioritized at the top.</li>
                                                <li><strong>Micro-Bio / Snippet Typography:</strong> Desktop floating cards stay at <code>text-xs</code> (12px, <code>leading-normal</code> lead DNA and <code>leading-snug</code> connection bullets). Mobile top-drop banners use the intentional <code>text-[13px]</code> (13px Mobile Compact Reading) token uniformly across Zone 1 lead DNA, Zone 2 connection bullets and fallback, and metadata/genre lines, leaving the <code>10px</code> top paging rail and Zone 1.5 <code>&lt;SnippetGravityStrip /&gt;</code> unchanged. Rendered as a block-level <code>&lt;p&gt;</code> element so line-height applies correctly.</li>
                                                <li><strong>Responsive Canvas Pattern:</strong> On desktop (<code>≥ 1024px</code>), the panel floats above (or below if within 140px of the top edge) the hovered or pinned node using absolute coordinate tracking. On mobile, it collapses to an absolute canvas-anchored top-drop banner at <code>top: 0</code>. Artist and Label banners (<code>mobileNavigableDeck.length &gt; 1</code>) render a fixed <code>h-9</code> top <code>&lt; ... &gt;</code> paging rail matching Deep Cuts chevron tokens (<code>w-8 h-8 rounded-xl</code>), displaying <code>&#123;Scene Name&#125; · &#123;idx + 1&#125; / &#123;len&#125;</code> on multi-scene boards or <code>&#123;idx + 1&#125; / &#123;len&#125;</code> on single-scene boards, stepping strictly across visible Artists and Labels in Ordering A + pinned-first parity while silently syncing Deep Cuts in the background without leaving Connections. Metadata banners omit the paging rail cleanly. Touch input uses 3-axis arbitration: horizontal body swipe (<code>|dx| &gt;= 44px</code>) pages next/previous entities, vertical body scroll (<code>overscroll-behavior-y: contain</code>) scrolls connections, and vertical handle drag (<code>h-8</code> hit target, <code>touch-action: none</code>, <code>rAF</code> direct-DOM <code>maxHeight</code>) smoothly resizes between Short (<code>~38vh</code>, max 250px) and Tall (<code>65vh</code>, leaving tappable canvas above the mobile bottom nav) or dismisses when pulled up from Short. The bottom drag handle and Short-mode gradient fade mask render strictly when content overflows; non-overflowing banners hug their natural height and dismiss via empty-canvas tap (<code>clickDistance(6)</code>).</li>
                                                <li><strong>Client-Side US English:</strong> Upstream Firestore description strings flow directly, relying on standard US English from the backend.</li>
                                            </ul>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="deep-connections">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Q&amp;A</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                The atmospheric, conversational layer of Zcene. It provides a specific insight into the musical DNA of artists and how they bridge different scenes. Designed as a high-contrast, asymmetric message bubble pattern.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Conversation Patterns</h3>
                                    <div className="p-6 rounded-xl border border-zinc-800 bg-zinc-950/40 space-y-6">
                                        <div className="flex flex-col items-start">
                                            <div className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1 ml-1">Zcene AI</div>
                                            <div className="bg-zinc-900/50 text-zinc-300 border-l-4 border-zinc-600 px-4 py-2.5 rounded-xl text-base shadow-sm max-w-[90%]">
                                                They were a defining part of the second wave of emo, often compared to{' '}
                                                <span className="text-primary font-normal hover:underline decoration-primary/70 underline-offset-2 cursor-pointer">
                                                    Sunny Day Real Estate
                                                </span>.
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end">
                                            <div className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest mb-1 mr-1 text-right">You</div>
                                            <div className="bg-zinc-800 text-zinc-200 border-r-4 border-primary px-4 py-2.5 rounded-xl text-base shadow-sm max-w-[90%]">
                                                How do they connect to blink-182?
                                            </div>
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Message Anatomy &amp; Deep Cuts Containers</h3>
                                    <div className="space-y-6">
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Neutral Section Containers (Artist Catalog &amp; Q&amp;A)</h4>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                Both <strong>Artist Catalog</strong> / <strong>Label Catalog</strong> and <strong>Q&amp;A</strong> inside Deep Cuts share one calm neutral frame (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">p-4 rounded-xl bg-zinc-950/40 border border-zinc-800</code>), eliminating sharp 90-degree corners and reserving Brand Yellow (<code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">#F6E468</code>) strictly for active, selected, and accent states. Inside <strong>Q&amp;A</strong>, the message scroll container uses responsive <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">max-h-80 sm:max-h-96 overflow-y-auto</code> sizing and chat bubbles apply <code className="text-xs bg-zinc-950 text-zinc-300 px-1 py-0.5 rounded font-mono">whitespace-pre-line</code> to preserve multi-paragraph breaks.
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">AI Response</h4>
                                            <p className="text-sm text-zinc-400">Uses <strong>bg-zinc-900/50</strong> with a <strong>border-l-4 border-zinc-600</strong> accent. The <strong>rounded-xl</strong> provides a modern, interactive feel while maintaining the directional accent.</p>
                                        </div>
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">User Input</h4>
                                            <p className="text-sm text-zinc-400">Uses <strong>bg-zinc-800</strong> with a <strong>border-r-4 border-primary</strong> accent. The <strong>rounded-xl</strong> visually anchors the message to the user's side of the conversation.</p>
                                        </div>
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Clickable On-Board Artist Links</h4>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                Assistant replies in both <strong>Instant</strong> and <strong>Deep Web</strong> Q&amp;A automatically link the first mention of each canonical on-board artist per message using <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">text-primary font-normal hover:underline</code> (resetting cleanly on subsequent messages and deferred until streaming completes). Matching is case-sensitive, diacritic-aware, boundary-safe, and longest-match-first, excluding user messages and the current artist. Multi-scene resolution prioritizes bright, non-dimmed primary nodes (with a Deep Cuts-first fallback if an artist&apos;s only scene is dimmed or filtered out) and navigates directly via <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">onNodeClick(node, true)</code>.
                                            </p>
                                        </div>
                                        <div className="space-y-2">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Shared View (/z/:id) Instant Access &amp; Deep Web Gate</h4>
                                            <p className="text-sm text-zinc-400 leading-relaxed">
                                                On shared links (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/z/:id</code>), <strong>Instant</strong> Q&amp;A runs locally in session memory with zero LLM tokens and zero Firestore writes for both guests and signed-in viewers. Only the <strong>Deep Web</strong> tab shows a calm inline gate (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">guest-deep-web-gate</code>) with no padlock wall, pairing honest live-web copy with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Save to my Zcenes</code> or <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Sign in to save</code> and an unconditional <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">handleSendMessage</code> guard.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="discovery-filters">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Discovery Filters</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Advanced Discovery Filters allow authors to constrain curation by era and geography inside the Roots panel and Markers modal, pairing a searchable country dropdown (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">&lt;CountryFilterDropdown /&gt;</code>) with a bounded dual-thumb era range slider (see{' '}
                                <a href="#sliders" onClick={(e) => handleNavClick(e, 'sliders')} className="text-primary hover:underline">
                                    Sliders
                                </a>).
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Live Filter Controls</h3>
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-2xl space-y-6">
                                        <div className="space-y-2">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Origin Country</label>
                                                <span className="text-[10px] font-mono text-zinc-400">Live CountryFilterDropdown</span>
                                            </div>
                                            <CountryFilterDropdown
                                                value={demoFilterCountry}
                                                onChange={setDemoFilterCountry}
                                            />
                                        </div>
                                        <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                                            <div className="flex items-center justify-between">
                                                <label className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Founded Era Range</label>
                                                <a
                                                    href="#sliders"
                                                    onClick={(e) => handleNavClick(e, 'sliders')}
                                                    className="text-[10px] font-mono text-primary hover:underline"
                                                >
                                                    See Sliders spec &rarr;
                                                </a>
                                            </div>
                                            <DualThumbRangeSliderDemo />
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Design Logic</h3>
                                    <div className="space-y-4">
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Searchable Country Filtering</h4>
                                            <p className="text-sm text-zinc-400">Uses the full 194-country <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">COMMON_COUNTRIES</code> registry (live <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&lt;CountryFilterDropdown /&gt;</code> in modals and 22-hub-prioritized <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">startsWith</code>-first multi-select in ROOTS <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Anchors</code>), paired with creatable custom genres &amp; labels, internal clear (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">close</code>) buttons, and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">z-[90]</code> portaled auto-flip popovers that stay anchored above the pinned CTA footer.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Bounded Era Constraints</h4>
                                            <p className="text-sm text-zinc-400">Active filters trigger a <strong>Discovery Mode Stability</strong> cycle, highlighting active bounds in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">bg-primary</code> so active constraints are always scannable before regenerating a Zcene. Inside expanded ROOTS Scene cards, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Anchors</code> renders without a top border when collapsed and reveals a subtle hairline divider (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">border-t border-zinc-800/80</code>) beneath its toggle only when expanded to avoid box-in-a-box nesting.</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="error-messages">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Error Messages</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene uses a tiered error handling system to maintain immersion while providing critical feedback when the curation engine or network encounters issues. For the visual styling of inline persistent callouts across all four semantic tones (Info, Positive, Warning, Error), see <a href="#alerts-callouts" onClick={(e) => handleNavClick(e, 'alerts-callouts')} className={LINK_INLINE_CLASS}>Alerts &amp; Callouts</a>.
                            </p>

                            {/* Rules of Engagement */}
                            <div className="p-8 bg-zinc-900/30 rounded-xl border border-zinc-800 space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Rules of Engagement</h3>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Our error handling system categorizes failures into three distinct tiers based on severity, ensuring the user remains immersed in the curatorial experience.
                                </p>
                                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-3">
                                        <div className="flex items-center gap-2">
                                            <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse"></span>
                                            <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Global Error Overlay</h4>
                                        </div>
                                        <p className="text-xs text-zinc-500 uppercase tracking-widest">Severity: System-level</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Used for fatal infrastructure blocks (e.g. key authorization failures or complete network offline). Blocks all interface interactions to preserve token balances and prevent state corruption. Requires active user input to dismiss.
                                        </p>
                                    </div>
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-3">
                                        <div className="flex items-center gap-2">
                                            <span className="w-2.5 h-2.5 rounded-full bg-amber-500"></span>
                                            <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Inline Panel Error</h4>
                                        </div>
                                        <p className="text-xs text-zinc-500 uppercase tracking-widest">Severity: Entity-level</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Used for isolated node detail retrieval or format parse errors in the sidebar. Keeps the main graph canvas and navigation fully responsive. Includes inline refresh actions to trigger self-healing cache recovery.
                                        </p>
                                    </div>
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 space-y-3">
                                        <div className="flex items-center gap-2">
                                            <span className="w-2.5 h-2.5 rounded-full bg-primary"></span>
                                            <h4 className="text-sm font-semibold text-white uppercase tracking-wider">Transient Toast</h4>
                                        </div>
                                        <p className="text-xs text-zinc-500 uppercase tracking-widest">Severity: Feedback-level</p>
                                        <p className="text-xs text-zinc-400 leading-relaxed">
                                            Used for non-blocking notifications, successful collection updates, share confirmations, or partial data warning states. Slides in temporarily near the edge of the viewport and auto-dismisses within 3–5 seconds.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Global Error Overlay</h3>
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 flex items-center justify-center">
                                        <div className="w-full bg-red-900 border border-red-600 text-red-200 px-4 py-3 rounded-xl flex items-start justify-between gap-4">
                                            <div className="flex-grow min-w-0 break-all sm:break-words pt-2.5">
                                                <strong className="font-medium text-red-100">Error: </strong>
                                                <span>The curation engine is temporarily busy. Retrying in a moment.</span>
                                            </div>
                                            <button className="w-10 h-10 rounded-xl text-red-200 hover:bg-red-800 transition-colors flex-shrink-0 flex items-center justify-center">
                                                <span className="material-symbols-outlined !text-[24px]">close</span>
                                            </button>
                                        </div>
                                    </div>
                                    <p className="text-sm text-zinc-500 leading-relaxed">
                                        Used for system-level failures such as network loss or authentication issues. Positioned at the top of the viewport with high visual urgency.
                                    </p>
                                </div>

                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Inline Panel Error</h3>
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 flex items-center justify-center">
                                        <div className="w-full bg-zinc-900 border border-zinc-800 p-6 text-center rounded-xl">
                                            <p className="text-red-400 text-sm">Failed to retrieve biographical data for this artist. Re-evaluating node...</p>
                                        </div>
                                    </div>
                                    <p className="text-sm text-zinc-500 leading-relaxed">
                                        Subdued error state within the Deep Cut panel. Informs the user of entity-specific failures without breaking the overall application flow.
                                    </p>
                                </div>
                            </div>

                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white mb-4`}>Error Humanization</h3>
                                <p className="text-sm text-zinc-400 leading-relaxed mb-6">
                                    Zcene implements an error translation layer in <code>App.tsx</code> to ensure technical jargon (like 429 Rate Limits) is converted into our brand's "Expert Curator" tone.
                                </p>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                        <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Raw API Error</p>
                                        <code className="text-xs text-zinc-500">RESOURCE_EXHAUSTED (429)</code>
                                        <div className="mt-3 pt-3 border-t border-zinc-800">
                                            <p className="text-[10px] font-semibold text-primary uppercase tracking-widest mb-1">Humanized (Zcene Tone)</p>
                                            <p className="text-sm text-zinc-300">"The curation engine is temporarily busy. Retrying in a moment."</p>
                                        </div>
                                    </div>
                                    <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                        <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Raw API Error</p>
                                        <code className="text-xs text-zinc-500">Proxying failed / NetworkError</code>
                                        <div className="mt-3 pt-3 border-t border-zinc-800">
                                            <p className="text-[10px] font-semibold text-primary uppercase tracking-widest mb-1">Humanized (Zcene Tone)</p>
                                            <p className="text-sm text-zinc-300">"Connection dropped while reaching the curation engine. Reconnecting now..."</p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="graph-links-bridge-lines">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Graph Links &amp; Bridge Lines</h2>
                        
                        <p className="text-base text-zinc-300 leading-relaxed max-w-3xl mb-12">
                            Connections on the D3 canvas are bifurcated into two distinct visual and structural primitives: 
                            <strong> Intra-Scene Links</strong> (straight dashed SVG lines representing dense semantic and musical lineage within a single scene cluster) and 
                            <strong> Cross-Scene Bridge Lines</strong> (quadratic Bézier SVG arcs representing shared canonical entities and AI-synthesized sonic lineage spanning across multi-scene coordinates).
                        </p>

                        <div className="space-y-16">
                            {/* 1. Intra-Scene Links */}
                            <div className="space-y-8">
                                <div className="border-b border-zinc-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>1. Intra-Scene Links</h3>
                                        <p className="text-xs text-zinc-400 mt-1 font-mono">Primitive: &lt;line className="link" /&gt; + &lt;line className="interactive-link" /&gt;</p>
                                    </div>
                                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl w-fit">
                                        <button
                                            onClick={() => setDemoGraphLinkActive(false)}
                                            className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${!demoGraphLinkActive ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                                        >
                                            Resting State
                                        </button>
                                        <button
                                            onClick={() => setDemoGraphLinkActive(true)}
                                            className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${demoGraphLinkActive ? 'bg-primary text-black font-semibold shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                                        >
                                            Active / Hover Focus
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                                    {/* Visual Specimen Preview */}
                                    <div className="space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Live Specimen Preview</p>
                                        <div 
                                            className="p-8 bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col items-center justify-center min-h-[220px] relative overflow-hidden cursor-pointer select-none group print-preserve-surface"
                                            onClick={() => setDemoGraphLinkActive(prev => !prev)}
                                            title="Click to toggle between Resting and Active states"
                                        >
                                            <div className="absolute top-3 right-3 text-[10px] font-mono text-zinc-500 bg-zinc-900/80 px-2 py-0.5 rounded border border-zinc-800">
                                                {demoGraphLinkActive ? 'State: ACTIVE / ILLUMINATED' : 'State: RESTING (isPassiveSelection)'}
                                            </div>
                                            <svg className="w-full h-36 max-w-md" viewBox="0 0 360 120">
                                                {/* Wide invisible hitbox */}
                                                <line 
                                                    x1="60" y1="60" x2="300" y2="60" 
                                                    stroke="transparent" 
                                                    strokeWidth="16" 
                                                    className="cursor-pointer"
                                                />
                                                {/* Visual dashed link line */}
                                                <line 
                                                    x1="60" y1="60" x2="300" y2="60" 
                                                    stroke={demoGraphLinkActive ? "#F6E468" : "#e4e4e7"} 
                                                    strokeOpacity={demoGraphLinkActive ? 0.9 : 0.35} 
                                                    strokeWidth={1} 
                                                    strokeDasharray="3,3" 
                                                    style={{ transition: 'stroke 300ms ease, stroke-opacity 300ms ease' }}
                                                />
                                                
                                                {/* Node A: Root Artist */}
                                                <g transform="translate(60, 60)">
                                                    <circle 
                                                        r={demoGraphLinkActive ? 18 : 16} 
                                                        fill="#18181b" 
                                                        stroke="#F6E468" 
                                                        strokeWidth={demoGraphLinkActive ? 2.5 : 2} 
                                                        className="transition-all duration-300"
                                                    />
                                                    <circle r="4" fill="#F6E468" />
                                                    <text y="28" textAnchor="middle" fill="#f4f4f5" fontSize="10" fontFamily="sans-serif" fontWeight="600">Poison The Well</text>
                                                    <text y="39" textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="monospace">ROOT ARTIST</text>
                                                </g>

                                                {/* Node B: Label */}
                                                <g transform="translate(300, 60)">
                                                    <polygon 
                                                        points="-10,-8 10,-8 10,8 -10,8" 
                                                        fill="#18181b" 
                                                        stroke="#2dd4bf" 
                                                        strokeWidth={demoGraphLinkActive ? 2 : 1.5} 
                                                        className="transition-all duration-300"
                                                    />
                                                    <text y="28" textAnchor="middle" fill="#f4f4f5" fontSize="10" fontFamily="sans-serif" fontWeight="600">Trustkill Records</text>
                                                    <text y="39" textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="monospace">LABEL</text>
                                                </g>
                                            </svg>
                                            <p className="text-[11px] text-zinc-500 mt-2">Click canvas to toggle resting vs. active focus</p>
                                        </div>
                                    </div>

                                    {/* Token Specification Table */}
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Token Specification</p>
                                        <ResponsiveTableFrame mode="desktop" variant="nested">
                                            <table className="w-full text-left text-xs font-mono border-collapse">
                                                <thead>
                                                    <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                        <th className={DATA_TABLE_TOKENS.nestedTh}>Attribute</th>
                                                        <th className={DATA_TABLE_TOKENS.nestedTh}>Resting State</th>
                                                        <th className={DATA_TABLE_TOKENS.nestedTh}>Active / Hover Focus</th>
                                                    </tr>
                                                </thead>
                                                <tbody className={`${DATA_TABLE_TOKENS.tbody} text-zinc-300`}>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(0)}>
                                                        <td className="p-3 text-zinc-400">stroke</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">#e4e4e7</code> <span className="text-zinc-500">(zinc-200)</span></td>
                                                        <td className="p-3"><code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">#F6E468</code> <span className="text-zinc-500">(gold)</span></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(1)}>
                                                        <td className="p-3 text-zinc-400">stroke-opacity</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">0.30 – 0.40</code></td>
                                                        <td className="p-3"><code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">0.90</code></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(2)}>
                                                        <td className="p-3 text-zinc-400">stroke-width</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">1.0px</code></td>
                                                        <td className="p-3"><code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">1.0px</code></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(3)}>
                                                        <td className="p-3 text-zinc-400">stroke-dasharray</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">3,3</code></td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">3,3</code></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(4)}>
                                                        <td className="p-3 text-zinc-400">hitbox layer</td>
                                                        <td className="p-3 text-zinc-400" colSpan={2}>
                                                            <code className="text-zinc-300 bg-zinc-800 px-1 py-0.5 rounded">line.interactive-link</code> (16px transparent, pointer-events: stroke)
                                                        </td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(5, { isLast: true })}>
                                                        <td className="p-3 text-zinc-400">transition</td>
                                                        <td className="p-3 text-zinc-400" colSpan={2}>
                                                            <code className="text-zinc-300 bg-zinc-800 px-1 py-0.5 rounded">d3.transition().duration(300)</code>
                                                        </td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </ResponsiveTableFrame>
                                    </div>
                                </div>
                            </div>

                            {/* 2. Cross-Scene Bridge Lines */}
                            <div className="space-y-8">
                                <div className="border-b border-zinc-800 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                    <div>
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>2. Cross-Scene Bridge Lines</h3>
                                        <p className="text-xs text-zinc-400 mt-1 font-mono">Primitive: &lt;path className="bridge-visual-line" /&gt; + &lt;path className="bridge-hit-line" /&gt;</p>
                                    </div>
                                    <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 p-1 rounded-xl w-fit">
                                        <button
                                            onClick={() => setDemoBridgeLineActive(false)}
                                            className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${!demoBridgeLineActive ? 'bg-zinc-800 text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                                        >
                                            Resting State
                                        </button>
                                        <button
                                            onClick={() => setDemoBridgeLineActive(true)}
                                            className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${demoBridgeLineActive ? 'bg-primary text-black font-semibold shadow-sm' : 'text-zinc-400 hover:text-zinc-200'}`}
                                        >
                                            Active / Hover Focus
                                        </button>
                                    </div>
                                </div>

                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                                    {/* Visual Specimen Preview */}
                                    <div className="space-y-3">
                                        <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Live Specimen Preview</p>
                                        <div 
                                            className="p-8 bg-zinc-950 border border-zinc-800 rounded-2xl flex flex-col items-center justify-center min-h-[220px] relative overflow-hidden cursor-pointer select-none group print-preserve-surface"
                                            onClick={() => setDemoBridgeLineActive(prev => !prev)}
                                            title="Click to toggle between Resting and Active states"
                                        >
                                            <div className="absolute top-3 right-3 text-[10px] font-mono text-zinc-500 bg-zinc-900/80 px-2 py-0.5 rounded border border-zinc-800">
                                                {demoBridgeLineActive ? 'State: ACTIVE / ILLUMINATED' : 'State: RESTING (isPassiveSelection)'}
                                            </div>
                                            <svg className="w-full h-36 max-w-md" viewBox="0 0 360 120">
                                                {/* Wide invisible hitbox */}
                                                <path 
                                                    d="M 60,95 Q 180,25 300,95" 
                                                    fill="none" 
                                                    stroke="transparent" 
                                                    strokeWidth="14" 
                                                    className="cursor-pointer"
                                                />
                                                {/* Visual curved bridge path */}
                                                <path 
                                                    d="M 60,95 Q 180,25 300,95" 
                                                    fill="none" 
                                                    stroke={demoBridgeLineActive ? "#F6E468" : "#e4e4e7"} 
                                                    strokeOpacity={demoBridgeLineActive ? 0.95 : 0.40} 
                                                    strokeWidth={demoBridgeLineActive ? 2.0 : 1.2} 
                                                    strokeDasharray="6,4" 
                                                    style={{ transition: 'stroke 300ms ease, stroke-opacity 300ms ease, stroke-width 300ms ease' }}
                                                />
                                                
                                                {/* Scene 1 Node */}
                                                <g transform="translate(60, 95)">
                                                    <circle 
                                                        r={demoBridgeLineActive ? 16 : 14} 
                                                        fill="#18181b" 
                                                        stroke={demoBridgeLineActive ? "#F6E468" : "#a1a1aa"} 
                                                        strokeWidth={demoBridgeLineActive ? 2.5 : 1.5} 
                                                        className="transition-all duration-300"
                                                    />
                                                    <text y="24" textAnchor="middle" fill="#f4f4f5" fontSize="10" fontFamily="sans-serif" fontWeight="600">Harm's Way</text>
                                                    <text y="35" textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="monospace">SCENE 1 (PTW)</text>
                                                </g>

                                                {/* Scene 2 Node */}
                                                <g transform="translate(300, 95)">
                                                    <circle 
                                                        r={demoBridgeLineActive ? 16 : 14} 
                                                        fill="#18181b" 
                                                        stroke={demoBridgeLineActive ? "#F6E468" : "#F6E468"} 
                                                        strokeWidth={demoBridgeLineActive ? 2.5 : 2} 
                                                        className="transition-all duration-300"
                                                    />
                                                    <text y="24" textAnchor="middle" fill="#f4f4f5" fontSize="10" fontFamily="sans-serif" fontWeight="600">Harm's Way</text>
                                                    <text y="35" textAnchor="middle" fill="#71717a" fontSize="8" fontFamily="monospace">SCENE 2 (ROOT)</text>
                                                </g>
                                            </svg>
                                            <p className="text-[11px] text-zinc-500 mt-2">Click canvas to toggle resting vs. active focus</p>
                                        </div>
                                    </div>

                                    {/* Token Specification Table */}
                                    <div className="space-y-4">
                                        <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Token Specification</p>
                                        <ResponsiveTableFrame mode="desktop" variant="nested">
                                            <table className="w-full text-left text-xs font-mono border-collapse">
                                                <thead>
                                                    <tr className={DATA_TABLE_TOKENS.theadRow}>
                                                        <th className={DATA_TABLE_TOKENS.nestedTh}>Attribute</th>
                                                        <th className={DATA_TABLE_TOKENS.nestedTh}>Resting State</th>
                                                        <th className={DATA_TABLE_TOKENS.nestedTh}>Active / Hover Focus</th>
                                                    </tr>
                                                </thead>
                                                <tbody className={`${DATA_TABLE_TOKENS.tbody} text-zinc-300`}>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(0)}>
                                                        <td className="p-3 text-zinc-400">stroke</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">#e4e4e7</code> <span className="text-zinc-500">(zinc-200)</span></td>
                                                        <td className="p-3"><code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">#F6E468</code> <span className="text-zinc-500">(gold)</span></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(1)}>
                                                        <td className="p-3 text-zinc-400">stroke-opacity</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">0.35 – 0.40</code></td>
                                                        <td className="p-3"><code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">0.95</code></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(2)}>
                                                        <td className="p-3 text-zinc-400">stroke-width</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">1.2px</code></td>
                                                        <td className="p-3"><code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">2.0px</code></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(3)}>
                                                        <td className="p-3 text-zinc-400">stroke-dasharray</td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">6,4</code> <span className="text-zinc-500">(elongated)</span></td>
                                                        <td className="p-3"><code className="text-zinc-200 bg-zinc-800 px-1 py-0.5 rounded">6,4</code></td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(4)}>
                                                        <td className="p-3 text-zinc-400">geometry</td>
                                                        <td className="p-3 text-zinc-400" colSpan={2}>
                                                            Non-physics quadratic Bézier: <code className="text-zinc-300 bg-zinc-800 px-1 py-0.5 rounded">d="M x1 y1 Q cx cy x2 y2"</code>
                                                        </td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(5)}>
                                                        <td className="p-3 text-zinc-400">arc lift math</td>
                                                        <td className="p-3 text-zinc-400" colSpan={2}>
                                                            <code className="text-zinc-300 bg-zinc-800 px-1 py-0.5 rounded">midY - arcLift</code> (70px – 200px upward curve; guarded by <code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">hypot &ge; 12px</code>)
                                                        </td>
                                                    </tr>
                                                    <tr className={DATA_TABLE_TOKENS.getDesktopRowClass(6, { isLast: true })}>
                                                        <td className="p-3 text-zinc-400">hitbox &amp; tooltips</td>
                                                        <td className="p-3 text-zinc-400" colSpan={2}>
                                                            Transparent <code className="text-zinc-300 bg-zinc-800 px-1 py-0.5 rounded">path.bridge-hit-line</code> (14px). Tooltip hoists <code className="text-primary bg-zinc-800 px-1 py-0.5 rounded">[Rule 26]</code> narrative bridge snippets to top of node hover card.
                                                        </td>
                                                    </tr>
                                                </tbody>
                                            </table>
                                        </ResponsiveTableFrame>
                                    </div>
                                </div>
                            </div>

                            {/* 3. Interaction Architecture Contract */}
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                <div className="flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary">rule</span>
                                    <h4 className="text-base font-medium text-white">Interaction Architecture Contract</h4>
                                </div>
                                <ul className="space-y-2 text-sm text-zinc-400 list-disc pl-5 leading-relaxed">
                                    <li><strong>Neutral Rest State (<code className="text-xs text-primary font-mono">isPassiveSelection = true</code>):</strong> On initial project mount or empty canvas background click, intra-scene links rest at <code>0.30–0.40</code> opacity and cross-scene bridge lines rest at <code>0.35–0.40</code> opacity in neutral gray (<code>#e4e4e7</code>). Programmatic hover and tooltips remain suppressed until explicit node selection or cursor movement.</li>
                                    <li><strong>Active Hover Illumination:</strong> Hovering or selecting any endpoint node triggers a 300ms D3 transition, illuminating directly connected intra-scene links to <code>#F6E468</code> (0.90 opacity) and cross-scene bridge lines to <code>#F6E468</code> (0.95 opacity, 2.0px width) while gently knocking back non-incident links.</li>
                                    <li><strong>Hitbox Decoupling:</strong> Visual SVG paths use <code>pointer-events: none</code> to eliminate cursor flicker over dashed segments. Pointer capture is handled by transparent companion elements (<code className="text-xs font-mono">line.interactive-link</code> at 16px; <code className="text-xs font-mono">path.bridge-hit-line</code> at 14px).</li>
                                    <li><strong>Degenerate Path Protection:</strong> Bridge arc math checks Euclidean distance <code>Math.hypot(dx, dy) &gt;= 12</code>. Sub-pixel or stacked cross-scene node pairs return empty path strings, preventing degenerate D3 arc artifacts.</li>
                                    <li><strong>Duplicate &amp; Scene Dimming Knockback:</strong> Artist-only duplicate dimming drops overlapping artists (Root Artist + Artist) and intra-scene orphaned metadata (keeping shared metadata connected to surviving artists bright), while any intra-scene spoke, cross-scene bridge, or transient yellow metadata arc touching a dimmed node drops uniformly to <code>#e4e4e7</code> at <code>0.05</code> opacity with <code>pointer-events: none</code> hitboxes, zero dead-end lines, and zero D3 physics wake.</li>
                                </ul>
                            </div>
                        </div>
                    </section>

                    <section id="interactive-states">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Interactive States</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene's interface is designed for high-precision musical exploration. Every interaction aims to provide clear feedback without breaking the user's focus on the map.
                            </p>

                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Graph Interaction Logic</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                        <h4 className="text-base font-semibold text-zinc-500 uppercase tracking-widest">Hover (Nodes)</h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong>Scale factor:</strong> 1.1x. Opacity of unrelated nodes drops to 0.2. Immediate connection links increase in stroke width to 3px.
                                        </p>
                                    </div>
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                        <h4 className="text-base font-semibold text-zinc-500 uppercase tracking-widest">Drag (Nodes)</h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong>Forces:</strong> alphaTarget(0.3). Position is fixed (fx, fy) during interaction and released on end unless pinned.
                                        </p>
                                    </div>
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                        <h4 className="text-base font-semibold text-zinc-500 uppercase tracking-widest">Zoom & Pan</h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong>D3 Zoom Behavior:</strong> Extent [0.1, 4]. Smooth transitions (750ms) for center/auto-fit action.
                                        </p>
                                    </div>
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3">
                                        <h4 className="text-base font-semibold text-zinc-500 uppercase tracking-widest">Node Action Overlay</h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong>Positioning:</strong> Dynamically anchors and tracks active node vectors in real-time. Translates and scales seamlessly alongside the node during graph drag, pan, or zoom operations.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-6 pt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Sticky Peek + Action Gateway Model</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4">
                                        <div className="flex items-center gap-2">
                                            <div className="w-2 h-2 rounded-full bg-primary" />
                                            <h4 className="text-base font-semibold text-zinc-200 uppercase tracking-widest">State 1: Sticky Peek</h4>
                                        </div>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong>Trigger:</strong> Click (desktop) or Single Tap (mobile touch viewports) on any Entity or Metadata node.
                                            <br /><br />
                                            <strong>Behavior:</strong> Pins the contextual snippet container with flush full-width alignment across Zone 1, Zone 1.5, and Zone 2 (no right-hand close gutter), wider <code>+36px</code> node ring clearance (<code>DESKTOP_TOOLTIP_NODE_GAP</code>), canvas-aware bounds clamping (clearing the <code>CONNECTIONS</code> header, live top Legend bar bottom, right-hand floating map controls, and bottom panel edge while left-flipping inside <code>CONNECTIONS</code> before <code>DEEP CUTS</code> with a narrow-column viewport fallback and vertical above/below fallback so the snippet never occludes the target node), pan/zoom screen position freeze once pinned (clearing transient unpinned hover previews on drag start, and re-anchoring on panel resize against active glide destination coordinates), single-occurrence case-aware subject highlighting (<code>splitSnippetSubjectHighlight</code>), and yellow connection lines (<code>#F6E468</code> at 0.9 opacity) plus cross-scene arcs. On desktop (<code>320px</code> cards), Artist snippets stay on the <code>text-xs</code> (12px) scale (<code>leading-normal</code> lead DNA and <code>leading-snug</code> connection bullets); on mobile top-drop banners, all readable prose (Zone 1 lead DNA, Zone 2 bullets and fallback, and metadata/genre lines) uses <code>text-[13px]</code> (13px Mobile Compact Reading) while keeping the <code>10px</code> paging rail and Zone 1.5 <code>&lt;SnippetGravityStrip /&gt;</code> unchanged. Both render a pure visual <code>w-11 h-11</code> cached artwork thumbnail beside the lead blurb (omitted on non-artist nodes, missing DNA, <code>not-found</code>, disallowed hosts, and <code>onError</code>), and display a quiet, read-only Zone 1.5 Gravity strip (<code>&lt;SnippetGravityStrip /&gt;</code>, capped at <code>&lt;= 2</code> rows for Bridge Scene artists) directly between the editorial hook and connection bullets. On desktop, clicking an Entity node opens Deep Cuts and locks the floating snippet; that intent-based lock persists across <code>&lt;</code> / <code>&gt;</code> stepping (both open <strong>DEEP CUTS</strong> and collapsed full-wide mode), updating and anchoring beside each stepped node's destination until unlocked via <code>Escape</code>, re-click, empty-canvas click, scene jump, or <code>Fit</code> (while manual dragging/panning preserves the lock, and stepping while unlocked shows yellow spotlight arcs only). <code>Escape</code> and re-click close only the floating snippet while keeping Deep Cuts and <code>#F6E468</code> arcs active; Metadata nodes remain canvas-only spotlights. On mobile, single-tap opens the top-drop banner; Artist and Label banners include a fixed top <code>&lt; ... &gt;</code> paging rail plus horizontal body swipe across visible Artists and Labels (Ordering A + pinned-first parity, centering each stepped node in the open safe band and keeping Connections active while Deep Cuts syncs in the background), paired with an overflow-only Short (<code>~38vh</code>) to Tall (<code>65vh</code>) real bottom drag handle (tap to toggle, drag down to expand, pull up from Short or tap empty canvas to dismiss).
                                        </p>
                                    </div>
                                    <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4">
                                        <div className="flex items-center gap-2">
                                            <div className="w-2 h-2 rounded-full bg-primary" />
                                            <h4 className="text-base font-semibold text-zinc-200 uppercase tracking-widest">State 2: Action Gateway</h4>
                                        </div>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong>Trigger:</strong> Re-click or <code>Escape</code> on a pinned desktop Entity node, Tap 2 on mobile, or Deep Cut pagination selection.
                                            <br /><br />
                                            <strong>Behavior:</strong> Dismisses the floating snippet box to keep the connections canvas unobstructed while retaining the sidebar Deep Cuts panel (housing the <code>Explore</code> compass action and node controls) and keeping all 1st-degree <code>#F6E468</code> yellow connection lines and cross-scene arcs illuminated.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl space-y-4 mt-6">
                                <div className="flex items-center gap-3 text-white font-medium">
                                    <span className="material-symbols-outlined text-primary">arrow_forward</span>
                                    Deep Cut Pagination Bypass (Context-Aware State Control)
                                </div>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    To eliminate visual friction when navigating between multiple artists inside the Deep Cut details carousel:
                                    <br /><br />
                                    When clicking the pagination arrows (<code>&lt;</code> or <code>&gt;</code>) or pagination dot indicators, the selection action passes the <code>forceActionState=true</code> flag. The system bypasses the two-tap Sticky Peek state (State 1) entirely and transitions the graph directly to the Action Gateway (State 2). This immediately hides the floating hover box, draws yellow connection paths, and displays overlay controls, avoiding any obstruction of the canvas while browsing.
                                </p>
                            </div>

                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white mb-4`}>Mobile Gesture Safety</h3>
                                <p className="text-sm text-zinc-400 leading-relaxed mb-8 max-w-3xl">
                                    To protect the active graph state and prevent session loss, Zcene suppresses native browser refresh gestures on mobile and contains swipe navigation within the Deep Cut carousel.
                                </p>
                                
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-4">
                                        <div className="flex items-center gap-3">
                                            <div className="h-2 w-2 rounded-full bg-primary"></div>
                                            <h4 className="text-base font-medium text-zinc-200">Global Layer</h4>
                                        </div>
                                        <div className="bg-zinc-950 p-5 rounded-xl border border-zinc-800 space-y-4">
                                            <div className="grid grid-cols-2 gap-4">
                                                <div>
                                                    <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Target</p>
                                                    <code className="text-xs text-zinc-400 font-mono">body</code>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Constraint</p>
                                                    <code className="text-xs text-zinc-400 font-mono">y: none</code>
                                                </div>
                                            </div>
                                            <p className="text-xs text-zinc-500 leading-relaxed">
                                                Disables the native "pull-to-refresh" mechanism at the root level of the application.
                                            </p>
                                        </div>
                                    </div>

                                    <div className="space-y-4">
                                        <div className="flex items-center gap-3">
                                            <div className="h-2 w-2 rounded-full bg-primary"></div>
                                            <h4 className="text-base font-medium text-zinc-200">Carousel Layer</h4>
                                        </div>
                                        <div className="bg-zinc-950 p-5 rounded-xl border border-zinc-800 space-y-4">
                                            <div className="grid grid-cols-2 gap-4">
                                                <div>
                                                    <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Target</p>
                                                    <code className="text-xs text-zinc-400 font-mono">.carousel</code>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Constraint</p>
                                                    <code className="text-xs text-zinc-400 font-mono">x: none</code>
                                                </div>
                                            </div>
                                            <p className="text-xs text-zinc-500 leading-relaxed">
                                                Suppresses accidental "swipe-to-back" gestures. Horizontal swiping is enabled via <code className="text-[10px] bg-zinc-900 px-1 rounded-xl font-mono">touch-pan-y</code> to maintain vertical bio scrolling.
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="mobile-navigation">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Mobile Navigation Bar</h2>
                        <p className="text-base text-zinc-300 leading-relaxed max-w-3xl mb-12">
                            On mobile viewports, global section switching transitions from desktop sidebars to a floating glassmorphism navigation bar. Anchored at the bottom with safe-area support, it provides native-app tactile interaction across <strong>Roots</strong>, <strong>Connections</strong>, and <strong>Deep Cuts</strong> with live numeric counter badges while allowing full-bleed background content to scroll underneath.
                        </p>

                        <div className="space-y-16 mb-24">
                            {/* Interactive Component Preview */}
                            <div className="p-8 bg-zinc-900/50 rounded-none border border-zinc-800">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Interactive Navigation Bar</h3>
                                <p className="text-sm text-zinc-400 mb-8 max-w-2xl">
                                    Click any tab segment below to test active/inactive state transitions, tactile button depression (<code className="text-primary bg-zinc-950 px-1 py-0.5 rounded">active:scale-95</code>), and status counter badges.
                                </p>

                                <div className="p-12 bg-zinc-950 border border-zinc-800 flex flex-col items-center justify-center min-h-[220px] relative overflow-hidden bg-[url('https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg')] bg-cover bg-center print-preserve-surface">
                                    <div className="absolute inset-0 bg-zinc-900/80 backdrop-blur-sm"></div>
                                    
                                    {/* Mock background bleed indicators */}
                                    <div className="absolute inset-x-8 top-4 flex justify-between items-center opacity-30 text-xs text-zinc-400 select-none pointer-events-none">
                                        <span>← Content bleeds underneath →</span>
                                        <span className="font-mono">z-40 floating elevation</span>
                                    </div>

                                    {/* Floating Nav Preview */}
                                    <div className="relative z-10 w-full max-w-sm">
                                        <nav className="print-keep-semantic flex items-center justify-between gap-1 p-1 bg-zinc-950/95 backdrop-blur-md border border-zinc-700/90 rounded-xl shadow-[0_12px_32px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]">
                                            {(['artists', 'spiderweb', 'details'] as const).map(tab => {
                                                const isActive = demoMobileNavTab === tab;
                                                const label = tab === 'details' ? 'Deep Cuts' : tab === 'artists' ? 'Roots' : 'Connections';
                                                return (
                                                    <button
                                                        key={tab}
                                                        onClick={() => setDemoMobileNavTab(tab)}
                                                        className={`flex-auto min-w-0 flex items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs font-semibold uppercase tracking-wide transition-all duration-200 select-none cursor-pointer active:scale-95 ${
                                                            isActive
                                                                ? 'bg-zinc-800 text-primary shadow-sm border border-zinc-700/70'
                                                                : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                                                        }`}
                                                    >
                                                        <span className="truncate">{label}</span>
                                                        {tab === 'artists' && (
                                                            <ContextualIndicator size="sm" state="action" className="shadow-sm">1</ContextualIndicator>
                                                        )}
                                                        {tab === 'details' && (
                                                            <ContextualIndicator size="sm" state="passive" className="shadow-sm">24</ContextualIndicator>
                                                        )}
                                                    </button>
                                                );
                                            })}
                                        </nav>
                                    </div>
                                </div>

                                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500 font-mono">
                                    <span>Active Segment: <strong className="text-primary">{demoMobileNavTab === 'details' ? 'Deep Cuts' : demoMobileNavTab === 'artists' ? 'Roots' : 'Connections'}</strong></span>
                                    <span>Container: <code>rounded-xl w-[calc(100%-2rem)] max-w-sm</code></span>
                                </div>
                            </div>

                            {/* Specifications & Anatomy Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 space-y-4">
                                    <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest flex items-center gap-2">
                                        <span className="material-symbols-outlined !text-[18px] text-primary">layers</span>
                                        Glassmorphism Container Shell
                                    </h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        The outer shell floats at <code>z-40</code> with symmetric <code>1rem</code> bottom/side margins and safe-area lift, allowing underlying artist content, canvas nodes, and cards to bleed cleanly underneath without washing out active tabs.
                                    </p>
                                    <ul className="space-y-2 text-xs font-mono text-zinc-400 bg-zinc-950 p-4 border border-zinc-800 rounded-lg">
                                        <li><strong className="text-zinc-200">Positioning:</strong> <code className="text-primary">fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2</code></li>
                                        <li><strong className="text-zinc-200">Backdrop:</strong> <code className="text-primary">bg-zinc-950/95 backdrop-blur-md</code></li>
                                        <li><strong className="text-zinc-200">Border:</strong> <code className="text-primary">border border-zinc-700/90 rounded-xl p-1</code></li>
                                        <li><strong className="text-zinc-200">Shadow:</strong> <code className="text-primary">shadow-[0_12px_32px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)]</code></li>
                                    </ul>
                                </div>

                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 space-y-4">
                                    <h4 className="text-sm font-semibold text-zinc-200 uppercase tracking-widest flex items-center gap-2">
                                        <span className="material-symbols-outlined !text-[18px] text-primary">touch_app</span>
                                        Segment States & Tactility
                                    </h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Inner segments use mathematically concentric 8px frames (<code>rounded-lg</code> inside <code>rounded-xl</code> + <code>p-1</code>) with proportional <code>flex-auto</code> tab sizing so <strong>ROOTS</strong>, <strong>CONNECTIONS</strong>, and <strong>DEEP CUTS</strong> (including 2–3 digit counter badges) render untruncated at <code>375px</code>.
                                    </p>
                                    <ul className="space-y-2 text-xs font-mono text-zinc-400 bg-zinc-950 p-4 border border-zinc-800 rounded-lg">
                                        <li><strong className="text-zinc-200">Active State:</strong> <code className="text-primary">bg-zinc-800 text-primary shadow-sm border border-zinc-700/70 rounded-lg</code></li>
                                        <li><strong className="text-zinc-200">Inactive State:</strong> <code className="text-primary">text-zinc-400 hover:text-zinc-200 border border-transparent rounded-lg</code></li>
                                        <li><strong className="text-zinc-200">Touch Scale:</strong> <code className="text-primary">active:scale-95 transition-all duration-200</code></li>
                                        <li><strong className="text-zinc-200">Typography:</strong> <code className="text-primary">text-xs font-semibold uppercase tracking-wide (flex-auto)</code></li>
                                    </ul>
                                </div>
                            </div>

                            {/* Stacking & Clearance Guidelines */}
                            <div className="p-6 bg-primary/5 border border-primary/20 space-y-3">
                                <div className="flex items-center gap-2 text-primary">
                                    <span className="material-symbols-outlined !text-[20px]">architecture</span>
                                    <h4 className="text-xs font-semibold uppercase tracking-wider">Vertical Stacking & Clearance Guidelines</h4>
                                </div>
                                <p className="text-xs text-zinc-300 leading-relaxed">
                                    To eliminate visual collisions and prevent accidental mis-taps on mobile viewports, floating overlay CTAs (such as the primary <strong>Zine</strong> button in the Deep Cuts card view and mobile Zine <strong>Close</strong> button) use <code>size=&quot;toolbar&quot;</code> (<code>h-9</code> / 36px), <code>iconPosition=&quot;left&quot;</code>, and <code>before:inset-[-4px]</code> (44px touch target), positioned at <code>bottom-[calc(env(safe-area-inset-bottom)+5.5rem)]</code>. This guarantees a safe ~26px vertical clearance above the navigation bar. Scrollable card content must provide matching bottom padding (<code>pb-[calc(env(safe-area-inset-bottom)+9.5rem)] md:pb-20</code>) so that all text, actions, and media can scroll completely clear of the floating CTA. On the Connections canvas, the bottom-left Legend filter trigger and bottom-right zoom/recenter stack use <code>bottom-[calc(env(safe-area-inset-bottom)+5rem)]</code> (matching the ROOTS pinned <strong>Create Zcene</strong> footer&apos;s <code>pb-[calc(env(safe-area-inset-bottom)+5rem)] md:pb-3</code> clearance), anchored to the tab bar&apos;s <code>1rem + env(safe-area-inset-bottom)</code> baseline for consistent ~18px clearance across standard and notched mobile viewports, while Search shares the <code>right-4</code> vertical axis with the zoom stack.
                                </p>
                            </div>
                        </div>
                    </section>

                    <section id="onboarding-flow">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Onboarding Flow</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene uses a contextual tooltip system to guide new users through the root-to-graph exploration cycle. Tooltips are designed for high visual urgency to contrast with the dark atmospheric UI.
                            </p>

                            {/* Interactive Step Explorer */}
                            {(() => {
                                const onboardingSteps = [
                                    {
                                        id: 'step1',
                                        number: '01',
                                        title: 'Add Roots',
                                        trigger: 'On Entry',
                                        position: 'bottom',
                                        anchor: 'artistInputRef (Scene 1 Add Artist Input)',
                                        content: 'Type a root artist or pick from your Library to start.',
                                        description: 'Guides the user directly to the Scene 1 root input or Library import to start building a Zcene.'
                                    },
                                    {
                                        id: 'step2',
                                        number: '02',
                                        title: 'Build or Blend',
                                        trigger: 'Post-Root',
                                        position: 'top',
                                        anchor: 'createZceneBtnRef (Create Zcene Button)',
                                        content: 'Build your Zcene now, or add another scene to blend with a Bridge.',
                                        description: 'Appears once a root artist is staged, highlighting the primary CTA and introducing multi-scene Bridge blending without pulsing the button.'
                                    },
                                    {
                                        id: 'step3',
                                        number: '03',
                                        title: 'Explore Map',
                                        trigger: 'Post-Graph',
                                        position: 'bottom (or right-bottom on mobile)',
                                        anchor: 'desktopLegendAreaRef / desktopFilterBtnRef / mobileFilterBtnRef (Legend Ribbon / Compact Filter Icon)',
                                        content: 'Pan and zoom the map, or toggle filters to focus your view.',
                                        description: 'Introduces pan/zoom navigation and node filtering while switching to right-bottom anchoring on compact desktop canvases and mobile filter icons to avoid overlapping the expanded ROOTS sidebar or scene switcher stack.'
                                    },
                                    {
                                        id: 'step5',
                                        number: '04',
                                        title: 'Deep Cuts',
                                        trigger: 'Node Select',
                                        position: 'left (or top on mobile)',
                                        anchor: 'detailsBodyAnchorRef / deepCutTabRef (Deep Cuts Panel / Mobile Deep Cuts Tab)',
                                        content: 'Explore Deep Cuts for bios, Gravity, Selected Works, and audio previews.',
                                        description: 'Points to the Deep Cuts card body on desktop (clearing the top header) and directly above the mobile DEEP CUTS tab (clearing bottom nav and zoom controls).'
                                    },
                                    {
                                        id: 'step6',
                                        number: '05',
                                        title: 'Read the Zine',
                                        trigger: 'Post-Deep Cuts (Zine Visible)',
                                        position: 'top',
                                        anchor: 'zineBtnRef (Floating Zine Button)',
                                        content: 'Open the Zine to read full editorials and customize with photos and notes.',
                                        description: 'Arms strictly as step6: false when Step 04 completes so legacy completed users are never re-triggered. Waits for the floating Zine button to be mounted and settled in-viewport before displaying.'
                                    }
                                ];

                                const step = onboardingSteps.find(s => s.id === selectedOnboardingStep) || onboardingSteps[0];
                                
                                // Map positions to preview arrow styling
                                let arrowClass = '';
                                if (step.position.startsWith('bottom')) {
                                    // Tooltip below the anchor, so arrow is on top pointing up
                                    arrowClass = '-top-3 left-1/2 -translate-x-1/2 border-b-primary';
                                } else if (step.position.startsWith('top')) {
                                    // Tooltip above the anchor, so arrow is on bottom pointing down
                                    arrowClass = '-bottom-3 left-1/2 -translate-x-1/2 border-t-primary';
                                } else if (step.position.startsWith('left')) {
                                    // Tooltip left of the anchor, so arrow is on right pointing right
                                    arrowClass = '-right-3 top-1/2 -translate-y-1/2 border-l-primary';
                                } else if (step.position.startsWith('right')) {
                                    // Tooltip right of the anchor, so arrow is on left pointing left
                                    arrowClass = '-left-3 top-1/2 -translate-y-1/2 border-r-primary';
                                }

                                return (
                                    <div className="bg-zinc-900/30 border border-zinc-800 rounded-2xl p-8 space-y-8 zcene-print-keep">
                                        <div className="flex flex-col lg:flex-row lg:items-center justify-between border-b border-zinc-800 pb-6 gap-4">
                                            <div>
                                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Interactive Flow Showcase</h3>
                                                <p className="text-xs text-zinc-400 mt-1">Select one of the 5 active V50.0 onboarding steps below to inspect its specifications and live rendering.</p>
                                            </div>
                                            <div className="flex flex-wrap gap-2">
                                                {onboardingSteps.map((s) => (
                                                    <button
                                                        key={s.id}
                                                        onClick={() => setSelectedOnboardingStep(s.id)}
                                                        className={`px-4 py-2 rounded-xl text-xs font-mono transition-all border ${
                                                            step.id === s.id
                                                                ? 'bg-primary text-brand-black border-primary font-medium'
                                                                : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                                                        }`}
                                                    >
                                                        Step {s.number}: {s.title}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
                                            {/* Visual Mockup Container (7 cols) */}
                                            <div className="lg:col-span-7 bg-zinc-950 rounded-xl border border-zinc-800 p-8 min-h-[260px] flex items-center justify-center relative overflow-hidden print-preserve-surface">
                                                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(246,228,104,0.03),transparent_60%)]"></div>
                                                <div className="relative w-72 bg-primary text-brand-black p-4 rounded-xl z-10 transition-all duration-300">
                                                    <div className="text-sm font-medium leading-relaxed">
                                                        {step.content}
                                                    </div>
                                                    <div className="absolute -top-2 -right-2 w-6 h-6 flex items-center justify-center rounded-xl bg-zinc-800 text-white border border-zinc-700">
                                                        <span className="material-symbols-outlined !text-[14px]">close</span>
                                                    </div>
                                                    <div className={`absolute w-0 h-0 border-[6px] border-transparent ${arrowClass}`}></div>
                                                </div>
                                            </div>

                                            {/* Spec Sheet Container (5 cols) */}
                                            <div className="lg:col-span-5 flex flex-col justify-between bg-zinc-900/50 border border-zinc-800 rounded-xl p-6 space-y-6">
                                                <div className="space-y-4">
                                                    <div className="flex items-center gap-3">
                                                        <span className="text-2xl font-mono text-primary font-bold">{step.number}</span>
                                                        <h4 className="text-xl font-medium text-white">{step.title}</h4>
                                                    </div>

                                                    <div className="grid grid-cols-1 gap-4 text-sm border-t border-zinc-800 pt-4">
                                                        <div>
                                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Step Identifier</span>
                                                            <code className="text-xs text-primary font-mono bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800 inline-block mt-1">{step.id}</code>
                                                        </div>
                                                        <div>
                                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Trigger State / Event</span>
                                                            <span className="text-zinc-300 font-medium inline-block mt-1">{step.trigger}</span>
                                                        </div>
                                                        <div>
                                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Standard UI Anchor Ref</span>
                                                            <code className="text-xs text-zinc-400 font-mono bg-zinc-950 px-2 py-0.5 rounded border border-zinc-800 inline-block mt-1 w-fit truncate max-w-full">{step.anchor}</code>
                                                        </div>
                                                        <div>
                                                            <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Default Canvas Position</span>
                                                            <span className="text-zinc-300 capitalize inline-block mt-1">{step.position}</span>
                                                        </div>
                                                    </div>
                                                </div>

                                                <div className="space-y-1 pt-4 border-t border-zinc-800/50">
                                                    <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">Behavioral Spec</span>
                                                    <p className="text-sm text-zinc-400 leading-relaxed">{step.description}</p>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })()}

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>System Specs</h3>
                                    <div className="space-y-4">
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Color & Depth</h4>
                                            <p className="text-sm text-zinc-400">Uses <strong>bg-primary</strong> (#F6E468) for the body and <strong>z-[80]</strong> to clear panels, mobile navigation, and graph snippets while staying below autocomplete lists (<strong>z-[90]</strong>), Header menus (<strong>z-[100]</strong>), modals (<strong>z-[110]+</strong>), and Zine View (<strong>z-[1000]</strong>).</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Portal Rendering</h4>
                                            <p className="text-sm text-zinc-400">Rendered via <strong>React Portal</strong> to the document body, preventing overflow clipping from sidebar containers.</p>
                                        </div>
                                        <div className="space-y-1">
                                            <h4 className="text-sm font-semibold text-zinc-500 uppercase tracking-widest">Persistence</h4>
                                            <p className="text-sm text-zinc-400">Progress is synced to Firestore via <strong>onboardingProgress</strong> (legacy-safe keys: <strong>step1</strong>, <strong>step2</strong>, <strong>step3</strong>, <strong>step5</strong>, <strong>step6</strong>). Completing Step 04 arms <strong>step6: false</strong> so existing completed users (<strong>step6 === undefined</strong>) are never re-triggered.</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Static Step Overview</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        {[
                                            { step: "01", title: "Add Roots", trigger: "On Entry" },
                                            { step: "02", title: "Build or Blend", trigger: "Post-Root" },
                                            { step: "03", title: "Explore Map", trigger: "Post-Graph" },
                                            { step: "04", title: "Deep Cuts", trigger: "Node Select" },
                                            { step: "05", title: "Read the Zine", trigger: "Zine Visible" }
                                        ].map(s => (
                                            <div key={s.step} className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-xl flex items-center justify-between zcene-print-keep">
                                                <div>
                                                    <div className="text-primary font-mono text-[10px] mb-0.5">{s.step}</div>
                                                    <div className="text-white text-sm font-medium">{s.title}</div>
                                                </div>
                                                <Pill tone="neutral" variant="outlined" size="xs">{s.trigger}</Pill>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="taste-compatibility">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Gravity &amp; Markers</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Deep Cuts and Zine pair two deterministic, zero-cost discovery lenses: <strong>Gravity</strong> (slimline 5-dot <code>Lineage</code> and <code>Sound</code> meters mounted in-flow above album artwork) and <strong>Markers</strong> (an organic hand-drawn ink annotation layer directly on metadata, pull-quotes, bios, <code>MEMBERS</code>, and Zine essays), plus native board-level <strong>Shared Members</strong> discovery inside <code>MEMBERS</code>.
                            </p>

                            {/* Part A: Gravity (Lineage + Sound) */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Gravity Meter Architecture (V49.0)</h4>
                                    <ul className="space-y-4 text-sm text-zinc-400">
                                        <li>
                                            <span className="text-white font-semibold block">In-Flow Placement &amp; Visual Grammar</span>
                                            Mounted in-flow above the album cover inside both Deep Cuts and Zine (never pinned into the sticky Deep Cuts action header). Uses a container-responsive 1-to-2 column grid (aligned dot columns via fixed mono labels below 350px, 50/50 split at 350px+) with 8px mono labels, restrained 6px neutral white 5-dot meters (<code className="text-xs font-mono text-zinc-300">&lt;GravityDots /&gt;</code>), concise 10px tier labels, and zero raw percentages, orbital rings, or bottom divider hairlines. All three Gravity surfaces (hover snippet, right-aligned single-root plain label, and multi-root switcher) share a monochrome white Utility Pill active state (<code className="text-xs font-mono text-zinc-200">bg-zinc-800 border-zinc-500 text-white</code>) so active root buttons never compete with primary yellow or the floating white Zine CTA.
                                        </li>
                                        <li>
                                            <span className="text-white font-semibold block">Dual Signals: Lineage &amp; Sound</span>
                                            <strong>Lineage</strong> runs max-product Dijkstra strictly over <code>artist &harr; artist</code> edges (hop decay <code>0.78</code>, <code>identity</code> 0-hop <code>1.0</code>, <code>sonic_lineage * 0.80</code>) from <em>Inner Circle</em> (5/5) to <em>Far Edge</em> (1/5). <strong>Sound</strong> computes normalized RMS distance across 6 calibrated <code>1..10</code> <code>sonicDna</code> axes (<code>aggression</code>, <code>atmosphere</code>, <code>melody</code>, <code>experimentation</code>, <code>electronic</code>, <code>drive</code>) from <em>Sonic Twin</em> (5/5, <code>rmsDiff &lt;= 1.10</code>) through <em>Close DNA</em>, <em>Shared Pulse</em>, and <em>Distant Echo</em> to <em>Sonic Contrast</em> (1/5), hiding gracefully if <code>sonicDna</code> is unavailable (e.g. unhydrated states).
                                        </li>
                                        <li>
                                            <span className="text-white font-semibold block">Multi-Root Scaling (1 to 25 Roots) &amp; Print Parity</span>
                                            Single-root Zcenes render a quiet 10px static root name (matching multi-root pill typography without a button border) and hide automatically on the sole root&apos;s own card. Multi-root Zcenes (up to 5 scenes x 5 roots = 25 max) surface up to 2 square-rounded (<code>rounded-md</code>) root toggle buttons plus a <code>document.body</code>-portaled <code>+N</code> overflow popover sized dynamically to fit its longest artist label (<code>w-max min-w-[120px] max-w-[min(240px,calc(100vw-24px))]</code>, right-aligned to the <code>+N</code> trigger and clamped within 12px viewport bounds, listing only the hidden overflow roots matching <code>+N</code> 1:1 as clean dot-free full-width artist items matching the inline buttons above, zero clipping inside scrollable panels; selecting an overflow root promotes it to slot 1 and shifts the previous slot-1 root to slot 2), persisting per-artist comparison root overrides (<code>gravityRootOverrides</code>) with live bidirectional Zine and Deep Cuts sync (deleting the override key when reset to default, preserved across shares and 0T clones, and pruned on Edit/Fork). Zine <code>@media print</code> swaps interactive buttons for a clean static <code>&lt;Root&gt;</code> label, preserves the static full-size editorial header while hiding the floating sticky pill overlay, hides audio preview overlays, and locks uniform charcoal dots via <code>.zine-print-gravity-dot*</code>.
                                        </li>
                                        <li>
                                            <span className="text-white font-semibold block">Map Snippet Zone 1.5</span>
                                            Desktop <code>320px</code> tooltips and mobile top-drop banners display a quiet, read-only <code>&lt;SnippetGravityStrip /&gt;</code> between the editorial hook and connection bullets across all artist nodes (including Root Artists on multi-root boards, excluding self, capped at <code>&lt;= 2</code> rows): active/own scene root(s) appear first, with any remaining slot filled by the strongest cross-scene root (ranked by Lineage, then Sound, then scene order). Each row sits strictly on one single line with no <code>vs.</code> prefix, a truncated root label on the left (<code>min-w-0 flex-1 truncate</code>), and right-aligned fixed-width <code>LINEAGE</code> and <code>SOUND</code> 5-dot columns (<code>w-[90px]</code> and <code>w-[78px]</code>) that stay vertically aligned across rows. In Deep Cuts (omitted in Zine View and PDF print), a subtle <code>14px</code> portaled <code>&lt;InfoTooltip placement=&quot;bottom&quot; /&gt;</code> next to <code>GRAVITY</code> explains Lineage and Sound in plain English on hover, focus, or tap.
                                        </li>
                                        <li>
                                            <span className="text-white font-semibold block">Zine Gravity Sorting (Lineage &amp; Sound)</span>
                                            <code>&lt;ZineViewMenu /&gt;</code> adds conditional <code>Lineage (Closest)</code> and <code>Sound (Closest)</code> options under <code>SORT ORDER</code> (both desktop popover and mobile <code>z-[10050]</code> sheet). Sorting evaluates each artist&apos;s currently displayed Gravity score via the shared <code>resolveDisplayedCardGravity</code> helper (honoring per-card <code>gravityRootOverrides</code> so rendered dots flow cleanly <code>5 &rarr; 4 &rarr; 3 &rarr; 2 &rarr; 1</code>), breaks ties using continuous strength or similarity, the secondary Gravity metric, then A–Z. Pinned cards remain locked at the top in exact <code>1, 2, 3...</code> pin order. Unscored or unhydrated artists settle below scored artists, followed by single-root Root Artists (hidden Gravity), then Labels. Options hide automatically (and reset to <code>Default</code>) when <code>Type: Labels</code> is selected or when no matching Gravity scores exist.
                                        </li>
                                    </ul>
                                </div>

                                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-5 print-preserve-surface">
                                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Live Gravity Reference Specimen</h4>
                                    <div className="@container rounded-xl bg-zinc-900/90 border border-zinc-800 p-4 space-y-2">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-zinc-500">Gravity</span>
                                            <div className="flex items-center gap-1">
                                                <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-800 text-white border border-zinc-500">
                                                    Jimmy Eat World
                                                </span>
                                                <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-900 text-zinc-400 border border-zinc-800">
                                                    Jawbreaker
                                                </span>
                                                <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-900 text-zinc-400 border border-zinc-800">
                                                    +3 &#9662;
                                                </span>
                                            </div>
                                        </div>
                                        <div className="grid grid-cols-1 @[350px]:grid-cols-2 gap-x-3 gap-y-1.5 w-full min-w-0">
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px] w-[46px] @[350px]:w-auto shrink-0 whitespace-nowrap">Lineage</span>
                                                <GravityDots dots={5} tone="lineage" kind="Lineage" label="Inner Circle" size="sm" />
                                                <span className="text-[10px] font-medium leading-snug text-zinc-300 whitespace-nowrap truncate">Inner Circle</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px] w-[46px] @[350px]:w-auto shrink-0 whitespace-nowrap">Sound</span>
                                                <GravityDots dots={4} tone="sound" kind="Sound" label="Close DNA" size="sm" />
                                                <span className="text-[10px] font-medium leading-snug text-zinc-300 whitespace-nowrap truncate">Close DNA</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="pt-3 border-t border-zinc-800/80 space-y-2">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Map Snippet Zone 1.5 (Read-Only)</p>
                                        <div
                                            data-testid="design-system-snippet-gravity-specimen"
                                            className="w-full max-w-[320px] rounded-lg bg-zinc-900/70 border border-zinc-800/80 px-3.5 py-2"
                                        >
                                            <SnippetGravityStrip
                                                rows={[
                                                    {
                                                        rootCanonicalId: 'ludwig-van-beethoven-de',
                                                        rootName: 'Ludwig van Beethoven',
                                                        lineageDots: 1,
                                                        lineageLabel: 'Far Edge',
                                                        lineageStrength: 0.25,
                                                        soundDots: 2,
                                                        soundLabel: 'Distant Echo',
                                                        soundSimilarity: 0.35,
                                                    },
                                                    {
                                                        rootCanonicalId: 'madball-us',
                                                        rootName: 'Madball',
                                                        lineageDots: 1,
                                                        lineageLabel: 'Far Edge',
                                                        lineageStrength: 0.25,
                                                        soundDots: 1,
                                                        soundLabel: 'Sonic Contrast',
                                                        soundSimilarity: 0.15,
                                                    },
                                                ]}
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Part B: Organic On-Ink Markers & Native Shared Members */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-xs font-semibold text-primary uppercase tracking-widest">Organic Ink Layer &amp; Keywords (v50.9)</h4>
                                    <ul className="space-y-4 text-sm text-zinc-400">
                                        <li>
                                            <span className="text-white font-semibold block">Zero Bar Clutter, Pure Ink Directly on Text</span>
                                            Deep Cut cards omit the legacy 5-bar meter and render active Markers directly on the page: hand-drawn <code>&lt;MarkerLoop /&gt;</code> circles on matching Artist and Record Label metadata (<code>LABEL</code> with label-family matching, <code>GENRE</code>, <code>STYLE</code>, <code>ORIGIN</code> with country alias matching, and <code>FOUNDED</code> mapped from <code>ERA</code>) plus <code>&lt;MarkerUnderline /&gt;</code> strokes across pull-quotes, bios, <code>MEMBERS</code> (keyword-only), and Zine essays. Text remains neutral <code>text-zinc-200</code>.
                                        </li>
                                        <li>
                                            <span className="text-white font-semibold block">Direct-on-Ink Tap-to-Inspect &amp; Mobile-Safe Solo Focus</span>
                                            Tapping a single-marker loop or underline immediately solos that Marker across the active card or entire Zine (hiding all other active strokes with <code>opacity: 0</code> and <code>pointer-events: none</code>) and opens a compact portaled <code>MarkerInkPopover</code>. Single and overlapping taps share the exact same headerless row anatomy (color dot, name, and an inline <code>close</code> button on the currently soloed row to restore all markers; selecting a row promotes a 3rd+ Marker into view). Dismissal uses a tap-verified gesture handler (ignoring drags over <code>8px</code> and <code>pointercancel</code>) so mobile touch scrolling never drops solo focus.
                                        </li>
                                        <li>
                                            <span className="text-white font-semibold block">Open-Ended Keywords Field (0/200)</span>
                                            The Markers dialog adds a comma-separated <code>Keywords</code> field beneath <code>Era</code> (left blank on Deep Cut quick-add, up to 12 unique terms per Marker, standalone keyword-only Markers supported). Each keyword gets its own first-occurrence-per-section budget. <code>MyTasteDialog</code> stays the single enable/disable source of truth, and Zine PDF export includes an automatic <code>hidden print:flex</code> 1-line legend with white-paper <code>--marker-ink-print</code> ink.
                                        </li>
                                    </ul>
                                </div>

                                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-6 print-preserve-surface">
                                    <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Native Shared Members (Vertical Liner-Notes Roster)</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Shared musicians are detected automatically at board level inside <code>MEMBERS</code> (works even with zero Markers active, reusing canonical <code>memberSlugs</code>, anti-homonym multi-token guards, and the 55-year era guard). Every musician uses uniform typography in natural lineup order.
                                    </p>
                                    <div className="pt-2 border-t border-zinc-800/80 space-y-3">
                                        <h5 className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Live MEMBERS Specimen</h5>
                                        <ul className="space-y-2">
                                            <li>
                                                <div className="text-sm leading-snug">
                                                    <span className="text-zinc-200">Thom Yorke</span>
                                                    <span className="text-zinc-500"> (Vocals, Guitar, Bass, Keyboards)</span>
                                                </div>
                                                <p className="mt-0.5 text-xs text-zinc-500 leading-snug">
                                                    Also in <span className="text-primary">Radiohead</span>, <span className="text-primary">Atoms for Peace</span>
                                                </p>
                                            </li>
                                            <li>
                                                <div className="text-sm leading-snug">
                                                    <span className="text-zinc-200">Jonny Greenwood</span>
                                                    <span className="text-zinc-500"> (Guitar, Bass, Keyboards)</span>
                                                </div>
                                                <p className="mt-0.5 text-xs text-zinc-500 leading-snug">
                                                    Also in <span className="text-primary">Radiohead</span>
                                                </p>
                                            </li>
                                            <li>
                                                <div className="text-sm leading-snug">
                                                    <span className="text-zinc-200">Tom Skinner</span>
                                                    <span className="text-zinc-500"> (Drums, Percussion)</span>
                                                </div>
                                            </li>
                                        </ul>
                                        <p className="text-[11px] text-zinc-500">
                                            Direct gold links match Instant Q&amp;A and jump straight to the artist card (clearing blocking Zine filters and printing cleanly with zero separate print markup). Lineups over 6 members collapse via <code>Show N more</code> (auto-expanded in print).
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Part C: Tactile Editorial Annotations (Interactive Ink Lab) */}
                            <MarkerInkLabDemo />
                        </div>
                    </section>

                    <section id="telemetry-blocks">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Telemetry Blocks</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Telemetry Blocks are high-fidelity layout components designed to monitor curator and system telemetry. By separating presentational UI components from live side-effects (such as database listeners), these elements are automatically and natively rendered inside this Style Guide using static mock data, achieving a true <strong>Living Document</strong> synchronization.
                            </p>

                            {/* Admin View Toggle */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Segmented Admin Toggle</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    An interactive segmented toggle control used to switch views. Features concentric border radiuses matching <code>RADIUS_TOKENS.toggle</code> and <code>RADIUS_TOKENS.button</code>, and snappy spring active badge animations.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="p-8 bg-zinc-900/40 border border-zinc-800 rounded-xl flex flex-col items-center justify-center min-h-[160px] gap-4">
                                        <AdminViewToggle value={demoAdminToggle} onChange={setDemoAdminToggle} />
                                        <p className="text-xs text-zinc-500 font-mono">Current state: {demoAdminToggle ? 'Preview (True)' : 'Admin (False)'}</p>
                                    </div>
                                    <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl space-y-4 text-xs text-zinc-500 leading-relaxed">
                                        <h4 className="font-semibold text-zinc-400 uppercase tracking-widest">Specifications</h4>
                                        <ul className="list-disc list-outside pl-4 space-y-2">
                                            <li><strong>Concentric Radius:</strong> Outer container radius is 12px (<code>rounded-xl</code>) and inner button radius is 8px (<code>rounded-lg</code>).</li>
                                            <li><strong>Animation:</strong> Spring-based badge transition (<code>stiffness: 480</code>, <code>damping: 38</code>).</li>
                                            <li><strong>Interactive Preview:</strong> Click the buttons in the panel on the left to test live physics and transitions.</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            {/* Hover-Tooltip KPI Cards */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Hover-Tooltip KPI Cards</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    Executive P&amp;L summary cards illustrating earned token revenue, real Gemini API expenditure, gross margin, and cache hit efficiency with hover-activated micro-explanation tooltips.
                                </p>
                                <div className="space-y-6">
                                    <div className="p-8 bg-zinc-900 border border-zinc-850 print-preserve-surface print-allow-break">
                                        <TelemetryOverviewCards
                                            aggregateMetrics={{
                                                customerTokensSpent: 65,
                                                customerEarnedGbp: 6.50,
                                                customerEarnedUsd: 8.45,
                                                customerGrossPurchasedTokens: 100,
                                                customerGrossPurchasedGbp: 10.00,
                                                customerGrossPurchasedUsd: 13.00,
                                                customerUnspentFloatTokens: 35,
                                                customerUnspentFloatGbp: 3.50,
                                                customerUnspentFloatUsd: 4.55,
                                                totalPlatformAiCostUsd: 1.4776,
                                                totalPlatformAiCostGbp: 1.14,
                                                customerAiCostUsd: 1.1816,
                                                adminAiCostUsd: 0.2931,
                                                jitAiCostUsd: 0.0029,
                                                customerNetProfitUsd: 7.2684,
                                                customerGrossMarginPct: 86.0,
                                                platformNetProfitUsd: 6.9724,
                                                platformNetMarginPct: 82.5,
                                                avgColdCurationCostUsd: 0.29,
                                                coldCurationCount: 5,
                                                avgColdSceneCostUsd: 0.29,
                                                coldSceneCount: 5,
                                                avgColdExpectedTokens: 5,
                                                totalCurations: 13,
                                                directHitCurations: 7,
                                                directHitRatePct: 53.8,
                                                estimatedDirectHitSavingsUsd: 2.03
                                            }}
                                            isNormalUserView={false}
                                        />
                                    </div>
                                    <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-500 leading-relaxed">
                                        <h4 className="font-semibold text-zinc-400 uppercase tracking-widest">Specifications</h4>
                                        <p className="mt-2">
                                            Cards render softened structural frames (rounded-2xl via <code>RADIUS_TOKENS.frame</code>) and utilize viewport-clamped <code>&lt;InfoTooltip align=&quot;right&quot; /&gt;</code> triggers (with <code>group-focus-within</code> tap support and automatic <code>16px</code> left/right gutter clamping via <code>getBoundingClientRect()</code> on hover/focus/click) anchored top-right on 375px mobile KPI cards and Admin section headers, and inline on desktop.
                                        </p>
                                    </div>
                                </div>
                            </div>

                            {/* Collapsible Ledger Table */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Collapsible Ledger Table</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    High-density tabular layout presenting author-centric P&amp;L metrics. Click rows to test the expanding drawer sub-grids containing curation actions, top artist discoveries, unified token &amp; curation receipts, and Deep Web Q&amp;A logs.
                                </p>
                                <div className="space-y-6">
                                    <DiscoveryLedgerTable
                                        isLoading={false}
                                        filteredLedger={[
                                            {
                                                email: 'curator.alpha@zcene.online',
                                                projectsCount: 8,
                                                actionTriggers: { createCount: 8, updateCount: 24 },
                                                artistSearches: {
                                                    globalCount: 32,
                                                    topSearches: [
                                                        { artistName: 'Sunny Day Real Estate', count: 12 },
                                                        { artistName: 'Mineral', count: 8 },
                                                        { artistName: 'The Promise Ring', count: 7 },
                                                        { artistName: 'Texas Is the Reason', count: 5 }
                                                    ]
                                                },
                                                cacheEfficiency: { liveQueries: 10, cacheHits: 22 },
                                                deepCutsOpened: 15,
                                                onboardingProgress: { step1: true, step2: true, step3: true, step4: true, step5: true, step6: true },
                                                exactCost: 0.87,
                                                hasExactCost: true,
                                                tokenBalance: 60,
                                                lifetimeTokensPurchased: 100,
                                                lifetimeTokensSpent: 40,
                                                projects: []
                                            },
                                            {
                                                email: 'explorer.beta@zcene.online',
                                                projectsCount: 4,
                                                actionTriggers: { createCount: 4, updateCount: 12 },
                                                artistSearches: {
                                                    globalCount: 16,
                                                    topSearches: [
                                                        { artistName: 'American Football', count: 6 },
                                                        { artistName: 'Cap\'n Jazz', count: 4 },
                                                        { artistName: 'Braid', count: 4 },
                                                        { artistName: 'Joan of Arc', count: 2 }
                                                    ]
                                                },
                                                cacheEfficiency: { liveQueries: 8, cacheHits: 8 },
                                                deepCutsOpened: 5,
                                                onboardingProgress: { step1: true, step2: true, step3: true, step4: false, step5: false, step6: false },
                                                exactCost: 0.29,
                                                hasExactCost: true,
                                                tokenBalance: 30,
                                                lifetimeTokensPurchased: 50,
                                                lifetimeTokensSpent: 20,
                                                projects: []
                                            }
                                        ]}
                                        expandedRow={demoExpandedRow}
                                        toggleRow={(email) => setDemoExpandedRow(prev => prev === email ? null : email)}
                                    />
                                </div>
                            </div>

                            {/* Compact Wallet Summary Strip */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Compact Wallet Summary Strip</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    Standard User Discovery Ledger wallet summary designed to keep tabs and receipts above the fold. Replaces lifetime-ratio progress bars and duplicate tier buttons with one balance readout, a single runway line (shifting to amber below 10T; neutral bypass copy for Admin personal view), one Primary White <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">+ Top Up</code> CTA (hidden in read-only Admin inspection), and a flat 4-stat inline footer row.
                                </p>
                                <div className="space-y-4">
                                    <div className="bg-zinc-900/40 border border-zinc-800 p-4 sm:p-5 space-y-3.5 rounded-2xl max-w-3xl">
                                        <div className="flex items-center justify-between gap-4">
                                            <div className="min-w-0 space-y-1">
                                                <div className="flex items-baseline gap-2.5">
                                                    <span className="text-3xl sm:text-4xl font-bold font-mono text-primary leading-none">49</span>
                                                    <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">Tokens</span>
                                                </div>
                                                <p className="text-xs text-zinc-400">~9 Single-Root Zcenes</p>
                                            </div>
                                            <span className="h-9 px-4 sm:px-5 bg-white text-brand-black rounded-xl font-medium text-sm inline-flex items-center justify-center whitespace-nowrap shrink-0">
                                                + Top Up
                                            </span>
                                        </div>
                                        <div className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-baseline sm:gap-x-8 sm:gap-y-2 pt-3 border-t border-zinc-800/80">
                                            <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">Zcenes Curated</span>
                                                <span className="text-sm font-bold font-mono text-white block sm:inline mt-0.5 sm:mt-0">63</span>
                                            </div>
                                            <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">Lifetime Purchased</span>
                                                <span className="text-sm font-bold font-mono text-emerald-300 block sm:inline mt-0.5 sm:mt-0">500 T</span>
                                            </div>
                                            <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">Lifetime Spent</span>
                                                <span className="text-sm font-bold font-mono text-zinc-200 block sm:inline mt-0.5 sm:mt-0">461 T</span>
                                            </div>
                                            <div className="min-w-0 sm:flex sm:items-baseline sm:gap-2">
                                                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 block sm:inline">Walkthrough</span>
                                                <span className="text-sm font-bold font-mono text-emerald-300 block sm:inline mt-0.5 sm:mt-0">5/5 Complete</span>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Responsive Ledger Mobile Card Anatomy */}
                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Responsive Ledger Mobile Card Anatomy</h3>
                                <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
                                    Both <strong>Token Activity</strong> (paginated at 10 rows) and <strong>Stack Archive</strong> (paginated at 20 rows), along with all Admin Control Room ledgers, share the unified <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">useCompactTable(isSmallScreen)</code> (&lt; 1024px) switch and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 font-mono">&lt;ResponsiveTableFrame mode=&quot;mobile&quot; /&gt;</code> connected dark frame with zebra-alternating rows and zero duplicate desktop table DOM nodes.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-3xl items-start">
                                    {/* Token Activity Connected Solid-Dark Frame Specimen */}
                                    <ResponsiveTableFrame mode="mobile">
                                        <div className={`p-4 space-y-2.5 ${DATA_TABLE_TOKENS.getStackedRowClass(0, 2)}`}>
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <div className="flex items-center gap-2 flex-wrap">
                                                        <Pill tone="success" variant="outlined" size="xs" className="shrink-0">ACTIVE</Pill>
                                                        <span className={`${DATA_TABLE_TOKENS.primaryTitle} leading-snug`}>Madball &amp; Radiohead</span>
                                                    </div>
                                                    <span className={`block ${DATA_TABLE_TOKENS.subtitle} mt-0.5`}>9T remaining after 1T lookup</span>
                                                </div>
                                                <span className="text-sm font-mono tabular-nums font-bold text-zinc-200 whitespace-nowrap shrink-0">-9 T</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <Pill tone="primary" variant="outlined" size="sm" className="shrink-0">Zcene Curation</Pill>
                                                <Pill tone="neutral" variant="outlined" size="sm" className="shrink-0">Multi-Root Zcene</Pill>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                <span>25 Nov 2026, 22:21</span>
                                                <span className="whitespace-nowrap shrink-0">Bal: 59 T</span>
                                            </div>
                                        </div>
                                        <div className={`p-4 space-y-2.5 ${DATA_TABLE_TOKENS.getStackedRowClass(1, 2)}`}>
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0 flex-1">
                                                    <span className={`${DATA_TABLE_TOKENS.primaryTitle} leading-snug block`}>Top-Up Pack (100 Tokens)</span>
                                                </div>
                                                <span className="text-sm font-mono tabular-nums font-bold text-emerald-400 whitespace-nowrap shrink-0">+100 T</span>
                                            </div>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                <Pill tone="success" variant="outlined" size="sm" className="shrink-0">Top-Up</Pill>
                                            </div>
                                            <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                <span>25 Nov 2026, 11:26</span>
                                                <span className="whitespace-nowrap shrink-0">Bal: 149 T</span>
                                            </div>
                                        </div>
                                    </ResponsiveTableFrame>

                                    {/* Stack Archive Connected Solid-Dark Frame Specimen */}
                                    <ResponsiveTableFrame mode="mobile">
                                        <div className={`p-4 space-y-3 ${DATA_TABLE_TOKENS.getStackedRowClass(0, 2)}`}>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className={DATA_TABLE_TOKENS.primaryTitle}>Restraining Order</span>
                                                    <Pill tone="neutral" variant="soft" size="xs">ARTIST</Pill>
                                                </div>
                                                <p className="text-xs text-zinc-400 mt-1">via Spaced</p>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                <div>
                                                    <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Saved</span>
                                                    <span>29 Oct 2026, 10:43</span>
                                                </div>
                                                <div>
                                                    <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Archived</span>
                                                    <span>25 Nov 2026, 22:15</span>
                                                </div>
                                            </div>
                                        </div>
                                        <div className={`p-4 space-y-3 ${DATA_TABLE_TOKENS.getStackedRowClass(1, 2)}`}>
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className={DATA_TABLE_TOKENS.primaryTitle}>Dischord Records</span>
                                                    <Pill tone="neutral" variant="soft" size="xs">LABEL</Pill>
                                                </div>
                                                <p className="text-xs text-zinc-400 mt-1">via Fugazi</p>
                                            </div>
                                            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-zinc-800/60 text-[11px] font-mono tabular-nums text-zinc-400">
                                                <div>
                                                    <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Saved</span>
                                                    <span>18 Oct 2026, 14:12</span>
                                                </div>
                                                <div>
                                                    <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans">Archived</span>
                                                    <span>24 Nov 2026, 09:05</span>
                                                </div>
                                            </div>
                                        </div>
                                    </ResponsiveTableFrame>
                                </div>
                                <div className="p-6 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-500 leading-relaxed max-w-3xl">
                                    <h4 className="font-semibold text-zinc-400 uppercase tracking-widest">Specifications</h4>
                                    <ul className="list-disc list-outside pl-4 space-y-1.5 mt-2">
                                        <li><strong>Unified Connected Frame (<code className="text-zinc-300">DataTable.tsx</code>):</strong> <code className="text-zinc-300">w-full rounded-2xl border border-zinc-800 bg-zinc-900</code> (<code className="text-zinc-300">rounded-xl</code> for nested drawer tables) with connected alternating <code className="text-zinc-300">bg-zinc-900</code> / <code className="text-zinc-300">bg-zinc-950/40</code> rows, <code className="text-zinc-300">border-t border-zinc-800/50</code> hairlines, and exact <code className="text-zinc-300">15px</code> (<code className="text-zinc-300">11px</code> nested) first/last corner radii.</li>
                                        <li><strong>Zero Duplicate Nodes (&lt; 1024px):</strong> Conditional rendering via <code className="text-zinc-300">useCompactTable(isSmallScreen) ? &lt;StackedRows /&gt; : &lt;DesktopTable /&gt;</code> guarantees only one branch mounts per viewport across all 9 tables: Project Lists (<strong>Crates</strong>, <strong>Trash</strong>), Standard User ledgers (<strong>Token Activity</strong>, <strong>Stack Archive</strong>), and Admin Control Room ledgers (<strong>Author P&amp;L</strong> with recessed <code className="text-zinc-300">bg-zinc-950/90</code> accordion drawers, nested <strong>Author Receipts</strong> &amp; <strong>Deep Web Q&amp;A Query Log</strong>, <strong>JIT Auto-Healing</strong>, and <strong>Failed &amp; Auto-Refunded Curations</strong>).</li>
                                        <li><strong>Progressive Pagination:</strong> Activity and Admin operational logs paginate at <code className="text-zinc-300">10</code> rows (<code className="text-zinc-300">20</code> rows for Stack Archive) with incremental <code className="text-zinc-300">Show more (N remaining)</code> expansion outside the table frame.</li>
                                        <li><strong>Support Strip Placement:</strong> Billing dispute support (<code className="text-zinc-300">support@zcene.online</code>) sits quietly below the Token Activity list and Show More control rather than inside the top Wallet Hero.</li>
                                    </ul>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="viewports">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Viewports</h2>
                        <div className="space-y-12">
                            <p className="text-base text-zinc-400 leading-relaxed max-w-3xl">
                                Zcene employs a multi-state viewport strategy to balance immersion with high-density informational analysis.
                            </p>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Desktop (lg+)</h3>
                                    <div className="p-4 bg-zinc-950 rounded-xl border border-zinc-800 aspect-video relative flex gap-4">
                                        <div className="w-1/4 h-full bg-zinc-900 border border-zinc-800 rounded-xl flex items-center justify-center text-[10px] text-zinc-500 font-medium uppercase tracking-widest">Roots</div>
                                        <div className="flex-grow h-full bg-zinc-900 border border-zinc-800 rounded-xl flex items-center justify-center text-[10px] text-zinc-400 font-medium uppercase tracking-widest">
                                            Connections
                                        </div>
                                        <div className="w-1/4 h-full bg-zinc-900 border border-zinc-800 rounded-xl flex items-center justify-center text-[10px] text-zinc-500 font-medium uppercase tracking-widest">Deep Cuts</div>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Ad-free three-column flexible workspace (<strong>Roots</strong>, <strong>Connections</strong>, and <strong>Deep Cuts</strong>) framed by a uniform 16px bento rail (<code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">px-4 pb-4 gap-4</code>) aligned flush with the <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">px-4</code> App Shell <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Header</code>. Sidebars support custom width dragging via manual resize handles and collapse cleanly, allowing the central D3 graph canvas to claim 100% of remaining height and width.
                                    </p>
                                </div>

                                <div className="space-y-6">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-zinc-200`}>Mobile (&lt;lg)</h3>
                                    <div className="p-6 bg-zinc-950 rounded-xl border border-zinc-800 aspect-video relative flex flex-col justify-between overflow-hidden">
                                        <div className="flex-grow bg-zinc-900 border border-zinc-800 rounded-xl flex items-center justify-center text-[10px] text-zinc-500 font-medium uppercase tracking-widest pb-8">
                                            Full-Bleed Panel View
                                        </div>
                                        <div className="absolute inset-x-10 bottom-8 p-1 bg-zinc-900/95 backdrop-blur-xl border border-zinc-700/80 rounded-xl shadow-lg flex items-center gap-1">
                                            <div className="flex-1 py-1.5 rounded-lg flex items-center justify-center text-[8px] font-semibold uppercase tracking-wider text-zinc-400">Roots</div>
                                            <div className="flex-1 py-1.5 bg-zinc-800 border border-zinc-700/60 rounded-lg flex items-center justify-center text-[8px] font-semibold uppercase tracking-wider text-primary">Connections</div>
                                            <div className="flex-1 py-1.5 rounded-lg flex items-center justify-center text-[8px] font-semibold uppercase tracking-wider text-zinc-400">Deep Cuts</div>
                                        </div>
                                    </div>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Full-bleed 100%-width sliding panels paired with a bottom-anchored floating glassmorphism navigation bar (<strong>ROOTS</strong>, <strong>CONNECTIONS</strong>, <strong>DEEP CUTS</strong>) with safe-area inset support. Dynamic landing routing defaults to the &lsquo;CONNECTIONS&rsquo; tab when project roots exist.
                                    </p>
                                </div>
                            </div>

                            <div className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-6">
                                <div className="space-y-2">
                                    <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Desktop Collapsed Rail Anatomy (64px)</h3>
                                    <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl">
                                        In full-wide graph mode, both 64px collapsed rails share a symmetric 3-zone vertical rhythm: <strong>expand icon</strong> in the 48px header, <strong>top-aligned borderless ghost navigation controls</strong> directly below the header border (<code className="text-xs text-primary font-mono">pt-3</code>, with portaled <code className="text-xs text-primary font-mono">&lt;RailTooltip /&gt;</code> labels unclipped outside <code className="text-xs text-zinc-300 font-mono">overflow-hidden</code>; selected scene numeral stays flat <code className="text-xs text-primary font-mono">bg-transparent text-primary</code> with <code className="text-xs text-zinc-300 font-mono">bg-zinc-800</code> on hover only), and a <strong>bordered passive count badge</strong> (<code className="text-xs text-primary font-mono">&lt;ContextualIndicator size=&quot;lg&quot; /&gt;</code>) pinned cleanly at the bottom. Library actions live strictly inside the open <strong>ROOTS</strong> panel.
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-stretch gap-8">
                                    {/* Collapsed ROOTS Left Rail Specimen */}
                                    <div className="flex items-center gap-4">
                                        <div className="w-16 h-72 bg-zinc-900 border border-zinc-600/50 rounded-2xl flex flex-col overflow-hidden">
                                            <div className="h-12 shrink-0 border-b border-zinc-600/50 flex items-center justify-center">
                                                <RailTooltip content="Expand Roots" placement="right">
                                                    <button type="button" className={RailGhostButtonStyles} aria-label="Expand Roots">
                                                        <span className="material-symbols-outlined !text-[18px]">left_panel_open</span>
                                                    </button>
                                                </RailTooltip>
                                            </div>
                                            <div className="flex-1 min-h-0 flex flex-col items-center pt-3 pb-4">
                                                <div className="flex-1 min-h-0 flex flex-col items-center justify-start gap-1.5">
                                                    {[
                                                        { stop: 1, label: 'NYCHC' },
                                                        { stop: 2, label: 'Bridge Scene' },
                                                        { stop: 3, label: 'Brit Indie (Dimmed)' },
                                                    ].map(({ stop, label }) => {
                                                        const isFocused = demoCollapsedLeftStop === stop;
                                                        return (
                                                            <RailTooltip key={stop} content={label} placement="right">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => setDemoCollapsedLeftStop(stop)}
                                                                    className={`${isFocused ? RailGhostButtonSelectedStyles : RailGhostButtonStyles} font-mono text-xs font-semibold tabular-nums`}
                                                                >
                                                                    {stop}
                                                                </button>
                                                            </RailTooltip>
                                                        );
                                                    })}
                                                </div>
                                                <div className="shrink-0 pt-3">
                                                    <ContextualIndicator size="lg" state="passive">3</ContextualIndicator>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="text-xs text-zinc-400 space-y-1.5 max-w-[200px]">
                                            <p className="text-white font-medium">Collapsed ROOTS (Left)</p>
                                            <p>Multi-scene only (<code className="text-primary font-mono">&ge; 2</code> curated scenes). Hover any numeral for its scene name (with <code className="text-zinc-300 font-mono">(Dimmed)</code> when dimmed). 0-node editorial Bridge Scenes (<code className="text-zinc-300 font-mono">isZeroNodeEditorialBridge</code>) are omitted from rail numerals so populated clusters keep dense numbering (<code className="text-zinc-300 font-mono">1, 2</code>) matching Roots and Zine.</p>
                                        </div>
                                    </div>

                                    {/* Collapsed DEEP CUTS Right Rail Specimen */}
                                    <div className="flex items-center gap-4">
                                        <div className="w-16 h-72 bg-zinc-900 border border-zinc-600/50 rounded-2xl flex flex-col overflow-hidden">
                                            <div className="h-12 shrink-0 border-b border-zinc-600/50 flex items-center justify-center">
                                                <RailTooltip content="Expand Deep Cuts" placement="left">
                                                    <button type="button" className={RailGhostButtonStyles} aria-label="Expand Deep Cuts">
                                                        <span className="material-symbols-outlined !text-[18px]">right_panel_open</span>
                                                    </button>
                                                </RailTooltip>
                                            </div>
                                            <div className="flex-1 min-h-0 flex flex-col items-center pt-3 pb-4">
                                                <div className="flex-1 min-h-0 flex flex-col items-center justify-start gap-1.5">
                                                    <RailTooltip content="Previous: Madball" placement="left">
                                                        <button type="button" className={RailGhostButtonStyles} aria-label="Previous: Madball">
                                                            <span className="material-symbols-outlined !text-[18px]">chevron_left</span>
                                                        </button>
                                                    </RailTooltip>
                                                    <RailTooltip content="Next: Radiohead" placement="left">
                                                        <button type="button" className={RailGhostButtonStyles} aria-label="Next: Radiohead">
                                                            <span className="material-symbols-outlined !text-[18px]">chevron_right</span>
                                                        </button>
                                                    </RailTooltip>
                                                </div>
                                                <div className="shrink-0 pt-3">
                                                    <ContextualIndicator size="lg" state="action">12</ContextualIndicator>
                                                </div>
                                            </div>
                                        </div>
                                        <div className="text-xs text-zinc-400 space-y-1.5 max-w-[200px]">
                                            <p className="text-white font-medium">Collapsed DEEP CUTS (Right)</p>
                                            <p>Steps visibly across non-dimmed, non-filtered nodes while keeping <strong>DEEP CUTS</strong> collapsed. Passive rest starts at Root Artist (<code className="text-zinc-300 font-mono">index 0</code>).</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <div className="flex items-start justify-between mb-6">
                                    <div className="space-y-2">
                                        <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Magazine View / Zine</h3>
                                        <p className="text-sm text-zinc-400 leading-relaxed max-w-2xl">
                                            For deep analysis, users can expand the Deep Cut panel into a full-window responsive editorial layout and card grid. Unedited sections retain pure 3-column magazine text flow (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">columns-3</code>), while project owners can toggle <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">[ Edit ]</code> in the Zine sticky bar to add an optional <strong>Personal Note</strong> on both single-scene and multi-scene Zines (one top-level Project Personal Note directly under the H1 project title plus an optional per-scene Personal Note under each scene heading, powered by the shared <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">PersonalNoteComposer</code> with unified <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Add Note</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Plus</code>) and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Edit Note</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">edit</code>) controls, clean <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">font-sans</code> inside a hug-width <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">w-fit max-w-2xl pb-2.5 border-b-[3px] border-primary</code> yellow underline with <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">#ca8a04</code> print ink and flush-left edit controls) and curate per-block <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">https://</code> editorial photos (up to 8 semantic text blocks via <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">MAX_ZINE_IMAGE_SLOTS</code>, each <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">aspect-[16/10]</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-xl border border-zinc-800/80 overflow-hidden bg-zinc-900/50</code>, <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">referrerPolicy=&quot;no-referrer&quot;</code>) directly above <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Block 1</code>..<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Block N</code> with clean editable captions, separate whisper-quiet CC micro-credits, and one-click <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&larr;</code>/<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&rarr;</code> block swap across an image-aware 3/2/1 flex-column layout strictly enforcing <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">H1 &gt;= H2 &gt;= H3</code> on desktop (eliminating tablet dead gaps via even/odd block distribution and pairing every photo directly above its matching semantic text block across all viewports). Toggling <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">[ Edit ]</code> / <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">[ Done ]</code> preserves visual scroll anchoring on the active heading, photo, paragraph, or card. Features the <strong>Zine Editorial Image Curation Assistant</strong>: Block-Aware artist (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">band</code>) and record label (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">record label</code>) quick-search chips with Root Artist Block 1 priority and strict genre exclusion, inline 1-tap Wikimedia Commons thumbnails for artists (silently omitted when no relevant photos exist), <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">More</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Search on Google Images</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">udm=2</code>) fallback, editable auto-caption pre-filling, and an inline one-tap <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">Paste</code> (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">content_paste</code>) action on empty URL inputs that swaps cleanly with the inline <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">&times;</code> clear button. See <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">#zine-photo-picker</code> and <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">#album-cover-switcher</code> below.
                                        </p>
                                    </div>
                                    <div className="w-12 h-12 rounded-xl bg-zinc-800 flex items-center justify-center text-zinc-400 border border-zinc-700">
                                        <span className="material-symbols-outlined !text-[24px]">auto_stories</span>
                                    </div>
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                                    <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                        <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Trigger</p>
                                        <p className="text-sm text-zinc-300"><code className="text-xs text-primary font-mono">auto_stories</code> icon in Deep Cuts header; sticky toolbar pairs <code className="text-xs text-zinc-200 font-mono">[ Save as PDF ]</code>, owner-only <code className="text-xs text-zinc-200 font-mono">[ Edit ]</code> / <code className="text-xs text-zinc-200 font-mono">[ Done ]</code>, and <code className="text-xs text-zinc-200 font-mono">[ Close ]</code> using canonical <code className="text-xs text-zinc-200 font-mono">h-9 rounded-xl text-sm</code> geometry, plus quiet inline per-chapter <code className="text-xs text-zinc-200 font-mono">h-7 px-2.5 rounded-xl</code> Listen triggers beside each section dateline.</p>
                                    </div>
                                    <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                        <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">State &amp; Layout</p>
                                        <p className="text-sm text-zinc-300">Fixed overlay at <code className="text-xs text-zinc-200 font-mono">z-[1000]</code> with a decoupled fluid <code className="text-xs text-primary font-mono">h-16 px-4</code> sticky toolbar (<code className="text-xs text-zinc-200 font-mono">LayoutSizes.shellRailX</code>) and floating <code className="text-xs text-zinc-200 font-mono">Close</code>/<code className="text-xs text-zinc-200 font-mono">Top</code> portal over a centered <code className="text-xs text-primary font-mono">max-w-[1400px]</code> editorial canvas (<code className="text-xs text-zinc-200 font-mono">px-4 md:px-6 lg:px-8</code>); Per-Block 3/2/1 Flex-Column Engine (3 balanced desktop cols, 2 even/odd tablet cols, 1 sequential mobile col), descender-safe <code className="text-xs text-primary font-mono">leading-[1.08]</code> artist card display headings synced with <code className="text-xs text-zinc-200 font-mono">@media print</code>, customizable editorial headlines (<code className="text-xs text-primary font-mono">overarchingZineTitle</code> standard white H1 masthead at 120 chars followed by a positional <code className="text-xs text-zinc-200 font-mono">SCENE 1</code> pill and two-way synced <code className="text-xs text-primary font-mono">scene.customName</code> standard white H2 scene title at 40 chars on both single-scene and multi-scene boards via 1-click <code className="text-xs text-zinc-200 font-mono">[ ✎ Edit Title ]</code> or <code className="text-xs text-zinc-200 font-mono">+ Add Scene Name</code>, syncing seamlessly with ROOTS Rename &amp; Connections pills), <code className="text-xs text-primary font-mono">ZineIntroNote</code> (top-level <code className="text-xs text-zinc-200 font-mono">overarchingZineIntro</code> under H1 + per-scene <code className="text-xs text-zinc-200 font-mono">scene.zineIntro</code> on both single-scene and multi-scene boards, sharing <code className="text-xs text-primary font-mono">PersonalNoteComposer</code> with <code className="text-xs text-primary font-mono">CurationPersonalNoteModal</code>), optional image captions, Block-Aware Google Images search chips (<code className="text-xs text-zinc-200 font-mono">udm=2</code>) with Block 1 Root Artist anchor, and strictly positional per-scene metadata pill pairing (<code className="text-xs text-zinc-200 font-mono">SCENE N</code> alongside <code className="text-xs text-zinc-200 font-mono">ROOTS: &lt;ARTISTS&gt;</code>, plus per-chapter <code className="text-xs text-zinc-200 font-mono">ARTISTS: X</code> and <code className="text-xs text-zinc-200 font-mono">LABELS: Y</code> pills on multi-scene chapters, inserting <code className="text-xs text-zinc-200 font-mono">UNIQUE ARTISTS: X</code> between <code className="text-xs text-zinc-200 font-mono">ARTISTS</code> and <code className="text-xs text-zinc-200 font-mono">LABELS</code> on structural Bridge Scene chapters when overlap exists). 0-node editorial Bridge chapters render as unnumbered interlude badges (<code className="text-xs text-zinc-200 font-mono">DIRECT CONNECTION</code> / <code className="text-xs text-zinc-200 font-mono">NO DIRECT BRIDGE</code> / <code className="text-xs text-zinc-200 font-mono">BRIDGE SKIPPED</code> via <code className="text-xs text-primary font-mono">formatZineSceneBadgeLabel</code>, omitting duplicate outcome pills and matching PDF print 1:1), are excluded from <code className="text-xs text-primary font-mono">ZineViewMenu</code> and the truthful masthead <code className="text-xs text-zinc-200 font-mono">SCENES</code> count, and support <code className="text-xs text-primary font-mono">pendingZineSectionAnchor</code> jump scrolling to <code className="text-xs text-zinc-200 font-mono">[data-zine-anchor=&quot;section:&#36;&#123;sceneKey&#125;&quot;]</code> (clearing blocking filters and waiting via <code className="text-xs text-zinc-200 font-mono">requestAnimationFrame</code> whether Zine was closed or already open).</p>
                                    </div>
                                    <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                        <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Logic &amp; Resilience</p>
                                        <p className="text-sm text-zinc-300">Backward-compatible URL string &amp; <code className="text-xs text-primary font-mono">ZineImageSlot</code> hydration (migrating legacy <code className="text-xs text-zinc-200 font-mono">blockOffset: 1</code> &amp; trimming trailing nulls); 1-click chip search + editable caption pre-filling; single mobile scroll container (<code className="text-xs text-zinc-200 font-mono">select-text touch-auto</code>, inline <code className="text-xs text-zinc-200 font-mono">Paste</code> with manual long-press fallback); visual scroll anchoring on <code className="text-xs text-zinc-200 font-mono">Edit</code> / <code className="text-xs text-zinc-200 font-mono">Done</code>; Reading Mode collapses <code className="text-xs text-zinc-200 font-mono">onError</code> images cleanly.</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="zine-photo-picker" className="scroll-mt-6">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Zine Photo Picker</h2>
                        <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl mb-8">
                            Inside Zine Edit Mode, each semantic block slot (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">ZineColumnImageSlot</code>) pairs Block-Aware quick-search chips with a 1-tap inline Wikimedia Commons photo strip, a dynamic Google Images (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">udm=2</code>) fallback button, and manual <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">https://</code> URL paste. Zero network fetches occur in this Design System specimen. All curated editorial photos stay isolated in Tier 3 project fields (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">overarchingZineImages</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">scene.zineImages</code>) and never touch global <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/artists</code> or <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/labels</code>.
                        </p>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                            {/* Static Zero-Network-Fetch Specimen */}
                            <div className="zcene-print-keep print-preserve-surface rounded-xl border border-zinc-700/80 bg-zinc-900/90 p-4 space-y-3 max-w-md w-full">
                                <div className="flex items-center justify-between">
                                    <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                                        Add Photo
                                    </span>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                    <span className="h-6 px-2.5 rounded-lg border border-zinc-500 bg-zinc-800 text-white text-[11px] font-medium inline-flex items-center gap-1">
                                        <span className="material-symbols-outlined !text-[12px] text-primary">photo_library</span>
                                        <span>Glassjaw</span>
                                    </span>
                                    <span className="h-6 px-2.5 rounded-lg border border-zinc-700/80 bg-zinc-800/80 text-zinc-300 text-[11px] font-medium inline-flex items-center gap-1">
                                        <span className="material-symbols-outlined !text-[12px] text-zinc-400">album</span>
                                        <span>Revelation</span>
                                    </span>
                                </div>

                                <div className="space-y-1.5 pt-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                                            Tap a photo for Glassjaw
                                        </span>
                                        <span className="text-[9px] font-mono text-zinc-500">Wikimedia</span>
                                    </div>
                                    <div className="grid grid-cols-3 gap-2">
                                        {[
                                            { label: 'Live 2018', license: 'CC BY-SA 4.0', grad: 'from-zinc-700/80 via-zinc-800 to-zinc-950' },
                                            { label: 'Stage Set', license: 'CC BY 4.0', grad: 'from-amber-900/40 via-zinc-800 to-zinc-950' },
                                            { label: 'Press Photo', license: 'CC0', grad: 'from-zinc-600/60 via-zinc-800 to-zinc-950' },
                                        ].map((tile) => (
                                            <div
                                                key={tile.label}
                                                className={`relative aspect-[16/10] w-full rounded-lg overflow-hidden border border-zinc-700/80 bg-gradient-to-br ${tile.grad} flex items-center justify-center`}
                                            >
                                                <span className="material-symbols-outlined !text-[18px] text-zinc-500/80 -translate-y-1">image</span>
                                                <span className="absolute bottom-0 inset-x-0 px-1.5 py-0.5 bg-zinc-950/80 text-[9px] font-mono text-zinc-300 truncate text-left">
                                                    {tile.license}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>

                                <div className="w-full h-8 px-3 rounded-lg border border-zinc-700/80 bg-zinc-800/60 text-zinc-200 text-[11px] font-medium inline-flex items-center justify-center gap-1.5">
                                    <span>More on Google Images</span>
                                    <span className="material-symbols-outlined !text-[13px] text-zinc-400">open_in_new</span>
                                </div>

                                <div className="relative">
                                    <div className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 pr-20 flex items-center text-xs text-zinc-500 font-mono truncate">
                                        https://example.com/press-photo.jpg
                                    </div>
                                    <span className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 px-2 rounded-lg border border-zinc-700/80 bg-zinc-800/90 text-zinc-200 text-[11px] font-medium inline-flex items-center gap-1">
                                        <span className="material-symbols-outlined !text-[13px] leading-none">content_paste</span>
                                        <span>Paste</span>
                                    </span>
                                </div>

                                <div className="h-10 rounded-xl border border-zinc-700 bg-zinc-950 px-3 flex items-center text-xs text-zinc-200">
                                    Glassjaw
                                </div>

                                <div className="pt-2 border-t border-zinc-800 space-y-1.5">
                                    <span className="block text-[10px] font-mono uppercase tracking-widest text-zinc-500">
                                        Filled Slot Footer (Edit Mode)
                                    </span>
                                    <div className="print-preserve-surface px-3 py-2 rounded-xl bg-zinc-950/85 border border-zinc-800 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1">
                                            <span className={`w-7 h-7 rounded-lg ${SurfaceBorderTokens.interactiveChrome} text-zinc-300 flex items-center justify-center text-xs font-mono`}>
                                                ←
                                            </span>
                                            <span className={`w-7 h-7 rounded-lg ${SurfaceBorderTokens.interactiveChrome} text-zinc-300 flex items-center justify-center text-xs font-mono`}>
                                                →
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <Button type="button" variant="secondary" size="sm" tabIndex={-1} className="pointer-events-none">
                                                Edit
                                            </Button>
                                            <span
                                                title="Clear photo"
                                                aria-label="Clear photo"
                                                className="w-8 h-8 flex items-center justify-center rounded-xl text-zinc-400"
                                            >
                                                <Trash2 className="w-[16px] h-[16px]" strokeWidth={1.9} />
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Spec Cards */}
                            <div className="space-y-4">
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">Entity-Aware Quick-Search Chips</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Extracts bolded artist (<code className="text-zinc-300 font-mono">entityType: &apos;artist&apos;</code>, <code className="text-zinc-300 font-mono">photo_library</code> icon, <code className="text-zinc-300 font-mono">band</code> query qualifier) and record label (<code className="text-zinc-300 font-mono">entityType: &apos;label&apos;</code>, <code className="text-zinc-300 font-mono">album</code> icon, <code className="text-zinc-300 font-mono">record label</code> query qualifier) nodes while strictly excluding genres and other metadata nodes.
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">Strict Relevance &amp; Silent Empty State</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Wikimedia Commons fallback queries parenthesize <code className="text-zinc-300 font-mono">&quot;&lt;Artist&gt;&quot; (live OR concert OR band)</code> and require normalized artist-name token matching on title or description. Label chips skip Wikimedia silently, and zero-match artist lookups omit the thumbnail strip cleanly with no empty-state error notice.
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">Adaptive Fallback CTA &amp; Print Safety</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        The Google Images (<code className="text-zinc-300 font-mono">udm=2</code>) button reads <strong>More on Google Images</strong> when Wikimedia thumbnails are present and <strong>Search on Google Images</strong> when the strip is hidden. Entire <code className="text-zinc-300 font-mono">zine-slot-form-*</code> editor containers are suppressed during <code className="text-zinc-300 font-mono">@media print</code>. Clearing a slot across filled footers, broken-image recovery boxes, and Edit Photo forms uses a quiet neutral-until-hover <code className="text-zinc-300 font-mono">Trash2</code> icon button (<code className="text-zinc-300 font-mono">text-zinc-400 hover:text-red-400 hover:bg-zinc-800/80</code>, <code className="text-zinc-300 font-mono">aria-label=&quot;Clear photo&quot;</code>) matching <code className="text-zinc-300 font-mono">PersonalNoteComposer</code>. Empty slots, editor headers, and tooltips unify on <strong>Photo</strong> (<code className="text-zinc-300 font-mono">+ Add Photo</code>, <code className="text-zinc-300 font-mono">Add Photo</code> / <code className="text-zinc-300 font-mono">Edit Photo</code>, <code className="text-zinc-300 font-mono">Clear photo</code>). On shared <code className="text-zinc-300 font-mono">/z/:id</code> views, the Zine toolbar replaces the hidden <strong>Edit</strong> button with a secondary <code className="text-zinc-300 font-mono">edit_square</code> CTA (<strong>Save to edit</strong> for signed-in viewers, <strong>Sign in to edit</strong> for guests) routed through the post-auth auto-clone handoff.
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">Wikidata P2850 Auto-Seed &amp; CC Micro-Credit</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        On first owner open in normal Read Mode, fresh Zines run a one-time lazy pass (<code className="text-zinc-300 font-mono">zineAutoImagesSeeded: true</code>) walking exact Wikidata <code className="text-zinc-300 font-mono">P2850 === itunesArtistId</code> &rarr; preferred <code className="text-zinc-300 font-mono">P18</code> &rarr; <code className="text-zinc-300 font-mono">sitelinks.enwiki</code> lead <code className="text-zinc-300 font-mono">pageimage</code> &rarr; <code className="text-zinc-300 font-mono">P373</code> <code className="text-zinc-300 font-mono">deepcat</code> live-concert fallback (with memorabilia denylist and strict artist-name match) for landscape JPEGs (<code className="text-zinc-300 font-mono">&gt;= 600px</code>, ratio <code className="text-zinc-300 font-mono">1.15-2.2</code>). Single-scene Zines share full all-block and scene-graph candidate parity (5-attempt cap), transient fetch/429 errors skip permanent <code className="text-zinc-300 font-mono">zineAutoImagesSeeded</code> lockout so reopening retries cleanly, and Overarching to non-bridge chapters plus Pass 3 populated Bridge chapters stay duplicate-free (excluding flanking hero URLs, leaving 0-node bridges blank, and never firing for <code className="text-zinc-300 font-mono">/z/:id</code> guests). Editable <code className="text-zinc-300 font-mono">caption</code> stores strictly the artist name, while sanitized attribution lives separately on <code className="text-zinc-300 font-mono">credit</code> (<code className="text-zinc-300 font-mono">text-[9px] text-zinc-500 font-mono</code>, omitted for CC0 / Public Domain, cleared on URL swap or removal). Reordering photos with <code className="text-zinc-300 font-mono">←</code> / <code className="text-zinc-300 font-mono">→</code> smoothly follows the moved card inside <code className="text-zinc-300 font-mono">#magazine-scroll-container</code> (respecting <code className="text-zinc-300 font-mono">prefers-reduced-motion</code>) and flashes a <code className="text-zinc-300 font-mono">1.1s</code> <code className="text-zinc-300 font-mono">ring-primary/60</code> highlight; 3-column balancing enforces <code className="text-zinc-300 font-mono">H1 &gt;= H2 &gt;= H3</code> with Stage 2 Starved-Column-3 Rescue on short closing blocks.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </section>

                    <section id="album-cover-switcher" className="scroll-mt-6">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Cover Art Switcher</h2>
                        <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl mb-8">
                            Project owners can personalize any verified artist cover inside both <strong>Deep Cuts</strong> and <strong>Zine View</strong> (Reading Mode and Edit Mode alike) using <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">ArtworkSwitcherPopover</code>. The hero sleeve follows the concentric <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-xl</code> / <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">rounded-md</code> geometry and <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">z-[25]</code> inset edge seal documented in <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">#visuals</code>. Strictly hidden for <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">/z/:id</code> guests, unauthenticated viewers, record labels, static mockups, artists lacking <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">itunesArtistId</code>, and PDF print output.
                        </p>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                            {/* Static Zero-Network-Fetch Specimen */}
                            <div className="zcene-print-keep flex flex-col sm:flex-row gap-6 items-start">
                                {/* Artwork Corner Trigger Mockup */}
                                <div className="print-preserve-surface space-y-2 shrink-0">
                                    <div className="relative isolate w-32 h-32 rounded-xl overflow-hidden bg-gradient-to-br from-zinc-700/70 via-zinc-800 to-zinc-950 shadow-xl flex items-center justify-center">
                                        <span className="material-symbols-outlined !text-[32px] text-zinc-500/80">album</span>
                                        <div
                                            aria-hidden="true"
                                            className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-black/60"
                                        />
                                        {/* Centered Audio Preview Play Disc */}
                                        <div className="absolute inset-0 z-30 flex items-center justify-center">
                                            <div className="w-10 h-10 rounded-full bg-black/40 border border-white/15 flex items-center justify-center">
                                                <span className="material-symbols-outlined !text-[18px] text-white/90 translate-x-[1px]">play_arrow</span>
                                            </div>
                                        </div>
                                        {/* Subtle Corner Trigger (z-40) */}
                                        <div className="absolute bottom-1.5 right-1.5 z-40 w-7 h-7 rounded-md bg-zinc-950/85 border border-white/15 text-zinc-200 flex items-center justify-center">
                                            <span className="material-symbols-outlined !text-[15px] leading-none">photo_library</span>
                                        </div>
                                    </div>
                                    <p className="text-[10px] font-mono text-zinc-500 text-center">z-40 print:hidden</p>
                                </div>

                                {/* Static Inline Popover Specimen */}
                                <div className="print-preserve-surface w-full max-w-[320px] rounded-xl border border-zinc-700/90 bg-zinc-900/95 shadow-2xl overflow-hidden">
                                    <div className="px-3.5 py-2.5 border-b border-zinc-800 flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                            <h4 className="text-xs font-semibold text-white tracking-tight truncate">Choose Cover Art</h4>
                                            <p className="text-[11px] text-zinc-400 truncate mt-0.5">Glassjaw</p>
                                        </div>
                                        <span className="w-6 h-6 rounded-lg text-zinc-400 flex items-center justify-center">
                                            <span className="material-symbols-outlined !text-[15px]">close</span>
                                        </span>
                                    </div>
                                    <div className="px-3.5 py-2.5 grid grid-cols-3 gap-2.5">
                                        {[
                                            { title: 'Everything You Ever...', year: '2000', active: false, grad: 'from-zinc-700 via-zinc-800 to-zinc-950' },
                                            { title: 'Worship and Tribute', year: '2002', active: true, grad: 'from-amber-900/50 via-zinc-800 to-zinc-950' },
                                            { title: 'Material Control', year: '2017', active: false, grad: 'from-zinc-600 via-zinc-800 to-zinc-950' },
                                        ].map((item) => (
                                            <div key={item.year} className="text-left">
                                                <div
                                                    className={`relative aspect-square w-full rounded-lg overflow-hidden bg-gradient-to-br ${item.grad} border ${
                                                        item.active ? 'border-primary ring-2 ring-primary/60' : 'border-zinc-800'
                                                    } flex items-center justify-center`}
                                                >
                                                    <span className="material-symbols-outlined !text-[20px] text-zinc-500/70">album</span>
                                                    {item.active && (
                                                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-zinc-950/85 text-[9px] font-mono uppercase tracking-wider text-primary border border-primary/40 leading-none">
                                                            Active
                                                        </span>
                                                    )}
                                                </div>
                                                <p className="mt-1 text-[10px] font-medium text-zinc-200 leading-tight line-clamp-2 break-words">
                                                    {item.title}
                                                </p>
                                                <p className="text-[9px] font-mono text-zinc-500 leading-tight mt-0.5">
                                                    {item.year}
                                                </p>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="px-3.5 py-2 border-t border-zinc-800 flex items-center justify-end bg-zinc-950/40">
                                        <span className="h-7 px-2.5 rounded-lg text-[11px] font-medium text-zinc-300 border border-zinc-700/70 inline-flex items-center">
                                            Reset to default
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Spec Cards */}
                            <div className="space-y-4">
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">1:1 Parity, Overscan &amp; Chronological Order</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Covers mirror Deep Cuts <code className="text-zinc-300 font-mono">SELECTED WORKS</code> strictly oldest-first by release year (core studio LPs plus adaptive EPs and demos when core count is under 6), filtering out live sessions, mixes, and clutter while deduplicating identical sleeve art. Picker and Selected Works thumbnails apply <code className="text-zinc-300 font-mono">scale-[1.05]</code> resting overscan (<code className="text-zinc-300 font-mono">group-hover/cover:scale-[1.08]</code> with <code className="text-zinc-300 font-mono">transition-[transform,scale]</code> on picker hover) to trim baked-in JPEG borders cleanly. The <code className="text-zinc-300 font-mono">ACTIVE</code> cover is always preserved, and sparse artists with fewer than 2 core covers fall back to clean singles.
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">Synced 30s Audio Preview &amp; Crates Card Art</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        Selecting a cover stops active audio for that artist, updates <code className="text-zinc-300 font-mono">imageUrl</code> and <code className="text-zinc-300 font-mono">heroItunesCollectionId</code>, clears stale <code className="text-zinc-300 font-mono">preview*</code> fields so Play immediately previews the chosen album, and syncs <code className="text-zinc-300 font-mono">seedImageUrls</code> on Root Artists. Hero and Map Snippet overlays resolve lazily on tap with zero mount or hover fetches, staying 4-way live-synced with matching Selected Works rows and the Floating Audio Pill (including confirmed unavailable slash-circle badges with no text label on Hero or Map Snippet).
                                    </p>
                                </div>
                                <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                    <h4 className="text-sm font-medium text-white">Layering &amp; Tier 1 Immunity</h4>
                                    <p className="text-xs text-zinc-400 leading-relaxed">
                                        The corner button sits at <code className="text-zinc-300 font-mono">z-40</code> above the <code className="text-zinc-300 font-mono">z-30</code> play overlay and portals the dialog at <code className="text-zinc-300 font-mono">z-[1100]</code> (above Zine <code className="text-zinc-300 font-mono">z-[1000]</code>, below Deep Web <code className="text-zinc-300 font-mono">z-[1200]</code>). Customizations persist exclusively on Tier 3 projects and <code className="text-zinc-300 font-mono">/z/:id</code> clones while Step 6 restores defaults before any Tier 1 <code className="text-zinc-300 font-mono">/artists</code> write.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="mt-10 grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
                            <div className="print-preserve-surface zcene-print-keep p-5 rounded-xl border border-zinc-800 bg-zinc-900/95 space-y-2">
                                <h4 className="font-semibold text-zinc-500 text-[10px] uppercase tracking-widest mb-2">
                                    Selected Works
                                </h4>
                                <div className="flex items-center gap-2.5 border-b border-zinc-800/50 py-1.5 px-1 -mx-1 rounded-lg">
                                    <div className="relative isolate w-9 h-9 rounded-md overflow-hidden bg-gradient-to-br from-amber-900/50 via-zinc-800 to-zinc-950 shrink-0">
                                        <div
                                            aria-hidden="true"
                                            className="pointer-events-none absolute inset-0 z-[25] rounded-[inherit] ring-1 ring-inset ring-white/12"
                                        />
                                        <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/25">
                                            <div className="w-7 h-7 rounded-full bg-black/55 border border-white/20 flex items-center justify-center">
                                                <span className="material-symbols-outlined !text-[14px] text-white/90 translate-x-[0.5px]">play_arrow</span>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                                        <span className="text-zinc-200 text-sm truncate">Worship and Tribute</span>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <Pill tone="primary" variant="outlined" size="xs" mono>Essential</Pill>
                                            <span className="text-zinc-500 font-mono text-[10px]">2002</span>
                                        </div>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2.5 border-b border-zinc-800/50 py-1.5 px-1 -mx-1 rounded-lg">
                                    <div className="w-9 flex items-center justify-center shrink-0">
                                        <div className="w-7 h-7 rounded-full bg-zinc-900/70 border border-zinc-800/80 flex items-center justify-center shrink-0 text-zinc-500">
                                            <svg className="w-3.5 h-3.5 stroke-current fill-none" viewBox="0 0 16 16" strokeWidth="1.6" aria-hidden="true">
                                                <circle cx="8" cy="8" r="6" />
                                                <line x1="4" y1="12" x2="12" y2="4" />
                                            </svg>
                                        </div>
                                    </div>
                                    <div className="flex-1 min-w-0 flex items-center justify-between gap-2">
                                        <span className="text-zinc-200 text-sm truncate">Fallback Release (No Sleeve)</span>
                                        <div className="flex items-center gap-2 shrink-0">
                                            <span className="text-[10px] font-medium text-zinc-500 whitespace-nowrap select-none">No preview</span>
                                            <span className="text-zinc-500 font-mono text-[10px] tabular-nums shrink-0">2005</span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-1.5 zcene-print-keep">
                                <h4 className="text-sm font-medium text-white">Unified Visual Selected Works Rows</h4>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    Modern artist cards share the <strong>Selected Works</strong> heading with pre-1920 classical composers while lazily enriching verified sleeve thumbnails (<code className="text-zinc-300 font-mono">w-9 h-9 rounded-md</code>, <code className="text-zinc-300 font-mono">z-[25]</code> inset glass bezel, overlaid <code className="text-zinc-300 font-mono">variant=&quot;sleeve&quot;</code> play disc with <code className="text-zinc-300 font-mono">44px</code> mobile touch halo). Backfill merges missing multi-track LPs (plus EPs at 4+ tracks and explicit demos at 3+ tracks when core studio count is under 6) sorted strictly oldest-first, falling back to plain play circles when unmatched or on image error, and hiding only the play overlay on PDF print while keeping sleeves crisp. Unavailable previews keep a fixed-width disabled slash icon on both sleeved (<code className="text-zinc-300 font-mono">w-9 h-9</code>) and sleeveless (<code className="text-zinc-300 font-mono">w-7 h-7</code>, centered inside a <code className="text-zinc-300 font-mono">w-9</code> rail when mixed with sleeves) rows and display a quiet right-side <code className="text-zinc-300 font-mono">No preview</code> text cue (<code className="text-zinc-300 font-mono">text-[10px] text-zinc-500 print:hidden</code>) before any <code className="text-zinc-300 font-mono">Essential</code> pill and year with zero horizontal row jump. Record Labels stay on <strong>Key Catalog Releases</strong>, and pre-1920 classical composers remain text-only.
                                </p>
                            </div>
                        </div>
                    </section>

                    <section id="audio" className="scroll-mt-6" data-testid="design-system-audio-section">
                        <h2 className={`${TypographyTokens.docsSectionTitle} ${TypographyTokens.docsSectionRule}`}>Floating Audio Pill &amp; Zine Narration</h2>
                        <p className="text-sm text-zinc-400 leading-relaxed max-w-3xl mb-8">
                            Both 30-second iTunes track previews (strictly lazy-on-tap across Map Snippet thumbnails, Deep Cuts Hero artwork, and Selected Works rows with zero background fetches on mount or hover) and on-demand Zine editorial narration (Google Cloud Text-to-Speech <strong>Chirp 3: HD</strong>, house voice <code className="text-xs bg-zinc-950 text-primary px-1.5 py-0.5 rounded font-mono">en-US-Chirp3-HD-Charon</code>) flow through the singleton <code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">GlobalAudioController</code>. Reactive session cache updates keep playing, pausing, loading, countdowns, and confirmed unavailable slash-circle badges live-synced across all 4 mounted surfaces (omitting the &quot;No preview&quot; text label on compact Map Snippets and Hero artwork while showing it beside matching Selected Works rows). The compact Floating Audio Pill stays completely hidden at rest and appears only while audio is active or paused (<code className="text-xs bg-zinc-950 text-zinc-300 px-1.5 py-0.5 rounded font-mono">z-[1060] print:hidden</code>).
                        </p>

                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                            {/* Specimen 1: 30s iTunes Preview State */}
                            <div className="zcene-print-keep print-preserve-surface p-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                                        30s Preview State
                                    </span>
                                    <span className="text-[10px] font-mono text-zinc-500">Manual Next Artist (no auto-advance)</span>
                                </div>
                                <div className="max-w-[380px] rounded-2xl p-2 bg-zinc-950/95 border border-zinc-700/90 shadow-[0_12px_32px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] flex items-center gap-2.5">
                                    <div className="relative w-8 h-8 rounded-lg shrink-0 overflow-hidden bg-gradient-to-br from-amber-900/60 via-zinc-800 to-zinc-950 flex items-center justify-center">
                                        <span className="material-symbols-outlined !text-[16px] text-zinc-300/80">album</span>
                                        <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/12" />
                                    </div>
                                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                                        <div className="flex flex-col min-w-0 leading-tight">
                                            <span className="text-xs font-medium text-white truncate leading-tight">Siberian Breaks</span>
                                            <span className="text-[10px] text-zinc-400 truncate leading-tight mt-0.5">MGMT</span>
                                        </div>
                                        <div className="h-[2px] w-full rounded-full bg-zinc-800 overflow-hidden">
                                            <div className="h-full w-3/5 bg-primary" />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300 bg-zinc-900/60">
                                            <span className="material-symbols-outlined !text-[18px] leading-none">pause</span>
                                        </span>
                                        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300">
                                            <span className="material-symbols-outlined !text-[18px] leading-none">skip_next</span>
                                        </span>
                                        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400">
                                            <span className="material-symbols-outlined !text-[18px] leading-none">close</span>
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Specimen 2: Multi-Chapter Zine Narration State */}
                            <div className="zcene-print-keep print-preserve-surface p-6 rounded-2xl border border-zinc-800 bg-zinc-900/40 space-y-4">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-400">
                                        Multi-Chapter Narration State
                                    </span>
                                    <span className="text-[10px] font-mono text-primary">Auto-advances</span>
                                </div>
                                <div className="max-w-[380px] rounded-2xl p-2 bg-zinc-950/95 border border-zinc-700/90 shadow-[0_12px_32px_rgba(0,0,0,0.75),0_2px_10px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.06)] flex items-center gap-2.5">
                                    <div className="w-8 h-8 rounded-lg shrink-0 bg-primary/15 border border-primary/40 text-primary flex items-center justify-center">
                                        <span className="material-symbols-outlined !text-[18px] leading-none">graphic_eq</span>
                                    </div>
                                    <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
                                        <div className="flex flex-col min-w-0 leading-tight">
                                            <span className="text-xs font-medium text-white truncate leading-tight">Scene 1 · Midwest Emo Roots</span>
                                            <span className="text-[10px] text-zinc-400 truncate leading-tight mt-0.5">90s DIY Underground</span>
                                        </div>
                                        <div className="h-[2px] w-full rounded-full bg-zinc-800 overflow-hidden">
                                            <div className="h-full w-2/5 bg-primary" />
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300 bg-zinc-900/60">
                                            <span className="material-symbols-outlined !text-[18px] leading-none">pause</span>
                                        </span>
                                        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-300">
                                            <span className="material-symbols-outlined !text-[18px] leading-none">skip_next</span>
                                        </span>
                                        <span className="w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400">
                                            <span className="material-symbols-outlined !text-[18px] leading-none">close</span>
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-2 zcene-print-keep">
                                <h4 className="text-sm font-medium text-white">Concentric Geometry, Scrubbing &amp; Type Scale</h4>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    Outer tray uses <code className="text-zinc-300 font-mono">rounded-2xl p-2</code> (16px = 8px + 8px) framing <code className="text-zinc-300 font-mono">w-8 h-8 rounded-lg</code> artwork and controls with invisible <code className="text-zinc-300 font-mono">before:inset-[-4px]</code> touch halos. Labels stay strictly on the governed scale (<code className="text-zinc-300 font-mono">text-xs</code> primary, <code className="text-zinc-300 font-mono">text-[10px]</code> secondary) above an interactive <code className="text-zinc-300 font-mono">role=&quot;slider&quot;</code> <code className="text-zinc-300 font-mono">2px</code> progress hairline (<code className="text-zinc-300 font-mono">3px</code> on hover/drag, invisible <code className="text-zinc-300 font-mono">before:-inset-y-2.5</code> touch target, release-commit drag scrubbing, arrow/Home/End keyboard nudging). Quiet inline per-chapter Listen triggers use <code className="text-zinc-300 font-mono">h-7 px-2.5 rounded-xl</code> to match compact header utility controls. Dateline and Listen header rows use <code className="text-zinc-300 font-mono">items-start md:items-center justify-between gap-4</code> with <code className="text-zinc-300 font-mono">pt-1.5 md:pt-0 print:pt-0</code> on <code className="text-zinc-300 font-mono">&lt;HairlineRow /&gt;</code> so wrapped mobile stats anchor <code className="text-zinc-300 font-mono">Listen</code> to row 1 while single-line desktop headers stay vertically centered.
                                </p>
                            </div>
                            <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-2 zcene-print-keep">
                                <h4 className="text-sm font-medium text-white">Safe Zones &amp; Z-Index (z-[1060])</h4>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    Docked bottom-center on desktop (<code className="text-zinc-300 font-mono">bottom-6</code>), clear of Toasts, Connections legends, Zine toolbars, and CookieConsent. On mobile, <code className="text-zinc-300 font-mono">--zcene-audio-pill-offset</code> lifts the Deep Cuts floating <code className="text-zinc-300 font-mono">Zine</code> button and Connections controls when the pill sits above the bottom navigation bar (<code className="text-zinc-300 font-mono">bottom-[calc(4.5rem+env(safe-area-inset-bottom))]</code>), and clears mobile Zine <code className="text-zinc-300 font-mono">Close</code>/<code className="text-zinc-300 font-mono">Top</code> at <code className="text-zinc-300 font-mono">5.25rem</code>.
                                </p>
                            </div>
                            <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 space-y-2 zcene-print-keep">
                                <h4 className="text-sm font-medium text-white">Mutual Exclusion, Manual Skip &amp; 0T Caching</h4>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    Starting a 30s preview pauses active narration and keeps a resume bookmark; starting narration stops any active preview. 30s previews never auto-advance at clip end, while manual <code className="text-zinc-300 font-mono">skip_next</code> steps through the active Ordering A + pinned-first artist deck (bounded lookahead up to 3 uncached iTunes probes, preserving active mobile CONNECTIONS/ROOTS tabs without firing Deep Cuts Opened, hidden outside projects, at end of deck, or on Selected Works album tracks). Outbound YouTube and Bandcamp links pause playback (keeping the Floating Audio Pill open at the current timestamp for one-tap resume), while <code className="text-zinc-300 font-mono">beforeprint</code>, close/dismiss, and Save as PDF stop all playback. Narration files are keyed by <code className="text-zinc-300 font-mono">sha256(voiceId + cleanedText)</code> over strictly the curated essay body (Personal Notes excluded) in Firebase Storage at zero cost for cached replays and <code className="text-zinc-300 font-mono">/z/:id</code> guests.
                                </p>
                            </div>
                        </div>

                        <div
                            data-testid="design-system-media-session-card"
                            className="mt-6 p-5 bg-zinc-900/50 rounded-xl border border-zinc-800 print-preserve-surface zcene-print-keep flex items-start gap-4"
                        >
                            <img
                                src="/zcene-media-artwork-1024.png"
                                alt="Zcene OS Media Artwork 1024x1024"
                                className="w-14 h-14 rounded-xl border border-zinc-700 shrink-0 object-cover"
                            />
                            <div className="space-y-1.5 min-w-0">
                                <h4 className="text-sm font-medium text-white">OS Media Session &amp; Lock-Screen Artwork</h4>
                                <p className="text-xs text-zinc-400 leading-relaxed">
                                    Fallback lock-screen artwork (<code className="text-zinc-300 font-mono">/zcene-media-artwork-1024.png</code>) uses a native <code className="text-zinc-300 font-mono">1024x1024</code> <code className="text-zinc-300 font-mono">#111113</code> canvas with the <code className="text-zinc-300 font-mono">#F6E468</code> <code className="text-zinc-300 font-mono">ZC</code> mark centered at ~32% width so Android wide center-crops, squircle/circle crops, and macOS rounded corners leave generous breathing room without upscaling. Single-root Zine chapters and 30s previews pass a single upgraded <code className="text-zinc-300 font-mono">600x600</code> Apple CDN cover (or verified square artist cover) when available, falling back strictly to the branded PNG for Overarching/Bridge chapters or missing/disallowed URLs. Both modes bind <code className="text-zinc-300 font-mono">play</code>, <code className="text-zinc-300 font-mono">pause</code>, <code className="text-zinc-300 font-mono">stop</code>, <code className="text-zinc-300 font-mono">seekto</code>, and <code className="text-zinc-300 font-mono">nexttrack</code>, while Zine Listen also exposes <code className="text-zinc-300 font-mono">previoustrack</code> and <code className="text-zinc-300 font-mono">seekbackward</code>/<code className="text-zinc-300 font-mono">seekforward</code> (15s). Position state is guarded against non-finite durations and cleared cleanly on stop.
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* ==================== ARCHIVED ==================== */}

                    <section id="advertisement">
                        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-primary/50 pb-2 mb-6">
                            <h2 className={TypographyTokens.docsSectionTitle}>Advertisement</h2>
                            <span className="text-[10px] font-mono font-bold uppercase tracking-widest px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap">
                                INACTIVE · FUTURE USE
                            </span>
                        </div>
                        <div className="mb-10 px-4 py-3 rounded-xl bg-amber-950/20 border border-amber-500/30 text-xs text-amber-200/90 flex items-center gap-2.5">
                            <span className="material-symbols-outlined text-amber-400 !text-[16px] shrink-0">info</span>
                            <span>
                                In-app advertising is currently disabled across the V50.0 product. These specifications are retained strictly as an archived layout reference for potential future use.
                            </span>
                        </div>
                        <div className="space-y-12">
                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Responsive Ad Strategy (Reference Spec)</h3>
                                <p className="text-base text-zinc-300 leading-relaxed max-w-3xl">
                                    Archived reference specification for a <strong>Dual-Instance Responsive Ad Strategy</strong>. If re-enabled in the future, standalone landing pages would scale between mobile slim and desktop leaderboard banners using standard CSS queries, while interactive workspace surfaces would remain restricted to the compact 320x50 standard to preserve vertical canvas space.
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-lg font-medium text-white">Logic: Compact Size Standard &amp; Key Reset</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        If workspace ads were ever re-enabled, interactive views would enforce the compact ad size variant across all viewports to preserve node canvas real estate. Dynamic container-aware ResizeObserver size-switching was retired to maintain layout stability and rendering efficiency.
                                    </p>
                                    <div className="grid grid-cols-2 gap-4 pt-2">
                                        <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Small Threshold</p>
                                            <p className="text-xs text-zinc-300 font-mono">&lt; 760px</p>
                                        </div>
                                        <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Large Threshold</p>
                                            <p className="text-xs text-zinc-300 font-mono">&gt; 760px</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4">
                                    <h4 className="text-lg font-medium text-white">Mobile Footer Standard (Reference)</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Under the archived mobile layout spec, a dedicated footer slot would house compact 320x50 banners across workspace tabs (Roots, Connections, or Deep Cuts) while keeping vertical spacing to a strict minimum.
                                    </p>
                                    <div className="grid grid-cols-2 gap-4 pt-2">
                                        <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Footer Background</p>
                                            <p className="text-xs text-zinc-300 font-mono">#18181b</p>
                                        </div>
                                        <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                                            <p className="text-[10px] font-semibold text-zinc-600 uppercase tracking-widest mb-1">Z-Index</p>
                                            <p className="text-xs text-zinc-300 font-mono">z-50 (Safety Layer)</p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Positioning &amp; Hierarchy (Reference)</h3>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                                    <div className="space-y-4">
                                        <h4 className="text-base font-semibold text-zinc-500 uppercase tracking-widest">Desktop Placement</h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            On Desktop, an optional future ad slot would anchor to the bottom of the central column (Connections view), separated from the interactive map by a 2-pixel gap inside a contained <strong>bg-zinc-900 rounded-none</strong> box.
                                        </p>
                                        <ul className="list-disc list-outside pl-4 text-xs text-zinc-500 space-y-1">
                                            <li>Sidebar resizes across thresholds would trigger a clean key-based remount.</li>
                                            <li>Forced unmount/remount via React keys prevents layout overflow artifacts.</li>
                                        </ul>
                                    </div>
                                    <div className="space-y-4">
                                        <h4 className="text-base font-semibold text-zinc-500 uppercase tracking-widest">Mobile Placement</h4>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            On Mobile, an optional future ad slot would sit in a dedicated flex-shrink-0 container at the base of the viewport above the system home bar.
                                        </p>
                                        <ul className="list-disc list-outside pl-4 text-xs text-zinc-500 space-y-1">
                                            <li>Fixed slot relative to the workspace scroll area.</li>
                                            <li>Standardized labels using bold Zinc-500 text at 10px.</li>
                                        </ul>
                                    </div>
                                </div>
                            </div>

                            <div className="space-y-8 pt-8 border-t border-zinc-800">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white`}>Visual Standards</h3>
                                <div className="space-y-12">
                                    <div className="space-y-4">
                                        <div className="flex justify-between items-end">
                                            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Desktop Context (&gt; 760px Content Width)</p>
                                            <p className="text-[10px] font-mono text-zinc-600">728 x 90 Leaderboard</p>
                                        </div>
                                        <div className="w-full bg-zinc-950 border border-zinc-800 rounded-xl flex flex-col items-center justify-center p-4">
                                            <div className="w-full max-w-[728px] h-[90px] bg-zinc-900 border border-dashed border-zinc-700 rounded-none flex items-center justify-center text-zinc-700 text-xs font-mono">
                                                728 x 90
                                            </div>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <div className="flex justify-between items-end">
                                            <p className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Mobile / Compact Context (&lt; 760px Content Width)</p>
                                            <p className="text-[10px] font-mono text-zinc-600">320 x 50 Slim Banner</p>
                                        </div>
                                        <div className="w-full bg-zinc-950 border border-zinc-800 rounded-xl flex flex-col items-center justify-center p-4">
                                            <div className="w-[320px] h-[50px] bg-zinc-900 border border-dashed border-zinc-700 rounded-none flex items-center justify-center text-zinc-700 text-xs font-mono">
                                                320 x 50
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            <div className="p-8 bg-primary/5 rounded-xl border border-primary/20">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-primary mb-4`}>Figma Design Specifications</h3>
                                <p className="text-sm text-zinc-300 leading-relaxed mb-6">
                                    If custom promotional graphics are created for future Zcene banner placements in Figma, use the following specifications to ensure crisp retina rendering across displays.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                    <div className="space-y-4">
                                        <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Mobile / Compact (320x50)</h4>
                                        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                            <p className="text-xs text-zinc-400 mb-1">Figma Frame Size (2x Retina):</p>
                                            <p className="text-lg font-medium text-white">640 x 100 px</p>
                                        </div>
                                    </div>
                                    <div className="space-y-4">
                                        <h4 className="text-xs font-semibold text-zinc-500 uppercase tracking-widest">Desktop / Wide (728x90)</h4>
                                        <div className="bg-zinc-950 p-4 rounded-xl border border-zinc-800">
                                            <p className="text-xs text-zinc-400 mb-1">Figma Frame Size (2x Retina):</p>
                                            <p className="text-lg font-medium text-white">1456 x 180 px</p>
                                        </div>
                                    </div>
                                </div>
                                <div className="mt-8 pt-6 border-t border-primary/10 grid grid-cols-1 md:grid-cols-3 gap-6">
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Background</p>
                                        <p className="text-xs text-zinc-300">Use <code className="text-primary">#111113</code> to match the Zcene dark theme.</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Typography</p>
                                        <p className="text-xs text-zinc-300">Use <strong>Poppins</strong> for all banner text elements.</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Brand Color</p>
                                        <p className="text-xs text-zinc-300">Accent with <code className="text-primary">#F6E468</code> for primary calls to action.</p>
                                    </div>
                                </div>
                            </div>

                            <div id="magazine-view" className="p-8 bg-zinc-900/50 rounded-xl border border-zinc-800 scroll-mt-6">
                                <h3 className={`${TypographyTokens.docsSubsectionTitle} text-white mb-4`}>Technical Implementation Details (Archived)</h3>
                                <p className="text-sm text-zinc-400 leading-relaxed mb-6">
                                    To prevent <strong>Cumulative Layout Shift (CLS)</strong> if banner units are ever re-introduced, mobile containers should reserve <strong>min-height: 50px</strong> inside a high-contrast <strong>bg-[#18181b]</strong> footer wrapper with zero vertical padding, while public landing banners scale up to <strong>min-height: 90px</strong> on wide viewports.
                                </p>
                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Component</p>
                                        <code className="text-xs text-primary font-mono">AdSenseUnit.tsx</code>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Integration</p>
                                        <p className="text-xs text-zinc-300">Dual-instance rendering with unique keys for zero-artifact swapping.</p>
                                    </div>
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest">Status</p>
                                        <p className="text-xs text-amber-300 font-mono">Inactive in V50.0 workspace</p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>
        </DocsPageShell>
    );
};