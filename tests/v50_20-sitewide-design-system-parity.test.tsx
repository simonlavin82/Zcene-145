import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { StyleGuidePage } from '../components/DesignSystem';
import { DocsMobileBreadcrumbBar } from '../components/ui/DocsSidebarNav';
import { SurfaceBorderTokens } from '../components/ui/surfaceTokens';
import { TypographyTokens } from '../components/ui/typographyTokens';
import { LayoutSizes } from '../components/ui/layoutTokens';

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
}));

const readRepo = (rel: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('Phase C site-wide Design System single-source-of-truth parity', () => {
  it('bans border-zinc-700/50 across all 21 governed components and enforces destination H1 tokens', () => {
    const governedNoTranslucent700_50 = [
      'components/Header.tsx',
      'components/AccountMenu.tsx',
      'components/ui/ToolbarSearch.tsx',
      'components/ViewToggle.tsx',
      'components/ui/AdminViewToggle.tsx',
      'components/ui/SegmentedTextToggle.tsx',
      'components/Icons.tsx',
      'components/AccountModal.tsx',
      'components/Dashboard.tsx',
      'components/TrashPage.tsx',
      'components/UsageAnalyticsPage.tsx',
      'components/HelpPage.tsx',
      'components/TermsPage.tsx',
      'components/EnginePage.tsx',
      'components/HomePage.tsx',
      'components/DesignSystem.tsx',
      'components/ui/DocsSidebarNav.tsx',
      'components/ui/ZineViewMenu.tsx',
      'components/ui/PersonalNoteComposer.tsx',
      'components/ui/Dialog.tsx',
      'components/SharedModals.tsx',
    ];

    for (const rel of governedNoTranslucent700_50) {
      const src = readRepo(rel);
      expect(src, `${rel} must not hardcode border-zinc-700/50`).not.toContain(
        'border-zinc-700/50'
      );
    }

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
      expect(src, `${rel} must consume TypographyTokens.destinationTitle`).toContain(
        'TypographyTokens.destinationTitle'
      );
      expect(src, `${rel} must not hardcode <h1 className="text-2xl`).not.toContain(
        '<h1 className="text-2xl'
      );
      expect(src, `${rel} must not hardcode <h1 className="text-3xl`).not.toContain(
        '<h1 className="text-3xl'
      );
      expect(src, `${rel} must not hardcode <h2 className="text-3xl`).not.toContain(
        '<h2 className="text-3xl'
      );
    }

    expect(readRepo('components/ui/DocsSidebarNav.tsx')).toContain(
      'SurfaceBorderTokens.interactiveChrome'
    );
    expect(readRepo('components/ui/DocsSidebarNav.tsx')).not.toContain('border-zinc-700/80');

    expect(readRepo('components/TrashPage.tsx')).toContain('SurfaceBorderTokens.menuDivider');

    const engineSrc = readRepo('components/EnginePage.tsx');
    expect(engineSrc).toContain('SurfaceBorderTokens.recessedInput');
    expect(engineSrc).toContain('SurfaceBorderTokens.structuralDivider');
    expect(engineSrc).toContain('SurfaceBorderTokens.panelHeaderDivider');
    expect(engineSrc).toContain('SurfaceBorderTokens.menuDivider');
    expect(engineSrc).not.toContain('border-zinc-700/60');

    const homeSrc = readRepo('components/HomePage.tsx');
    expect(homeSrc).toContain('TypographyTokens.landingHero');
    expect(homeSrc).toContain('TypographyTokens.landingSection');
    expect(homeSrc).toContain('TypographyTokens.landingLead');
    expect(homeSrc).toContain('SurfaceBorderTokens.menuDivider');
    expect(homeSrc).toContain('SurfaceBorderTokens.structuralDivider');

    // Intentional preservations
    const graphSrc = readRepo('components/GraphPage.tsx');
    expect(graphSrc).toContain('bg-transparent border-zinc-700/80');
    expect(graphSrc).toContain('border-dashed border-zinc-700/80');
    expect(SurfaceBorderTokens.inlineHairline).toBe('border-zinc-700/80');

    expect(readRepo('tests/v50_20-sitewide-design-system-parity.test.tsx')).not.toContain(
      '\u2014'
    );
  });

  it('keeps /design live specimens synced verbatim to TypographyTokens, LayoutSizes, and SurfaceBorderTokens with opaque DocsMobileBreadcrumbBar', () => {
    const mobileBar = render(
      <DocsMobileBreadcrumbBar
        activeTitle="Typography Scale"
        isOpen={false}
        onOpen={vi.fn()}
        triggerTestId="docs-mobile-toc-trigger"
      />
    );
    const tocBtn = screen.getByTestId('docs-mobile-toc-trigger');
    expect(tocBtn.className).toContain('bg-zinc-900');
    expect(tocBtn.className).toContain('border-zinc-700');
    expect(tocBtn.className).not.toContain('border-zinc-700/80');
    mobileBar.unmount();

    const ds = render(
      <StyleGuidePage
        onNavigate={vi.fn()}
        onNavigateMenu={vi.fn()}
        isActive={true}
        profile={{ tokenBalance: 100 }}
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
        tokenBalance={100}
      />
    );

    const typographySection = ds.container.querySelector('#typography') as HTMLElement;
    for (const val of [
      TypographyTokens.destinationTitle,
      TypographyTokens.docsSectionTitle,
      TypographyTokens.docsSubsectionTitle,
      TypographyTokens.panelTitle,
      TypographyTokens.landingHero,
      TypographyTokens.landingSection,
      TypographyTokens.landingLead,
    ]) {
      expect(typographySection.textContent).toContain(val);
    }

    const layoutSection = ds.container.querySelector('#layout-spacing') as HTMLElement;
    for (const val of [
      LayoutSizes.shellRailX,
      LayoutSizes.workspaceFrame,
      LayoutSizes.cratesMainPadding,
      LayoutSizes.cratesHeadingStack,
      LayoutSizes.cratesGridTopClearance,
      LayoutSizes.subpageContainer,
      LayoutSizes.subpageMainPadding,
      LayoutSizes.subpageHeaderShell,
      LayoutSizes.zineCanvasPadding,
      LayoutSizes.zineEditorialMax,
    ]) {
      expect(layoutSection.textContent).toContain(val);
    }

    const surfaceContract = screen.getByTestId('design-system-surface-border-contract');
    expect(surfaceContract.className).toContain('print-preserve-surface');
    expect(surfaceContract.innerHTML).toContain('border-zinc-700');
    expect(surfaceContract.innerHTML).toContain('border-zinc-800');
    expect(surfaceContract.innerHTML).toContain('bg-zinc-950');
    expect(surfaceContract.innerHTML).toContain('bg-zinc-900');
    ds.unmount();
  });
});
