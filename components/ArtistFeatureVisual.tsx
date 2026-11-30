import React from 'react';

const ArtistFeatureVisual: React.FC<{ className?: string }> = ({ className }) => {
    return (
        <div className={`w-full aspect-[3/4] md:aspect-video bg-zinc-950 border border-zinc-800/50 flex items-center justify-center p-4 md:p-8 overflow-hidden relative pointer-events-none ${className}`}>
             {/* Background Image Overlay */}
             <img 
                src="https://storage.googleapis.com/zcene-prod-assets/Artist%20background.png" 
                alt="" 
                className="absolute inset-0 w-full h-full object-cover opacity-20"
             />
             {/* Gradient for depth */}
             <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/40 to-transparent z-0"></div>

             <div className="w-full h-full md:max-w-xl bg-zinc-900 border border-zinc-600/50 flex flex-col overflow-hidden text-left relative z-10 rounded-2xl font-sans">
                {/* Header (Matching App's Panel Header) */}
                <div className="h-12 flex-shrink-0 border-b border-zinc-600/50 flex items-center justify-between px-4 bg-zinc-900 relative z-[60]">
                    <div className="flex items-center gap-2 overflow-hidden">
                        <h2 className="text-base text-white font-medium uppercase tracking-widest whitespace-nowrap">Roots</h2>
                        <span className="h-5 w-5 rounded-md flex items-center justify-center text-[9px] font-bold border transition-all duration-500 shadow-sm bg-zinc-900 text-white border-white/20">
                            2
                        </span>
                    </div>
                    <button className="relative z-[70] w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors leading-none pointer-events-auto">
                        <span className="material-symbols-outlined !text-[18px]">left_panel_close</span>
                    </button>
                </div>
                
                <div className="flex-grow flex flex-col min-h-0 bg-zinc-900 overflow-hidden">
                    <div className="flex-grow overflow-y-auto scrollbar-none">
                        {/* V43/V44 Multi-Scene Switcher Strip (Matching GraphPage.tsx) */}
                        <div className="px-4 pt-4 pb-2 border-b border-zinc-800/80 relative z-20">
                            <div className="flex items-center justify-between mb-2">
                                <h3 className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">
                                    Scenes
                                </h3>
                                <button
                                    type="button"
                                    className="h-7 flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white transition-all text-[11px] font-medium leading-none cursor-pointer active:scale-95 group"
                                >
                                    <span className="material-symbols-outlined !text-[14px]">add</span>
                                    <span>Add Scene</span>
                                </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5 relative" role="tablist" aria-label="Project Scenes">
                                <div
                                    role="tab"
                                    aria-selected={true}
                                    className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all select-none bg-zinc-800 text-primary border border-zinc-700 ring-1 ring-primary/30 shadow-sm"
                                >
                                    <span>Scene 1</span>
                                    <span className="text-[10px] font-mono px-1 rounded bg-primary/15 text-primary">
                                        2
                                    </span>
                                    <span className="w-5 h-5 -mr-1 rounded flex items-center justify-center text-zinc-400">
                                        <span className="material-symbols-outlined !text-[15px]">more_vert</span>
                                    </span>
                                </div>
                                <div
                                    role="tab"
                                    aria-selected={false}
                                    className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all select-none bg-zinc-950 text-zinc-400 border border-zinc-800"
                                >
                                    <span>Scene 2</span>
                                    <span className="text-[10px] font-mono px-1 rounded bg-zinc-900 text-zinc-500">
                                        1
                                    </span>
                                    <span className="w-5 h-5 -mr-1 rounded flex items-center justify-center text-zinc-400">
                                        <span className="material-symbols-outlined !text-[15px]">more_vert</span>
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div className="px-4 pt-4 pb-2">
                            <div className="flex items-center justify-between mb-3">
                                <h3 className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">Artists</h3>
                                <button className="h-7 flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 hover:border-zinc-600 text-zinc-300 hover:text-white transition-all text-[11px] font-medium leading-none cursor-pointer active:scale-95 group">
                                    <span className="material-symbols-outlined !text-[14px]">queue_music</span>
                                    <span>Library</span>
                                    <span className="text-[10px] font-mono px-1 rounded bg-zinc-800 text-zinc-400 group-hover:text-zinc-200">142</span>
                                </button>
                            </div>
                            <div className="relative">
                                <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                                    type="search"
                                    value="The Get Up Kids"
                                    readOnly
                                    placeholder="Add root artist"
                                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-4 pr-20 text-sm font-normal text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none transition-all"
                                />
                                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                    <button className="w-8 h-8 flex flex-shrink-0 items-center justify-center rounded-xl text-zinc-400 hover:text-white transition-colors leading-none">
                                        <span className="material-symbols-outlined !text-[18px]">mic</span>
                                    </button>
                                    <button
                                        className="flex items-center justify-center rounded-xl bg-white text-brand-black w-8 h-8 flex-shrink-0 hover:scale-105 active:scale-95 transition-all"
                                    >
                                        <span className="material-symbols-outlined !text-lg">add</span>
                                    </button>
                                </div>
                            </div>
                            <div className="space-y-1 pt-3">
                                <div className="flex items-center gap-1 group">
                                    <div className="h-10 flex items-center gap-3 flex-grow overflow-hidden text-left px-3 rounded-xl bg-zinc-700/60 text-white backdrop-blur-sm transition-all border border-transparent">
                                        <span className="material-symbols-outlined !text-[18px] text-primary">check_circle</span>
                                        <span className="text-sm font-medium select-none truncate">The Get Up Kids</span>
                                    </div>
                                    <button className="flex-shrink-0 text-zinc-500 w-8 h-8 flex items-center justify-center rounded-xl hover:text-red-400 transition-colors leading-none">
                                        <span className="material-symbols-outlined !text-[18px]">remove_circle</span>
                                    </button>
                                </div>
                                <div className="flex items-center gap-1 group">
                                    <div className="h-10 flex items-center gap-3 flex-grow overflow-hidden text-left px-3 rounded-xl bg-zinc-700/60 text-white backdrop-blur-sm transition-all border border-transparent">
                                        <span className="material-symbols-outlined !text-[18px] text-primary">check_circle</span>
                                        <span className="text-sm font-medium select-none truncate">Jimmy Eat World</span>
                                    </div>
                                    <button className="flex-shrink-0 text-zinc-500 w-8 h-8 flex items-center justify-center rounded-xl hover:text-red-400 transition-colors leading-none">
                                        <span className="material-symbols-outlined !text-[18px]">remove_circle</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                        
                        <div className="px-4 mb-2">
                             <button className="flex items-center gap-2 text-[10px] font-bold text-zinc-500 hover:text-zinc-300 transition-colors uppercase tracking-widest">
                                <span className="material-symbols-outlined !text-sm">expand_more</span>
                                Anchors
                             </button>
                        </div>

                        <div className="px-4 pt-4 pb-12">
                            <button className="w-full flex items-center justify-center gap-2 bg-white px-6 py-2 text-sm rounded-xl font-medium text-brand-black transition-all duration-500 hover:opacity-90">
                                <span>Update Zcene</span>
                                <span className="h-5 w-5 rounded-md flex items-center justify-center text-[9px] font-bold border transition-all duration-500 bg-transparent border-brand-black text-brand-black">
                                    2
                                </span>
                            </button>
                        </div>
                    </div>
                </div>
             </div>
        </div>
    );
};

export default ArtistFeatureVisual;
