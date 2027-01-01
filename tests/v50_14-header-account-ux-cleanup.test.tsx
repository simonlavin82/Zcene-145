import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, within, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Header from '../components/Header';
import HomePage from '../components/HomePage';
import { AccountMenu, getAccountMonogram, OPEN_ACCOUNT_MODAL_EVENT } from '../components/AccountMenu';
import { AccountModal } from '../components/AccountModal';
import { OPEN_COOKIE_SETTINGS_EVENT } from '../components/CookieConsent';
import { MyStackDialog } from '../components/SharedModals';
import { ADMIN_EMAIL, ADMIN_UID } from '../shared/tokenEconomy';
import { __resetCurationNotifierForTests, getReadyChimeEnabled } from '../utils/curationNotifier';

const readRepoFile = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('V50.14: Header, Sign-In CTAs, AccountMenu & AccountModal UX Cleanup', () => {
  beforeEach(() => {
    __resetCurationNotifierForTests();
    localStorage.clear();
    if (typeof HTMLElement.prototype.scrollTo !== 'function') {
      HTMLElement.prototype.scrollTo = vi.fn();
    }
  });

  describe('getAccountMonogram helper', () => {
    it('derives clean 1-2 char uppercase monograms from displayName or email', () => {
      expect(getAccountMonogram('Simon Lavin', 'simon@example.com')).toBe('SL');
      expect(getAccountMonogram('Simon Peter Lavin', 'simon@example.com')).toBe('SL');
      expect(getAccountMonogram('Simon', 's@example.com')).toBe('SI');
      expect(getAccountMonogram('', 'simon.lavin1@gmail.com')).toBe('SL');
      expect(getAccountMonogram(null, 'zcene@gmail.com')).toBe('ZC');
      expect(getAccountMonogram(null, null)).toBe('U');
    });
  });

  describe('Signed-Out & Signed-In Header Matrix (Desktop + Mobile)', () => {
    it('Landing (HomePage) removes legacy Merch & Support header CTA, uses direct Sign in button when signed out, and renders monogram without photoURL or green dot when signed in', () => {
      const onLogin = vi.fn();
      const { rerender } = render(
        <HomePage
          onNavigate={vi.fn()}
          hasExistingGraph={false}
          isActive={true}
          user={null}
          isAuthInitialized={true}
          onLogin={onLogin}
          onLogout={vi.fn()}
        />
      );

      expect(screen.queryByRole('button', { name: /Merch & Support/i })).not.toBeInTheDocument();
      const signInBtn = screen.getByTestId('header-sign-in-btn');
      expect(signInBtn).toHaveTextContent(/^Sign in$/);
      expect(signInBtn.className).toContain('rounded-xl');
      expect(signInBtn.className).not.toContain('rounded-full');
      expect(signInBtn.querySelector('svg')).toBeNull();
      expect(screen.queryByTestId('header-mobile-menu-button')).not.toBeInTheDocument();

      fireEvent.click(signInBtn);
      expect(onLogin).toHaveBeenCalledTimes(1);

      rerender(
        <HomePage
          onNavigate={vi.fn()}
          hasExistingGraph={true}
          isActive={true}
          user={{
            uid: 'user-1',
            email: 'simon.lavin1@gmail.com',
            displayName: 'Simon Lavin',
            photoURL: 'https://lh3.googleusercontent.com/example.jpg',
          } as any}
          isAuthInitialized={true}
          onLogin={onLogin}
          onLogout={vi.fn()}
          tokenBalance={42}
        />
      );

      const trigger = screen.getByTestId('account-menu-trigger');
      expect(trigger).toHaveTextContent('SL');
      expect(trigger.querySelector('img')).toBeNull();
      expect(trigger.className).toContain('rounded-full');
      expect(trigger.className).not.toContain('border-primary');
      expect(trigger.parentElement?.querySelector('.bg-green-500')).toBeNull();
    });

    it('Shared /z/:id signed-out header shows utility overflow menu (Help, Terms & Privacy, Cookie Settings) beside Sign in on desktop and adds Share above a divider on mobile', () => {
      const onNavigate = vi.fn();
      const onShare = vi.fn();
      const onLogin = vi.fn();
      const cookieSpy = vi.fn();
      window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, cookieSpy);

      try {
        const { rerender } = render(
          <Header
            user={null}
            view="graph"
            projectName="SPACED"
            isGuest={true}
            isSmallScreen={false}
            isMagazineViewOpen={false}
            stackCount={0}
            isStackNew={false}
            onOpenStack={vi.fn()}
            onShare={onShare}
            onNavigate={onNavigate}
            onLogin={onLogin}
            onLogout={vi.fn()}
            onDeleteAccount={vi.fn()}
            isProfileOpen={false}
            setIsProfileOpen={vi.fn()}
            isDeleteAccountModalOpen={false}
            setIsDeleteAccountModalOpen={vi.fn()}
            isMenuOpen={false}
            setIsMenuOpen={vi.fn()}
          />
        );

        // Desktop: standalone Share button + utility menu + Sign in
        expect(screen.getByTitle('Share Zcene')).toBeInTheDocument();
        expect(screen.getByTestId('header-sign-in-btn')).toHaveTextContent(/^Sign in$/);
        const menuTrigger = screen.getByTestId('header-mobile-menu-button');
        expect(menuTrigger).toHaveAttribute('aria-haspopup', 'menu');
        expect(menuTrigger).toHaveAttribute('aria-expanded', 'false');

        fireEvent.click(menuTrigger);
        expect(menuTrigger).toHaveAttribute('aria-expanded', 'true');
        const desktopMenu = screen.getByRole('menu');
        const desktopItems = within(desktopMenu).getAllByRole('menuitem');
        expect(desktopItems.map((el) => el.textContent?.trim())).toEqual([
          'helpHelp',
          'policyTerms & Privacy',
          'securityCookie Settings',
        ]);
        expect(desktopMenu.querySelectorAll('.border-t').length).toBe(0);

        fireEvent.click(screen.getByTestId('guest-utility-cookie-btn'));
        expect(cookieSpy).toHaveBeenCalledTimes(1);

        // Mobile: Share moves into utility menu above divider
        rerender(
          <Header
            user={null}
            view="graph"
            projectName="SPACED"
            isGuest={true}
            isSmallScreen={true}
            isMagazineViewOpen={false}
            stackCount={0}
            isStackNew={false}
            onOpenStack={vi.fn()}
            onShare={onShare}
            onNavigate={onNavigate}
            onLogin={onLogin}
            onLogout={vi.fn()}
            onDeleteAccount={vi.fn()}
            isProfileOpen={false}
            setIsProfileOpen={vi.fn()}
            isDeleteAccountModalOpen={false}
            setIsDeleteAccountModalOpen={vi.fn()}
            isMenuOpen={false}
            setIsMenuOpen={vi.fn()}
          />
        );

        expect(screen.queryByTitle('Share Zcene')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTestId('header-mobile-menu-button'));
        const mobileMenu = screen.getByRole('menu');
        const mobileItems = within(mobileMenu).getAllByRole('menuitem');
        expect(mobileItems.map((el) => el.textContent?.trim())).toEqual([
          'shareShare',
          'helpHelp',
          'policyTerms & Privacy',
          'securityCookie Settings',
        ]);
        expect(mobileMenu.querySelectorAll('.border-t').length).toBe(1);
      } finally {
        window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, cookieSpy);
      }
    });

    it('AccountMenu supports ARIA semantics, ArrowDown/ArrowUp/Home/End cycling, Escape focus restoration, and omits Google photoURL', async () => {
      const Wrapper = () => {
        const [isOpen, setIsOpen] = React.useState(false);
        return (
          <AccountMenu
            user={{
              uid: 'u-1',
              email: 'simon.lavin1@gmail.com',
              displayName: 'Simon Lavin',
              photoURL: 'https://lh3.googleusercontent.com/avatar.jpg',
            } as any}
            isAdmin={false}
            isOpen={isOpen}
            setIsOpen={setIsOpen}
            onLogout={vi.fn()}
            onNavigate={vi.fn()}
            tokenBalance={58}
          />
        );
      };

      render(<Wrapper />);
      const trigger = screen.getByTestId('account-menu-trigger');
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(trigger.querySelector('img')).toBeNull();
      expect(trigger).toHaveTextContent('SL');

      fireEvent.click(trigger);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      const menu = screen.getByRole('menu');
      const items = within(menu).getAllByRole('menuitem');
      expect(items).toHaveLength(7);
      expect(menu).toHaveTextContent(/Signed In As/i);
      expect(within(menu).queryByText('Instagram')).not.toBeInTheDocument();
      expect(within(menu).queryByText('Delete Account')).not.toBeInTheDocument();
      expect(within(menu).queryByText('Ready Chime')).not.toBeInTheDocument();
      expect(within(menu).queryByText('Restart Walkthrough')).not.toBeInTheDocument();
      const topUpBtn = screen.getByTestId('profile-topup-btn');
      expect(topUpBtn.className).toContain('text-zinc-400');
      expect(topUpBtn.className).not.toContain('text-primary');
      expect(screen.queryByTestId('profile-topup-badge')).not.toBeInTheDocument();

      fireEvent.keyDown(document, { key: 'ArrowDown' });
      expect(document.activeElement).toBe(items[0]);
      fireEvent.keyDown(document, { key: 'End' });
      expect(document.activeElement).toBe(items[items.length - 1]);
      fireEvent.keyDown(document, { key: 'Home' });
      expect(document.activeElement).toBe(items[0]);
      fireEvent.keyDown(document, { key: 'Escape' });

      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      expect(document.activeElement).toBe(trigger);
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });
    });

    it('AccountMenu dispatches OPEN_ACCOUNT_MODAL_EVENT when Account row is clicked', () => {
      const spy = vi.fn();
      window.addEventListener(OPEN_ACCOUNT_MODAL_EVENT, spy);
      try {
        render(
          <AccountMenu
            user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
            isAdmin={false}
            isOpen={true}
            setIsOpen={vi.fn()}
            onLogout={vi.fn()}
            onNavigate={vi.fn()}
          />
        );
        fireEvent.click(screen.getByTestId('profile-account-btn'));
        expect(spy).toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener(OPEN_ACCOUNT_MODAL_EVENT, spy);
      }
    });
  });

  describe('AccountModal', () => {
    it('renders hydrated identity, provider, member-since, quiet wallet row, middot-free collection counts, preferences, and Danger Zone for standard users', () => {
      const onClose = vi.fn();
      const onOpenLedger = vi.fn();
      const onRestartWalkthrough = vi.fn();
      const onRequestDeleteAccount = vi.fn();
      const cookieSpy = vi.fn();
      window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, cookieSpy);

      try {
        render(
          <AccountModal
            isOpen={true}
            onClose={onClose}
            user={{
              uid: 'fan-1',
              email: 'simon.lavin1@gmail.com',
              displayName: 'Simon Lavin',
              providerData: [{ providerId: 'google.com' }],
              metadata: { creationTime: '2026-12-01T10:00:00.000Z' },
            } as any}
            profile={{ onboardingProgress: { step1: true, step2: true } }}
            isAdmin={false}
            tokenBalance={58}
            activeDeepWebSession={{ sessionId: 's1', remainingMessages: 2 }}
            activeProjectsCount={3}
            trashedProjectsCount={1}
            stackCount={4}
            markersCount={2}
            libraryCount={1084}
            onOpenLedger={onOpenLedger}
            onRestartWalkthrough={onRestartWalkthrough}
            onRequestDeleteAccount={onRequestDeleteAccount}
          />
        );

        const dialog = screen.getByTestId('account-modal');
        expect(dialog).toHaveAttribute('role', 'dialog');
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(dialog.textContent).not.toContain('·');
        expect(screen.getByTestId('account-provider-row')).toHaveTextContent('Google');
        expect(screen.getByTestId('account-member-since-row')).toHaveTextContent('Dec 2026');
        const tokenBalanceRow = screen.getByTestId('account-token-balance-row');
        expect(tokenBalanceRow).toHaveTextContent('Token Balance58T');
        expect(screen.queryByTestId('account-topup-link')).not.toBeInTheDocument();
        expect(tokenBalanceRow.innerHTML).not.toContain('text-primary');
        expect(screen.getByTestId('account-deepweb-pass-row')).toHaveTextContent('2/3 questions left');
        expect(screen.getByTestId('account-zcenes-count')).toHaveTextContent('3 (1 in Trash)');
        expect(screen.getByTestId('account-stack-count')).toHaveTextContent('4');
        expect(screen.getByTestId('account-markers-count')).toHaveTextContent('2 / 5');
        expect(screen.getByTestId('account-library-count')).toHaveTextContent('1,084 artists');
        expect(screen.getByTestId('account-preferences-card')).toHaveTextContent('2/5 steps completed');
        expect(screen.getByTestId('account-danger-zone')).toBeInTheDocument();

        // Scrollable body check for short mobile viewports
        const body = dialog.querySelector('.overflow-y-auto');
        expect(body).not.toBeNull();
        expect(body?.className).toContain('flex-1');
        expect(body?.className).toContain('min-h-0');

        // Ready Chime toggle works
        expect(getReadyChimeEnabled()).toBe(true);
        fireEvent.click(screen.getByTestId('account-ready-chime-toggle'));
        expect(getReadyChimeEnabled()).toBe(false);

        // Actions close modal and trigger callbacks
        fireEvent.click(screen.getByTestId('account-cookie-settings-btn'));
        expect(cookieSpy).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByTestId('account-restart-walkthrough-btn'));
        expect(onRestartWalkthrough).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByTestId('account-delete-btn'));
        expect(onRequestDeleteAccount).toHaveBeenCalledTimes(1);

        fireEvent.click(screen.getByTestId('account-ledger-link'));
        expect(onOpenLedger).toHaveBeenCalledTimes(1);
      } finally {
        window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, cookieSpy);
      }
    });

    it('strictly hides Danger Zone and Token Balance for protected Admin identity and closes on Escape', () => {
      const onClose = vi.fn();
      render(
        <AccountModal
          isOpen={true}
          onClose={onClose}
          user={{
            uid: ADMIN_UID,
            email: ADMIN_EMAIL,
            displayName: 'Zcene Admin',
          } as any}
          profile={{}}
          isAdmin={true}
          tokenBalance={999}
          activeProjectsCount={5}
          trashedProjectsCount={0}
          stackCount={0}
          markersCount={0}
          libraryCount={0}
          onOpenLedger={vi.fn()}
          onRestartWalkthrough={vi.fn()}
          onRequestDeleteAccount={vi.fn()}
        />
      );

      expect(screen.queryByTestId('account-danger-zone')).not.toBeInTheDocument();
      expect(screen.queryByTestId('account-token-balance-row')).not.toBeInTheDocument();
      expect(screen.getByTestId('account-library-count')).toHaveTextContent('Not imported');
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  describe('Doorway icon removal & zero em-dash hygiene', () => {
    it('strips doorway icons from all Sign in / Sign in to save CTAs while preserving Sign Out icon', () => {
      const accountMenuSrc = readRepoFile('components/AccountMenu.tsx');
      const graphPageSrc = readRepoFile('components/GraphPage.tsx');
      const detailsPanelSrc = readRepoFile('components/DetailsPanel.tsx');
      const homePageSrc = readRepoFile('components/HomePage.tsx');
      const accountModalSrc = readRepoFile('components/AccountModal.tsx');
      const firebaseSrc = readRepoFile('services/firebase.ts');
      const cookieConsentSrc = readRepoFile('components/CookieConsent.tsx');

      expect(accountMenuSrc).not.toMatch(/>\s*login\s*</);
      expect(accountMenuSrc).toMatch(/>\s*logout\s*</);
      expect(graphPageSrc).not.toContain('polyline points="10 17 15 12 10 7"');
      expect(detailsPanelSrc).not.toContain('polyline points="10 17 15 12 10 7"');
      expect(homePageSrc).not.toContain('Merch & Support');
      expect(homePageSrc).not.toMatch(/>\s*login\s*</);
      expect(firebaseSrc).toContain("prompt: 'select_account'");
      expect(cookieConsentSrc).toContain('via Cookie Settings in the footer or menu.');

      for (const src of [accountMenuSrc, accountModalSrc]) {
        expect(src).not.toContain('—');
      }
    });

    it('guards handleViewChange with user || auth.currentUser so HomePage post-login navigation never triggers a duplicate signInWithPopup', () => {
      const appSrc = readRepoFile('App.tsx');
      expect(appSrc).toContain('if (newView === View.Graph && !(user || auth.currentUser))');

      // Simulate stale pre-login closure where React `user` is still null after signInWithGoogle() resolved
      const reactUser = null;
      const authCurrentUser = { uid: 'uid-after-popup' };
      const triggerLoginPopup = vi.fn();
      const navigateTo = vi.fn();

      const handleViewChangeSim = (newView: string) => {
        if (newView === 'graph' && !(reactUser || authCurrentUser)) {
          triggerLoginPopup();
          return;
        }
        navigateTo(newView === 'graph' ? '/app' : '/crates');
      };

      handleViewChangeSim('graph');
      expect(triggerLoginPopup).not.toHaveBeenCalled();
      expect(navigateTo).toHaveBeenCalledWith('/app');
    });

    it('renders My Stack header trigger without a ContextualIndicator badge on desktop and mobile when stackCount > 0 while preserving modal title count', () => {
      const { rerender, unmount } = render(
        <Header
          user={{ uid: 'u-stack', email: 'fan@zcene.online', displayName: 'Fan User' } as any}
          view="graph"
          projectName="Massive Attack"
          isSmallScreen={false}
          isMagazineViewOpen={false}
          stackCount={3}
          isStackNew={true}
          onOpenStack={vi.fn()}
          onShare={vi.fn()}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );

      const desktopStackBtn = screen.getByTitle('My Stack');
      expect(desktopStackBtn).toHaveTextContent(/My Stack$/);
      expect(desktopStackBtn.textContent).not.toContain('3');

      rerender(
        <Header
          user={{ uid: 'u-stack', email: 'fan@zcene.online', displayName: 'Fan User' } as any}
          view="graph"
          projectName="Massive Attack"
          isSmallScreen={true}
          isMagazineViewOpen={false}
          stackCount={3}
          isStackNew={true}
          onOpenStack={vi.fn()}
          onShare={vi.fn()}
          onNavigate={vi.fn()}
          onLogout={vi.fn()}
          onDeleteAccount={vi.fn()}
          isProfileOpen={false}
          setIsProfileOpen={vi.fn()}
          isDeleteAccountModalOpen={false}
          setIsDeleteAccountModalOpen={vi.fn()}
          isMenuOpen={false}
          setIsMenuOpen={vi.fn()}
        />
      );

      fireEvent.click(screen.getByTestId('header-mobile-menu-button'));
      const mobileStackItem = screen.getByRole('menuitem', { name: /My Stack/i });
      expect(mobileStackItem.textContent).toContain('My Stack');
      expect(mobileStackItem.textContent).not.toContain('3');
      unmount();

      render(
        <MyStackDialog
          isOpen={true}
          onClose={vi.fn()}
          stack={[
            { docId: 's1', id: 'my-darkest-days', name: 'My Darkest Days', type: 'artist', timestamp: 3 },
            { docId: 's2', id: 'evans-blue', name: 'Evans Blue', type: 'artist', timestamp: 2 },
            { docId: 's3', id: 'art-of-dying', name: 'Art of Dying', type: 'artist', timestamp: 1 },
          ]}
          onRemove={vi.fn()}
          onView={vi.fn()}
          onAddArtist={vi.fn()}
          seedArtists={[]}
        />
      );
      expect(screen.getByText('My Stack (3)')).toBeInTheDocument();
    });
  });
});
