import React from 'react';
import { FaviconLogo, StackIcon, Spinner, TokenIcon } from './Icons';
import { LayoutSizes, ContextualIndicator, BackButton, Pill, HeaderGhostIconButtonStyles, HeaderGhostIconButtonOpenStyles } from './ui/Primitives';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import { UserTaste } from '../types';
import { MoreVertical } from 'lucide-react';

import { MyTasteDialog } from './SharedModals';
import { ZCENE_INSTAGRAM_URL, isProtectedAdminIdentity } from '../shared/tokenEconomy';
import { INPUT_LIMITS, clampText } from '../shared/inputLimits';
import {
  getReadyChimeEnabled,
  setReadyChimeEnabled,
  subscribeReadyChimePreference,
  unlockAudioContext,
  playReadyChime,
} from '../utils/curationNotifier';

interface HeaderProps {
  user: User | null;
  onLogoClick?: () => void;
  onBack?: () => void;
  view?: 'dashboard' | 'graph' | 'subpage';
  subpageTitle?: string;
  projectName?: string;
  onProjectNameChange?: (name: string) => void;
  isSmallScreen: boolean;
  isMagazineViewOpen: boolean;
  stackCount: number;
  isStackNew: boolean;
  onOpenStack: () => void;
  onShare?: () => void;
  isSharing?: boolean;
  isCopied?: boolean;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onDeleteAccount: () => void;
  isAdmin?: boolean;
  isProfileOpen: boolean;
  setIsProfileOpen: (open: boolean) => void;
  isDeleteAccountModalOpen: boolean;
  setIsDeleteAccountModalOpen: (open: boolean) => void;
  isMenuOpen: boolean;
  setIsMenuOpen: (open: boolean) => void;
  isGuest?: boolean;
  onRestartWalkthrough?: () => void;
  userTaste?: UserTaste;
  onSaveTaste?: (taste: UserTaste) => Promise<void>;
  onLogin?: (onSuccess?: () => void) => void;
  tokenBalance?: number;
  onOpenTopUp?: () => void;
  isActive?: boolean;
}

const Header: React.FC<HeaderProps> = ({
  user,
  onLogoClick,
  onBack,
  view = 'dashboard',
  subpageTitle = '',
  projectName = "",
  onProjectNameChange,
  isSmallScreen,
  isMagazineViewOpen,
  stackCount,
  isStackNew,
  onOpenStack,
  onShare,
  isSharing,
  isCopied,
  onNavigate,
  onLogout,
  onDeleteAccount,
  isAdmin,
  isProfileOpen,
  setIsProfileOpen,
  isDeleteAccountModalOpen,
  setIsDeleteAccountModalOpen,
  isMenuOpen,
  setIsMenuOpen,
  isGuest = false,
  onRestartWalkthrough,
  userTaste,
  onSaveTaste,
  onLogin,
  tokenBalance = 0,
  onOpenTopUp,
  isActive = true
}) => {
  const isDashboard = view === 'dashboard';
  const isSubpage = view === 'subpage';
  const isGraph = view === 'graph';
  const handleBackAction = onBack || onLogoClick;

  const triggerTopUpModal = React.useCallback(() => {
    if (onOpenTopUp) {
      onOpenTopUp();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-topup-modal'));
    }
  }, [onOpenTopUp]);

  const [isTasteDialogOpen, setIsTasteDialogOpen] = React.useState(false);
  const [localTaste, setLocalTaste] = React.useState<UserTaste>([]);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);
  const [isReadyChimeEnabled, setIsReadyChimeEnabled] = React.useState<boolean>(() => getReadyChimeEnabled());

  React.useEffect(() => subscribeReadyChimePreference(setIsReadyChimeEnabled), []);

  React.useEffect(() => {
    if (!isActive) return;
    const handleOpenTasteModal = () => setIsTasteDialogOpen(true);
    window.addEventListener('open-taste-modal', handleOpenTasteModal);
    return () => window.removeEventListener('open-taste-modal', handleOpenTasteModal);
  }, [isActive]);

  React.useEffect(() => {
    if (userTaste && Array.isArray(userTaste)) {
      setLocalTaste(userTaste);
    } else {
      try {
        const saved = localStorage.getItem('zcene_user_taste');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setLocalTaste(parsed);
          } else if (parsed && typeof parsed === 'object') {
            // Migration: Transform legacy single object to array
            const migrated: UserTaste = [{
              id: crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 9),
              name: 'Marker 1',
              color: 'purple',
              isActive: true,
              favoriteGenre: parsed.favoriteGenre || '',
              style: parsed.style || '',
              favoriteOrigin: parsed.favoriteOrigin || '',
              eraMin: parsed.eraMin ?? null,
              eraMax: parsed.eraMax ?? null
            }];
            localStorage.setItem('zcene_user_taste', JSON.stringify(migrated));
            setLocalTaste(migrated);
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, [userTaste]);

  const handleSaveTaste = async (taste: UserTaste) => {
    try {
      localStorage.setItem('zcene_user_taste', JSON.stringify(taste));
      setLocalTaste(taste);
      if (onSaveTaste) {
        await onSaveTaste(taste);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const [localName, setLocalName] = React.useState(projectName);
  const [isFocused, setIsFocused] = React.useState(false);

  React.useEffect(() => {
    if (!isFocused) {
      setLocalName(projectName);
    }
  }, [projectName, isFocused]);

  const handleCommit = React.useCallback(() => {
    setIsFocused(false);
    const trimmed = clampText(localName.trim(), INPUT_LIMITS.PROJECT_TITLE).trim();
    if (trimmed === "") {
      const fallback = "Untitled Zcene";
      setLocalName(fallback);
      onProjectNameChange?.(fallback);
    } else {
      if (trimmed !== localName) {
        setLocalName(trimmed);
      }
      if (trimmed !== projectName) {
        onProjectNameChange?.(trimmed);
      }
    }
  }, [localName, projectName, onProjectNameChange]);

  const handleKeyDown = React.useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setIsFocused(false);
      setLocalName(projectName);
      e.currentTarget.blur();
    }
  }, [projectName]);
  return (
    <>
      <header className={`relative z-[100] flex-shrink-0 flex items-center pointer-events-none transition-opacity duration-200 print:hidden ${LayoutSizes.topHeader} ${isSmallScreen && !isMagazineViewOpen ? 'border-b border-zinc-700/50' : ''} ${LayoutSizes.shellRailX} ${isMagazineViewOpen ? 'hidden md:flex opacity-0 pointer-events-none' : 'opacity-100'}`}>
        <div className="flex items-center w-full h-full">
            <div className={`flex items-center flex-grow min-w-0 transition-all ${isDashboard ? 'gap-2' : 'gap-0.5 md:gap-2'}`}>
                {isDashboard ? (
                  <button 
                    onClick={onLogoClick} 
                    title="Back to landing" 
                    className="flex-shrink-0 flex justify-center items-center outline-none focus:outline-none active:scale-95 cursor-pointer pointer-events-auto transition-colors appearance-none bg-transparent border-none p-0 h-9 w-9 md:h-10 md:w-10" 
                    aria-label="Logo"
                  >
                      <FaviconLogo className="h-full w-full text-primary pointer-events-none" />
                  </button>
                ) : (
                  <BackButton
                    data-testid="header-back-button"
                    className="-ml-2 md:ml-0"
                    onClick={handleBackAction}
                    label={isGraph ? 'Back to Crates' : 'Back'}
                  />
                )}
                
                <div className={`flex items-center pointer-events-auto flex-1 min-w-0 ${isDashboard ? 'mr-2' : 'mr-3'} sm:mr-4 lg:mr-8`}>
                  {isDashboard ? (
                    <h1 
                      onClick={onLogoClick}
                      className="hidden min-[385px]:block text-sm min-[414px]:text-base md:text-lg font-medium text-white select-none cursor-pointer ml-0.5 md:ml-2 tracking-tight whitespace-nowrap"
                    >
                      Own Music Discovery
                    </h1>
                  ) : isSubpage ? (
                    <span
                      data-testid="header-subpage-title"
                      title={subpageTitle}
                      className={`text-white font-medium ${isSmallScreen ? 'text-base' : 'text-lg'} min-w-0 truncate tracking-tight`}
                    >
                      {subpageTitle}
                    </span>
                  ) : (
                    isGuest ? (
                      <h1
                        title={projectName || 'Untitled Project'}
                        className={`text-white font-medium ${isSmallScreen ? 'text-base' : 'text-lg'} min-w-0 truncate tracking-tight`}
                      >
                        {projectName || 'Untitled Project'}
                      </h1>
                    ) : (
                      <div className="relative inline-grid grid-cols-1 items-center max-w-full min-w-0">
                        <span
                          aria-hidden="true"
                          data-testid="header-project-title-display"
                          className={`col-start-1 row-start-1 block min-w-0 px-1 md:px-2 py-1 border border-transparent ${
                            isSmallScreen ? 'text-base' : 'text-lg'
                          } font-medium tracking-tight truncate ${
                            !isFocused && localName ? 'text-white pointer-events-none' : 'invisible whitespace-pre'
                          }`}
                        >
                          {localName || "Untitled Project"}
                        </span>
                        <input autoComplete="off" data-1p-ignore="true" data-lpignore="true"
                          value={localName}
                          maxLength={INPUT_LIMITS.PROJECT_TITLE}
                          onChange={(e) => setLocalName(e.target.value)}
                          onFocus={() => setIsFocused(true)}
                          onBlur={handleCommit}
                          onKeyDown={handleKeyDown}
                          placeholder="Untitled Project"
                          aria-label="Rename Project"
                          className={`col-start-1 row-start-1 w-full min-w-0 bg-transparent font-medium ${
                            isSmallScreen ? 'text-base' : 'text-lg'
                          } border border-transparent focus:ring-1 focus:ring-primary focus:bg-zinc-900/40 rounded-xl px-1 md:px-2 py-1 placeholder:text-zinc-500 tracking-tight transition-all duration-200 focus:outline-none cursor-text ${
                            !isFocused && localName ? 'text-transparent caret-transparent truncate' : 'text-white'
                          }`}
                          title={localName || "Rename Project"}
                        />
                      </div>
                    )
                  )}
                </div>
            </div>
            
            <div className="flex-shrink-0 flex items-center pointer-events-auto transition-all duration-300 justify-end gap-2 lg:gap-3 pr-0">
            {user && !isGuest && !isAdmin && (
              <button
                type="button"
                data-testid="header-token-pill"
                onClick={triggerTopUpModal}
                className="relative h-9 flex flex-shrink-0 items-center justify-center rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 transition-colors leading-none shadow-lg border border-primary/40 hover:border-primary px-2 md:px-2.5 gap-1 md:gap-1.5 cursor-pointer before:absolute before:inset-[-4px] before:content-['']"
                title="Top Up Tokens"
                aria-label={`Token balance: ${tokenBalance} tokens. Click to top up.`}
              >
                <TokenIcon className="text-primary !text-[15px]" />
                <span className="text-xs font-mono font-semibold text-white whitespace-nowrap">{tokenBalance}</span>
              </button>
            )}

            {user && (
              <>
                <button 
                    onClick={onOpenStack}
                    className={`h-9 hidden md:flex flex-shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800 active:text-white active:bg-zinc-800 transition-colors leading-none shadow-lg border border-zinc-700/50 relative pl-2.5 pr-3.5 gap-2`} 
                    title="My Stack"
                >
                    <StackIcon className="!text-[18px]" />
                    <span className="text-xs font-medium">My Stack</span>
                    {stackCount > 0 && (
                        <ContextualIndicator
                            size="sm"
                            state={isStackNew ? 'action' : 'passive'}
                            className="absolute -top-1.5 -right-1.5 shadow-sm"
                        >
                            {stackCount}
                        </ContextualIndicator>
                    )}
                </button>

                <button 
                    onClick={() => setIsTasteDialogOpen(true)}
                    className={`h-9 hidden md:flex flex-shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800 active:text-white active:bg-zinc-800 transition-colors leading-none shadow-lg border border-zinc-700/50 relative pl-2.5 pr-3.5 gap-2`} 
                    title="Markers"
                >
                    <span className="material-symbols-outlined !text-[18px]">stylus_highlighter</span>
                    <span className="text-xs font-medium">Markers</span>
                </button>
              </>
            )}

            {isGraph && onShare && !isSmallScreen && (
              <button 
                  onClick={onShare} 
                  disabled={isSharing}
                  className={`h-9 flex flex-shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-zinc-400 hover:text-white hover:bg-zinc-800 active:text-white active:bg-zinc-800 transition-colors leading-none shadow-lg border border-zinc-700/50 relative disabled:opacity-50 disabled:cursor-not-allowed pl-2.5 pr-3.5 gap-2`} 
                  title="Share Zcene"
              >
                  <span className="material-symbols-outlined !text-[18px]">{isCopied ? 'check' : 'share'}</span>
                  <span className="text-xs font-medium">Share</span>
                  {isCopied && <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-white text-brand-black text-[10px] font-bold py-1 px-2 rounded-md whitespace-nowrap shadow-xl">Link Copied</span>}
              </button>
            )}

            {/* Mobile Overflow Menu Button */}
            {isSmallScreen && (user || onShare) && (
                <div className="relative">
                    <button
                        type="button"
                        data-testid="header-mobile-menu-button"
                        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                        className={isMobileMenuOpen ? HeaderGhostIconButtonOpenStyles : HeaderGhostIconButtonStyles}
                        title="Menu"
                        aria-label="Menu"
                        aria-haspopup="menu"
                        aria-expanded={isMobileMenuOpen}
                    >
                        <MoreVertical size={18} />
                    </button>
                    
                    <AnimatePresence>
                      {isMobileMenuOpen && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => setIsMobileMenuOpen(false)} />
                          <motion.div
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 10, scale: 0.95 }}
                            className="absolute right-0 top-full mt-2 w-56 z-50 overflow-hidden rounded-xl border border-white/10 bg-brand-black shadow-2xl shadow-black pointer-events-auto text-left animate-fade-in-down antialiased flex flex-col p-1.5"
                          >
                            {user && (
                              <>
                                <button
                                  onClick={() => {
                                    setIsMobileMenuOpen(false);
                                    onOpenStack();
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center justify-between"
                                >
                                  <div className="flex items-center gap-3">
                                    <StackIcon className="!text-[18px] text-zinc-500" />
                                    My Stack
                                  </div>
                                  {stackCount > 0 && (
                                    <ContextualIndicator size="sm" state={isStackNew ? 'action' : 'passive'}>
                                      {stackCount}
                                    </ContextualIndicator>
                                  )}
                                </button>
                                <button
                                  onClick={() => {
                                    setIsMobileMenuOpen(false);
                                    setIsTasteDialogOpen(true);
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-3"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-zinc-500">stylus_highlighter</span>
                                  Markers
                                </button>
                              </>
                            )}
                            {onShare && (
                              <>
                                {user && <div className="border-t border-zinc-800/80 my-1.5 w-full" />}
                                <button
                                  onClick={() => {
                                    setIsMobileMenuOpen(false);
                                    onShare();
                                  }}
                                  disabled={isSharing}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-3 disabled:opacity-50"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-zinc-500">share</span>
                                  Share
                                </button>
                              </>
                            )}
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                </div>
            )}

            {/* Profile Icon (Desktop and Mobile) */}
            <div className="flex items-center gap-3 md:ml-1 relative">
                <button 
                    onClick={() => setIsProfileOpen(!isProfileOpen)}
                    className="group relative flex items-center justify-center pointer-events-auto rounded-full before:absolute before:inset-[-4px] before:content-['']"
                    aria-label="Open profile menu"
                >
                    {user ? (
                        user.photoURL ? (
                            <img 
                                src={user.photoURL} 
                                alt={user.displayName || 'User'} 
                                className="w-9 h-9 rounded-full border border-primary/50 hover:scale-110 transition-transform"
                            />
                        ) : (
                            <div className="w-9 h-9 rounded-full bg-zinc-800 border border-primary/50 flex items-center justify-center text-[10px] font-bold text-primary hover:scale-110 transition-transform">
                                {user.displayName?.charAt(0) || user.email?.charAt(0) || 'U'}
                            </div>
                        )
                    ) : (
                        <div className="w-9 h-9 rounded-full bg-zinc-800 border border-zinc-700 hover:border-primary/50 flex items-center justify-center text-zinc-400 hover:text-primary hover:scale-110 transition-all">
                            <span className="material-symbols-outlined !text-[18px]">account_circle</span>
                        </div>
                    )}
                </button>

                <AnimatePresence>
                  {isProfileOpen && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setIsProfileOpen(false)} />
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        data-testid="header-profile-dropdown"
                        className="absolute right-0 top-full mt-2 w-60 z-20 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black pointer-events-auto text-left antialiased"
                      >
                        {user ? (
                          <div className="px-3.5 py-2.5 border-b border-white/5">
                            <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500 font-bold mb-1">Authenticated Account</p>
                            <p className="text-sm font-medium text-zinc-200 truncate">{user.email}</p>
                          </div>
                        ) : (
                          <div className="px-3.5 py-2.5 border-b border-white/5">
                            <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500 font-bold mb-1">Guest Account</p>
                            <p className="text-sm font-medium text-zinc-400 truncate">Not Signed In</p>
                          </div>
                        )}

                        {!user && onLogin && (
                          <div className="p-1 border-b border-white/5">
                            <button
                              onClick={() => { setIsProfileOpen(false); onLogin(); }}
                              className="w-full bg-white text-brand-black rounded-xl px-4 py-2.5 flex items-center justify-center gap-2 transition-all hover:opacity-90 active:scale-95 text-sm font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <span className="material-symbols-outlined !text-[16px] text-black font-bold shrink-0">login</span>
                              Sign In with Google
                            </button>
                          </div>
                        )}
                        {/* Group 1: Wallet & Workspace */}
                        {user && !isGuest && (
                          <>
                            <div className="p-0.5 space-y-0.5">
                              {!isAdmin && (
                                <button
                                  data-testid="profile-topup-btn"
                                  onClick={() => { setIsProfileOpen(false); triggerTopUpModal(); }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-primary hover:bg-zinc-800 transition-all rounded-lg flex items-center justify-between gap-2 whitespace-nowrap group"
                                >
                                  <span className="flex items-center gap-2.5 min-w-0 whitespace-nowrap">
                                    <TokenIcon className="!text-[18px] text-primary shrink-0" />
                                    Top Up Tokens
                                  </span>
                                  <Pill
                                    data-testid="profile-topup-badge"
                                    tone="primary"
                                    variant="outlined"
                                    size="xs"
                                    mono
                                    className="shrink-0"
                                  >
                                    {tokenBalance}
                                  </Pill>
                                </button>
                              )}

                              <button
                                onClick={() => { setIsProfileOpen(false); onNavigate('analytics'); }}
                                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                              >
                                <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">monitoring</span>
                                Discovery Ledger
                              </button>

                              <button
                                onClick={() => { setIsProfileOpen(false); onNavigate('trash'); }}
                                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                              >
                                <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">delete</span>
                                Trash
                              </button>
                            </div>
                            <div className="border-t border-zinc-800/80 my-1" />
                          </>
                        )}

                        {/* Group 2: Preferences */}
                        {user && (
                          <>
                            <div className="p-0.5 space-y-0.5">
                              {!isGuest && (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={isReadyChimeEnabled}
                                  data-testid="profile-ready-chime-toggle"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const next = !isReadyChimeEnabled;
                                    setReadyChimeEnabled(next);
                                    setIsReadyChimeEnabled(next);
                                    if (next) {
                                      unlockAudioContext();
                                      playReadyChime({ force: true });
                                    }
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center justify-between gap-2 whitespace-nowrap group cursor-pointer"
                                >
                                  <span className="flex items-center gap-2.5 min-w-0 whitespace-nowrap">
                                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                                      {isReadyChimeEnabled ? 'notifications_active' : 'notifications_off'}
                                    </span>
                                    Ready Chime
                                  </span>
                                  <Pill
                                    data-testid="profile-ready-chime-badge"
                                    tone="neutral"
                                    variant="outlined"
                                    size="xs"
                                    mono
                                    className={`shrink-0 ${
                                      isReadyChimeEnabled
                                        ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                                        : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                                    }`}
                                  >
                                    {isReadyChimeEnabled ? 'On' : 'Off'}
                                  </Pill>
                                </button>
                              )}

                              <button
                                onClick={() => {
                                  setIsProfileOpen(false);
                                  if (onRestartWalkthrough) {
                                    onRestartWalkthrough();
                                  } else {
                                    try {
                                      localStorage.removeItem('zcene_onboarding_progress');
                                    } catch (e) {
                                      console.error(e);
                                    }
                                  }
                                }}
                                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                              >
                                <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">restart_alt</span>
                                Restart Walkthrough
                              </button>
                            </div>
                            <div className="border-t border-zinc-800/80 my-1" />
                          </>
                        )}

                        {/* Group 3: Resources & Legal */}
                        <div className="p-0.5 space-y-0.5">
                          <button
                            onClick={() => { setIsProfileOpen(false); onNavigate('help'); }}
                            className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                          >
                            <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">help</span>
                            Help
                          </button>

                          <button
                            data-testid="profile-terms-btn"
                            onClick={() => { setIsProfileOpen(false); onNavigate('terms'); }}
                            className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                          >
                            <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">policy</span>
                            Terms &amp; Privacy
                          </button>

                          {isAdmin && (
                            <button
                              onClick={() => { setIsProfileOpen(false); onNavigate('engine'); }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">settings_input_component</span>
                              Engine
                            </button>
                          )}

                          {isAdmin && (
                            <button
                              onClick={() => { setIsProfileOpen(false); onNavigate('design'); }}
                              className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                            >
                              <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">grid_view</span>
                              Design System
                            </button>
                          )}

                          <button
                            onClick={() => {
                              setIsProfileOpen(false);
                              window.open(ZCENE_INSTAGRAM_URL, '_blank');
                            }}
                            className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                          >
                            <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">camera_alt</span>
                            Instagram
                            <span className="material-symbols-outlined !text-[12px] ml-auto opacity-40 shrink-0">open_in_new</span>
                          </button>
                        </div>

                        {/* Group 4: Session & Account */}
                        {user && (
                          <>
                            <div className="border-t border-zinc-800/80 my-1" />
                            <div className="p-0.5 space-y-0.5">
                              <button
                                onClick={() => { setIsProfileOpen(false); onLogout(); }}
                                className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                              >
                                <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">logout</span>
                                Sign Out
                              </button>
                              {!(isAdmin || isProtectedAdminIdentity(user?.uid, user?.email)) && (
                                <button
                                  onClick={() => { setIsProfileOpen(false); setIsDeleteAccountModalOpen(true); }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-[#ef4444] hover:bg-[#ef4444]/10 transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap group"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-[#ef4444] shrink-0">delete_forever</span>
                                  Delete Account
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
            </div>
            </div>
        </div>
      </header>
      <MyTasteDialog 
          isOpen={isTasteDialogOpen} 
          onClose={() => setIsTasteDialogOpen(false)} 
          taste={localTaste} 
          onSave={handleSaveTaste} 
      />
    </>
  );
};

export default Header;
