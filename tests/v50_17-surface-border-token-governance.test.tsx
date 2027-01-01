import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import Dashboard from '../components/Dashboard';
import { StyleGuidePage } from '../components/DesignSystem';
import { SurfaceBorderTokens } from '../components/ui/Primitives';
import { Project } from '../types';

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

const readRepo = (rel: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

const makeProject = (): Project => ({
  id: 'proj-gov-1',
  name: 'Unwound',
  seedArtists: 'Unwound',
  activeNodes: [],
  graphData: JSON.stringify({
    nodes: [{ id: 'unwound-us', label: 'Unwound', type: 'artist', genre: 'Post-Hardcore' }],
    links: [],
  }),
  status: 'completed',
  updatedAt: { toMillis: () => 1700000000000, seconds: 1700000000 } as any,
});

const baseDashboardProps = (isSmallScreen: boolean) => ({
  user: { uid: 'u-1', email: 'listener@zcene.online' } as any,
  projects: [makeProject()],
  stack: [],
  isStackNew: false,
  onSelectProject: vi.fn(),
  onCreateProject: vi.fn(),
  onDeleteProject: vi.fn(),
  onTrashProject: vi.fn(),
  onRenameProject: vi.fn(),
  onLogoClick: vi.fn(),
  onLogout: vi.fn(),
  onDeleteAccount: vi.fn(),
  isProfileOpen: false,
  setIsProfileOpen: vi.fn(),
  isDeleteAccountModalOpen: false,
  setIsDeleteAccountModalOpen: vi.fn(),
  isSmallScreen,
  onOpenStack: vi.fn(),
  onNavigate: vi.fn(),
  isAdmin: false,
  isMenuOpen: false,
  setIsMenuOpen: vi.fn(),
  tokenBalance: 149,
});

describe('Phase 1 SurfaceBorderTokens single-source-of-truth governance', () => {
  it('enforces SurfaceBorderTokens imports across all governed Phase 1 files with zero translucent drift', () => {
    const governedFiles = [
      'components/Header.tsx',
      'components/AccountMenu.tsx',
      'components/ui/ToolbarSearch.tsx',
      'components/ViewToggle.tsx',
      'components/ui/AdminViewToggle.tsx',
      'components/ui/SegmentedTextToggle.tsx',
      'components/Icons.tsx',
      'components/ui/Primitives.tsx',
      'components/UsageAnalyticsPage.tsx',
      'components/ui/HairlineRow.tsx',
    ];

    for (const rel of governedFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} should reference SurfaceBorderTokens`).toContain('SurfaceBorderTokens');
    }

    const strictNoTranslucentFiles = [
      'components/Header.tsx',
      'components/AccountMenu.tsx',
      'components/ui/ToolbarSearch.tsx',
      'components/ViewToggle.tsx',
      'components/ui/AdminViewToggle.tsx',
      'components/ui/SegmentedTextToggle.tsx',
      'components/Icons.tsx',
    ];

    for (const rel of strictNoTranslucentFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} must not hardcode border-zinc-700/50`).not.toContain('border-zinc-700/50');
      expect(src, `${rel} must not hardcode border-zinc-700/80`).not.toContain('border-zinc-700/80');
    }

    expect(SurfaceBorderTokens.interactiveChrome).toContain('bg-zinc-900');
    expect(SurfaceBorderTokens.interactiveChrome).toContain('border-zinc-700');
    expect(SurfaceBorderTokens.recessedInput).toContain('bg-zinc-950');
    expect(SurfaceBorderTokens.recessedWell).toContain('bg-zinc-950');
    expect(SurfaceBorderTokens.structuralDivider).toBe('border-zinc-800');
    expect(SurfaceBorderTokens.inlineHairline).toBe('border-zinc-700/80');
  });

  it('renders opaque border-zinc-700 parity across desktop and mobile header controls and border-zinc-800 on mobile header rule', () => {
    const { container, unmount } = render(<Dashboard {...baseDashboardProps(false)} />);
    const header = container.querySelector('header') as HTMLElement;

    const tokenBtn = within(header).getByTestId('header-token-pill');
    const stackBtn = within(header).getByTitle('My Stack');
    const markersBtn = within(header).getByTitle('Markers');
    const avatarBtn = within(header).getByTestId('account-menu-trigger');
    const searchInput = within(header).getByPlaceholderText('Search Zcenes...');
    const gridBtn = within(header).getByRole('button', { name: 'Grid View' });
    const viewToggleTrack = gridBtn.parentElement as HTMLElement;

    for (const el of [tokenBtn, stackBtn, markersBtn, avatarBtn, searchInput, viewToggleTrack]) {
      expect(el.className).toContain('border-zinc-700');
      expect(el.className).not.toContain('border-zinc-700/50');
      expect(el.className).not.toContain('border-zinc-700/80');
    }
    unmount();

    const mobile = render(<Dashboard {...baseDashboardProps(true)} />);
    const mobileHeader = mobile.container.querySelector('header') as HTMLElement;
    expect(mobileHeader.className).toContain('border-zinc-800');
    expect(mobileHeader.className).not.toContain('border-zinc-700/50');

    const mobileSearchTrigger = within(mobileHeader).getByTestId('dashboard-search-trigger');
    const mobileTokenBtn = within(mobileHeader).getByTestId('header-token-pill');
    const mobileAvatarBtn = within(mobileHeader).getByTestId('account-menu-trigger');

    for (const el of [mobileSearchTrigger, mobileTokenBtn, mobileAvatarBtn]) {
      expect(el.className).toContain('border-zinc-700');
      expect(el.className).not.toContain('border-zinc-700/50');
      expect(el.className).not.toContain('border-zinc-700/80');
    }
  });

  it('renders the print-preserved 3-Tier Surface & Border Contract specimen inside /design with zero em-dashes', () => {
    render(
      <StyleGuidePage
        onNavigate={vi.fn()}
        onNavigateMenu={vi.fn()}
        isActive={true}
        profile={{ tokenBalance: 149 }}
        onUpdateProfile={vi.fn()}
        user={{ uid: 'u-admin', email: 'zcene.online@gmail.com' } as any}
        onLogoClick={vi.fn()}
        isSmallScreen={false}
        stackCount={0}
        isStackNew={false}
        onOpenStack={vi.fn()}
        onLogout={vi.fn()}
        onDeleteAccount={vi.fn()}
        isAdmin={true}
        isProfileOpen={false}
        setIsProfileOpen={vi.fn()}
        isDeleteAccountModalOpen={false}
        setIsDeleteAccountModalOpen={vi.fn()}
        isMenuOpen={false}
        setIsMenuOpen={vi.fn()}
        tokenBalance={149}
      />
    );

    const contract = screen.getByTestId('design-system-surface-border-contract');
    expect(contract.className).toContain('print-preserve-surface');
    expect(contract.textContent).toContain('3-Tier Surface & Border Contract');
    expect(contract.textContent).toContain('SurfaceBorderTokens');
    expect(contract.textContent).not.toContain('\u2014');

    const dsSrc = readRepo('components/DesignSystem.tsx');
    expect(dsSrc).toContain('SurfaceBorderTokens.interactiveChrome');
    expect(dsSrc).not.toContain('border-zinc-700/50</code> matching');
  });
});
