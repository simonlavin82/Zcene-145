import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import Dashboard from '../components/Dashboard';
import Header from '../components/Header';
import {
  getCrateOuterWidthPx,
  getDefaultCrateColorForBucket,
  packCratesForRecentGrid,
} from '../utils/cratePacking';
import { zceneCategoricalPalette } from '../utils/formatters';
import { normalizeAnalyticsRoute } from '../services/analyticsEvents';
import { Project, View } from '../types';

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  getDocs: vi.fn(),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  serverTimestamp: vi.fn(() => ({ _methodName: 'serverTimestamp' })),
  query: vi.fn((ref) => ref),
  orderBy: vi.fn(),
  limit: vi.fn(),
}));

vi.mock('../hooks/useSeedImages', () => ({
  useSeedImages: () => [],
}));

vi.mock('../hooks/useDominantColor', () => ({
  useDominantColor: () => '#f6e468',
}));

const mockUser = { uid: 'user-v4911', email: 'crates@zcene.online' } as any;

const makeProject = (
  id: string,
  name: string,
  genre: string,
  updatedAt: number
): Project => ({
  id,
  name,
  seedArtists: name,
  activeNodes: [id],
  status: 'completed',
  createdAt: updatedAt,
  updatedAt,
  graphData: JSON.stringify({
    nodes: [
      { id, label: name, type: 'artist', group: 1 },
      { id: `genre-${genre.toLowerCase()}`, label: genre, type: 'genre', group: 2 },
    ],
    links: [],
  }),
});

const renderCrates = (projects: Project[], isSmallScreen = false) =>
  render(
    <Dashboard
      user={mockUser}
      projects={projects}
      stack={[]}
      isStackNew={false}
      onSelectProject={vi.fn()}
      onCreateProject={vi.fn()}
      onDeleteProject={vi.fn()}
      onTrashProject={vi.fn()}
      onRestoreProject={vi.fn()}
      onPermanentDeleteProject={vi.fn()}
      onLogoClick={vi.fn()}
      onLogout={vi.fn()}
      onDeleteAccount={vi.fn()}
      isProfileOpen={false}
      setIsProfileOpen={vi.fn()}
      isDeleteAccountModalOpen={false}
      setIsDeleteAccountModalOpen={vi.fn()}
      isSmallScreen={isSmallScreen}
      onOpenStack={vi.fn()}
      onNavigate={vi.fn()}
      isMenuOpen={false}
      setIsMenuOpen={vi.fn()}
    />
  );

const rgbToHex = (rgb: string): string => {
  const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
  if (!m) return rgb.toLowerCase();
  const toHex = (n: string) => Number(n).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`.toLowerCase();
};

describe('V49.11: Fluid Record-Shop Crates, Deterministic Genre-Hash Colors & /crates Route', () => {
  const originalInnerWidth = window.innerWidth;

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: 1440,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      writable: true,
      value: originalInnerWidth,
    });
  });

  describe('1. Crate Geometry & Horizontal Shelf Packing', () => {
    it('computes exact outer crate widths across md and xl breakpoints', () => {
      // md / lg (max 2 cols per crate)
      expect(getCrateOuterWidthPx(1, 768)).toBe(302);
      expect(getCrateOuterWidthPx(2, 768)).toBe(594);
      expect(getCrateOuterWidthPx(3, 1024)).toBe(594);
      expect(getCrateOuterWidthPx(5, 1279)).toBe(594);

      // xl+ (max 3 cols per crate)
      expect(getCrateOuterWidthPx(1, 1280)).toBe(302);
      expect(getCrateOuterWidthPx(2, 1280)).toBe(594);
      expect(getCrateOuterWidthPx(3, 1280)).toBe(886);
      expect(getCrateOuterWidthPx(6, 1440)).toBe(886);
      expect(getCrateOuterWidthPx(4, 1920)).toBe(886);
    });

    it('packs 1440px (container 1408px) anchored top-left with earliest fitting crates', () => {
      const packed = packCratesForRecentGrid({
        bucketKeys: ['A3', 'B2', 'C1', 'D2', 'E1', 'F1'],
        countsByBucket: { A3: 3, B2: 2, C1: 1, D2: 2, E1: 1, F1: 1 },
        containerWidth: 1408,
        viewportWidth: 1440,
      });

      // Row 1: A3 (886) + 32 + C1 (302) = 1220 <= 1408
      // Row 2: B2 (594) + 32 + D2 (594) = 1220 <= 1408
      // Row 3: E1 (302) + 32 + F1 (302) = 636 <= 1408
      expect(packed).toEqual(['A3', 'C1', 'B2', 'D2', 'E1', 'F1']);
    });

    it('respects 1280px (container 1248px) without overflowing 2+1+1 or 1*4 rows', () => {
      // 3 + 1 = 1220 fits; 2 + 2 = 1220 fits; 2 + 1 + 1 = 1262 does NOT fit
      const packed = packCratesForRecentGrid({
        bucketKeys: ['B2', 'C1', 'D1', 'E2', 'A3', 'F1'],
        countsByBucket: { B2: 2, C1: 1, D1: 1, E2: 2, A3: 3, F1: 1 },
        containerWidth: 1248,
        viewportWidth: 1280,
      });

      // Row 1: B2 (594) + 32 + C1 (302) = 928; +32+D1 (1262 > 1248), so Row 1 is [B2, C1]
      // Row 2: D1 (302) + 32 + E2 (594) = 928; +32+F1 (1262 > 1248), so Row 2 is [D1, E2]
      // Row 3: A3 (886) + 32 + F1 (302) = 1220 <= 1248
      expect(packed).toEqual(['B2', 'C1', 'D1', 'E2', 'A3', 'F1']);
    });

    it('packs cleanly at lg (1024px) and md (768px) tablet breakpoints', () => {
      const lgPacked = packCratesForRecentGrid({
        bucketKeys: ['R1', 'R2', 'R3', 'R4'],
        countsByBucket: { R1: 2, R2: 2, R3: 1, R4: 1 },
        containerWidth: 992,
        viewportWidth: 1024,
      });
      // Row 1: R1 (594) + 32 + R3 (302) = 928 <= 992
      // Row 2: R2 (594) + 32 + R4 (302) = 928 <= 992
      expect(lgPacked).toEqual(['R1', 'R3', 'R2', 'R4']);

      const mdPacked = packCratesForRecentGrid({
        bucketKeys: ['M1', 'M2', 'M3', 'M4'],
        countsByBucket: { M1: 2, M2: 1, M3: 1, M4: 1 },
        containerWidth: 736,
        viewportWidth: 768,
      });
      // At 736px, 2+1 = 928 overflows so M1 stays alone; M2 + M3 = 636 <= 736
      expect(mdPacked).toEqual(['M1', 'M2', 'M3', 'M4']);
    });

    it('returns original order unchanged on mobile (< 768px) or with <= 2 crates', () => {
      const keys = ['K1', 'K2', 'K3', 'K4'];
      const counts = { K1: 3, K2: 2, K3: 1, K4: 1 };
      expect(
        packCratesForRecentGrid({
          bucketKeys: keys,
          countsByBucket: counts,
          containerWidth: 358,
          viewportWidth: 390,
        })
      ).toEqual(keys);
      expect(
        packCratesForRecentGrid({
          bucketKeys: ['K1', 'K2'],
          countsByBucket: { K1: 3, K2: 1 },
          containerWidth: 1408,
          viewportWidth: 1440,
        })
      ).toEqual(['K1', 'K2']);
    });

    it('computes deterministic genre-hash fallback colors independent of position', () => {
      const idmA = getDefaultCrateColorForBucket('IDM', zceneCategoricalPalette);
      const idmB = getDefaultCrateColorForBucket('  idm ', zceneCategoricalPalette);
      expect(idmA).toBe(idmB);
      expect(zceneCategoricalPalette).toContain(idmA);
      expect(getDefaultCrateColorForBucket('IDM', [])).toBe('#71717a');
    });
  });

  describe('2. Dashboard Packing, Sort Invariants & Color Stability', () => {
    const sampleProjects: Project[] = [
      // Crate 1 (most recent, 3 cards -> 886px): POST HARDCORE
      makeProject('p1', 'Zeta Band', 'Post Hardcore', 9000),
      makeProject('p2', 'Echo Band', 'Post Hardcore', 8900),
      makeProject('p3', 'Delta Band', 'Post Hardcore', 8800),
      // Crate 2 (2nd recent, 2 cards -> 594px): AMBIENT
      makeProject('a1', 'Bravo Sound', 'Ambient', 8000),
      makeProject('a2', 'Alpha Sound', 'Ambient', 7900),
      // Crate 3 (3rd recent, 1 card -> 302px): IDM (slides beside POST HARDCORE on Recent Grid)
      makeProject('i1', 'Middle Act', 'IDM', 7000),
      // Crate 4 (oldest, 1 card -> 302px): SHOEGAZE
      makeProject('s1', 'Charlie Haze', 'Shoegaze', 6000),
    ];

    const getRenderedTabOrder = (container: HTMLElement): string[] => {
      const labels = ['POST HARDCORE', 'AMBIENT', 'IDM', 'SHOEGAZE'];
      const found: string[] = [];
      const allDivs = container.querySelectorAll('div');
      allDivs.forEach((el) => {
        const txt = (el.textContent || '').trim();
        if (el.children.length === 0 && labels.includes(txt)) {
          found.push(txt);
        }
      });
      return found;
    };

    const getTabBgHex = (container: HTMLElement, label: string): string => {
      const el = Array.from(container.querySelectorAll('div')).find(
        (d) => d.children.length === 0 && (d.textContent || '').trim() === label
      );
      expect(el).toBeTruthy();
      const tab = el!.parentElement as HTMLElement;
      return rgbToHex(tab.style.backgroundColor);
    };

    it('packs Recent Grid, keeps List chronological, keeps A-Z alphabetical, and preserves IDM color', () => {
      const { container } = renderCrates(sampleProjects);

      // Keeps elevated Destination Page Title heading (Your Crates) in consolidated heading row
      const cratesHeading = screen.getByRole('heading', { level: 1, name: 'Your Crates' });
      expect(cratesHeading).toBeInTheDocument();
      expect(cratesHeading.className).toContain('text-2xl');
      expect(cratesHeading.className).toContain('sm:text-3xl');
      expect(cratesHeading.className).toContain('font-medium');
      expect(cratesHeading.className).toContain('text-white');
      expect(cratesHeading.className).toContain('tracking-tight');
      expect(cratesHeading.className).not.toContain('uppercase');

      // Consolidated heading row sits above space-y-4 sm:space-y-5 while keeping Grid View pt-6
      const headingRow = screen.getByTestId('crates-heading-row');
      expect(headingRow.contains(cratesHeading)).toBe(true);
      const outerWrapper = headingRow.parentElement!;
      expect(outerWrapper.className).toContain('space-y-4');
      expect(outerWrapper.className).toContain('sm:space-y-5');
      expect(outerWrapper.children[1].className).toContain('pt-6');

      // Recent Grid packs IDM (302px) beside POST HARDCORE (886px)
      expect(getRenderedTabOrder(container)).toEqual([
        'POST HARDCORE',
        'IDM',
        'AMBIENT',
        'SHOEGAZE',
      ]);

      // CreateProjectCard stays trailing after all crates
      const createCard = screen.getByTestId('create-project-card');
      const gridRoot = createCard.parentElement!.parentElement!;
      expect(gridRoot.lastElementChild).toBe(createCard.parentElement);

      const expectedIdmHex = getDefaultCrateColorForBucket('IDM', zceneCategoricalPalette).toLowerCase();
      expect(getTabBgHex(container, 'IDM')).toBe(expectedIdmHex);

      // Switch to List View under Recent -> strictly chronological bucket order
      fireEvent.click(screen.getByRole('button', { name: 'List View' }));
      expect(getRenderedTabOrder(container)).toEqual([
        'POST HARDCORE',
        'AMBIENT',
        'IDM',
        'SHOEGAZE',
      ]);
      expect(getTabBgHex(container, 'IDM')).toBe(expectedIdmHex);

      // Switch to A-Z in List View via sort dropdown -> strictly alphabetical by earliest title (Alpha, Charlie, Delta, Middle)
      fireEvent.click(screen.getByTestId('crates-sort-trigger'));
      fireEvent.click(screen.getByRole('menuitemradio', { name: 'A-Z' }));
      expect(getRenderedTabOrder(container)).toEqual([
        'AMBIENT',
        'SHOEGAZE',
        'POST HARDCORE',
        'IDM',
      ]);
      expect(getTabBgHex(container, 'IDM')).toBe(expectedIdmHex);

      // Switch back to Grid View under A-Z -> strictly alphabetical (no packing)
      fireEvent.click(screen.getByRole('button', { name: 'Grid View' }));
      expect(getRenderedTabOrder(container)).toEqual([
        'AMBIENT',
        'SHOEGAZE',
        'POST HARDCORE',
        'IDM',
      ]);
      expect(getTabBgHex(container, 'IDM')).toBe(expectedIdmHex);
    });

    it('packs matching crates cleanly during search on Recent Grid', () => {
      const { container } = renderCrates(sampleProjects);
      const input = screen.getByPlaceholderText('Search Zcenes...');
      fireEvent.change(input, { target: { value: 'Band' } });

      expect(getRenderedTabOrder(container)).toEqual(['POST HARDCORE']);
      expect(screen.getByText('Zeta Band')).toBeInTheDocument();
    });
  });

  describe('3. Route Rename, Copy, Docs & Hygiene Guards', () => {
    it('routes View.Dashboard analytics to /crates with Zcene - Crates title', () => {
      expect(normalizeAnalyticsRoute(View.Dashboard, false, false)).toEqual({
        page_path: '/crates',
        page_title: 'Zcene - Crates',
      });
    });

    it('locks zero /dashboard routes, synced copy, docs, and zero new em-dashes', () => {
      const read = (rel: string) =>
        fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

      const appSrc = read('App.tsx');
      const gaSrc = read('services/analyticsEvents.ts');
      const headerSrc = read('components/Header.tsx');
      const modalsSrc = read('components/SharedModals.tsx');
      const graphSrc = read('components/GraphPage.tsx');
      const errSrc = read('components/ErrorBoundary.tsx');
      const dsSrc = read('components/DesignSystem.tsx');
      const helpSrc = read('components/HelpPage.tsx');
      const engineSrc = read('components/EnginePage.tsx');
      const truthSrc = read('architecture_truth.md');
      const packingSrc = read('utils/cratePacking.ts');

      expect(appSrc).not.toContain('/dashboard');
      expect(gaSrc).not.toContain('/dashboard');
      expect(dsSrc).not.toContain('/dashboard');

      expect(headerSrc).toContain('Back to Crates');
      expect(modalsSrc).toContain('Back to Crates');
      expect(graphSrc).toContain('save a copy to your Zcenes to start editing');
      expect(graphSrc).toContain('save this to your Zcenes, where you can access and edit it anytime');
      expect(appSrc).toContain("Couldn't save Zcene to your Zcenes. Please try again.");
      expect(errSrc).toContain('The map hit an unexpected snag. Reload this session or return to Crates.');
      expect(errSrc).not.toContain('Re-initialise');

      expect(dsSrc).toContain('packCratesForRecentGrid');
      expect(dsSrc).toContain('getDefaultCrateColorForBucket');
      expect(dsSrc).toContain('label="Back to Crates"');
      expect(helpSrc).toContain('Crates card menu');
      expect(helpSrc).toContain('browsing your Crates');
      expect(engineSrc).toContain('Saved to Crates');
      expect(engineSrc).toContain('V49.11');
      expect(packingSrc).not.toContain('\u2014');

      const v4911Line =
        truthSrc.split('\n').find((l) => l.includes('`v49.11` Hosting-Only Upgrade')) || '';
      expect(v4911Line.length).toBeGreaterThan(50);
      expect(v4911Line).not.toContain('\u2014');
    });

    it('renders borderless mobile Header overflow menu button and syncs DesignSystem living specs', () => {
      const { rerender } = render(
        <Header
          user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
          onLogoClick={vi.fn()}
          view="dashboard"
          isSmallScreen={true}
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
        />
      );

      const menuBtn = screen.getByTestId('header-mobile-menu-button');
      expect(menuBtn.className).toContain('bg-transparent');
      expect(menuBtn.className).toContain('border-transparent');
      expect(menuBtn.className).toContain('w-9');
      expect(menuBtn.className).toContain('h-9');
      expect(menuBtn.className).toContain("before:inset-[-4px]");
      expect(menuBtn.className).toContain('focus-visible:ring-primary/70');
      expect(menuBtn.className).not.toContain('bg-zinc-900');
      expect(menuBtn.className).not.toContain('shadow-lg');
      expect(menuBtn).toHaveAttribute('aria-expanded', 'false');

      fireEvent.click(menuBtn);
      expect(menuBtn).toHaveAttribute('aria-expanded', 'true');
      expect(menuBtn.className).toContain('bg-zinc-800');
      expect(menuBtn.className).toContain('text-white');

      rerender(
        <Header
          user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
          onLogoClick={vi.fn()}
          view="dashboard"
          isSmallScreen={true}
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
        />
      );
      expect(screen.getByTestId('header-mobile-menu-button')).toBeInTheDocument();

      const dsSrc = fs.readFileSync(
        path.resolve(__dirname, '../components/DesignSystem.tsx'),
        'utf8'
      );
      expect(dsSrc).toContain('HeaderGhostIconButtonStyles');
      expect(dsSrc).toContain('Destination Page Title');
      expect(dsSrc).toContain('Your Crates');
      expect(dsSrc).toContain('group-hover:scale-[1.09]');
      expect(dsSrc).not.toContain('"YOUR ZCENES"');
    });
  });
});
