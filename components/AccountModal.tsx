import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import { AnimatePresence } from 'framer-motion';
import {
  ModalBackdrop,
  ModalBody,
  ModalCloseButton,
  ModalContainer,
  ModalFooter,
  ModalFooterLink,
  ModalHeader,
  ModalReceiptCard,
  ModalReceiptRow,
  MODAL_TITLE_CLASS,
} from './ui/Dialog';
import { Button, Pill, SurfaceBorderTokens } from './ui/Primitives';
import { getAccountMonogram } from './AccountMenu';
import { isProtectedAdminIdentity } from '../shared/tokenEconomy';
import { evaluateOnboardingStatus } from '../utils/onboardingStatus';
import {
  getReadyChimeEnabled,
  playReadyChime,
  setReadyChimeEnabled,
  subscribeReadyChimePreference,
  unlockAudioContext,
} from '../utils/curationNotifier';
import { analyticsService, type AnalyticsConsentState } from '../services/analyticsService';
import { OPEN_COOKIE_SETTINGS_EVENT } from './CookieConsent';

export interface AccountModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  profile: any | null;
  isAdmin: boolean;
  tokenBalance: number;
  activeDeepWebSession?: { sessionId: string; remainingMessages: number } | null;
  activeProjectsCount: number;
  trashedProjectsCount: number;
  stackCount: number;
  markersCount: number;
  libraryCount: number;
  onOpenLedger: () => void;
  onRestartWalkthrough: () => void;
  onRequestDeleteAccount: () => void;
}

const MONTH_ABBR = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function resolveProviderLabel(user: User | null): string {
  const providerId = user?.providerData?.[0]?.providerId;
  if (providerId === 'apple.com') return 'Apple';
  if (providerId === 'password') return 'Email';
  if (providerId === 'google.com') return 'Google';
  return 'Google';
}

function formatMemberSince(user: User | null, profile: any | null): string | null {
  const candidates = [user?.metadata?.creationTime, profile?.createdAt];
  for (const raw of candidates) {
    if (!raw) continue;
    let date: Date | null = null;
    if (typeof raw?.toDate === 'function') {
      date = raw.toDate();
    } else if (raw instanceof Date) {
      date = raw;
    } else if (typeof raw?.seconds === 'number') {
      date = new Date(raw.seconds * 1000);
    } else if (typeof raw === 'string' || typeof raw === 'number') {
      date = new Date(raw);
    }
    if (date && !Number.isNaN(date.getTime())) {
      return `${MONTH_ABBR[date.getMonth()]} ${date.getFullYear()}`;
    }
  }
  return null;
}

function formatConsentLabel(state: AnalyticsConsentState): string {
  if (state === 'granted') return 'Analytics: Enabled';
  if (state === 'denied') return 'Analytics: Declined';
  return 'Analytics: Pending';
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => el.getAttribute('aria-hidden') !== 'true');
}

export const AccountModal: React.FC<AccountModalProps> = ({
  isOpen,
  onClose,
  user,
  profile,
  isAdmin,
  tokenBalance,
  activeDeepWebSession,
  activeProjectsCount,
  trashedProjectsCount,
  stackCount,
  markersCount,
  libraryCount,
  onOpenLedger,
  onRestartWalkthrough,
  onRequestDeleteAccount,
}) => {
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const skipFocusRestoreRef = useRef(false);

  const [isReadyChimeEnabled, setIsReadyChimeEnabled] = useState<boolean>(() =>
    getReadyChimeEnabled()
  );
  const [consentState, setConsentState] = useState<AnalyticsConsentState>(() =>
    analyticsService.getConsentState()
  );

  useEffect(() => subscribeReadyChimePreference(setIsReadyChimeEnabled), []);

  useEffect(() => {
    if (!isOpen) return;
    setConsentState(analyticsService.getConsentState());
    skipFocusRestoreRef.current = false;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusTimer = window.setTimeout(() => {
      if (dialogRef.current) {
        const focusable = getFocusableElements(dialogRef.current);
        focusable[0]?.focus();
      }
    }, 0);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = getFocusableElements(dialogRef.current);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      if (!skipFocusRestoreRef.current && previousFocusRef.current) {
        previousFocusRef.current.focus();
      }
      previousFocusRef.current = null;
    };
  }, [isOpen, onClose]);

  const handleCloseWithoutFocusRestore = (action: () => void) => {
    skipFocusRestoreRef.current = true;
    onClose();
    action();
  };

  if (!isOpen || !user) return null;

  const displayName = user.displayName || profile?.displayName || '';
  const monogram = getAccountMonogram(displayName, user.email);
  const providerLabel = resolveProviderLabel(user);
  const memberSince = formatMemberSince(user, profile);
  const onboardingStatus = evaluateOnboardingStatus(profile?.onboardingProgress);
  const isProtected = isAdmin || isProtectedAdminIdentity(user.uid, user.email);
  const remainingDeepWeb = Math.max(0, activeDeepWebSession?.remainingMessages ?? 0);

  return (
    <AnimatePresence>
      <ModalBackdrop className="z-[1000]" onClick={onClose}>
        <ModalContainer
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="account-modal-title"
          data-testid="account-modal"
          className="text-left"
        >
          <ModalHeader className="shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span
                aria-hidden="true"
                className="material-symbols-outlined text-primary !text-[18px] shrink-0"
              >
                manage_accounts
              </span>
              <h3 id="account-modal-title" className={MODAL_TITLE_CLASS}>
                Account
              </h3>
            </div>
            <ModalCloseButton onClick={onClose} ariaLabel="Close account dialog" />
          </ModalHeader>

          <ModalBody className="flex-1 min-h-0 space-y-4 overflow-y-auto">
            {/* Section 1: Profile & Wallet */}
            <ModalReceiptCard data-testid="account-profile-card">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  aria-hidden="true"
                  className={`w-10 h-10 rounded-full ${SurfaceBorderTokens.interactiveChrome} text-zinc-100 text-sm font-medium tracking-tight flex items-center justify-center shrink-0 select-none`}
                >
                  {monogram}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    {displayName ? (
                      <p className="text-sm font-medium text-white truncate">{displayName}</p>
                    ) : (
                      <p className="text-sm font-medium text-white truncate">{user.email}</p>
                    )}
                    {isAdmin && (
                      <Pill tone="primary" size="xs" className="shrink-0">
                        Admin
                      </Pill>
                    )}
                  </div>
                  {displayName && (
                    <p className="text-xs text-zinc-400 truncate">{user.email}</p>
                  )}
                </div>
              </div>

              <ModalReceiptRow
                divided
                label="Sign-In Method"
                value={providerLabel}
                data-testid="account-provider-row"
              />

              {memberSince && (
                <ModalReceiptRow
                  divided
                  label="Member Since"
                  value={memberSince}
                  data-testid="account-member-since-row"
                />
              )}

              {!isAdmin && (
                <ModalReceiptRow
                  divided
                  label="Token Balance"
                  value={`${tokenBalance}T`}
                  data-testid="account-token-balance-row"
                />
              )}

              {remainingDeepWeb > 0 && (
                <ModalReceiptRow
                  divided
                  label="Deep Web Pass"
                  value={`${remainingDeepWeb}/3 questions left`}
                  data-testid="account-deepweb-pass-row"
                />
              )}
            </ModalReceiptCard>

            {/* Section 2: Your Collection */}
            <div className="space-y-1.5">
              <h4 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                Your Collection
              </h4>
              <ModalReceiptCard data-testid="account-collection-card">
                <ModalReceiptRow
                  label="Zcenes"
                  value={
                    trashedProjectsCount > 0
                      ? `${activeProjectsCount} (${trashedProjectsCount} in Trash)`
                      : activeProjectsCount
                  }
                  data-testid="account-zcenes-count"
                />
                <ModalReceiptRow
                  divided
                  label="My Stack"
                  value={stackCount}
                  data-testid="account-stack-count"
                />
                <ModalReceiptRow
                  divided
                  label="Markers"
                  value={`${markersCount} / 5`}
                  data-testid="account-markers-count"
                />
                <ModalReceiptRow
                  divided
                  label="Imported Library"
                  value={
                    libraryCount > 0
                      ? `${libraryCount.toLocaleString()} artists`
                      : 'Not imported'
                  }
                  data-testid="account-library-count"
                />
              </ModalReceiptCard>
            </div>

            {/* Section 3: Preferences */}
            <div className="space-y-1.5">
              <h4 className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                Preferences
              </h4>
              <div
                data-testid="account-preferences-card"
                className="bg-zinc-950/80 border border-zinc-800 rounded-xl divide-y divide-zinc-800/80"
              >
                <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-200 whitespace-nowrap">
                      Ready Chime
                    </p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Play a chime when curation finishes in the background.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isReadyChimeEnabled}
                    aria-label="Ready Chime"
                    data-testid="account-ready-chime-toggle"
                    onClick={() => {
                      const next = !isReadyChimeEnabled;
                      setReadyChimeEnabled(next);
                      setIsReadyChimeEnabled(next);
                      if (next) {
                        unlockAudioContext();
                        playReadyChime({ force: true });
                      }
                    }}
                    className="inline-flex items-center justify-center rounded-full shrink-0 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary/70"
                  >
                    <Pill
                      data-testid="account-ready-chime-badge"
                      tone="neutral"
                      variant="outlined"
                      size="xs"
                      mono
                      className={`shrink-0 whitespace-nowrap ${
                        isReadyChimeEnabled
                          ? 'bg-zinc-800 border-zinc-600 text-zinc-100'
                          : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                      }`}
                    >
                      {isReadyChimeEnabled ? 'On' : 'Off'}
                    </Pill>
                  </button>
                </div>

                <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-200">Walkthrough</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      {onboardingStatus.completedCount}/{onboardingStatus.totalSteps} steps completed
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="account-restart-walkthrough-btn"
                    onClick={() => handleCloseWithoutFocusRestore(onRestartWalkthrough)}
                    className="cursor-pointer whitespace-nowrap"
                  >
                    Restart
                  </Button>
                </div>

                <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-zinc-200">Cookie Settings</p>
                    <p className="text-xs text-zinc-400 leading-relaxed" data-testid="account-cookie-status">
                      {formatConsentLabel(consentState)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="account-cookie-settings-btn"
                    onClick={() =>
                      handleCloseWithoutFocusRestore(() => {
                        if (typeof window !== 'undefined') {
                          window.dispatchEvent(new CustomEvent(OPEN_COOKIE_SETTINGS_EVENT));
                        }
                      })
                    }
                    className="cursor-pointer whitespace-nowrap"
                  >
                    Manage
                  </Button>
                </div>
              </div>
            </div>

            {/* Section 4: Danger Zone (strictly hidden for Admin / protected admin identity) */}
            {!isProtected && (
              <div className="space-y-1.5" data-testid="account-danger-zone">
                <h4 className="text-[10px] font-semibold uppercase tracking-widest text-red-400/80">
                  Danger Zone
                </h4>
                <div className="rounded-xl border border-red-500/25 bg-red-500/[0.04] p-3.5 sm:p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-red-400">Delete Account</p>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Permanently erase your Zcenes, Zines, Stack, Markers, and credentials.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    data-testid="account-delete-btn"
                    onClick={() => handleCloseWithoutFocusRestore(onRequestDeleteAccount)}
                    className="cursor-pointer whitespace-nowrap"
                  >
                    Delete
                  </Button>
                </div>
              </div>
            )}
          </ModalBody>

          <ModalFooter
            className="shrink-0"
            leftAction={
              <ModalFooterLink
                data-testid="account-ledger-link"
                onClick={() => handleCloseWithoutFocusRestore(onOpenLedger)}
              >
                Discovery Ledger
              </ModalFooterLink>
            }
          >
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={onClose}
              className="cursor-pointer whitespace-nowrap"
            >
              Done
            </Button>
          </ModalFooter>
        </ModalContainer>
      </ModalBackdrop>
    </AnimatePresence>
  );
};

export default AccountModal;
