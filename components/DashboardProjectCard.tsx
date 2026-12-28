import React, { useMemo, useState } from 'react';
import { Project } from '../types';
import { getProjectDisplayTitle, cleanArtistDisplayName, isNodeInSeedList } from '../services/artistCacheService';
import { formatSystemTimestamp, generateDeterministicGradient, extractInitials } from '../utils/formatters';
import { useSeedImages } from '../hooks/useSeedImages';
import { useDominantColor } from '../hooks/useDominantColor';
import { computeDisplayProjectCardMetrics } from '../utils/sceneUiUtils';
import { ProjectCardMetricRows, ProjectStatusBadge, ProjectTimestampDisplay } from './ui/ProjectMetrics';

interface DashboardProjectCardProps {
  project: Project;
  onSelectProject: (id: string) => void;
  activeMenuId: string | null;
  setActiveMenuId: (id: string | null) => void;
  handleRenameClick: (project: Project) => void;
  setProjectToDelete: (id: string) => void;
  onShareProject?: (project: Project) => void;
  onDuplicateProject?: (project: Project) => void;
  onRestoreProject?: (id: string) => void;
  setProjectToPurge?: (id: string) => void;
}

export const DashboardProjectCard: React.FC<DashboardProjectCardProps> = React.memo(({
  project,
  onSelectProject,
  activeMenuId,
  setActiveMenuId,
  handleRenameClick,
  setProjectToDelete,
  onShareProject,
  onDuplicateProject,
  onRestoreProject,
  setProjectToPurge
}) => {
  const [imgError, setImgError] = useState(false);
  const isTrashed = project.status === 'trashed';
  const purgeMs = project.purgeAt?.toMillis
    ? project.purgeAt.toMillis()
    : project.purgeAt?.toDate
    ? project.purgeAt.toDate().getTime()
    : project.purgeAt?.seconds
    ? project.purgeAt.seconds * 1000
    : typeof project.purgeAt === 'string' || typeof project.purgeAt === 'number'
    ? new Date(project.purgeAt).getTime()
    : project.trashedAt
    ? (project.trashedAt?.toMillis ? project.trashedAt.toMillis() : new Date(project.trashedAt).getTime()) + 30 * 24 * 60 * 60 * 1000
    : null;
  const daysLeft = purgeMs ? Math.max(0, Math.ceil((purgeMs - Date.now()) / (24 * 60 * 60 * 1000))) : 30;
  const {
    sceneCount,
    seedList,
    rootArtistsCount,
    recommendedCount,
    labelCount,
    deepCutsCount,
  } = useMemo(() => computeDisplayProjectCardMetrics(project), [project]);
  const displayTitle = getProjectDisplayTitle(project);
  const isUnmapped = project.status !== 'completed' && project.status !== 'trashed' && project.status !== 'curating' && project.status !== 'pending' && project.status !== 'failed' && !project.seedArtists;
  
  const imageUrls = useSeedImages(project.seedArtists, project.detailsCache, project.graphData, project.seedImageUrl, project.seedImageUrls, project.scenes, project.seedArtistIds);
  const hasArtwork = Boolean(imageUrls.length > 0 && imageUrls[0] && imageUrls[0] !== 'not-found' && !imgError);
  const dominantColor = useDominantColor(hasArtwork ? imageUrls[0] : undefined);
  const hasAccentColor = Boolean(hasArtwork && dominantColor && dominantColor !== 'transparent');

  return (
    <div
      tabIndex={0}
      onClick={() => onSelectProject(project.id)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectProject(project.id);
        }
      }}
      className={`group relative border border-transparent hover:border-white/25 focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/70 rounded-2xl p-4 transition-colors duration-300 cursor-pointer flex flex-col justify-between w-full md:w-[276px] h-[212px] md:h-[220px] shadow-[0_0_40px_rgba(0,0,0,0.7)] ${activeMenuId === project.id ? 'z-50' : 'overflow-hidden z-0'}`}
      style={{
        ...(hasAccentColor ? {
          '--scene-accent': dominantColor,
          // Blend scene accent toward white for bright legible title color
          '--scene-accent-title': `color-mix(in oklch, ${dominantColor} 25%, white)`,
        } : {}),
      } as React.CSSProperties}
    >
      
      {/* Background Layer: Smart Fallback cascade (0 images = monogram, 1 image = full bleed, 2+ images = split card) */}
      <div className="absolute inset-0 z-0 rounded-[15px] overflow-hidden pointer-events-none bg-zinc-950">
        {imageUrls.length >= 2 ? (
          <>
            {/* Left artist: anchored left, cross-fades out across the right half */}
            <div
              className="absolute inset-0"
              style={{
                WebkitMaskImage: 'linear-gradient(to right, black 30%, transparent 75%)',
                maskImage: 'linear-gradient(to right, black 30%, transparent 75%)',
              }}
            >
              <img 
                src={imageUrls[0]} 
                alt={displayTitle} 
                className="absolute inset-0 w-full h-full object-cover object-left scale-[1.06] group-hover:scale-[1.09] transition-[transform,scale] duration-300 ease-out" 
                loading="lazy"
                decoding="async"
              />
            </div>
            {/* Right artist: anchored right, cross-fades out across the left half */}
            <div
              className="absolute inset-0"
              style={{
                WebkitMaskImage: 'linear-gradient(to left, black 30%, transparent 75%)',
                maskImage: 'linear-gradient(to left, black 30%, transparent 75%)',
              }}
            >
              <img 
                src={imageUrls[1]} 
                alt={displayTitle} 
                className="absolute inset-0 w-full h-full object-cover object-right scale-[1.06] group-hover:scale-[1.09] transition-[transform,scale] duration-300 ease-out" 
                loading="lazy"
                decoding="async"
              />
            </div>
          </>
        ) : (imageUrls.length === 1 && !imgError) ? (
          <div className="absolute inset-0 w-full h-full">
            <img 
              src={imageUrls[0]} 
              alt={displayTitle} 
              className="absolute inset-0 w-full h-full object-cover scale-[1.06] group-hover:scale-[1.09] transition-[transform,scale] duration-300 ease-out" 
              loading="lazy"
              decoding="async"
              onError={() => setImgError(true)}
            />
          </div>
        ) : (
          <div className="absolute inset-0 w-full h-full bg-gradient-to-br from-zinc-800/40 to-zinc-900/80 relative overflow-hidden">
             {/* Monogram for missing images */}
             <div className="absolute bottom-0 right-0 translate-y-[14%] translate-x-[8%] text-white/10 group-hover:text-white/15 group-hover:scale-[1.04] transition-[color,transform,scale] duration-300 ease-out font-black text-8xl uppercase select-none leading-none">
               {extractInitials(displayTitle)}
             </div>
          </div>
        )}
      </div>

      {/* Uniform scrim: even 55% dark backdrop — artwork shows through evenly with no directional patches */}
      <div className="absolute inset-0 z-10 bg-zinc-950/55 rounded-[15px]" />

      {/* Content Container (z-20) */}
      <div className="relative z-20 flex flex-col h-full justify-between">
        <div className="flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-row items-center gap-4 flex-1 min-w-0">
              <div className="flex flex-col gap-1.5 min-w-0 flex-1">
                <h3 
                  title={displayTitle}
                  className="text-base font-medium line-clamp-2 break-words pr-2 transition-colors text-zinc-100" 
                  style={hasAccentColor ? { color: 'var(--scene-accent-title, white)' } : undefined}
                >
                  {displayTitle}
                </h3>
                <p className="font-mono text-[10px] font-normal truncate uppercase tracking-widest text-zinc-300 [text-shadow:0_1px_2px_rgba(0,0,0,0.65)]">
                  <ProjectTimestampDisplay
                    timestamp={project.updatedAt}
                    prefix={project.updatedAt ? 'Edited' : undefined}
                    formattedDate="New Project"
                    dividerClassName="border-white/35"
                  />
                </p>
                <ProjectStatusBadge
                  status={project.status}
                  isActiveCuration={Boolean(project.activeJobId)}
                  daysLeft={daysLeft}
                  variant="card"
                />
              </div>
            </div>
            
            <div
              className={`relative flex-shrink-0 transition-opacity duration-150 opacity-100`}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                onClick={() => setActiveMenuId(activeMenuId === project.id ? null : project.id)}
                className="w-9 h-9 -mr-2 -mt-1 shrink-0 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800/80 transition-all cursor-pointer flex items-center justify-center drop-shadow-md relative before:absolute before:inset-[-4px] before:content-['']"
              >
                <span className="material-symbols-outlined !text-xl">more_vert</span>
              </button>
              
              {activeMenuId === project.id && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setActiveMenuId(null)} />
                  <div className="absolute right-0 mt-2 w-56 z-[70] overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black pointer-events-auto text-left animate-fade-in-down antialiased">
                    {isTrashed ? (
                      <div className="space-y-0.5">
                        {onRestoreProject && (
                          <button
                            onClick={() => {
                              setActiveMenuId(null);
                              onRestoreProject(project.id);
                            }}
                            className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-emerald-400 hover:bg-emerald-500/10 transition-all rounded-lg flex items-center gap-2.5 group cursor-pointer"
                          >
                            <span className="material-symbols-outlined !text-[18px] text-emerald-400">restore</span>
                            Restore (0T)
                          </button>
                        )}
                        <div className="border-t border-zinc-800/80 my-2" />
                        <button
                          onClick={() => {
                            setActiveMenuId(null);
                            if (setProjectToPurge) {
                              setProjectToPurge(project.id);
                            } else {
                              setProjectToDelete(project.id);
                            }
                          }}
                          className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-[#ef4444] hover:bg-[#ef4444]/10 transition-all rounded-lg flex items-center gap-2.5 group cursor-pointer"
                        >
                          <span className="material-symbols-outlined !text-[18px] text-[#ef4444]">delete_forever</span>
                          Delete Forever
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-0.5">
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
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
        {!isUnmapped && (
          <div className="mt-3">
            <ProjectCardMetricRows
              sceneCount={sceneCount || 1}
              rootArtistsCount={rootArtistsCount}
              recommendedCount={recommendedCount}
              labelCount={labelCount}
              deepCutsCount={deepCutsCount}
              showResults={project.status === 'completed' || isTrashed}
            />
          </div>
        )}
      </div>
    </div>
  );
});
