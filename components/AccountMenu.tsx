import React, { useEffect, useId, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { User } from 'firebase/auth';
import { TokenIcon } from './Icons';
import { Button, SurfaceBorderTokens } from './ui/Primitives';

export const OPEN_ACCOUNT_MODAL_EVENT = 'zcene:open-account-modal';

export type AccountMenuNavTarget = 'analytics' | 'trash' | 'help' | 'terms' | 'engine' | 'design';

export function getAccountMonogram(displayName?: string | null, email?: string | null): string {
  const cleanName = (displayName || '').replace(/[^a-zA-Z0-9 ]/g, '').trim();
  if (cleanName) {
    const words = cleanName.split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
    }
    if (words.length === 1) {
      return words[0].slice(0, 2).toUpperCase();
    }
  }

  const localPart = (email || '').split('@')[0] || '';
  const emailParts = localPart
    .split(/[._\-+\s]+/)
    .map((part) => part.replace(/[^a-zA-Z0-9]/g, ''))
    .filter(Boolean);
  if (emailParts.length >= 2) {
    return `${emailParts[0][0]}${emailParts[1][0]}`.toUpperCase();
  }
  if (emailParts.length === 1) {
    return emailParts[0].slice(0, 2).toUpperCase();
  }

  return 'U';
}

export interface AccountMenuProps {
  user: User | null;
  isAdmin?: boolean;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  onOpenOtherMenuClose?: () => void;
  onLogin?: () => void;
  onLogout: () => void;
  onNavigate: (target: AccountMenuNavTarget) => void;
  onOpenTopUp?: () => void;
  onOpenAccount?: () => void;
  tokenBalance?: number;
  dropdownTestId?: string;
  termsTestId?: string;
  signInTestId?: string;
}

const MENU_ROW_CLASS =
  'w-full text-left px-3.5 py-2.5 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 focus:bg-zinc-800 focus:text-zinc-200 focus:outline-none transition-all rounded-lg flex items-center gap-2.5 whitespace-nowrap cursor-pointer';

export const AccountMenu: React.FC<AccountMenuProps> = ({
  user,
  isAdmin = false,
  isOpen,
  setIsOpen,
  onOpenOtherMenuClose,
  onLogin,
  onLogout,
  onNavigate,
  onOpenTopUp,
  onOpenAccount,
  tokenBalance = 0,
  dropdownTestId = 'header-profile-dropdown',
  termsTestId = 'profile-terms-btn',
  signInTestId = 'header-sign-in-btn',
}) => {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const restoreFocusOnCloseRef = useRef(false);

  const handleClose = (restoreFocus = false) => {
    restoreFocusOnCloseRef.current = restoreFocus;
    setIsOpen(false);
  };

  useEffect(() => {
    if (!isOpen && restoreFocusOnCloseRef.current) {
      restoreFocusOnCloseRef.current = false;
      triggerRef.current?.focus();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        handleClose(true);
        return;
      }

      if (!menuRef.current) return;
      const items = Array.from(
        menuRef.current.querySelectorAll('[role="menuitem"]')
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

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const handleTopUpClick = () => {
    handleClose(false);
    if (onOpenTopUp) {
      onOpenTopUp();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open-topup-modal'));
    }
  };

  const handleAccountClick = () => {
    handleClose(false);
    if (onOpenAccount) {
      onOpenAccount();
    } else if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(OPEN_ACCOUNT_MODAL_EVENT));
    }
  };

  if (!user) {
    return (
      <Button
        type="button"
        variant="primary"
        size="toolbar"
        data-testid={signInTestId}
        onClick={() => onLogin?.()}
        className="cursor-pointer whitespace-nowrap"
      >
        Sign in
      </Button>
    );
  }

  const monogram = getAccountMonogram(user.displayName, user.email);
  const triggerAriaLabel = `Account menu for ${user.email || user.displayName || 'user'}`;

  return (
    <div className="relative flex items-center md:ml-1">
      <button
        ref={triggerRef}
        type="button"
        data-testid="account-menu-trigger"
        onClick={() => {
          if (!isOpen) {
            onOpenOtherMenuClose?.();
          }
          setIsOpen(!isOpen);
        }}
        className={`group relative w-9 h-9 flex flex-shrink-0 items-center justify-center rounded-full text-xs font-medium tracking-tight transition-[color,background-color,border-color,transform] active:scale-95 cursor-pointer pointer-events-auto select-none before:absolute before:inset-[-4px] before:content-[''] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70 ${
          isOpen
            ? `${SurfaceBorderTokens.interactiveChromeOpen} text-white`
            : `${SurfaceBorderTokens.interactiveChrome} text-zinc-100 hover:text-white`
        }`}
        aria-label={triggerAriaLabel}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
      >
        <span aria-hidden="true">{monogram}</span>
      </button>

      <AnimatePresence>
        {isOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => handleClose(false)} />
            <motion.div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label="Account menu"
              initial={{ opacity: 0, y: 10, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              data-testid={dropdownTestId}
              className="absolute right-0 top-full mt-2 w-60 z-20 overflow-hidden rounded-xl border border-white/10 bg-brand-black p-1.5 shadow-2xl shadow-black pointer-events-auto text-left font-display antialiased"
            >
              <div className="px-3.5 py-2.5 border-b border-white/5">
                <p className="text-[9px] uppercase tracking-[0.2em] text-zinc-500 font-bold mb-1">
                  Signed In As
                </p>
                <p className="text-sm font-medium text-zinc-200 truncate">{user.email}</p>
              </div>

              {/* Group 1: Wallet & Workspace */}
              <div className="p-0.5 space-y-0.5">
                {!isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    data-testid="profile-topup-btn"
                    onClick={handleTopUpClick}
                    className={MENU_ROW_CLASS}
                  >
                    <TokenIcon className="w-[18px] h-[18px] text-zinc-500 shrink-0" />
                    Top Up Tokens
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleClose(false);
                    onNavigate('analytics');
                  }}
                  className={MENU_ROW_CLASS}
                >
                  <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                    monitoring
                  </span>
                  Discovery Ledger
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleClose(false);
                    onNavigate('trash');
                  }}
                  className={MENU_ROW_CLASS}
                >
                  <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                    delete
                  </span>
                  Trash
                </button>
              </div>

              <div className={`${SurfaceBorderTokens.menuDivider} my-1`} />

              {/* Group 2: Account & Resources */}
              <div className="p-0.5 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  data-testid="profile-account-btn"
                  onClick={handleAccountClick}
                  className={MENU_ROW_CLASS}
                >
                  <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                    manage_accounts
                  </span>
                  Account
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleClose(false);
                    onNavigate('help');
                  }}
                  className={MENU_ROW_CLASS}
                >
                  <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                    help
                  </span>
                  Help
                </button>

                <button
                  type="button"
                  role="menuitem"
                  data-testid={termsTestId}
                  onClick={() => {
                    handleClose(false);
                    onNavigate('terms');
                  }}
                  className={MENU_ROW_CLASS}
                >
                  <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                    policy
                  </span>
                  Terms &amp; Privacy
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleClose(false);
                      onNavigate('engine');
                    }}
                    className={MENU_ROW_CLASS}
                  >
                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                      settings_input_component
                    </span>
                    Engine
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      handleClose(false);
                      onNavigate('design');
                    }}
                    className={MENU_ROW_CLASS}
                  >
                    <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                      grid_view
                    </span>
                    Design System
                  </button>
                )}
              </div>

              <div className={`${SurfaceBorderTokens.menuDivider} my-1`} />

              {/* Group 3: Session */}
              <div className="p-0.5 space-y-0.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    handleClose(false);
                    onLogout();
                  }}
                  className={MENU_ROW_CLASS}
                >
                  <span className="material-symbols-outlined !text-[18px] text-zinc-500 shrink-0">
                    logout
                  </span>
                  Sign Out
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AccountMenu;
