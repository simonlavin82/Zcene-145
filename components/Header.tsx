import React from 'react';
import { ZceneLogo, StackIcon, TokenIcon } from './Icons';
import { LayoutSizes, BackButton, HeaderGhostIconButtonStyles, HeaderGhostIconButtonOpenStyles } from './ui/Primitives';
import { User } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import { UserTaste } from '../types';
import { MoreVertical } from 'lucide-react';

import { MyTasteDialog } from './SharedModals';
import { AccountMenu } from './AccountMenu';
import { OPEN_COOKIE_SETTINGS_EVENT } from './CookieConsent';
import { INPUT_LIMITS, clampText } from '../shared/inputLimits';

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
  onOpenAccount?: () => void;
  isActive?: boolean;
  dashboardControls?: React.ReactNode;
  isDashboardSearchOpen?: boolean;
  dashboardViewMode?: 'grid' | 'list';
  onToggleDashboardViewMode?: () => void;
}

export interface BrandHeaderLogoProps {
  onClick?: () => void;
  title?: string;
  ariaLabel?: string;
  className?: string;
}

export const BrandHeaderLogo: React.FC<BrandHeaderLogoProps> = ({
  onClick,
  title = 'Back to landing',
  ariaLabel = 'Logo',
  className = '',
}) => (
  <button
    type="button"
    onClick={onClick}
    title={title}
    aria-label={ariaLabel}
    className={`flex-shrink-0 inline-flex items-center h-9 cursor-pointer pointer-events-auto appearance-none bg-transparent border-none p-0 active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/70 rounded-md ${className}`.trim()}
  >
    <ZceneLogo className="h-8 w-auto text-primary pointer-events-none" />
  </button>
);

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
  onOpenAccount,
  isActive = true,
  dashboardControls,
  isDashboardSearchOpen = false,
  dashboardViewMode,
  onToggleDashboardViewMode,
}) => {
  const isDashboard = view === 'dashboard';
  const isSubpage = view === 'subpage';
  const isGraph = view === 'graph';
  const isSignedOutSharedBoard = !user && isGraph && isGuest;
  const showOverflowMenu = (isSmallScreen && Boolean(user)) || isSignedOutSharedBoard;
  const maskHeaderForSearch = isDashboard && isSmallScreen && isDashboardSearchOpen;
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
  const overflowTriggerRef = React.useRef<HTMLButtonElement>(null);
  const overflowMenuRef = React.useRef<HTMLDivElement>(null);
  const overflowMenuId = React.useId();
  const restoreOverflowFocusRef = React.useRef(false);

  const closeOverflowMenu = React.useCallback((restoreFocus = false) => {
    restoreOverflowFocusRef.current = restoreFocus;
    setIsMobileMenuOpen(false);
  }, []);

  React.useEffect(() => {
    if (!isMobileMenuOpen && restoreOverflowFocusRef.current) {
      restoreOverflowFocusRef.current = false;
      overflowTriggerRef.current?.focus();
    }
  }, [isMobileMenuOpen]);

  React.useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleOverflowKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeOverflowMenu(true);
        return;
      }

      if (!overflowMenuRef.current) return;
      const items = Array.from(
        overflowMenuRef.current.querySelectorAll('[role="menuitem"]')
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

    document.addEventListener('keydown', handleOverflowKeyDown);
    return () => document.removeEventListener('keydown', handleOverflowKeyDown);
  }, [isMobileMenuOpen, closeOverflowMenu]);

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
            <div
              className={`flex items-center flex-grow min-w-0 transition-all ${isDashboard ? 'gap-2' : 'gap-0.5 md:gap-2'} ${maskHeaderForSearch ? 'opacity-0 pointer-events-none' : ''}`}
              aria-hidden={maskHeaderForSearch ? true : undefined}
              inert={maskHeaderForSearch ? true : undefined}
            >
                {isDashboard ? (
                  <BrandHeaderLogo onClick={onLogoClick} title="Back to landing" />
                ) : (
                  <BackButton
                    data-testid="header-back-button"
                    className="-ml-2 md:ml-0"
                    onClick={handleBackAction}
                    label={isGraph ? 'Back to Crates' : 'Back'}
                  />
                )}
                
                <div className={`flex items-center pointer-events-auto flex-1 min-w-0 ${isDashboard ? 'mr-2' : 'mr-3'} sm:mr-4 lg:mr-8`}>
                  {isDashboard ? null : isSubpage ? (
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
            {isDashboard && dashboardControls}
            <div
              className={`flex items-center gap-2 lg:gap-3 transition-opacity duration-150 ${maskHeaderForSearch ? 'opacity-0 pointer-events-none' : ''}`}
              aria-hidden={maskHeaderForSearch ? true : undefined}
              inert={maskHeaderForSearch ? true : undefined}
            >
            {user && !isGuest && !isAdmin && (
              <button
                type="button"
                data-testid="header-token-pill"
                onClick={triggerTopUpModal}
                className="relative h-9 flex flex-shrink-0 items-center justify-center rounded-xl bg-zinc-900 hover:bg-zinc-800 active:bg-zinc-800 text-zinc-200 hover:text-white transition-colors leading-none shadow-lg border border-zinc-700/50 px-2 md:px-2.5 gap-1 md:gap-1.5 cursor-pointer before:absolute before:inset-[-4px] before:content-['']"
                title="Top Up Tokens"
                aria-label={`Token balance: ${tokenBalance} tokens. Click to top up.`}
              >
                <TokenIcon className="w-[18px] h-[18px] text-primary shrink-0" />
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

            {/* Overflow / Guest Utility Menu Button */}
            {showOverflowMenu && (
                <div className="relative">
                    <button
                        ref={overflowTriggerRef}
                        type="button"
                        data-testid="header-mobile-menu-button"
                        onClick={() => {
                            if (!isMobileMenuOpen) {
                                setIsProfileOpen(false);
                            }
                            setIsMobileMenuOpen(!isMobileMenuOpen);
                        }}
                        className={isMobileMenuOpen ? HeaderGhostIconButtonOpenStyles : HeaderGhostIconButtonStyles}
                        title="Menu"
                        aria-label="Menu"
                        aria-haspopup="menu"
                        aria-expanded={isMobileMenuOpen}
                        aria-controls={overflowMenuId}
                    >
                        <MoreVertical size={18} />
                    </button>
                    
                    <AnimatePresence>
                      {isMobileMenuOpen && (
                        <>
                          <div className="fixed inset-0 z-10" onClick={() => closeOverflowMenu(false)} />
                          <motion.div
                            ref={overflowMenuRef}
                            id={overflowMenuId}
                            role="menu"
                            aria-label="Menu"
                            initial={{ opacity: 0, y: 10, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 10, scale: 0.95 }}
                            className="absolute right-0 top-full mt-2 w-56 z-50 overflow-hidden rounded-xl border border-white/10 bg-brand-black shadow-2xl shadow-black pointer-events-auto text-left animate-fade-in-down antialiased flex flex-col p-1.5"
                          >
                            {user ? (
                              <>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    closeOverflowMenu(false);
                                    onOpenStack();
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 cursor-pointer"
                                >
                                  <StackIcon className="!text-[18px] text-zinc-500" />
                                  My Stack
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    closeOverflowMenu(false);
                                    setIsTasteDialogOpen(true);
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-zinc-500">stylus_highlighter</span>
                                  Markers
                                </button>
                                {isDashboard && dashboardViewMode && onToggleDashboardViewMode && (
                                  <>
                                    <div className="border-t border-zinc-800/80 my-1.5 w-full" />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      data-testid="header-mobile-view-toggle"
                                      onClick={() => {
                                        closeOverflowMenu(false);
                                        onToggleDashboardViewMode();
                                      }}
                                      className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined !text-[18px] text-zinc-500">
                                        {dashboardViewMode === 'grid' ? 'format_list_bulleted' : 'grid_view'}
                                      </span>
                                      {dashboardViewMode === 'grid' ? 'Switch to List View' : 'Switch to Grid View'}
                                    </button>
                                  </>
                                )}
                                {onShare && (
                                  <>
                                    <div className="border-t border-zinc-800/80 my-1.5 w-full" />
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        closeOverflowMenu(false);
                                        onShare();
                                      }}
                                      disabled={isSharing}
                                      className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 disabled:opacity-50 cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined !text-[18px] text-zinc-500">share</span>
                                      Share
                                    </button>
                                  </>
                                )}
                              </>
                            ) : (
                              <>
                                {isSmallScreen && onShare && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        closeOverflowMenu(false);
                                        onShare();
                                      }}
                                      disabled={isSharing}
                                      className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 disabled:opacity-50 cursor-pointer"
                                    >
                                      <span className="material-symbols-outlined !text-[18px] text-zinc-500">share</span>
                                      Share
                                    </button>
                                    <div className="border-t border-zinc-800/80 my-1.5 w-full" />
                                  </>
                                )}
                                <button
                                  type="button"
                                  role="menuitem"
                                  onClick={() => {
                                    closeOverflowMenu(false);
                                    onNavigate('help');
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-zinc-500">help</span>
                                  Help
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  data-testid="guest-utility-terms-btn"
                                  onClick={() => {
                                    closeOverflowMenu(false);
                                    onNavigate('terms');
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-zinc-500">policy</span>
                                  Terms &amp; Privacy
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  data-testid="guest-utility-cookie-btn"
                                  onClick={() => {
                                    closeOverflowMenu(false);
                                    if (typeof window !== 'undefined') {
                                      window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT));
                                    }
                                  }}
                                  className="w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-3 cursor-pointer"
                                >
                                  <span className="material-symbols-outlined !text-[18px] text-zinc-500">security</span>
                                  Cookie Settings
                                </button>
                              </>
                            )}
                          </motion.div>
                        </>
                      )}
                    </AnimatePresence>
                </div>
            )}

            {/* Account Trigger / Direct Sign-in CTA */}
            <AccountMenu
              user={user}
              isAdmin={isAdmin}
              isOpen={isProfileOpen}
              setIsOpen={setIsProfileOpen}
              onOpenOtherMenuClose={() => setIsMobileMenuOpen(false)}
              onLogin={onLogin ? () => onLogin() : undefined}
              onLogout={onLogout}
              onNavigate={onNavigate}
              onOpenTopUp={triggerTopUpModal}
              onOpenAccount={onOpenAccount}
              tokenBalance={tokenBalance}
            />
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
