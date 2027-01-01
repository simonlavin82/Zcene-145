import React, { useMemo, useRef } from 'react';
import { Pin } from 'lucide-react';
import { View } from '../types';
import { InstagramIcon, MicIcon, StackIcon, TokenIcon } from './Icons';
import Header from './Header';
import { Button, ContextualIndicator, Pill } from './ui/Primitives';
import { HairlineRow } from './ui/HairlineRow';
import { GravityDots } from './GravityReadout';
import { DocsPageShell, useSectionScrollSpy } from './ui/DocsSidebarNav';
import { SaveAsPdfButton, PrintMasthead, usePrintDocument } from './ui/PrintSystem';
import { GlobalFooter } from './GlobalFooter';
import { nodeTypeColorMap } from '../utils/formatters';
import { evaluateOnboardingStatus, OnboardingProgress } from '../utils/onboardingStatus';
import {
    ZCENE_SUPPORT_EMAIL,
    ZCENE_SUPPORT_MAILTO,
    ZCENE_TSHIRT_MAILTO,
    ZCENE_INSTAGRAM_URL,
    ZCENE_INSTAGRAM_HANDLE,
    ZCENE_BUYMEACOFFEE_URL,
    TOKEN_PRICING,
} from '../shared/tokenEconomy';

// --- Visual Support Components ---

const MockUIContainer: React.FC<{ children: React.ReactNode; title?: string }> = ({ children, title }) => (
    <div className="border border-zinc-700 bg-zinc-900 rounded-xl overflow-hidden my-6 print-preserve-surface zcene-print-keep">
        {title && (
            <div className="px-4 py-2 border-b border-zinc-700 bg-zinc-800/50 flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-400">{title}</span>
                <div className="flex gap-1.5">
                    <div className="w-2 h-2 rounded-full bg-zinc-700"></div>
                    <div className="w-2 h-2 rounded-full bg-zinc-700"></div>
                    <div className="w-2 h-2 rounded-full bg-zinc-700"></div>
                </div>
            </div>
        )}
        <div className="p-6">
            {children}
        </div>
    </div>
);

const InteractionVisual = () => (
    <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-4 print:gap-3">
            <div className="flex flex-col items-center text-center p-6 print:p-4 bg-zinc-950/50 border border-zinc-800 rounded-xl zcene-print-keep">
                <div className="w-12 h-12 flex items-center justify-center rounded-xl bg-zinc-800 text-primary mb-4">
                    <span className="material-symbols-outlined !text-3xl">drag_pan</span>
                </div>
                <h4 className="text-base font-medium text-zinc-200 mb-2">Pan &amp; Explore</h4>
                <p className="text-sm text-zinc-500 leading-relaxed">Click and drag anywhere on the map to glide between scenes, clusters, and cross-scene bridge lines.</p>
            </div>
            <div className="flex flex-col items-center text-center p-6 print:p-4 bg-zinc-950/50 border border-zinc-800 rounded-xl zcene-print-keep">
                <div className="w-12 h-12 flex items-center justify-center rounded-xl bg-zinc-800 text-primary mb-4">
                    <span className="material-symbols-outlined !text-3xl">pinch</span>
                </div>
                <h4 className="text-base font-medium text-zinc-200 mb-2">Zoom &amp; Fit</h4>
                <p className="text-sm text-zinc-500 leading-relaxed">Scroll, pinch, or use the map controls to zoom in tightly or re-center the full view in one click.</p>
            </div>
            <div className="flex flex-col items-center text-center p-6 print:p-4 bg-zinc-950/50 border border-zinc-800 rounded-xl zcene-print-keep">
                <div className="w-12 h-12 flex items-center justify-center rounded-xl bg-zinc-800 text-primary mb-4">
                    <span className="material-symbols-outlined !text-3xl">ads_click</span>
                </div>
                <h4 className="text-base font-medium text-zinc-200 mb-2">Hover &amp; Click</h4>
                <p className="text-sm text-zinc-500 leading-relaxed">Hover any Artist, Label, or metadata node for instant contextual snippets. Click any node to pin its snippet on the map, opening Deep Cuts for Artists and Labels or locking cross-scene highlights for Genre, Origin, and Founded.</p>
            </div>
        </div>

        {/* Live Canvas Controls & Legend Filter Preview */}
        <div className="p-4 bg-zinc-950 border border-zinc-800 rounded-xl flex flex-wrap items-center justify-between gap-3 print-preserve-surface zcene-print-keep">
            <div className="flex items-center gap-1.5">
                <span className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300" title="Fit to screen">
                    <span className="material-symbols-outlined !text-[18px]">center_focus_strong</span>
                </span>
                <span className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300" title="Zoom in">
                    <span className="material-symbols-outlined !text-[18px]">zoom_in</span>
                </span>
                <span className="w-8 h-8 rounded-xl bg-zinc-900 border border-zinc-700 flex items-center justify-center text-zinc-300" title="Zoom out">
                    <span className="material-symbols-outlined !text-[18px]">zoom_out</span>
                </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
                {[
                    { icon: 'album', label: 'Root Artist', color: nodeTypeColorMap.seed },
                    { icon: 'equalizer', label: 'Artist', color: nodeTypeColorMap.ai },
                    { icon: 'label', label: 'Label', color: nodeTypeColorMap.label },
                    { icon: 'library_music', label: 'Genre', color: nodeTypeColorMap.genre },
                    { icon: 'location_on', label: 'Origin', color: nodeTypeColorMap.country },
                    { icon: 'event', label: 'Founded', color: nodeTypeColorMap.founded },
                ].map((pill) => (
                    <span
                        key={pill.label}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-zinc-900 border border-zinc-700/80 text-[11px] font-medium text-zinc-200"
                    >
                        <span
                            className="material-symbols-outlined !text-[15px]"
                            style={{ color: pill.color, fontVariationSettings: "'FILL' 1" }}
                        >
                            {pill.icon}
                        </span>
                        {pill.label}
                    </span>
                ))}
            </div>
        </div>
    </div>
);

const ArtistManagementMock = () => (
    <div className="space-y-2.5 max-w-sm mx-auto">
        {/* Global Top Strip */}
        <div className="flex items-center justify-between pb-2 border-b border-zinc-800/80">
            <span className="text-[10px] font-medium uppercase tracking-widest text-zinc-500">Scenes</span>
            <span className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-xl border border-zinc-700 bg-zinc-900 text-zinc-300 text-[11px] font-medium leading-none">
                <span className="material-symbols-outlined !text-[14px]">queue_music</span>
                Library
                <span className="text-[10px] font-mono px-1 rounded bg-zinc-800 text-zinc-400">1084</span>
            </span>
        </div>

        {/* Vertical Route / Stops Stack */}
        <div className="flex flex-col">
            {/* Stop 1 */}
            <div className="rounded-xl border border-primary bg-zinc-950 shadow-sm pl-3 pr-4 py-3">
                <div className="flex items-center justify-between gap-2 min-h-[20px]">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold bg-primary/15 border border-primary/40 text-primary shrink-0">1</span>
                        <span className="text-xs font-medium text-primary truncate">NYCHC</span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0 -my-1">
                        <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                            <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                        </span>
                    </div>
                </div>
                <div className="pl-[30px] mt-1 space-y-1.5">
                    <p className="text-[11px] leading-snug text-zinc-400 line-clamp-3 break-words">Madball</p>
                </div>
            </div>

            {/* Auto-Inserted Collapsed Bridge Scene Stop */}
            <div className="pl-[13px]">
                <div className="w-5 flex justify-center">
                    <div className="w-px h-1.5 bg-zinc-700/80" />
                </div>
            </div>
            <div className="rounded-xl border border-dashed border-zinc-600/80 bg-zinc-800/60">
                <div className="pl-3 pr-4 py-3">
                    <div className="flex items-center justify-between gap-2 min-h-[20px]">
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <span className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold bg-zinc-900 border border-dashed border-zinc-600/80 text-zinc-300 shrink-0">2</span>
                            <span className="material-symbols-outlined !text-[14px] text-zinc-400 shrink-0">join_inner</span>
                            <span className="text-xs font-medium text-zinc-200 truncate">Bridge Scene</span>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0 -my-1">
                            <span className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-400 shrink-0">
                                <span className="material-symbols-outlined !text-[16px]">more_vert</span>
                            </span>
                        </div>
                    </div>
                    <div className="pl-[30px] mt-1 space-y-1.5">
                        <p className="text-[11px] leading-snug text-zinc-400 line-clamp-3 break-words">Madball · Blur</p>
                    </div>
                </div>
            </div>
            <div className="pl-[13px]">
                <div className="w-5 flex justify-center">
                    <div className="w-px h-1.5 bg-zinc-700/80" />
                </div>
            </div>

            {/* Stop 3 (Expanded) */}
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
                                className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-4 pr-11 text-sm font-normal text-white placeholder:text-zinc-500 focus:outline-none"
                            />
                            <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center">
                                <span className="flex items-center justify-center rounded-xl w-8 h-8 flex-shrink-0 bg-transparent text-zinc-500 leading-none">
                                    <span className="material-symbols-outlined !text-lg">add</span>
                                </span>
                            </div>
                        </div>
                    </div>
                    <div className="h-8 w-full flex items-center justify-between gap-2 pl-3.5 pr-1 bg-zinc-800/70 border border-zinc-800 rounded-lg text-white">
                        <span className="text-[13px] font-normal select-none truncate">Radiohead</span>
                        <span className="w-8 h-7 flex items-center justify-center rounded-lg text-zinc-400 shrink-0">
                            <span className="material-symbols-outlined !text-[16px]">close</span>
                        </span>
                    </div>
                    <div className="pt-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[10px] uppercase tracking-widest text-zinc-400 font-medium">
                            <span>Anchors</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            <span className="px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-300 font-mono">
                                1990-2024
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-300">
                                Include: UK
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-300">
                                Label: XL
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <Button type="button" variant="secondary" iconPosition="left" fullWidth tabIndex={-1} className="pointer-events-none">
            <span className="material-symbols-outlined !text-[18px]">add</span>
            <span>Add Scene</span>
        </Button>

        {/* Pinned Primary CTA */}
        <div className="pt-2 border-t border-zinc-800/80">
            <div className="w-full flex items-center justify-center gap-2 bg-white px-6 py-2.5 text-sm rounded-xl font-medium text-brand-black">
                <span>Create Zcene</span>
                <ContextualIndicator size="md" state="on-light">2</ContextualIndicator>
            </div>
        </div>
    </div>
);

const DeepCutMock = () => (
    <div className="space-y-4">
        {/* Header with Badges, Copy & Actions */}
        <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-4">
            <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 bg-zinc-800 border border-primary/30 rounded-xl flex-shrink-0 flex items-center justify-center">
                    <span
                        className="material-symbols-outlined !text-2xl"
                        style={{ color: nodeTypeColorMap.seed, fontVariationSettings: "'FILL' 1" }}
                    >
                        album
                    </span>
                </div>
                <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                        <h4 className="text-base font-medium text-white truncate">Jimmy Eat World</h4>
                        <span className="material-symbols-outlined !text-[14px] text-zinc-500">content_copy</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        <span className="text-[9px] font-mono uppercase tracking-[0.16em] text-zinc-400">MIDWEST EMO</span>
                        <Pill tone="primary" variant="outlined" size="xs">
                            Root
                        </Pill>
                        <Pill tone="success" variant="outlined" size="xs">
                            Library
                        </Pill>
                    </div>
                </div>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
                <span className="w-7 h-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300" title="Save to My Stack">
                    <StackIcon className="!text-[15px]" />
                </span>
                <span className="w-7 h-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-primary" title="Add to Markers">
                    <span className="material-symbols-outlined !text-[15px]">stylus_highlighter</span>
                </span>
                <span className="w-7 h-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-primary" title="Edit note">
                    <span className="material-symbols-outlined !text-[15px]">sticky_note_2</span>
                </span>
                <span className="w-7 h-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300" title="Pin card">
                    <Pin size={13} />
                </span>
            </div>
        </div>

        {/* Section Divider above Gravity */}
        <div className="border-t border-zinc-800/60" />

        {/* Gravity Readout (Lineage + Sound) */}
        <div className="@container px-3 py-2 bg-zinc-950/70 border border-zinc-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold uppercase tracking-[0.2em] text-zinc-500">Gravity</span>
                <span className="text-[10px] font-medium leading-snug text-white">
                    The Get Up Kids
                </span>
            </div>
            <div className="grid grid-cols-1 @[350px]:grid-cols-2 gap-x-3 gap-y-1.5 w-full min-w-0">
                <span className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px] w-[46px] @[350px]:w-auto shrink-0 whitespace-nowrap">Lineage</span>
                    <GravityDots dots={5} tone="lineage" kind="Lineage" label="Inner Circle" size="sm" />
                    <span className="text-[10px] font-medium leading-snug text-zinc-300 whitespace-nowrap truncate">Inner Circle</span>
                </span>
                <span className="flex items-center gap-1.5 min-w-0">
                    <span className="text-[8px] font-mono tracking-widest uppercase select-none text-zinc-500 leading-none translate-y-[0.5px] w-[46px] @[350px]:w-auto shrink-0 whitespace-nowrap">Sound</span>
                    <GravityDots dots={4} tone="sound" kind="Sound" label="Close DNA" size="sm" />
                    <span className="text-[10px] font-medium leading-snug text-zinc-300 whitespace-nowrap truncate">Close DNA</span>
                </span>
            </div>
        </div>

        {/* 30s Audio Preview Bar */}
        <div className="flex items-center gap-3 px-3 py-2 bg-zinc-950/70 border border-zinc-800 rounded-xl">
            <span className="w-7 h-7 rounded-full bg-primary text-brand-black flex items-center justify-center flex-shrink-0">
                <span className="material-symbols-outlined !text-[16px]">play_arrow</span>
            </span>
            <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-zinc-200 font-medium truncate">Clarity (30s Preview)</span>
                    <span className="text-zinc-500 font-mono text-[10px]">0:30</span>
                </div>
                <div className="h-1 w-full bg-zinc-800 rounded-full overflow-hidden">
                    <div className="h-full w-2/5 bg-primary rounded-full"></div>
                </div>
            </div>
        </div>

        {/* Organic Markers Ink & Shared Member Preview */}
        <div className="p-3 bg-zinc-950/70 border border-zinc-800 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300 font-medium flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#c084fc]"></span>
                    Tap any ink mark to solo
                </span>
                <span className="text-[10px] font-mono text-zinc-500">90s Emo Core</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-200 pt-0.5">
                <span className="px-2 py-0.5 rounded-full border border-[#c084fc]/80">Emo</span>
                <span className="px-2 py-0.5 rounded-full border border-[#c084fc]/80">1993</span>
                <span className="text-[11px] text-zinc-500">
                    Also in <span className="text-primary">The Get Up Kids</span>
                </span>
            </div>
        </div>

        {/* Q&A (Deep Web) Mini Drawer */}
        <div className="bg-zinc-950/80 p-3.5 border border-zinc-800 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between">
                <span className="text-[9px] font-bold text-zinc-400 uppercase tracking-widest flex items-center gap-1.5">
                    <MicIcon className="!text-[13px] text-primary" />
                    Q&amp;A · Deep Web
                </span>
                <span className="text-[10px] font-mono text-primary">3T / 3 Msgs</span>
            </div>
            <div className="flex justify-end">
                <div className="bg-zinc-800 text-xs px-3 py-2 rounded-xl text-zinc-200">
                    How do they link to Vagrant Records?
                </div>
            </div>
            <div className="flex justify-start">
                <div className="bg-zinc-900 border border-zinc-800 text-xs px-3 py-2 rounded-xl text-zinc-400">
                    Shared touring circuits and early split 7-inch releases bridged Tempe and Kansas City...
                </div>
            </div>
        </div>
    </div>
);

const MagazineViewMock = () => (
    <div className="space-y-3 max-w-md mx-auto">
        {/* Zine Toolbar */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-zinc-800">
            <HairlineRow
                dividerClassName="border-zinc-700"
                className="text-[9px] font-mono uppercase tracking-[0.14em] text-zinc-400"
                items={[
                    <span key="z" className="text-zinc-200 font-semibold">Zine Edition</span>,
                    <span key="o">Overarching</span>,
                ]}
            />
            <div className="flex items-center gap-1.5">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-zinc-800 border border-zinc-700 text-[11px] font-medium text-zinc-200">
                    <span className="material-symbols-outlined !text-[13px]">edit_square</span>
                    Edit
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-brand-black text-[11px] font-semibold">
                    <span className="material-symbols-outlined !text-[13px]">picture_as_pdf</span>
                    Save as PDF
                </span>
            </div>
        </div>

        {/* Editorial Spread Preview */}
        <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="border-b border-zinc-800 pb-2 space-y-1">
                <HairlineRow
                    wrap
                    dividerClassName="border-zinc-700"
                    className="text-[9px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                    items={[
                        <span key="oz" className="text-zinc-200 font-semibold">Overarching Zine</span>,
                        <span key="sc"><span className="text-zinc-200 font-semibold tabular-nums">2</span> Scenes</span>,
                        <span key="rt"><span className="text-zinc-200 font-semibold tabular-nums">3</span> Roots</span>,
                    ]}
                />
                <h5 className="text-base font-semibold text-white tracking-tight">Midwest Emo &amp; Post-Hardcore Roots</h5>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                <div className="space-y-1.5">
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                        Built from DIY basement tours and independent 7-inch labels, this multi-scene Zine bridges regional waves into one printable dossier.
                    </p>
                    <div className="flex items-center gap-1.5 pt-1 text-[10px] text-zinc-500">
                        <span className="material-symbols-outlined !text-[13px] text-primary">mic</span>
                        <span>Voice dictation ready</span>
                    </div>
                </div>
                <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-2 space-y-1.5">
                    <div className="h-16 rounded-md bg-gradient-to-br from-zinc-800 via-zinc-900 to-primary/20 border border-zinc-700/70 flex items-center justify-center">
                        <span className="material-symbols-outlined text-zinc-400 !text-xl">photo_library</span>
                    </div>
                    <p className="text-[9px] text-zinc-400 font-mono truncate">
                        Slot 1/8 • https:// press photo + caption
                    </p>
                </div>
            </div>
        </div>
    </div>
);

const MyStackMock = () => (
    <div className="space-y-3 max-w-sm mx-auto">
        {/* Markers Bar Preview */}
        <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-primary/15 border border-primary/30 flex items-center justify-center text-primary flex-shrink-0">
                    <span className="material-symbols-outlined !text-[16px]">stylus_highlighter</span>
                </div>
                <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">Markers (up to 5)</p>
                    <p className="text-[10px] text-zinc-500 truncate">Label • Genre • Style • Origin • Era • Keywords</p>
                </div>
            </div>
            <Pill tone="success" variant="outlined" size="sm">
                Active
            </Pill>
        </div>

        {/* My Stack Shortlist Preview */}
        <div className="bg-zinc-900/90 border border-zinc-700 rounded-xl divide-y divide-zinc-800">
            <div className="px-3.5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <StackIcon className="!text-base text-primary" />
                    <span className="text-xs font-medium text-white">My Stack (2)</span>
                </div>
                <span className="text-[10px] text-zinc-500">Click name to copy</span>
            </div>
            {[
                { name: 'Jimmy Eat World', type: 'ARTIST', via: 'via 90s Emo' },
                { name: 'Vagrant Records', type: 'LABEL', via: 'via 90s Emo' },
            ].map((row) => (
                <div key={row.name} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                            <span className="text-sm font-medium text-zinc-100 truncate">{row.name}</span>
                            <span className="material-symbols-outlined !text-[13px] text-zinc-500">content_copy</span>
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                            <Pill tone="neutral" variant="soft" size="xs">
                                {row.type}
                            </Pill>
                            <span className="text-[10px] font-mono text-zinc-500 truncate">{row.via}</span>
                        </div>
                    </div>
                    <span className="w-7 h-7 rounded-lg bg-zinc-800 flex items-center justify-center text-zinc-400 flex-shrink-0" title="Move to Stack Archive">
                        <span className="material-symbols-outlined !text-[15px]">archive</span>
                    </span>
                </div>
            ))}
        </div>
    </div>
);

const UtilitiesMock = () => (
    <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
        <div className="p-3 rounded-xl bg-zinc-800/80 border border-zinc-700 flex items-center gap-2.5">
            <span className="material-symbols-outlined !text-[18px] text-primary">share</span>
            <div>
                <p className="text-xs font-medium text-white">Share Link</p>
                <p className="text-[10px] text-zinc-400">0T view &amp; clone</p>
            </div>
        </div>
        <div className="p-3 rounded-xl bg-zinc-800/80 border border-zinc-700 flex items-center gap-2.5">
            <span className="material-symbols-outlined !text-[18px] text-primary">content_copy</span>
            <div>
                <p className="text-xs font-medium text-white">Duplicate</p>
                <p className="text-[10px] text-zinc-400">0T Zcene copy</p>
            </div>
        </div>
        <div className="p-3 rounded-xl bg-zinc-800/80 border border-zinc-700 flex items-center gap-2.5">
            <span className="material-symbols-outlined !text-[18px] text-primary">call_split</span>
            <div>
                <p className="text-xs font-medium text-white">Save as New</p>
                <p className="text-[10px] text-zinc-400">Fork or Overwrite</p>
            </div>
        </div>
        <div className="p-3 rounded-xl bg-zinc-800/80 border border-zinc-700 flex items-center gap-2.5">
            <span className="material-symbols-outlined !text-[18px] text-primary">restore_from_trash</span>
            <div>
                <p className="text-xs font-medium text-white">30-Day Trash</p>
                <p className="text-[10px] text-zinc-400">0T instant restore</p>
            </div>
        </div>
    </div>
);

const PersistenceMock = () => (
    <div className="flex flex-col items-center gap-4 text-center py-2">
        <div className="flex items-center justify-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                <span className="material-symbols-outlined !text-2xl">laptop_mac</span>
            </div>
            <div className="w-14 h-14 rounded-xl bg-primary/15 border border-primary/40 flex items-center justify-center text-primary">
                <span className="material-symbols-outlined !text-3xl">cloud_sync</span>
            </div>
            <div className="w-12 h-12 rounded-xl bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                <span className="material-symbols-outlined !text-2xl">smartphone</span>
            </div>
        </div>
        <div className="px-4 py-2 bg-zinc-800/90 border border-zinc-700 rounded-xl text-xs font-medium text-zinc-300">
            Private Cloud Library • Desktop &amp; Mobile Sync
        </div>
    </div>
);

// --- Page Component ---

interface LegendItemProps {
    icon: string;
    color: string;
    title: string;
    description: string;
}

const LegendItem: React.FC<LegendItemProps> = ({ icon, color, title, description }) => (
    <div className="bg-zinc-900/50 p-6 flex flex-col gap-4 border border-zinc-800/50 hover:border-zinc-700 rounded-xl transition-colors zcene-print-keep">
        <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center flex-shrink-0 print-preserve-surface">
                <span
                    className="material-symbols-outlined !text-[24px]"
                    style={{ color, fontVariationSettings: "'FILL' 1" }}
                >
                    {icon}
                </span>
            </div>
            <h3 className="text-xl font-medium text-white">{title}</h3>
        </div>
        <p className="text-base text-zinc-400 leading-relaxed">{description}</p>
    </div>
);

const HelpSection: React.FC<{ title: string; id?: string; children: React.ReactNode }> = ({ title, id, children }) => (
    <section id={id} className="scroll-mt-6">
        <h2 className="text-3xl font-medium text-white tracking-tight border-b-2 border-primary/50 pb-2 mb-8">{title}</h2>
        {children}
    </section>
);

interface HelpPageProps {
    onNavigate: (view: View) => void;
    isActive: boolean;
    onClose?: () => void;
    isAdmin?: boolean;
    user: any;
    onLogoClick: () => void;
    isSmallScreen: boolean;
    stackCount: number;
    isStackNew: boolean;
    onOpenStack: () => void;
    onNavigateMenu?: (path: string) => void;
    onLogin?: () => void;
    onLogout: () => void;
    onDeleteAccount: () => void;
    isProfileOpen: boolean;
    setIsProfileOpen: (open: boolean) => void;
    isDeleteAccountModalOpen: boolean;
    setIsDeleteAccountModalOpen: (open: boolean) => void;
    isMenuOpen: boolean;
    setIsMenuOpen: (open: boolean) => void;
    onRestartWalkthrough?: () => void;
    onboardingProgress?: OnboardingProgress;
    tokenBalance?: number;
}

const HelpPage: React.FC<HelpPageProps> = ({
    onNavigate,
    isActive,
    onClose,
    isAdmin,
    user,
    onLogoClick,
    isSmallScreen,
    stackCount,
    isStackNew,
    onOpenStack,
    onLogin,
    onLogout,
    onDeleteAccount,
    isProfileOpen,
    setIsProfileOpen,
    isDeleteAccountModalOpen,
    setIsDeleteAccountModalOpen,
    isMenuOpen,
    setIsMenuOpen,
    onRestartWalkthrough,
    onboardingProgress,
    onNavigateMenu,
    tokenBalance = 0
}) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const walkthroughStatus = useMemo(
        () => evaluateOnboardingStatus(onboardingProgress),
        [onboardingProgress]
    );
    const { handlePrint } = usePrintDocument({
        title: 'Help',
        fallbackTitle: 'Help',
    });

    // Exact live parity with GraphPage.tsx legendConfig & legendOrder
    const legendItems: LegendItemProps[] = [
        {
            icon: 'album',
            color: nodeTypeColorMap.seed,
            title: 'Root Artist',
            description: "The artists you entered to anchor your scene. They form the starting point for every connection on the map."
        },
        {
            icon: 'equalizer',
            color: nodeTypeColorMap.ai,
            title: 'Artist',
            description: "Discovered artists curated by Zcene AI that share genuine musical DNA, peers, or label history with your roots."
        },
        {
            icon: 'label',
            color: nodeTypeColorMap.label,
            title: 'Label',
            description: "Record labels and independent imprints. Hover for scene-specific roster context and artist ties, or click to explore full label history in Deep Cuts."
        },
        {
            icon: 'library_music',
            color: nodeTypeColorMap.genre,
            title: 'Genre',
            description: "Musical styles and subgenres. Hover or click any Genre node to read a curated definition and illuminate matching artists across scenes."
        },
        {
            icon: 'location_on',
            color: nodeTypeColorMap.country,
            title: 'Origin',
            description: "Cities and countries where the music started. Whenever 2 or more artists on a board share a city, Origin pins automatically spotlight that local scene (like Bristol, UK or New York, US), while unique cities fall back to their country pin."
        },
        {
            icon: 'event',
            color: nodeTypeColorMap.founded,
            title: 'Founded',
            description: "Era markers showing when artists formed, helping you trace musical waves and movements through time."
        }
    ];

    const sections = useMemo(() => [
        { id: 'what-zcene-can-do', title: 'What Zcene can do' },
        { id: 'choose-artists', title: 'Choosing your roots' },
        { id: 'getting-around', title: 'Getting around' },
        { id: 'digging-details', title: 'Digging for details' },
        { id: 'gravity', title: 'Gravity (Lineage & Sound)' },
        { id: 'magazine-view', title: 'Zine View & Save as PDF' },
        { id: 'curating-stack', title: 'Markers & My Stack' },
        { id: 'sharing-settings', title: 'Sharing, Forking & Trash' },
        { id: 'private-persistent', title: 'Private, Persistent & Mobile' },
        { id: 'token-economy', title: 'Token Economy & Pricing' },
        { id: 'legend-glossary', title: 'Legend Glossary' },
        { id: 'troubleshooting', title: 'Troubleshooting' },
        { id: 'contact-support', title: 'Official Support & Contact' }
    ], []);

    const navGroups = useMemo(() => [{ items: sections }], [sections]);
    const sectionIds = useMemo(() => sections.map((s) => s.id), [sections]);

    const { activeSectionId, scrollToSection } = useSectionScrollSpy({
        containerRef,
        sectionIds,
        isActive,
        syncHash: true,
    });

    return (
        <DocsPageShell
            scrollContainerRef={containerRef}
            groups={navGroups}
            activeSectionId={activeSectionId}
            onSelectSection={(id) => scrollToSection(id)}
            sidebarWidthClassName="w-56"
            sidebarAriaLabel="Help Sections"
            sheetTitle="Help Sections"
            mainClassName="space-y-24"
            printMasthead={<PrintMasthead documentTitle="HELP GUIDE" testId="help-print-masthead" />}
            header={
                <Header
                    user={user}
                    onLogoClick={onLogoClick}
                    onBack={onClose || onLogoClick}
                    view="subpage"
                    subpageTitle="Help"
                    isSmallScreen={isSmallScreen}
                    isMagazineViewOpen={false}
                    stackCount={stackCount}
                    isStackNew={isStackNew}
                    onOpenStack={onOpenStack}
                    onNavigate={onNavigateMenu || onNavigate}
                    onLogin={onLogin}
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
                    tokenBalance={tokenBalance}
                />
            }
            footer={<GlobalFooter onNavigate={onNavigate} isAdmin={isAdmin} currentView={View.Help} />}
        >
                    {/* WHAT ZCENE CAN DO */}
                    <section id="what-zcene-can-do" className="scroll-mt-6">
                        <div className="mb-10 border-b border-zinc-700 pb-8">
                            <div className="flex items-start justify-between gap-4 mb-4">
                                <h1 className="text-3xl font-medium text-white">Help</h1>
                                <SaveAsPdfButton
                                    onClick={handlePrint}
                                    testId="help-save-pdf-btn"
                                    title="Save Help Guide as PDF"
                                />
                            </div>
                            <p className="text-zinc-400 leading-relaxed max-w-3xl text-base">
                                Everything you need to build multi-scene connections maps, read Gravity signals, customize printable Zines, tune your Markers, and get the most out of Zcene on desktop and mobile.
                            </p>
                        </div>

                        <h2 className="text-3xl font-medium text-white tracking-tight border-b-2 border-primary/50 pb-2 mb-8">What Zcene can do</h2>
                        <div
                            data-testid="help-what-zcene-can-do"
                            className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-4 zcene-print-keep"
                        >
                            <p className="text-sm text-zinc-400 leading-relaxed">
                                Zcene is built around real scenes, established releases, and cultural lineage. Before a board comes together, every artist you add is checked against music history and live catalog records so your Connections, Deep Cuts, and Zines stay grounded in real music rather than guesswork.
                            </p>
                            <p className="text-sm text-zinc-400 leading-relaxed">
                                Because Zcene relies on established catalogs, brand-new acts, hyper-local bands, and artists with very small or unindexed releases may not be ready to explore just yet. If an artist does not go through, try a closely linked peer, label mate, or scene pioneer to open up the exact same territory.
                            </p>
                            <p className="text-sm text-zinc-400 leading-relaxed">
                                Across that archive, Zcene spans hundreds of thousands of established artists, hundreds of genres and micro-scenes, and decades of global recorded music. Blend up to 5 scenes on a single board to build customized Connections and personalized, shareable digital Zines.
                            </p>
                        </div>
                    </section>

                    {/* CHOOSING YOUR ROOTS */}
                    <HelpSection id="choose-artists" title="Choosing your roots">
                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-16 print:gap-6 items-center">
                            <div className="space-y-8">
                                <p className="text-zinc-400 text-base leading-relaxed">
                                    The artists you choose (your <strong>Roots</strong>) determine the musical DNA of your connections map. Build a focused single-root map, blend multiple roots together, or draft up to 5 scenes on one map.
                                </p>
                                <ul className="space-y-6">
                                    <li className="flex gap-5">
                                        <div className="w-8 h-8 rounded-md bg-primary/20 text-primary flex items-center justify-center flex-shrink-0 text-sm font-bold border border-primary/30">1</div>
                                        <div>
                                            <h5 className="font-medium text-zinc-200 text-base">Add Root Artists</h5>
                                            <p className="text-sm text-zinc-500 mt-1 leading-relaxed">Type artists manually, paste several at once separated by a semicolon (<strong>;</strong>), or import your personal music library from a <strong>.csv</strong> or Apple Music <strong>.xml</strong> file.</p>
                                        </div>
                                    </li>
                                    <li className="flex gap-5">
                                        <div className="w-8 h-8 rounded-md bg-primary/20 text-primary flex items-center justify-center flex-shrink-0 text-sm font-bold border border-primary/30">2</div>
                                        <div>
                                            <h5 className="font-medium text-zinc-200 text-base">Refine with Discovery Filters</h5>
                                            <p className="text-sm text-zinc-500 mt-1 leading-relaxed">Narrow results using the Era range slider (1965 through the rolling recent-year horizon), full world country origins (with <strong>Include</strong> or <strong>Exclude</strong> mode), canonical or custom genres, and creatable record labels.</p>
                                        </div>
                                    </li>
                                    <li className="flex gap-5">
                                        <div className="w-8 h-8 rounded-md bg-primary/20 text-primary flex items-center justify-center flex-shrink-0 text-sm font-bold border border-primary/30">3</div>
                                        <div>
                                            <h5 className="font-medium text-zinc-200 text-base">Multi-Scene Route &amp; Bridge Scenes (up to 5 Scenes)</h5>
                                            <p className="text-sm text-zinc-500 mt-1 leading-relaxed">Stack up to 5 scenes vertically with <strong>+ Add Scene</strong>. Once two adjacent scenes both have root artists, a read-only dashed <strong>Bridge Scene</strong> connector is automatically inserted between them (smart-numbered <strong>Bridge Scene 1 / 2</strong> when multiple exist; remove via <strong>...</strong>, with <strong>+ Add Bridge Scene</strong> also inserting if dismissed). Bridge Scenes inspect both flanking scenes to dig for a stepping-stone chain of up to 8 net-new connective artists, or write an honest <strong>Direct Connection</strong> interlude when the flanking scenes already overlap (keeping the map compact so you can click <strong>Read in Zine</strong> on the muted Bridge card to jump straight to that chapter). Populated Bridge chapters also pick up unique auto-seeded Wikimedia hero photography. Reorder draft or curated stops anytime via <strong>Move Up / Move Down</strong> and read the Overarching Zine connecting every chapter.</p>
                                        </div>
                                    </li>
                                </ul>
                            </div>
                            <MockUIContainer title="ROOTS">
                                <ArtistManagementMock />
                            </MockUIContainer>
                        </div>
                    </HelpSection>

                    {/* GETTING AROUND THE MAP */}
                    <HelpSection id="getting-around" title="Getting around the map">
                        <p className="text-zinc-400 max-w-3xl mb-10 text-base leading-relaxed">
                            The Connections map is built for tactile exploration. Pan across clusters, hover for quick context, and toggle node types on the fly. You can replay the 5-step walkthrough anytime from <strong>Account -&gt; Restart Walkthrough</strong>.
                            {user && (
                                <span
                                    data-testid="help-walkthrough-status"
                                    className="ml-2 inline-block text-xs font-mono text-zinc-500"
                                >
                                    {walkthroughStatus.isComplete
                                        ? '(Walkthrough: 5/5 Complete)'
                                        : `(Walkthrough: ${walkthroughStatus.completedCount}/5${walkthroughStatus.nextStepLabel ? ` · Next: ${walkthroughStatus.nextStepLabel}` : ''})`}
                                </span>
                            )}
                        </p>

                        <InteractionVisual />

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-12 mt-14">
                            <div className="space-y-4">
                                <h4 className="text-xl font-medium text-white flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary">visibility</span>
                                    Focus &amp; Hover Insights
                                </h4>
                                <p className="text-base text-zinc-400 leading-relaxed">
                                    Hover any Artist or Label to read scene-specific editorial hooks, compact Gravity meters (<strong>Lineage</strong> and <strong>Sound</strong>) on artists, and direct connection bullets without losing your place, or click on desktop to pin the snippet card alongside Deep Cuts. On any artist&apos;s pinned desktop snippet or mobile top snippet sheet, tap the artwork thumbnail to play a 30-second audio preview directly from the map (live-synced with Deep Cuts, Selected Works, and the Floating Audio Pill, with zero background fetches until tapped). Hover or click Genre, Origin (including promoted shared-city pins like <strong>Bristol, UK</strong> displaying full <strong>Bristol, United Kingdom</strong> in tooltips), or Founded nodes to pin a cross-scene spotlight on the map (press Esc or click empty map space to clear) without disturbing your active Deep Cut.
                                </p>
                            </div>
                            <div className="space-y-4">
                                <h4 className="text-xl font-medium text-white flex items-center gap-3">
                                    <span className="material-symbols-outlined text-primary">filter_list</span>
                                    Legend Filters &amp; Cross-Scene Bridges
                                </h4>
                                <p className="text-base text-zinc-400 leading-relaxed">
                                    Use the color-coded Legend pills along the map (or the compact filter menu on smaller screens) to show or hide Root Artists, Artists, Labels, Genres, Origins, and Founded eras. On multi-scene boards, expand the Legend bar (or click <code>More</code> in the compact drawer, or open a Scene options menu in Roots) to dim full scenes on the map or click the overlap chip (<code>join_inner</code>) on any scene pill to dim overlapping artists per scene (<code>Dim Duplicate Artists</code>, cascading any orphaned labels/tags cleanly while keeping shared context on surviving artists bright) with zero lingering lines, while resting dashed bridges link shared Artists and Labels and hovering or pinning Genre, Origin, or Founded illuminates yellow cross-scene arcs and artist counts.
                                </p>
                            </div>
                        </div>
                    </HelpSection>

                    {/* DIGGING FOR DETAILS */}
                    <HelpSection id="digging-details" title="Digging for details">
                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-16 print:gap-6 items-center">
                            <MockUIContainer title="Deep Cuts Panel">
                                <DeepCutMock />
                            </MockUIContainer>
                            <div className="space-y-6">
                                <p className="text-zinc-400 text-base leading-relaxed">
                                    The Deep Cuts panel is your research crate. Every artist or label you select opens here with rich editorial bios, discographies, instant listening previews, and one-tap utilities.
                                </p>
                                <div className="space-y-4">
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3 mb-2">
                                            <span className="material-symbols-outlined !text-lg text-primary">play_circle</span>
                                            30-Second Audio Previews &amp; Selected Works
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Tap Play lazily on demand from an artist&apos;s Map Snippet thumbnail, Deep Cuts Hero artwork, or compact cover-art thumbnails under Selected Works to play 30-second track snippets (zero background lookups on hover or selection). Playback, loading, countdown, and unavailable results stay live-synced across all surfaces and the <strong>Floating Audio Pill</strong> (with scrub slider and manual Next Artist skip); when no preview exists, overlays dim to a slash icon (<code>⊘</code>) alongside a quiet right-aligned <code>No preview</code> cue on Selected Works rows. Essential badges highlight 1 to 2 standout entry points on deeper catalogs alongside clean text rows for pre-1920 classical composers and direct Bandcamp and official links. Owners can also open Choose Cover Art on hover or tap on any verified artist in Deep Cuts or Zine View (Reading and Edit Modes) to pick another cover from that artist&apos;s Selected Works (sorted chronologically oldest-first) and sync its 30-second audio preview for that Zcene.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3 mb-2">
                                            <span className="material-symbols-outlined !text-lg text-primary">grain</span>
                                            Gravity (Lineage &amp; Sound)
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Above each artist&apos;s artwork in Deep Cuts and Zine View, quiet single-row 5-dot <strong>Gravity</strong> meters show <strong>Lineage</strong> (how closely the artist connects through your scene graph) and <strong>Sound</strong> (how closely their sonic DNA matches your root). On multi-root Zcenes (up to 25 roots), click any root toggle button or the <strong>+N</strong> overflow menu to compare an artist against any root on your board, keeping your chosen comparison root sticky as you flip through Deep Cuts cards.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3 mb-2">
                                            <span className="material-symbols-outlined !text-lg text-primary">sticky_note_2</span>
                                            Sticky Notes on Artists &amp; Labels
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Tap the <strong>Sticky Note</strong> icon between Marker and Pin on any Artist or Label card to type or dictate a short sleeve-note comment (up to 280 characters) directly from Deep Cuts or Zine View without entering Zine Edit mode. Populated cards use the same quiet yellow-icon toggle style as an active Pin, stay completely independent from pinning, show on shared links only when populated so friends can scan immediately, are searchable via <strong>Find in zine...</strong>, and print cleanly as a top-right rounded <strong>Note</strong> box beside the Artist or Label title in Save as PDF exports.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3 mb-2">
                                            <span className="material-symbols-outlined !text-lg text-primary">stylus_highlighter</span>
                                            Markers, Shared Members &amp; Pin
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Active <strong>Markers</strong> draw directly on card text with zero bar clutter: subtle hand-drawn loops circle matching metadata (including Label families and founded years) while fineliner underlines highlight matching terms in pull-quotes, bios, <strong>Members</strong> (keywords), and Zine essays. Tap any circled or underlined mark to inspect overlaps or solo that Marker (hiding all other strokes); drag-scrolling on mobile never drops focus. Inside <strong>Members</strong>, musicians are listed in a clean vertical roster with quiet &quot;Also in&quot; gold links to other artists on your Zcene, even when zero Markers are active. Click the highlighter icon to save an artist as a Marker, use <strong>Pin</strong> to anchor a card, or tap any name or album row to copy it.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3 mb-2">
                                            <MicIcon className="!text-lg text-primary" />
                                            Q&amp;A: Instant &amp; Deep Web (3T / 3 Messages)
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Use <strong>Instant</strong> for free ($0) scene-aware answers and artist connection trails straight from your map (including on shared links), or unlock a 3-question <strong>Deep Web</strong> pass for <strong>3T</strong> to ask open-ended questions grounded in live web sources. On shared links, save a copy to your Zcenes first to unlock Deep Web Q&amp;A and keep your chat history. Deep Web passes work on any saved artist, label, or Zcene and never expire.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </HelpSection>

                    {/* GRAVITY (LINEAGE & SOUND) */}
                    <HelpSection id="gravity" title="Gravity (Lineage & Sound)">
                        <p className="text-zinc-400 max-w-3xl mb-8 text-base leading-relaxed">
                            <strong>Gravity</strong> shows how closely any artist connects to your selected root on two independent 5-dot scales: <strong>Lineage</strong> (shared history on the map) and <strong>Sound</strong> (how alike their music feels). Hover or tap the info icon beside <strong>GRAVITY</strong> in Deep Cuts anytime for a quick reminder.
                        </p>

                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-8 mb-8">
                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4 zcene-print-keep">
                                <div>
                                    <h4 className="text-lg font-medium text-white mb-1.5">Lineage (0 to 5 Dots)</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Shows how closely two artists&apos; histories connect on the map through shared members, tours, direct influence, and cross-scene bridges. Immediate peers score highest, while artists separated by multiple hops or unbridged scenes sit toward the outer edge.
                                    </p>
                                </div>
                                <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
                                    {[
                                        { dots: 5, label: 'Inner Circle', note: 'Direct core peer or immediate collaborator.' },
                                        { dots: 4, label: 'Close Peer', note: 'Strong direct link or tight 1-hop neighbor.' },
                                        { dots: 3, label: 'Scene Peer', note: 'Part of the same extended movement or orbit.' },
                                        { dots: 2, label: 'Outer Orbit', note: 'Multiple hops away or across a Bridge Scene.' },
                                        { dots: 1, label: 'Far Edge', note: 'Distant indirect path on the constellation.' },
                                        { dots: 0, label: 'Unlinked', note: 'No connecting bridge between their scenes.' },
                                    ].map((tier) => (
                                        <div key={tier.label} className="py-2.5 flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <GravityDots dots={tier.dots} tone="lineage" kind="Lineage" label={tier.label} size="sm" />
                                                <span className="text-xs font-medium text-zinc-200 shrink-0">{tier.label}</span>
                                            </div>
                                            <span className="text-xs text-zinc-500 text-right">{tier.note}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4 zcene-print-keep">
                                <div>
                                    <h4 className="text-lg font-medium text-white mb-1.5">Sound (1 to 5 Dots)</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Captures how alike two artists&apos; music actually feels across <strong>energy</strong>, <strong>mood</strong>, <strong>melody</strong>, and <strong>instrumentation</strong> (spanning organic, acoustic playing through electronic texture), even across completely different genres or eras.
                                    </p>
                                </div>
                                <div className="divide-y divide-zinc-800/80 border-t border-zinc-800/80">
                                    {[
                                        { dots: 5, label: 'Sonic Twin', note: 'Nearly identical acoustic and textural footprint.' },
                                        { dots: 4, label: 'Close DNA', note: 'Strong overlap across most sonic axes.' },
                                        { dots: 3, label: 'Shared Pulse', note: 'Noticeable common feel with clear variation.' },
                                        { dots: 2, label: 'Distant Echo', note: 'Only subtle overlap in mood or pacing.' },
                                        { dots: 1, label: 'Sonic Contrast', note: 'Opposite ends of the sonic spectrum.' },
                                    ].map((tier) => (
                                        <div key={tier.label} className="py-2.5 flex items-center justify-between gap-3">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <GravityDots dots={tier.dots} tone="sound" kind="Sound" label={tier.label} size="sm" />
                                                <span className="text-xs font-medium text-zinc-200 shrink-0">{tier.label}</span>
                                            </div>
                                            <span className="text-xs text-zinc-500 text-right">{tier.note}</span>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>

                        <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3">
                            <h4 className="text-base font-medium text-white flex items-center gap-2">
                                <span className="material-symbols-outlined text-primary !text-[18px]">compare_arrows</span>
                                When Lineage and Sound Contrast
                            </h4>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm text-zinc-400 leading-relaxed">
                                <p className="m-0">
                                    <strong className="text-zinc-200">High Lineage, Low Sound:</strong> Two artists who grew up in the same scene, shared tours, or collaborated directly (4 to 5 Lineage dots) yet pushed their music in radically different sonic directions (1 to 2 Sound dots).
                                </p>
                                <p className="m-0">
                                    <strong className="text-zinc-200">Low Lineage, High Sound:</strong> Artists from distant scenes or separate eras with no direct map link (0 to 2 Lineage dots) who share remarkably similar sonic DNA (4 to 5 Sound dots), often revealing unexpected links across an automatic or manually added <strong>Bridge Scene</strong>.
                                </p>
                            </div>
                        </div>
                    </HelpSection>

                    {/* ZINE VIEW & SAVE AS PDF */}
                    <HelpSection id="magazine-view" title="Zine View & Save as PDF">
                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-16 print:gap-6 items-center">
                            <div className="space-y-6">
                                <p className="text-zinc-400 text-base leading-relaxed">
                                    Open <strong>Zine View</strong> on desktop or mobile to expand your scene essays, multi-scene Overarching Zines, and Deep Cuts profiles into a full-window editorial publication.
                                </p>
                                <div className="space-y-4">
                                    <div className="p-5 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-2">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3">
                                            <span className="material-symbols-outlined !text-lg text-primary">edit_note</span>
                                            Custom Headlines, Voice Dictation &amp; Photo Slots
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            While a brand-new Zcene loads for the first time (cached or fresh), you can optionally write a top-level Project Personal Note (including hands-free browser voice dictation via the mic button) and dismiss or proceed with one click when it is ready. Click <strong>Edit</strong> in the Zine toolbar anytime to customize section titles and add or edit Personal Notes directly under the project title and under each individual scene heading on both single-scene and multi-scene Zines. On shared links, click <strong>Save to edit</strong> (or <strong>Sign in to edit</strong> as a guest) right from the Zine toolbar to save an editable copy to your Zcenes. Opening a fresh Zine as the owner automatically checks verified Wikimedia artist portraits (matching exact artist catalog IDs) with clean editable captions and compact CC micro-credits. You can curate up to <strong>8 custom https:// editorial photos per section</strong> with captions and slot reordering (moving a photo between blocks smoothly scrolls to follow it with a brief highlight). Tap any artist chip to pick from 1-tap free Wikimedia Commons photo suggestions inline, or tap a record label chip to jump straight to <strong>Search on Google Images</strong> with record-label phrasing alongside manual URL paste.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-2">
                                        <h5 className="text-zinc-200 font-medium text-base flex items-center gap-3">
                                            <span className="material-symbols-outlined !text-lg text-primary">headphones</span>
                                            Zine Audio Narration (Listen)
                                        </h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Tap <strong>Listen</strong> beside any Zine chapter dateline to stream HD audio narration through the <strong>Floating Audio Pill</strong> with scrub controls, automatic chapter advance, and free cached replays on shared links.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-primary/10 border border-primary/20 rounded-xl space-y-2">
                                        <h5 className="text-white font-medium flex items-center gap-3">
                                            <span className="material-symbols-outlined text-primary">picture_as_pdf</span>
                                            Save as PDF (Desktop &amp; Mobile)
                                        </h5>
                                        <p className="text-sm text-zinc-300 leading-relaxed">
                                            Click <strong>Save as PDF</strong> in the Zine toolbar (available to both owners and shared link viewers) to print or export an ink-friendly, multi-page editorial PDF containing your full Zine essays and Deep Cuts artist &amp; label profiles, complete with static Gravity comparisons, white-paper Marker ink loops and underlines, and a compact 1-line Marker legend key.
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <MockUIContainer title="Editorial Zine & PDF Export">
                                <MagazineViewMock />
                            </MockUIContainer>
                        </div>
                    </HelpSection>

                    {/* MARKERS & MY STACK */}
                    <HelpSection id="curating-stack" title="Markers & My Stack">
                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-16 print:gap-6 items-center">
                            <MockUIContainer title="Markers & My Stack">
                                <MyStackMock />
                            </MockUIContainer>
                            <div className="space-y-8">
                                <p className="text-zinc-400 text-base leading-relaxed">
                                    Define your personal taste with <strong>Markers</strong> and collect standout discoveries in <strong>My Stack</strong> so nothing gets lost between listening sessions.
                                </p>
                                <ul className="space-y-5">
                                    <li className="flex items-start gap-4">
                                        <span className="material-symbols-outlined text-primary !text-[20px] flex-shrink-0 mt-0.5">stylus_highlighter</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed"><strong className="text-zinc-200">Markers (up to 5):</strong> Open <strong>Markers</strong> in the header (or the mobile overflow menu) to create, toggle, or delete up to 5 color-coded profiles covering favorite Label, Genre, Style, Origin (with smart country-level alias matching), Era (seeded to a centered ±5 year window when added from an artist), and open-ended comma-separated <strong>Keywords</strong> (e.g. a musician or producer name). Active Markers circle matching metadata values (including Record Label metadata and founded years) and add understated first-occurrence fineliner underlines across pull-quotes, bios, Members (keywords), and Zine essays. Tap any ink mark directly to inspect overlaps or solo that Marker across the card or entire Zine.</p>
                                    </li>
                                    <li className="flex items-start gap-4">
                                        <StackIcon className="!text-[20px] text-primary flex-shrink-0 mt-0.5" />
                                        <p className="text-sm text-zinc-400 leading-relaxed"><strong className="text-zinc-200">Save to My Stack:</strong> Click the Stack icon on any Deep Cuts card to bookmark an artist or record label along with the scene where you found it.</p>
                                    </li>
                                    <li className="flex items-start gap-4">
                                        <span className="material-symbols-outlined text-primary !text-[20px] flex-shrink-0 mt-0.5">content_copy</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed"><strong className="text-zinc-200">One-Tap Copy &amp; Stack Archive:</strong> Open <strong>My Stack</strong> from the header to review your shortlist with timestamps and discovery provenance, tap any name to copy it instantly for your streaming app or record store search, or archive items once you have listened. Archived discoveries remain searchable and restorable anytime inside your <strong>Discovery Ledger</strong>.</p>
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </HelpSection>

                    {/* SHARING, FORKING & TRASH */}
                    <HelpSection id="sharing-settings" title="Sharing, Forking & Trash">
                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-16 print:gap-6 items-center">
                            <div className="space-y-6">
                                <p className="text-zinc-400 text-base leading-relaxed">
                                    Every Zcene you curate can be shared, forked, duplicated, or safely archived without risking accidental loss.
                                </p>
                                <div className="space-y-4">
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base mb-1.5">Deep Sharing &amp; Free Clones (0T)</h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Click <strong>Share</strong> in the workspace header or Crates card menu to copy a permanent link that encodes your scenes, roots, and current view. Anyone with the link can explore the map, read or save the Zine PDF, and clone a copy to their own library for 0T.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base mb-1.5">Updating, Forking &amp; Duplicating</h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            When you add or edit roots or scenes inside an existing Zcene, Zcene prompts you to choose <strong>Save as New Zcene</strong> (forking a fresh copy) or <strong>Overwrite Existing</strong> (with confirmation). You can also click <strong>Duplicate</strong> from any Crates card menu for a 0T snapshot copy.
                                        </p>
                                    </div>
                                    <div className="p-5 bg-zinc-900/50 rounded-xl border border-zinc-800">
                                        <h5 className="text-zinc-200 font-medium text-base mb-1.5">Trash &amp; 30-Day Recovery</h5>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            Moving a Zcene to <strong>Trash</strong> (accessible from your Profile menu) keeps its full graph, scenes, and Zine intact for <strong>30 days</strong> so you can restore it at <strong>0T</strong>. Choosing <strong>Delete Forever</strong> permanently removes the Zcene while keeping your token receipts saved in your account.
                                        </p>
                                    </div>
                                </div>
                            </div>
                            <MockUIContainer title="Workspace Actions">
                                <UtilitiesMock />
                            </MockUIContainer>
                        </div>
                    </HelpSection>

                    {/* PRIVATE, PERSISTENT & MOBILE */}
                    <HelpSection id="private-persistent" title="Private, Persistent & Mobile">
                        <div className="grid grid-cols-1 lg:grid-cols-2 print:grid-cols-1 gap-16 print:gap-6 items-center">
                            <div className="order-2 lg:order-1">
                                <MockUIContainer title="Cloud Sync & Privacy">
                                    <PersistenceMock />
                                </MockUIContainer>
                            </div>
                            <div className="space-y-6 order-1 lg:order-2">
                                <p className="text-zinc-400 text-base leading-relaxed">
                                    Your music discovery library stays private, synced across devices, and tailored to both desktop and mobile screens.
                                </p>
                                <div className="space-y-5">
                                    <div className="flex gap-4">
                                        <span className="material-symbols-outlined text-primary flex-shrink-0">devices</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong className="text-zinc-200">Desktop &amp; Mobile Experience:</strong> On desktop, explore with collapsible <strong>Roots</strong>, <strong>Connections</strong>, and <strong>Deep Cuts</strong> panels plus header quick-access pills. On mobile, switch smoothly across the <strong>Roots</strong>, <strong>Connections</strong>, and <strong>Deep Cuts</strong> tabs, with <strong>My Stack</strong>, <strong>Markers</strong>, and <strong>Share</strong> tucked cleanly inside the top-right overflow menu.
                                        </p>
                                    </div>
                                    <div className="flex gap-4">
                                        <span className="material-symbols-outlined text-primary flex-shrink-0">cloud_done</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong className="text-zinc-200">Private Cloud Sync:</strong> Every Zcene, Zine edit, Marker, and Stack bookmark syncs automatically to your authenticated Google account so you can switch seamlessly between laptop and phone. Only you can access your music library, roots, and Zcenes unless you explicitly create a share link.
                                        </p>
                                    </div>
                                    <div className="flex gap-4">
                                        <span className="material-symbols-outlined text-primary flex-shrink-0">notifications_active</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong className="text-zinc-200">Background Ready Signals:</strong> When a multi-minute curation completes cleanly while you are in another browser tab or browsing your Crates, Zcene updates the browser tab title and icon, plays an optional gentle chime (toggleable via <strong>Ready Chime</strong> inside <strong>Account</strong>, with an instant preview chime when switched On), and shows a <strong>Your Zcene is ready</strong> banner with a 1-click <strong>Open</strong> button without any browser permission prompts.
                                        </p>
                                    </div>
                                    <div className="flex gap-4">
                                        <span className="material-symbols-outlined text-primary flex-shrink-0">shield_person</span>
                                        <p className="text-sm text-zinc-400 leading-relaxed">
                                            <strong className="text-zinc-200">Privacy &amp; Account Deletion:</strong> Zcene is 100% ad-free and never sells your data. You can opt out of or withdraw optional Google Analytics consent at any time via <strong>Cookie Settings</strong> in <strong>Account</strong> or the footer, or permanently delete your account from <strong>Account</strong> (<strong>Delete Account</strong>). For security, Zcene verifies a recent Google sign-in and completes full server-side erasure of your profile, Zcenes, Zines, Stack, Markers, shared links, and login credentials while retaining only zero-PII aggregate billing totals for statutory accounting. Voluntary account deletion is permanent and any remaining unused tokens are forfeited and non-refundable. For GDPR Article 17 questions or billing inquiries, email{' '}
                                            <a href={ZCENE_SUPPORT_MAILTO} className="text-primary hover:underline font-mono">
                                                {ZCENE_SUPPORT_EMAIL}
                                            </a>{' '}
                                            or review our{' '}
                                            <button
                                                type="button"
                                                onClick={() => onNavigate(View.Terms)}
                                                className="text-primary hover:underline font-medium cursor-pointer"
                                            >
                                                Terms of Service
                                            </button>.
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </HelpSection>

                    {/* TOKEN ECONOMY & PRICING */}
                    <HelpSection id="token-economy" title="Token Economy & Pricing">
                        <p className="text-zinc-400 max-w-3xl mb-8 text-base leading-relaxed">
                            Zcene operates on a transparent, pay-as-you-go Token Economy with zero recurring subscriptions or surprise renewals. You only spend tokens when curating fresh scenes or unlocking Deep Web Q&amp;A passes, with an itemized cost confirmation before every debit.
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 print:grid-cols-2 gap-6 print:gap-4 mb-8">
                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Single-Root</span>
                                    <span className="text-lg font-mono font-bold text-white">{TOKEN_PRICING.SINGLE_SEED}T</span>
                                </div>
                                <h4 className="text-base font-medium text-white">5 Tokens (~£0.50)</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Curate a full relational connections map from a single root artist, mapping labels, genres, origins, and eras.
                                </p>
                            </div>

                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Multi-Root / Anchored</span>
                                    <span className="text-lg font-mono font-bold text-white">{TOKEN_PRICING.COMPLEX_QUERY}T</span>
                                </div>
                                <h4 className="text-base font-medium text-white">10 Tokens (~£1.00)</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Bridge 2–5 root artists or constrain discovery with Level 2 &amp; 3 era sliders, country boundaries, and canonical styles or labels.
                                </p>
                            </div>

                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Multi-Scene</span>
                                    <span className="text-lg font-mono font-bold text-white">10T–50T</span>
                                </div>
                                <h4 className="text-base font-medium text-white">10–50 Tokens (~£1.00–£5.00)</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Connect 2–5 scenes: 5T per root scene; 10T for custom multi-root/filtered scenes; bundled auto-bridge scenes, cross-scene links &amp; Overarching Zine included at 0T (5T if adding a standalone bridge scene later). Removing a scene into an unseen 2+ scene mix costs 5T.
                                </p>
                            </div>

                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-primary">Deep Web Q&amp;A</span>
                                    <span className="text-lg font-mono font-bold text-white">{TOKEN_PRICING.DEEP_WEB_CONSULT}T</span>
                                </div>
                                <h4 className="text-base font-medium text-white">3 Tokens (~£0.30)</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Unlock 3 grounded artist intelligence consults with cross-Zcene memory, atomic debits, and zero expiration.
                                </p>
                            </div>

                            <div className="p-6 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">Pre-Flight Lookup</span>
                                    <span className="text-lg font-mono font-bold text-zinc-300">{TOKEN_PRICING.PREFLIGHT_FLASH_FEE}T</span>
                                </div>
                                <h4 className="text-base font-medium text-white">1 Token (~£0.10)</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Lookup and disambiguate uncached artists. Automatically credited towards curation upon final confirmation.
                                </p>
                            </div>

                            <div className="p-6 bg-zinc-900/50 border border-emerald-500/30 rounded-xl space-y-3 zcene-print-keep">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">Shared Links &amp; Clones</span>
                                    <span className="text-lg font-mono font-bold text-emerald-300">0T</span>
                                </div>
                                <h4 className="text-base font-medium text-white">Always Free to View & Clone</h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Anyone with a shared Zcene link can view, pan, save the Zine as PDF, and clone the graph into their personal library for 0 Tokens.
                                </p>
                            </div>
                        </div>

                        {/* Top-Up Bundles & Instant Delivery */}
                        <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl space-y-4 mb-8">
                            <h4 className="text-base font-medium text-white flex items-center gap-2">
                                <TokenIcon className="text-primary !text-[20px]" />
                                Prepaid Token Packs &amp; Instant Digital Delivery
                            </h4>
                            <p className="text-sm text-zinc-400 leading-relaxed">
                                Tokens are purchased in flexible bundles: <strong>Starter Crate (£5 for 50T)</strong>, <strong>Scene Explorer (£10 for 100T)</strong>, or <strong>Deep Archive (£15 for 150T)</strong>, or any custom whole-token amount from <strong>50T (£5.00 minimum)</strong> up to 1,000T at £0.10 per token. Tokens are credited instantly and permanently to your authenticated Google account upon accepting the UK/EU immediate digital delivery waiver in our{' '}
                                <button
                                    type="button"
                                    onClick={() => onNavigate(View.Terms)}
                                    className="text-primary hover:underline font-medium cursor-pointer"
                                >
                                    Terms of Service
                                </button>.
                            </p>
                        </div>

                        {/* Automated Error Refund Guarantee */}
                        <div className="p-6 bg-primary/10 border border-primary/30 rounded-xl space-y-3">
                            <h4 className="text-base font-semibold text-white flex items-center gap-2">
                                <span className="material-symbols-outlined text-primary !text-[20px]">verified</span>
                                Automated Error Refund Guarantee
                            </h4>
                            <p className="text-sm text-zinc-300 leading-relaxed">
                                Zcene backs every curation with a no-risk guarantee. If a curation session cannot deliver the full Zcene you asked for, every token from that session is returned automatically to your balance, and any scenes that did finish stay in your Crates on the house. Every transaction and refund is recorded in your permanent Discovery Ledger.
                            </p>
                        </div>
                    </HelpSection>

                    {/* LEGEND GLOSSARY */}
                    <HelpSection id="legend-glossary" title="Legend Glossary">
                        <p className="text-zinc-400 max-w-3xl mb-10 text-base leading-relaxed">
                            The Legend is your interactive map filter. Each node type carries a distinct Material Symbol and color so you can read complex musical ecosystems at a glance.
                        </p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            {legendItems.map(item => (
                                <LegendItem key={item.title} {...item} />
                            ))}
                        </div>
                    </HelpSection>

                    {/* TROUBLESHOOTING */}
                    <HelpSection id="troubleshooting" title="Troubleshooting">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <h4 className="text-primary font-medium text-lg flex items-center gap-3">
                                    <span className="material-symbols-outlined !text-xl">upload_file</span>
                                    Library File Imports
                                </h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Ensure your CSV has a column header called <strong>&quot;Artist&quot;</strong>. For Apple Music, export via <strong>File &gt; Library &gt; Export Library</strong> (.xml).
                                </p>
                            </div>
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <h4 className="text-primary font-medium text-lg flex items-center gap-3">
                                    <span className="material-symbols-outlined !text-xl">bolt</span>
                                    1-at-a-Time Curation Lock &amp; Stale Recovery
                                </h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Zcene curates one active project per account at a time to protect your token balance and guarantee clean synthesis. If a background curation ever stalls, its lock expires after <strong>10 minutes</strong> and our recovery service (sweeping every <strong>5 minutes</strong>) automatically clears the lock and refunds spent settlement tokens.
                                </p>
                            </div>
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <h4 className="text-primary font-medium text-lg flex items-center gap-3">
                                    <span className="material-symbols-outlined !text-xl">picture_as_pdf</span>
                                    Zine PDF Printing Tips
                                </h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Click <strong>Save as PDF</strong> inside Zine View and choose <strong>Save as PDF</strong> as your print destination. Zcene automatically formats an ink-friendly white editorial layout across multiple pages, including your Zine essays, Deep Cuts profiles, and any populated top-right Sticky Note boxes beside Artist or Label titles.
                                </p>
                            </div>
                            <div className="p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep">
                                <h4 className="text-primary font-medium text-lg flex items-center gap-3">
                                    <span className="material-symbols-outlined !text-xl">mic</span>
                                    Audio Previews &amp; Voice Dictation
                                </h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Only one audio stream (a 30-second artist preview or Zine Audio Narration) plays at a time through the <strong>Floating Audio Pill</strong>, staying uninterrupted across modals, Deep Cuts pagination, Zine View, and navigation until it ends, is paused or closed, replaced by another track, paused by an outbound YouTube or Bandcamp link (keeping the pill open for one-tap resume), or stopped by Save as PDF. Continuous voice dictation in Zine Personal Notes, Deep Cut Sticky Notes, and Q&amp;A Deep Web uses your browser&apos;s built-in Speech Recognition API (supported in Chrome, Edge, and Safari) and keeps listening across pauses until you click Stop.
                                </p>
                            </div>
                            <div
                                data-testid="help-troubleshooting-verification"
                                className="md:col-span-2 p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl space-y-3 zcene-print-keep"
                            >
                                <h4 className="text-primary font-medium text-lg flex items-center gap-3">
                                    <span className="material-symbols-outlined !text-xl">verified_user</span>
                                    When an Artist Isn&apos;t Accepted
                                </h4>
                                <p className="text-sm text-zinc-400 leading-relaxed">
                                    Every root artist is checked against established music history and live catalog records before a board comes together. Brand-new acts, hyper-local bands, or artists with very small or unindexed releases may not be ready to explore just yet. Try adding a closely linked peer, label mate, or scene pioneer to open up the same territory, or read{' '}
                                    <button
                                        type="button"
                                        onClick={() => scrollToSection('what-zcene-can-do')}
                                        className="text-primary hover:underline font-medium cursor-pointer"
                                    >
                                        What Zcene can do
                                    </button>.
                                </p>
                            </div>
                        </div>
                    </HelpSection>

                    {/* OFFICIAL SUPPORT & CONTACT */}
                    <HelpSection id="contact-support" title="Official Support & Contact">
                        <p className="text-zinc-400 max-w-3xl mb-8 text-base leading-relaxed">
                            Need help with an account question, a broken curation, a token balance inquiry, or ordering an official made-to-order Zcene T-shirt? Reach our team directly:
                        </p>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                            <div className="p-8 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4 flex flex-col justify-between">
                                <div className="space-y-3">
                                    <div className="w-10 h-10 rounded-xl bg-primary/20 text-primary flex items-center justify-center border border-primary/30">
                                        <span className="material-symbols-outlined !text-2xl">mail</span>
                                    </div>
                                    <h4 className="text-xl font-medium text-white">Email Support</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Official inquiries, billing assistance, GDPR data requests, manual token reviews, and bug reports. Responses typically arrive within 24-48 business hours.
                                    </p>
                                    <p className="text-xs font-mono text-primary font-semibold">
                                        {ZCENE_SUPPORT_EMAIL}
                                    </p>
                                </div>
                                <div className="flex flex-wrap items-center gap-3 print:hidden">
                                    <a
                                        href={ZCENE_SUPPORT_MAILTO}
                                        className="inline-flex items-center gap-2 rounded-xl bg-white h-9 px-5 text-sm font-medium text-brand-black hover:opacity-90 transition-all active:scale-95 shadow-white/20 relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                                    >
                                        <span className="material-symbols-outlined !text-[18px]">send</span>
                                        Email Support
                                    </a>
                                    <a
                                        href={ZCENE_TSHIRT_MAILTO}
                                        className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 h-9 px-4 text-sm font-medium text-white hover:bg-zinc-700 transition-all active:scale-95 relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                                    >
                                        <span className="material-symbols-outlined !text-[18px]">checkroom</span>
                                        Email T-Shirt Order
                                    </a>
                                </div>
                            </div>

                            <div className="p-8 bg-zinc-900/50 border border-zinc-800 rounded-xl space-y-4 flex flex-col justify-between">
                                <div className="space-y-3">
                                    <div className="w-10 h-10 rounded-xl bg-primary/20 text-primary flex items-center justify-center border border-primary/30">
                                        <InstagramIcon className="w-5 h-5 text-primary" />
                                    </div>
                                    <h4 className="text-xl font-medium text-white">Community &amp; Official T-Shirts</h4>
                                    <p className="text-sm text-zinc-400 leading-relaxed">
                                        Order exclusive made-to-order Black &amp; White Zcene T-shirts (sizes S-XXL) by sending your size, color, and delivery location via Instagram DM or email. Once confirmed, settle payment via{' '}
                                        <a
                                            href={ZCENE_BUYMEACOFFEE_URL}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="text-primary hover:underline font-medium"
                                        >
                                            Buy Me a Coffee
                                        </a>. Also open for artist feature requests and music scene feedback.
                                    </p>
                                    <p className="text-xs font-mono text-zinc-400 font-semibold">
                                        {ZCENE_INSTAGRAM_HANDLE}
                                    </p>
                                </div>
                                <div className="print:hidden">
                                    <a
                                        href={ZCENE_INSTAGRAM_URL}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 h-9 px-5 text-sm font-medium text-white hover:bg-zinc-700 transition-all active:scale-95 relative before:absolute before:inset-x-0 before:-inset-y-1 before:content-[''] md:before:content-none"
                                    >
                                        <InstagramIcon className="w-4 h-4 text-white" />
                                        Message on Instagram
                                    </a>
                                </div>
                            </div>
                        </div>

                        <div className="p-6 bg-zinc-900/30 border border-zinc-800 rounded-xl text-xs text-zinc-400 leading-relaxed">
                            <strong className="text-zinc-200">Billing & Refund Reviews:</strong> If you believe a system error was not automatically refunded to your token ledger, please send your authenticated account email and project name to <a href={ZCENE_SUPPORT_MAILTO} className="text-primary hover:underline">{ZCENE_SUPPORT_EMAIL}</a> for an immediate review.
                        </div>
                    </HelpSection>
        </DocsPageShell>
    );
};

export default HelpPage;
