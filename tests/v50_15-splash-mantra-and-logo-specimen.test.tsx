import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import {
  SplashScreen,
  ZceneSplashLockup,
  SPLASH_MANTRA_TERMS,
} from '../components/SplashScreen';
import { StyleGuidePage } from '../components/DesignSystem';
import Header from '../components/Header';
import HomePage from '../components/HomePage';

let mockReducedMotion = false;

vi.mock('motion/react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('motion/react')>();
  return {
    ...actual,
    useReducedMotion: () => mockReducedMotion,
  };
});

vi.mock('firebase/functions', () => ({
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  appCheck: null,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: vi.fn().mockResolvedValue({ docs: [], forEach: () => {} }),
  getDoc: vi.fn().mockResolvedValue({ exists: () => false, data: () => ({}) }),
  setDoc: vi.fn().mockResolvedValue(undefined),
  updateDoc: vi.fn().mockResolvedValue(undefined),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
  query: vi.fn((ref) => ref),
  orderBy: vi.fn(),
  limit: vi.fn(),
  where: vi.fn(),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) }),
    now: () => ({ toMillis: () => Date.now(), seconds: Math.floor(Date.now() / 1000) }),
  },
}));

const baseStyleGuideProps = () => ({
  onNavigate: vi.fn(),
  onNavigateMenu: vi.fn(),
  isActive: true,
  profile: { tokenBalance: 50 },
  onUpdateProfile: vi.fn(),
  user: { uid: 'u-admin', email: 'zcene.online@gmail.com' } as any,
  onLogoClick: vi.fn(),
  isSmallScreen: false,
  stackCount: 0,
  isStackNew: false,
  onOpenStack: vi.fn(),
  onLogout: vi.fn(),
  onDeleteAccount: vi.fn(),
  isAdmin: true,
  isProfileOpen: false,
  setIsProfileOpen: vi.fn(),
  isDeleteAccountModalOpen: false,
  setIsDeleteAccountModalOpen: vi.fn(),
  isMenuOpen: false,
  setIsMenuOpen: vi.fn(),
  tokenBalance: 50,
});

describe('SplashScreen mantra lockup & /design Logo specimen', () => {
  const originalMatchMedia = window.matchMedia;

  afterEach(() => {
    mockReducedMotion = false;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: originalMatchMedia,
    });
  });

  it('renders SCENE | ZINE | ZCENE with HairlineRow dividers, optical compensation, and print:hidden on SplashScreen', () => {
    expect(SPLASH_MANTRA_TERMS).toEqual(['SCENE', 'ZINE', 'ZCENE']);

    render(<SplashScreen />);
    const status = screen.getByRole('status');
    expect(status.className).toContain('print:hidden');
    expect(status.getAttribute('aria-label')).toBe('Loading Zcene...');

    const mantra = screen.getByTestId('zcene-splash-mantra');
    expect(mantra.getAttribute('data-reduced-motion')).toBe('false');
    expect(mantra.className).toContain('-mt-1.5 sm:-mt-2');
    expect(mantra.className.split(/\s+/)).not.toContain('mt-2');

    const hairlines = mantra.querySelectorAll('[data-hairline="true"]');
    expect(hairlines).toHaveLength(2);
    hairlines.forEach((line) => {
      expect(line.className).toContain('border-l');
      expect(line.className).toContain('border-zinc-700/80');
    });

    const hairlineRow = mantra.firstElementChild as HTMLElement;
    expect(hairlineRow.className).toContain('gap-3');
    expect(hairlineRow.className).toContain('font-mono');
    expect(hairlineRow.className).toContain('text-[11px]');
    expect(hairlineRow.className).toContain('font-medium');
    expect(hairlineRow.className).toContain('uppercase');
    expect(hairlineRow.className).toContain('tracking-[0.28em]');
    expect(hairlineRow.className).toContain('text-zinc-500');

    for (const term of ['SCENE', 'ZINE', 'ZCENE']) {
      const termEl = within(mantra).getByText(term);
      expect(termEl.className).toContain('-mr-[0.28em]');
    }
    expect(mantra.textContent).not.toContain('\u2014');
  });

  it('respects prefers-reduced-motion in ZceneSplashLockup and SplashScreen source', () => {
    mockReducedMotion = true;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: query.includes('prefers-reduced-motion'),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });

    render(<ZceneSplashLockup animateMantra={true} />);
    const mantra = screen.getByTestId('zcene-splash-mantra');
    expect(mantra.getAttribute('data-reduced-motion')).toBe('true');

    const splashSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/SplashScreen.tsx'),
      'utf8'
    );
    expect(splashSrc).toContain('useReducedMotion');
    expect(splashSrc).toContain('duration: 0.3');
    expect(splashSrc).toContain('duration: 0.5');
    expect(splashSrc).toContain('duration: 0');
    expect(splashSrc).not.toContain('\u2014');
  });

  it('renders a print-preserved live Splash / Loading Lockup specimen inside /design #logo with hairline footer separators and zero em-dashes', () => {
    const { container } = render(<StyleGuidePage {...baseStyleGuideProps()} />);
    const logoSection = container.querySelector('#logo');
    expect(logoSection).not.toBeNull();

    const specimen = within(logoSection as HTMLElement).getByTestId('design-system-splash-specimen');
    expect(specimen.className).toContain('print-preserve-surface');
    expect(specimen.className).toContain('zcene-print-keep');

    const lockup = within(specimen).getByTestId('zcene-splash-lockup');
    expect(lockup).toBeInTheDocument();
    expect(within(lockup).getByText('SCENE')).toBeInTheDocument();
    expect(within(lockup).getByText('ZINE')).toBeInTheDocument();
    expect(within(lockup).getByText('ZCENE')).toBeInTheDocument();

    const footerHeading = within(specimen).getByText(
      'Splash / Loading Lockup (Auth, Crates Sync & Beta Gate)'
    );
    const footer = footerHeading.parentElement as HTMLElement;
    expect(footer.querySelectorAll('[data-hairline="true"]').length).toBeGreaterThanOrEqual(3);
    expect(footer.textContent).not.toContain('•');
    expect(specimen.textContent).not.toContain('\u2014');

    const dsSrc = fs.readFileSync(
      path.resolve(__dirname, '../components/DesignSystem.tsx'),
      'utf8'
    );
    const markerIdx = dsSrc.indexOf('data-testid="design-system-splash-specimen"');
    expect(markerIdx).toBeGreaterThan(-1);
    const specimenSlice = dsSrc.slice(markerIdx, markerIdx + 2000);
    expect(specimenSlice).not.toContain('\u2014');
    expect(specimenSlice).not.toContain('•');

    expect(
      within(logoSection as HTMLElement).getByText('Root Views Only (Landing / & /crates)')
    ).toBeInTheDocument();
    expect(within(logoSection as HTMLElement).queryByText('Own Music Discovery')).not.toBeInTheDocument();
    expect(logoSection?.textContent).not.toContain('•');
    expect(logoSection?.textContent).not.toContain('\u2014');
  });

  it('renders identical semantic BrandHeaderLogo (h-8 w-auto) on /crates Header and / HomePage without tagline or mantra', () => {
    const onLogoClick = vi.fn();
    const { unmount } = render(
      <Header
        user={{ uid: 'u-1', email: 'listener@zcene.online' } as any}
        onLogoClick={onLogoClick}
        view="dashboard"
        isSmallScreen={false}
        isMagazineViewOpen={false}
        stackCount={0}
        isStackNew={false}
        onOpenStack={vi.fn()}
        onNavigate={vi.fn()}
        onLogout={vi.fn()}
        onDeleteAccount={vi.fn()}
        isAdmin={false}
        isProfileOpen={false}
        setIsProfileOpen={vi.fn()}
        isDeleteAccountModalOpen={false}
        setIsDeleteAccountModalOpen={vi.fn()}
        isMenuOpen={false}
        setIsMenuOpen={vi.fn()}
        tokenBalance={10}
      />
    );

    const cratesLogo = screen.getByLabelText('Logo');
    expect(cratesLogo.tagName).toBe('BUTTON');
    expect(cratesLogo.getAttribute('type')).toBe('button');
    expect(cratesLogo.getAttribute('title')).toBe('Back to landing');
    expect(cratesLogo.className).toContain('h-9');
    expect(cratesLogo.className).toContain('focus-visible:ring-2');
    expect(cratesLogo.querySelector('svg')?.getAttribute('class')).toContain('h-8 w-auto text-primary');
    expect(screen.queryByText('Own Music Discovery')).not.toBeInTheDocument();
    expect(screen.queryByText('SCENE')).not.toBeInTheDocument();
    expect(screen.queryByText('ZINE')).not.toBeInTheDocument();
    expect(screen.queryByText('ZCENE')).not.toBeInTheDocument();
    unmount();

    const originalScrollTo = HTMLElement.prototype.scrollTo;
    HTMLElement.prototype.scrollTo = vi.fn();
    try {
      render(
        <HomePage
          onNavigate={vi.fn()}
          isActive={true}
          user={null}
          isAuthInitialized={true}
          onLogin={vi.fn()}
          onLogout={vi.fn()}
        />
      );

      const homeLogo = screen.getByLabelText('Logo');
      expect(homeLogo.tagName).toBe('BUTTON');
      expect(homeLogo.getAttribute('type')).toBe('button');
      expect(homeLogo.getAttribute('title')).toBe('Back to top');
      expect(homeLogo.className).toContain('h-9');
      expect(homeLogo.className).toContain('focus-visible:ring-2');
      expect(homeLogo.querySelector('svg')?.getAttribute('class')).toContain('h-8 w-auto text-primary');
      // Hero headline remains intact on HomePage
      expect(screen.getByText('Own Music Discovery')).toBeInTheDocument();
    } finally {
      HTMLElement.prototype.scrollTo = originalScrollTo;
    }
  });
});
