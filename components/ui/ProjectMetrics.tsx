import React from 'react';
import { formatSystemTimestampParts } from '../../utils/formatters';
import { DATA_TABLE_TOKENS } from './DataTable';
import { HairlineDivider, HairlineRow } from './HairlineRow';
import { Pill } from './Primitives';

export const PROJECT_TABLE_COLUMNS = [
  { key: 'title', label: 'Title', align: 'left' as const, headerClassName: 'pl-4 pr-3' },
  { key: 'modified', label: 'Modified', align: 'left' as const, headerClassName: 'px-3 whitespace-nowrap' },
  { key: 'scenes', label: 'Scenes', align: 'center' as const, headerClassName: 'px-2.5 whitespace-nowrap' },
  { key: 'roots', label: 'Roots', align: 'center' as const, headerClassName: 'px-2.5 whitespace-nowrap' },
  { key: 'artists', label: 'Artists', align: 'center' as const, headerClassName: 'px-2.5 whitespace-nowrap' },
  { key: 'labels', label: 'Labels', align: 'center' as const, headerClassName: 'px-2.5 whitespace-nowrap' },
  { key: 'deepCuts', label: 'Deep Cuts', align: 'center' as const, headerClassName: 'px-2.5 whitespace-nowrap' },
  { key: 'status', label: 'Status', align: 'center' as const, headerClassName: 'px-3 whitespace-nowrap' },
  { key: 'actions', label: 'Actions', align: 'right' as const, headerClassName: 'pl-2 pr-4 whitespace-nowrap' },
] as const;

export interface ProjectTableMetricValueProps {
  value: number | null | undefined;
  mutedWhenZero?: boolean;
}

export const ProjectTableMetricValue: React.FC<ProjectTableMetricValueProps> = ({
  value,
  mutedWhenZero = false,
}) => {
  const isMuted = value === null || value === undefined || (mutedWhenZero && value <= 0);
  if (isMuted) {
    return <span className={`${DATA_TABLE_TOKENS.monoCell} text-zinc-600`}>-</span>;
  }
  return <span className={`${DATA_TABLE_TOKENS.monoCell} font-medium text-zinc-300`}>{value}</span>;
};

export interface ProjectCardMetricRowsProps {
  sceneCount: number;
  rootArtistsCount: number;
  recommendedCount: number;
  labelCount: number;
  deepCutsCount: number;
  showResults: boolean;
}

const formatMetricItem = (count: number, singular: string, plural: string) => (
  <span className="inline-flex items-baseline gap-1 min-w-0 shrink-0">
    <span className="text-white font-semibold tabular-nums">{count}</span>
    <span className="text-[10px] text-zinc-100/90 font-normal tracking-wide">
      {count === 1 ? singular : plural}
    </span>
  </span>
);

/**
 * Option B flat-card editorial metrics: two compact single-line hairline rows
 * (scope on row 1, results on row 2) with zero capsule fills or gradients.
 */
export const ProjectCardMetricRows: React.FC<ProjectCardMetricRowsProps> = ({
  sceneCount,
  rootArtistsCount,
  recommendedCount,
  labelCount,
  deepCutsCount,
  showResults,
}) => {
  const safeSceneCount = sceneCount || 1;
  const scopeItems: React.ReactNode[] = [
    formatMetricItem(safeSceneCount, 'SCENE', 'SCENES'),
    formatMetricItem(rootArtistsCount, 'ROOT', 'ROOTS'),
  ];

  const resultItems: React.ReactNode[] = [
    formatMetricItem(recommendedCount, 'ARTIST', 'ARTISTS'),
    labelCount > 0 ? formatMetricItem(labelCount, 'LABEL', 'LABELS') : null,
    formatMetricItem(deepCutsCount, 'DEEP CUT', 'DEEP CUTS'),
  ];

  return (
    <div
      data-testid="project-card-metric-rows"
      className="flex flex-col gap-1.5 [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]"
    >
      <HairlineRow
        dividerClassName="border-white/35"
        gapClassName="gap-2"
        className="text-[11px] font-mono leading-tight tracking-wider uppercase text-zinc-100 whitespace-nowrap overflow-hidden"
        items={scopeItems}
      />
      {showResults && (
        <HairlineRow
          dividerClassName="border-white/35"
          gapClassName="gap-1.5"
          className="text-[11px] font-mono leading-tight tracking-wide uppercase text-zinc-100 whitespace-nowrap overflow-hidden"
          items={resultItems}
        />
      )}
    </div>
  );
};

export interface ProjectTimestampDisplayProps {
  timestamp?: any;
  formattedDate?: string;
  prefix?: string;
  dividerClassName?: string;
  className?: string;
}

/**
 * Renders date and time separated by a print-safe 1px `border-l` hairline.
 * Falls back to splitting `formattedDate` on bullet separator for legacy callers.
 */
export const ProjectTimestampDisplay: React.FC<ProjectTimestampDisplayProps> = ({
  timestamp,
  formattedDate,
  prefix,
  dividerClassName = 'border-zinc-700/80',
  className = '',
}) => {
  let parts = timestamp ? formatSystemTimestampParts(timestamp) : null;
  if (!parts && formattedDate && formattedDate.includes(' • ')) {
    const [rawDate, rawTime] = formattedDate.split(' • ');
    const date = rawDate?.trim();
    const time = rawTime?.trim();
    if (date && time) {
      parts = { date, time };
    }
  }

  if (!parts) {
    return (
      <span className={className || undefined}>
        {formattedDate || 'New Project'}
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 min-w-0 ${className}`.trim()}>
      {prefix ? <span>{prefix}</span> : null}
      <span className="tabular-nums">{parts.date}</span>
      <HairlineDivider className={dividerClassName} />
      <span className="tabular-nums">{parts.time}</span>
    </span>
  );
};

export interface ProjectStatusBadgeProps {
  status?: string;
  isActiveCuration?: boolean;
  daysLeft?: number;
  variant?: 'card' | 'table';
}

export const ProjectStatusBadge: React.FC<ProjectStatusBadgeProps> = ({
  status,
  isActiveCuration = false,
  daysLeft = 30,
  variant = 'table',
}) => {
  if (status === 'trashed') {
    if (variant === 'card') {
      return (
        <Pill
          tone="warning"
          variant="outlined"
          size="xs"
          mono
          className="backdrop-blur-sm w-fit mt-0.5"
        >
          {daysLeft} {daysLeft === 1 ? 'DAY' : 'DAYS'} LEFT
        </Pill>
      );
    }
    return (
      <Pill tone="warning" variant="outlined" size="sm" mono>
        {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
      </Pill>
    );
  }

  if (status === 'curating' || status === 'pending' || isActiveCuration) {
    if (variant === 'card') {
      return (
        <Pill
          tone="warning"
          variant="outlined"
          size="xs"
          className="animate-pulse backdrop-blur-sm w-fit mt-0.5"
        >
          Mapping...
        </Pill>
      );
    }
    return (
      <Pill tone="warning" variant="outlined" size="sm" className="animate-pulse">
        Mapping...
      </Pill>
    );
  }

  if (status === 'failed') {
    if (variant === 'card') {
      return (
        <Pill
          tone="danger"
          variant="outlined"
          size="xs"
          className="backdrop-blur-sm w-fit mt-0.5"
        >
          Failed
        </Pill>
      );
    }
    return (
      <Pill tone="danger" variant="outlined" size="sm">
        Failed
      </Pill>
    );
  }

  if (status === 'completed') {
    if (variant === 'card') {
      return null;
    }
    return (
      <span className="text-xs font-medium text-zinc-400 whitespace-nowrap select-none">
        Mapped
      </span>
    );
  }

  if (variant === 'card') {
    return (
      <Pill
        tone="neutral"
        variant="outlined"
        size="xs"
        mono
        className="backdrop-blur-sm w-fit mt-0.5"
      >
        Unmapped
      </Pill>
    );
  }
  return (
    <Pill tone="neutral" variant="outlined" size="sm">
      Unmapped
    </Pill>
  );
};

export interface ProjectMobileListCardProps {
  title: string;
  formattedDate: string;
  updatedAt?: any;
  sceneCount: number;
  rootArtistsCount: number;
  recommendedCount: number | null;
  labelCount: number | null;
  deepCutsCount: number | null;
  status?: string;
  isActiveCuration?: boolean;
  daysLeft?: number;
  isMenuOpen?: boolean;
  onClick?: () => void;
  actionMenuSlot?: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

export const ProjectMobileListCard: React.FC<ProjectMobileListCardProps> = ({
  title,
  formattedDate,
  updatedAt,
  sceneCount,
  rootArtistsCount,
  recommendedCount,
  labelCount,
  deepCutsCount,
  status,
  isActiveCuration = false,
  daysLeft,
  isMenuOpen = false,
  onClick,
  actionMenuSlot,
  className = '',
  'data-testid': testId,
}) => {
  const stats: { label: string; value: number | null }[] = [
    { label: 'Scenes', value: sceneCount || 1 },
    { label: 'Roots', value: rootArtistsCount },
    { label: 'Artists', value: recommendedCount },
    { label: 'Labels', value: labelCount && labelCount > 0 ? labelCount : null },
    { label: 'Deep Cuts', value: deepCutsCount },
  ];

  const isCompletedQuiet = status === 'completed' && !isActiveCuration;

  return (
    <div
      data-testid={testId}
      onClick={onClick}
      className={`px-3.5 py-3.5 space-y-2.5 transition-colors relative ${
        onClick ? 'cursor-pointer hover:bg-white/5 active:bg-white/10' : ''
      } ${isMenuOpen ? 'z-50' : 'z-0'} ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span title={title} className={`${DATA_TABLE_TOKENS.primaryTitle} truncate leading-snug min-w-0 flex-1`}>
          {title}
        </span>

        {actionMenuSlot && (
          <div
            className={`shrink-0 relative ${isMenuOpen ? 'z-50' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {actionMenuSlot}
          </div>
        )}
      </div>

      {isCompletedQuiet ? (
        <div className="flex items-center gap-2 min-w-0">
          <ProjectTimestampDisplay
            timestamp={updatedAt}
            formattedDate={formattedDate}
            dividerClassName="border-zinc-700/80"
            className="text-[11px] font-mono text-zinc-400 truncate"
          />
          <HairlineDivider className="border-zinc-700/80" />
          <span className="text-[11px] font-sans font-medium text-zinc-400 whitespace-nowrap select-none">
            Mapped
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <ProjectTimestampDisplay
            timestamp={updatedAt}
            formattedDate={formattedDate}
            dividerClassName="border-zinc-700/80"
            className="text-[11px] font-mono text-zinc-400 truncate"
          />
          <ProjectStatusBadge
            status={status}
            isActiveCuration={isActiveCuration}
            daysLeft={daysLeft}
            variant="table"
          />
        </div>
      )}

      <div className="grid grid-cols-5 divide-x divide-zinc-800/60 pt-2.5 border-t border-zinc-800/50 text-center">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0 px-1">
            <span className="block text-[9px] uppercase tracking-wider text-zinc-500 font-sans truncate">
              {stat.label}
            </span>
            {stat.value === null ? (
              <span className="block text-xs font-mono tabular-nums text-zinc-600 mt-0.5">-</span>
            ) : (
              <span className="block text-xs font-mono tabular-nums font-medium text-zinc-200 mt-0.5">
                {stat.value}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
