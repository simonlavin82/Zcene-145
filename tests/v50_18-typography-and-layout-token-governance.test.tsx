import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import Dashboard from '../components/Dashboard';
import { TrashPage } from '../components/TrashPage';
import { TermsPage } from '../components/TermsPage';
import {
  StyleGuidePage,
  TypographyTokens as DsTypographyTokens,
  LayoutSizes as DsLayoutSizes,
} from '../components/DesignSystem';
import {
  TypographyTokens as PrimitivesTypographyTokens,
  LayoutSizes as PrimitivesLayoutSizes,
} from '../components/ui/Primitives';
import { TypographyTokens } from '../components/ui/typographyTokens';
import { LayoutSizes } from '../components/ui/layoutTokens';
import { MODAL_TITLE_CLASS } from '../components/ui/Dialog';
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
  id: 'proj-typo-1',
  name: 'Jawbox',
  seedArtists: 'Jawbox',
  activeNodes: [],
  graphData: JSON.stringify({
    nodes: [{ id: 'jawbox-us', label: 'Jawbox', type: 'artist', genre: 'Post-Hardcore' }],
    links: [],
  }),
  status: 'completed',
  updatedAt: { toMillis: () => 1700000000000, seconds: 1700000000 } as any,
});

const baseCommonProps = (isSmallScreen = false) => ({
  user: { uid: 'u-1', email: 'listener@zcene.online' } as any,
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
  tokenBalance: 42,
});

describe('Phase A TypographyTokens & LayoutSizes single-source-of-truth governance', () => {
  it('exports exact leaf tokens and re-exports them identically from Primitives, Dialog, and DesignSystem', () => {
    expect(TypographyTokens.destinationTitle).toBe(
      'text-xl sm:text-2xl font-medium tracking-tight text-white'
    );
    expect(TypographyTokens.docsSectionTitle).toBe(
      'text-lg sm:text-xl font-medium tracking-tight text-white'
    );
    expect(TypographyTokens.docsSectionRule).toBe(
      'border-b-2 border-primary/50 pb-2 mb-6 sm:mb-8'
    );
    expect(TypographyTokens.docsSubsectionTitle).toBe('text-base sm:text-lg font-medium');
    expect(TypographyTokens.panelTitle).toBe(
      'text-base text-white font-medium uppercase tracking-widest whitespace-nowrap'
    );
    expect(TypographyTokens.modalTitle).toBe(
      'text-base sm:text-lg font-medium text-white truncate'
    );
    expect(MODAL_TITLE_CLASS).toBe(TypographyTokens.modalTitle);

    expect(PrimitivesTypographyTokens).toBe(TypographyTokens);
    expect(DsTypographyTokens).toBe(TypographyTokens);

    expect(LayoutSizes.cratesMainPadding).toBe('pt-7 sm:pt-8 pb-24 sm:pb-32');
    expect(LayoutSizes.cratesHeadingStack).toBe('space-y-4 sm:space-y-5');
    expect(LayoutSizes.cratesGridTopClearance).toBe('pt-6');
    expect(LayoutSizes.subpageMainPadding).toBe('py-7 sm:py-8');
    expect(LayoutSizes.subpageHeaderShell).toBe(
      'shrink-0 relative z-[100] bg-background-dark md:border-b md:border-zinc-800'
    );

    expect(PrimitivesLayoutSizes).toBe(LayoutSizes);
    expect(DsLayoutSizes).toBe(LayoutSizes);

    expect(readRepo('components/ui/typographyTokens.ts')).not.toContain('\u2014');
    expect(readRepo('components/ui/layoutTokens.ts')).not.toContain('\u2014');
    expect(readRepo('tests/v50_18-typography-and-layout-token-governance.test.tsx')).not.toContain(
      '\u2014'
    );
  });

  it('wires TypographyTokens and LayoutSizes across all 7 destination pages, DocsSidebarNav, and workspace panel headers with zero double borders', () => {
    const destinationPages = [
      'components/Dashboard.tsx',
      'components/TrashPage.tsx',
      'components/UsageAnalyticsPage.tsx',
      'components/HelpPage.tsx',
      'components/DesignSystem.tsx',
      'components/EnginePage.tsx',
      'components/TermsPage.tsx',
    ];

    for (const rel of destinationPages) {
      const src = readRepo(rel);
      expect(src, `${rel} must use TypographyTokens.destinationTitle`).toContain(
        'TypographyTokens.destinationTitle'
      );
    }

    const subpageHeaderFiles = [
      'components/TrashPage.tsx',
      'components/UsageAnalyticsPage.tsx',
      'components/TermsPage.tsx',
      'components/ui/DocsSidebarNav.tsx',
    ];

    for (const rel of subpageHeaderFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} must use LayoutSizes.subpageHeaderShell`).toContain(
        'LayoutSizes.subpageHeaderShell'
      );
      expect(src, `${rel} must use LayoutSizes.subpageMainPadding`).toContain(
        'LayoutSizes.subpageMainPadding'
      );
      expect(src, `${rel} must not hardcode mobile double-border border-b border-zinc-800/70`).not.toContain(
        'border-b border-zinc-800/70'
      );
    }

    expect(readRepo('components/GraphPage.tsx')).toContain('TypographyTokens.panelTitle');
    expect(readRepo('components/DetailsPanel.tsx')).toContain('TypographyTokens.panelTitle');
    expect(readRepo('components/ui/Dialog.tsx')).toContain('TypographyTokens.modalTitle');

    const dsSrc = readRepo('components/DesignSystem.tsx');
    expect(dsSrc).not.toContain('<h2 className="text-3xl');
    expect(dsSrc).not.toContain('<h3 className="text-xl');
    expect(dsSrc).not.toContain('<h3 className="text-2xl');
    expect(dsSrc).toContain('LayoutSizes.cratesMainPadding');
    expect(dsSrc).toContain('LayoutSizes.subpageMainPadding');
    expect(dsSrc).toContain('LayoutSizes.subpageHeaderShell');
  });

  it('renders semantic H1 destination titles, stepped H1 > H2 > H3 hierarchy, and breathing-room padding on live DOM', () => {
    const dash = render(
      <Dashboard
        {...baseCommonProps(true)}
        projects={[makeProject()]}
        stack={[]}
        isStackNew={false}
        onSelectProject={vi.fn()}
        onCreateProject={vi.fn()}
        onDeleteProject={vi.fn()}
        onTrashProject={vi.fn()}
        onRenameProject={vi.fn()}
      />
    );
    const cratesH1 = screen.getByRole('heading', { level: 1, name: 'Your Crates' });
    for (const cls of ['text-xl', 'sm:text-2xl', 'font-medium', 'tracking-tight', 'text-white']) {
      expect(cratesH1.className).toContain(cls);
    }
    const cratesMain = dash.container.querySelector('main') as HTMLElement;
    for (const cls of ['px-4', 'pt-7', 'sm:pt-8', 'pb-24', 'sm:pb-32']) {
      expect(cratesMain.className).toContain(cls);
    }
    const headingRow = screen.getByTestId('crates-heading-row');
    expect(headingRow.parentElement?.className).toContain('space-y-4');
    expect(headingRow.parentElement?.className).toContain('sm:space-y-5');
    expect(headingRow.parentElement?.children[1].className).toContain('pt-6');
    dash.unmount();

    const trash = render(
      <TrashPage
        {...baseCommonProps(true)}
        projects={[]}
        isActive={true}
        stackCount={0}
        isStackNew={false}
      />
    );
    const trashH1 = screen.getByRole('heading', { level: 1, name: 'Trash' });
    for (const cls of ['text-xl', 'sm:text-2xl', 'font-medium', 'tracking-tight', 'text-white']) {
      expect(trashH1.className).toContain(cls);
    }
    const trashMain = trash.container.querySelector('main') as HTMLElement;
    expect(trashMain.className).toContain('py-7');
    expect(trashMain.className).toContain('sm:py-8');
    trash.unmount();

    const terms = render(
      <TermsPage
        {...baseCommonProps(true)}
        isActive={true}
        stackCount={0}
        isStackNew={false}
      />
    );
    const termsH1 = screen.getByRole('heading', { level: 1, name: /Terms of Service/i });
    for (const cls of ['text-xl', 'sm:text-2xl', 'font-medium', 'tracking-tight', 'text-white']) {
      expect(termsH1.className).toContain(cls);
    }
    const termsH2s = terms.container.querySelectorAll('h2');
    expect(termsH2s.length).toBe(5);
    termsH2s.forEach((h2) => {
      expect(h2.className).toContain('text-lg');
      expect(h2.className).toContain('sm:text-xl');
      expect(h2.className).toContain('font-medium');
      expect(h2.className).toContain('tracking-tight');
    });
    terms.unmount();

    const ds = render(
      <StyleGuidePage
        {...baseCommonProps(false)}
        isActive={true}
        profile={{ tokenBalance: 42 }}
        onUpdateProfile={vi.fn()}
        isAdmin={true}
        stackCount={0}
        isStackNew={false}
      />
    );
    const dsH1 = screen.getByRole('heading', { level: 1, name: 'Design System' });
    expect(dsH1.className).toContain('text-xl');
    expect(dsH1.className).toContain('sm:text-2xl');

    const typographySection = ds.container.querySelector('#typography') as HTMLElement;
    const typoH2 = within(typographySection).getByRole('heading', {
      level: 2,
      name: 'Typography Scale',
    });
    expect(typoH2.className).toContain('text-lg');
    expect(typoH2.className).toContain('sm:text-xl');
    expect(typographySection.textContent).toContain(TypographyTokens.destinationTitle);
    expect(typographySection.textContent).toContain('Docs Section Title (H2)');
    expect(typographySection.textContent).toContain('Docs Subsection Title (H3)');

    const typoH3 = within(typographySection).getByRole('heading', {
      level: 3,
      name: 'Desktop Scale',
    });
    expect(typoH3.className).toContain('text-base');
    expect(typoH3.className).toContain('sm:text-lg');

    const layoutSection = ds.container.querySelector('#layout-spacing') as HTMLElement;
    expect(layoutSection.textContent).toContain(LayoutSizes.cratesMainPadding);
    expect(layoutSection.textContent).toContain(LayoutSizes.subpageMainPadding);
    expect(layoutSection.textContent).toContain(LayoutSizes.subpageHeaderShell);

    expect(
      screen.getByTestId('design-system-surface-border-contract').className
    ).toContain('print-preserve-surface');
    ds.unmount();
  });
});
