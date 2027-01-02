import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { SurfaceBorderTokens } from './surfaceTokens';

export type ZineSortBy = 'default' | 'az' | 'za' | 'lineage' | 'sound';
export type ZineTypeFilter = 'all' | 'artist' | 'label';

export interface ZineTypeCounts {
  all: number;
  artists: number;
  labels: number;
}

export interface ZineSceneOption {
  sceneKey: string;
  label: string;
  count: number;
}

export interface ZineOverlapOption {
  overlapKey: string;
  sceneKeys: string[];
  label: string;
  count: number;
}

export interface ZineViewMenuProps {
  scenes: ZineSceneOption[];
  overlaps: ZineOverlapOption[];
  totalCount: number;
  bridgesCount: number;
  selectedScope: string;
  onSelectScope: (nextScope: string) => void;
  typeFilter: ZineTypeFilter;
  onSelectTypeFilter: (nextType: ZineTypeFilter) => void;
  typeCounts: ZineTypeCounts;
  showTypeFilter: boolean;
  sortBy: ZineSortBy;
  onSelectSort: (nextSort: ZineSortBy) => void;
  showLineageSort?: boolean;
  showSoundSort?: boolean;
  onReset: () => void;
  isMobile: boolean;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  inlinePreview?: boolean;
  triggerTestId?: string;
  menuTestId?: string;
}

const TYPE_OPTIONS: Array<{ value: ZineTypeFilter; label: string; countKey: keyof ZineTypeCounts }> = [
  { value: 'all', label: 'All', countKey: 'all' },
  { value: 'artist', label: 'Artists', countKey: 'artists' },
  { value: 'label', label: 'Labels', countKey: 'labels' },
];

const SORT_OPTIONS: Array<{ value: ZineSortBy; label: string; triggerLabel: string }> = [
  { value: 'default', label: 'Default', triggerLabel: 'Default' },
  { value: 'lineage', label: 'Lineage (Closest)', triggerLabel: 'Lineage' },
  { value: 'sound', label: 'Sound (Closest)', triggerLabel: 'Sound' },
  { value: 'az', label: 'A–Z', triggerLabel: 'A–Z' },
  { value: 'za', label: 'Z–A', triggerLabel: 'Z–A' },
];

export const ZineViewMenu: React.FC<ZineViewMenuProps> = ({
  scenes,
  overlaps,
  totalCount,
  bridgesCount,
  selectedScope,
  onSelectScope,
  typeFilter,
  onSelectTypeFilter,
  typeCounts,
  showTypeFilter,
  sortBy,
  onSelectSort,
  showLineageSort = false,
  showSoundSort = false,
  onReset,
  isMobile,
  isOpen,
  onOpenChange,
  inlinePreview = false,
  triggerTestId,
  menuTestId,
}) => {
  const isMultiScene = scenes.length >= 2;
  const hasAnyFilterSection = isMultiScene || showTypeFilter;

  const activeSingleScene = isMultiScene
    ? scenes.find((s) => s.sceneKey === selectedScope) || null
    : null;
  const activeOverlap = isMultiScene
    ? overlaps.find((o) => o.overlapKey === selectedScope) || null
    : null;
  const isAllBridges = isMultiScene && selectedScope === 'bridges:all' && overlaps.length >= 2;
  const isScopeFiltered = Boolean(activeSingleScene || activeOverlap || isAllBridges);
  const isTypeFiltered = showTypeFilter && typeFilter !== 'all';
  const isSorted = sortBy !== 'default';

  const visibleSortOptions = SORT_OPTIONS.filter((opt) => {
    if (opt.value === 'lineage') return showLineageSort;
    if (opt.value === 'sound') return showSoundSort;
    return true;
  });

  const activeTypeOption = TYPE_OPTIONS.find((opt) => opt.value === typeFilter) || TYPE_OPTIONS[0];
  const activeSortOption = visibleSortOptions.find((opt) => opt.value === sortBy) || SORT_OPTIONS[0];
  const activeCount = (isScopeFiltered ? 1 : 0) + (isTypeFiltered ? 1 : 0) + (isSorted ? 1 : 0);
  const hasAnyActive = activeCount > 0;

  useEffect(() => {
    if (!isOpen || inlinePreview) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, inlinePreview, onOpenChange]);

  const leadingIcon = hasAnyFilterSection ? 'tune' : 'swap_vert';

  let triggerLabel: string;
  if (isScopeFiltered) {
    triggerLabel = activeSingleScene
      ? activeSingleScene.label
      : activeOverlap
        ? activeOverlap.label
        : 'All Cross-Scenes';
  } else if (isTypeFiltered) {
    triggerLabel = activeTypeOption.label;
  } else if (isSorted) {
    triggerLabel = activeSortOption.triggerLabel;
  } else {
    triggerLabel = hasAnyFilterSection ? 'Filter' : 'Sort';
  }

  const activeSummaryParts: string[] = [];
  if (isScopeFiltered) {
    activeSummaryParts.push(
      activeSingleScene
        ? activeSingleScene.label
        : activeOverlap
          ? activeOverlap.label
          : 'All Cross-Scenes'
    );
  }
  if (isTypeFiltered) activeSummaryParts.push(activeTypeOption.label);
  if (isSorted) activeSummaryParts.push(activeSortOption.label);

  const triggerTitle = !hasAnyFilterSection
    ? isSorted
      ? `Sorted ${activeSortOption.label}`
      : 'Sort Deep Cuts'
    : hasAnyActive
      ? `Filtered view: ${activeSummaryParts.join(' · ')}`
      : 'Filter & Sort Zine';

  const resolvedTriggerTestId =
    triggerTestId || (isMobile ? 'zine-view-menu-trigger-mobile' : 'zine-view-menu-trigger');
  const resolvedMenuTestId =
    menuTestId || (isMobile ? 'zine-view-menu-sheet' : 'zine-view-menu-popover');

  const rowClassName = (isSelected: boolean) =>
    isMobile
      ? `w-full min-h-[44px] text-left px-3.5 py-2.5 text-sm font-medium rounded-xl flex items-center justify-between gap-2 whitespace-nowrap transition-colors cursor-pointer ${
          isSelected
            ? SurfaceBorderTokens.dropdownOptionSelected
            : 'text-zinc-300 hover:bg-zinc-800/70 hover:text-white'
        }`
      : `w-full text-left px-3 py-2 text-sm font-medium rounded-lg flex items-center justify-between gap-2 whitespace-nowrap transition-colors cursor-pointer ${
          isSelected
            ? SurfaceBorderTokens.dropdownOptionSelected
            : SurfaceBorderTokens.dropdownOptionIdle
        }`;

  const countPillClassName = (isSelected: boolean) =>
    `text-[10px] font-mono px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 border ${
      isSelected
        ? 'bg-zinc-900 border-zinc-700 text-zinc-200'
        : 'bg-zinc-800/80 border-zinc-700/60 text-zinc-400'
    }`;

  const handleSelectScopeAndClose = (nextScope: string) => {
    onSelectScope(nextScope);
    if (!inlinePreview) onOpenChange(false);
  };

  const handleSelectTypeAndClose = (nextType: ZineTypeFilter) => {
    onSelectTypeFilter(nextType);
    if (!inlinePreview) onOpenChange(false);
  };

  const handleSelectSortAndClose = (nextSort: ZineSortBy) => {
    onSelectSort(nextSort);
    if (!inlinePreview) onOpenChange(false);
  };

  const handleResetAndClose = () => {
    onReset();
    if (!inlinePreview) onOpenChange(false);
  };

  const renderMenuSections = () => (
    <div role="listbox" aria-label={hasAnyFilterSection ? 'Filter & Sort Zine' : 'Sort Zine'}>
      <div className="space-y-0.5">
        {hasAnyFilterSection && (
          <p className="px-3 pt-1 pb-1 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Sort Order
          </p>
        )}
        {visibleSortOptions.map((option) => {
          const isSelected = sortBy === option.value;
          return (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              data-testid={`zine-sort-option-${option.value}`}
              onClick={() => handleSelectSortAndClose(option.value)}
              className={rowClassName(isSelected)}
            >
              <span className="min-w-0 truncate">{option.label}</span>
              {isSelected && (
                <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                  check
                </span>
              )}
            </button>
          );
        })}
      </div>

      {hasAnyFilterSection && <div className={`my-2 ${SurfaceBorderTokens.menuDivider}`} />}

      {isMultiScene && (
        <div className="space-y-0.5">
          <p className="px-3 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
            Scenes
          </p>
          <button
            type="button"
            role="option"
            aria-selected={selectedScope === 'all'}
            data-testid="zine-scene-filter-option-all"
            onClick={() => handleSelectScopeAndClose('all')}
            className={rowClassName(selectedScope === 'all')}
          >
            <span className="min-w-0 truncate">All Scenes</span>
            <span className="flex items-center gap-1.5 shrink-0">
              <span className={countPillClassName(selectedScope === 'all')}>{totalCount}</span>
              {selectedScope === 'all' && (
                <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                  check
                </span>
              )}
            </span>
          </button>

          {scenes.map((scene) => {
            const isSelected = selectedScope === scene.sceneKey;
            return (
              <button
                key={scene.sceneKey}
                type="button"
                role="option"
                aria-selected={isSelected}
                data-testid={`zine-scene-filter-option-${scene.sceneKey}`}
                title={scene.label}
                onClick={() => handleSelectScopeAndClose(scene.sceneKey)}
                className={rowClassName(isSelected)}
              >
                <span className="min-w-0 truncate">{scene.label}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className={countPillClassName(isSelected)}>{scene.count}</span>
                  {isSelected && (
                    <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                      check
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {isMultiScene && overlaps.length > 0 && (
        <>
          <div className={`my-2 ${SurfaceBorderTokens.menuDivider}`} />
          <div className="space-y-0.5">
            <p className="px-3 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Cross-Scenes
            </p>
            {overlaps.length >= 2 && (
              <button
                type="button"
                role="option"
                aria-selected={selectedScope === 'bridges:all'}
                data-testid="zine-scene-filter-option-bridges-all"
                onClick={() => handleSelectScopeAndClose('bridges:all')}
                className={rowClassName(selectedScope === 'bridges:all')}
              >
                <span className="min-w-0 truncate">All Cross-Scenes</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <span className={countPillClassName(selectedScope === 'bridges:all')}>
                    {bridgesCount}
                  </span>
                  {selectedScope === 'bridges:all' && (
                    <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                      check
                    </span>
                  )}
                </span>
              </button>
            )}
            {overlaps.map((overlap) => {
              const isSelected = selectedScope === overlap.overlapKey;
              return (
                <button
                  key={overlap.overlapKey}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`zine-scene-filter-option-${overlap.overlapKey}`}
                  title={overlap.label}
                  onClick={() => handleSelectScopeAndClose(overlap.overlapKey)}
                  className={rowClassName(isSelected)}
                >
                  <span className="min-w-0 truncate">{overlap.label}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className={countPillClassName(isSelected)}>{overlap.count}</span>
                    {isSelected && (
                      <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                        check
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {showTypeFilter && (
        <>
          {isMultiScene && <div className={`my-2 ${SurfaceBorderTokens.menuDivider}`} />}
          <div className="space-y-0.5">
            <p className="px-3 pt-0.5 pb-1 text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Type
            </p>
            {TYPE_OPTIONS.map((option) => {
              const isSelected = typeFilter === option.value;
              const optionCount = typeCounts[option.countKey];
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  data-testid={`zine-type-filter-option-${option.value}`}
                  onClick={() => handleSelectTypeAndClose(option.value)}
                  className={rowClassName(isSelected)}
                >
                  <span className="min-w-0 truncate">{option.label}</span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className={countPillClassName(isSelected)}>{optionCount}</span>
                    {isSelected && (
                      <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                        check
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );

  const renderDesktopPanel = () => (
    <div
      role="dialog"
      aria-label={hasAnyFilterSection ? 'Filter & Sort Zine' : 'Sort Zine'}
      data-testid={resolvedMenuTestId}
      className={`${
        inlinePreview ? 'mt-2' : 'absolute left-0 top-full mt-1.5 z-[70]'
      } ${
        hasAnyFilterSection ? 'w-72' : 'w-60'
      } ${SurfaceBorderTokens.dropdownPanel} pointer-events-auto text-left antialiased flex flex-col`}
    >
      <div className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${SurfaceBorderTokens.panelHeaderDivider} rounded-t-xl bg-brand-black shrink-0`}>
        <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500 whitespace-nowrap">
          {hasAnyFilterSection ? 'Filter & Sort' : 'Sort Order'}
        </span>
        {hasAnyActive && (
          <button
            type="button"
            data-testid="zine-view-menu-reset"
            onClick={handleResetAndClose}
            className="text-[10px] font-semibold uppercase tracking-widest text-primary hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Reset
          </button>
        )}
      </div>

      <div
        className={
          inlinePreview
            ? 'rounded-b-xl p-1.5'
            : 'rounded-b-xl max-h-[min(75vh,520px)] overflow-y-auto p-1.5 scrollbar-thin scrollbar-thumb-zinc-800'
        }
      >
        {renderMenuSections()}
      </div>
    </div>
  );

  return (
    <div
      className={`relative ${isMobile ? 'min-w-0 max-w-[151px]' : 'shrink-0'} ${
        isOpen && !isMobile && !inlinePreview ? 'z-[70]' : 'z-10'
      }`}
    >
      <button
        type="button"
        data-testid={resolvedTriggerTestId}
        onClick={() => onOpenChange(!isOpen)}
        aria-haspopup={isMobile ? 'dialog' : 'listbox'}
        aria-expanded={isOpen}
        title={triggerTitle}
        aria-label={triggerTitle}
        className={`relative h-9 rounded-xl text-sm pl-3 pr-2 inline-flex items-center justify-between gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 ${
          isMobile ? 'max-w-full min-w-0' : 'max-w-[220px]'
        } ${
          hasAnyActive
            ? 'border border-primary/60 text-primary bg-primary/10 hover:bg-primary/15'
            : isOpen
              ? `${SurfaceBorderTokens.interactiveChromeOpen} text-white`
              : `${SurfaceBorderTokens.recessedWell} text-zinc-300 hover:border-zinc-600 hover:text-white`
        }`}
      >
        <span className="flex items-center gap-1.5 min-w-0">
          <span
            className={`material-symbols-outlined !text-[18px] shrink-0 ${
              hasAnyActive ? 'text-primary' : 'text-zinc-400'
            }`}
          >
            {leadingIcon}
          </span>
          <span className="truncate font-medium">{triggerLabel}</span>
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {!isMobile && activeCount >= 2 && (
            <span
              data-testid="zine-view-menu-active-badge"
              className="text-[10px] font-mono bg-primary/15 border border-primary/30 text-primary px-1.5 py-0.5 rounded whitespace-nowrap shrink-0 leading-none"
            >
              {activeCount}
            </span>
          )}
          <span
            className={`material-symbols-outlined !text-[18px] shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            } ${hasAnyActive ? 'text-primary' : 'text-zinc-400'}`}
          >
            arrow_drop_down
          </span>
        </span>
        {isMobile && activeCount >= 2 && (
          <span
            data-testid="zine-view-menu-active-dot"
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-zinc-950"
          />
        )}
      </button>

      {/* Desktop Dark Popover (WebKit GPU-safe: zero overflow-hidden on absolute wrapper; single unified scrollable container; renders inline in flow when inlinePreview=true) */}
      {isOpen && !isMobile && (
        <>
          {!inlinePreview && (
            <div className="fixed inset-0 z-10" onClick={() => onOpenChange(false)} />
          )}
          {renderDesktopPanel()}
        </>
      )}

      {/* Mobile Audio-Safe Dark Bottom Sheet (portaled to document.body at z-[10050]; single unified scroll container; never dispatches zcene:stop-audio) */}
      {isOpen &&
        isMobile &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 bg-black/60 z-[10050] flex items-end justify-center p-0 pointer-events-auto print:hidden"
            onClick={() => onOpenChange(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label={hasAnyFilterSection ? 'Filter & Sort Zine' : 'Sort Zine'}
              data-testid={resolvedMenuTestId}
              className="bg-background-dark border-t border-x-0 border-zinc-600 rounded-t-2xl w-full max-w-lg max-h-[80dvh] shadow-2xl flex flex-col overflow-hidden animate-slide-up-sheet"
              style={{ animationDuration: '200ms' }}
              onClick={(e) => e.stopPropagation()}
            >
              <header className="p-3 bg-zinc-900 border-b border-zinc-700 flex items-center justify-between gap-2 rounded-t-2xl shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="material-symbols-outlined !text-[18px] text-primary shrink-0">
                    {leadingIcon}
                  </span>
                  <h3 className="text-sm font-medium text-white truncate">
                    {hasAnyFilterSection ? 'Filter & Sort' : 'Sort Order'}
                  </h3>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {hasAnyActive && (
                    <button
                      type="button"
                      data-testid="zine-view-menu-reset"
                      onClick={handleResetAndClose}
                      className="h-8 px-2.5 inline-flex items-center justify-center rounded-xl text-xs font-medium text-primary hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenChange(false)}
                    aria-label="Close filter and sort menu"
                    className="w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-[18px]">close</span>
                  </button>
                </div>
              </header>

              <div className="flex-1 min-h-0 overflow-y-auto px-3 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-1 scrollbar-thin scrollbar-thumb-zinc-800">
                {renderMenuSections()}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};

export default ZineViewMenu;
