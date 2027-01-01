import React from 'react';
import Header from './Header';
import ViewToggle from './ViewToggle';
import { Project, StackItem, UserTaste } from '../types';
import { User } from 'firebase/auth';
import { motion } from 'framer-motion';
import { normalizeArtistId, cleanArtistDisplayName, isNodeInSeedList, getProjectDisplayTitle } from '../services/artistCacheService';


import { formatSystemTimestamp, zceneCategoricalPalette, zceneFallbackColor, getContrastTextColor } from '../utils/formatters';
import { SeedArtistImages } from './SeedArtistImages';
import { ModalBackdrop, ModalContainer, ModalHeader, ModalBody, ModalFooter, ModalCloseButton, MODAL_TITLE_CLASS } from './ui/Dialog';
import { DashboardProjectCard } from './DashboardProjectCard';
import { CreateProjectCard } from './CreateProjectCard';
import { PROFILE_COLORS } from './SharedModals';
import { parseProjectScenes, stripSceneNamespace } from '../shared/multiSceneUtils';
import { computeDisplayProjectCardMetrics } from '../utils/sceneUiUtils';
import { INPUT_LIMITS, clampText } from '../shared/inputLimits';
import { Button, ToolbarSearch, LayoutSizes, HeaderGhostIconButtonStyles, HeaderGhostIconButtonOpenStyles } from './ui/Primitives';
import { HairlineDivider } from './ui/HairlineRow';
import { PROJECT_TABLE_COLUMNS, ProjectTableMetricValue, ProjectStatusBadge, ProjectMobileListCard, ProjectTimestampDisplay } from './ui/ProjectMetrics';
import { DATA_TABLE_TOKENS, ResponsiveTableFrame, useCompactTable } from './ui/DataTable';
import { getDefaultCrateColorForBucket, packCratesForRecentGrid } from '../utils/cratePacking';


interface DashboardProps {
  user: User | null;
  projects: Project[];
  stack: StackItem[];
  isStackNew: boolean;
  onSelectProject: (projectId: string) => void;
  onCreateProject: () => void;
  isCreatingProject?: boolean;
  onDeleteProject: (projectId: string) => void;
  onTrashProject?: (projectId: string) => void;
  onRestoreProject?: (projectId: string) => void;
  onPermanentDeleteProject?: (projectId: string) => void;
  onRenameProject?: (projectId: string, newName: string) => void;
  onLogoClick: () => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
  isProfileOpen: boolean;
  setIsProfileOpen: (open: boolean) => void;
  isDeleteAccountModalOpen: boolean;
  setIsDeleteAccountModalOpen: (open: boolean) => void;
  isSmallScreen: boolean;
  onOpenStack: () => void;
  onNavigate: (path: string) => void;
  isAdmin?: boolean;
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;
  onRestartWalkthrough?: () => void;
  onShareProject?: (project: Project) => void;
  userTaste?: UserTaste;
  onSaveTaste?: (taste: UserTaste) => Promise<void>;
  crateColors?: Record<string, string>;
  onUpdateCrateColor?: (crate: string, color: string) => void;
  onDuplicateProject?: (project: Project) => void;
  tokenBalance?: number;
  activeCuratingProject?: Project | null;
  isActive?: boolean;
}

const Dashboard: React.FC<DashboardProps> = ({
  user,
  projects,
  stack,
  isStackNew,
  onSelectProject,
  onCreateProject,
  isCreatingProject,
  onDeleteProject,
  onTrashProject,
  onRestoreProject,
  onPermanentDeleteProject,
  onRenameProject,
  onLogoClick,
  onLogout,
  onDeleteAccount,
  isProfileOpen,
  setIsProfileOpen,
  isDeleteAccountModalOpen,
  setIsDeleteAccountModalOpen,
  isSmallScreen,
  onOpenStack,
  onNavigate,
  isAdmin,
  isMenuOpen,
  setIsMenuOpen,
  onRestartWalkthrough,
  onShareProject,
  userTaste,
  onSaveTaste,
  crateColors,
  onUpdateCrateColor,
  onDuplicateProject,
  tokenBalance = 0,
  activeCuratingProject,
  isActive = true
}) => {
  const [projectToDelete, setProjectToDelete] = React.useState<string | null>(null);
  const [projectToRename, setProjectToRename] = React.useState<Project | null>(null);

  const handleTrash = onTrashProject || onDeleteProject;
  const [renameValue, setRenameValue] = React.useState('');
  const [view, setView] = React.useState<'grid' | 'list'>('grid');
  const [activeMenuId, setActiveMenuId] = React.useState<string | null>(null);
  const [openColorPopover, setOpenColorPopover] = React.useState<string | null>(null);
  const useCompactList = useCompactTable(isSmallScreen);

  React.useEffect(() => {
    const handleGlobalClick = () => setOpenColorPopover(null);
    if (openColorPopover) {
      window.addEventListener('click', handleGlobalClick);
    }
    return () => window.removeEventListener('click', handleGlobalClick);
  }, [openColorPopover]);

  const colorHexMap: Record<string, string> = {
    purple: '#a855f7',
    teal: '#2dd4bf',
    sky: '#38bdf8',
    indigo: '#6366f1',
    pink: '#ec4899',
    orange: '#f97316',
    black: '#18181b',
    white: '#f4f4f5',
  };
  const [sortBy, setSortBy] = React.useState<'recent' | 'alphabetical'>('recent');
  const [searchQuery, setSearchQuery] = React.useState('');
  const [isSearchExpanded, setIsSearchExpanded] = React.useState(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = React.useState(false);
  const sortTriggerRef = React.useRef<HTMLButtonElement>(null);
  const sortMenuRef = React.useRef<HTMLDivElement>(null);
  const sortMenuId = React.useId();
  const restoreSortFocusRef = React.useRef(false);

  const closeSortMenu = React.useCallback((restoreFocus = false) => {
    restoreSortFocusRef.current = restoreFocus;
    setIsSortMenuOpen(false);
  }, []);

  React.useEffect(() => {
    if (!isSortMenuOpen && restoreSortFocusRef.current) {
      restoreSortFocusRef.current = false;
      sortTriggerRef.current?.focus();
    }
  }, [isSortMenuOpen]);

  React.useEffect(() => {
    if (!isSortMenuOpen) return;
    const handleSortKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeSortMenu(true);
        return;
      }

      if (!sortMenuRef.current) return;
      const items = Array.from(
        sortMenuRef.current.querySelectorAll('[role="menuitemradio"]')
      ) as HTMLButtonElement[];
      if (items.length === 0) return;

      const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = activeIdx >= 0 ? (activeIdx + 1) % items.length : 0;
        items[nextIdx]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        const nextIdx =
          activeIdx >= 0 ? (activeIdx - 1 + items.length) % items.length : items.length - 1;
        items[nextIdx]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    };

    document.addEventListener('keydown', handleSortKeyDown);
    return () => document.removeEventListener('keydown', handleSortKeyDown);
  }, [isSortMenuOpen, closeSortMenu]);
  const gridContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [gridMeasure, setGridMeasure] = React.useState<{ containerWidth: number; viewportWidth: number }>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    return { containerWidth: Math.max(0, vw - 32), viewportWidth: vw };
  });

  const handleRenameClick = React.useCallback((project: Project) => {
    const displayTitle = getProjectDisplayTitle(project);
    setRenameValue(displayTitle);
    setProjectToRename(project);
  }, []);

  const normalizeCategory = (category: string): string => {
    if (!category) return "UNASSIGNED";
    return category
      .trim()
      .replace(/-/g, ' ')
      .toUpperCase();
  };

  const activeProjects = React.useMemo(() => projects.filter(p => p.status !== 'trashed' && p.status !== 'deleted'), [projects]);

  const resolvedActiveCuratingProject = React.useMemo(() => {
    if (activeCuratingProject !== undefined) return activeCuratingProject;
    const nowMs = Date.now();
    const STALE_MS = 10 * 60 * 1000;
    return activeProjects.find((p) => {
      const isCurating = p.status === 'curating' || p.status === 'pending' || Boolean(p.activeJobId);
      if (!isCurating) return false;
      const updatedMs = typeof (p.updatedAt as any)?.toMillis === 'function'
        ? (p.updatedAt as any).toMillis()
        : typeof (p.updatedAt as any)?.seconds === 'number'
          ? (p.updatedAt as any).seconds * 1000
          : typeof p.updatedAt === 'number'
            ? p.updatedAt
            : nowMs;
      return nowMs - updatedMs < STALE_MS;
    }) || null;
  }, [activeCuratingProject, activeProjects]);

  const filteredProjects = React.useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return activeProjects;

    return activeProjects.filter((project) => {
      // 1. Check Project Name and Clean Display Title
      const rawName = (project.name || '').toLowerCase();
      if (rawName.includes(query)) return true;

      const displayTitle = getProjectDisplayTitle(project).toLowerCase();
      if (displayTitle.includes(query)) return true;

      // 2. Check Seed Artists string and seedArtistIds
      if (project.seedArtists && project.seedArtists.toLowerCase().includes(query)) return true;
      if (Array.isArray(project.seedArtistIds) && project.seedArtistIds.some(id => typeof id === 'string' && id.toLowerCase().includes(query))) {
        return true;
      }

      // 3. Check Phase 1+ artistIds and labelIds arrays if populated
      if (Array.isArray(project.artistIds) && project.artistIds.some(id => typeof id === 'string' && id.toLowerCase().includes(query))) {
        return true;
      }
      if (Array.isArray(project.labelIds) && project.labelIds.some(id => typeof id === 'string' && id.toLowerCase().includes(query))) {
        return true;
      }

      // 4. Check multi-scene descriptors (customName, title, name, scene seeds) & collect candidate nodes
      let candidateNodes: any[] = [];
      if (project.scenes) {
        try {
          const parsedScenes = parseProjectScenes(project.scenes);
          for (const s of parsedScenes) {
            // Check custom scene name
            if (s.customName && s.customName.toLowerCase().includes(query)) return true;
            // Check scene title / name
            if (s.title && s.title.toLowerCase().includes(query)) return true;
            if (s.name && s.name.toLowerCase().includes(query)) return true;
            // Check scene seeds
            if (s.seedArtists && s.seedArtists.toLowerCase().includes(query)) return true;
            if (s.curatedSeedArtists && s.curatedSeedArtists.toLowerCase().includes(query)) return true;
            if (Array.isArray(s.seedIds) && s.seedIds.some((id: string) => typeof id === 'string' && id.toLowerCase().includes(query))) return true;
            if (Array.isArray(s.seedArtistIds) && s.seedArtistIds.some((id: string) => typeof id === 'string' && id.toLowerCase().includes(query))) return true;

            if (s.graphData && Array.isArray(s.graphData.nodes)) {
              candidateNodes.push(...s.graphData.nodes);
            }
          }
        } catch (e) {}
      }

      // Fallback to legacy single-scene graphData
      if (candidateNodes.length === 0 && project.graphData) {
        try {
          const parsed = typeof project.graphData === 'string' ? JSON.parse(project.graphData) : project.graphData;
          if (parsed && Array.isArray(parsed.nodes)) {
            candidateNodes = parsed.nodes;
          }
        } catch (e) {
          // Ignore parsing error
        }
      }

      // 5. Check candidate nodes (matching Artist AND Record Label nodes)
      if (candidateNodes.length > 0) {
        const hasEntityMatch = candidateNodes.some((node: any) => {
          const nodeType = node.type || 'artist';
          if (nodeType !== 'artist' && nodeType !== 'label') return false;

          const label = (node.label || node.name || '').toLowerCase();
          const id = (node.id || '').toLowerCase();
          const canonicalId = (node.canonicalId || '').toLowerCase();
          const unnamespacedId = stripSceneNamespace(node.id || '').toLowerCase();

          return (
            label.includes(query) ||
            id.includes(query) ||
            canonicalId.includes(query) ||
            unnamespacedId.includes(query)
          );
        });
        if (hasEntityMatch) return true;
      }

      return false;
    });
  }, [activeProjects, searchQuery]);

  const groupedProjects = React.useMemo(() => {
    const groups: Record<string, Project[]> = {};

    filteredProjects.forEach((project) => {
      const genresList: string[] = [];

      // Tier 1: Multi-Scene Check (project.scenes)
      if (project.scenes) {
        try {
          const parsedScenes = parseProjectScenes(project.scenes);
          for (const s of parsedScenes) {
            if (s.graphData && Array.isArray(s.graphData.nodes)) {
              const genreNodes = s.graphData.nodes.filter((n: any) => n.type === 'genre');
              for (const gn of genreNodes) {
                const gName = (gn.label || gn.id || '').trim();
                if (gName && !genresList.includes(gName)) {
                  genresList.push(gName);
                }
              }
            }
          }
        } catch (e) {
          console.warn("[Dashboard] Failed to parse project scenes for genres:", e);
        }
      }

      // Tier 2: Root GraphData (project.graphData, string or object)
      if (genresList.length === 0 && project.graphData) {
        try {
          const parsed = typeof project.graphData === 'string' ? JSON.parse(project.graphData) : project.graphData;
          if (parsed && Array.isArray(parsed.nodes)) {
            const genreNodes = parsed.nodes.filter((n: any) => n.type === 'genre');
            for (const gn of genreNodes) {
              const gName = (gn.label || gn.id || '').trim();
              if (gName && !genresList.includes(gName)) {
                genresList.push(gName);
              }
            }
          }
        } catch (e) {
          console.warn("[Dashboard] Failed to parse project graphData for genres:", e);
        }
      }

      // Tier 3: detailsCache (authoritative entity metadata)
      if (genresList.length === 0 && project.detailsCache) {
        try {
          let cacheObj: any = project.detailsCache;
          if (typeof cacheObj === 'string') {
            cacheObj = JSON.parse(cacheObj);
          }
          if (cacheObj) {
            const entries = Array.isArray(cacheObj) ? cacheObj : (typeof cacheObj === 'object' ? Object.entries(cacheObj) : []);
            for (const item of entries) {
              const val = Array.isArray(item) ? item[1] : item;
              if (val?.details?.genre && typeof val.details.genre === 'string' && val.details.genre.trim()) {
                const gName = val.details.genre.trim();
                if (!genresList.includes(gName)) {
                  genresList.push(gName);
                }
              }
            }
          }
        } catch (e) {
          console.warn("[Dashboard] Failed to parse project detailsCache for genres:", e);
        }
      }

      // Tier 4: discoveryFilters (fallback filter criteria)
      if (genresList.length === 0 && project.discoveryFilters) {
        try {
          let filters: any = project.discoveryFilters;
          if (typeof filters === 'string') {
            filters = JSON.parse(filters);
          }
          if (filters?.genre && typeof filters.genre === 'string' && filters.genre.trim()) {
            genresList.push(filters.genre.trim());
          } else if (Array.isArray(filters?.includeGenres) && filters.includeGenres.length > 0) {
            const firstG = String(filters.includeGenres[0]).trim();
            if (firstG && !genresList.includes(firstG)) {
              genresList.push(firstG);
            }
          }
        } catch (e) {
          console.warn("[Dashboard] Failed to parse project discoveryFilters for genres:", e);
        }
      }

      let bucketKey = "UNASSIGNED";
      if (genresList.length > 0) {
        bucketKey = normalizeCategory(genresList[0]);
      }

      if (!groups[bucketKey]) {
        groups[bucketKey] = [];
      }
      groups[bucketKey].push(project);
    });

    const getProjectTitle = (p: Project) => {
      return getProjectDisplayTitle(p).toLowerCase();
    };

    const getProjectTimestamp = (p: Project): number => {
      const ts = p.updatedAt;
      if (!ts) return 0;
      if (typeof ts.toDate === 'function') return ts.toDate().getTime();
      if (ts instanceof Date) return ts.getTime();
      if (ts.seconds) return ts.seconds * 1000 + (ts.nanoseconds ? ts.nanoseconds / 1000000 : 0);
      if (typeof ts === 'number') return ts;
      if (typeof ts === 'string') {
        const parsed = Date.parse(ts);
        return isNaN(parsed) ? 0 : parsed;
      }
      return 0;
    };

    Object.keys(groups).forEach((key) => {
      groups[key].sort((a, b) => {
        if (sortBy === 'recent') {
          const timeA = getProjectTimestamp(a);
          const timeB = getProjectTimestamp(b);
          if (timeB !== timeA) {
            return timeB - timeA;
          }
          return getProjectTitle(a).localeCompare(getProjectTitle(b));
        } else {
          const titleA = getProjectTitle(a);
          const titleB = getProjectTitle(b);
          if (titleA !== titleB) {
            return titleA.localeCompare(titleB);
          }
          return getProjectTimestamp(b) - getProjectTimestamp(a);
        }
      });
    });

    return groups;
  }, [filteredProjects, sortBy]);

  const sortedBucketKeys = React.useMemo(() => {
    const getProjectTitle = (p: Project) => {
      return getProjectDisplayTitle(p).toLowerCase();
    };

    const getProjectTimestamp = (p: Project): number => {
      const ts = p.updatedAt;
      if (!ts) return 0;
      if (typeof ts.toDate === 'function') return ts.toDate().getTime();
      if (ts instanceof Date) return ts.getTime();
      if (ts.seconds) return ts.seconds * 1000 + (ts.nanoseconds ? ts.nanoseconds / 1000000 : 0);
      if (typeof ts === 'number') return ts;
      if (typeof ts === 'string') {
        const parsed = Date.parse(ts);
        return isNaN(parsed) ? 0 : parsed;
      }
      return 0;
    };

    return Object.keys(groupedProjects).sort((keyA, keyB) => {
      const projectsA = groupedProjects[keyA];
      const projectsB = groupedProjects[keyB];

      if (!projectsA || projectsA.length === 0) return 1;
      if (!projectsB || projectsB.length === 0) return -1;

      if (sortBy === 'recent') {
        const maxTimeA = getProjectTimestamp(projectsA[0]);
        const maxTimeB = getProjectTimestamp(projectsB[0]);
        if (maxTimeB !== maxTimeA) {
          return maxTimeB - maxTimeA;
        }
        return keyA.localeCompare(keyB);
      } else {
        const minTitleA = getProjectDisplayTitle(projectsA[0]);
        const minTitleB = getProjectDisplayTitle(projectsB[0]);
        if (minTitleA !== minTitleB) {
          return minTitleA.localeCompare(minTitleB);
        }
        return keyA.localeCompare(keyB);
      }
    });
  }, [groupedProjects, sortBy]);

  const defaultColorByBucket = React.useMemo(() => {
    const map: Record<string, string> = {};
    sortedBucketKeys.forEach((key) => {
      map[key] = getDefaultCrateColorForBucket(key, zceneCategoricalPalette);
    });
    return map;
  }, [sortedBucketKeys]);

  const isGridMounted = view === 'grid' && activeProjects.length > 0 && filteredProjects.length > 0;

  React.useEffect(() => {
    if (!isGridMounted) return;
    const el = gridContainerRef.current;

    const measure = () => {
      const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const measuredWidth = el && el.clientWidth > 0 ? el.clientWidth : Math.max(0, viewportWidth - 32);
      setGridMeasure((prev) =>
        prev.containerWidth === measuredWidth && prev.viewportWidth === viewportWidth
          ? prev
          : { containerWidth: measuredWidth, viewportWidth }
      );
    };

    measure();

    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(el);
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('resize', measure);
    }

    return () => {
      observer?.disconnect();
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', measure);
      }
    };
  }, [isGridMounted]);

  const gridBucketKeys = React.useMemo(() => {
    if (view !== 'grid' || sortBy !== 'recent') {
      return sortedBucketKeys;
    }
    const countsByBucket: Record<string, number> = {};
    sortedBucketKeys.forEach((key) => {
      countsByBucket[key] = groupedProjects[key]?.length || 0;
    });
    return packCratesForRecentGrid({
      bucketKeys: sortedBucketKeys,
      countsByBucket,
      containerWidth: gridMeasure.containerWidth,
      viewportWidth: gridMeasure.viewportWidth,
    });
  }, [view, sortBy, sortedBucketKeys, groupedProjects, gridMeasure.containerWidth, gridMeasure.viewportWidth]);

  const renderProjectRowActions = (project: Project) => (
    <div className="flex items-center justify-end relative">
      <button
        type="button"
        onClick={() => setActiveMenuId(activeMenuId === project.id ? null : project.id)}
        className="w-9 h-9 rounded-xl text-zinc-500 hover:text-white hover:bg-zinc-800 transition-all cursor-pointer flex items-center justify-center shrink-0 relative before:absolute before:inset-[-4px] before:content-['']"
        aria-label={`Actions for ${getProjectDisplayTitle(project)}`}
      >
        <span className="material-symbols-outlined !text-xl">more_vert</span>
      </button>

      {activeMenuId === project.id && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setActiveMenuId(null)} />
          <div className="absolute right-0 top-10 w-56 z-[70] overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black pointer-events-auto text-left animate-fade-in-down antialiased space-y-0.5">
            <button
              onClick={() => {
                setActiveMenuId(null);
                handleRenameClick(project);
              }}
              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 group"
            >
              <span className="material-symbols-outlined !text-[18px] text-zinc-500">edit</span>
              Rename
            </button>
            {onShareProject && (
              <button
                onClick={() => {
                  setActiveMenuId(null);
                  onShareProject(project);
                }}
                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 group"
              >
                <span className="material-symbols-outlined !text-[18px] text-zinc-500">share</span>
                Share
              </button>
            )}
            {onDuplicateProject && (
              <button
                onClick={() => {
                  setActiveMenuId(null);
                  onDuplicateProject(project);
                }}
                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 group"
              >
                <span className="material-symbols-outlined !text-[18px] text-zinc-500">content_copy</span>
                Duplicate
              </button>
            )}
            <div className="border-t border-zinc-800/80 my-2" />
            <button
              onClick={() => {
                setActiveMenuId(null);
                setProjectToDelete(project.id);
              }}
              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-[#ef4444] hover:bg-[#ef4444]/10 transition-all rounded-lg flex items-center gap-2.5 group cursor-pointer"
            >
              <span className="material-symbols-outlined !text-[18px] text-[#ef4444]">delete</span>
              Move to Trash
            </button>
          </div>
        </>
      )}
    </div>
  );

  const dashboardHeaderControls = activeProjects.length > 0 ? (
    isSmallScreen ? (
      <>
        <ToolbarSearch
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search Zcenes..."
          isMobile={true}
          isMobileOpen={isSearchExpanded}
          onMobileOpenChange={setIsSearchExpanded}
          size="control"
          overlayClassName="z-30 px-4 bg-background-dark/95 backdrop-blur-md pointer-events-auto"
          triggerTestId="dashboard-search-trigger"
          inputTestId="dashboard-search-input"
          overlayTestId="dashboard-search-overlay"
        />
        <div
          className={`flex items-center transition-opacity duration-150 ${isSearchExpanded ? 'opacity-0 pointer-events-none' : ''}`}
          aria-hidden={isSearchExpanded ? true : undefined}
          inert={isSearchExpanded ? true : undefined}
        >
          <button
            type="button"
            data-testid="dashboard-mobile-view-toggle"
            onClick={() => setView((prev) => (prev === 'grid' ? 'list' : 'grid'))}
            className={HeaderGhostIconButtonStyles}
            title={view === 'grid' ? 'Switch to List View' : 'Switch to Grid View'}
            aria-label={view === 'grid' ? 'Switch to List View' : 'Switch to Grid View'}
          >
            <span className="material-symbols-outlined !text-[18px]">
              {view === 'grid' ? 'view_list' : 'grid_view'}
            </span>
          </button>
        </div>
      </>
    ) : (
      <div data-testid="dashboard-header-tools" className="flex items-center gap-2 lg:gap-3">
        <ToolbarSearch
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search Zcenes..."
          isMobile={false}
          width="custom"
          className="w-44 lg:w-56 xl:w-64"
          size="control"
          triggerTestId="dashboard-search-trigger"
          inputTestId="dashboard-search-input"
          overlayTestId="dashboard-search-overlay"
        />
        <ViewToggle
          value={view}
          onChange={(v) => setView(v as 'grid' | 'list')}
          options={[
            { id: 'grid', icon: 'grid_view', label: 'Grid View' },
            { id: 'list', icon: 'list', label: 'List View' },
          ]}
        />
        <HairlineDivider className="border-zinc-700/80 h-5" />
      </div>
    )
  ) : null;

  return (
    <div 
      className="h-full w-full overflow-hidden bg-background-dark text-zinc-200 font-display flex flex-col relative"
      style={{
        backgroundImage: 'linear-gradient(rgba(17, 17, 19, 0.8), rgba(17, 17, 19, 0.8)), url("https://storage.googleapis.com/zcene-prod-assets/Zcene%20general%20background.jpeg")',
        backgroundSize: 'cover',
        backgroundPosition: 'center'
      }}
    >
      
      <Header
        user={user}
        onLogoClick={onLogoClick}
        view="dashboard"
        isSmallScreen={isSmallScreen}
        isMagazineViewOpen={false}
        stackCount={stack.length}
        isStackNew={isStackNew}
        onOpenStack={onOpenStack}
        onNavigate={onNavigate}
        onLogout={onLogout}
        onDeleteAccount={onDeleteAccount}
        isAdmin={isAdmin}
        isProfileOpen={isProfileOpen}
        setIsProfileOpen={setIsProfileOpen}
        isDeleteAccountModalOpen={isDeleteAccountModalOpen}
        setIsDeleteAccountModalOpen={setIsDeleteAccountModalOpen}
        isMenuOpen={isMenuOpen}
        setIsMenuOpen={setIsMenuOpen}
        onRestartWalkthrough={onRestartWalkthrough}
        userTaste={userTaste}
        onSaveTaste={onSaveTaste}
        tokenBalance={tokenBalance}
        isActive={isActive}
        dashboardControls={dashboardHeaderControls}
        isDashboardSearchOpen={isSmallScreen && isSearchExpanded}
      />

      
      <div className="flex-grow w-full overflow-y-auto relative">
        <main className={`w-full ${LayoutSizes.shellRailX} pt-4 sm:pt-6 pb-24 sm:pb-32`}>
          <div className="w-full space-y-4 sm:space-y-5">
          <div data-testid="crates-heading-row" className="flex items-center justify-between gap-2 w-full">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-2xl sm:text-3xl font-medium text-white tracking-tight truncate">
                Your Crates
              </h1>
              {activeProjects.length > 0 && (
                <div className="relative flex-shrink-0">
                  <button
                    ref={sortTriggerRef}
                    type="button"
                    data-testid="crates-sort-trigger"
                    onClick={() => setIsSortMenuOpen((open) => !open)}
                    className={isSortMenuOpen ? HeaderGhostIconButtonOpenStyles : HeaderGhostIconButtonStyles}
                    title="Sort crates"
                    aria-label={`Sort crates (${sortBy === 'recent' ? 'Most recent' : 'A-Z'})`}
                    aria-haspopup="menu"
                    aria-expanded={isSortMenuOpen}
                    aria-controls={sortMenuId}
                  >
                    <span className="material-symbols-outlined !text-[20px]">sort</span>
                  </button>

                  {isSortMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => closeSortMenu(false)} />
                      <div
                        ref={sortMenuRef}
                        id={sortMenuId}
                        role="menu"
                        aria-label="Sort crates"
                        data-testid="crates-sort-menu"
                        className="absolute left-0 top-full mt-2 w-48 z-[70] overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black pointer-events-auto text-left animate-fade-in-down antialiased space-y-0.5"
                      >
                        {([
                          { id: 'recent', label: 'Most recent' },
                          { id: 'alphabetical', label: 'A-Z' },
                        ] as const).map((option) => {
                          const isSelected = sortBy === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isSelected}
                              onClick={() => {
                                setSortBy(option.id);
                                closeSortMenu(true);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 text-sm font-medium transition-all rounded-lg flex items-center justify-between gap-2 focus:outline-none cursor-pointer ${
                                isSelected
                                  ? 'text-white bg-zinc-800/70 focus:bg-zinc-800'
                                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200'
                              }`}
                            >
                              <span>{option.label}</span>
                              {isSelected && (
                                <span className="material-symbols-outlined !text-[16px] text-primary shrink-0">
                                  check
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (resolvedActiveCuratingProject) {
                    onSelectProject(resolvedActiveCuratingProject.id);
                  } else {
                    onCreateProject();
                  }
                }}
                disabled={isCreatingProject}
                className={`h-9 rounded-xl text-sm px-3.5 sm:px-4 font-medium flex items-center gap-1.5 sm:gap-2 whitespace-nowrap transition-opacity hover:opacity-90 disabled:opacity-50 ${
                  resolvedActiveCuratingProject
                    ? 'bg-zinc-900 border border-primary/50 text-primary'
                    : 'bg-white text-brand-black'
                }`}
              >
                {resolvedActiveCuratingProject ? (
                  <>
                    <span className="material-symbols-outlined animate-spin !text-lg">progress_activity</span>
                    <span className="sm:hidden">Curating...</span>
                    <span className="hidden sm:inline">View Active Curation</span>
                  </>
                ) : isCreatingProject ? (
                  <>
                    <span className="material-symbols-outlined animate-spin !text-lg">progress_activity</span>
                    Creating...
                  </>
                ) : (
                  <>
                    <span className="material-symbols-outlined !text-lg font-bold">add</span>
                    New Zcene
                  </>
                )}
              </button>
            </div>
          </div>

          {activeProjects.length === 0 ? (
            <CreateProjectCard 
              onCreateProject={onCreateProject} 
              isCreatingProject={isCreatingProject}
              activeCuratingProject={resolvedActiveCuratingProject}
              onViewActiveCuration={onSelectProject}
            />
          ) : filteredProjects.length === 0 ? (
            <div className="w-full flex flex-col items-center justify-center py-16 px-4 text-center bg-zinc-950/40 border border-dashed border-zinc-800/80 rounded-xl">
              <div className="w-12 h-12 rounded-full bg-zinc-900 border border-zinc-800 flex items-center justify-center text-zinc-500 mb-4">
                <span className="material-symbols-outlined !text-2xl">search_off</span>
              </div>
              <h3 className="text-base font-semibold text-white mb-1 max-w-full break-words">
                No Zcenes found matching &ldquo;{searchQuery}&rdquo;
              </h3>
              <p className="text-sm text-zinc-400 max-w-md mb-6">
                Try searching for a different Zcene title, root artist, or node name.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="md"
                iconPosition="left"
                onClick={() => {
                  setSearchQuery('');
                  setIsSearchExpanded(false);
                }}
              >
                <span className="material-symbols-outlined !text-[16px]">close</span>
                <span>Clear Search</span>
              </Button>
            </div>
          ) : view === 'grid' ? (
            <div ref={gridContainerRef} className="w-full flex flex-wrap gap-x-8 gap-y-12 items-start pt-6">
              {gridBucketKeys.map((bucketKey) => {
                const projectsInBucket = groupedProjects[bucketKey] || [];
                const count = projectsInBucket.length;
                let gridColsClass = "grid-cols-1 md:grid-cols-2 xl:grid-cols-3";
                if (count === 1) {
                  gridColsClass = "grid-cols-1";
                } else if (count === 2) {
                  gridColsClass = "grid-cols-1 md:grid-cols-2";
                }

                const isUnassigned = bucketKey === 'UNASSIGNED';
                const defaultColor = defaultColorByBucket[bucketKey] || zceneCategoricalPalette[0];
                const crateColor = isUnassigned ? zceneFallbackColor : (crateColors?.[bucketKey] || defaultColor);
                const crateTextColor = getContrastTextColor(crateColor);
                const isBucketActive = openColorPopover === bucketKey || projectsInBucket.some(p => p.id === activeMenuId);

                return (
                  <div 
                    key={bucketKey} 
                    className={`w-full md:w-fit max-w-full rounded-tr-[28px] rounded-b-[28px] rounded-tl-none border border-zinc-800 p-3 relative flex-shrink-0 min-w-0 ${isBucketActive ? 'z-50' : 'z-0'}`}
                    style={{
                      backgroundColor: crateColor.toLowerCase() === '#18181b' ? `${crateColor}26` : `${crateColor}33`
                    }}
                  >
                    {/* Unified Folder Index Tab */}
                    <div 
                      className={`group w-[160px] border-t border-l border-r border-zinc-800 rounded-t-xl text-[9px] font-mono absolute -top-[24.5px] left-[-1px] pl-3 pr-1.5 py-1 flex items-center justify-between h-[25px] select-none ${openColorPopover === bucketKey ? 'z-[70]' : 'z-10'} ${!isUnassigned && isSmallScreen ? 'cursor-pointer active:brightness-95 before:absolute before:inset-[-6px] before:content-[\'\']' : ''}`}
                      style={{
                        backgroundColor: crateColor
                      }}
                      onClick={(e) => {
                        if (!isUnassigned && isSmallScreen) {
                          e.stopPropagation();
                          setOpenColorPopover(openColorPopover === bucketKey ? null : bucketKey);
                        }
                      }}
                    >
                      <div 
                        className="truncate text-ellipsis whitespace-nowrap uppercase tracking-widest font-bold"
                        style={{ color: crateTextColor }}
                      >
                        {bucketKey}
                      </div>

                      {/* Trigger Icon */}
                      {!isUnassigned && (
                        <div className="hidden md:group-hover:flex items-center">
                          <button 
                            onClick={(e) => { e.stopPropagation(); setOpenColorPopover(openColorPopover === bucketKey ? null : bucketKey); }} 
                            className="flex items-center justify-center opacity-75 hover:opacity-100 transition-opacity cursor-pointer" 
                            style={{ color: crateTextColor }}
                            aria-label="Change crate color"
                          >
                            <span className="material-symbols-outlined !text-[16px]">more_horiz</span>
                          </button>
                        </div>
                      )}

                      {/* Popover UI */}
                      {openColorPopover === bucketKey && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setOpenColorPopover(null)} />
                          <div 
                            className="absolute top-full left-0 mt-1.5 p-2.5 bg-brand-black border border-white/10 rounded-xl shadow-2xl shadow-black z-[70] flex items-center gap-2.5 max-w-[calc(100vw-2rem)] animate-fade-in-down antialiased pointer-events-auto" 
                            onClick={(e) => e.stopPropagation()}
                          >
                            {PROFILE_COLORS.map(color => {
                              const isSelected = crateColor.toLowerCase() === colorHexMap[color.name]?.toLowerCase();
                              const contrastColor = getContrastTextColor(colorHexMap[color.name]);
                              return (
                                <button
                                  key={color.name}
                                  aria-label={`Set crate color to ${color.name}`}
                                  onClick={() => {
                                     onUpdateCrateColor?.(bucketKey, colorHexMap[color.name]);
                                     setOpenColorPopover(null);
                                  }}
                                  className={`w-6 h-6 rounded-full transition-all shrink-0 flex items-center justify-center relative cursor-pointer ${color.class} hover:scale-110 active:scale-95 before:absolute before:inset-[-4px] before:content-[''] ${
                                    isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105' : 'opacity-85 hover:opacity-100'
                                  }`}
                                >
                                  {isSelected && (
                                    <span className="material-symbols-outlined !text-[13px] font-bold" style={{ color: contrastColor }}>
                                      check
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </div>

                    {/* Cards inside this parent record crate compartment */}
                    <div className={`grid ${gridColsClass} gap-3 md:gap-4 w-full md:w-fit max-w-full`}>
                      {projectsInBucket.map((project, idx) => (
                        <DashboardProjectCard
                          key={project.id}
                          project={project}
                          onSelectProject={onSelectProject}
                          activeMenuId={activeMenuId}
                          setActiveMenuId={setActiveMenuId}
                          handleRenameClick={handleRenameClick}
                          setProjectToDelete={setProjectToDelete}
                          onShareProject={onShareProject}
                          onDuplicateProject={onDuplicateProject}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
              
              {/* Standalone Add New Crate Folder */}
              <CreateProjectCard 
                onCreateProject={onCreateProject} 
                isCreatingProject={isCreatingProject}
                activeCuratingProject={resolvedActiveCuratingProject}
                onViewActiveCuration={onSelectProject}
              />
            </div>
          ) : useCompactList ? (
            /* Single-Branch Distraction-Free Responsive Table List (< 1024px — mirrors Desktop Table 1:1 with zero desktop <table> DOM) */
            <ResponsiveTableFrame mode="mobile" data-testid="dashboard-mobile-list">
              {sortedBucketKeys.map((bucketKey, bucketIndex) => {
                const projectsInBucket = groupedProjects[bucketKey] || [];
                const isUnassigned = bucketKey === 'UNASSIGNED';
                const defaultColor = defaultColorByBucket[bucketKey] || zceneCategoricalPalette[0];
                const crateColor = isUnassigned ? zceneFallbackColor : (crateColors?.[bucketKey] || defaultColor);
                const crateTextColor = getContrastTextColor(crateColor);
                const isLastBucket = bucketIndex === sortedBucketKeys.length - 1;

                return (
                  <React.Fragment key={bucketKey}>
                    {/* Lightweight Inline Colored Crate Tab Divider */}
                    <div
                      className={`bg-zinc-900 px-3.5 pb-0 border-b border-zinc-800/80 relative ${
                        bucketIndex === 0 ? 'pt-4 rounded-t-[15px]' : 'pt-6 border-t border-t-zinc-800/60'
                      } ${openColorPopover === bucketKey ? 'z-50' : 'z-0'}`}
                    >
                      <div
                        className={`group w-[150px] sm:w-[160px] border-t border-l border-r border-zinc-800 rounded-t-xl pl-3 pr-1.5 py-1.5 font-mono tracking-widest text-[9px] sm:text-[10px] uppercase font-bold relative -mb-[1px] flex items-center justify-between select-none ${
                          openColorPopover === bucketKey ? 'z-[70]' : 'z-10'
                        } ${!isUnassigned ? "cursor-pointer active:brightness-95 before:absolute before:inset-[-6px] before:content-['']" : ''}`}
                        style={{ backgroundColor: crateColor }}
                        onClick={(e) => {
                          if (!isUnassigned) {
                            e.stopPropagation();
                            setOpenColorPopover(openColorPopover === bucketKey ? null : bucketKey);
                          }
                        }}
                      >
                        <div
                          className="truncate text-ellipsis whitespace-nowrap"
                          style={{ color: crateTextColor }}
                        >
                          {bucketKey}
                        </div>

                        {!isUnassigned && (
                          <div className="hidden md:group-hover:flex items-center pointer-events-none">
                            <span
                              className="material-symbols-outlined !text-[16px] opacity-75 group-hover:opacity-100 transition-opacity -my-1"
                              style={{ color: crateTextColor }}
                            >
                              more_horiz
                            </span>
                          </div>
                        )}

                        {openColorPopover === bucketKey && (
                          <>
                            <div className="fixed inset-0 z-10" onClick={() => setOpenColorPopover(null)} />
                            <div
                              className="absolute top-full left-0 mt-1.5 p-2.5 bg-brand-black border border-white/10 rounded-xl shadow-2xl shadow-black z-[70] flex items-center gap-2.5 max-w-[calc(100vw-2rem)] animate-fade-in-down antialiased pointer-events-auto"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {PROFILE_COLORS.map(color => {
                                const isSelected = crateColor.toLowerCase() === colorHexMap[color.name]?.toLowerCase();
                                const contrastColor = getContrastTextColor(colorHexMap[color.name]);
                                return (
                                  <button
                                    key={color.name}
                                    aria-label={`Set crate color to ${color.name}`}
                                    onClick={() => {
                                      onUpdateCrateColor?.(bucketKey, colorHexMap[color.name]);
                                      setOpenColorPopover(null);
                                    }}
                                    className={`w-6 h-6 rounded-full transition-all shrink-0 flex items-center justify-center relative cursor-pointer ${color.class} hover:scale-110 active:scale-95 before:absolute before:inset-[-4px] before:content-[''] ${
                                      isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105' : 'opacity-85 hover:opacity-100'
                                    }`}
                                  >
                                    {isSelected && (
                                      <span className="material-symbols-outlined !text-[13px] font-bold" style={{ color: contrastColor }}>
                                        check
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {projectsInBucket.map((project, projectIndex) => {
                      const {
                        sceneCount,
                        rootArtistsCount,
                        recommendedCount,
                        labelCount,
                        deepCutsCount,
                      } = computeDisplayProjectCardMetrics(project);
                      const isMapped = project.status === 'completed';
                      const isLastRowOverall = isLastBucket && projectIndex === projectsInBucket.length - 1;
                      const rowClasses = DATA_TABLE_TOKENS.getStackedRowClass(projectIndex, projectsInBucket.length, {
                        hasTopHeader: true,
                        isLastOverall: isLastRowOverall,
                      });

                      return (
                        <ProjectMobileListCard
                          key={project.id}
                          data-testid={`dashboard-mobile-list-card-${project.id}`}
                          title={getProjectDisplayTitle(project)}
                          formattedDate={project.updatedAt ? formatSystemTimestamp(project.updatedAt) : 'New Zcene'}
                          updatedAt={project.updatedAt}
                          sceneCount={sceneCount || 1}
                          rootArtistsCount={rootArtistsCount}
                          recommendedCount={isMapped ? recommendedCount : null}
                          labelCount={isMapped && labelCount > 0 ? labelCount : null}
                          deepCutsCount={isMapped ? deepCutsCount : null}
                          status={project.status}
                          isActiveCuration={Boolean(project.activeJobId)}
                          isMenuOpen={activeMenuId === project.id}
                          onClick={() => onSelectProject(project.id)}
                          actionMenuSlot={renderProjectRowActions(project)}
                          className={rowClasses}
                        />
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </ResponsiveTableFrame>
          ) : (
            /* High-Contrast 9-Column Desktop Tabular List View (>= 1024px) */
            <ResponsiveTableFrame mode="desktop" data-testid="dashboard-desktop-table">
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
                  {sortedBucketKeys.map((bucketKey, bucketIndex) => {
                    const isUnassigned = bucketKey === 'UNASSIGNED';
                    const defaultColor = defaultColorByBucket[bucketKey] || zceneCategoricalPalette[0];
                    const crateColor = isUnassigned ? zceneFallbackColor : (crateColors?.[bucketKey] || defaultColor);
                    const crateTextColor = getContrastTextColor(crateColor);
                    
                    return (
                      <React.Fragment key={bucketKey}>
                        {/* Unified Folder Tab Divider Row */}
                        <tr className="select-none pointer-events-none bg-zinc-900">
                          <td colSpan={9} className="pt-6 pb-0 px-4 align-bottom bg-zinc-900 border-none">
                            {/* The Folder Tab */}
                            <div 
                              className={`group w-[140px] sm:w-[160px] border-t border-l border-r border-zinc-800 rounded-t-xl pl-3 pr-1.5 py-1.5 font-mono tracking-widest text-[9px] sm:text-[10px] uppercase font-bold relative -mb-[1px] flex items-center justify-between pointer-events-auto ${openColorPopover === bucketKey ? 'z-[70]' : 'z-0'}`}
                              style={{
                                backgroundColor: crateColor
                              }}
                            >
                              <div 
                                className="truncate text-ellipsis whitespace-nowrap"
                                style={{ color: crateTextColor }}
                              >
                                {bucketKey}
                              </div>
                              
                              {/* Trigger Icon */}
                              {!isUnassigned && (
                                <div className="hidden md:group-hover:flex items-center pointer-events-auto">
                                  <button 
                                    onClick={(e) => { e.stopPropagation(); setOpenColorPopover(openColorPopover === bucketKey ? null : bucketKey); }} 
                                    className="flex items-center justify-center opacity-75 hover:opacity-100 transition-opacity cursor-pointer -my-1" 
                                    style={{ color: crateTextColor }}
                                    aria-label="Change crate color"
                                  >
                                    <span className="material-symbols-outlined !text-[16px]">more_horiz</span>
                                  </button>
                                </div>
                              )}

                              {/* Popover UI */}
                              {openColorPopover === bucketKey && (
                                <>
                                  <div className="fixed inset-0 z-10" onClick={() => setOpenColorPopover(null)} />
                                  <div 
                                    className="absolute top-full left-0 mt-1.5 p-2.5 bg-brand-black border border-white/10 rounded-xl shadow-2xl shadow-black z-[70] flex items-center gap-2.5 max-w-[calc(100vw-2rem)] animate-fade-in-down antialiased pointer-events-auto" 
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {PROFILE_COLORS.map(color => {
                                      const isSelected = crateColor.toLowerCase() === colorHexMap[color.name]?.toLowerCase();
                                      const contrastColor = getContrastTextColor(colorHexMap[color.name]);
                                      return (
                                        <button
                                          key={color.name}
                                          aria-label={`Set crate color to ${color.name}`}
                                          onClick={() => {
                                             onUpdateCrateColor?.(bucketKey, colorHexMap[color.name]);
                                             setOpenColorPopover(null);
                                          }}
                                          className={`w-6 h-6 rounded-full transition-all shrink-0 flex items-center justify-center relative cursor-pointer ${color.class} hover:scale-110 active:scale-95 before:absolute before:inset-[-4px] before:content-[''] ${
                                            isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-950 scale-105' : 'opacity-85 hover:opacity-100'
                                          }`}
                                        >
                                          {isSelected && (
                                            <span className="material-symbols-outlined !text-[13px] font-bold" style={{ color: contrastColor }}>
                                              check
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>

                      {groupedProjects[bucketKey].map((project, index) => {
                        const {
                          sceneCount,
                          rootArtistsCount,
                          recommendedCount,
                          labelCount,
                          deepCutsCount,
                        } = computeDisplayProjectCardMetrics(project);
                        const displayTitle = getProjectDisplayTitle(project);
                        const formattedDate = project.updatedAt ? formatSystemTimestamp(project.updatedAt) : 'New Zcene';
                        const isMapped = project.status === 'completed';
                        
                        const rowBg = DATA_TABLE_TOKENS.zebraBg(index);
                        const tdClass = `transition-colors ${rowBg} group-hover:bg-white/5 ${index === 0 ? 'relative z-10' : ''}`;
                        
                        return (
                          <tr 
                            key={project.id}
                            onClick={() => onSelectProject(project.id)}
                            className={`group border-b border-zinc-800/30 cursor-pointer ${activeMenuId === project.id ? 'relative z-40' : ''}`}
                          >
                            <td className={`py-3.5 pl-4 pr-3 font-medium text-white group-hover:text-primary transition-colors ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <span title={displayTitle} className="block truncate max-w-[200px] xl:max-w-[280px] text-sm">{displayTitle}</span>
                            </td>
                            <td className={`py-3.5 px-3 text-zinc-400 text-xs font-mono font-normal whitespace-nowrap ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectTimestampDisplay
                                timestamp={project.updatedAt}
                                formattedDate={formattedDate}
                                dividerClassName="border-zinc-700/80"
                              />
                            </td>
                            <td className={`py-3.5 px-2.5 text-center ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectTableMetricValue value={sceneCount || 1} />
                            </td>
                            <td className={`py-3.5 px-2.5 text-center ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectTableMetricValue value={rootArtistsCount} />
                            </td>
                            <td className={`py-3.5 px-2.5 text-center ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectTableMetricValue value={isMapped ? recommendedCount : null} />
                            </td>
                            <td className={`py-3.5 px-2.5 text-center ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectTableMetricValue value={isMapped ? labelCount : null} mutedWhenZero />
                            </td>
                            <td className={`py-3.5 px-2.5 text-center ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectTableMetricValue value={isMapped ? deepCutsCount : null} />
                            </td>
                            <td className={`py-3.5 px-3 text-center ${tdClass}`}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              <ProjectStatusBadge
                                status={project.status}
                                isActiveCuration={Boolean(project.activeJobId)}
                                variant="table"
                              />
                            </td>
                            <td className={`py-3.5 pl-2 pr-4 text-right ${tdClass} ${activeMenuId === project.id ? 'relative z-50' : ''}`} onClick={(e) => e.stopPropagation()}>
                              {index === 0 && <div className="absolute top-0 left-0 right-0 h-[1px] bg-zinc-800/80 z-20 pointer-events-none" />}
                              {renderProjectRowActions(project)}
                            </td>
                          </tr>
                        );
                      })}
                    </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableFrame>
          )}
        </div>
        </main>
      </div>

      {/* Custom Rename Confirmation Modal */}
      {projectToRename && (
        <ModalBackdrop className="z-[110]" onClick={() => setProjectToRename(null)}>
          <ModalContainer className="text-left">
            <ModalHeader>
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">edit</span>
                <h3 className={MODAL_TITLE_CLASS}>Rename Zcene</h3>
              </div>
              <ModalCloseButton onClick={() => setProjectToRename(null)} />
            </ModalHeader>

            <ModalBody className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">
                  Name
                </span>
                <span className="text-[10px] font-mono text-zinc-500">
                  {renameValue.length}/{INPUT_LIMITS.PROJECT_TITLE}
                </span>
              </div>
              <input 
                type="text" 
                maxLength={INPUT_LIMITS.PROJECT_TITLE}
                value={renameValue}
                onChange={(e) => setRenameValue(e.target.value)}
                autoFocus
                autoComplete="off"
                data-1p-ignore="true"
                data-lpignore="true"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const trimmed = clampText(renameValue.trim(), INPUT_LIMITS.PROJECT_TITLE).trim();
                    if (trimmed && onRenameProject) {
                      onRenameProject(projectToRename.id, trimmed);
                      setProjectToRename(null);
                    }
                  }
                }}
                className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none" 
              />
            </ModalBody>

            <ModalFooter>
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setProjectToRename(null)}
                className="!px-4"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={() => {
                  const trimmed = clampText(renameValue.trim(), INPUT_LIMITS.PROJECT_TITLE).trim();
                  if (trimmed && onRenameProject) {
                    onRenameProject(projectToRename.id, trimmed);
                    setProjectToRename(null);
                  }
                }}
                disabled={!renameValue.trim()}
              >
                Save
              </Button>
            </ModalFooter>
          </ModalContainer>
        </ModalBackdrop>
      )}

      {/* Custom Move to Trash Confirmation Modal */}
      {projectToDelete && (
        <ModalBackdrop className="z-[110]" onClick={() => setProjectToDelete(null)}>
          <ModalContainer className="text-left">
            <ModalHeader>
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-red-400 !text-[18px] shrink-0">delete</span>
                <h3 className={MODAL_TITLE_CLASS}>
                  Move to 30-Day Trash
                </h3>
              </div>
              <ModalCloseButton onClick={() => setProjectToDelete(null)} />
            </ModalHeader>

            <ModalBody className="space-y-4">
              <p className="leading-relaxed text-zinc-300 break-words">
                {(() => {
                  const targetName = projects.find(p => p.id === projectToDelete)?.name?.trim();
                  return targetName ? (
                    <>Move the Zcene <span className="font-semibold text-white">{targetName}</span> to Trash?</>
                  ) : (
                    <>Move this Zcene to Trash?</>
                  );
                })()} You can restore it free (0T) anytime within 30 days. After that, it&apos;s permanently deleted.
              </p>
            </ModalBody>

            <ModalFooter>
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setProjectToDelete(null)}
                className="!px-4"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="md"
                onClick={() => {
                  handleTrash(projectToDelete);
                  setProjectToDelete(null);
                }}
              >
                Move to Trash
              </Button>
            </ModalFooter>
          </ModalContainer>
        </ModalBackdrop>
      )}
    </div>
  );
};

export default React.memo(Dashboard);
