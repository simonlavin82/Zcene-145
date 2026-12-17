import React from 'react';
import { DATA_TABLE_TOKENS } from './DataTable';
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

export interface ProjectMetricPillProps {
  children: React.ReactNode;
  variant?: 'card' | 'table' | 'table-inline';
  muted?: boolean;
}

export const ProjectMetricPill: React.FC<ProjectMetricPillProps> = ({
  children,
  variant = 'table',
  muted = false,
}) => {
  if (variant === 'card') {
    return (
      <Pill
        tone="neutral"
        variant="outlined"
        size="xs"
        mono
        className="px-2 bg-zinc-900/50 border-white/10 text-zinc-300 backdrop-blur-sm"
      >
        {children}
      </Pill>
    );
  }
  if (variant === 'table-inline') {
    return (
      <Pill
        tone="neutral"
        variant="outlined"
        size="sm"
        mono
        className="bg-zinc-900/50 border-white/10 text-zinc-300"
      >
        {children}
      </Pill>
    );
  }
  if (muted) {
    return (
      <Pill
        tone="neutral"
        variant="outlined"
        size="sm"
        mono
        className="px-2.5 bg-zinc-900 border-white/5 text-zinc-600"
      >
        {children}
      </Pill>
    );
  }
  return (
    <Pill
      tone="neutral"
      variant="outlined"
      size="sm"
      mono
      className="px-2.5 bg-zinc-800 border-white/5 text-zinc-400"
    >
      {children}
    </Pill>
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
      <Pill tone="primary" variant="outlined" size="sm">
        Mapped
      </Pill>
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

      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono text-zinc-400 truncate">
          {formattedDate}
        </span>
        <ProjectStatusBadge
          status={status}
          isActiveCuration={isActiveCuration}
          daysLeft={daysLeft}
          variant="table"
        />
      </div>

      <div className="grid grid-cols-5 gap-1 pt-2.5 border-t border-zinc-800/60 text-center">
        {stats.map((stat) => (
          <div key={stat.label} className="min-w-0">
            <span className="block text-[8px] uppercase tracking-wider text-zinc-500 font-sans truncate">
              {stat.label}
            </span>
            {stat.value === null ? (
              <span className="block text-xs font-mono tabular-nums text-zinc-600 mt-0.5">-</span>
            ) : (
              <span className="block text-xs font-mono tabular-nums font-semibold text-zinc-200 mt-0.5">
                {stat.value}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
