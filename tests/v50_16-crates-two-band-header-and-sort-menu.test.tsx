import React from 'react';
import fs from 'fs';
import path from 'path';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import Dashboard from '../components/Dashboard';
import Header from '../components/Header';
import { Project } from '../types';

vi.mock('../services/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  appCheck: null,
}));

const makeProject = (overrides: Partial<Project> = {}): Project => ({
  id: 'proj-1',
  name: 'Fugazi',
  seedArtists: 'Fugazi',
  activeNodes: [],
  graphData: JSON.stringify({
    nodes: [{ id: 'fugazi-us', label: 'Fugazi', type: 'artist', genre: 'Post-Hardcore' }],
    links: [],
  }),
  status: 'completed',
  updatedAt: { toMillis: () => 1700000000000, seconds: 1700000000 } as any,
  ...overrides,
});

const baseDashboardProps = (projects: Project[], isSmallScreen = false) => ({
  user: { uid: 'u-1', email: 'listener@zcene.online' } as any,
  projects,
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
  tokenBalance: 42,
});

describe('/crates two-band header consolidation, sort dropdown & Zcene terminology', () => {
  it('renders sticky desktop Search Zcenes... + Grid/List (no hairline) and neutral Z-coin token button inside Header, leaving non-dashboard headers clean', () => {
    const { container, unmount } = render(
      <Dashboard {...baseDashboardProps([makeProject()], false)} />
    );

    const headerEl = container.querySelector('header') as HTMLElement;
    const tools = within(headerEl).getByTestId('dashboard-header-tools');
    expect(tools).toBeInTheDocument();
    expect(within(tools).getByPlaceholderText('Search Zcenes...')).toBeInTheDocument();
    expect(within(tools).getByRole('button', { name: 'Grid View' })).toBeInTheDocument();
    expect(within(tools).getByRole('button', { name: 'List View' })).toBeInTheDocument();
    expect(tools.querySelector('[data-hairline="true"]')).toBeNull();

    const tokenBtn = within(headerEl).getByTestId('header-token-pill');
    expect(tokenBtn.className).toContain('border-zinc-700');
    expect(tokenBtn.className).not.toContain('border-zinc-700/50');
    expect(tokenBtn.className).not.toContain('border-primary/40');
    expect(tokenBtn.className).not.toContain('hover:border-primary');
    const tokenSvg = tokenBtn.querySelector('svg[data-icon="zcene-token"]');
    expect(tokenSvg).not.toBeNull();
    expect(tokenSvg?.getAttribute('class')).toContain('text-primary');

    const headingRow = screen.getByTestId('crates-heading-row');
    expect(within(headingRow).getByRole('heading', { level: 1, name: 'Your Crates' })).toBeInTheDocument();
    expect(within(headingRow).getByRole('button', { name: /New Zcene/i })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Your Zcenes' })).not.toBeInTheDocument();
    expect(screen.queryByText('Create')).not.toBeInTheDocument();
    unmount();

    const { rerender } = render(
      <Header
        user={{ uid: 'u-1', email: 'listener@zcene.online' } as any}
        onLogoClick={vi.fn()}
        view="graph"
        projectName="Fugazi"
        isSmallScreen={false}
        isMagazineViewOpen={false}
        stackCount={0}
        isStackNew={false}
        onOpenStack={vi.fn()}
        onNavigate={vi.fn()}
        onLogout={vi.fn()}
        onDeleteAccount={vi.fn()}
        isProfileOpen={false}
        setIsProfileOpen={vi.fn()}
        isDeleteAccountModalOpen={false}
        setIsDeleteAccountModalOpen={vi.fn()}
        isMenuOpen={false}
        setIsMenuOpen={vi.fn()}
        dashboardControls={<div data-testid="dashboard-header-tools" />}
      />
    );
    expect(screen.queryByTestId('dashboard-header-tools')).not.toBeInTheDocument();

    rerender(
      <Header
        user={{ uid: 'u-1', email: 'listener@zcene.online' } as any}
        onBack={vi.fn()}
        view="subpage"
        subpageTitle="Help"
        isSmallScreen={false}
        isMagazineViewOpen={false}
        stackCount={0}
        isStackNew={false}
        onOpenStack={vi.fn()}
        onNavigate={vi.fn()}
        onLogout={vi.fn()}
        onDeleteAccount={vi.fn()}
        isProfileOpen={false}
        setIsProfileOpen={vi.fn()}
        isDeleteAccountModalOpen={false}
        setIsDeleteAccountModalOpen={vi.fn()}
        isMenuOpen={false}
        setIsMenuOpen={vi.fn()}
        dashboardControls={<div data-testid="dashboard-header-tools" />}
      />
    );
    expect(screen.queryByTestId('dashboard-header-tools')).not.toBeInTheDocument();
  });

  it('supports mobile Search takeover, moves Grid/List switch inside the overflow menu, and omits it on empty/non-dashboard views', () => {
    const { container, rerender } = render(
      <Dashboard {...baseDashboardProps([makeProject()], true)} />
    );

    const headerEl = container.querySelector('header') as HTMLElement;
    const searchTrigger = within(headerEl).getByTestId('dashboard-search-trigger');
    expect(screen.queryByTestId('dashboard-mobile-view-toggle')).not.toBeInTheDocument();

    const overflowBtn = within(headerEl).getByTestId('header-mobile-menu-button');
    fireEvent.click(overflowBtn);
    const listMenuItem = screen.getByTestId('header-mobile-view-toggle');
    expect(listMenuItem).toHaveTextContent('Switch to List View');
    expect(listMenuItem.textContent).toContain('format_list_bulleted');
    fireEvent.click(listMenuItem);
    expect(screen.getByTestId('dashboard-mobile-list')).toBeInTheDocument();

    fireEvent.click(overflowBtn);
    const gridMenuItem = screen.getByTestId('header-mobile-view-toggle');
    expect(gridMenuItem).toHaveTextContent('Switch to Grid View');
    expect(gridMenuItem.textContent).toContain('grid_view');
    fireEvent.click(gridMenuItem);
    expect(screen.queryByTestId('dashboard-mobile-list')).not.toBeInTheDocument();

    fireEvent.click(searchTrigger);
    expect(screen.getByTestId('dashboard-search-overlay')).toBeInTheDocument();
    expect(screen.getByLabelText('Logo').closest('[inert]')).not.toBeNull();
    expect(screen.getByTestId('header-mobile-menu-button').closest('[inert]')).not.toBeNull();
    expect(screen.getByTestId('header-token-pill').closest('[inert]')).not.toBeNull();

    fireEvent.keyDown(screen.getByPlaceholderText('Search Zcenes...'), { key: 'Escape' });
    expect(screen.queryByTestId('dashboard-search-overlay')).not.toBeInTheDocument();

    // 0-Zcene empty state omits Grid/List item from overflow menu
    rerender(<Dashboard {...baseDashboardProps([], true)} />);
    fireEvent.click(screen.getByTestId('header-mobile-menu-button'));
    expect(screen.queryByTestId('header-mobile-view-toggle')).not.toBeInTheDocument();
  });

  it('opens the Material sort dropdown beside Your Crates with keyboard navigation, active check, and outside-click close', () => {
    render(
      <Dashboard
        {...baseDashboardProps([
          makeProject({ id: 'p-z', name: 'Zeta', updatedAt: { toMillis: () => 2000, seconds: 2 } as any }),
          makeProject({ id: 'p-a', name: 'Alpha', updatedAt: { toMillis: () => 1000, seconds: 1 } as any }),
        ])}
      />
    );

    const sortTrigger = screen.getByTestId('crates-sort-trigger');
    expect(sortTrigger.getAttribute('aria-expanded')).toBe('false');
    expect(sortTrigger.textContent).toContain('sort');

    fireEvent.click(sortTrigger);
    expect(sortTrigger.getAttribute('aria-expanded')).toBe('true');

    const recentItem = screen.getByRole('menuitemradio', { name: /Most recent/i });
    const azItem = screen.getByRole('menuitemradio', { name: /^A-Z$/i });
    expect(recentItem.getAttribute('aria-checked')).toBe('true');
    expect(recentItem.textContent).toContain('check');
    expect(azItem.getAttribute('aria-checked')).toBe('false');

    // Keyboard navigation & Escape restore focus
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(recentItem);
    fireEvent.keyDown(document, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(azItem);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByTestId('crates-sort-menu')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(sortTrigger);

    // Selecting A-Z updates aria-checked & closes menu
    fireEvent.click(sortTrigger);
    fireEvent.click(screen.getByRole('menuitemradio', { name: /^A-Z$/i }));
    expect(screen.queryByTestId('crates-sort-menu')).not.toBeInTheDocument();
    expect(sortTrigger.getAttribute('aria-label')).toContain('A-Z');

    // Outside click dismisses menu
    fireEvent.click(sortTrigger);
    const backdrop = screen.getByTestId('crates-sort-menu').previousElementSibling as HTMLElement;
    fireEvent.click(backdrop);
    expect(screen.queryByTestId('crates-sort-menu')).not.toBeInTheDocument();
  });

  it('hides Search, Grid/List, and sort on 0-Zcene empty state while keeping them on zero-search results', () => {
    const { rerender } = render(<Dashboard {...baseDashboardProps([], false)} />);
    expect(screen.queryByTestId('dashboard-header-tools')).not.toBeInTheDocument();
    expect(screen.queryByTestId('crates-sort-trigger')).not.toBeInTheDocument();
    const headingRow = screen.getByTestId('crates-heading-row');
    expect(within(headingRow).getByRole('heading', { level: 1, name: 'Your Crates' })).toBeInTheDocument();
    expect(within(headingRow).getByRole('button', { name: /New Zcene/i })).toBeInTheDocument();
    expect(screen.getByTestId('create-project-card')).toBeInTheDocument();

    rerender(<Dashboard {...baseDashboardProps([makeProject()], false)} />);
    const input = screen.getByPlaceholderText('Search Zcenes...');
    fireEvent.change(input, { target: { value: 'does-not-exist' } });
    expect(screen.getByTestId('dashboard-header-tools')).toBeInTheDocument();
    expect(screen.getByTestId('crates-sort-trigger')).toBeInTheDocument();
    expect(
      screen.getByText('Try searching for a different Zcene title, root artist, or node name.')
    ).toBeInTheDocument();
  });

  it('updates Move to Trash confirmation, HelpPage copy, and DesignSystem docs with zero new em-dashes', () => {
    const { rerender } = render(
      <Dashboard {...baseDashboardProps([makeProject({ id: 'p-1', name: 'Turnstile' })], false)} />
    );

    const cardMenuBtns = screen.getAllByText('more_vert');
    fireEvent.click(cardMenuBtns[0].closest('button')!);
    fireEvent.click(screen.getByRole('button', { name: /Move to Trash/i }));
    const trashMsg = screen.getByText(/Move the Zcene/i);
    expect(trashMsg).toBeInTheDocument();
    expect(trashMsg.textContent).toContain('Move the Zcene Turnstile to Trash?');

    // Unnamed Zcene fallback copy
    rerender(<Dashboard {...baseDashboardProps([makeProject({ id: 'p-1', name: '   ' })], false)} />);
    expect(screen.getByText(/Move this Zcene to Trash\?/)).toBeInTheDocument();

    const helpSrc = fs.readFileSync(path.resolve(__dirname, '../components/HelpPage.tsx'), 'utf8');
    expect(helpSrc).toContain('Zcene curates one Zcene per account at a time');
    expect(helpSrc).toContain('authenticated account email and Zcene name');
    expect(helpSrc).not.toContain('Zcene curates one project per account at a time');
    expect(helpSrc).not.toContain('>bolt<');

    const dsSrc = fs.readFileSync(path.resolve(__dirname, '../components/DesignSystem.tsx'), 'utf8');
    expect(dsSrc).toContain('Sort Dropdown (Your Crates)');
    expect(dsSrc).toContain('Sort Crates Menu');
    expect(dsSrc).toContain('Zcene Token (Z-Coin)');
    expect(dsSrc).toContain('Neutral Header Token Balance Button');
    expect(dsSrc).toContain('Mobile Overflow Menu');
    expect(dsSrc).toContain('Search Zcenes...');
    expect(dsSrc).not.toContain('Find in zcenes...');
    expect(dsSrc).not.toContain('Your Zcenes');
    expect(dsSrc).not.toContain('Brand-Accent Token Value Pills');
    expect(dsSrc).not.toContain('border-zinc-700/80</code> hairline');
  });
});
