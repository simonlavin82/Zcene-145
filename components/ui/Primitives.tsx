import React from 'react';
import { View } from '../../types';
import { Check, ArrowLeft } from 'lucide-react';

export { ToolbarSearch } from './ToolbarSearch';
export type { ToolbarSearchProps } from './ToolbarSearch';
export { RailTooltip } from './RailTooltip';
export type { RailTooltipProps } from './RailTooltip';
export { ZineViewMenu } from './ZineViewMenu';
export type {
  ZineViewMenuProps,
  ZineSortBy,
  ZineTypeFilter,
  ZineTypeCounts,
  ZineSceneOption,
  ZineOverlapOption,
} from './ZineViewMenu';
export { PinSlotPopover } from './PinSlotPopover';
export type { PinSlotPopoverProps } from './PinSlotPopover';
export { StickyNotePopover } from './StickyNotePopover';
export type { StickyNotePopoverProps } from './StickyNotePopover';
export { PersonalNoteComposer } from './PersonalNoteComposer';
export type {
  PersonalNoteComposerProps,
  PersonalNoteComposerHandle,
} from './PersonalNoteComposer';
export {
  MarkerAnnotationSurface,
  MarkerLoop,
  MarkerUnderline,
  MARKER_LOOP_PATHS,
  MARKER_UNDERLINE_PATHS,
  MAX_VISIBLE_MARKER_STROKES,
  selectVisibleMarkers,
} from './MarkerAnnotation';
export type {
  MarkerAnnotationLayer,
  MarkerInkActivatePayload,
  MarkerAnnotationSurfaceProps,
  MarkerLoopProps,
  MarkerUnderlineProps,
} from './MarkerAnnotation';
export {
  MarkerInkPopover,
  useMarkerSoloDismissal,
  MARKER_TAP_MOVE_THRESHOLD_PX,
} from './MarkerInkPopover';
export type { MarkerInkPopoverProps } from './MarkerInkPopover';

// --- Layout Primitives & Sizings ---

export const LayoutSizes = {
  topHeader: 'h-16', // Restored roomier height for the main project header
  headerBar: 'h-12', // Universal strict standard for all structural panel/control bars
  controlBar: 'h-9', // Exact token alignment for toolbar toggles and dropdown buttons
  panelRadius: 'rounded-2xl', // Standardized radius for primary layout panels
  modalRadius: 'rounded-2xl', // Standardized radius for modal containers
  shellRailX: 'px-4', // Tier 1: Fluid App Shell chrome rail (16px)
  workspaceFrame: 'px-4 pb-4 gap-4', // Tier 1: Desktop workspace bento frame (16px outer, bottom, and gutters)
  subpageContainer: 'container mx-auto px-4 sm:px-6 lg:px-8', // Tier 2: Centered subpages and docs shells
  zineCanvasPadding: 'px-4 md:px-6 lg:px-8', // Tier 2: Editorial Zine spread outer margin
  zineEditorialMax: 'max-w-[1400px] mx-auto', // Tier 2: Editorial Zine spread max width
};

// --- Floating Canvas Controls ---

export const CanvasControlBaseStyles =
  'w-9 h-9 rounded-xl border shadow-xl transition-all flex flex-shrink-0 items-center justify-center cursor-pointer active:scale-90';

export const CanvasControlStyles =
  `${CanvasControlBaseStyles} bg-zinc-900/95 md:bg-zinc-900/80 md:backdrop-blur-md border-zinc-700 text-zinc-400 hover:text-white`;

export const CanvasControlActiveStyles =
  `${CanvasControlBaseStyles} bg-zinc-800 border-zinc-600 text-white`;

export const CanvasSceneJumpSelectedStyles =
  `${CanvasControlBaseStyles} bg-zinc-900/95 md:bg-zinc-900/80 md:backdrop-blur-md border-zinc-700 text-primary`;

export const CanvasSceneJumpActiveStyles = CanvasSceneJumpSelectedStyles;

// --- Collapsed Rail Ghost Controls ---

export const RailGhostButtonBaseStyles =
  'w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-xl bg-transparent hover:bg-zinc-800 active:bg-zinc-800 active:scale-95 transition-[color,background-color,transform] leading-none cursor-pointer touch-manipulation disabled:opacity-25 disabled:pointer-events-none select-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70';

export const RailGhostButtonStyles =
  `${RailGhostButtonBaseStyles} text-zinc-400 hover:text-white active:text-white`;

export const RailGhostButtonSelectedStyles =
  `${RailGhostButtonBaseStyles} text-primary active:text-primary`;

export const RailGhostButtonActiveStyles = RailGhostButtonSelectedStyles;

// --- Header & Mobile Ghost Icon Controls ---

export const HeaderGhostIconButtonBaseStyles =
  "w-9 h-9 flex flex-shrink-0 items-center justify-center rounded-xl bg-transparent border border-transparent active:scale-95 transition-[color,background-color,transform] leading-none cursor-pointer pointer-events-auto touch-manipulation select-none relative before:absolute before:inset-[-4px] before:content-[''] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70";

export const HeaderGhostIconButtonStyles =
  `${HeaderGhostIconButtonBaseStyles} text-zinc-400 hover:text-white hover:bg-zinc-800 active:text-white active:bg-zinc-800`;

export const HeaderGhostIconButtonOpenStyles =
  `${HeaderGhostIconButtonBaseStyles} text-white bg-zinc-800`;

// --- Connections Legend & Scene Visibility Primitives ---

export const LegendPillTokens = {
  container: `flex flex-col border border-zinc-700 bg-zinc-900/95 md:bg-zinc-900/90 md:backdrop-blur-md p-2 shadow-2xl rounded-[20px] max-w-full`,
  row: 'flex flex-nowrap justify-center items-center gap-2',
  entityPillBase: 'h-8 inline-flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-all select-none whitespace-nowrap cursor-pointer',
  entityPillActive: 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:border-zinc-600 hover:text-white',
  entityPillDimmed: 'bg-zinc-900/40 border-zinc-800/70 text-zinc-400 opacity-40 hover:opacity-60',
  drawerToggleBase: 'relative w-8 h-8 rounded-xl border inline-flex items-center justify-center transition-all cursor-pointer shrink-0',
  drawerToggleExpanded: 'bg-zinc-800 border-zinc-600 text-white',
  drawerToggleIdle: 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white hover:border-zinc-600 hover:bg-zinc-800',
  compactDrawer: `w-[304px] max-w-[calc(100vw-2rem)] max-h-[65vh] overflow-y-auto border border-zinc-700 bg-zinc-900/98 md:backdrop-blur-xl p-2 shadow-2xl rounded-[20px]`,
  compactEntityGrid: 'grid grid-cols-2 gap-2',
  compactEntityItemBase: 'h-8 flex items-center gap-1.5 px-2.5 rounded-xl border text-xs font-medium transition-all cursor-pointer',
  compactEntityItemActive: 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:border-zinc-600 hover:text-white',
  compactEntityItemDimmed: 'bg-zinc-900/40 border-zinc-800/70 text-zinc-400 opacity-40 hover:opacity-60',
  sceneList: 'pt-2 flex flex-wrap gap-1.5',
  compactSceneGrid: 'pt-2 grid grid-cols-2 gap-2',
};

export interface LegendCompoundPillProps {
  sceneKey: string;
  displayName: string;
  duplicateCount: number;
  isSceneDimmed: boolean;
  isDuplicatesDimmed: boolean;
  isLastVisibleScene?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  onToggleDimScene?: (sceneKey: string) => void;
  onToggleDimDuplicates?: (sceneKey: string) => void;
}

export const LegendCompoundPill: React.FC<LegendCompoundPillProps> = ({
  sceneKey,
  displayName,
  duplicateCount,
  isSceneDimmed,
  isDuplicatesDimmed,
  isLastVisibleScene = false,
  compact = false,
  fullWidth = false,
  onToggleDimScene,
  onToggleDimDuplicates,
}) => {
  const hasDuplicates = duplicateCount > 0;
  const suffix = compact ? '-compact' : '';
  const isDupDisabled = isSceneDimmed || !hasDuplicates;
  const sceneTitle = isLastVisibleScene
    ? 'At least one scene must stay visible'
    : isSceneDimmed
      ? `Show ${displayName} on map`
      : `Dim ${displayName} on map`;
  const artistNoun = duplicateCount === 1 ? 'artist' : 'artists';
  const dupTitle = isSceneDimmed
    ? 'Scene is already dimmed on map'
    : isDuplicatesDimmed
      ? `Show ${duplicateCount} duplicate ${artistNoun} in ${displayName}`
      : `Dim ${duplicateCount} duplicate ${artistNoun} in ${displayName}`;

  return (
    <div
      data-testid={`legend-scene-row-${sceneKey}${suffix}`}
      data-dimmed={isSceneDimmed ? 'true' : 'false'}
      data-dim-duplicates={isDuplicatesDimmed ? 'true' : 'false'}
      className={`${fullWidth ? 'w-full min-w-0 justify-between flex' : 'w-fit max-w-full inline-flex'} h-8 items-center gap-1.5 rounded-xl border pl-2.5 ${
        hasDuplicates ? 'pr-1.5' : 'pr-2.5'
      } text-xs font-medium transition-all select-none ${
        isSceneDimmed
          ? LegendPillTokens.entityPillDimmed
          : LegendPillTokens.entityPillActive
      }`}
    >
      <button
        type="button"
        data-testid={`legend-dim-scene-${sceneKey}${suffix}`}
        disabled={isLastVisibleScene}
        title={sceneTitle}
        aria-label={sceneTitle}
        aria-pressed={isSceneDimmed}
        onClick={(e) => {
          e.stopPropagation();
          if (isLastVisibleScene) return;
          onToggleDimScene?.(sceneKey);
        }}
        className={`inline-flex items-center ${fullWidth ? 'flex-1 min-w-0' : 'min-w-0'} h-full text-left focus:outline-none ${
          isLastVisibleScene ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        <span className={fullWidth ? 'block truncate' : 'max-w-[140px] truncate'}>{displayName}</span>
      </button>

      {hasDuplicates && (
        <button
          type="button"
          data-testid={`legend-dim-duplicates-${sceneKey}${suffix}`}
          disabled={isDupDisabled}
          title={dupTitle}
          aria-label={dupTitle}
          aria-pressed={isDuplicatesDimmed && !isSceneDimmed}
          onClick={(e) => {
            e.stopPropagation();
            if (isDupDisabled) return;
            onToggleDimDuplicates?.(sceneKey);
          }}
          className={`h-5 px-1.5 rounded-md border inline-flex items-center gap-1 text-[10px] font-mono leading-none shrink-0 transition-all ${
            isDupDisabled
              ? 'bg-zinc-950/50 border-zinc-800 text-zinc-500 cursor-not-allowed'
              : isDuplicatesDimmed
                ? 'bg-zinc-950/60 border-zinc-700/50 text-zinc-500 opacity-40 hover:opacity-65 cursor-pointer'
                : 'bg-zinc-900/90 border-zinc-600/80 text-zinc-200 hover:border-zinc-500 hover:text-white cursor-pointer'
          }`}
        >
          <span className="material-symbols-outlined !text-[13px] leading-none">join_inner</span>
          <span>{duplicateCount}</span>
        </button>
      )}
    </div>
  );
};

// --- Input Primitives & Sizings ---

export const InputSizes = {
  sm: {
    base: 'py-1.5 text-xs',
    search: 'py-1.5 pl-8 pr-10 text-xs',
    magazineSearch: 'py-1.5 pl-8 pr-10 text-xs',
    iconBtn: 'w-6 h-6 rounded-[8px]',
    icon: '!text-[14px]',
    leftIcon: '!text-[16px] left-2.5 z-10 pointer-events-none',
    select: 'py-1.5 pl-3 pr-8 text-xs',
    selectIcon: '!text-[16px] right-2',
  },
  md: {
    base: 'h-10 py-2 text-sm',
    search: 'h-10 py-2 pl-4 pr-12 text-sm',
    magazineSearch: 'h-10 py-2 pl-10 pr-12 text-sm',
    iconBtn: 'w-8 h-8 rounded-[10px]',
    icon: '!text-[18px]',
    leftIcon: '!text-[18px] left-3 z-10 pointer-events-none',
    select: 'h-10 py-2 pl-4 pr-10 text-sm',
    selectIcon: '!text-[18px] right-3',
  },
};

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  variant?: 'sm' | 'md';
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ variant = 'md', className = '', ...props }, ref) => {
    const size = InputSizes[variant];
    return (
      <input
        autoComplete="off"
        data-1p-ignore="true"
        data-lpignore="true"
        ref={ref}
        className={`w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none ${size.base} px-4 ${className}`}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export interface CheckboxProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: React.ReactNode;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className = '', label, ...props }, ref) => {
    return (
      <label className={`flex items-start gap-3 cursor-pointer group ${className}`}>
        <div className="relative flex items-center justify-center mt-0.5">
          <input
            type="checkbox"
            ref={ref}
            className="peer sr-only"
            {...props}
          />
          <div className="w-4 h-4 rounded border border-zinc-600 bg-transparent flex items-center justify-center transition-all peer-checked:bg-primary/10 peer-checked:border-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-zinc-900 group-hover:border-zinc-500 peer-checked:group-hover:border-primary/90 [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100">
            <Check className="w-3 h-3 text-primary transition-opacity" strokeWidth={3} />
          </div>
        </div>
        {label && <span className="text-sm text-zinc-400 leading-snug">{label}</span>}
      </label>
    );
  }
);
Checkbox.displayName = 'Checkbox';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'accent' | 'secondary' | 'outline' | 'ghost' | 'destructive';
  size?: 'sm' | 'md' | 'toolbar';
  /** Applies -4px optical edge trim on the icon side to offset glyph side-bearings (default: 'none'). */
  iconPosition?: 'none' | 'left' | 'right';
  fullWidth?: boolean;
}

export const ButtonOpticalPadding: Record<
  NonNullable<ButtonProps['size']>,
  Record<NonNullable<ButtonProps['iconPosition']>, string>
> = {
  sm: {
    none: 'px-3.5 gap-1.5',
    left: 'pl-2.5 pr-3.5 gap-1.5',
    right: 'pl-3.5 pr-2.5 gap-1.5',
  },
  md: {
    none: 'px-6 gap-2',
    left: 'pl-5 pr-6 gap-2',
    right: 'pl-6 pr-5 gap-2',
  },
  toolbar: {
    none: 'px-4 gap-1.5',
    left: 'pl-3 pr-4 gap-1.5',
    right: 'pl-4 pr-3 gap-1.5',
  },
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      iconPosition = 'none',
      fullWidth = false,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    const base =
      'font-medium transition-[color,background-color,border-color,opacity,transform] touch-manipulation flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100 active:scale-95 shrink-0 leading-none';
    const sizes: Record<NonNullable<ButtonProps['size']>, string> = {
      sm: 'h-8 text-xs rounded-xl',
      md: "h-9 text-sm rounded-xl relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none",
      toolbar: 'h-9 text-sm rounded-xl',
    };
    const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
      primary: 'bg-white text-brand-black hover:opacity-90',
      accent: 'border border-primary/70 text-primary bg-primary/10 hover:bg-primary/20 hover:border-primary',
      secondary: 'border border-zinc-700 text-zinc-400 bg-zinc-900 hover:text-white hover:border-zinc-600 hover:bg-zinc-800',
      outline: 'border border-white bg-transparent text-white hover:bg-white/10',
      ghost: 'bg-transparent hover:bg-zinc-800/50 text-zinc-400 hover:text-white',
      destructive: 'bg-red-500 hover:bg-red-600 text-white',
    };
    return (
      <button
        ref={ref}
        className={`${base} ${sizes[size]} ${ButtonOpticalPadding[size][iconPosition]} ${variants[variant]}${fullWidth ? ' w-full' : ''}${className ? ` ${className}` : ''}`}
        {...props}
      >
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';

export interface ContextualIndicatorProps extends React.HTMLAttributes<HTMLSpanElement> {
  size?: 'sm' | 'md' | 'lg';
  state?: 'action' | 'passive' | 'on-light';
}

export const ContextualIndicator: React.FC<ContextualIndicatorProps> = ({
  size = 'md',
  state = 'action',
  className = '',
  children,
  ...props
}) => {
  const sizes: Record<NonNullable<ContextualIndicatorProps['size']>, string> = {
    sm: 'h-[18px] min-w-[18px] px-1 rounded-[5px] text-[9px] font-bold border',
    md: 'h-5 min-w-5 px-1 rounded-md text-[9px] font-bold border',
    lg: 'h-8 min-w-8 px-1.5 rounded-lg text-sm font-semibold border-2',
  };
  const states: Record<NonNullable<ContextualIndicatorProps['state']>, string> = {
    action: 'bg-zinc-900 text-white border-white/20',
    passive: 'bg-zinc-800 text-zinc-500 border-zinc-700',
    'on-light': 'bg-transparent text-brand-black border-brand-black',
  };
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center leading-none transition-all duration-300 ${sizes[size]} ${states[state]}${className ? ` ${className}` : ''}`}
      {...props}
    >
      {children}
    </span>
  );
};

export type PillTone = 'neutral' | 'primary' | 'success' | 'warning' | 'danger';
export type PillVariant = 'soft' | 'outlined' | 'recessed';
export type PillSize = 'xs' | 'sm';

export interface PillProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: PillTone;
  variant?: PillVariant;
  size?: PillSize;
  mono?: boolean;
  preserveCase?: boolean;
}

export const Pill: React.FC<PillProps> = ({
  tone = 'neutral',
  variant = 'soft',
  size = 'sm',
  mono = false,
  preserveCase = false,
  className = '',
  children,
  ...props
}) => {
  const isOutlined = variant === 'outlined';
  const sizeClasses: Record<PillSize, string> = {
    xs: preserveCase
      ? `h-[18px] px-2 text-[10px] tracking-normal pb-px ${isOutlined ? 'leading-[15px]' : 'leading-[17px]'}`
      : `h-[18px] px-2 text-[9px] tracking-wider ${isOutlined ? 'leading-[16px]' : 'leading-[18px]'}`,
    sm: preserveCase
      ? `h-5 px-2.5 text-[11px] tracking-normal pb-px ${isOutlined ? 'leading-[17px]' : 'leading-[19px]'}`
      : `h-5 px-2.5 text-[10px] tracking-widest ${isOutlined ? 'leading-[18px]' : 'leading-[20px]'}`,
  };
  const typography = preserveCase ? 'font-medium normal-case' : 'font-semibold uppercase';
  const styles: Record<PillTone, Record<PillVariant, string>> = {
    neutral: {
      soft: 'bg-zinc-800/60 text-zinc-300',
      outlined: 'bg-zinc-900/80 text-zinc-300 border border-zinc-700/70',
      recessed: 'bg-zinc-900/70 text-zinc-200',
    },
    primary: {
      soft: 'bg-primary/15 text-primary',
      outlined: 'bg-primary/15 text-primary border border-primary/30',
      recessed: 'bg-primary/15 text-primary',
    },
    success: {
      soft: 'bg-emerald-500/20 text-emerald-300',
      outlined: 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30',
      recessed: 'bg-emerald-500/20 text-emerald-300',
    },
    warning: {
      soft: 'bg-amber-500/20 text-amber-300',
      outlined: 'bg-amber-500/15 text-amber-300 border border-amber-500/30',
      recessed: 'bg-amber-500/20 text-amber-300',
    },
    danger: {
      soft: 'bg-rose-500/20 text-rose-300',
      outlined: 'bg-rose-500/15 text-rose-300 border border-rose-500/30',
      recessed: 'bg-rose-500/20 text-rose-300',
    },
  };

  return (
    <span
      className={`inline-block box-border align-middle text-center rounded-full ${typography} whitespace-nowrap select-none max-w-full truncate ${sizeClasses[size]} ${styles[tone][variant]}${mono ? ' font-mono' : ''}${className ? ` ${className}` : ''}`}
      {...props}
    >
      {children}
    </span>
  );
};

export interface BackButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label?: string;
  onClose?: () => void;
  onNavigate?: (view: any) => void;
  fallbackView?: any;
}

export const BackButton: React.FC<BackButtonProps> = ({
  label = 'Back',
  onClick,
  onClose,
  onNavigate,
  fallbackView = View.Dashboard,
  className = '',
  ...props
}) => {
  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (onClick) {
      onClick(e);
      return;
    }
    if (onClose) {
      onClose();
      return;
    }
    if (onNavigate) {
      onNavigate(fallbackView);
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`${HeaderGhostIconButtonStyles}${className ? ` ${className}` : ''}`}
      title={label}
      aria-label={label}
      {...props}
    >
      <ArrowLeft size={18} strokeWidth={2} className="shrink-0 pointer-events-none" />
    </button>
  );
};

// --- 2-Tier Link System ---

export const LINK_INLINE_CLASS =
  'text-primary hover:underline decoration-primary/70 underline-offset-4 transition-colors cursor-pointer focus-visible:outline-none focus-visible:underline';

export const LINK_UTILITY_CLASS =
  'text-zinc-400 hover:text-white hover:underline active:text-white underline-offset-4 decoration-zinc-500 transition-colors cursor-pointer focus-visible:outline-none focus-visible:text-white focus-visible:underline';

export type CalloutTone = 'info' | 'positive' | 'warning' | 'error';
export type CalloutDensity = 'default' | 'compact';

export interface CalloutProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  tone: CalloutTone;
  title?: React.ReactNode;
  icon?: React.ReactNode | null;
  action?: React.ReactNode;
  onDismiss?: () => void;
  density?: CalloutDensity;
  /** Renders an edge-to-edge full-bleed strip (e.g., stacked above a ModalFooter) using top border only. */
  flush?: boolean;
}

const CALLOUT_TONE_STYLES: Record<
  CalloutTone,
  { container: string; icon: string; title: string; defaultIcon: string }
> = {
  info: {
    container: 'bg-sky-500/10 border-sky-500/30',
    icon: 'text-sky-400',
    title: 'text-sky-300',
    defaultIcon: 'info',
  },
  positive: {
    container: 'bg-emerald-500/10 border-emerald-500/30',
    icon: 'text-emerald-400',
    title: 'text-emerald-300',
    defaultIcon: 'check_circle',
  },
  warning: {
    container: 'bg-amber-500/10 border-amber-500/30',
    icon: 'text-amber-400',
    title: 'text-amber-300',
    defaultIcon: 'warning',
  },
  error: {
    container: 'bg-red-500/10 border-red-500/30',
    icon: 'text-red-400',
    title: 'text-red-300',
    defaultIcon: 'error',
  },
};

export const Callout = React.forwardRef<HTMLDivElement, CalloutProps>(
  (
    {
      tone,
      title,
      icon,
      action,
      onDismiss,
      density = 'default',
      flush = false,
      role,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    const toneStyle = CALLOUT_TONE_STYLES[tone];
    const isCompact = density === 'compact';
    const resolvedRole = role ?? (tone === 'error' ? 'alert' : 'status');
    const resolvedIcon =
      icon === null ? null : icon !== undefined ? icon : (
        <span
          aria-hidden="true"
          className={`material-symbols-outlined ${toneStyle.icon} ${
            isCompact ? '!text-[16px]' : '!text-[18px]'
          } mt-0.5 shrink-0`}
        >
          {toneStyle.defaultIcon}
        </span>
      );
    const frameClass = flush
      ? `rounded-none border-x-0 border-b-0 border-t px-4 sm:px-5 py-2.5 ${isCompact ? 'gap-2' : 'gap-2.5'}`
      : isCompact
        ? 'border rounded-lg p-2.5 gap-2'
        : 'border rounded-xl p-3.5 gap-2.5';

    return (
      <div
        ref={ref}
        role={resolvedRole}
        className={`text-xs leading-relaxed text-zinc-200 flex flex-wrap sm:flex-nowrap items-start justify-between ${frameClass} ${toneStyle.container}${className ? ` ${className}` : ''}`}
        {...props}
      >
        <div className={`flex items-start min-w-0 flex-1 ${isCompact ? 'gap-2' : 'gap-2.5'}`}>
          {resolvedIcon}
          <div className="min-w-0 flex-1 space-y-1">
            {title !== undefined && title !== null && title !== '' && (
              <div className={`font-semibold leading-snug ${toneStyle.title}`}>{title}</div>
            )}
            <div className="min-w-0">{children}</div>
          </div>
        </div>
        {(action || onDismiss) && (
          <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
            {action}
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                aria-label="Dismiss notice"
                className="w-6 h-6 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined !text-[14px]">close</span>
              </button>
            )}
          </div>
        )}
      </div>
    );
  }
);
Callout.displayName = 'Callout';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  variant?: 'sm' | 'md';
}

export const Select: React.FC<SelectProps> = ({ variant = 'md', className = '', children, ...props }) => {
  const size = InputSizes[variant];

  return (
    <div className="relative">
      <select
        className={`w-full appearance-none rounded-xl border border-zinc-700 bg-zinc-950 text-zinc-300 focus:ring-1 focus:ring-primary focus:outline-none cursor-pointer ${size.select} ${className}`}
        {...props}
      >
        {children}
      </select>
      <span className={`material-symbols-outlined pointer-events-none absolute top-1/2 -translate-y-1/2 text-zinc-400 ${size.selectIcon}`}>
        arrow_drop_down
      </span>
    </div>
  );
};
