import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { ZineViewMenu } from '../components/ui/ZineViewMenu';
import { PersonalNoteComposer } from '../components/ui/PersonalNoteComposer';
import { AccountModal } from '../components/AccountModal';
import { DetailsPanel } from '../components/DetailsPanel';
import { SurfaceBorderTokens } from '../components/ui/surfaceTokens';
import { SurfaceBorderTokens as PrimitivesSurfaceBorderTokens } from '../components/ui/Primitives';
import { SurfaceBorderTokens as DsSurfaceBorderTokens } from '../components/DesignSystem';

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

describe('Phase B workspace, modals, and panel SurfaceBorderTokens governance', () => {
  it('exports Phase 1 + Phase 2 SurfaceBorderTokens identically across leaf, Primitives, and DesignSystem', () => {
    expect(SurfaceBorderTokens.cardActionIdle).toBe(
      'border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 hover:bg-zinc-800'
    );
    expect(SurfaceBorderTokens.cardActionSelected).toBe(
      'border-zinc-700 text-primary bg-zinc-900 hover:border-zinc-500 hover:bg-zinc-800'
    );
    expect(SurfaceBorderTokens.panelHeaderDivider).toBe('border-b border-zinc-800');
    expect(SurfaceBorderTokens.dropdownPanel).toBe(
      'rounded-xl border border-white/10 bg-brand-black shadow-2xl shadow-black'
    );

    expect(PrimitivesSurfaceBorderTokens).toBe(SurfaceBorderTokens);
    expect(DsSurfaceBorderTokens).toBe(SurfaceBorderTokens);

    expect(readRepo('components/ui/surfaceTokens.ts')).not.toContain('\u2014');
    expect(readRepo('tests/v50_19-workspace-surface-token-governance.test.tsx')).not.toContain(
      '\u2014'
    );
  });

  it('wires SurfaceBorderTokens across all Phase B files while preserving intentional v44 hollow ROOTS cards', () => {
    const governedFiles = [
      'components/DetailsPanel.tsx',
      'components/GraphPage.tsx',
      'components/ui/ZineViewMenu.tsx',
      'components/SharedModals.tsx',
      'components/ui/PersonalNoteComposer.tsx',
      'components/AccountModal.tsx',
      'components/ui/Dialog.tsx',
      'components/Dashboard.tsx',
    ];

    for (const rel of governedFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} must reference SurfaceBorderTokens`).toContain('SurfaceBorderTokens');
    }

    const detailsSrc = readRepo('components/DetailsPanel.tsx');
    expect(detailsSrc).toContain('SurfaceBorderTokens.cardActionIdle');
    expect(detailsSrc).toContain('SurfaceBorderTokens.cardActionSelected');
    expect(detailsSrc).toContain('SurfaceBorderTokens.panelHeaderDivider');
    expect(detailsSrc).toContain('SurfaceBorderTokens.recessedInput');
    expect(detailsSrc).not.toContain('border-zinc-700/50 text-primary bg-zinc-900');
    expect(detailsSrc).not.toContain('border-b border-zinc-700/50');

    const zeroTranslucentFiles = [
      'components/ui/ZineViewMenu.tsx',
      'components/ui/PersonalNoteComposer.tsx',
      'components/AccountModal.tsx',
      'components/ui/Dialog.tsx',
    ];
    for (const rel of zeroTranslucentFiles) {
      const src = readRepo(rel);
      expect(src, `${rel} must not hardcode border-zinc-800/80`).not.toContain(
        'border-zinc-800/80'
      );
      expect(src, `${rel} must not hardcode border-zinc-700/80`).not.toContain(
        'border-zinc-700/80'
      );
    }

    const graphSrc = readRepo('components/GraphPage.tsx');
    expect(graphSrc).toContain('bg-transparent border-zinc-700/80');
    expect(graphSrc).toContain('border-dashed border-zinc-700/80');

    const dsSrc = readRepo('components/DesignSystem.tsx');
    expect(dsSrc).toContain('SurfaceBorderTokens.cardActionSelected');
    expect(dsSrc).toContain('SurfaceBorderTokens.cardActionIdle');
    expect(dsSrc).not.toContain('border-zinc-700/50 text-primary bg-zinc-900');
  });

  it('renders opaque border-zinc-700 / border-zinc-800 parity on ZineViewMenu, PersonalNoteComposer, AccountModal, and Deep Cuts action buttons', () => {
    const menu = render(
      <ZineViewMenu
        scenes={[]}
        overlaps={[]}
        totalCount={4}
        bridgesCount={0}
        selectedScope="all"
        onSelectScope={vi.fn()}
        typeFilter="all"
        onSelectTypeFilter={vi.fn()}
        typeCounts={{ all: 4, artists: 4, labels: 0 }}
        showTypeFilter={false}
        sortBy="default"
        onSelectSort={vi.fn()}
        onReset={vi.fn()}
        isMobile={false}
        isOpen={false}
        onOpenChange={vi.fn()}
      />
    );
    const trigger = screen.getByTestId('zine-view-menu-trigger');
    expect(trigger.className).toContain('bg-zinc-950');
    expect(trigger.className).toContain('border-zinc-700');
    expect(trigger.className).not.toContain('border-zinc-700/50');
    expect(trigger.className).not.toContain('border-zinc-700/80');
    menu.unmount();

    const composer = render(
      <PersonalNoteComposer value="" onChange={vi.fn()} placeholder="Add note" />
    );
    const textarea = composer.container.querySelector('textarea') as HTMLElement;
    expect(textarea.className).toContain('bg-zinc-950');
    expect(textarea.className).toContain('border-zinc-700');
    composer.unmount();

    const modal = render(
      <AccountModal
        isOpen={true}
        onClose={vi.fn()}
        user={{ uid: 'u-1', email: 'fan@zcene.online', displayName: 'Alex Rivera' } as any}
        tokenBalance={10}
        activeZcenesCount={2}
        trashedZcenesCount={0}
        onNavigate={vi.fn()}
        onOpenTopUp={vi.fn()}
        onOpenCookieSettings={vi.fn()}
        onOpenDeleteAccount={vi.fn()}
        onLogout={vi.fn()}
      />
    );
    const avatar = within(screen.getByTestId('account-profile-card')).getByText('AR');
    expect(avatar.className).toContain('bg-zinc-900');
    expect(avatar.className).toContain('border-zinc-700');
    expect(avatar.className).not.toContain('border-zinc-700/80');
    modal.unmount();

    const node: any = {
      id: 'fugazi-us',
      label: 'Fugazi',
      type: 'artist',
      isSeed: true,
      genre: 'Post-Hardcore',
    };
    const graphData: any = { nodes: [node], links: [] };
    const detailsCache = new Map<string, any>([
      [
        'fugazi-us',
        {
          summary: 'Essential post-hardcore band.',
          details: {
            artist: 'Fugazi',
            genre: 'Post-Hardcore',
            style: 'Raw',
            origin: 'Washington, D.C., United States',
            founded: '1987',
            labels: ['Dischord Records'],
            members: [],
            discography: [],
            notableArtists: [],
          },
          links: [],
          recommendationReason: 'Essential post-hardcore band.',
        },
      ],
    ]);
    const panel = render(
      <DetailsPanel
        selectedNode={node}
        activeNodes={[node]}
        detailsCache={detailsCache}
        onUpdateDetailsCache={vi.fn()}
        loadingNodeIds={new Set<string>()}
        onTogglePinNode={vi.fn()}
        onReorderPinNode={vi.fn()}
        pinnedNodes={new Set<string>(['fugazi-us'])}
        onRefreshNode={vi.fn()}
        error={null}
        systemError={null}
        graphData={graphData}
        libraryArtists={[]}
        seedArtists="Fugazi"
        onAddArtist={vi.fn()}
        isCollapsed={false}
        onToggleCollapse={vi.fn()}
        isSmallScreen={false}
        onNodeClick={vi.fn()}
        onNavigate={vi.fn()}
        isGlobalLoading={false}
        unreadCount={0}
        isMagazineViewOpen={false}
        onMagazineViewToggle={vi.fn()}
        chatHistories={new Map()}
        onUpdateChatHistories={vi.fn()}
        onAddToStack={vi.fn()}
        isGuest={false}
        user={{ uid: 'u-1', email: 'fan@zcene.online' } as any}
        onAuthRequest={vi.fn()}
        userTaste={[]}
        isAdmin={false}
        tokenBalance={10}
        projectId="proj-gov-b"
        projectName="Fugazi"
        scenes={[
          {
            sceneId: 'scene-1',
            sceneIndex: 0,
            title: 'Fugazi',
            seedArtists: 'Fugazi',
            seedIds: ['fugazi-us'],
            discoveryFilters: {},
            graphData,
            synthesisRationale: 'D.C. post-hardcore cornerstone.',
            centerOffset: { x: 1000, y: 1000 },
            status: 'completed',
            updatedAt: 1,
          },
        ]}
        activeSceneId="scene-1"
        entityNotes={{ 'fugazi-us': 'Essential live record.' }}
        onSaveEntityNote={vi.fn()}
      />
    );
    const stickyBtn = screen.getByTestId('card-sticky-note-btn');
    const pinBtn = screen.getByTestId('card-pin-btn');
    for (const btn of [stickyBtn, pinBtn]) {
      expect(btn.className).toContain('border-zinc-700');
      expect(btn.className).toContain('bg-zinc-900');
      expect(btn.className).toContain('text-primary');
      expect(btn.className).not.toContain('border-zinc-700/50');
    }
    const stackBtn = screen.getByTitle('Save to My Stack');
    const markerBtn = screen.getByTitle('Add to Markers');
    for (const btn of [stackBtn, markerBtn]) {
      expect(btn.className).toContain('border-zinc-800');
      expect(btn.className).not.toContain('border-zinc-800/80');
    }
    panel.unmount();
  });
});
