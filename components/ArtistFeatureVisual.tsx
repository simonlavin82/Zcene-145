import React from 'react';
import { Button, ContextualIndicator } from './DesignSystem';

const ArtistFeatureVisual: React.FC<{ className?: string }> = ({ className }) => {
    return (
        <div className={`w-full min-h-[620px] bg-zinc-950 border border-zinc-800/50 rounded-2xl flex items-center justify-center p-4 sm:p-6 md:p-8 overflow-hidden relative pointer-events-none select-none ${className || ''}`}>
            {/* Background Image Overlay */}
            <img
                src="https://storage.googleapis.com/zcene-prod-assets/Artist%20background.png"
                alt=""
                className="absolute inset-0 w-full h-full object-cover opacity-20"
            />
            {/* Gradient for depth */}
            <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent z-0" />

            {/* Live-Parity 3-Zone Route / Stops ROOTS Panel */}
            <div className="w-full max-w-md bg-zinc-900 border border-zinc-600/50 flex flex-col overflow-hidden text-left relative z-10 rounded-2xl shadow-2xl font-sans">
                {/* Panel Header (Matching GraphPage ROOTS Header) */}
                <div className="h-12 flex-shrink-0 border-b border-zinc-600/50 flex items-center justify-between px-4 bg-zinc-900 relative z-[60]">
                    <div className="flex items-center gap-2 overflow-hidden">
                        <h2 className="text-base text-white font-medium uppercase tracking-widest whitespace-nowrap">Roots</h2>
                        <ContextualIndicator size="md" state="action" className="shadow-sm">
                            3
                        </ContextualIndicator>
                    </div>
                    <span className="w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 leading-none">
                        <span className="material-symbols-outlined !text-[18px]">left_panel_close</span>
                    </span>
                </div>

                {/* 1) Pinned Global Top Bar: SCENES + Single Global Library Utility Button */}
                <div className="shrink-0 px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between gap-2 bg-zinc-900">
                    <h3 className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                        Scenes
                    </h3>
                    <span className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 text-[11px] font-medium leading-none">
                        <span className="material-symbols-outlined !text-[14px]">queue_music</span>
                        <span>Library</span>
                        <span className="text-[10px] font-mono px-1 rounded bg-zinc-800 text-zinc-400">
                            142
                        </span>
                    </span>
                </div>

                {/* 2) Vertical Route / Stops Scene Card Stack */}
                <div className="flex-1 px-4 py-3 space-y-3 bg-zinc-900">
                    <div className="flex flex-col" role="tablist" aria-label="Project Scenes">
                        {/* Stop 1: Active & Expanded Scene Card */}
                        <div
                            role="tab"
                            aria-selected={true}
                            className="relative rounded-xl border border-primary bg-zinc-950 shadow-sm select-none"
                        >
                            {/* Card Header Row locked to top rail */}
                            <div className="pl-3 pr-4 py-3 flex items-center justify-between gap-2 min-h-[20px]">
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 border bg-primary/15 border-primary/40 text-primary">
                                        1
                                    </span>
                                    <span className="text-xs font-medium truncate text-primary">
                                        Scene 1
                                    </span>
                                </div>
                                <div className="flex items-center gap-0.5 shrink-0 -my-1">
                                    <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                                        <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                    </span>
                                </div>
                            </div>

                            {/* Expanded Inline Accordion Body */}
                            <div className="px-3 pb-3 pt-1 border-t border-zinc-800/70 space-y-2">
                                <div className="relative pt-1.5">
                                    <input
                                        autoComplete="off"
                                        data-1p-ignore="true"
                                        data-lpignore="true"
                                        type="search"
                                        value=""
                                        readOnly
                                        placeholder="Add root artist"
                                        className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-4 pr-11 text-sm font-normal text-white placeholder:text-zinc-500 focus:outline-none"
                                    />
                                    <div className="absolute right-1 top-[calc(50%+3px)] -translate-y-1/2 flex items-center">
                                        <span className="flex items-center justify-center rounded-xl w-8 h-8 flex-shrink-0 bg-transparent text-zinc-500 leading-none">
                                            <span className="material-symbols-outlined !text-lg">add</span>
                                        </span>
                                    </div>
                                </div>

                                <div className="space-y-1.5 pt-0.5">
                                    <div className="h-8 w-full flex items-center justify-between gap-2 pl-3.5 pr-1 rounded-lg bg-zinc-800/70 border border-zinc-800 text-white">
                                        <span className="text-[13px] font-normal select-none truncate">The Get Up Kids</span>
                                        <span className="flex-shrink-0 w-8 h-7 flex items-center justify-center rounded-lg text-zinc-400 leading-none">
                                            <span className="material-symbols-outlined !text-[16px]">close</span>
                                        </span>
                                    </div>
                                    <div className="h-8 w-full flex items-center justify-between gap-2 pl-3.5 pr-1 rounded-lg bg-zinc-800/70 border border-zinc-800 text-white">
                                        <span className="text-[13px] font-normal select-none truncate">Jimmy Eat World</span>
                                        <span className="flex-shrink-0 w-8 h-7 flex items-center justify-center rounded-lg text-zinc-400 leading-none">
                                            <span className="material-symbols-outlined !text-[16px]">close</span>
                                        </span>
                                    </div>
                                </div>

                                <div className="pt-2.5 flex items-center gap-2 text-[10px] font-medium uppercase tracking-widest text-zinc-400">
                                    <span className="material-symbols-outlined !text-sm text-zinc-500">expand_more</span>
                                    <span>Anchors</span>
                                    <ContextualIndicator size="md" state="action">
                                        1
                                    </ContextualIndicator>
                                </div>
                            </div>
                        </div>

                        {/* Vertical Route Spine + Auto-Inserted Collapsed Bridge Scene Stop */}
                        <div className="flex flex-col items-stretch">
                            <div className="pl-[13px]">
                                <div className="w-5 flex justify-center">
                                    <div className="w-px h-1.5 bg-zinc-700/80" />
                                </div>
                            </div>
                            <div
                                role="tab"
                                aria-selected={false}
                                className="relative rounded-xl border border-dashed border-zinc-700/80 bg-zinc-950/45 select-none"
                            >
                                <div className="pl-3 pr-4 py-3">
                                    <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                            <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 border border-dashed bg-zinc-900/80 border-zinc-700/80 text-zinc-400">
                                                2
                                            </span>
                                            <span className="material-symbols-outlined !text-[14px] text-zinc-400 shrink-0">join_inner</span>
                                            <span className="text-xs font-medium truncate text-zinc-300">
                                                Bridge Scene
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-0.5 shrink-0 -my-1">
                                            <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                                                <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                            </span>
                                        </div>
                                    </div>
                                    <div className="pl-[30px] mt-1 space-y-1.5">
                                        <p className="text-[11px] leading-snug text-zinc-400 line-clamp-3 break-words">
                                            The Get Up Kids · American Football
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <div className="pl-[13px]">
                                <div className="w-5 flex justify-center">
                                    <div className="w-px h-1.5 bg-zinc-700/80" />
                                </div>
                            </div>
                        </div>

                        {/* Stop 3: Compact Collapsed Scene Card */}
                        <div
                            role="tab"
                            aria-selected={false}
                            className="relative rounded-xl border border-zinc-800 bg-zinc-950 select-none"
                        >
                            <div className="pl-3 pr-4 py-3">
                                <div className="flex items-center justify-between gap-2 min-h-[20px]">
                                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                        <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 border bg-zinc-900 border-zinc-800 text-zinc-500">
                                            3
                                        </span>
                                        <span className="text-xs font-medium truncate text-zinc-200">
                                            Scene 2
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-0.5 shrink-0 -my-1">
                                        <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                                            <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                                        </span>
                                    </div>
                                </div>
                                <div className="pl-[30px] mt-1 space-y-1.5">
                                    <p className="text-[11px] leading-snug text-zinc-400 line-clamp-3 break-words">
                                        American Football
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* + Add Scene Secondary Button */}
                    <Button
                        type="button"
                        variant="secondary"
                        iconPosition="left"
                        fullWidth
                        tabIndex={-1}
                    >
                        <span className="material-symbols-outlined !text-[18px]">add</span>
                        <span>Add Scene</span>
                    </Button>
                </div>

                {/* 3) Permanently Pinned Primary CTA Footer */}
                <div className="shrink-0 border-t border-zinc-800/80 bg-zinc-900 px-4 py-3">
                    <div className="w-full flex items-center justify-center gap-2 bg-white px-6 py-2 text-sm rounded-xl font-medium text-brand-black">
                        <span>Update Zcene</span>
                        <ContextualIndicator size="md" state="on-light">
                            3
                        </ContextualIndicator>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default ArtistFeatureVisual;
