import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  scrapeImageUrlBackend,
  verifySeedInItunesCatalogBackend,
  createItunesPacer,
  type ItunesPacer,
} from '../src/services/curatorService';
import {
  GENRE_COVERAGE_ROWS,
  GENRE_SMOKE_CANARIES,
  type GenreSmokeCanary,
} from '../../shared/genreSmokeCanaries';

type SmokeMode = 'full' | 'frontdoor' | 'scraper';

interface ScoreboardRow {
  canary: GenreSmokeCanary;
  displayName: string;
  passed: boolean;
  frontDoorLabel: string;
  scraperLabel: string;
  itunesIdLabel: string;
  durationMs: number;
  error?: string;
}

const rawMode = (process.env.LIVE_SMOKE_MODE || 'full').trim().toLowerCase();
const LIVE_SMOKE_MODE: SmokeMode =
  rawMode === 'frontdoor' || rawMode === 'scraper' ? rawMode : 'full';
const FAMILY_FILTER = (process.env.LIVE_SMOKE_FAMILY || '').trim().toLowerCase();
const INCLUDE_LEGACY = process.env.LIVE_SMOKE_INCLUDE_LEGACY === 'true';

const rowDisplayByKey = new Map<string, string>(
  GENRE_COVERAGE_ROWS.map((row) => [row.taxonomyKey, row.displayName])
);

const activeCanaries: GenreSmokeCanary[] = FAMILY_FILTER
  ? GENRE_SMOKE_CANARIES.filter((c) => {
      const display = (rowDisplayByKey.get(c.taxonomyKey) || '').toLowerCase();
      return (
        c.taxonomyKey.toLowerCase().includes(FAMILY_FILTER) ||
        display.includes(FAMILY_FILTER) ||
        c.id.toLowerCase().includes(FAMILY_FILTER)
      );
    })
  : GENRE_SMOKE_CANARIES;

const ANSI_GREEN = '\x1b[32m';
const ANSI_RED = '\x1b[31m';
const ANSI_DIM = '\x1b[2m';
const ANSI_RESET = '\x1b[0m';

const formatDuration = (ms: number): string => {
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;
};

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1)}…`;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

let originalFetch: typeof globalThis.fetch;
let scraperPacer: ItunesPacer;
let totalItunesRequests = 0;
let cooldownCount = 0;
let suiteStartMs = 0;
const scoreboard: ScoreboardRow[] = [];

beforeAll(() => {
  suiteStartMs = Date.now();
  originalFetch = globalThis.fetch;
  const fetchPacer = createItunesPacer({
    minIntervalMs: 3200,
    cooldownMs: 55_000,
    maxCooldownRetries: 1,
  });
  scraperPacer = createItunesPacer({
    minIntervalMs: 0,
    cooldownMs: 55_000,
    maxCooldownRetries: 1,
  });

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (!url.includes('itunes.apple.com')) {
      return originalFetch(input as any, init);
    }

    return fetchPacer.schedule<Response>(async () => {
      totalItunesRequests += 1;
      fetchPacer.markDispatch();
      let res = await originalFetch(input as any, init);
      if (res.status === 403 || res.status === 429) {
        cooldownCount += 1;
        console.warn(`[live-itunes] HTTP ${res.status} received. Triggering 55s shared cooldown before 1 retry...`);
        fetchPacer.triggerCooldown(55_000);
        await fetchPacer.waitIfCoolingDown();
        totalItunesRequests += 1;
        fetchPacer.markDispatch();
        res = await originalFetch(input as any, init);
      }
      return res;
    });
  }) as typeof globalThis.fetch;
});

afterAll(() => {
  globalThis.fetch = originalFetch;

  if (scoreboard.length > 0) {
    const totalMs = Date.now() - suiteStartMs;
    const passedCount = scoreboard.filter((r) => r.passed).length;
    const lines: string[] = [];
    lines.push('');
    lines.push('=== Zcene Live iTunes Smoke Scoreboard ===');
    lines.push(
      `Mode: ${LIVE_SMOKE_MODE}${FAMILY_FILTER ? ` | Family: ${FAMILY_FILTER}` : ''} | Legacy: ${INCLUDE_LEGACY ? 'on' : 'off'}`
    );
    lines.push('');
    lines.push(
      `${'Status'.padEnd(6)}  ${'Family'.padEnd(24)}  ${'Canary Artist'.padEnd(28)}  ${'ISO'.padEnd(3)}  ${'Front-Door'.padEnd(10)}  ${'Scraper'.padEnd(10)}  ${'iTunes ID'.padEnd(12)}  Time`
    );
    lines.push('-'.repeat(112));

    for (const row of scoreboard) {
      const badge = row.passed ? `${ANSI_GREEN}PASS  ${ANSI_RESET}` : `${ANSI_RED}FAIL  ${ANSI_RESET}`;
      const family = truncate(row.displayName, 24).padEnd(24);
      const artist = truncate(row.canary.artistName, 28).padEnd(28);
      const iso = row.canary.storefrontIso.padEnd(3);
      const fd = row.frontDoorLabel.padEnd(10);
      const sc = row.scraperLabel.padEnd(10);
      const id = row.itunesIdLabel.padEnd(12);
      const dur = formatDuration(row.durationMs);
      lines.push(`${badge}  ${family}  ${artist}  ${iso}  ${fd}  ${sc}  ${id}  ${dur}`);
      if (row.error) {
        lines.push(`        ${ANSI_DIM}${row.error}${ANSI_RESET}`);
      }
    }

    lines.push('-'.repeat(112));
    lines.push(
      `Passed ${passedCount}/${scoreboard.length} | AI Cost: $0.00 | iTunes HTTP Calls: ${totalItunesRequests} | 429 Cooldowns: ${cooldownCount} | Duration: ${formatDuration(totalMs)}`
    );
    lines.push('');
    console.log(lines.join('\n'));
  }
});

describe('Cross-Genre Live iTunes Smoke Matrix (shared/genreSmokeCanaries.ts)', () => {
  it.each(activeCanaries.map((c) => [c.id, c] as const))(
    '%s',
    async (_id, canary) => {
      const displayName = rowDisplayByKey.get(canary.taxonomyKey) || canary.taxonomyKey;
      const startedAt = Date.now();
      let frontDoorLabel = 'skip';
      let scraperLabel = 'skip';
      let itunesIdLabel = '-';
      let passed = false;
      let errMsg: string | undefined;

      try {
        if (LIVE_SMOKE_MODE === 'full' || LIVE_SMOKE_MODE === 'frontdoor') {
          const frontDoor = await verifySeedInItunesCatalogBackend({
            artistName: canary.artistName,
            genre: canary.genreLabel,
            origin: canary.origin,
            foundedYear: canary.foundedYear,
            knownReleases: canary.knownReleases.map((r) => ({
              title: r.albumName,
              year: r.releaseYear,
            })),
            disambiguationSnippet: canary.summary,
            isEscapeHatch: Boolean(canary.isEscapeHatch),
            timeoutMs: 75_000,
          });

          if (frontDoor.itunesArtistId) {
            itunesIdLabel = String(frontDoor.itunesArtistId);
          }

          if (canary.expectedOutcome === 'verify') {
            frontDoorLabel = frontDoor.verified ? 'VERIFIED' : frontDoor.itunesUnavailable ? 'UNAVAIL' : 'MISS';
            expect(frontDoor.itunesUnavailable).not.toBe(true);
            expect(frontDoor.verified).toBe(true);
            if (!canary.isPre1920Classical) {
              expect(Number(frontDoor.itunesArtistId)).toBeGreaterThan(0);
            }
          } else {
            frontDoorLabel = !frontDoor.verified && !frontDoor.itunesUnavailable ? 'REJECTED' : frontDoor.itunesUnavailable ? 'UNAVAIL' : 'LEAKED';
            expect(frontDoor.itunesUnavailable).not.toBe(true);
            expect(frontDoor.verified).toBe(false);
          }
        }

        if (LIVE_SMOKE_MODE === 'full' || LIVE_SMOKE_MODE === 'scraper') {
          const scraper = await scrapeImageUrlBackend(
            canary.artistName,
            'artist',
            canary.genreLabel,
            canary.summary,
            canary.origin,
            canary.knownReleases,
            canary.storefrontIso,
            canary.foundedYear,
            {
              pacer: scraperPacer,
              perArtistMaxElapsedMs: 120_000,
              maxCallsPerArtist: 12,
            }
          );

          if (scraper.itunesArtistId) {
            itunesIdLabel = String(scraper.itunesArtistId);
          } else if (canary.isPre1920Classical && scraper.imageUrl) {
            itunesIdLabel = 'classical';
          }

          if (canary.expectedOutcome === 'verify') {
            const hasArtwork = Boolean(scraper.imageUrl && /^https:\/\/.*600x600bb\.jpg$/.test(scraper.imageUrl));
            scraperLabel = hasArtwork ? 'VERIFIED' : scraper.rateLimited ? '429' : 'MISS';
            expect(scraper.rateLimited).not.toBe(true);
            expect(scraper.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
            if (canary.isPre1920Classical) {
              expect(scraper.itunesArtistId).toBeNull();
            } else {
              expect(Number(scraper.itunesArtistId)).toBeGreaterThan(0);
              expect(scraper.reconciledDiscography.length).toBeGreaterThanOrEqual(1);
            }
          } else {
            const cleanReject = scraper.imageUrl === null && scraper.itunesArtistId === null;
            scraperLabel = cleanReject ? 'REJECTED' : 'LEAKED';
            expect(scraper.imageUrl).toBeNull();
            expect(scraper.itunesArtistId).toBeNull();
          }
        }

        passed = true;
      } catch (err: any) {
        errMsg = err?.message ? String(err.message).replace(/\s+/g, ' ').slice(0, 140) : String(err);
        throw err;
      } finally {
        scoreboard.push({
          canary,
          displayName,
          passed,
          frontDoorLabel,
          scraperLabel,
          itunesIdLabel,
          durationMs: Date.now() - startedAt,
          ...(errMsg ? { error: errMsg } : {}),
        });
        // Small gap before next canary check when running sequentially
        await sleep(0);
      }
    },
    120_000
  );
});

describe.skipIf(!INCLUDE_LEGACY)(
  'Legacy Rule 38 Metal/Punk Edge Cases (opt-in: LIVE_SMOKE_INCLUDE_LEGACY=true)',
  { timeout: 120_000 },
  () => {
    it('Tier 1: Pig Destroyer (Grindcore / Metal) - Resolves artwork via expanded taxonomy and reconciles discography', async () => {
      const result = await scrapeImageUrlBackend(
        'Pig Destroyer',
        'artist',
        'Grindcore',
        'Pig Destroyer redefined modern grindcore by blending relentless technical speed with vivid, noir-inspired poetry.',
        'Alexandria, Virginia, USA',
        [
          { albumName: 'Phantom Limb', releaseYear: '2007' },
          { albumName: 'Prowler in the Yard', releaseYear: '2001' },
          { albumName: 'Terrifyer', releaseYear: '2004' },
        ],
        'US',
        '1997',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
      expect(result.reconciledDiscography.length).toBeGreaterThanOrEqual(2);
      expect(result.reconciledDiscography.some((d) => d.albumName.includes('Phantom Limb'))).toBe(true);
    });

    it('Tier 1: Agoraphobic Nosebleed (Grindcore / Rock) - Resolves artwork via Rock umbrella bridge', async () => {
      const result = await scrapeImageUrlBackend(
        'Agoraphobic Nosebleed',
        'artist',
        'Grindcore',
        'Agoraphobic Nosebleed revolutionized grindcore by introducing programmatic drum machines and extreme song compression.',
        'Springfield, Massachusetts, USA',
        [
          { albumName: 'Agorapocalypse', releaseYear: '2009' },
          { albumName: 'Frozen Corpse Stuffed with Dope', releaseYear: '2002' },
          { albumName: 'Arc', releaseYear: '2016' },
        ],
        'US',
        '1994',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
    });

    it('Tier 1: Anklebiter (Taxonomy Distance & Discography Reconciliation) - Resolves Punk candidate #1627565861 over Alternative #1630176075', async () => {
      const result = await scrapeImageUrlBackend(
        'Anklebiter',
        'artist',
        'Hardcore Punk',
        'Anklebiter is a ferocious straight-edge hardcore punk band from Massachusetts.',
        'Massachusetts, USA',
        [
          { albumName: 'Demo', releaseYear: '2022' },
          { albumName: 'To Live and Die in New England', releaseYear: '2023' },
        ],
        'US',
        '2022',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
      expect(result.reconciledDiscography.some((d) => d.albumName.includes('To Live and Die in New England'))).toBe(false);
      expect(result.reconciledDiscography.some((d) => d.albumName.includes('To Live and Withstand'))).toBe(true);
    });

    it('Tier 2: Darko (Geographic Fallback) - Resolves artwork via "Darko US" regional query', async () => {
      const result = await scrapeImageUrlBackend(
        'Darko',
        'artist',
        'Deathcore',
        'Darko US is an American deathcore supergroup formed by Tom Barber and Baby J.',
        'USA',
        [
          { albumName: 'Starfire', releaseYear: '2024' },
          { albumName: 'Oni', releaseYear: '2022' },
          { albumName: 'Dethmask, Pt. 2', releaseYear: '2022' },
        ],
        'US',
        '2020',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
    });

    it('Tier 4: Radon (Homonym Guard) - Rejects unverified candidates and purges discography', async () => {
      const result = await scrapeImageUrlBackend(
        'Radon',
        'artist',
        'Punk Rock',
        'Radon is an influential melodic punk rock band from Gainesville, Florida.',
        'Gainesville, Florida, USA',
        [
          { albumName: '28', releaseYear: '1998' },
          { albumName: 'Metric Time', releaseYear: '2012' },
        ],
        'US',
        '1991',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result.imageUrl).toBeNull();
      expect(result.reconciledDiscography).toEqual([]);
    });

    it('Tier 3: Spite (Homonym Disambiguation) - Disambiguates multiple Metal candidates via discography cross-referencing', async () => {
      const result = await scrapeImageUrlBackend(
        'Spite',
        'artist',
        'Deathcore',
        'Spite is a savage California deathcore band.',
        'California, USA',
        [
          { albumName: 'Dedication to Flesh', releaseYear: '2022' },
          { albumName: 'Nothing Is Beautiful', releaseYear: '2017' },
        ],
        'US',
        '2014',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
    });

    it('Tier 3: Gunmoll (Discography Title Resilience) - Disambiguates underground band despite subtitle variation', async () => {
      const result = await scrapeImageUrlBackend(
        'Gunmoll',
        'artist',
        'Punk Rock',
        'Gunmoll was an influential melodic punk rock band from Gainesville, Florida.',
        'Gainesville, Florida, USA',
        [
          { albumName: 'Anger Management in $100 Suits', releaseYear: '2001' },
          { albumName: 'Board of Education', releaseYear: '2003' },
        ],
        'US',
        '1998',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
    });

    it('Tier 4: Fabricated Discography - Returns null and purges unverified discography to []', async () => {
      const result = await scrapeImageUrlBackend(
        'Spite',
        'artist',
        'Jazz Fusion',
        'A fabricated jazz fusion band called Spite.',
        '',
        [{ albumName: 'Crimson Velvet Hours of Silence', releaseYear: '2019' }],
        null,
        null,
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result.imageUrl).toBeNull();
      expect(result.reconciledDiscography).toEqual([]);
    });

    it('Tier 3: Spaced (Genre Affinity Tie-Breaker) - Resolves Buffalo hardcore band and cleans album titles', async () => {
      const result = await scrapeImageUrlBackend(
        'Spaced',
        'artist',
        'Hardcore Punk',
        'Spaced pulls apart traditional hardcore aggression and stitches it back together with bright, psychedelic modulation.',
        'Buffalo, New York, USA',
        [
          { albumName: 'Spaced (Demo)', releaseYear: '2019' },
          { albumName: 'Spaced Out', releaseYear: '2022' },
          { albumName: 'This Is All We Ever Get', releaseYear: '2024' },
        ],
        'US',
        '2019',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result).toBeDefined();
      expect(result.imageUrl).not.toBeNull();
      expect(result.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
      expect(result.reconciledDiscography.length).toBeGreaterThan(0);
    });

    it('Observation B: State of the Nation - Blocks conflated Dance candidate #14114464 and falls back to Tier 4', async () => {
      const result = await scrapeImageUrlBackend(
        'State of the Nation',
        'artist',
        'Post-Hardcore',
        'State of the Nation formed in 1992 as a melodic post-hardcore group.',
        'Los Angeles, USA',
        [
          { albumName: 'Objective?', releaseYear: '1994' },
          { albumName: 'State of the Nation', releaseYear: '1995' },
        ],
        'US',
        '1992',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );

      expect(result.imageUrl).toBeNull();
      expect(result.reconciledDiscography).toEqual([]);
      expect(result.itunesArtistId).toBeNull();
    });

    it('Zero Regression: Farside, Sense Field, and Gameface continue to verify with authentic artwork and discography', async () => {
      const farside = await scrapeImageUrlBackend(
        'Farside',
        'artist',
        'Post-Hardcore',
        'Farside is an American post-hardcore band formed in 1989.',
        'Orange County, California, USA',
        [
          { albumName: 'Rochambeau', releaseYear: '1992' },
          { albumName: 'The Monroe Doctrine', releaseYear: '1999' },
        ],
        'US',
        '1989',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );
      expect(farside.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
      expect(farside.itunesArtistId).toBe(1645381285);
      expect(farside.reconciledDiscography.length).toBeGreaterThanOrEqual(2);

      const senseField = await scrapeImageUrlBackend(
        'Sense Field',
        'artist',
        'Post-Hardcore',
        'Sense Field was an American post-hardcore band formed in Redondo Beach, California in 1991.',
        'Redondo Beach, California, USA',
        [
          { albumName: 'Building', releaseYear: '1996' },
          { albumName: 'Tonight and Forever', releaseYear: '2001' },
        ],
        'US',
        '1991',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );
      expect(senseField.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
      expect(senseField.itunesArtistId).toBe(497079);
      expect(senseField.reconciledDiscography.length).toBeGreaterThanOrEqual(2);

      const gameface = await scrapeImageUrlBackend(
        'Gameface',
        'artist',
        'Emo',
        'Gameface is an American punk rock and emo band from Orange County, California, formed in 1990.',
        'Orange County, California, USA',
        [
          { albumName: 'Good', releaseYear: '1993' },
          { albumName: 'Always On', releaseYear: '1999' },
          { albumName: 'Now Is What Matters Most', releaseYear: '2014' },
        ],
        'US',
        '1990',
        { pacer: scraperPacer, perArtistMaxElapsedMs: 120_000, maxCallsPerArtist: 12 }
      );
      expect(gameface.imageUrl).toMatch(/^https:\/\/.*600x600bb\.jpg$/);
      expect(gameface.itunesArtistId).toBe(19547255);
      expect(gameface.reconciledDiscography.length).toBeGreaterThanOrEqual(2);
    });
  }
);
