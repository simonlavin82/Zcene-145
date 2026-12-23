import React from 'react';
import fs from 'fs';
import path from 'path';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import GraphPage from '../components/GraphPage';
import {
  getArtistWordPrefixRank,
  matchesArtistWordPrefix,
  rankArtistsByWordPrefix,
  normalizeArtistWords,
} from '../shared/artistWordPrefixMatch';
import {
  STATIC_CATALOG_STOP_WORDS as CLIENT_STOP_WORDS,
  pickStaticCatalogPrefix,
  searchStaticArtistCatalog,
  clearStaticArtistCatalogCache,
} from '../services/staticArtistCatalog';
import {
  STATIC_CATALOG_STOP_WORDS as BUILDER_STOP_WORDS,
  extractCleanArtistName,
} from '../scripts/buildArtistCatalog.mjs';

const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual: any = await importOriginal();
  return {
    ...actual,
    collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    doc: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
    getDocs: (...args: any[]) => mockGetDocs(...args),
    getDoc: (...args: any[]) => mockGetDoc(...args),
    setDoc: vi.fn(),
    updateDoc: vi.fn(),
    serverTimestamp: vi.fn(),
    increment: vi.fn(),
    query: vi.fn((ref) => ref),
    where: vi.fn(),
    limit: vi.fn(),
    documentId: vi.fn(() => '__name__'),
  };
});

vi.mock('firebase/functions', () => ({
  getFunctions: vi.fn(),
  httpsCallable: vi.fn(),
}));

vi.mock('../services/firebaseConfig', () => ({
  functions: {},
  db: {},
  auth: {},
}));


const baseProps: any = {
  data: { nodes: [], links: [] },
  baseGraph: null,
  libraryArtists: [
    { name: 'Dashboard Confessional', playCount: 10, dateAdded: new Date() },
    { name: 'Rocking Horse Winner', playCount: 5, dateAdded: new Date() }
  ],
  seedArtists: 'Dashboard Confessional',
  onRegenerate: vi.fn(),
  isLoading: false,
  onCancelGeneration: vi.fn(),
  onFileUpload: vi.fn(),
  onNodeClick: vi.fn(),
  selectedNode: null,
  peekedNode: null,
  activeNodes: [],
  detailsCache: new Map(),
  onUpdateDetailsCache: vi.fn(),
  loadingNodeIds: new Set(),
  onTogglePinNode: vi.fn(),
  pinnedNodes: new Set(),
  onRefreshNode: vi.fn(),
  detailsError: null,
  systemError: null,
  onLogoClick: vi.fn(),
  onNavigate: vi.fn(),
  onClearLibrary: vi.fn(),
  onClearZcene: vi.fn(),
  isActive: true,
  chatHistories: new Map(),
  onUpdateChatHistories: vi.fn(),
  onShowToast: vi.fn(),
  onRefreshUI: vi.fn(),
  onAddToStack: vi.fn(),
  stackCount: 0,
  lastViewedStackCount: 0,
  onUpdateLastViewedStackCount: vi.fn(),
  discoveryFilters: {
    minYear: 1965,
    maxYear: 2026,
    originCountries: [],
    originMode: 'include',
    genres: [],
    labels: [],
  },
  onUpdateDiscoveryFilters: vi.fn(),
  isMagazineViewOpen: false,
  onUpdateIsMagazineViewOpen: vi.fn(),
  user: null,
  profile: null,
  onUpdateProfile: vi.fn(),
  isAuthInitialized: true,
  onLogin: vi.fn(),
  onLogout: vi.fn(),
  isProfileOpen: false,
  setIsProfileOpen: vi.fn(),
  isDeleteAccountModalOpen: false,
  setIsDeleteAccountModalOpen: vi.fn(),
  isStackDialogOpen: false,
  setIsStackDialogOpen: vi.fn(),
  isMenuOpen: false,
  setIsMenuOpen: vi.fn(),
  scenes: [
    {
      sceneId: 'scene-1',
      title: 'Scene 1',
      customName: 'Scene 1',
      seedArtists: ['Dashboard Confessional'],
      graphData: { nodes: [], links: [] },
    }
  ],
  activeSceneId: 'scene-1',
  onSelectScene: vi.fn(),
  onAddScene: vi.fn(),
};

const EM_DASH = '\u2014';

describe('V49.13 Word-Prefix Match Helper', () => {
  it('matches beet / beat / bow / ban against word starts', () => {
    expect(matchesArtistWordPrefix('Ludwig van Beethoven', 'beet')).toBe(true);
    expect(matchesArtistWordPrefix('The Beatles', 'beat')).toBe(true);
    expect(matchesArtistWordPrefix('David Bowie', 'bow')).toBe(true);
    expect(matchesArtistWordPrefix('Banjax Brigade', 'ban')).toBe(true);
    expect(matchesArtistWordPrefix('The Band', 'ban')).toBe(true);
  });

  it('rejects mid-word substring matches', () => {
    expect(matchesArtistWordPrefix('Caliban', 'ban')).toBe(false);
    expect(matchesArtistWordPrefix('Suburban Scum', 'ban')).toBe(false);
  });

  it('keeps a leading "the" searchable and strips apostrophes without splitting words', () => {
    expect(matchesArtistWordPrefix('The Beatles', 'the beatles')).toBe(true);
    expect(matchesArtistWordPrefix("Guns N' Roses", 'guns n roses')).toBe(true);
    expect(matchesArtistWordPrefix("Sin\u00e9ad O\u2019Connor", "sinead oconnor")).toBe(true);
    expect(normalizeArtistWords("Sin\u00e9ad O'Connor")).toEqual(['sinead', 'oconnor']);
  });

  it('ranks exact, then start-of-name (ignoring leading The), then later-word prefix', () => {
    expect(getArtistWordPrefixRank('Band', 'band')).toBe(0);
    expect(getArtistWordPrefixRank('The Band', 'band')).toBe(0);
    expect(getArtistWordPrefixRank('Banjax Brigade', 'ban')).toBe(1);
    expect(getArtistWordPrefixRank('The Band', 'ban')).toBe(1);
    expect(getArtistWordPrefixRank('Ludwig van Beethoven', 'beet')).toBe(2);
    const ranked = rankArtistsByWordPrefix(
      ['Ludwig van Beethoven', 'The Beatles', 'Caliban', 'Beet Farmers'],
      'beet',
      n => n
    );
    expect(ranked).toEqual(['Beet Farmers', 'Ludwig van Beethoven']);
  });
});

describe('V49.13 Root Artist Combobox', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearStaticArtistCatalogCache();
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      headers: { get: () => 'text/html' },
      json: async () => [],
    }) as any;
    mockGetDocs.mockReset();
    mockGetDocs.mockResolvedValue({ docs: [], size: 0, empty: true });
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((q) => ({
        matches: false, media: q, onchange: null,
        addListener: vi.fn(), removeListener: vi.fn(),
        addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
      })),
    });
    global.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as any;
    (Element.prototype as any).scrollIntoView = vi.fn();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  const props = () => ({
    ...baseProps,
    seedArtists: '',
    libraryArtists: [
      { name: 'Banjax Brigade', dateAdded: new Date() },
      { name: 'Caliban', dateAdded: new Date() },
      { name: 'Suburban Scum', dateAdded: new Date() },
      { name: 'The Band', dateAdded: new Date() },
    ],
    scenes: [{ sceneId: 'scene-1', title: 'Scene 1', customName: 'Scene 1', seedArtists: [], graphData: { nodes: [], links: [] } }],
  });

  it('keeps the dropdown closed for 1-character input while allowing Enter/+ submit for 1-letter acts, and opens at 2+ chars', async () => {
    render(<GraphPage {...props()} />);
    const input = screen.getByTestId('seed-input');

    fireEvent.change(input, { target: { value: 'c' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');

    fireEvent.change(input, { target: { value: 'X' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.submit(input.closest('form')!);
    await waitFor(() => expect(screen.getByText('X')).toBeInTheDocument());

    fireEvent.change(input, { target: { value: 'ba' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    expect(input).toHaveAttribute('aria-expanded', 'true');
  });

  it('pins a + Add row, renders a single unified list without headers or genres, shows subtle Library indicator, and applies word-prefix filtering', async () => {
    render(<GraphPage {...props()} />);
    const input = screen.getByTestId('seed-input');
    fireEvent.change(input, { target: { value: 'ban' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    expect(screen.getByTestId('seed-add-custom-row')).toHaveTextContent('+ Add \u201cban\u201d');
    expect(screen.getByText('Banjax Brigade')).toBeInTheDocument();
    expect(screen.getByText('The Band')).toBeInTheDocument();
    expect(screen.queryByText('Caliban')).not.toBeInTheDocument();
    expect(screen.queryByText('Suburban Scum')).not.toBeInTheDocument();
    expect(screen.queryByText('From Your Library')).not.toBeInTheDocument();
    expect(screen.queryByText('Artists')).not.toBeInTheDocument();
    expect(screen.queryByText(/global archive/i)).not.toBeInTheDocument();
    const indicators = screen.getAllByTestId('seed-library-indicator');
    expect(indicators).toHaveLength(2);
    expect(indicators[0]).toHaveTextContent('Library');
  });

  it('ranks "the time" with The Times (catalog) ahead of The Life and Times (Library) and dedupes overlaps preserving Library indicator', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        {
          id: 'the-times-uk',
          data: () => ({
            cacheKey: 'the-times-uk',
            artistId: 'the-times',
            seedArtists: 'The Times',
            detailsCache: JSON.stringify({
              details: { artist: 'The Times', origin: 'United Kingdom', genre: 'Indie Pop' },
            }),
          }),
        },
        {
          id: 'the-life-and-times-us',
          data: () => ({
            cacheKey: 'the-life-and-times-us',
            artistId: 'the-life-and-times',
            seedArtists: 'The Life and Times',
            detailsCache: JSON.stringify({
              details: { artist: 'The Life and Times', origin: 'United States', genre: 'Post-Rock' },
            }),
          }),
        },
      ],
      size: 2,
      empty: false,
    });

    render(
      <GraphPage
        {...props()}
        libraryArtists={[{ name: 'The Life and Times', dateAdded: new Date() }]}
      />
    );
    const input = screen.getByTestId('seed-input');
    fireEvent.change(input, { target: { value: 'the time' } });

    await waitFor(() => {
      expect(screen.getByText('The Times')).toBeInTheDocument();
    });

    const options = screen.getAllByRole('option');
    // index 0 is + Add "the time", index 1 is The Times (catalog), index 2 is The Life and Times (Library)
    expect(options).toHaveLength(3);
    expect(options[0]).toHaveTextContent('+ Add \u201cthe time\u201d');
    expect(options[1]).toHaveTextContent('The Times');
    expect(options[1]).not.toHaveTextContent('Library');
    expect(options[1]).not.toHaveTextContent('INDIE POP');
    expect(options[2]).toHaveTextContent('The Life and Times');
    expect(options[2]).toHaveTextContent('Library');
    expect(options[2]).not.toHaveTextContent('POST-ROCK');
    expect(screen.queryByText('From Your Library')).not.toBeInTheDocument();
    expect(screen.queryByText('Artists')).not.toBeInTheDocument();
  });

  it('hides the + Add row on an exact match', async () => {
    render(<GraphPage {...props()} />);
    fireEvent.change(screen.getByTestId('seed-input'), { target: { value: 'The Band' } });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    expect(screen.queryByTestId('seed-add-custom-row')).not.toBeInTheDocument();
  });

  it('adds the typed artist on click', async () => {
    const onUpdateSeedArtists = vi.fn();
    render(<GraphPage {...props()} onUpdateSeedArtists={onUpdateSeedArtists} />);
    fireEvent.change(screen.getByTestId('seed-input'), { target: { value: 'Zzyzx Unknown' } });
    await waitFor(() => expect(screen.getByTestId('seed-add-custom-row')).toBeInTheDocument());
    fireEvent.click(screen.getByTestId('seed-add-custom-row'));
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(screen.getByText('Zzyzx Unknown')).toBeInTheDocument();
  });

  it('supports ArrowDown / ArrowUp / Enter over the pinned row', async () => {
    render(<GraphPage {...props()} />);
    const input = screen.getByTestId('seed-input');
    fireEvent.change(input, { target: { value: 'ban' } });
    await waitFor(() => expect(screen.getByTestId('seed-add-custom-row')).toBeInTheDocument());
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByTestId('seed-add-custom-row')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByTestId('seed-add-custom-row')).toHaveAttribute('aria-selected', 'false');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getByTestId('seed-add-custom-row')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
    expect(input).toHaveValue('');
  });

  it('surfaces Metallica, Ludwig van Beethoven, and David Bowie from lazy static shards, dedupes against Library, and hides + Add on exact match', async () => {
    const shards: Record<string, string[]> = {
      me: ['Metallica', 'Melt-Banana'],
      be: ['Ludwig van Beethoven', 'The Beatles'],
      bo: ['David Bowie', 'The Boomtown Rats'],
    };
    global.fetch = vi.fn(async (url: string) => {
      const match = String(url).match(/\/catalog\/v1\/([a-z0-9]{2})\.json$/);
      const data = match ? shards[match[1]] : undefined;
      if (!data) {
        return { ok: false, status: 404, headers: { get: () => 'text/html' }, json: async () => [] };
      }
      return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => data };
    }) as any;

    render(
      <GraphPage
        {...props()}
        libraryArtists={[{ name: 'Metallica', dateAdded: new Date() }]}
      />
    );
    const input = screen.getByTestId('seed-input');

    fireEvent.change(input, { target: { value: 'metal' } });
    await waitFor(() => expect(screen.getByText('Metallica')).toBeInTheDocument());
    const metalOptions = screen.getAllByRole('option').filter(el => el.textContent?.includes('Metallica'));
    expect(metalOptions).toHaveLength(1);
    expect(metalOptions[0]).toHaveTextContent('Library');

    fireEvent.change(input, { target: { value: 'Metallica' } });
    await waitFor(() => expect(screen.getByText('Metallica')).toBeInTheDocument());
    expect(screen.queryByTestId('seed-add-custom-row')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'beet' } });
    await waitFor(() => expect(screen.getByText('Ludwig van Beethoven')).toBeInTheDocument());

    fireEvent.change(input, { target: { value: 'bow' } });
    await waitFor(() => expect(screen.getByText('David Bowie')).toBeInTheDocument());
  });
});

describe('V49.13 Static Artist Catalog Fetcher & Builder Guardrails', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    clearStaticArtistCatalogCache();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('keeps stop-word lists strictly identical between builder and client fetcher', () => {
    expect(Array.from(CLIENT_STOP_WORDS)).toEqual(Array.from(BUILDER_STOP_WORDS));
  });

  it('extractCleanArtistName rejects raw Q-ID labels and strips Wikipedia parenthetical disambiguators', () => {
    expect(extractCleanArtistName('Metallica', 'https://en.wikipedia.org/wiki/Metallica')).toBe('Metallica');
    expect(extractCleanArtistName('Q42', 'https://en.wikipedia.org/wiki/The_Band_(band)')).toBe('The Band');
    expect(extractCleanArtistName('', 'https://en.wikipedia.org/wiki/David_Bowie_(musician)')).toBe('David Bowie');
    expect(extractCleanArtistName('Q12345', '')).toBeNull();
  });

  it('pickStaticCatalogPrefix picks the longest significant token and skips stop words', () => {
    expect(pickStaticCatalogPrefix('metal')).toBe('me');
    expect(pickStaticCatalogPrefix('beet')).toBe('be');
    expect(pickStaticCatalogPrefix('bow')).toBe('bo');
    expect(pickStaticCatalogPrefix('the time')).toBe('ti');
    expect(pickStaticCatalogPrefix('the')).toBe('th');
    expect(pickStaticCatalogPrefix('a')).toBeNull();
  });

  it('caches hits and 404/HTML SPA-rewrite misses, but evicts thrown network errors so retries recover', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json; charset=utf-8' },
        json: async () => ['Metallica'],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'text/html; charset=utf-8' },
        json: async () => { throw new Error('not json'); },
      })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => 'application/json' },
        json: async () => ['David Bowie'],
      });
    global.fetch = fetchMock as any;

    expect(await searchStaticArtistCatalog('metal')).toEqual(['Metallica']);
    expect(await searchStaticArtistCatalog('metallica')).toEqual(['Metallica']);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // HTML SPA rewrite fallback cached as []
    expect(await searchStaticArtistCatalog('zz')).toEqual([]);
    expect(await searchStaticArtistCatalog('zzz')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Thrown network error evicted from cache, so retry recovers
    expect(await searchStaticArtistCatalog('bow')).toEqual([]);
    expect(await searchStaticArtistCatalog('bow')).toEqual(['David Bowie']);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('V49.13 Hosting Cache Headers & Source Guardrails', () => {
  const read = (p: string) => fs.readFileSync(path.resolve(__dirname, p), 'utf8');

  it('firebase.json places the catch-all no-store rule first, immutable shards after, and no-cache manifest last', () => {
    const cfg = JSON.parse(read('../firebase.json'));
    const headers = cfg.hosting.headers;
    expect(headers[0].source).toBe('/**');
    expect(headers[0].headers[0].value).toContain('no-store');
    expect(headers[1].source).toBe('**/*.@(js|css)');
    expect(headers[1].headers[0].value).toContain('immutable');
    const catalogIdx = headers.findIndex((h: any) => h.source === '/catalog/v1/**');
    const manifestIdx = headers.findIndex((h: any) => h.source === '/catalog/v1/manifest.json');
    expect(catalogIdx).toBeGreaterThan(0);
    expect(headers[catalogIdx].headers[0].value).toContain('immutable');
    expect(manifestIdx).toBeGreaterThan(catalogIdx);
    expect(headers[manifestIdx].headers[0].value).toContain('no-cache');
    expect(headers.slice(1).some((h: any) => h.source === '/**')).toBe(false);
  });

  it('GraphPage.tsx and DesignSystem.tsx use the unified dropdown without section headers and document the + Add row and Library indicator', () => {
    const gp = read('../components/GraphPage.tsx');
    const ds = read('../components/DesignSystem.tsx');
    const dropdownSlice = gp.slice(gp.indexOf('id="seed-autocomplete-list"'), gp.indexOf('Portaled Scene Card Kebab Menu'));
    expect(dropdownSlice).not.toContain('From Your Library');
    expect(dropdownSlice).not.toContain('Global Archive');
    expect(dropdownSlice).not.toContain('<span>Artists</span>');
    expect(dropdownSlice).toContain('+ Add &ldquo;');
    expect(dropdownSlice).toContain('seed-library-indicator');
    expect(ds).not.toContain('>Global Archive</p>');
    expect(ds).not.toContain('Dual-Section: Library + Artists');
    expect(ds).toContain('Unified Relevance-Ranked List');
    expect(ds).toContain('+ Add &ldquo;Typed Artist&rdquo;');
    expect(ds).toContain('queue_music');
    expect(ds).toContain('services/staticArtistCatalog.ts');
  });

  it('new V49.13 sources contain zero em-dashes', () => {
    for (const f of [
      '../shared/artistWordPrefixMatch.ts',
      '../services/staticArtistCatalog.ts',
      '../scripts/buildArtistCatalog.mjs',
      '../firebase.json',
    ]) {
      expect(read(f)).not.toContain(EM_DASH);
    }
  });
});
