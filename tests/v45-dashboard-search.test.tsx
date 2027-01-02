import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Dashboard from '../components/Dashboard';
import { ToolbarSearch } from '../components/DesignSystem';
import { Project } from '../types';

// Mock dependencies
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

const mockUser = { uid: 'user-123', email: 'test@zcene.online' } as any;

const createMockProject = (overrides: Partial<Project>): Project => ({
  id: 'proj-' + Math.random().toString(36).slice(2, 9),
  name: 'Default Project',
  seedArtists: 'Default Seed',
  activeNodes: [],
  status: 'completed',
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
  ...overrides,
});

describe('Architecture V45: Dashboard Search Parity (Artist & Label Nodes, Multi-Scene Descriptors)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const renderDashboard = (projects: Project[], isSmallScreen = false) => {
    return render(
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
  };

  it('1. Matches Record Label nodes in single-scene projects (legacy graphData)', () => {
    const singleSceneProject = createMockProject({
      id: 'proj-single-label',
      name: 'Hardcore Project',
      seedArtists: 'Bane',
      graphData: JSON.stringify({
        nodes: [
          { id: 'bane-us', label: 'Bane', type: 'artist' },
          { id: 'equal-vision', label: 'Equal Vision Records', type: 'label' }
        ],
        links: []
      })
    });

    renderDashboard([singleSceneProject]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(searchInput, { target: { value: 'equal vision' } });

    expect(screen.getByText('Hardcore Project')).toBeInTheDocument();
    expect(screen.queryByText(/No Zcenes found matching/i)).not.toBeInTheDocument();
  });

  it('2. Matches Record Label nodes in multi-scene projects (The Hope Conspiracy with Trustkill)', () => {
    const hopeConspiracyProject = createMockProject({
      id: 'xslHJWvjHPIqmnuwjSHa',
      name: 'The Hope Conspiracy',
      seedArtists: 'The Hope Conspiracy',
      scenes: [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'The Hope Conspiracy',
          seedArtists: 'The Hope Conspiracy',
          seedIds: ['the-hope-conspiracy-us'],
          graphData: {
            nodes: [
              { id: 'scene-1::the-hope-conspiracy-us', canonicalId: 'the-hope-conspiracy-us', label: 'The Hope Conspiracy', type: 'artist' },
              { id: 'scene-1::converge-us', canonicalId: 'converge-us', label: 'Converge', type: 'artist' },
              { id: 'scene-1::trustkill', canonicalId: 'trustkill', label: 'Trustkill', type: 'label' }
            ],
            links: []
          },
          synthesisRationale: '',
          centerOffset: { x: 1000, y: 1000 },
          status: 'ready',
          updatedAt: Date.now()
        } as any
      ]
    });

    renderDashboard([hopeConspiracyProject]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(searchInput, { target: { value: 'trust' } });

    expect(screen.getByText('The Hope Conspiracy')).toBeInTheDocument();
    expect(screen.queryByText(/No Zcenes found matching/i)).not.toBeInTheDocument();
  });

  it('3. Preserves Artist node search matching (Regression Guard for Converge)', () => {
    const hopeConspiracyProject = createMockProject({
      id: 'xslHJWvjHPIqmnuwjSHa',
      name: 'The Hope Conspiracy',
      seedArtists: 'The Hope Conspiracy',
      scenes: [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'The Hope Conspiracy',
          seedArtists: 'The Hope Conspiracy',
          seedIds: ['the-hope-conspiracy-us'],
          graphData: {
            nodes: [
              { id: 'scene-1::the-hope-conspiracy-us', canonicalId: 'the-hope-conspiracy-us', label: 'The Hope Conspiracy', type: 'artist' },
              { id: 'scene-1::converge-us', canonicalId: 'converge-us', label: 'Converge', type: 'artist' },
              { id: 'scene-1::trustkill', canonicalId: 'trustkill', label: 'Trustkill', type: 'label' }
            ],
            links: []
          },
          synthesisRationale: '',
          centerOffset: { x: 1000, y: 1000 },
          status: 'ready',
          updatedAt: Date.now()
        } as any
      ]
    });

    renderDashboard([hopeConspiracyProject]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(searchInput, { target: { value: 'converge' } });

    expect(screen.getByText('The Hope Conspiracy')).toBeInTheDocument();
    expect(screen.queryByText(/No Zcenes found matching/i)).not.toBeInTheDocument();
  });

  it('4. Matches custom scene names and multi-scene descriptors', () => {
    const multiSceneProject = createMockProject({
      id: 'proj-custom-scene',
      name: 'New England Hardcore',
      seedArtists: 'Have Heart',
      scenes: [
        {
          sceneId: 'scene-1',
          sceneIndex: 0,
          title: 'Bridge Nine Era',
          customName: 'Boston Straight Edge 90s',
          seedArtists: 'Have Heart',
          seedIds: ['have-heart-us'],
          graphData: {
            nodes: [
              { id: 'scene-1::have-heart-us', canonicalId: 'have-heart-us', label: 'Have Heart', type: 'artist' }
            ],
            links: []
          },
          synthesisRationale: '',
          centerOffset: { x: 1000, y: 1000 },
          status: 'ready',
          updatedAt: Date.now()
        } as any
      ]
    });

    renderDashboard([multiSceneProject]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    // Querying customName substring
    fireEvent.change(searchInput, { target: { value: 'straight edge' } });
    expect(screen.getByText('New England Hardcore')).toBeInTheDocument();

    // Querying scene title substring
    fireEvent.change(searchInput, { target: { value: 'bridge nine' } });
    expect(screen.getByText('New England Hardcore')).toBeInTheDocument();
  });

  it('5. Matches decoupled / compacted projects via project.labelIds and project.artistIds', () => {
    const decoupledProject = createMockProject({
      id: 'proj-decoupled',
      name: 'Decoupled Archive',
      seedArtists: 'American Nightmare',
      graphData: null,
      scenes: null,
      artistIds: ['american-nightmare-us'],
      labelIds: ['deathwish-inc', 'bridge-nine-records']
    });

    renderDashboard([decoupledProject]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(searchInput, { target: { value: 'deathwish' } });

    expect(screen.getByText('Decoupled Archive')).toBeInTheDocument();
    expect(screen.queryByText(/No Zcenes found matching/i)).not.toBeInTheDocument();
  });

  it('6. Does not falsely match non-entity nodes (e.g., genre nodes)', () => {
    const genreOnlyProject = createMockProject({
      id: 'proj-genre-only',
      name: 'Generic Sound',
      seedArtists: 'Unknown Band',
      graphData: JSON.stringify({
        nodes: [
          { id: 'genre-metalcore', label: 'Metalcore', type: 'genre' },
          { id: 'country-us', label: 'United States', type: 'country' }
        ],
        links: []
      })
    });

    renderDashboard([genreOnlyProject]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(searchInput, { target: { value: 'metalcore' } });

    // Should NOT match as a node name because genre is not an entity node
    expect(screen.queryByText('Generic Sound')).not.toBeInTheDocument();
    expect(screen.getByText(/No Zcenes found matching/i)).toBeInTheDocument();
  });

  it('7. Handles case-insensitivity, whitespace trimming, and empty search restoration', () => {
    const project = createMockProject({
      id: 'proj-whitespace-test',
      name: 'Spaced Project',
      seedArtists: 'Spaced',
      graphData: JSON.stringify({
        nodes: [
          { id: 'spaced-us', label: 'Spaced', type: 'artist' },
          { id: 'new-morality-zine', label: 'New Morality Zine', type: 'label' }
        ],
        links: []
      })
    });

    renderDashboard([project]);

    const searchInput = screen.getByPlaceholderText('Search Zcenes...');

    // Uppercase with surrounding whitespace
    fireEvent.change(searchInput, { target: { value: '   NEW MORALITY   ' } });
    expect(screen.getByText('Spaced Project')).toBeInTheDocument();

    // Query non-matching string
    fireEvent.change(searchInput, { target: { value: 'nonexistent-string' } });
    expect(screen.queryByText('Spaced Project')).not.toBeInTheDocument();
    expect(screen.getByText(/No Zcenes found matching/i)).toBeInTheDocument();

    // Clear search returns project
    fireEvent.change(searchInput, { target: { value: '' } });
    expect(screen.getByText('Spaced Project')).toBeInTheDocument();
  });

  it('8. Desktop renders always-open inline Void search input (h-9, bg-zinc-950) and clears on Escape', () => {
    const project = createMockProject({ id: 'proj-inline', name: 'Mouthpiece', seedArtists: 'Mouthpiece' });
    renderDashboard([project], false);

    expect(screen.queryByTestId('dashboard-search-trigger')).not.toBeInTheDocument();
    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    expect(searchInput).toBeInTheDocument();
    expect(searchInput.className).toContain('bg-zinc-950');
    expect(searchInput.className).toContain('h-9');
    expect(searchInput.className).toContain('pr-3');
    // Desktop inline header search uses responsive width tokens inside sticky header
    expect(searchInput.parentElement?.className).toContain('w-44');
    expect(searchInput.parentElement?.className).toContain('lg:w-56');
    expect(searchInput.parentElement?.className).toContain('xl:w-64');
    expect(searchInput.parentElement?.className).not.toContain('max-w-md');
    expect(searchInput.parentElement?.className).not.toContain('max-w-sm');

    fireEvent.change(searchInput, { target: { value: 'zzzz-no-match' } });
    expect(searchInput.className).toContain('pr-10');
    expect(screen.getByText(/No Zcenes found matching/i)).toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect((searchInput as HTMLInputElement).value).toBe('');
    expect(screen.getByText('Mouthpiece')).toBeInTheDocument();

    // Desktop (>= 1024px) retains Grid/List ViewToggle and switches cleanly to the 9-column compact table (zero folder icons, zero mobile list cards)
    const listViewBtn = screen.getByRole('button', { name: 'List View' });
    expect(listViewBtn).toBeInTheDocument();
    fireEvent.click(listViewBtn);
    const desktopTable = screen.getByTestId('dashboard-desktop-table');
    expect(desktopTable).toBeInTheDocument();
    expect(desktopTable.textContent).not.toContain('folder');
    expect(screen.queryByTestId('dashboard-mobile-list')).not.toBeInTheDocument();
    expect(document.querySelectorAll('thead th')).toHaveLength(9);
    expect(screen.getByText('Modified')).toBeInTheDocument();
    expect(screen.getByText('Scenes')).toBeInTheDocument();
    expect(screen.getByText('Labels')).toBeInTheDocument();

    // Narrow-tablet (< 1024px, while global isSmallScreen stays false) switches List View to Option A solid-dark framed rows with zero <table> clipping
    const origInnerWidth = window.innerWidth;
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 820 });
      fireEvent(window, new Event('resize'));
      expect(screen.getByTestId('dashboard-mobile-list')).toBeInTheDocument();
      expect(screen.queryByTestId('dashboard-desktop-table')).not.toBeInTheDocument();
      expect(document.querySelector('table')).toBeNull();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: origInnerWidth });
      fireEvent(window, new Event('resize'));
    }
    expect(screen.getByTestId('dashboard-desktop-table')).toBeInTheDocument();
  });

  it('9. Mobile collapses to icon trigger, synchronously focuses full-width takeover via flushSync, marks siblings inert, and preserves open state on blur when query is active', () => {
    const project = createMockProject({ id: 'proj-mobile', name: 'Mouthpiece', seedArtists: 'Mouthpiece' });
    renderDashboard([project], true);

    // Mobile (< 768px) houses Grid/List switch inside the overflow menu
    const overflowBtn = screen.getByTestId('header-mobile-menu-button');
    fireEvent.click(overflowBtn);
    const mobileToggleBtn = screen.getByTestId('header-mobile-view-toggle');
    expect(mobileToggleBtn).toBeInTheDocument();
    expect(mobileToggleBtn).toHaveTextContent('Switch to List View');
    fireEvent.click(mobileToggleBtn);
    const mobileList = screen.getByTestId('dashboard-mobile-list');
    expect(mobileList).toBeInTheDocument();
    expect(mobileList.className).toContain('bg-zinc-900');
    expect(mobileList.className).toContain('rounded-2xl');
    expect(mobileList.className).not.toContain('overflow-hidden');
    expect(mobileList.textContent).not.toContain('folder');
    const mobileRow = screen.getByTestId('dashboard-mobile-list-card-proj-mobile');
    expect(mobileRow).toBeInTheDocument();
    expect(mobileRow.className).toContain('rounded-b-[15px]');
    expect(screen.queryByTestId('dashboard-desktop-table')).not.toBeInTheDocument();
    expect(document.querySelector('table')).toBeNull();
    fireEvent.click(overflowBtn);
    const switchToGridBtn = screen.getByTestId('header-mobile-view-toggle');
    expect(switchToGridBtn).toHaveTextContent('Switch to Grid View');
    fireEvent.click(switchToGridBtn);
    expect(screen.queryByTestId('dashboard-mobile-list')).not.toBeInTheDocument();

    // Collapsed by default: single trigger, zero search inputs mounted
    const trigger = screen.getByTestId('dashboard-search-trigger');
    expect(trigger).toBeInTheDocument();
    expect(trigger.className).toContain('w-9');
    expect(trigger.className).toContain('h-9');
    expect(screen.queryByPlaceholderText('Search Zcenes...')).not.toBeInTheDocument();

    // Tap opens takeover synchronously and focuses input inside user gesture
    fireEvent.click(trigger);
    const overlay = screen.getByTestId('dashboard-search-overlay');
    expect(overlay.className).toContain('absolute');
    expect(overlay.className).toContain('inset-0');
    const searchInput = screen.getByPlaceholderText('Search Zcenes...');
    expect(document.activeElement).toBe(searchInput);

    // Sibling sticky-header controls (BrandHeaderLogo, overflow trigger & token button) are marked inert while takeover is open
    const logoWrapper = screen.getByLabelText('Logo').closest('[inert]');
    expect(logoWrapper).not.toBeNull();
    const overflowWrapper = screen.getByTestId('header-mobile-menu-button').closest('[inert]');
    expect(overflowWrapper).not.toBeNull();
    const tokenWrapper = screen.getByTestId('header-token-pill').closest('[inert]');
    expect(tokenWrapper).not.toBeNull();

    // Blur while empty collapses back to trigger
    fireEvent.blur(searchInput);
    expect(screen.queryByPlaceholderText('Search Zcenes...')).not.toBeInTheDocument();
    expect(screen.getByTestId('dashboard-search-trigger')).toBeInTheDocument();

    // Re-open, type query, blur -> MUST stay open so active filter is never invisible
    fireEvent.click(screen.getByTestId('dashboard-search-trigger'));
    const activeInput = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(activeInput, { target: { value: 'no-match-xyz' } });
    fireEvent.blur(activeInput);
    expect(screen.getByTestId('dashboard-search-overlay')).toBeInTheDocument();

    // Clicking empty-state "Clear Search" clears query AND closes mobile takeover
    const emptyClearBtn = screen.getByText('Clear Search').closest('button')!;
    fireEvent.click(emptyClearBtn);
    expect(screen.queryByTestId('dashboard-search-overlay')).not.toBeInTheDocument();
    expect(screen.getByTestId('dashboard-search-trigger')).toBeInTheDocument();
    expect(screen.getByText('Mouthpiece')).toBeInTheDocument();
  });

  it('10. Mobile clear/close X clears non-empty query keeping focus, closes when empty, and renders active dot when collapsed with query', () => {
    const project = createMockProject({ id: 'proj-x', name: 'Spaced', seedArtists: 'Spaced' });
    const { unmount } = renderDashboard([project], true);

    fireEvent.click(screen.getByTestId('dashboard-search-trigger'));
    const input = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(input, { target: { value: 'Spaced' } });

    // First X click clears text and keeps input open + focused
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect((input as HTMLInputElement).value).toBe('');
    expect(document.activeElement).toBe(input);
    expect(screen.getByTestId('dashboard-search-overlay')).toBeInTheDocument();

    // Second X click (when empty) closes the takeover
    fireEvent.click(screen.getByRole('button', { name: 'Close search' }));
    expect(screen.queryByTestId('dashboard-search-overlay')).not.toBeInTheDocument();
    unmount();

    // Collapsed ToolbarSearch with active query displays unmistakable bg-primary indicator dot
    render(
      <ToolbarSearch
        value="Fugazi"
        onChange={vi.fn()}
        placeholder="Search Zcenes..."
        isMobile={true}
        isMobileOpen={false}
        onMobileOpenChange={vi.fn()}
        size="control"
        triggerTestId="collapsed-active-trigger"
      />
    );
    const activeTrigger = screen.getByTestId('collapsed-active-trigger');
    expect(activeTrigger.className).toContain('bg-zinc-900');
    expect(activeTrigger.className).toContain('border-zinc-700');
    expect(activeTrigger.className).toContain('text-primary');
    expect(activeTrigger.className).not.toContain('bg-primary/10');
    expect(screen.getByTestId('toolbar-search-active-dot')).toBeInTheDocument();

    // Verify ToolbarSearch desktop width strategies: optimum (default 256px), wide (320px), full, and custom (cascade-safe)
    const { unmount: unmountWidths } = render(
      <>
        <ToolbarSearch value="" onChange={vi.fn()} placeholder="Optimum" isMobile={false} inputTestId="ts-width-optimum" />
        <ToolbarSearch value="" onChange={vi.fn()} placeholder="Wide" isMobile={false} width="wide" inputTestId="ts-width-wide" />
        <ToolbarSearch value="" onChange={vi.fn()} placeholder="Full" isMobile={false} width="full" inputTestId="ts-width-full" />
        <ToolbarSearch value="" onChange={vi.fn()} placeholder="Custom" isMobile={false} width="custom" className="w-full max-w-48" inputTestId="ts-width-custom" />
      </>
    );
    expect(screen.getByTestId('ts-width-optimum').parentElement?.className).toContain('max-w-64');
    expect(screen.getByTestId('ts-width-wide').parentElement?.className).toContain('sm:w-80');
    expect(screen.getByTestId('ts-width-wide').parentElement?.className).not.toContain('max-w-64');
    expect(screen.getByTestId('ts-width-full').parentElement?.className).toContain('w-full');
    expect(screen.getByTestId('ts-width-full').parentElement?.className).not.toContain('max-w-64');
    expect(screen.getByTestId('ts-width-custom').parentElement?.className).toContain('max-w-48');
    expect(screen.getByTestId('ts-width-custom').parentElement?.className).not.toContain('max-w-64');
    unmountWidths();
  });

  it('11. Enforces INPUT_LIMITS on ToolbarSearch and Dashboard Rename modal, and guards long unbroken titles on cards, empty states, and modals', () => {
    const longTitle = 'A'.repeat(48);
    const project = createMockProject({ id: 'proj-long', name: longTitle, seedArtists: 'Fugazi' });
    const onRenameProject = vi.fn();

    render(
      <Dashboard
        user={mockUser}
        projects={[project]}
        stack={[]}
        isStackNew={false}
        onSelectProject={vi.fn()}
        onCreateProject={vi.fn()}
        onDeleteProject={vi.fn()}
        onTrashProject={vi.fn()}
        onRestoreProject={vi.fn()}
        onPermanentDeleteProject={vi.fn()}
        onRenameProject={onRenameProject}
        onLogoClick={vi.fn()}
        onLogout={vi.fn()}
        onDeleteAccount={vi.fn()}
        isProfileOpen={false}
        setIsProfileOpen={vi.fn()}
        isDeleteAccountModalOpen={false}
        setIsDeleteAccountModalOpen={vi.fn()}
        isSmallScreen={false}
        onOpenStack={vi.fn()}
        onNavigate={vi.fn()}
        isMenuOpen={false}
        setIsMenuOpen={vi.fn()}
      />
    );

    const searchInput = screen.getByTestId('dashboard-search-input') as HTMLInputElement;
    expect(searchInput).toHaveAttribute('maxLength', '100');

    // Card heading uses break-words and exposes full title tooltip
    const cardHeading = screen.getByRole('heading', { name: longTitle });
    expect(cardHeading.className).toContain('break-words');
    expect(cardHeading).toHaveAttribute('title', longTitle);

    // Search empty state heading wraps unbroken queries
    fireEvent.change(searchInput, { target: { value: 'Z'.repeat(45) } });
    const emptyHeading = screen.getByRole('heading', { name: /No Zcenes found matching/i });
    expect(emptyHeading.className).toContain('break-words');
    expect(emptyHeading.className).toContain('max-w-full');
    fireEvent.click(screen.getByText('Clear Search').closest('button')!);

    // Open card kebab menu -> Rename modal has maxLength=80 & counter
    const cardMenuBtn = screen.getByRole('button', { name: 'more_vert' });
    fireEvent.click(cardMenuBtn);
    fireEvent.click(screen.getByRole('button', { name: /rename/i }));
    const renameModalInput = document.querySelector('input[maxlength="80"]') as HTMLInputElement;
    expect(renameModalInput).not.toBeNull();
    expect(screen.getByText(`${longTitle.length}/80`)).toBeInTheDocument();
    fireEvent.change(renameModalInput, { target: { value: 'Short Name' } });
    expect(screen.getByText('10/80')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onRenameProject).toHaveBeenCalledWith('proj-long', 'Short Name');

    // Open card kebab menu -> Move to Trash modal wraps unbroken names
    fireEvent.click(screen.getByRole('button', { name: 'more_vert' }));
    fireEvent.click(screen.getByRole('button', { name: /move to trash/i }));
    const trashPrompt = screen.getByText(/You can restore it free \(0T\) anytime within 30 days/i);
    expect(trashPrompt.className).toContain('break-words');
  });

  it('12. enforces concentric crate, card, tab, and CreateProjectCard corner geometry across Grid and List views', () => {
    const project = createMockProject({
      id: 'proj-concentric',
      name: 'Title Fight',
      seedArtists: 'Title Fight',
      graphData: JSON.stringify({
        nodes: [
          { id: 'title-fight-us', label: 'Title Fight', type: 'artist', isSeed: true },
          { id: 'post-hardcore', label: 'Post-Hardcore', type: 'genre' },
        ],
        links: [],
      }),
    });

    const { container } = renderDashboard([project]);

    // Inner DashboardProjectCard uses rounded-2xl (16px) with rounded-[15px] artwork & scrim layers
    const cardHeading = screen.getByRole('heading', { name: 'Title Fight' });
    const cardRoot = cardHeading.closest('.group.relative.border');
    expect(cardRoot).not.toBeNull();
    expect(cardRoot!.className).toContain('rounded-2xl');
    expect(cardRoot!.className).not.toContain('rounded-lg');
    expect(cardRoot!.querySelectorAll('.rounded-\\[15px\\]')).toHaveLength(2);

    // Inner DashboardProjectCard uses balanced ~5:4 desktop (276x220, p-4) and ~3:2 mobile (h-212) proportions
    expect(cardRoot!.className).toContain('md:w-[276px]');
    expect(cardRoot!.className).toContain('md:h-[220px]');
    expect(cardRoot!.className).toContain('h-[212px]');
    expect(cardRoot!.className).toContain('p-4');

    // Card Grid wrapper uses gap-3 md:gap-4
    const cardGrid = cardRoot!.parentElement;
    expect(cardGrid).not.toBeNull();
    expect(cardGrid!.className).toContain('gap-3');
    expect(cardGrid!.className).toContain('md:gap-4');

    // Outer Crate container uses 28px concentric radius with rounded-tl-none & p-3 across mobile and desktop
    const crateContainer = cardGrid!.parentElement;
    expect(crateContainer).not.toBeNull();
    expect(crateContainer!.className).toContain('rounded-tr-[28px]');
    expect(crateContainer!.className).toContain('rounded-b-[28px]');
    expect(crateContainer!.className).toContain('rounded-tl-none');
    expect(crateContainer!.className).toContain('p-3');
    expect(crateContainer!.className).not.toContain('md:p-4');

    // Grid Genre Divider Tab uses rounded-t-xl (12px)
    const gridTabLabel = screen.getByText('POST HARDCORE');
    const gridTab = gridTabLabel.parentElement;
    expect(gridTab).not.toBeNull();
    expect(gridTab!.className).toContain('rounded-t-xl');
    expect(gridTab!.className).not.toContain('rounded-t-lg');

    // Standalone CreateProjectCard echoes 1-card Crate silhouette (28px, 236px mobile / 244px desktop height, 300px desktop width)
    const createBtn = screen.getByTestId('create-project-card');
    expect(createBtn.className).toContain('rounded-[28px]');
    expect(createBtn.className).toContain('h-[236px]');
    expect(createBtn.className).toContain('md:h-[244px]');
    expect(createBtn.className).toContain('md:w-[300px]');

    // List View (Desktop & Mobile) inline Genre Divider Tabs also use rounded-t-xl
    fireEvent.click(screen.getByRole('button', { name: 'List View' }));
    const desktopTab = screen.getByText('POST HARDCORE').parentElement;
    expect(desktopTab!.className).toContain('rounded-t-xl');
    expect(desktopTab!.className).not.toContain('rounded-t-lg');
    expect(container.querySelectorAll('.rounded-t-lg')).toHaveLength(0);
  });
});
