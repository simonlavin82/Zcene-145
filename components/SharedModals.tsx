import {
  ModalFooter,
  ModalFooterLink,
  ModalContainer,
  ModalBackdrop,
  ModalHeader,
  ModalBody,
  ModalCloseButton,
  ModalReceiptCard,
  ModalReceiptRow,
  ModalErrorBanner,
  MODAL_TITLE_CLASS,
  MODAL_RECEIPT_CARD_CLASS,
} from './ui/Dialog';
import { Input, Button, Checkbox, Pill, Callout, PersonalNoteComposer, type PersonalNoteComposerHandle } from './ui/Primitives';
import { HairlineRow } from './ui/HairlineRow';
import { normalizeZineIntro } from '../shared/multiSceneUtils';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { COUNTRY_ISO_MAP, ISO_TO_COUNTRY_NAME } from '../shared/isoCountries';
import { 
  StackItem, Node, UserTaste, DisambiguationCandidateStub, ProjectScene,
  ERA_MIN_BOUND, ERA_MAX_BOUND, 
  CANONICAL_COUNTRIES_22, CANONICAL_GENRE_TAXONOMY, CANONICAL_GENRES_FLAT,
  CANONICAL_STYLE_TAXONOMY, CANONICAL_STYLES_FLAT 
} from '../types';
import { StackIcon, VisibilityIcon, VisibilityOffIcon, TokenIcon, Spinner } from './Icons';
import Markdown from 'react-markdown';
import { isNodeInSeedList, cleanArtistDisplayName, cleanLabelDisplayName, normalizeLabelId } from '../services/artistCacheService';
import { sanitizeAnchorLabelInput, ExpectedCurationSpeed } from '../services/cacheQualification';
export type { ExpectedCurationSpeed };
import { Waypoints } from 'lucide-react';
import { formatSystemTimestamp } from '../utils/formatters';
import { unlockAudioContext } from '../utils/curationNotifier';
import { recomputePreFlightDraftAfterSeedRemoval } from '../utils/sceneUiUtils';
import type { TokenModalDismissReason } from '../services/analyticsEvents';
import { db, functions } from '../services/firebase';
import { collection, getDocs } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  TOKEN_PRICING,
  TOP_UP_TIERS,
  TOP_UP_TIER_LIST,
  TOP_UP_PRESET_QUANTITIES,
  MIN_TOP_UP_TOKENS,
  MAX_TOP_UP_TOKENS,
  formatGbpFromTokens,
  TokenTopUpTierId,
} from '../shared/tokenEconomy';
import { INPUT_LIMITS, clampText } from '../shared/inputLimits';

// --- My Stack Dialog Component ---
export const MyStackDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  stack: StackItem[];
  onRemove: (docId: string) => void;
  onView: (id: string | null) => void;
  onAddArtist: (artistName: string) => void;
  seedArtists: string[];
  onOpenStackArchive?: () => void;
}> = ({ isOpen, onClose, stack, onRemove, onView, onAddArtist, seedArtists, onOpenStackArchive }) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = (id: string, name: string) => {
    navigator.clipboard.writeText(name);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  if (!isOpen) return null;

  return (
    <ModalBackdrop onClick={onClose} className="z-[2000]">
        <ModalContainer>
            <ModalHeader>
                <div className="flex items-center gap-2 min-w-0">
                    <StackIcon className="text-primary !text-[18px] shrink-0" />
                    <h3 className={MODAL_TITLE_CLASS}>My Stack ({stack.length})</h3>
                </div>
                <ModalCloseButton onClick={onClose} />
            </ModalHeader>
            <ModalBody className="space-y-3">
                {stack.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4">
                        <div className="w-16 h-16 rounded-2xl bg-zinc-800/50 flex items-center justify-center text-zinc-600">
                             <StackIcon className="!text-4xl" />
                        </div>
                        <div className="space-y-1">
                            <p className="text-zinc-300 font-medium">Your stack is empty.</p>
                            <p className="text-zinc-500 text-sm">Save artists or labels from the Deep Cut cards to build your personal shortlist.</p>
                        </div>
                    </div>
                ) : (
                    [...stack].sort((a, b) => b.dateSaved - a.dateSaved).map(item => {
                        const nameToCopy = item.displayName || cleanArtistDisplayName(item.id);
                        const isCopied = copiedId === item.id;
                        
                        return (
                            <div key={item.docId || item.id} className="group flex items-center justify-between py-2.5 border-b border-zinc-800/50 last:border-0 hover:bg-zinc-900/30 px-3 -mx-3 rounded-lg transition-colors">
                                <div 
                                    className="flex-grow min-w-0 cursor-pointer flex flex-col justify-center -translate-y-0.5"
                                    onClick={() => handleCopy(item.id, nameToCopy)}
                                    title="Click to copy name"
                                >
                                    <div className="flex items-center gap-2">
                                        <h4 className="text-[15px] font-medium text-white truncate leading-snug">{nameToCopy}</h4>
                                        {isCopied ? (
                                            <span className="material-symbols-outlined text-primary !text-[14px]">check_circle</span>
                                        ) : (
                                            <span className="material-symbols-outlined text-zinc-500 opacity-0 group-hover:opacity-100 transition-opacity !text-[14px]">content_copy</span>
                                        )}
                                    </div>
                                    <div className="flex items-start gap-1.5 mt-1.5">
                                        <Pill tone="neutral" variant="soft" size="xs" className="shrink-0 mt-[2px]">{item.type}</Pill>
                                        <span className="text-[11px] text-zinc-500 font-mono leading-normal break-words">
                                            {formatSystemTimestamp(item.dateSaved)}
                                            {item.discoveredVia && ` • via ${item.discoveredVia}`}
                                        </span>
                                    </div>
                                </div>
                                <div className="flex items-center flex-shrink-0 pl-4">
                                    <button 
                                        onClick={() => onRemove(item.docId || item.id)}
                                        className="w-7 h-7 flex items-center justify-center rounded-md text-zinc-500 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                                        title="Move to Stack Archive"
                                        aria-label="Move to Stack Archive"
                                    >
                                        <span className="material-symbols-outlined !text-[16px]">archive</span>
                                    </button>
                                </div>
                            </div>
                        );
                    })
                )}
            </ModalBody>
            <ModalFooter
                leftAction={
                    onOpenStackArchive ? (
                        <ModalFooterLink
                            data-testid="my-stack-archive-link"
                            onClick={onOpenStackArchive}
                        >
                            Stack Archive
                        </ModalFooterLink>
                    ) : undefined
                }
            >
                <Button type="button" variant="ghost" size="md" onClick={onClose} className="!px-4 whitespace-nowrap">
                    Cancel
                </Button>
                <Button type="button" variant="primary" size="md" onClick={onClose} className="whitespace-nowrap">
                    Done
                </Button>
            </ModalFooter>
        </ModalContainer>
    </ModalBackdrop>
  );
};

import { AnimatePresence, motion } from 'framer-motion';
import { type MarkerColorKey, MARKER_INK_TOKEN_LIST } from '../shared/markerInkTokens';

const MARKER_SWATCH_BG_CLASS: Record<MarkerColorKey, string> = {
  purple: 'bg-[#a855f7]',
  teal: 'bg-[#2dd4bf]',
  sky: 'bg-[#38bdf8]',
  indigo: 'bg-[#6366f1]',
  pink: 'bg-[#ec4899]',
  orange: 'bg-[#f97316]',
};

export const PROFILE_COLORS = [
  ...MARKER_INK_TOKEN_LIST.map((token) => ({
    name: token.key,
    class: MARKER_SWATCH_BG_CLASS[token.key],
  })),
  { name: 'black', class: 'bg-[#18181b] border border-zinc-700' },
  { name: 'white', class: 'bg-[#f4f4f5]' }
];

export const MODAL_PROFILE_COLORS = PROFILE_COLORS.filter(c => c.name !== 'black' && c.name !== 'white');

export const STYLE_ERA_MAX = new Date().getFullYear();

export const MARKER_ERA_HALF_WINDOW_YEARS = 5;

export function computeDefaultMarkerEraWindow(
  foundedYear: number | null | undefined,
  minBound: number = ERA_MIN_BOUND,
  maxBound: number = STYLE_ERA_MAX
): { eraMin: number | null; eraMax: number | null } {
  if (typeof foundedYear !== 'number' || !Number.isFinite(foundedYear)) {
    return { eraMin: null, eraMax: null };
  }
  const year = Math.round(foundedYear);
  // Pre-1965 artists stay unconfigured (dashed Era slot) so they never fail to match their own Marker
  if (year < minBound) {
    return { eraMin: null, eraMax: null };
  }
  return {
    eraMin: Math.max(minBound, year - MARKER_ERA_HALF_WINDOW_YEARS),
    eraMax: Math.min(maxBound, year + MARKER_ERA_HALF_WINDOW_YEARS),
  };
}

const DEFAULT_POPULAR_LABELS = [
  '4AD', 'Atlantic', 'Blue Note', 'Century Media', 'Columbia', 'Deathwish Inc.',
  'Def Jam', 'Dischord', 'Domino', 'Elektra', 'Epitaph', 'Factory Records',
  'Fueled by Ramen', 'Geffen', 'Island', 'Jagjaguwar', 'Matador', 'Merge Records',
  'Motown', 'Mute', 'Nuclear Blast', 'Polydor', 'Rise Records', 'Rough Trade',
  'Sargent House', 'Sire', 'Sparrow', 'Sub Pop', 'Tooth & Nail', 'Virgin', 'Warp', 'XL Recordings'
];

export const MyTasteDialog: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  taste?: UserTaste;
  onSave: (taste: UserTaste) => Promise<void>;
}> = ({ isOpen, onClose, taste, onSave }) => {
  const [profiles, setProfiles] = useState<UserTaste>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [isLabelOpen, setIsLabelOpen] = useState(false);
  const [isGenreOpen, setIsGenreOpen] = useState(false);
  const [isStyleOpen, setIsStyleOpen] = useState(false);
  const [isOriginOpen, setIsOriginOpen] = useState(false);
  const [cachedLabelNames, setCachedLabelNames] = useState<string[]>(DEFAULT_POPULAR_LABELS);
  const hasLoadedLabelsRef = useRef(false);

  const labelContainerRef = useRef<HTMLDivElement>(null);
  const genreContainerRef = useRef<HTMLDivElement>(null);
  const styleContainerRef = useRef<HTMLDivElement>(null);
  const originContainerRef = useRef<HTMLDivElement>(null);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (labelContainerRef.current && !labelContainerRef.current.contains(e.target as globalThis.Node)) {
        setIsLabelOpen(false);
      }
      if (genreContainerRef.current && !genreContainerRef.current.contains(e.target as globalThis.Node)) {
        setIsGenreOpen(false);
      }
      if (styleContainerRef.current && !styleContainerRef.current.contains(e.target as globalThis.Node)) {
        setIsStyleOpen(false);
      }
      if (originContainerRef.current && !originContainerRef.current.contains(e.target as globalThis.Node)) {
        setIsOriginOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch Firestore labels on open
  useEffect(() => {
    if (!isOpen || hasLoadedLabelsRef.current) return;
    hasLoadedLabelsRef.current = true;
    const fetchCachedLabels = async () => {
      try {
        const snap = await getDocs(collection(db, 'labels'));
        const names: string[] = [];
        snap.forEach(docSnap => {
          const d = docSnap.data();
          const rawName = d?.detailsCache?.name || d?.detailsCache?.details?.artist || d?.seedArtists || d?.labelId || d?.artistId || docSnap.id;
          if (rawName && typeof rawName === 'string') {
            const display = cleanLabelDisplayName(rawName);
            if (display) {
              names.push(display);
            }
          }
        });
        if (names.length > 0) {
          const byNorm = new Map<string, string>();
          [...DEFAULT_POPULAR_LABELS, ...names].forEach(l => {
            const display = cleanLabelDisplayName(l);
            if (display) {
              const norm = normalizeLabelId(display);
              if (norm && !byNorm.has(norm)) {
                byNorm.set(norm, display);
              }
            }
          });
          setCachedLabelNames(Array.from(byNorm.values()).sort((a, b) => a.localeCompare(b)));
        }
      } catch (err) {
        // Non-fatal fallback to default popular labels
      }
    };
    fetchCachedLabels();
  }, [isOpen]);

  // Sync state if taste changes
  React.useEffect(() => {
    if (isOpen) {
      const initialProfiles = taste?.length ? JSON.parse(JSON.stringify(taste)) : [];
      setProfiles(initialProfiles);
      if (initialProfiles.length > 0) {
        setActiveTabId(initialProfiles[0].id);
      } else {
        setActiveTabId(null);
      }
    } else {
      setActiveTabId(null);
    }
  }, [isOpen, taste]);

  if (!isOpen) return null;

  const activeProfile = profiles.find(p => p.id === activeTabId) || null;
  const activeProfileIndex = profiles.findIndex(p => p.id === activeTabId);

  const updateProfile = (fieldOrUpdates: any, value?: any) => {
    setProfiles(prev => {
      const idx = prev.findIndex(p => p.id === activeTabId);
      if (idx === -1) return prev;
      const next = [...prev];
      if (typeof fieldOrUpdates === 'object' && fieldOrUpdates !== null) {
        next[idx] = { ...next[idx], ...fieldOrUpdates };
      } else {
        next[idx] = { ...next[idx], [fieldOrUpdates]: value };
      }
      return next;
    });
  };

  const handleAddProfile = () => {
    if (profiles.length >= 5) return;
    const newProfile = {
      id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 9),
      name: `Marker ${profiles.length + 1}`,
      color: MODAL_PROFILE_COLORS[profiles.length % MODAL_PROFILE_COLORS.length].name,
      isActive: true,
      favoriteLabel: '',
      favoriteGenre: '',
      style: '',
      favoriteOrigin: '',
      eraMin: null,
      eraMax: null,
      keywords: ''
    };
    setProfiles([...profiles, newProfile]);
    setActiveTabId(newProfile.id);
  };

  const handleDeleteProfile = (targetId?: string) => {
    const idToDelete = targetId || activeTabId;
    if (!idToDelete) return;
    const newProfiles = profiles.filter(p => p.id !== idToDelete);
    setProfiles(newProfiles);
    if (newProfiles.length > 0) {
      if (activeTabId === idToDelete) {
        setActiveTabId(newProfiles[0].id);
      }
    } else {
      setActiveTabId(null);
    }
  };

  const handleSaveClick = async () => {
    setIsSaving(true);
    try {
      const normalizedProfiles = profiles.map((p, idx) => {
        const trimmedName = clampText((p.name || '').trim(), INPUT_LIMITS.MARKER_NAME).trim();
        return {
          ...p,
          name: trimmedName || `Marker ${idx + 1}`,
          favoriteLabel: clampText((p.favoriteLabel ?? '').trim(), INPUT_LIMITS.FILTER_TERM).trim(),
          favoriteGenre: clampText((p.favoriteGenre ?? '').trim(), INPUT_LIMITS.FILTER_TERM).trim(),
          style: clampText((p.style ?? '').trim(), INPUT_LIMITS.FILTER_TERM).trim(),
          favoriteOrigin: clampText((p.favoriteOrigin ?? '').trim(), INPUT_LIMITS.FILTER_TERM).trim(),
          keywords: clampText((p.keywords ?? '').trim(), INPUT_LIMITS.MARKER_KEYWORDS).trim(),
        };
      });
      setProfiles(normalizedProfiles);
      await onSave(normalizedProfiles);
      onClose();
    } catch (e) {
      console.error(e);
    } finally {
      setIsSaving(false);
    }
  };

  const getColorClass = (colorName: string) => {
    const colorObj = PROFILE_COLORS.find(c => c.name === colorName);
    return colorObj ? colorObj.class : 'bg-zinc-500';
  };

  return (
    <ModalBackdrop className="z-[2000]" onClick={onClose}>
      <ModalContainer>
        <ModalHeader>
          <div className="flex items-center gap-2 min-w-0">
            <span className="material-symbols-outlined !text-[18px] text-primary shrink-0">stylus_highlighter</span>
            <h3 className={MODAL_TITLE_CLASS}>Markers</h3>
          </div>
          <ModalCloseButton onClick={onClose} />
        </ModalHeader>

        <div className="bg-zinc-900/50 border-b border-zinc-800 px-4 sm:px-5 py-2 flex flex-wrap items-center overflow-x-auto scrollbar-hide gap-1.5">
          {profiles.map(p => (
            <button
              key={p.id}
              title={p.name}
              onClick={() => setActiveTabId(p.id)}
              className={`max-w-[160px] min-w-0 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                activeTabId === p.id 
                  ? `bg-zinc-800 text-white border border-zinc-600` 
                  : `text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/50 border border-transparent`
              }`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <div className={`w-2 h-2 rounded-full shrink-0 ${getColorClass(p.color)} ${!p.isActive ? 'opacity-30' : ''}`} />
                <span className="truncate">{p.name}</span>
                {activeTabId === p.id && (
                  <div 
                    onClick={(e) => { e.stopPropagation(); handleDeleteProfile(p.id); }}
                    title="Remove Marker"
                    className="flex items-center justify-center rounded-full hover:bg-zinc-700/50 p-0.5 ml-1 shrink-0 transition-colors text-zinc-400 hover:text-white cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-[12px]">close</span>
                  </div>
                )}
              </div>
            </button>
          ))}
          {profiles.length < 5 && (
            <button
              onClick={handleAddProfile}
              title="Add Marker"
              className="px-2 py-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors flex items-center border border-transparent"
            >
              <span className="material-symbols-outlined !text-[16px]">add</span>
            </button>
          )}
        </div>

        <div className="flex-grow overflow-y-auto p-4 sm:p-5 space-y-5 h-[400px]">
          {!activeProfile ? (
            <div className="flex items-center justify-center h-full text-zinc-500 text-sm">
              No markers yet. Click + to create one.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Color Theme</label>
                  <div className="flex items-center gap-2">
                    {MODAL_PROFILE_COLORS.map(color => (
                      <button
                        key={color.name}
                        onClick={() => updateProfile('color', color.name)}
                        className={`w-4 h-4 rounded-full transition-transform ${color.class} ${activeProfile.color === color.name ? 'ring-2 ring-white ring-offset-2 ring-offset-zinc-900 scale-110' : 'hover:scale-110'}`}
                      />
                    ))}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1.5">
                  <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Active</label>
                  <button 
                    onClick={() => updateProfile('isActive', !activeProfile.isActive)}
                    className="w-10 h-5 rounded-full relative transition-colors bg-zinc-800"
                  >
                    <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full transition-transform ${activeProfile.isActive ? 'translate-x-5 bg-primary' : 'bg-zinc-400'}`} />
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Marker Name</label>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {activeProfile.name.length}/{INPUT_LIMITS.MARKER_NAME}
                  </span>
                </div>
                <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                  type="text" 
                  maxLength={INPUT_LIMITS.MARKER_NAME}
                  value={activeProfile.name}
                  onChange={(e) => updateProfile('name', e.target.value)}
                  className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200" 
                />
              </div>
              
              <hr className="border-zinc-800" />

              <div className="space-y-1.5" ref={labelContainerRef}>
                <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Label</label>
                <div className="relative">
                  <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                    type="text" 
                    maxLength={INPUT_LIMITS.FILTER_TERM}
                    placeholder="Search or add label (e.g. Sub Pop, 4AD, Atlantic)..."
                    value={activeProfile.favoriteLabel ?? ''}
                    onFocus={() => setIsLabelOpen(true)}
                    onChange={(e) => {
                      updateProfile('favoriteLabel', e.target.value);
                      setIsLabelOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const raw = activeProfile.favoriteLabel ?? '';
                        const sanitized = sanitizeAnchorLabelInput(raw);
                        const clean = cleanLabelDisplayName(sanitized) || sanitized;
                        if (clean) {
                          e.preventDefault();
                          updateProfile('favoriteLabel', clean);
                          setIsLabelOpen(false);
                        }
                      }
                    }}
                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200" 
                  />
                  {isLabelOpen && (() => {
                    const rawTyped = activeProfile.favoriteLabel ?? '';
                    const sanitizedTyped = sanitizeAnchorLabelInput(rawTyped);
                    const cleanedTyped = cleanLabelDisplayName(sanitizedTyped) || sanitizedTyped;
                    const filteredLabels = cachedLabelNames.filter(l => {
                      const lNorm = normalizeLabelId(l);
                      return l.toLowerCase().includes(sanitizedTyped.toLowerCase()) ||
                        lNorm.includes(normalizeLabelId(sanitizedTyped));
                    }).slice(0, 25);
                    const canCreateCustom = cleanedTyped.length > 0 &&
                      !cachedLabelNames.some(sel => normalizeLabelId(sel) === normalizeLabelId(cleanedTyped) || sel.toLowerCase() === cleanedTyped.toLowerCase());

                    if (filteredLabels.length === 0 && !canCreateCustom) return null;

                    return (
                      <div className="absolute z-30 mt-1 w-full max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-xl py-1.5 space-y-0.5">
                        {canCreateCustom && (
                          <button
                            type="button"
                            onClick={() => {
                              updateProfile('favoriteLabel', cleanedTyped);
                              setIsLabelOpen(false);
                            }}
                            className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary hover:bg-zinc-800 transition-colors flex items-center justify-between border-b border-zinc-800/80"
                          >
                            <span className="min-w-0 break-words">Use custom label &ldquo;{cleanedTyped}&rdquo;</span>
                            <span className="text-[10px] font-mono uppercase shrink-0">Enter</span>
                          </button>
                        )}
                        {filteredLabels.map(label => (
                          <button
                            key={label}
                            type="button"
                            onClick={() => {
                              updateProfile('favoriteLabel', label);
                              setIsLabelOpen(false);
                            }}
                            className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="space-y-1.5" ref={genreContainerRef}>
                <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Genre</label>
                <div className="relative">
                  <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                    type="text" 
                    maxLength={INPUT_LIMITS.FILTER_TERM}
                    placeholder="Search or enter genre (e.g. Hardcore Punk, Alternative Rock)..."
                    value={activeProfile.favoriteGenre}
                    onFocus={() => setIsGenreOpen(true)}
                    onChange={(e) => {
                      updateProfile('favoriteGenre', e.target.value);
                      setIsGenreOpen(true);
                    }}
                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200" 
                  />
                  {isGenreOpen && (
                    <div className="absolute z-30 mt-1 w-full max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-xl py-1.5 space-y-0.5">
                      {Object.entries(CANONICAL_GENRE_TAXONOMY).map(([category, genres]) => {
                        const q = (activeProfile.favoriteGenre || '').trim().toLowerCase();
                        const matches = genres.filter(g =>
                          g.toLowerCase().includes(q) ||
                          category.toLowerCase().includes(q)
                        );
                        if (matches.length === 0) return null;
                        return (
                          <div key={category} className="py-1">
                            <div className="px-3.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                              {category}
                            </div>
                            {matches.map(genre => (
                              <button
                                key={genre}
                                type="button"
                                onClick={() => {
                                  updateProfile('favoriteGenre', genre);
                                  setIsGenreOpen(false);
                                }}
                                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
                              >
                                {genre}
                              </button>
                            ))}
                          </div>
                        );
                      })}
                      {CANONICAL_GENRES_FLAT.filter(g =>
                        g.toLowerCase().includes((activeProfile.favoriteGenre || '').trim().toLowerCase())
                      ).length === 0 && (
                        <div className="px-3.5 py-2.5 text-xs text-zinc-500">No matching canonical genres</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5" ref={styleContainerRef}>
                <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Style</label>
                <div className="relative">
                  <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                    type="text" 
                    maxLength={INPUT_LIMITS.FILTER_TERM}
                    placeholder="Search or enter style (e.g. Melodic, Lo-Fi, Math)..."
                    value={activeProfile.style}
                    onFocus={() => setIsStyleOpen(true)}
                    onChange={(e) => {
                      updateProfile('style', e.target.value);
                      setIsStyleOpen(true);
                    }}
                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200" 
                  />
                  {isStyleOpen && (
                    <div className="absolute z-30 mt-1 w-full max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-xl py-1.5 space-y-0.5">
                      {Object.entries(CANONICAL_STYLE_TAXONOMY).map(([category, styles]) => {
                        const q = (activeProfile.style || '').trim().toLowerCase();
                        const matches = styles.filter(s =>
                          s.toLowerCase().includes(q) ||
                          category.toLowerCase().includes(q)
                        );
                        if (matches.length === 0) return null;
                        return (
                          <div key={category} className="py-1">
                            <div className="px-3.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                              {category}
                            </div>
                            {matches.map(style => (
                              <button
                                key={style}
                                type="button"
                                onClick={() => {
                                  updateProfile('style', style);
                                  setIsStyleOpen(false);
                                }}
                                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors"
                              >
                                {style}
                              </button>
                            ))}
                          </div>
                        );
                      })}
                      {CANONICAL_STYLES_FLAT.filter(s =>
                        s.toLowerCase().includes((activeProfile.style || '').trim().toLowerCase())
                      ).length === 0 && (
                        <div className="px-3.5 py-2.5 text-xs text-zinc-500">No matching canonical styles</div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5" ref={originContainerRef}>
                <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">Origin</label>
                <div className="relative">
                  <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
                    type="text" 
                    maxLength={INPUT_LIMITS.FILTER_TERM}
                    placeholder="Search country or enter origin (e.g. United States, Baltimore)..."
                    value={activeProfile.favoriteOrigin}
                    onFocus={() => setIsOriginOpen(true)}
                    onChange={(e) => {
                      updateProfile('favoriteOrigin', e.target.value);
                      setIsOriginOpen(true);
                    }}
                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200" 
                  />
                  {isOriginOpen && (() => {
                    const q = (activeProfile.favoriteOrigin || '').trim().toLowerCase();
                    const filtered = CANONICAL_COUNTRIES_22.filter(c =>
                      c.toLowerCase().includes(q)
                    );
                    return (
                      <div className="absolute z-30 mt-1 w-full max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-xl py-1.5 space-y-0.5">
                        {filtered.length > 0 ? (
                          filtered.map(country => (
                            <button
                              key={country}
                              type="button"
                              onClick={() => {
                                updateProfile('favoriteOrigin', country);
                                setIsOriginOpen(false);
                              }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-300 hover:bg-zinc-800 hover:text-white transition-colors flex items-center justify-between"
                            >
                              <span>{country}</span>
                            </button>
                          ))
                        ) : (
                          <div className="px-3.5 py-2.5 text-xs text-zinc-500">No matching canonical countries (custom origin will be used)</div>
                        )}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {(() => {
                const minEraVal = activeProfile.eraMin !== null && activeProfile.eraMin !== undefined ? activeProfile.eraMin : ERA_MIN_BOUND;
                const maxEraVal = activeProfile.eraMax !== null && activeProfile.eraMax !== undefined ? activeProfile.eraMax : STYLE_ERA_MAX;
                const isEraActive = activeProfile.eraMin !== null || activeProfile.eraMax !== null;
                const eraSpan = STYLE_ERA_MAX - ERA_MIN_BOUND;
                const minPercent = ((minEraVal - ERA_MIN_BOUND) / eraSpan) * 100;
                const maxPercent = ((maxEraVal - ERA_MIN_BOUND) / eraSpan) * 100;

                const handleEraRangeChange = (nextMin: number, nextMax: number) => {
                  const clampedMin = Math.max(ERA_MIN_BOUND, Math.min(nextMin, nextMax));
                  const clampedMax = Math.min(STYLE_ERA_MAX, Math.max(nextMin, nextMax));
                  updateProfile({
                    eraMin: clampedMin > ERA_MIN_BOUND ? clampedMin : null,
                    eraMax: clampedMax < STYLE_ERA_MAX ? clampedMax : null
                  });
                };

                const handleResetEra = () => {
                  updateProfile({ eraMin: null, eraMax: null });
                };

                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest">
                        Era
                      </label>
                      <div className="flex items-center gap-2">
                        <span className={`text-[11px] font-mono ${isEraActive ? 'text-primary font-semibold' : 'text-zinc-500'}`}>
                          {isEraActive ? `${minEraVal} – ${maxEraVal}` : `${ERA_MIN_BOUND} – ${STYLE_ERA_MAX}`}
                        </span>
                        {isEraActive && (
                          <button
                            type="button"
                            onClick={handleResetEra}
                            className="text-[9px] font-mono uppercase tracking-wider text-zinc-400 hover:text-white px-1.5 py-0.5 rounded bg-zinc-800/80 hover:bg-zinc-700 transition-colors"
                            title={`Reset Era range to ${ERA_MIN_BOUND} – ${STYLE_ERA_MAX}`}
                          >
                            Reset
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="relative h-6 flex items-center select-none">
                      <div className="w-full h-1.5 bg-zinc-950 border border-zinc-800 rounded-full relative overflow-hidden">
                        <div
                          className={`absolute top-0 bottom-0 rounded-full transition-colors ${isEraActive ? 'bg-primary' : 'bg-zinc-600/50'}`}
                          style={{ left: `${minPercent}%`, width: `${Math.max(0, maxPercent - minPercent)}%` }}
                        />
                      </div>
                      <input
                        type="range"
                        min={ERA_MIN_BOUND}
                        max={STYLE_ERA_MAX}
                        step={1}
                        value={minEraVal}
                        aria-label="Minimum Era Year"
                        onChange={(e) => {
                          const val = Math.min(Number(e.target.value), maxEraVal);
                          handleEraRangeChange(val, maxEraVal);
                        }}
                        className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-none [&::-moz-range-thumb]:cursor-grab"
                        style={{ zIndex: minEraVal > STYLE_ERA_MAX - 5 ? 5 : 3 }}
                      />
                      <input
                        type="range"
                        min={ERA_MIN_BOUND}
                        max={STYLE_ERA_MAX}
                        step={1}
                        value={maxEraVal}
                        aria-label="Maximum Era Year"
                        onChange={(e) => {
                          const val = Math.max(Number(e.target.value), minEraVal);
                          handleEraRangeChange(minEraVal, val);
                        }}
                        className="absolute inset-0 w-full h-full appearance-none bg-transparent pointer-events-none [&::-webkit-slider-thumb]:pointer-events-auto [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-grab [&::-webkit-slider-thumb]:shadow-md [&::-moz-range-thumb]:pointer-events-auto [&::-moz-range-thumb]:w-3.5 [&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-none [&::-moz-range-thumb]:cursor-grab"
                        style={{ zIndex: 4 }}
                      />
                    </div>
                    <div className="flex justify-between text-[9px] font-mono text-zinc-600">
                      <span>{ERA_MIN_BOUND}</span>
                      <span>1980</span>
                      <span>1995</span>
                      <span>2010</span>
                      <span>{STYLE_ERA_MAX}</span>
                    </div>
                  </div>
                );
              })()}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="marker-keywords-input"
                    className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest"
                  >
                    Keywords
                  </label>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {(activeProfile.keywords ?? '').length}/{INPUT_LIMITS.MARKER_KEYWORDS}
                  </span>
                </div>
                <input
                  id="marker-keywords-input"
                  data-testid="marker-keywords-input"
                  autoComplete="off"
                  data-1p-ignore="true"
                  data-lpignore="true"
                  type="text"
                  maxLength={INPUT_LIMITS.MARKER_KEYWORDS}
                  aria-label="Keywords"
                  placeholder="Comma-separated names or terms (e.g. Thom Yorke, Nigel Godrich)..."
                  value={activeProfile.keywords ?? ''}
                  onChange={(e) => updateProfile('keywords', e.target.value)}
                  className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200"
                />
              </div>
            </>
          )}
        </div>

        <ModalFooter>
          <div className="flex justify-end items-center w-full">
            <div className="flex gap-2">
              <Button type="button" variant="ghost" size="md" onClick={onClose} disabled={isSaving} className="!px-4 whitespace-nowrap">
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                onClick={handleSaveClick}
                disabled={isSaving}
                className="whitespace-nowrap"
              >
                {isSaving ? (
                  <>
                    <span className="material-symbols-outlined !text-[15px] animate-spin">progress_activity</span>
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Done</span>
                )}
              </Button>
            </div>
          </div>
        </ModalFooter>
      </ModalContainer>
    </ModalBackdrop>
  );
};

// --- Simulated Stripe Top-Up Modal Component (Phase 2 Flexible Quantity + Digital Goods Waiver) ---
export interface SimulatedStripeModalProps {
  isOpen: boolean;
  initialQuantity?: number | null;
  initialTierId?: TokenTopUpTierId | null;
  currentBalance?: number;
  onClose: () => void;
  onSuccess?: (newBalance: number, tokensCredited: number) => void;
  onOpenTokenActivity?: () => void;
}

export const SimulatedStripeModal: React.FC<SimulatedStripeModalProps> = ({
  isOpen,
  initialQuantity,
  initialTierId,
  currentBalance = 0,
  onClose,
  onSuccess,
  onOpenTokenActivity,
}) => {
  const resolveDefaultQuantity = () => {
    if (
      typeof initialQuantity === 'number' &&
      Number.isInteger(initialQuantity) &&
      initialQuantity >= MIN_TOP_UP_TOKENS &&
      initialQuantity <= MAX_TOP_UP_TOKENS
    ) {
      return initialQuantity;
    }
    if (initialTierId && TOP_UP_TIERS[initialTierId]) {
      return TOP_UP_TIERS[initialTierId].tokens;
    }
    return TOP_UP_PRESET_QUANTITIES[1]; // Default 100 Tokens
  };

  const [quantityInput, setQuantityInput] = useState<string>(() => String(resolveDefaultQuantity()));
  const [waiverAccepted, setWaiverAccepted] = useState<boolean>(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setQuantityInput(String(resolveDefaultQuantity()));
      setWaiverAccepted(false);
      setIsProcessing(false);
      setErrorMsg(null);
    }
  }, [isOpen, initialQuantity, initialTierId]);

  if (!isOpen) return null;

  const trimmedQty = quantityInput.trim();
  const parsedQuantity = trimmedQty === '' ? NaN : Number(trimmedQty);
  const isValidQuantity =
    Number.isFinite(parsedQuantity) &&
    Number.isInteger(parsedQuantity) &&
    parsedQuantity >= MIN_TOP_UP_TOKENS &&
    parsedQuantity <= MAX_TOP_UP_TOKENS;
  const displayQuantity = isValidQuantity ? parsedQuantity : 0;
  const priceDisplay = formatGbpFromTokens(displayQuantity);

  const quantityValidationError =
    trimmedQty !== '' && !isValidQuantity
      ? `Enter a whole number between ${MIN_TOP_UP_TOKENS} and ${MAX_TOP_UP_TOKENS} tokens.`
      : null;

  const handleConfirmPurchase = async () => {
    if (isProcessing || !isValidQuantity || !waiverAccepted) return;
    setIsProcessing(true);
    setErrorMsg(null);
    try {
      const topUpCallable = httpsCallable(functions, 'simulateStripeTopUpCallable');
      const result = await topUpCallable({
        quantity: parsedQuantity,
        waiverAccepted: true,
      });
      const data = result.data as { tokenBalance?: number; addedTokens?: number; tokensCredited?: number };
      const nextBalance = typeof data?.tokenBalance === 'number' ? data.tokenBalance : currentBalance + parsedQuantity;
      const credited = typeof data?.addedTokens === 'number'
        ? data.addedTokens
        : typeof data?.tokensCredited === 'number'
          ? data.tokensCredited
          : parsedQuantity;
      onSuccess?.(nextBalance, credited);
      onClose();
    } catch (err: any) {
      console.error('[SimulatedStripeModal] Top-up failed:', err);
      const code = String(err?.code || '');
      const msg = String(err?.message || '');
      if (code.includes('permission-denied') || msg.toLowerCase().includes('disabled')) {
        setErrorMsg('Live card checkout is coming soon. Simulated token top-ups are currently disabled.');
      } else {
        setErrorMsg(msg || 'Unable to process simulated top-up. Please try again.');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <ModalBackdrop className="z-[2200]" onClick={isProcessing ? undefined : onClose}>
      <ModalContainer data-testid="simulated-stripe-modal">
        <ModalHeader className="shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <TokenIcon />
            <h3 className={MODAL_TITLE_CLASS}>Top Up Zcene Tokens</h3>
            <Pill tone="warning" variant="outlined" size="sm" mono className="shrink-0">
              Stripe Sim
            </Pill>
          </div>
          <ModalCloseButton disabled={isProcessing} onClick={onClose} />
        </ModalHeader>

        <ModalBody
          data-testid="simulated-stripe-modal-body"
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-4 text-sm text-zinc-400"
        >
          {/* Flexible Preset Buttons (50T / 100T / 150T) */}
          <div className="grid grid-cols-3 gap-2.5">
            {TOP_UP_PRESET_QUANTITIES.map((presetQty) => {
              const isSelected = isValidQuantity && parsedQuantity === presetQty;
              return (
                <button
                  key={presetQty}
                  type="button"
                  data-testid={`topup-preset-${presetQty}`}
                  disabled={isProcessing}
                  onClick={() => {
                    setQuantityInput(String(presetQty));
                    setErrorMsg(null);
                  }}
                  className={`relative flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-primary/15 border-primary text-white shadow-[0_0_20px_rgba(246,228,104,0.15)]'
                      : 'bg-zinc-900/70 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  <span className="text-lg font-semibold text-white">{formatGbpFromTokens(presetQty)}</span>
                  <span className="text-xs font-mono text-primary font-semibold mt-0.5">
                    {presetQty} Tokens
                  </span>
                </button>
              );
            })}
          </div>

          {/* Custom Quantity Input (min: 50, integer) */}
          <div className="space-y-1.5">
            <label htmlFor="topup-custom-quantity" className="flex items-center justify-between text-xs text-zinc-400">
              <span>Custom token quantity</span>
              <span className="font-mono text-[11px] text-zinc-500">Min {MIN_TOP_UP_TOKENS}T · £0.10 / Token</span>
            </label>
            <input
              id="topup-custom-quantity"
              type="number"
              inputMode="numeric"
              min={MIN_TOP_UP_TOKENS}
              max={MAX_TOP_UP_TOKENS}
              step={1}
              data-testid="topup-custom-quantity"
              disabled={isProcessing}
              value={quantityInput}
              onChange={(e) => {
                setQuantityInput(e.target.value);
                setErrorMsg(null);
              }}
              placeholder={`Min ${MIN_TOP_UP_TOKENS}`}
              className="w-full h-9 appearance-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none rounded-xl bg-zinc-950 border border-zinc-800 px-3 text-sm font-mono text-white placeholder:text-zinc-600 focus:outline-none focus:border-primary disabled:opacity-50"
            />
            {quantityValidationError && (
              <p className="text-[11px] text-amber-400" data-testid="topup-quantity-error">
                {quantityValidationError}
              </p>
            )}
          </div>

          {/* Compact Receipt Summary */}
          <ModalReceiptCard data-testid="topup-receipt-summary">
            <ModalReceiptRow
              label="Top-Up:"
              value={isValidQuantity ? `${parsedQuantity} Tokens` : '--'}
              valueClassName="text-zinc-200 font-medium"
              data-testid="topup-summary-tokens"
            />
            <ModalReceiptRow
              label="Total:"
              value={isValidQuantity ? priceDisplay : '--'}
              valueClassName="text-primary font-bold text-sm"
              data-testid="topup-computed-price"
            />
            <ModalReceiptRow
              divided
              label="Wallet Balance:"
              labelClassName="text-zinc-500 whitespace-nowrap"
              valueClassName="text-zinc-200 text-right"
              value={
                <>
                  {currentBalance}T <span className="text-zinc-500">→</span>{' '}
                  <strong className="text-primary">
                    {currentBalance + displayQuantity} {currentBalance + displayQuantity === 1 ? 'Token' : 'Tokens'}
                  </strong>
                </>
              }
            />
          </ModalReceiptCard>

          {/* Required UK/EU Digital Goods Immediate Delivery Waiver */}
          <Checkbox
            data-testid="stripe-waiver-checkbox"
            checked={waiverAccepted}
            disabled={isProcessing}
            onChange={(e) => setWaiverAccepted(e.target.checked)}
            className="gap-2.5 py-0.5 select-none"
            label={
              <span className="block text-[11px] text-zinc-400 leading-relaxed">
                I request immediate digital delivery of these Zcene tokens and waive my 14-day statutory right of withdrawal once credited. I agree that spent tokens are non-refundable, including for minor AI inaccuracies (automatic refunds apply strictly to system or generation failures), and accept the{' '}
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="stripe-waiver-terms-link"
                  onClick={(e) => e.stopPropagation()}
                  className="text-primary hover:underline font-medium"
                >
                  Terms of Service
                </a>.
              </span>
            }
          />
        </ModalBody>

        {errorMsg && (
          <ModalErrorBanner data-testid="stripe-error-banner">
            {errorMsg}
          </ModalErrorBanner>
        )}

        <ModalFooter
          className="shrink-0"
          leftAction={
            onOpenTokenActivity ? (
              <ModalFooterLink
                data-testid="stripe-token-activity-link"
                disabled={isProcessing}
                onClick={onOpenTokenActivity}
              >
                Token Activity
              </ModalFooterLink>
            ) : undefined
          }
        >
          <Button
            type="button"
            variant="ghost"
            size="md"
            disabled={isProcessing}
            onClick={onClose}
            className="!px-4 whitespace-nowrap"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            data-testid="stripe-confirm-button"
            disabled={isProcessing || !isValidQuantity || !waiverAccepted}
            onClick={handleConfirmPurchase}
            className="whitespace-nowrap"
          >
            {isProcessing ? (
              <>
                <span className="material-symbols-outlined !text-[15px] animate-spin">progress_activity</span>
                <span>Crediting...</span>
              </>
            ) : (
              <span>Confirm</span>
            )}
          </Button>
        </ModalFooter>
      </ModalContainer>
    </ModalBackdrop>
  );
};

// --- Token Confirmation Interceptor Dialog Component (V38 Token Spend & Top-Up Gate) ---
export interface TokenConfirmationSceneBreakdown {
  totalScenes: number;
  rootScenes: number;
  bridgeScenes: number;
  isUpdate?: boolean;
}

export const TokenConfirmationDialog: React.FC<{
  isOpen: boolean;
  onClose: (reason?: TokenModalDismissReason) => void;
  onConfirm: (authorizationToken?: string) => void | Promise<void>;
  type: 'generation' | 'extension' | 'deep_cut_creation' | 'partial_synthesis' | 'cache_upgrade' | 'data_quality_optimization' | 'live_tour_search' | 'live_synthesis' | 'live_chat_search';
  cachedArtists: string[];
  missingArtists: string[];
  enrichmentArtists?: string[];
  tokenCost?: number;
  tokenBalance?: number;
  isAdmin?: boolean;
  onOpenTopUp?: (tierId?: TokenTopUpTierId) => void;
  onBack?: () => void;
  error?: string | null;
  isLoading?: boolean;
  sceneBreakdown?: TokenConfirmationSceneBreakdown;
}> = ({
  isOpen,
  onClose,
  onConfirm,
  type,
  cachedArtists,
  missingArtists,
  enrichmentArtists,
  tokenCost,
  tokenBalance = 0,
  isAdmin = false,
  onOpenTopUp,
  onBack,
  error,
  isLoading = false,
  sceneBreakdown,
}) => {
  const [internalSubmitting, setInternalSubmitting] = useState(false);

  if (!isOpen) return null;

  const isBusy = !!isLoading || internalSubmitting;

  const handleConfirmClick = async () => {
    if (isBusy) return;
    if (type !== 'live_chat_search') {
      unlockAudioContext();
    }
    setInternalSubmitting(true);
    try {
      await Promise.resolve(onConfirm('authorized'));
    } finally {
      setInternalSubmitting(false);
    }
  };

  const effectiveTokenCost =
    typeof tokenCost === 'number'
      ? tokenCost
      : type === 'live_chat_search'
        ? TOKEN_PRICING.DEEP_WEB_CONSULT
        : type === 'live_synthesis'
          ? TOKEN_PRICING.COMPLEX_QUERY
          : TOKEN_PRICING.SINGLE_SEED;

  const hasSufficientBalance = isAdmin || tokenBalance >= effectiveTokenCost;
  const deficit = Math.max(0, effectiveTokenCost - tokenBalance);
  const remainingBalance = Math.max(0, tokenBalance - effectiveTokenCost);

  const normalizePillKey = (label: string) => label.trim().toLowerCase();
  const readyKeySet = new Set<string>();
  const readyArtists = (cachedArtists || []).filter((artist) => {
    const clean = artist?.trim();
    if (!clean) return false;
    const key = normalizePillKey(clean);
    if (readyKeySet.has(key)) return false;
    readyKeySet.add(key);
    return true;
  });

  const enrichmentKeySet = new Set<string>();
  const uniqueEnrichmentArtists = (enrichmentArtists || []).filter((artist) => {
    const clean = artist?.trim();
    if (!clean) return false;
    const key = normalizePillKey(clean);
    if (readyKeySet.has(key) || enrichmentKeySet.has(key)) return false;
    enrichmentKeySet.add(key);
    return true;
  });

  const missingKeySet = new Set<string>();
  const uniqueMissingArtists = (missingArtists || []).filter((artist) => {
    const clean = artist?.trim();
    if (!clean) return false;
    const key = normalizePillKey(clean);
    if (readyKeySet.has(key) || enrichmentKeySet.has(key) || missingKeySet.has(key)) return false;
    missingKeySet.add(key);
    return true;
  });

  const allSelectedSubjects = [
    ...readyArtists,
    ...uniqueEnrichmentArtists,
    ...uniqueMissingArtists,
  ];

  const triggerTopUp = (tierId?: TokenTopUpTierId) => {
    if (onOpenTopUp) {
      onOpenTopUp(tierId);
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-topup-modal', { detail: { tierId } }));
    }
  };

  const modalTitle = !isAdmin && !hasSufficientBalance
    ? 'Top Up Required to Continue'
    : type === 'live_chat_search'
      ? 'Unlock Deep Web'
      : 'Confirm Token Cost';

  return (
    <ModalBackdrop className="z-[1200]" onClick={() => !isBusy && onClose('backdrop')}>
      <ModalContainer data-testid="token-gate-modal">
        <ModalHeader className="shrink-0">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            {!isAdmin && !hasSufficientBalance ? (
              <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">
                account_balance_wallet
              </span>
            ) : (
              <TokenIcon />
            )}
            <h3 className={MODAL_TITLE_CLASS} data-testid="token-gate-title">
              {modalTitle}
            </h3>
            {isAdmin && (
              <Pill
                data-testid="token-gate-admin-badge"
                tone="success"
                variant="outlined"
                size="sm"
                mono
                className="shrink-0"
              >
                Admin · 0T
              </Pill>
            )}
          </div>
          <ModalCloseButton disabled={isBusy} onClick={() => onClose('close')} />
        </ModalHeader>

        <ModalBody
          data-testid="token-gate-modal-body"
          className="flex-1 min-h-0 overflow-y-auto custom-scrollbar space-y-4 text-sm text-zinc-400"
        >
          {type === 'live_chat_search' ? (
            <p className="leading-relaxed text-zinc-300">
              Unlock 3 Deep Web questions. Use them on any artist, label, or Zcene, with no expiration.
            </p>
          ) : (
            allSelectedSubjects.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">
                  Selected Artists
                </span>
                <HairlineRow
                  wrap
                  data-testid="token-gate-selected-artists"
                  dividerClassName="border-zinc-700"
                  className="text-sm font-medium text-white"
                  items={allSelectedSubjects.map((subject) => (
                    <span key={subject} title={subject}>
                      {subject}
                    </span>
                  ))}
                />
              </div>
            )
          )}

          <ModalReceiptCard data-testid="token-gate-receipt-summary">
            {type !== 'live_chat_search' && sceneBreakdown && sceneBreakdown.totalScenes > 0 && (
              <div className="space-y-1.5">
                <div
                  data-testid="token-gate-scene-breakdown"
                  className="flex items-center justify-between gap-2 font-mono text-xs"
                >
                  <span className="text-zinc-400 whitespace-nowrap">
                    {sceneBreakdown.isUpdate ? 'New Scenes:' : 'Scenes:'}
                  </span>
                  <span className="text-zinc-200 text-right">
                    {sceneBreakdown.bridgeScenes > 0 && sceneBreakdown.rootScenes > 0
                      ? `${sceneBreakdown.totalScenes} ${sceneBreakdown.totalScenes === 1 ? 'Scene' : 'Scenes'} (${sceneBreakdown.rootScenes} Root · ${sceneBreakdown.bridgeScenes} Bridge)`
                      : sceneBreakdown.bridgeScenes > 0
                        ? `${sceneBreakdown.bridgeScenes} ${sceneBreakdown.bridgeScenes === 1 ? 'Bridge Scene' : 'Bridge Scenes'}`
                        : `${sceneBreakdown.totalScenes} ${sceneBreakdown.totalScenes === 1 ? 'Scene' : 'Scenes'}`}
                  </span>
                </div>
                {sceneBreakdown.bridgeScenes > 0 && (
                  <p
                    data-testid="token-gate-bridge-pricing-hint"
                    className="text-[11px] text-zinc-500 leading-relaxed"
                  >
                    {sceneBreakdown.rootScenes > 0
                      ? 'Auto-bridge scenes, Overarching Zine & cross-scene links included at 0T'
                      : '5T per standalone bridge scene · Overarching Zine & cross-scene links included'}
                  </p>
                )}
              </div>
            )}

            <ModalReceiptRow
              divided={Boolean(type !== 'live_chat_search' && sceneBreakdown && sceneBreakdown.totalScenes > 0)}
              label="Token Cost:"
              value={`${effectiveTokenCost} Tokens`}
              valueClassName="text-primary font-bold text-sm"
              data-testid="token-gate-cost"
            />

            <ModalReceiptRow
              divided
              label="Wallet Balance:"
              labelClassName="text-zinc-500 whitespace-nowrap"
              valueClassName="text-zinc-200 text-right"
              value={
                isAdmin ? (
                  <strong className="text-emerald-400 text-right">Admin Bypass · 0T Charged</strong>
                ) : hasSufficientBalance ? (
                  <>
                    {tokenBalance}T <span className="text-zinc-500">→</span>{' '}
                    <strong className="text-primary">
                      {remainingBalance} {remainingBalance === 1 ? 'Token' : 'Tokens'}
                    </strong>
                  </>
                ) : (
                  <>
                    {tokenBalance}T <span className="text-zinc-500">·</span>{' '}
                    <strong className="text-amber-400 font-semibold">Need +{deficit}T more</strong>
                  </>
                )
              }
            />
          </ModalReceiptCard>

          {type !== 'live_chat_search' && (
            <p className="text-[11px] text-zinc-500 leading-relaxed">
              Includes a 1-Token artist lookup if uncached; the remaining balance is only charged when you confirm generation.
            </p>
          )}

          {!isAdmin && !hasSufficientBalance && (
            <div className="bg-amber-950/20 border border-amber-500/30 rounded-2xl p-3 space-y-2.5" data-testid="low-balance-topup-box">
              <p className="text-xs text-amber-200/90 leading-relaxed">
                Top up your Zcene wallet to continue immediately without losing your selection:
              </p>
              <div className="grid grid-cols-3 gap-2">
                {TOP_UP_TIER_LIST.map(tier => (
                  <button
                    key={tier.id}
                    type="button"
                    data-testid={`gate-topup-${tier.id}`}
                    onClick={() => triggerTopUp(tier.id)}
                    className="flex flex-col items-center justify-center py-2 px-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-amber-500/40 hover:border-primary transition-colors cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-white">{tier.priceDisplay}</span>
                    <span className="text-[10px] font-mono text-primary">+{tier.tokens}T</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </ModalBody>

        {error && (
          <ModalErrorBanner data-testid="token-gate-error-banner">
            {error}
          </ModalErrorBanner>
        )}

        <ModalFooter
          className="shrink-0"
          leftAction={
            <ModalFooterLink
              href="/help#token-economy"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="token-pricing-help-link"
            >
              Token Pricing
            </ModalFooterLink>
          }
        >
          {onBack ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              disabled={isBusy}
              onClick={onBack}
              className="!px-4 whitespace-nowrap"
            >
              Back
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="md"
              data-testid="token-cancel-button"
              disabled={isBusy}
              onClick={() => onClose('cancel')}
              className="!px-4 whitespace-nowrap"
            >
              Cancel
            </Button>
          )}

          {!isAdmin && !hasSufficientBalance ? (
            <Button
              type="button"
              variant="primary"
              size="md"
              data-testid="token-authorize-button"
              disabled={isBusy}
              onClick={() => triggerTopUp('gbp_10')}
              className="!px-4 sm:!px-6 whitespace-nowrap"
            >
              Top Up Tokens
            </Button>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              data-testid="token-authorize-button"
              disabled={isBusy}
              onClick={handleConfirmClick}
              className="whitespace-nowrap"
            >
              {isBusy ? (
                <>
                  <span className="material-symbols-outlined !text-[15px] animate-spin">progress_activity</span>
                  <span>{type === 'live_chat_search' ? 'Unlocking...' : 'Confirming...'}</span>
                </>
              ) : (
                <span>Confirm</span>
              )}
            </Button>
          )}
        </ModalFooter>
      </ModalContainer>
    </ModalBackdrop>
  );
};


// --- Full Itinerary Dialog Component ---



// --- Generative Rationale Modal Component ---
export const GenerativeRationaleModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  rationale?: string;
}> = ({ isOpen, onClose, rationale }) => {
  if (!isOpen) return null;

  // Format paragraphs/points for clean display
  const trimmed = rationale ? rationale.trim() : '';
  const isFallback = !trimmed || 
                     trimmed === '[]' || 
                     trimmed === '{}' || 
                     trimmed === 'null' || 
                     trimmed === 'undefined';

  const cleanRationale = !isFallback
    ? rationale!
    : `[Single-Seed Analysis]
- Acoustic & Sonics: Resolved core musical properties and stylistic lineage.
- Scene Context: Mapped direct influences, record label history, and geographic background.
- Overlap Insights: Unified structural connections and surrounding chronological relationships.`;

  // Sanitize literal escape sequences from the JSON payload
  let sanitizedRationale = cleanRationale.replace(/\\n/g, '\n');

  // 1a. Pre-process inline bullets: If a bullet marker immediately follows a period (end of sentence),
  // force it onto a double newline so it gets parsed correctly as a list item.
  sanitizedRationale = sanitizedRationale.replace(/\. \s*[-•*]\s+/g, '.\n\n- ');

  // 1b. Convert varying bullet markers (•, -, *) followed by spaces/newlines into clean markdown list markers
  sanitizedRationale = sanitizedRationale.replace(/(^|\n)[ \t]*[-•*][ \t]*/g, '$1- ');

  // 1c. Sanitize common raw HTML tags that Gemini sometimes outputs instead of markdown
  sanitizedRationale = sanitizedRationale
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?b>/gi, '**')
    .replace(/<\/?strong>/gi, '**')
    .replace(/<\/?i>/gi, '*')
    .replace(/<\/?em>/gi, '*')
    .replace(/<ul>/gi, '\n')
    .replace(/<\/ul>/gi, '\n')
    .replace(/<li>/gi, '\n- ')
    .replace(/<\/li>/gi, '');

  // 2. Clean up stray newlines immediately following standard markdown list markers
  sanitizedRationale = sanitizedRationale.replace(/(^|\n)([ \t]*-[ \t]*)[\n]+[ \t]*/g, '$1$2');

  // 3. Enforce a blank line before and between list items so react-markdown parses them as blocks
  sanitizedRationale = sanitizedRationale.replace(/([^\n])\n([ \t]*- )/g, '$1\n\n$2');

  const cleanRationaleLines = sanitizedRationale.split('\n').filter(line => {
    if (isFallback && line.trim().startsWith('[')) return false;
    return true;
  });

  const cleanRationaleMarkdown = cleanRationaleLines.join('\n');

  return (
    <ModalBackdrop className="z-[1200]" onClick={onClose}>
      <ModalContainer>
        <ModalHeader>
          <div className="flex items-center gap-2 min-w-0">
            <Waypoints size={18} className="text-primary shrink-0" />
            <h3 className={MODAL_TITLE_CLASS}>Roots Breakdown</h3>
          </div>
          <ModalCloseButton onClick={onClose} title="Close modal" />
        </ModalHeader>

        <div className="flex-grow overflow-y-auto p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <div className="markdown-bio text-sm leading-relaxed text-zinc-300">
              <Markdown>{cleanRationaleMarkdown}</Markdown>
            </div>
          </div>
        </div>

        <ModalFooter>
          <Button
            type="button"
            variant="primary"
            size="md"
            onClick={onClose}
          >
            Done
          </Button>
        </ModalFooter>
      </ModalContainer>
    </ModalBackdrop>
  );
};


export interface DisambiguationCandidate {
  id: string;
  label: string;
  origin: string;
  genre: string;
  isStub?: boolean;
}

export interface DisambiguationModalProps {
  isOpen: boolean;
  query: string;
  candidates: DisambiguationCandidate[];
  onSelect: (choice: string | 'synthesis' | 'cancel' | 'back') => void;
  isLiveAISuggestions?: boolean;
  showBack?: boolean;
}

export const COMMON_COUNTRIES = [
  'Afghanistan', 'Albania', 'Algeria', 'Andorra', 'Angola', 'Argentina', 'Armenia', 'Australia', 'Austria', 'Azerbaijan',
  'Bahamas', 'Bahrain', 'Bangladesh', 'Barbados', 'Belarus', 'Belgium', 'Belize', 'Benin', 'Bhutan', 'Bolivia',
  'Bosnia and Herzegovina', 'Botswana', 'Brazil', 'Brunei', 'Bulgaria', 'Burkina Faso', 'Burundi',
  'Cambodia', 'Cameroon', 'Canada', 'Cape Verde', 'Central African Republic', 'Chad', 'Chile', 'China', 'Colombia',
  'Comoros', 'Congo', 'Costa Rica', 'Croatia', 'Cuba', 'Cyprus', 'Czech Republic',
  'Denmark', 'Djibouti', 'Dominica', 'Dominican Republic',
  'Ecuador', 'Egypt', 'El Salvador', 'Equatorial Guinea', 'Eritrea', 'Estonia', 'Eswatini', 'Ethiopia',
  'Fiji', 'Finland', 'France',
  'Gabon', 'Gambia', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Grenada', 'Guatemala', 'Guinea', 'Guyana',
  'Haiti', 'Honduras', 'Hungary',
  'Iceland', 'India', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Ivory Coast',
  'Jamaica', 'Japan', 'Jordan',
  'Kazakhstan', 'Kenya', 'Kiribati', 'Kuwait', 'Kyrgyzstan',
  'Laos', 'Latvia', 'Lebanon', 'Lesotho', 'Liberia', 'Libya', 'Liechtenstein', 'Lithuania', 'Luxembourg',
  'Madagascar', 'Malawi', 'Malaysia', 'Maldives', 'Mali', 'Malta', 'Marshall Islands', 'Mauritania', 'Mauritius', 'Mexico',
  'Micronesia', 'Moldova', 'Monaco', 'Mongolia', 'Montenegro', 'Morocco', 'Mozambique', 'Myanmar',
  'Namibia', 'Nauru', 'Nepal', 'Netherlands', 'New Zealand', 'Nicaragua', 'Niger', 'Nigeria', 'North Korea', 'North Macedonia', 'Norway',
  'Oman',
  'Pakistan', 'Palau', 'Palestine', 'Panama', 'Papua New Guinea', 'Paraguay', 'Peru', 'Philippines', 'Poland', 'Portugal', 'Puerto Rico',
  'Qatar',
  'Romania', 'Russia', 'Rwanda',
  'Saint Kitts and Nevis', 'Saint Lucia', 'Saint Vincent and the Grenadines', 'Samoa', 'San Marino', 'Sao Tome and Principe', 'Saudi Arabia',
  'Senegal', 'Serbia', 'Seychelles', 'Sierra Leone', 'Singapore', 'Slovakia', 'Slovenia', 'Solomon Islands', 'Somalia', 'South Africa',
  'South Korea', 'South Sudan', 'Spain', 'Sri Lanka', 'Sudan', 'Suriname', 'Sweden', 'Switzerland', 'Syria',
  'Taiwan', 'Tajikistan', 'Tanzania', 'Thailand', 'Timor-Leste', 'Togo', 'Tonga', 'Trinidad and Tobago', 'Tunisia', 'Turkey', 'Turkmenistan', 'Tuvalu',
  'Uganda', 'Ukraine', 'United Arab Emirates', 'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan',
  'Vanuatu', 'Vatican City', 'Venezuela', 'Vietnam',
  'Yemen',
  'Zambia', 'Zimbabwe'
];

export const ALL_ORIGIN_COUNTRIES: readonly string[] = (() => {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const country of CANONICAL_COUNTRIES_22) {
    const key = country.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      ordered.push(country);
    }
  }
  const rest = COMMON_COUNTRIES
    .filter(c => !seen.has(c.toLowerCase()))
    .sort((a, b) => a.localeCompare(b));
  return [...ordered, ...rest];
})();

export interface OriginSuggestionOption {
  value: string;
  aliasHint?: string;
}

export function filterOriginCountriesWithAliases(query: string): OriginSuggestionOption[] {
  const trimmed = query.trim();
  const q = trimmed.toLowerCase();
  if (!q) {
    return ALL_ORIGIN_COUNTRIES.slice(0, 30).map((value) => ({ value }));
  }

  const results: OriginSuggestionOption[] = [];
  const seen = new Set<string>();
  const addResult = (value: string, aliasHint?: string) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    results.push({ value, aliasHint });
  };

  const normalizedAliasKey = q.replace(/\./g, '');
  const directIso = COUNTRY_ISO_MAP[q] || COUNTRY_ISO_MAP[normalizedAliasKey];
  if (directIso) {
    const isoName = ISO_TO_COUNTRY_NAME[directIso];
    if (isoName) {
      const canonicalFromList =
        ALL_ORIGIN_COUNTRIES.find((c) => c.toLowerCase() === isoName.toLowerCase()) ||
        (directIso === 'cz' ? 'Czech Republic' : isoName);
      const hint = canonicalFromList.toLowerCase() !== q ? trimmed.toUpperCase() : undefined;
      addResult(canonicalFromList, hint);
    }
  }

  for (const country of ALL_ORIGIN_COUNTRIES) {
    if (country.toLowerCase().includes(q)) {
      addResult(country);
    }
  }

  return results.slice(0, 25);
}

export interface EscapeHatchComboboxProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  disabled?: boolean;
  autoFocus?: boolean;
  mode: 'origin' | 'genre';
  testIdPrefix?: string;
}

export const EscapeHatchCombobox: React.FC<EscapeHatchComboboxProps> = ({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  autoFocus = false,
  mode,
  testIdPrefix,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | null>(null);
  const inputWrapRef = useRef<HTMLDivElement>(null);
  const menuPortalRef = useRef<HTMLDivElement>(null);

  const trimmed = value.trim();
  const lowerQuery = trimmed.toLowerCase();
  const listboxId = `${id}-listbox`;
  const effectivePrefix = testIdPrefix || mode;

  const originMatches = useMemo(
    () => (mode === 'origin' ? filterOriginCountriesWithAliases(value) : []),
    [mode, value]
  );

  const genreCategoryMatches = useMemo(() => {
    if (mode !== 'genre') return [] as Array<{ category: string; matches: string[] }>;
    return Object.entries(CANONICAL_GENRE_TAXONOMY)
      .map(([category, genres]) => ({
        category,
        matches: genres.filter(
          (g) =>
            !lowerQuery ||
            g.toLowerCase().includes(lowerQuery) ||
            category.toLowerCase().includes(lowerQuery)
        ),
      }))
      .filter((group) => group.matches.length > 0);
  }, [mode, lowerQuery]);

  const hasExactMatch = useMemo(() => {
    if (!trimmed) return true;
    if (mode === 'origin') {
      return originMatches.some((opt) => opt.value.toLowerCase() === lowerQuery);
    }
    return CANONICAL_GENRES_FLAT.some((g) => g.toLowerCase() === lowerQuery);
  }, [mode, trimmed, lowerQuery, originMatches]);

  const flatOptions = useMemo(() => {
    const opts: Array<{ value: string; isCustom?: boolean }> = [];
    if (mode === 'origin') {
      originMatches.forEach((opt) => opts.push({ value: opt.value }));
    } else {
      genreCategoryMatches.forEach((group) => {
        group.matches.forEach((g) => opts.push({ value: g }));
      });
    }
    if (trimmed && !hasExactMatch) {
      opts.push({ value: trimmed, isCustom: true });
    }
    return opts;
  }, [mode, originMatches, genreCategoryMatches, trimmed, hasExactMatch]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [value, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const updatePosition = () => {
      const el = inputWrapRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;
      if (rect.height > 0 && (rect.bottom < 32 || rect.top > viewportH - 32)) {
        setIsOpen(false);
        return;
      }
      const spaceBelow = viewportH - rect.bottom;
      const shouldFlipUp = rect.height > 0 && spaceBelow < 220 && rect.top > 220;
      setMenuStyle({
        position: 'fixed',
        left: `${Math.max(8, rect.left)}px`,
        width: `${Math.max(rect.width, 200)}px`,
        ...(shouldFlipUp
          ? { bottom: `${Math.max(8, viewportH - rect.top + 4)}px` }
          : { top: `${rect.bottom + 4}px` }),
        zIndex: 1300,
      });
    };

    const handleOutsideMouseDown = (e: MouseEvent) => {
      const target = e.target as globalThis.Node | null;
      if (
        target &&
        !inputWrapRef.current?.contains(target) &&
        !menuPortalRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleScroll = (e: Event) => {
      const target = e.target as globalThis.Node | null;
      if (target && menuPortalRef.current?.contains(target)) return;
      updatePosition();
    };

    updatePosition();
    document.addEventListener('mousedown', handleOutsideMouseDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [isOpen]);

  const handleSelectOption = (nextVal: string) => {
    onChange(nextVal);
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      if (flatOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % flatOptions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        return;
      }
      if (flatOptions.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + flatOptions.length) % flatOptions.length);
      }
      return;
    }
    if (e.key === 'Enter' && isOpen && flatOptions.length > 0) {
      const selected = flatOptions[highlightedIndex];
      if (selected) {
        e.preventDefault();
        handleSelectOption(selected.value);
      }
      return;
    }
    if (e.key === 'Tab') {
      setIsOpen(false);
    }
  };

  let runningOptionIndex = 0;

  return (
    <div className="flex flex-col gap-1.5 min-w-0">
      <label
        htmlFor={id}
        className="text-[10px] font-semibold text-zinc-400 uppercase tracking-widest"
      >
        {label}
      </label>
      <div ref={inputWrapRef} className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-autocomplete="list"
          aria-controls={isOpen ? listboxId : undefined}
          autoComplete="off"
          data-1p-ignore="true"
          data-lpignore="true"
          maxLength={INPUT_LIMITS.FILTER_TERM}
          autoFocus={autoFocus}
          disabled={disabled}
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="w-full h-10 rounded-xl bg-zinc-950 border border-zinc-700 px-3.5 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary/40 focus:outline-none transition-colors disabled:opacity-50"
        />
      </div>

      {isOpen &&
        !disabled &&
        menuStyle &&
        flatOptions.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuPortalRef}
            id={listboxId}
            role="listbox"
            data-testid={`${effectivePrefix}-combobox-menu`}
            style={menuStyle}
            className="z-[1300] max-h-56 overflow-y-auto bg-zinc-950 border border-zinc-700 rounded-xl shadow-2xl shadow-black/80 py-1.5 space-y-0.5"
          >
            {mode === 'origin' &&
              originMatches.map((opt) => {
                const idx = runningOptionIndex++;
                const isHighlighted = idx === highlightedIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isHighlighted}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelectOption(opt.value)}
                    className={`w-full text-left px-3.5 py-2.5 text-sm font-medium transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                      isHighlighted
                        ? 'bg-zinc-800 text-white'
                        : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                    }`}
                  >
                    <span className="truncate">{opt.value}</span>
                    {opt.aliasHint && (
                      <Pill tone="primary" variant="outlined" size="xs" mono preserveCase className="shrink-0">
                        {opt.aliasHint}
                      </Pill>
                    )}
                  </button>
                );
              })}

            {mode === 'genre' &&
              genreCategoryMatches.map((group) => (
                <div key={group.category} className="py-1">
                  <div className="px-3.5 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    {group.category}
                  </div>
                  {group.matches.map((genre) => {
                    const idx = runningOptionIndex++;
                    const isHighlighted = idx === highlightedIndex;
                    return (
                      <button
                        key={genre}
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleSelectOption(genre)}
                        className={`w-full text-left px-3.5 py-2.5 text-sm font-medium transition-colors cursor-pointer ${
                          isHighlighted
                            ? 'bg-zinc-800 text-white'
                            : 'text-zinc-300 hover:bg-zinc-800 hover:text-white'
                        }`}
                      >
                        {genre}
                      </button>
                    );
                  })}
                </div>
              ))}

            {trimmed && !hasExactMatch && (() => {
              const idx = runningOptionIndex++;
              const isHighlighted = idx === highlightedIndex;
              return (
                <button
                  key={`custom-${trimmed}`}
                  type="button"
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelectOption(trimmed)}
                  className={`w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary transition-colors border-t border-zinc-800/80 cursor-pointer ${
                    isHighlighted ? 'bg-zinc-800' : 'hover:bg-zinc-800'
                  }`}
                >
                  <span className="break-words">Use &ldquo;{trimmed}&rdquo;</span>
                </button>
              );
            })()}
          </div>,
          document.body
        )}
    </div>
  );
};

export interface CountryFilterDropdownProps {
  value: string;
  onChange: (value: string) => void;
}

export const CountryFilterDropdown: React.FC<CountryFilterDropdownProps> = ({ value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);

  const filtered = useMemo(() => {
    if (!value.trim()) return COMMON_COUNTRIES;
    const q = value.toLowerCase().trim();
    return COMMON_COUNTRIES.filter(c => c.toLowerCase().includes(q));
  }, [value]);

  return (
    <div className="relative w-full overflow-visible">
      <div className="relative flex items-center">
        <input autoComplete="off" data-1p-ignore="true" data-lpignore="true" 
          type="text" 
          maxLength={INPUT_LIMITS.FILTER_TERM}
          placeholder="Type origin country..."
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={e => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 pl-4 pr-10 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200"
        />
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="absolute right-1.5 w-8 h-8 rounded-lg text-zinc-400 hover:text-white transition-colors flex items-center justify-center cursor-pointer relative before:absolute before:inset-[-4px] before:content-['']"
        >
          <span className="material-symbols-outlined !text-[18px]">
            {isOpen ? 'arrow_drop_up' : 'arrow_drop_down'}
          </span>
        </button>
      </div>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-[1190]" onClick={() => setIsOpen(false)} />
          <div className="absolute left-0 right-0 top-full mt-1.5 bg-zinc-900 border border-zinc-700 rounded-xl max-h-56 overflow-y-auto z-[1200] scrollbar-thin p-1 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                onChange("None of these");
                setIsOpen(false);
              }}
              className={`w-full px-4 py-2.5 text-left text-sm font-medium transition-colors rounded-lg flex items-center justify-between cursor-pointer ${
                value === "None of these" 
                  ? 'bg-primary/10 text-primary font-semibold' 
                  : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
              }`}
            >
              <span>None of these</span>
              {value === "None of these" && (
                <span className="material-symbols-outlined text-primary !text-[16px]">check</span>
              )}
            </button>
            {filtered.length > 0 ? (
              filtered.map((country) => {
                const isSelected = value.toLowerCase().trim() === country.toLowerCase();
                return (
                  <button
                    type="button"
                    key={country}
                    onClick={() => {
                      onChange(country);
                      setIsOpen(false);
                    }}
                    className={`w-full px-4 py-2.5 text-left text-sm font-medium transition-colors rounded-lg flex items-center justify-between cursor-pointer ${
                      isSelected 
                        ? 'bg-primary/10 text-primary font-semibold' 
                        : 'text-zinc-300 hover:text-white hover:bg-zinc-800'
                    }`}
                  >
                    <span>{country}</span>
                    {isSelected && (
                      <span className="material-symbols-outlined text-primary !text-[16px]">check</span>
                    )}
                  </button>
                );
              })
            ) : (
              <div className="px-4 py-2.5 text-xs text-zinc-500 font-mono italic break-words">
                Custom region "{value}" (press Proceed to submit)
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export function DisambiguationModal({ isOpen, query, candidates, onSelect, isLiveAISuggestions = false, showBack = false }: DisambiguationModalProps) {
  const [overrideInput, setOverrideInput] = useState('');
  if (!isOpen) return null;

  // ── STATE A: Cache Miss (0 candidates in cache) ───────────────────────────
  if (candidates.length === 0) {
    return (
      <ModalBackdrop onClick={() => onSelect('cancel')} className="z-[1100]">
        <ModalContainer className="overflow-visible relative z-[1150]">
          <form 
            onSubmit={(e) => { 
              e.preventDefault(); 
              if (overrideInput.trim()) {
                onSelect(`override::${overrideInput.trim()}`);
              } else {
                onSelect('synthesis');
              }
            }} 
            className="flex flex-col w-full" 
            onClick={e => e.stopPropagation()}
          >
            <ModalHeader>
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">{isLiveAISuggestions ? 'public' : 'psychology'}</span>
                <h3 className={MODAL_TITLE_CLASS}>
                  {isLiveAISuggestions ? 'Validate Origin' : 'Disambiguation'}
                </h3>
              </div>
              <ModalCloseButton onClick={() => onSelect('cancel')} />
            </ModalHeader>

          <ModalBody className="overflow-visible flex flex-col gap-4">
            <p className="text-sm font-light text-zinc-400 leading-relaxed">
              {isLiveAISuggestions 
                ? <>We couldn't pinpoint an exact region for <span className="text-primary font-semibold">"{query}"</span>.</>
                : <>No cached records found for <span className="text-primary font-semibold">"{query}"</span>. This artist may be new to the platform, or multiple acts share this name.</>}
            </p>

            {isLiveAISuggestions && (
              <div className="flex flex-col gap-2 pt-1 overflow-visible">
                <CountryFilterDropdown value={overrideInput} onChange={setOverrideInput} />
              </div>
            )}
          </ModalBody>

          <ModalFooter>
            {showBack ? (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => onSelect('back')}
                className="!px-4"
              >
                Back
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => onSelect('cancel')}
                className="!px-4"
              >
                Cancel
              </Button>
            )}
            {(!isLiveAISuggestions || overrideInput.trim()) && (
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="whitespace-nowrap"
              >
                {isLiveAISuggestions 
                  ? 'Confirm Origin'
                  : (overrideInput.trim() ? 'Confirm' : 'Search Anyway')}
              </Button>
            )}
          </ModalFooter>
        </form>
      </ModalContainer>
    </ModalBackdrop>
    );
  }

  // ── STATE B: Single Candidate — "Look What I Found" ──────────────────────
  // Cache returned 1 record. User confirms cached candidate card or requests live AI search.
  if (candidates.length === 1) {
    const cand = candidates[0];
    return (
      <ModalBackdrop onClick={() => onSelect('cancel')} className="z-[1100]">
        <ModalContainer className="overflow-visible relative z-[1150]">
          <form 
            onSubmit={(e) => { 
              e.preventDefault(); 
              if (overrideInput.trim()) {
                onSelect(`override::${overrideInput.trim()}`);
              } else {
                onSelect('synthesis');
              }
            }}
            className="flex flex-col w-full" onClick={e => e.stopPropagation()}
          >
            <ModalHeader>
              <div className="flex items-center gap-2 min-w-0">
                <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">{isLiveAISuggestions ? 'public' : 'travel_explore'}</span>
                <h3 className={MODAL_TITLE_CLASS}>
                  {isLiveAISuggestions ? 'Validate Origin' : 'Look What I Found'}
                </h3>
              </div>
              <ModalCloseButton onClick={() => onSelect('cancel')} />
            </ModalHeader>

          <ModalBody className="flex flex-col gap-4 overflow-visible">
            <p className="text-sm font-light text-zinc-400 leading-relaxed">
              {isLiveAISuggestions
                ? <>We found a match for <span className="text-primary font-semibold">"{query}"</span>. Is this the artist you mean?</>
                : <>We found this in our index for <span className="text-primary font-semibold">"{query}"</span>. Is this the artist you're looking for?</>}
            </p>

            {/* Single candidate card — clicking accepts cached candidate */}
            <button
              type="button"
              onClick={() => onSelect(cand.id)}
              className="w-full text-left p-4 bg-zinc-900/50 hover:bg-zinc-800 border border-zinc-700 hover:border-primary/50 transition-all duration-200 flex items-center gap-4 group rounded-xl cursor-pointer"
            >
              <span className="material-symbols-outlined text-zinc-600 group-hover:text-primary group-hover:scale-110 transition-all text-2xl flex-shrink-0">check_circle</span>
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-white group-hover:text-primary font-medium transition-colors text-base truncate">
                  {cand.label || cand.id}
                </span>
                {(cand.genre || cand.origin) && (
                  <div className="flex flex-wrap gap-x-2 text-[10px] text-zinc-400 group-hover:text-zinc-300 transition-colors uppercase tracking-wider font-semibold">
                    {cand.origin && <span>{cand.origin}</span>}
                    {cand.origin && cand.genre && <span>•</span>}
                    {cand.genre && <span>{cand.genre}</span>}
                  </div>
                )}
              </div>
              <span className="material-symbols-outlined text-primary transition-transform group-hover:translate-x-1 text-[16px] ml-auto flex-shrink-0">
                arrow_forward_ios
              </span>
            </button>

            {isLiveAISuggestions && (
              <div className="flex flex-col gap-2 pt-1 overflow-visible">
                <CountryFilterDropdown value={overrideInput} onChange={setOverrideInput} />
              </div>
            )}
          </ModalBody>
          
          <ModalFooter>
            {showBack ? (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => onSelect('back')}
                className="!px-4"
              >
                Back
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => onSelect('cancel')}
                className="!px-4"
              >
                Cancel
              </Button>
            )}
            {isLiveAISuggestions && !overrideInput.trim() ? (
              null // "None of these" is in the dropdown now
            ) : (
              <Button
                type="submit"
                variant={overrideInput.trim() ? 'primary' : 'secondary'}
                size="md"
                className="whitespace-nowrap"
              >
                {overrideInput.trim() ? (isLiveAISuggestions ? 'Confirm Origin' : 'Confirm') : 'None of these'}
              </Button>
            )}
          </ModalFooter>
        </form>
      </ModalContainer>
    </ModalBackdrop>
    );
  }

  // ── STATE C: Multiple Cached Candidates — "Which Did You Mean?" ───────────
  // Cache returned >1 records. User selects one or requests live AI search.
  return (
    <ModalBackdrop onClick={() => onSelect('cancel')} className="z-[1100]">
      <ModalContainer className="overflow-visible relative z-[1150]">
        <form 
          onSubmit={(e) => { 
            e.preventDefault(); 
            if (overrideInput.trim()) {
              onSelect(`override::${overrideInput.trim()}`);
            } else {
              onSelect('synthesis');
            }
          }}
          className="flex flex-col w-full" onClick={e => e.stopPropagation()}
        >
          <ModalHeader>
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">{isLiveAISuggestions ? 'public' : 'psychology'}</span>
              <h3 className={MODAL_TITLE_CLASS}>
                {isLiveAISuggestions ? 'Validate Origin' : 'Disambiguation'}
              </h3>
            </div>
            <ModalCloseButton onClick={() => onSelect('cancel')} />
          </ModalHeader>

          <ModalBody className="flex flex-col gap-4 overflow-visible">
            <p className="text-sm font-light text-zinc-400 leading-relaxed">
              {isLiveAISuggestions
                ? <>We found multiple artists matching <span className="text-primary font-semibold">"{query}"</span>. Pick the right artist to map your scene.</>
                : <>We found multiple distinct artists matching <span className="text-primary font-semibold">"{query}"</span>. Which one did you mean?</>}
            </p>

          <div className="flex flex-col gap-3 max-h-[240px] overflow-y-auto pr-1">
            {candidates.map((cand) => (
              <button
                type="button"
                key={cand.id}
                onClick={() => onSelect(cand.id)}
                className="w-full text-left p-4 bg-zinc-900/50 hover:bg-zinc-800 border border-zinc-700 hover:border-primary/50 transition-all duration-200 flex items-center gap-4 group rounded-xl cursor-pointer"
              >
                <span className="material-symbols-outlined text-zinc-600 group-hover:text-primary group-hover:scale-110 transition-all text-2xl flex-shrink-0">check_circle</span>
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="text-white group-hover:text-primary font-medium transition-colors text-base truncate">
                    {cand.label || cand.id}
                  </span>
                  {(cand.genre || cand.origin) && (
                    <div className="flex flex-wrap gap-x-2 text-[10px] text-zinc-400 group-hover:text-zinc-300 transition-colors uppercase tracking-wider font-semibold">
                      {cand.origin && <span>{cand.origin}</span>}
                      {cand.origin && cand.genre && <span>•</span>}
                      {cand.genre && <span>{cand.genre}</span>}
                    </div>
                  )}
                </div>
                <span className="material-symbols-outlined text-primary transition-transform group-hover:translate-x-1 text-[16px] ml-auto flex-shrink-0">
                  arrow_forward_ios
                </span>
              </button>
            ))}
          </div>

          {isLiveAISuggestions && (
            <div className="flex flex-col gap-2 pt-1 overflow-visible">
              <CountryFilterDropdown value={overrideInput} onChange={setOverrideInput} />
            </div>
          )}
          </ModalBody>

        <ModalFooter>
          {showBack ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => onSelect('back')}
              className="!px-4"
            >
              Back
            </Button>
          ) : (
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={() => onSelect('cancel')}
              className="!px-4"
            >
              Cancel
            </Button>
          )}
          {overrideInput.trim() && (
            <Button
              type="submit"
              variant="primary"
              size="md"
              className="whitespace-nowrap"
            >
              {isLiveAISuggestions ? 'Confirm Origin' : 'Confirm'}
            </Button>
          )}
          </ModalFooter>
        </form>
      </ModalContainer>
    </ModalBackdrop>
    );
};







// --- Filter Guidance Modal Component ---
import { DiscoveryFilters } from '../types';

export const FilterGuidanceModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onReRun: (filters: DiscoveryFilters) => void;
  initialFilters?: DiscoveryFilters;
  seedArtists: string[];
  errorMessage?: string;
}> = ({ isOpen, onClose, onReRun, initialFilters = {}, seedArtists, errorMessage }) => {
  const [filters, setFilters] = useState<DiscoveryFilters>(initialFilters);

  // Sync state if initialFilters changes
  React.useEffect(() => {
    if (isOpen) {
      setFilters(initialFilters || {});
    }
  }, [isOpen, initialFilters]);

  if (!isOpen) return null;

  const updateField = (field: keyof DiscoveryFilters, value: any) => {
    setFilters(prev => ({ ...prev, [field]: value }));
  };

  const handleApply = () => {
    onReRun(filters);
  };

  return (
    <ModalBackdrop className="z-[1200]" onClick={onClose}>
      <ModalContainer>
        <ModalHeader className="bg-red-950 border-red-900/50">
          <div className="flex items-center gap-2 min-w-0 text-red-400">
            <span className="material-symbols-outlined !text-[18px] shrink-0">error</span>
            <h3 className={`${MODAL_TITLE_CLASS} !text-red-400`}>No Connections Found</h3>
          </div>
          <ModalCloseButton
            onClick={onClose}
            className="text-red-400 hover:text-red-300 hover:bg-red-900/50"
          />
        </ModalHeader>

        <div className="flex-grow overflow-y-auto p-4 sm:p-5 space-y-5 max-h-[70vh]">
          <div className="text-sm text-zinc-300 leading-relaxed space-y-3">
            <p>
              No musical paths matched your current Anchors.
            </p>
            {errorMessage && (
              <p className="text-xs text-zinc-500 font-mono p-3 bg-zinc-900/80 rounded-xl border border-zinc-800">
                {errorMessage}
              </p>
            )}
            <p>
              Try widening the era range or loosening a filter to open up more connections.
            </p>
          </div>

          <div className="bg-zinc-900/40 p-4 border border-zinc-800/80 rounded-xl space-y-4">
            <div className="space-y-1.5">
              <span className="text-[10px] font-semibold text-zinc-500 uppercase tracking-widest block">
                Target Root Artists
              </span>
              <HairlineRow
                wrap
                dividerClassName="border-zinc-700"
                className="text-sm font-medium text-white"
                items={seedArtists.map((artist) => (
                  <span key={artist} title={artist}>
                    {artist}
                  </span>
                ))}
              />
            </div>

            <hr className="border-zinc-800" />

            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest block">Founded Era Range (Years)</label>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <input
                    type="number"
                    min={ERA_MIN_BOUND}
                    max={ERA_MAX_BOUND}
                    placeholder="Min Year"
                    value={filters.foundedAfter || ''}
                    onChange={(e) => updateField('foundedAfter', e.target.value ? parseInt(e.target.value) : undefined)}
                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
                <div className="space-y-1">
                  <input
                    type="number"
                    min={ERA_MIN_BOUND}
                    max={ERA_MAX_BOUND}
                    placeholder="Max Year"
                    value={filters.foundedBefore || ''}
                    onChange={(e) => updateField('foundedBefore', e.target.value ? parseInt(e.target.value) : undefined)}
                    className="w-full h-10 appearance-none rounded-xl border border-zinc-700 bg-zinc-950 py-2 px-4 text-sm text-white placeholder:text-zinc-500 focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none transition-all duration-200 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest block">Include Genres</label>
              <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                type="text"
                maxLength={INPUT_LIMITS.FILTER_LIST}
                placeholder="e.g. Hardcore Punk, Grunge"
                value={filters.includeGenres?.join(', ') || ''}
                onChange={(e) => updateField('includeGenres', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none transition-all"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest block">Include Origins</label>
              <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                type="text"
                maxLength={INPUT_LIMITS.FILTER_LIST}
                placeholder="e.g. Canada, UK"
                value={filters.includeOrigins?.join(', ') || ''}
                onChange={(e) => updateField('includeOrigins', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none transition-all"
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest block">Exclude Origins</label>
              <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                type="text"
                maxLength={INPUT_LIMITS.FILTER_LIST}
                placeholder="e.g. Australia"
                value={filters.excludeOrigins?.join(', ') || ''}
                onChange={(e) => updateField('excludeOrigins', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none transition-all"
              />
            </div>
            
            <div className="space-y-1.5">
              <label className="text-[10px] font-medium text-zinc-500 uppercase tracking-widest block">Anchor Labels</label>
              <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                type="text"
                maxLength={INPUT_LIMITS.FILTER_LIST}
                placeholder="e.g. Sub Pop, Dischord Records"
                value={filters.anchorLabels?.join(', ') || ''}
                onChange={(e) => updateField('anchorLabels', e.target.value.split(',').map(s => s.trim()).filter(Boolean))}
                className="w-full h-10 bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:ring-1 focus:ring-primary focus:outline-none transition-all"
              />
            </div>

          </div>
        </div>

        <ModalFooter>
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={onClose}
            className="!px-4"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="md"
            iconPosition="left"
            onClick={handleApply}
            className="whitespace-nowrap"
          >
            <span className="material-symbols-outlined !text-[16px]">refresh</span>
            <span>Try Again</span>
          </Button>
        </ModalFooter>
      </ModalContainer>
    </ModalBackdrop>
  );
};

export interface PreFlightSeed {
  id: string;
  query: string;
  sceneId?: string;
  originalSceneId?: string;
  sceneLabel?: string;
  predictedOrigin: string;
  genre?: string;
  isKnownCacheHit: boolean;
  /** V43.1: true only when the cached doc carries a locally renderable spiderweb (TOPOLOGY_HIT / USABLE_STALE). */
  isTopologyHit?: boolean;
  candidateId?: string;
  itunesArtistId?: number | null;
  rejectedItunesArtistIds?: number[];
  verificationError?: string | null;
  verificationErrorType?: 'rejected' | 'technical';
  isCorrected?: boolean;
  correctedQuery?: string;
  originalQuery?: string;
  isAmbiguous?: boolean;
  candidates?: DisambiguationCandidateStub[];
  selectedCandidateId?: string;
  /** True while background origin validation is running for uncached seeds inside ConsolidatedValidationModal */
  isVerifyingOrigin?: boolean;
}

export interface DisambiguationRadioProps {
  key?: React.Key;
  candidate: DisambiguationCandidateStub;
  parentArtistName?: string;
  isSelected: boolean;
  onSelect: () => void;
}

export const DisambiguationRadio: React.FC<DisambiguationRadioProps> = ({
  candidate,
  parentArtistName,
  isSelected,
  onSelect,
}) => {
  const isExactHomonym = Boolean(
    parentArtistName &&
      candidate.name.trim().toLowerCase() === parentArtistName.trim().toLowerCase()
  );
  const originGenreText = `${candidate.origin}${candidate.genre ? ` • ${candidate.genre}` : ''}`;

  return (
    <div
      onClick={onSelect}
      className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
        isSelected
          ? 'border-primary/70 bg-zinc-800/80'
          : 'border-zinc-800 bg-zinc-900/60 hover:border-zinc-700 hover:bg-zinc-800/50'
      }`}
    >
      <div className="pt-0.5 flex-shrink-0">
        <div
          className={`w-4 h-4 rounded-full border flex items-center justify-center transition-colors ${
            isSelected ? 'border-primary bg-primary' : 'border-zinc-600 bg-transparent'
          }`}
        >
          {isSelected && <div className="w-1.5 h-1.5 rounded-full bg-brand-black" />}
        </div>
      </div>
      <div className="flex flex-col flex-1 min-w-0">
        {isExactHomonym ? (
          <span className="text-sm font-medium text-white truncate">{originGenreText}</span>
        ) : (
          <>
            <span className="text-sm font-medium text-white truncate">{candidate.name}</span>
            <span className="text-xs font-medium text-zinc-300 truncate mt-0.5">
              {originGenreText}
            </span>
          </>
        )}
        {candidate.disambiguationSnippet && (
          <p className="text-xs text-zinc-400 font-normal mt-1 leading-relaxed">
            {candidate.disambiguationSnippet}
          </p>
        )}
      </div>
    </div>
  );
}

export interface ArtistVerificationCardProps {
  name: string;
  origin?: string;
  genre?: string;
  sceneLabels?: string[];
  showCacheHit?: boolean;
  isVerifyingOrigin?: boolean;
  originalQuery?: string;
  verificationError?: string | null;
  isEditing?: boolean;
  onNotThisArtist?: () => void;
  onRemove?: () => void;
  removeDisabled?: boolean;
  editorSlot?: React.ReactNode;
}

export const ArtistVerificationCard: React.FC<ArtistVerificationCardProps> = ({
  name,
  origin,
  genre,
  sceneLabels,
  showCacheHit = false,
  isVerifyingOrigin = false,
  originalQuery,
  verificationError,
  isEditing = false,
  onNotThisArtist,
  onRemove,
  removeDisabled = false,
  editorSlot,
}) => {
  const hasOrigin = Boolean(origin && origin.trim() !== '');
  const isErroredCard = !hasOrigin && !isEditing && !isVerifyingOrigin;
  return (
    <div data-testid="artist-verification-card" className={`flex flex-col gap-2 ${MODAL_RECEIPT_CARD_CLASS}`}>
      <div className="flex flex-col">
        {sceneLabels && sceneLabels.length > 0 && (
          <HairlineRow
            wrap
            data-testid="validation-scene-tags"
            dividerClassName="border-zinc-700/80"
            className="mb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
            items={sceneLabels.map((label) => (
              <span key={label} title={label}>
                {label}
              </span>
            ))}
          />
        )}
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-white font-medium text-base truncate min-w-0" title={name}>
              {name}
            </span>
            {showCacheHit && (
              <Pill tone="primary" variant="soft" size="xs" className="shrink-0">CACHE HIT</Pill>
            )}
          </div>
          {isEditing && (
            <Pill tone="primary" variant="outlined" size="sm" mono className="shrink-0">
              Editing
            </Pill>
          )}
        </div>

        {isVerifyingOrigin ? (
          <div className="flex items-center gap-1.5 mt-1.5 text-xs text-zinc-400 font-normal">
            <span className="material-symbols-outlined !text-[14px] animate-spin text-primary">progress_activity</span>
            <span>Looking up origin & genre...</span>
          </div>
        ) : !isEditing ? (
          <>
            <span data-testid="validation-origin-text" className="text-xs text-zinc-400 font-normal truncate mt-0.5">
              {origin || 'Unknown Origin'}{genre ? ` • ${genre}` : ''}
            </span>

            {originalQuery && (
              <span className="text-[10px] text-amber-500/80 font-medium truncate mt-0.5">
                Auto-corrected from "{originalQuery}"
              </span>
            )}

            {/* "Not this artist?" Escape Hatch (healthy verified cards keep existing position) */}
            {onNotThisArtist && !isErroredCard && (
              <div className="mt-2.5 pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                <button
                  type="button"
                  onClick={onNotThisArtist}
                  className="group text-xs text-zinc-400 hover:text-primary transition-colors inline-flex items-center gap-1.5 font-normal cursor-pointer"
                >
                  <span className="material-symbols-outlined !text-[14px] no-underline">help_outline</span>
                  <span className="underline decoration-zinc-700 group-hover:decoration-primary/60 underline-offset-4">Not this artist?</span>
                </button>
              </div>
            )}
          </>
        ) : (
          editorSlot
        )}
      </div>

      {isErroredCard && (
        <>
          <Callout tone="warning" density="compact" className="mt-1">
            <p data-testid="validation-card-error" className="leading-relaxed">
              {verificationError || "Couldn't verify this artist. Zcene only maps artists with an established catalog. Check the spelling or try another act."}
            </p>
          </Callout>
          {(onNotThisArtist || onRemove) && (
            <div className="mt-2.5 pt-2.5 border-t border-zinc-800/80 flex items-center justify-between gap-2">
              {onNotThisArtist ? (
                <button
                  type="button"
                  onClick={onNotThisArtist}
                  className="group text-xs text-zinc-400 hover:text-primary transition-colors inline-flex items-center gap-1.5 font-normal cursor-pointer"
                >
                  <span className="material-symbols-outlined !text-[14px] no-underline">help_outline</span>
                  <span className="underline decoration-zinc-700 group-hover:decoration-primary/60 underline-offset-4">Not this artist?</span>
                </button>
              ) : (
                <span />
              )}
              {onRemove && (
                <button
                  type="button"
                  data-testid="validation-remove-artist-btn"
                  disabled={removeDisabled}
                  onClick={onRemove}
                  className="h-8 pl-2.5 pr-3.5 gap-1.5 text-xs font-medium rounded-xl border border-red-500/50 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-[color,background-color,border-color,opacity,transform] touch-manipulation inline-flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 shrink-0 leading-none cursor-pointer"
                >
                  <span className="material-symbols-outlined !text-[14px]">close</span>
                  <span>Remove</span>
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export interface ConsolidatedValidationModalProps {
  isOpen: boolean;
  seeds: PreFlightSeed[];
  onConfirm: (updatedSeeds?: PreFlightSeed[], removedSeedKeys?: string[]) => void | Promise<void>;
  onCancel: () => void;
  curationSessionId?: string | null;
  isAdmin?: boolean;
  isAdminPreview?: boolean;
  expectedSpeed?: ExpectedCurationSpeed;
  onOpenTopUp?: (tierId?: TokenTopUpTierId) => void;
  uncachedScenesCount?: number;
  draftScenes?: ProjectScene[];
  uncuratedSceneIds?: string[];
  autoManagedBridgeIds?: string[];
  creditedPreFlightTokens?: 0 | 1;
}

export function ConsolidatedValidationModal({
  isOpen,
  seeds,
  onConfirm,
  onCancel,
  curationSessionId,
  isAdmin = false,
  isAdminPreview = false,
  expectedSpeed,
  onOpenTopUp,
  uncachedScenesCount,
  draftScenes,
  uncuratedSceneIds,
  autoManagedBridgeIds,
  creditedPreFlightTokens,
}: ConsolidatedValidationModalProps) {
  const [localSeeds, setLocalSeeds] = React.useState<PreFlightSeed[]>(seeds);
  const [editingKey, setEditingKey] = React.useState<string | null>(null);
  const [customOrigin, setCustomOrigin] = React.useState<string>('');
  const [customGenre, setCustomGenre] = React.useState<string>('');
  const [isVerifying, setIsVerifying] = React.useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = React.useState<boolean>(false);
  const [verificationError, setVerificationError] = React.useState<string | null>(null);
  const [needsTopUpForEscape, setNeedsTopUpForEscape] = React.useState<boolean>(false);
  const [removedSeedKeys, setRemovedSeedKeys] = React.useState<Set<string>>(() => new Set());
  const [isCancelGuardOpen, setIsCancelGuardOpen] = React.useState<boolean>(false);
  const bouncerErrorRef = React.useRef<HTMLDivElement | null>(null);

  const getDedupeKey = (s: PreFlightSeed) => (s.id || s.query).trim().toLowerCase();

  // Reset modal-local removals and cancel guard only when the dialog opens/closes
  // so late-arriving parallel verification updates never wipe user removals.
  React.useEffect(() => {
    setRemovedSeedKeys(new Set());
    setIsCancelGuardOpen(false);
  }, [isOpen]);

  React.useEffect(() => {
    setLocalSeeds(seeds);
    setEditingKey(null);
    setVerificationError(null);
    setNeedsTopUpForEscape(false);
    setIsVerifying(false);
  }, [seeds]);

  React.useEffect(() => {
    if (verificationError && bouncerErrorRef.current && typeof bouncerErrorRef.current.scrollIntoView === 'function') {
      bouncerErrorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [verificationError]);

  const initialUniqueArtistCount = React.useMemo(() => {
    const keys = new Set<string>();
    for (const s of localSeeds) {
      keys.add(getDedupeKey(s));
    }
    return keys.size;
  }, [localSeeds]);

  const reconciledDraft = React.useMemo(() => {
    if (!draftScenes || draftScenes.length === 0 || removedSeedKeys.size === 0) return null;
    const effectiveUncuratedIds =
      Array.isArray(uncuratedSceneIds) && uncuratedSceneIds.length > 0
        ? uncuratedSceneIds
        : draftScenes.map((sc, idx) => sc.sceneId || sc.id || `scene-${idx + 1}`);
    return recomputePreFlightDraftAfterSeedRemoval({
      allTargetScenes: draftScenes,
      uncuratedSceneIds: effectiveUncuratedIds,
      removedSeedKeys,
      autoManagedBridgeIds: autoManagedBridgeIds || [],
      preFlightSeeds: localSeeds,
    });
  }, [draftScenes, uncuratedSceneIds, removedSeedKeys, autoManagedBridgeIds, localSeeds]);

  const visibleSeeds = React.useMemo(() => {
    if (removedSeedKeys.size === 0) return localSeeds;
    if (reconciledDraft) return reconciledDraft.survivingSeeds;
    return localSeeds.filter((s) => !removedSeedKeys.has(getDedupeKey(s)));
  }, [localSeeds, removedSeedKeys, reconciledDraft]);

  const isSeedErrored = (seed: PreFlightSeed): boolean => {
    if (seed.isVerifyingOrigin) return false;
    if (seed.verificationError) return true;
    if (seed.isAmbiguous) return false;
    return !seed.predictedOrigin || seed.predictedOrigin.trim() === '' || seed.predictedOrigin === 'Unknown Origin';
  };

  const isSeedVerified = (seed: PreFlightSeed): boolean => {
    if (seed.isVerifyingOrigin || isSeedErrored(seed)) return false;
    if (seed.isAmbiguous) return Boolean(seed.selectedCandidateId);
    return true;
  };

  const hasVerifyingSeeds = visibleSeeds.some((seed) => seed.isVerifyingOrigin);
  const hasInvalidSeeds = visibleSeeds.some((seed) => {
    if (seed.isVerifyingOrigin || seed.verificationError) return true;
    if (seed.isAmbiguous) return !seed.selectedCandidateId;
    return !seed.predictedOrigin || seed.predictedOrigin.trim() === '' || seed.predictedOrigin === 'Unknown Origin';
  });
  const hasAtLeastOneVerified = visibleSeeds.some(isSeedVerified);
  const hasAtLeastOneUnremovedError = visibleSeeds.some(isSeedErrored);
  const effectiveCreditedTokens: 0 | 1 = isAdmin ? 0 : (creditedPreFlightTokens ?? 0);
  const shouldGuardCancel =
    !isAdmin &&
    effectiveCreditedTokens === 1 &&
    !hasVerifyingSeeds &&
    hasAtLeastOneVerified &&
    hasAtLeastOneUnremovedError;

  // Auto-clear inline Cancel Credit Guard whenever conditions no longer warrant it
  React.useEffect(() => {
    if (!shouldGuardCancel && isCancelGuardOpen) {
      setIsCancelGuardOpen(false);
    }
  }, [shouldGuardCancel, isCancelGuardOpen]);

  const handleCancelEdit = React.useCallback(() => {
    setEditingKey(null);
    setVerificationError(null);
    setNeedsTopUpForEscape(false);
  }, []);

  const handleRequestCancel = React.useCallback(() => {
    if (isSubmitting) return;
    if (shouldGuardCancel) {
      setIsCancelGuardOpen(true);
      return;
    }
    onCancel();
  }, [isSubmitting, shouldGuardCancel, onCancel]);

  // Route Escape through the exact same guarded cancel handler as Cancel, X, and backdrop click
  React.useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || isSubmitting) return;
      e.preventDefault();
      if (editingKey) {
        handleCancelEdit();
        return;
      }
      if (isCancelGuardOpen) {
        setIsCancelGuardOpen(false);
        return;
      }
      handleRequestCancel();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isSubmitting, editingKey, isCancelGuardOpen, handleCancelEdit, handleRequestCancel]);

  if (!isOpen) return null;

  const triggerTopUp = (tierId?: TokenTopUpTierId) => {
    if (onOpenTopUp) {
      onOpenTopUp(tierId);
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-topup-modal', { detail: { tierId } }));
    }
  };

  const handleRemoveSeed = (dedupeKey: string) => {
    setRemovedSeedKeys((prev) => {
      const next = new Set(prev);
      next.add(dedupeKey);
      return next;
    });
    if (editingKey === dedupeKey) {
      handleCancelEdit();
    }
    setIsCancelGuardOpen(false);
  };

  const handleRestoreRemoved = () => {
    setRemovedSeedKeys(new Set());
    setIsCancelGuardOpen(false);
  };

  const handleSelectCandidate = (seed: PreFlightSeed, candidate: DisambiguationCandidateStub) => {
    const targetDedupeKey = getDedupeKey(seed);
    setLocalSeeds(prev => prev.map(s => {
      if (getDedupeKey(s) === targetDedupeKey) {
        return {
          ...s,
          selectedCandidateId: candidate.id,
          candidateId: candidate.id,
          predictedOrigin: candidate.origin,
          genre: candidate.genre,
          sceneId: s.sceneId,
          sceneLabel: s.sceneLabel,
        };
      }
      return s;
    }));
  };

  const handleStartEdit = (seed: PreFlightSeed) => {
    setEditingKey(getDedupeKey(seed));
    setCustomOrigin('');
    setCustomGenre('');
    setVerificationError(null);
    setNeedsTopUpForEscape(false);
  };

  const handleSaveEdit = async (seed: PreFlightSeed) => {
    if (!customOrigin.trim() || isVerifying) return;
    setIsVerifying(true);
    setVerificationError(null);
    setNeedsTopUpForEscape(false);

    const targetDedupeKey = getDedupeKey(seed);
    const nextRejectedIds = Array.from(
      new Set<number>([
        ...(Array.isArray(seed.rejectedItunesArtistIds) ? seed.rejectedItunesArtistIds : []),
        ...(typeof seed.itunesArtistId === 'number' && seed.itunesArtistId > 0 ? [seed.itunesArtistId] : []),
        ...((Array.isArray(seed.candidates) ? seed.candidates : [])
          .map((c) => Number(c?.itunesArtistId))
          .filter((id) => Number.isFinite(id) && id > 0)),
      ])
    );

    if (nextRejectedIds.length > 0) {
      setLocalSeeds((prev) =>
        prev.map((s) =>
          getDedupeKey(s) === targetDedupeKey
            ? { ...s, rejectedItunesArtistIds: nextRejectedIds }
            : s
        )
      );
    }

    try {
      const validateCallable = httpsCallable(functions, 'validateSeedOriginCallable');
      const seedQuery = seed.correctedQuery || seed.query;

      const response = await validateCallable({
        seed: seedQuery,
        originHint: customOrigin.trim(),
        genreHint: customGenre.trim() || undefined,
        ...(nextRejectedIds.length > 0
          ? {
              rejectedItunesArtistIds: nextRejectedIds,
              ...(seed.predictedOrigin ? { rejectedOrigin: seed.predictedOrigin } : {}),
            }
          : {}),
        ...(curationSessionId ? { curationSessionId, mode: 'escape_hatch' } : {}),
      });

      const data = response.data as any;

      if (data && data.isValid) {
        setLocalSeeds(prev => prev.map(s => {
          if (getDedupeKey(s) === targetDedupeKey) {
            const hasCollision = !!(data.hasCollision && Array.isArray(data.candidates) && data.candidates.length > 1);
            const hasNameChange = Boolean(
              data.id && data.id.trim().toLowerCase() !== seedQuery.trim().toLowerCase()
            );
            const canonicalCaseName =
              data.id && data.id.trim() && data.id.trim() !== seedQuery
                ? data.id.trim()
                : s.query;
            const resolvedItunesId =
              Number(data.itunesArtistId) ||
              Number(data.candidates?.[0]?.itunesArtistId) ||
              null;
            return {
              ...s,
              query: !hasNameChange && canonicalCaseName ? canonicalCaseName : s.query,
              predictedOrigin: data.origin || customOrigin.trim(),
              genre: data.genre || customGenre.trim() || '',
              isKnownCacheHit: false, // force fresh pipeline routing
              isTopologyHit: false,
              isAmbiguous: hasCollision,
              candidates: hasCollision ? [...data.candidates] : undefined,
              selectedCandidateId: hasCollision ? data.candidates[0].id : undefined,
              candidateId: data.candidates && data.candidates.length === 1 ? data.candidates[0].id : undefined,
              itunesArtistId: resolvedItunesId,
              rejectedItunesArtistIds: nextRejectedIds,
              verificationError: null,
              verificationErrorType: undefined,
              isCorrected: true,
              correctedQuery: hasNameChange ? data.id.trim() : s.correctedQuery,
              originalQuery: hasNameChange ? (s.originalQuery || s.query) : s.originalQuery,
              sceneId: s.sceneId,
              sceneLabel: s.sceneLabel,
            };
          }
          return s;
        }));
        setEditingKey(null);
        setVerificationError(null);
        setNeedsTopUpForEscape(false);
        setIsCancelGuardOpen(false);
      } else {
        setVerificationError("No matching artist found. Try a broader region or genre.");
      }
    } catch (err: any) {
      console.warn("[ConsolidatedValidationModal] Re-query bouncer rejected:", err);
      const errCode = String(err?.code || '').toLowerCase();
      const isTechnicalError =
        errCode.includes('unavailable') ||
        errCode.includes('internal') ||
        errCode.includes('deadline-exceeded');
      const rawMsg = typeof err?.message === 'string' ? err.message.replace(/^FirebaseError:\s*/i, '').trim() : '';
      const hasSpecificTechnicalCopy =
        rawMsg.length > 18 && !/^(unavailable|internal|deadline[\s_-]?exceeded)$/i.test(rawMsg);

      if (err?.message?.includes('INSUFFICIENT_TOKENS') || err?.code === 'functions/failed-precondition') {
        setNeedsTopUpForEscape(true);
        setVerificationError("1 Token needed for another lookup.");
      } else if (isTechnicalError) {
        setVerificationError(
          hasSpecificTechnicalCopy
            ? rawMsg.replace(/\u2014/g, ', ')
            : "Catalog verification is temporarily busy. Please try again in a moment."
        );
      } else {
        const isCatalogCopy =
          rawMsg.includes("Still couldn't verify") ||
          rawMsg.includes("Couldn't verify") ||
          rawMsg.includes('digital catalog') ||
          rawMsg.includes('digital music catalog');
        setVerificationError(
          isCatalogCopy
            ? rawMsg.replace(/\u2014/g, ', ')
            : "No matching artist found. Try a broader region or genre."
        );
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const resolveSeedHeaderDisplayName = (seed: PreFlightSeed): string => {
    if (seed.isCorrected && seed.correctedQuery) return seed.correctedQuery;
    const selectedCandName = seed.candidates?.find(c => c.id === seed.selectedCandidateId)?.name?.trim();
    if (selectedCandName && selectedCandName.toLowerCase() === seed.query.trim().toLowerCase()) {
      return selectedCandName;
    }
    const firstCandName = seed.candidates?.[0]?.name?.trim();
    if (firstCandName && firstCandName.toLowerCase() === seed.query.trim().toLowerCase()) {
      return firstCandName;
    }
    return seed.query;
  };

  const renderEscapeHatchEditor = (seed: PreFlightSeed, _isAmbiguousCard = false) => {
    const safeKey = getDedupeKey(seed).replace(/[^a-zA-Z0-9_-]/g, '-');
    const originInputId = `escape-hatch-origin-${safeKey}`;
    const genreInputId = `escape-hatch-genre-${safeKey}`;
    return (
      <div
        data-testid="escape-hatch-editor"
        className="mt-3 pt-3 border-t border-zinc-800/80 flex flex-col gap-3.5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <EscapeHatchCombobox
            id={originInputId}
            label="Origin / Country (required)"
            value={customOrigin}
            onChange={setCustomOrigin}
            placeholder="e.g. United Kingdom"
            disabled={isVerifying}
            autoFocus
            mode="origin"
            testIdPrefix="escape-hatch-origin"
          />
          <EscapeHatchCombobox
            id={genreInputId}
            label="Genre (optional)"
            value={customGenre}
            onChange={setCustomGenre}
            placeholder="e.g. Post-Punk"
            disabled={isVerifying}
            mode="genre"
            testIdPrefix="escape-hatch-genre"
          />
        </div>

        {verificationError && (
          <Callout
            ref={bouncerErrorRef}
            tone="warning"
            density="compact"
            data-testid="bouncer-error"
            action={
              needsTopUpForEscape ? (
                <button
                  type="button"
                  onClick={() => triggerTopUp('gbp_5')}
                  className="h-7 px-2.5 inline-flex items-center justify-center text-[11px] font-medium bg-white text-brand-black rounded-xl hover:opacity-90 whitespace-nowrap cursor-pointer"
                >
                  Top Up
                </button>
              ) : undefined
            }
          >
            <span className="font-medium">{verificationError}</span>
          </Callout>
        )}

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-zinc-500 font-mono">
            {!isAdmin && curationSessionId ? '1-Token lookup' : ''}
          </span>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isVerifying}
              onClick={handleCancelEdit}
              className="!px-3"
            >
              Back
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={!customOrigin.trim() || isVerifying}
              onClick={() => handleSaveEdit(seed)}
            >
              {isVerifying ? (
                <>
                  <span className="material-symbols-outlined !text-[12px] animate-spin">progress_activity</span>
                  <span>Verifying...</span>
                </>
              ) : (
                <span>Apply</span>
              )}
            </Button>
          </div>
        </div>
      </div>
    );
  };

  const canRemoveErroredArtists = initialUniqueArtistCount > 1;
  const hasUncachedReplacement = visibleSeeds.some(s => s.isCorrected && !s.isTopologyHit);
  const reconciledBaseSpeed: ExpectedCurationSpeed | undefined = reconciledDraft
    ? (
        reconciledDraft.uncachedScenesCount >= 1 || hasUncachedReplacement
          ? 'deep'
          : reconciledDraft.scenes.length >= 2
            ? 'partial'
            : visibleSeeds.length > 0 && visibleSeeds.every(s => s.isTopologyHit)
              ? 'instant'
              : 'deep'
      )
    : undefined;
  const baseSpeed: ExpectedCurationSpeed =
    reconciledBaseSpeed ||
    expectedSpeed ||
    (visibleSeeds.length >= 2 ? 'deep' : visibleSeeds.every(s => s.isTopologyHit) ? 'instant' : 'deep');

  // Track single-root scenes flipped from cached Topology Hit to uncached via Escape Hatch
  let escapeHatchUncachedDelta = 0;
  if (typeof uncachedScenesCount === 'number' && !reconciledDraft) {
    const propByScene = new Map<string, PreFlightSeed[]>();
    for (const s of seeds) {
      if (!s.sceneId) continue;
      const list = propByScene.get(s.sceneId) || [];
      list.push(s);
      propByScene.set(s.sceneId, list);
    }
    const localByScene = new Map<string, PreFlightSeed[]>();
    for (const s of visibleSeeds) {
      if (!s.sceneId) continue;
      const list = localByScene.get(s.sceneId) || [];
      list.push(s);
      localByScene.set(s.sceneId, list);
    }
    for (const [sceneId, propList] of propByScene.entries()) {
      const localList = localByScene.get(sceneId) || [];
      if (propList.length === 1 && localList.length === 1 && propList[0].isTopologyHit && !localList[0].isTopologyHit) {
        escapeHatchUncachedDelta++;
      }
    }
  }
  const effectiveUncachedScenesCount = reconciledDraft
    ? reconciledDraft.uncachedScenesCount
    : typeof uncachedScenesCount === 'number'
      ? uncachedScenesCount + escapeHatchUncachedDelta
      : undefined;

  const effectiveSpeed: ExpectedCurationSpeed =
    hasUncachedReplacement || (typeof effectiveUncachedScenesCount === 'number' && effectiveUncachedScenesCount >= 1)
      ? 'deep'
      : baseSpeed;

  const hasZeroRemaining =
    visibleSeeds.length === 0 ||
    (reconciledDraft !== null && reconciledDraft.uncuratedScenes.length === 0);

  const isConfirmDisabled = hasZeroRemaining || hasInvalidSeeds || hasVerifyingSeeds || !!editingKey || isVerifying || isSubmitting;

  const distinctSceneIds = Array.from(new Set(visibleSeeds.map(s => s.sceneId).filter(Boolean)));
  const hasMultipleScenes = distinctSceneIds.length > 1;

  const deduplicatedGroups: Array<{
    dedupeKey: string;
    seed: PreFlightSeed;
    sceneLabels: string[];
  }> = [];
  const groupByKey = new Map<string, { dedupeKey: string; seed: PreFlightSeed; sceneLabels: string[] }>();
  for (const seed of visibleSeeds) {
    const dedupeKey = getDedupeKey(seed);
    let group = groupByKey.get(dedupeKey);
    if (!group) {
      group = { dedupeKey, seed, sceneLabels: [] };
      groupByKey.set(dedupeKey, group);
      deduplicatedGroups.push(group);
    }
    const cleanSceneLabel = seed.sceneLabel?.trim();
    if (cleanSceneLabel && !group.sceneLabels.includes(cleanSceneLabel)) {
      group.sceneLabels.push(cleanSceneLabel);
    }
  }

  const verifiedSceneIds = new Set<string>();
  visibleSeeds.forEach((s) => {
    if (isSeedVerified(s)) {
      verifiedSceneIds.add(s.sceneId || 'scene-1');
    }
  });
  const verifiedSceneNoun = verifiedSceneIds.size <= 1 ? 'scene' : 'scenes';

  const buildScopeUpdateCopy = (): string => {
    if (reconciledDraft) {
      const count = reconciledDraft.uncuratedScenes.length;
      const singleSceneNote = count === 1 && reconciledDraft.initialUncuratedSceneCount > 1;
      const bridgeRemovedNote = reconciledDraft.droppedBridgeCount > 0;
      const singleSceneOnlySeedCount =
        count === 1 ? reconciledDraft.survivingSeeds.length : 0;

      const scopeDetails: string[] = [];
      if (singleSceneNote) scopeDetails.push('single-scene Zcene');
      if (bridgeRemovedNote) scopeDetails.push('Bridge Scene removed');
      if (!singleSceneNote && count === 1 && singleSceneOnlySeedCount === 1) {
        scopeDetails.push('1 root');
      }
      const detailSuffix = scopeDetails.length > 0 ? ` (${scopeDetails.join(', ')})` : '';
      const scenePhrase = `Proceeding with ${count} ${count === 1 ? 'scene' : 'scenes'}${detailSuffix}`;

      if (isAdmin) {
        return `${scenePhrase} · Admin Bypass (0T)`;
      }
      const total = reconciledDraft.totalTokenCost;
      if (effectiveCreditedTokens === 1) {
        const remaining = Math.max(0, total - 1);
        return `${scenePhrase} · ${total}T total (${remaining}T remaining after 1T credit)`;
      }
      return `${scenePhrase} · ${total}T total`;
    }

    const fallbackCount = deduplicatedGroups.length;
    const basePhrase = `Proceeding with ${fallbackCount} ${fallbackCount === 1 ? 'artist' : 'artists'}`;
    if (isAdmin) {
      return `${basePhrase} · Admin Bypass (0T)`;
    }
    return effectiveCreditedTokens === 1
      ? `${basePhrase} · 1T credit kept`
      : basePhrase;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isConfirmDisabled) return;
    unlockAudioContext();
    setIsSubmitting(true);
    try {
      const seedsToSubmit = reconciledDraft ? reconciledDraft.survivingSeeds : visibleSeeds;
      await Promise.resolve(onConfirm(seedsToSubmit, Array.from(removedSeedKeys)));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalBackdrop onClick={handleRequestCancel} className="z-[1100]">
      <ModalContainer data-testid="validation-modal" className="relative z-[1150] max-h-[85vh] flex flex-col overflow-hidden">
        <form onSubmit={handleSubmit} className="flex flex-col w-full flex-1 min-h-0 overflow-hidden" onClick={e => e.stopPropagation()}>
          <ModalHeader className="flex-shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">checklist</span>
              <h3 className={MODAL_TITLE_CLASS}>Confirm Your Artists</h3>
            </div>
            <ModalCloseButton disabled={isSubmitting} onClick={handleRequestCancel} />
          </ModalHeader>
          <ModalBody className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto text-sm text-zinc-400">
            {hasVerifyingSeeds && (
              <p className="text-sm font-light text-zinc-400 leading-relaxed flex-shrink-0">
                Checking artist origins...
              </p>
            )}
            {hasZeroRemaining ? (
              <div
                data-testid="validation-empty-removed-notice"
                className="bg-zinc-950/80 border border-zinc-800 rounded-xl p-4 text-center space-y-3"
              >
                <p className="text-xs text-zinc-300 leading-relaxed">
                  No artists remaining. Restore removed artists or cancel to adjust your scenes in ROOTS.
                </p>
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="validation-restore-removed-btn"
                    onClick={handleRestoreRemoved}
                  >
                    Restore Artists
                  </Button>
                </div>
              </div>
            ) : (
            <div className="flex flex-col gap-3.5">
              {deduplicatedGroups.map(({ dedupeKey, seed, sceneLabels }) => {
                const isAmbiguous = !!(seed.isAmbiguous && seed.candidates && seed.candidates.length > 1);
                const isEditing = editingKey === dedupeKey;
                const displaySceneLabels = hasMultipleScenes ? sceneLabels : undefined;
                const showRemoveButton = canRemoveErroredArtists && isSeedErrored(seed);

                if (isAmbiguous) {
                  const headerDisplayName = resolveSeedHeaderDisplayName(seed);
                  return (
                    <div key={dedupeKey} className={`flex flex-col gap-2.5 ${MODAL_RECEIPT_CARD_CLASS}`}>
                      <div className="flex flex-col">
                        {displaySceneLabels && displaySceneLabels.length > 0 && (
                          <HairlineRow
                            wrap
                            data-testid="validation-scene-tags"
                            dividerClassName="border-zinc-700/80"
                            className="mb-1 text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400"
                            items={displaySceneLabels.map((label) => (
                              <span key={label} title={label}>
                                {label}
                              </span>
                            ))}
                          />
                        )}
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-white font-medium text-base truncate min-w-0">
                            {headerDisplayName}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isEditing && (
                              <Pill tone="primary" variant="outlined" size="sm" mono>
                                Editing
                              </Pill>
                            )}
                            <Pill tone="warning" variant="outlined" size="sm">
                              COLLISION DETECTED
                            </Pill>
                          </div>
                        </div>
                        {seed.isCorrected && seed.originalQuery && (
                          <span className="text-[10px] text-amber-500/80 font-medium truncate mt-0.5">
                            Auto-corrected from "{seed.originalQuery}"
                          </span>
                        )}
                      </div>
                      {!isEditing ? (
                        <>
                          <p className="text-xs text-zinc-400 font-normal">
                            More than one artist uses this name. Pick the right one:
                          </p>
                          <div className="flex flex-col gap-2">
                            {seed.candidates!.map(candidate => (
                              <DisambiguationRadio
                                key={candidate.id}
                                candidate={candidate}
                                parentArtistName={headerDisplayName}
                                isSelected={seed.selectedCandidateId === candidate.id}
                                onSelect={() => handleSelectCandidate(seed, candidate)}
                              />
                            ))}
                          </div>
                          <div className="mt-0.5 pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(seed)}
                              className="group text-xs text-zinc-400 hover:text-primary transition-colors inline-flex items-center gap-1.5 font-normal cursor-pointer"
                            >
                              <span className="material-symbols-outlined !text-[14px] no-underline">help_outline</span>
                              <span className="underline decoration-zinc-700 group-hover:decoration-primary/60 underline-offset-4">Not listed? Specify another origin</span>
                            </button>
                          </div>
                        </>
                      ) : (
                        renderEscapeHatchEditor(seed, true)
                      )}
                    </div>
                  );
                }

                return (
                  <ArtistVerificationCard
                    key={dedupeKey}
                    name={seed.isCorrected && seed.correctedQuery ? seed.correctedQuery : seed.query}
                    origin={seed.predictedOrigin}
                    genre={seed.genre}
                    sceneLabels={displaySceneLabels}
                    showCacheHit={Boolean(isAdmin && !isAdminPreview && seed.isKnownCacheHit)}
                    isVerifyingOrigin={Boolean(seed.isVerifyingOrigin)}
                    originalQuery={seed.isCorrected && seed.originalQuery ? seed.originalQuery : undefined}
                    verificationError={seed.verificationError}
                    isEditing={isEditing}
                    onNotThisArtist={() => handleStartEdit(seed)}
                    onRemove={showRemoveButton ? () => handleRemoveSeed(dedupeKey) : undefined}
                    removeDisabled={isSubmitting}
                    editorSlot={renderEscapeHatchEditor(seed, false)}
                  />
                );
              })}
            </div>
            )}
          </ModalBody>
          {removedSeedKeys.size > 0 && !hasZeroRemaining && (
            <Callout
              tone="info"
              flush
              density="compact"
              data-testid="validation-scope-update-banner"
              className="flex-shrink-0"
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
                  data-testid="validation-restore-removed-btn"
                  onClick={handleRestoreRemoved}
                  className="!h-7 !px-2.5 text-zinc-200 hover:text-white shrink-0"
                >
                  Undo
                </Button>
              }
            >
              <span className="leading-snug">{buildScopeUpdateCopy()}</span>
            </Callout>
          )}
          {!hasVerifyingSeeds && !hasZeroRemaining && (
            <div
              data-testid="curation-time-estimate"
              className="px-4 sm:px-5 py-2.5 bg-zinc-950/60 border-t border-zinc-800/80 flex items-center gap-2 text-xs text-zinc-400 flex-shrink-0"
            >
              <span className="material-symbols-outlined text-primary !text-[16px] flex-shrink-0">
                {effectiveUncachedScenesCount && effectiveUncachedScenesCount >= 1
                  ? 'hourglass_top'
                  : effectiveSpeed === 'instant'
                    ? 'bolt'
                    : effectiveSpeed === 'partial'
                      ? 'schedule'
                      : 'hourglass_top'}
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span>Estimated time:</span>
                <span className="text-zinc-200 font-medium">
                  {effectiveUncachedScenesCount && effectiveUncachedScenesCount >= 2
                    ? `~${effectiveUncachedScenesCount * 3}–${effectiveUncachedScenesCount * 5} minutes (${effectiveUncachedScenesCount} scenes queued, safe to leave tab)`
                    : (
                      <>
                        {effectiveSpeed === 'instant' && 'Ready in a few seconds'}
                        {effectiveSpeed === 'partial' && '~1–2 minutes'}
                        {effectiveSpeed === 'deep' && '~3–5 minutes'}
                      </>
                    )}
                </span>
              </div>
            </div>
          )}
          {isCancelGuardOpen ? (
            <Callout
              tone="warning"
              flush
              density="compact"
              data-testid="validation-cancel-guard-banner"
              className="flex-shrink-0"
            >
              <span className="leading-relaxed">
                Canceling now forfeits your 1T lookup credit. Remove unverified artists above to continue with your verified {verifiedSceneNoun} instead.
              </span>
            </Callout>
          ) : (
            !hasVerifyingSeeds &&
            hasAtLeastOneVerified &&
            hasAtLeastOneUnremovedError && (
              <Callout
                tone="info"
                flush
                density="compact"
                data-testid="validation-remove-guidance-banner"
                className="flex-shrink-0"
              >
                <span className="leading-snug">
                  {!isAdmin && effectiveCreditedTokens === 1
                    ? `Remove unverified artists above to continue with your verified ${verifiedSceneNoun} and keep your 1T lookup credit.`
                    : `Remove unverified artists above to continue with your verified ${verifiedSceneNoun}.`}
                </span>
              </Callout>
            )
          )}
          <ModalFooter className="flex-shrink-0">
            {isCancelGuardOpen ? (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  data-testid="validation-cancel-anyway-btn"
                  disabled={isSubmitting}
                  onClick={onCancel}
                  className="!px-4 text-zinc-300 hover:text-white"
                >
                  Cancel Anyway
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  data-testid="validation-keep-editing-btn"
                  disabled={isSubmitting}
                  onClick={() => setIsCancelGuardOpen(false)}
                >
                  Keep Editing
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  disabled={isSubmitting}
                  onClick={handleRequestCancel}
                  className="!px-4"
                >
                  Cancel
                </Button>
                <Button
                  data-testid="validation-confirm-button"
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isConfirmDisabled}
                  className={`whitespace-nowrap ${isConfirmDisabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                >
                  {isSubmitting ? (
                    <>
                      <span className="material-symbols-outlined !text-[15px] animate-spin">progress_activity</span>
                      <span>Generating...</span>
                    </>
                  ) : hasVerifyingSeeds ? (
                    <>
                      <span className="material-symbols-outlined !text-[15px] animate-spin">progress_activity</span>
                      <span>Verifying Artists...</span>
                    </>
                  ) : (
                    <span>Confirm & Generate</span>
                  )}
                </Button>
              </>
            )}
          </ModalFooter>
        </form>
      </ModalContainer>
    </ModalBackdrop>
  );
}

export interface CurationFailureModalProps {
  isOpen: boolean;
  inline?: boolean;
  isPartial?: boolean;
  message?: string | null;
  refundedTokens?: number | null;
  failedArtist?: string | null;
  preservedScenes?: string | null;
  onDismiss: () => void;
  onBackToDashboard?: () => void;
}

export const CurationFailureModal: React.FC<CurationFailureModalProps> = ({
  isOpen,
  inline = false,
  isPartial = false,
  message,
  refundedTokens = null,
  failedArtist = null,
  preservedScenes = null,
  onDismiss,
  onBackToDashboard,
}) => {
  if (!isOpen) return null;

  const baseMessage = typeof message === 'string' && message.trim()
    ? message.trim()
    : 'Something unexpected interrupted this Zcene before it could finish. Our team has been alerted so we can look into it.';

  const trimmedFailedArtist = typeof failedArtist === 'string' ? failedArtist.trim() : '';
  const trimmedPreservedScenes = typeof preservedScenes === 'string' ? preservedScenes.trim() : '';

  const trimmedMessage = trimmedFailedArtist
    ? baseMessage.replace(
        'enough real catalog history here to map this scene cleanly.',
        `enough real catalog history for ${trimmedFailedArtist} to map this scene cleanly.`
      )
    : baseMessage;

  const isZeroCostPartialOnly = Boolean(isPartial && refundedTokens === 0);

  const titleText = isPartial
    ? 'We Saved What Held Up'
    : "Couldn't Map This One";

  const refundHeading = isZeroCostPartialOnly
    ? 'No extra tokens charged'
    : isPartial
      ? 'Every token returned'
      : 'Tokens returned';

  const refundDetail = isZeroCostPartialOnly
    ? 'Your finished scenes are saved and ready to explore, and the bundled Bridge Scene was included at 0T.'
    : isPartial
      ? trimmedPreservedScenes
        ? `${trimmedPreservedScenes} is saved in your Crates on the house, and every token from this run is back in your balance.`
        : 'Your finished scenes are saved in your Crates on the house, and every token from this run is back in your balance.'
      : 'Every token from this run is back in your balance, and nothing half-baked was saved.';

  const primaryCtaLabel = isPartial ? 'Explore Zcene' : 'Got It';

  const modalContent = (
    <ModalContainer inline={inline} data-testid="curation-failure-modal">
      <ModalHeader className="shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-red-400 !text-[18px] shrink-0">
            error
          </span>
          <h3 className={MODAL_TITLE_CLASS} data-testid="curation-failure-title">
            {titleText}
          </h3>
        </div>
        <ModalCloseButton onClick={onDismiss} />
      </ModalHeader>

      <ModalBody className="space-y-4 text-sm text-zinc-300">
        <p data-testid="curation-failure-message" className="leading-relaxed text-zinc-200">
          {trimmedMessage}
        </p>

        <Callout
          tone="positive"
          title={refundHeading}
          data-testid="curation-failure-refund-card"
        >
          {refundDetail}
        </Callout>
      </ModalBody>

      <ModalFooter className="shrink-0">
        {onBackToDashboard && (
          <Button
            type="button"
            variant="ghost"
            size="md"
            data-testid="curation-failure-dashboard-btn"
            onClick={onBackToDashboard}
            className="!px-4"
          >
            Back to Crates
          </Button>
        )}
        <Button
          type="button"
          variant="primary"
          size="md"
          data-testid="curation-failure-dismiss-btn"
          onClick={onDismiss}
        >
          {primaryCtaLabel}
        </Button>
      </ModalFooter>
    </ModalContainer>
  );

  if (inline) {
    return modalContent;
  }

  return (
    <ModalBackdrop className="z-[1200]" onClick={onDismiss}>
      {modalContent}
    </ModalBackdrop>
  );
};

export interface CurationPersonalNoteModalProps {
  isOpen: boolean;
  inline?: boolean;
  phase: 'curating' | 'ready';
  expectedSpeed?: ExpectedCurationSpeed;
  initialDraft?: string;
  onDraftActivityChange?: (activity: { hasText: boolean; isDictating: boolean; draftText: string }) => void;
  onSaveNote: (normalizedNote: string) => void;
  onSkip: () => void;
}

export const CurationPersonalNoteModal: React.FC<CurationPersonalNoteModalProps> = ({
  isOpen,
  inline = false,
  phase,
  expectedSpeed,
  initialDraft = '',
  onDraftActivityChange,
  onSaveNote,
  onSkip,
}) => {
  const [draft, setDraft] = useState(initialDraft);
  const [displayedDraft, setDisplayedDraft] = useState(initialDraft);
  const [isListening, setIsListening] = useState(false);
  const composerRef = useRef<PersonalNoteComposerHandle | null>(null);
  const onDraftActivityChangeRef = useRef(onDraftActivityChange);
  onDraftActivityChangeRef.current = onDraftActivityChange;

  useEffect(() => {
    if (!isOpen) {
      composerRef.current?.stopDiscard();
      setDraft(initialDraft);
      setDisplayedDraft(initialDraft);
      setIsListening(false);
    }
  }, [isOpen, initialDraft]);

  useEffect(() => {
    onDraftActivityChangeRef.current?.({
      hasText: displayedDraft.trim().length > 0,
      isDictating: isListening,
      draftText: displayedDraft,
    });
  }, [displayedDraft, isListening]);

  const hasTypedText = displayedDraft.trim().length > 0;
  const hasActiveDraft = hasTypedText || isListening;

  const handleExplicitSkip = () => {
    composerRef.current?.stopDiscard();
    onSkip();
  };

  useEffect(() => {
    if (inline || !isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !hasActiveDraft) {
        composerRef.current?.stopDiscard();
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inline, isOpen, hasActiveDraft, onSkip]);

  if (!isOpen) return null;

  const isReady = phase === 'ready';
  const etaCopy =
    expectedSpeed === 'instant'
      ? 'Loading your Zcene now. Write an optional note while you wait.'
      : expectedSpeed === 'partial'
        ? 'Usually ready in 1 to 2 minutes. Write an optional note while you wait.'
        : 'Usually takes 3 to 5 minutes. Write an optional note while you wait.';

  const handleSave = () => {
    const finalText = composerRef.current?.flushAndStop() ?? displayedDraft;
    const normalized = normalizeZineIntro(finalText) || '';
    if (!normalized) return;
    onSaveNote(normalized);
  };

  const modalContent = (
    <ModalContainer
      inline={inline}
      data-testid="curation-personal-note-modal"
      className="max-h-[85vh] flex flex-col overflow-hidden"
    >
      <ModalHeader className="shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="material-symbols-outlined text-primary !text-[18px] shrink-0">
            edit
          </span>
          <h3 className={MODAL_TITLE_CLASS} data-testid="curation-personal-note-title">
            Personal Note
          </h3>
        </div>
        <ModalCloseButton
          onClick={handleExplicitSkip}
          ariaLabel={isReady ? 'Skip and open Zcene' : 'Skip personal note'}
        />
      </ModalHeader>

      <ModalBody className="space-y-4 flex-1 min-h-0 overflow-y-auto custom-scrollbar text-sm text-zinc-300">
        {isReady ? (
          <div
            data-testid="curation-note-ready-status"
            className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl py-3 px-3.5 flex items-center gap-2.5"
          >
            <span className="material-symbols-outlined text-emerald-400 !text-[18px] shrink-0">
              check_circle
            </span>
            <span className="text-xs sm:text-sm font-medium text-emerald-200">
              Your Zcene is ready
            </span>
          </div>
        ) : (
          <div
            data-testid="curation-note-progress-status"
            className={`${MODAL_RECEIPT_CARD_CLASS} !py-3 !px-3.5 !space-y-0 flex items-start gap-2.5`}
          >
            <Spinner size="xs" tone="primary" className="mt-0.5 shrink-0" />
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-sm font-medium text-zinc-200 leading-snug">
                Curating your Zcene in the background...
              </p>
              <p className="text-[11px] text-zinc-400 leading-snug">
                {etaCopy}
              </p>
            </div>
          </div>
        )}

        <PersonalNoteComposer
          ref={composerRef}
          value={draft}
          onChange={setDraft}
          onDisplayedValueChange={setDisplayedDraft}
          onListeningChange={setIsListening}
          maxLength={INPUT_LIMITS.ZINE_INTRO}
          label="Personal Note"
          autoFocus={!inline}
          textareaTestId="curation-personal-note-input"
          clearAriaLabel="Clear note"
        />
      </ModalBody>

      <ModalFooter className="shrink-0">
        {isReady ? (
          hasTypedText ? (
            <>
              <Button
                type="button"
                variant="ghost"
                size="md"
                data-testid="curation-note-skip-btn"
                onClick={handleExplicitSkip}
                className="!px-4 whitespace-nowrap"
              >
                Skip &amp; Open
              </Button>
              <Button
                type="button"
                variant="primary"
                size="md"
                data-testid="curation-note-save-btn"
                onClick={handleSave}
                className="whitespace-nowrap"
              >
                Save &amp; Open Zcene
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="md"
              data-testid="curation-note-open-btn"
              onClick={handleExplicitSkip}
              className="whitespace-nowrap"
            >
              Open Zcene
            </Button>
          )
        ) : (
          <>
            <Button
              type="button"
              variant="ghost"
              size="md"
              data-testid="curation-note-skip-btn"
              onClick={handleExplicitSkip}
              className="!px-4 whitespace-nowrap"
            >
              Skip
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              data-testid="curation-note-save-btn"
              disabled={!hasTypedText}
              onClick={handleSave}
              className="whitespace-nowrap"
            >
              Save Note
            </Button>
          </>
        )}
      </ModalFooter>
    </ModalContainer>
  );

  if (inline) {
    return modalContent;
  }

  return (
    <ModalBackdrop
      className="z-[1150]"
      onClick={() => {
        if (!hasActiveDraft) {
          handleExplicitSkip();
        }
      }}
    >
      {modalContent}
    </ModalBackdrop>
  );
};
