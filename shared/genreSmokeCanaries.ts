/**
 * shared/genreSmokeCanaries.ts
 *
 * Single-source-of-truth cross-genre canary registry consumed by:
 * 1. Opt-in live smoke runner: functions/tests/scraperWaterfall.test.ts (npm run test:live-itunes)
 * 2. /engine visual matrix: components/EnginePage.tsx (<GenreCoverageMatrix />)
 * 3. Offline parity gate: tests/v41-immutable-ledger-and-trash.test.tsx
 *
 * Covers all 19 positive GENRE_TAXONOMY keys (mapping Apple's 21 musical top-level
 * categories, with non-music/devotional buckets isolated in HOSTILE_APPLE_GENRE_TOKENS)
 * plus 2 negative fail-closed bouncer canaries (20 rows / 26 canaries total).
 * Zero external dependencies and zero em-dashes.
 */

export type CanaryExpectation = 'verify' | 'reject';
export type CanaryCoverageStatus = 'verified' | 'pending';

export interface GenreSmokeCanary {
  id: string;
  taxonomyKey: string;
  genreLabel: string;
  artistName: string;
  origin: string;
  storefrontIso: string;
  foundedYear: string;
  summary: string;
  knownReleases: Array<{ albumName: string; releaseYear: string }>;
  expectedOutcome: CanaryExpectation;
  isEscapeHatch?: boolean;
  isPre1920Classical?: boolean;
  edgeCaseTag?: string;
}

export interface GenreCoverageRow {
  taxonomyKey: string;
  displayName: string;
  subgenresAndEdgeCases: string;
  canaries: GenreSmokeCanary[];
  status: CanaryCoverageStatus;
}

export const GENRE_COVERAGE_META = {
  lastVerifiedDate: '2026-12-20',
  command: 'npm run test:live-itunes',
  aiCostLabel: '$0.00 AI cost',
};

export const GENRE_COVERAGE_ROWS: GenreCoverageRow[] = [
  {
    taxonomyKey: 'metal',
    displayName: 'Metal',
    subgenresAndEdgeCases: 'Heavy Metal, Grindcore, Diacritic Folding (ö -> o)',
    status: 'verified',
    canaries: [
      {
        id: 'metal-motorhead',
        taxonomyKey: 'metal',
        genreLabel: 'Heavy Metal',
        artistName: 'Motörhead',
        origin: 'London, England, UK',
        storefrontIso: 'GB',
        foundedYear: '1975',
        summary: 'Motörhead fused punk velocity with loud, gritty British heavy metal.',
        knownReleases: [
          { albumName: 'Ace of Spades', releaseYear: '1980' },
          { albumName: 'Overkill', releaseYear: '1979' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Diacritic Folding (ö -> o)',
      },
    ],
  },
  {
    taxonomyKey: 'punk',
    displayName: 'Punk & Hardcore',
    subgenresAndEdgeCases: 'Hardcore Punk, Metalcore, Rejects Apple ID 1050 Hardcore',
    status: 'verified',
    canaries: [
      {
        id: 'punk-converge',
        taxonomyKey: 'punk',
        genreLabel: 'Metalcore / Hardcore Punk',
        artistName: 'Converge',
        origin: 'Salem, Massachusetts, USA',
        storefrontIso: 'US',
        foundedYear: '1990',
        summary: 'Converge pioneered chaotic, dissonant metalcore rooted in Massachusetts hardcore punk.',
        knownReleases: [
          { albumName: 'Jane Doe', releaseYear: '2001' },
          { albumName: 'Axe to Fall', releaseYear: '2009' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Rejects Apple ID 1050 Hardcore',
      },
    ],
  },
  {
    taxonomyKey: 'rock',
    displayName: 'Rock',
    subgenresAndEdgeCases: 'Dream Pop, Psychedelic Rock, Tropicalia, JP & BR Storefronts',
    status: 'verified',
    canaries: [
      {
        id: 'rock-fishmans',
        taxonomyKey: 'rock',
        genreLabel: 'Dream Pop / Psychedelic Rock',
        artistName: 'Fishmans',
        origin: 'Tokyo, Japan',
        storefrontIso: 'JP',
        foundedYear: '1987',
        summary: 'Fishmans blended dub warmth, dream pop, and hypnotic psychedelic rock in Tokyo.',
        knownReleases: [
          { albumName: 'Long Season', releaseYear: '1996' },
          { albumName: 'Kuchu Camp', releaseYear: '1996' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Regional JP Storefront',
      },
      {
        id: 'rock-os-mutantes',
        taxonomyKey: 'rock',
        genreLabel: 'Psychedelic Rock / Tropicalia',
        artistName: 'Os Mutantes',
        origin: 'Sao Paulo, Brazil',
        storefrontIso: 'BR',
        foundedYear: '1966',
        summary: 'Os Mutantes anchored Brazilian Tropicalia with inventive psychedelic rock.',
        knownReleases: [
          { albumName: 'Os Mutantes', releaseYear: '1968' },
          { albumName: 'A Divina Comédia ou Ando Meio Desligado', releaseYear: '1970' },
          { albumName: 'Jardim Elétrico', releaseYear: '1971' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Regional BR Storefront',
      },
    ],
  },
  {
    taxonomyKey: 'alternative',
    displayName: 'Alternative & Indie',
    subgenresAndEdgeCases: 'Twee Pop Compound, Jangle Pop, Stylized ! -> i Glyph Folding',
    status: 'verified',
    canaries: [
      {
        id: 'alt-talulah-gosh',
        taxonomyKey: 'alternative',
        genreLabel: 'Twee Pop',
        artistName: 'Talulah Gosh',
        origin: 'Oxford, England, UK',
        storefrontIso: 'GB',
        foundedYear: '1986',
        summary: 'Talulah Gosh helped spark British C86 indie pop and twee pop.',
        knownReleases: [
          { albumName: 'Backwash', releaseYear: '1996' },
          { albumName: 'Was It Just a Dream?', releaseYear: '2013' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Twee Pop Compound',
      },
      {
        id: 'alt-chesterfields',
        taxonomyKey: 'alternative',
        genreLabel: 'Jangle Pop / Indie Pop',
        artistName: 'The Chesterf!elds',
        origin: 'Yeovil, England, UK',
        storefrontIso: 'GB',
        foundedYear: '1984',
        summary: 'The Chesterf!elds recorded bright jangle pop and indie pop on The Subway Organization.',
        knownReleases: [
          { albumName: 'Crocodile Tears', releaseYear: '1988' },
          { albumName: 'Flood', releaseYear: '2024' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Stylized ! -> i Glyph',
      },
    ],
  },
  {
    taxonomyKey: 'hip hop rap',
    displayName: 'Hip-Hop / Rap',
    subgenresAndEdgeCases: 'Boom Bap, Trap, Stylized $ / $$ Literal Safety & Folding',
    status: 'verified',
    canaries: [
      {
        id: 'hiphop-joey-badass',
        taxonomyKey: 'hip hop rap',
        genreLabel: 'Boom Bap / Hip-Hop',
        artistName: 'Joey Bada$$',
        origin: 'Brooklyn, New York, USA',
        storefrontIso: 'US',
        foundedYear: '2010',
        summary: 'Joey Bada$$ revived sharp 1990s East Coast boom bap hip-hop in Brooklyn.',
        knownReleases: [
          { albumName: 'B4.DA.$$', releaseYear: '2015' },
          { albumName: '1999', releaseYear: '2012' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Stylized $$ Literal Safety',
      },
      {
        id: 'hiphop-asap-mob',
        taxonomyKey: 'hip hop rap',
        genreLabel: 'Hip-Hop / Trap',
        artistName: 'A$AP Mob',
        origin: 'Harlem, New York, USA',
        storefrontIso: 'US',
        foundedYear: '2006',
        summary: 'A$AP Mob is a Harlem hip-hop collective fusing cloud rap and trap.',
        knownReleases: [
          { albumName: 'Cozy Tapes Vol. 1: Friends-', releaseYear: '2016' },
          { albumName: 'Cozy Tapes Vol. 2: Too Cozy', releaseYear: '2017' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Stylized $ -> s Folding',
      },
    ],
  },
  {
    taxonomyKey: 'electronic',
    displayName: 'Electronic & Dance',
    subgenresAndEdgeCases: 'IDM, Grammatical Country Guard, Apple ID 1050 Electronic Hardcore',
    status: 'verified',
    canaries: [
      {
        id: 'electronic-boc',
        taxonomyKey: 'electronic',
        genreLabel: 'IDM / Electronic',
        artistName: 'Boards of Canada',
        origin: 'Edinburgh, Scotland, UK',
        storefrontIso: 'GB',
        foundedYear: '1986',
        summary: 'Boards of Canada shaped warm, analog-textured IDM and ambient electronic music.',
        knownReleases: [
          { albumName: 'Music Has the Right to Children', releaseYear: '1998' },
          { albumName: 'Geogaddi', releaseYear: '2002' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Grammatical Country Guard (GB)',
      },
      {
        id: 'electronic-angerfist',
        taxonomyKey: 'electronic',
        genreLabel: 'Gabber / Hardcore Techno',
        artistName: 'Angerfist',
        origin: 'Almere, Netherlands',
        storefrontIso: 'NL',
        foundedYear: '2001',
        summary: 'Angerfist is a Dutch gabber and hardcore techno DJ and electronic rave producer.',
        knownReleases: [
          { albumName: 'Raise & Revolt', releaseYear: '2015' },
          { albumName: 'Creed of Chaos', releaseYear: '2017' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Apple ID 1050 Electronic Hardcore',
      },
    ],
  },
  {
    taxonomyKey: 'r b soul',
    displayName: 'R&B / Soul',
    subgenresAndEdgeCases: 'Classic Soul, Motown, Funk',
    status: 'verified',
    canaries: [
      {
        id: 'rnb-marvin-gaye',
        taxonomyKey: 'r b soul',
        genreLabel: 'Soul / R&B',
        artistName: 'Marvin Gaye',
        origin: 'Detroit, Michigan, USA',
        storefrontIso: 'US',
        foundedYear: '1961',
        summary: 'Marvin Gaye defined Motown soul and socially conscious R&B album craft.',
        knownReleases: [
          { albumName: "What's Going On", releaseYear: '1971' },
          { albumName: "Let's Get It On", releaseYear: '1973' },
        ],
        expectedOutcome: 'verify',
      },
    ],
  },
  {
    taxonomyKey: 'pop',
    displayName: 'Pop & Shibuya-kei',
    subgenresAndEdgeCases: 'Shibuya-kei Compound, Art Pop, Regional JP Storefront',
    status: 'verified',
    canaries: [
      {
        id: 'pop-cornelius',
        taxonomyKey: 'pop',
        genreLabel: 'Shibuya-kei / Art Pop',
        artistName: 'Cornelius',
        origin: 'Tokyo, Japan',
        storefrontIso: 'JP',
        foundedYear: '1993',
        summary: 'Cornelius became a defining voice of Tokyo Shibuya-kei and experimental art pop.',
        knownReleases: [
          { albumName: 'Fantasma', releaseYear: '1997' },
          { albumName: 'Point', releaseYear: '2001' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Shibuya-kei Compound + JP',
      },
    ],
  },
  {
    taxonomyKey: 'country',
    displayName: 'Country & Americana',
    subgenresAndEdgeCases: 'Outlaw Country, Alt-Country, Americana',
    status: 'verified',
    canaries: [
      {
        id: 'country-townes',
        taxonomyKey: 'country',
        genreLabel: 'Outlaw Country / Americana',
        artistName: 'Townes Van Zandt',
        origin: 'Houston, Texas, USA',
        storefrontIso: 'US',
        foundedYear: '1968',
        summary: 'Townes Van Zandt wrote stark, poetic outlaw country and Texas Americana songs.',
        knownReleases: [
          { albumName: 'Townes Van Zandt', releaseYear: '1969' },
          { albumName: 'Our Mother the Mountain', releaseYear: '1969' },
        ],
        expectedOutcome: 'verify',
      },
    ],
  },
  {
    taxonomyKey: 'classical',
    displayName: 'Classical & Neoclassical',
    subgenresAndEdgeCases: '<1920 Option A-Lite Fast-Path vs. >=1920 Studio-LP Waterfall',
    status: 'verified',
    canaries: [
      {
        id: 'classical-debussy',
        taxonomyKey: 'classical',
        genreLabel: 'Classical / Impressionist',
        artistName: 'Claude Debussy',
        origin: 'Paris, France',
        storefrontIso: 'FR',
        foundedYear: '1862',
        summary: 'Claude Debussy transformed French orchestral and piano classical music.',
        knownReleases: [
          { albumName: 'La Mer', releaseYear: '1905' },
          { albumName: 'Suite bergamasque', releaseYear: '1905' },
        ],
        expectedOutcome: 'verify',
        isPre1920Classical: true,
        edgeCaseTag: '<1920 Option A-Lite Fast-Path',
      },
      {
        id: 'classical-max-richter',
        taxonomyKey: 'classical',
        genreLabel: 'Neoclassical / Modern Classical',
        artistName: 'Max Richter',
        origin: 'London, England, UK',
        storefrontIso: 'GB',
        foundedYear: '2002',
        summary: 'Max Richter pairs modern classical composition with electronic minimalism.',
        knownReleases: [
          { albumName: 'The Blue Notebooks', releaseYear: '2004' },
          { albumName: 'Infra', releaseYear: '2010' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: '>=1920 Studio-LP Waterfall',
      },
    ],
  },
  {
    taxonomyKey: 'jazz',
    displayName: 'Jazz',
    subgenresAndEdgeCases: 'Modal Jazz, Bebop, Jazz Fusion',
    status: 'verified',
    canaries: [
      {
        id: 'jazz-miles-davis',
        taxonomyKey: 'jazz',
        genreLabel: 'Modal Jazz / Jazz Fusion',
        artistName: 'Miles Davis',
        origin: 'New York, USA',
        storefrontIso: 'US',
        foundedYear: '1944',
        summary: 'Miles Davis led foundational shifts from cool jazz and modal jazz to fusion.',
        knownReleases: [
          { albumName: 'Kind of Blue', releaseYear: '1959' },
          { albumName: 'Bitches Brew', releaseYear: '1970' },
        ],
        expectedOutcome: 'verify',
      },
    ],
  },
  {
    taxonomyKey: 'blues',
    displayName: 'Blues',
    subgenresAndEdgeCases: 'Chicago Blues, Electric Blues, Delta Blues',
    status: 'verified',
    canaries: [
      {
        id: 'blues-howlin-wolf',
        taxonomyKey: 'blues',
        genreLabel: 'Chicago Blues / Electric Blues',
        artistName: "Howlin' Wolf",
        origin: 'Chicago, Illinois, USA',
        storefrontIso: 'US',
        foundedYear: '1951',
        summary: "Howlin' Wolf brought thunderous vocals and raw energy to Chicago electric blues.",
        knownReleases: [
          { albumName: "Moanin' in the Moonlight", releaseYear: '1959' },
          { albumName: "Howlin' Wolf", releaseYear: '1962' },
        ],
        expectedOutcome: 'verify',
      },
    ],
  },
  {
    taxonomyKey: 'folk',
    displayName: 'Folk & Celtic Punk',
    subgenresAndEdgeCases: 'Folk Punk Compound, Traditional Folk, Celtic',
    status: 'verified',
    canaries: [
      {
        id: 'folk-the-pogues',
        taxonomyKey: 'folk',
        genreLabel: 'Celtic Punk / Folk Punk',
        artistName: 'The Pogues',
        origin: 'London, England, UK',
        storefrontIso: 'GB',
        foundedYear: '1982',
        summary: 'The Pogues fused Irish traditional folk instrumentation with London punk energy.',
        knownReleases: [
          { albumName: 'Rum Sodomy & the Lash', releaseYear: '1985' },
          { albumName: 'If I Should Fall from Grace with God', releaseYear: '1988' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Folk Punk Compound',
      },
    ],
  },
  {
    taxonomyKey: 'singer songwriter',
    displayName: 'Singer / Songwriter',
    subgenresAndEdgeCases: 'Acoustic, Contemporary Folk, Pre-Digital Catalog Gate',
    status: 'verified',
    canaries: [
      {
        id: 'singer-songwriter-nick-drake',
        taxonomyKey: 'singer songwriter',
        genreLabel: 'Singer/Songwriter',
        artistName: 'Nick Drake',
        origin: 'Tanworth-in-Arden, England, UK',
        storefrontIso: 'GB',
        foundedYear: '1968',
        summary: 'Nick Drake recorded intimate acoustic singer-songwriter albums in the late 1960s and early 1970s.',
        knownReleases: [
          { albumName: 'Five Leaves Left', releaseYear: '1969' },
          { albumName: 'Pink Moon', releaseYear: '1972' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Pre-Digital Catalog Gate',
      },
    ],
  },
  {
    taxonomyKey: 'reggae',
    displayName: 'Reggae & Dub',
    subgenresAndEdgeCases: 'Dub, Roots Reggae, Ska, Regional JM Storefront',
    status: 'verified',
    canaries: [
      {
        id: 'reggae-king-tubby',
        taxonomyKey: 'reggae',
        genreLabel: 'Dub / Reggae',
        artistName: 'King Tubby',
        origin: 'Kingston, Jamaica',
        storefrontIso: 'JM',
        foundedYear: '1968',
        summary: 'King Tubby invented modern dub mixing inside his Kingston reggae studio.',
        knownReleases: [
          { albumName: 'King Tubbys Meets Rockers Uptown', releaseYear: '1976' },
          { albumName: 'Dub from the Roots', releaseYear: '1974' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Regional JM Storefront',
      },
    ],
  },
  {
    taxonomyKey: 'latin',
    displayName: 'Latin & Bossa Nova',
    subgenresAndEdgeCases: 'Bossa Nova, MPB, Diacritic Folding, Regional BR Storefront',
    status: 'verified',
    canaries: [
      {
        id: 'latin-joao-gilberto',
        taxonomyKey: 'latin',
        genreLabel: 'Bossa Nova / MPB',
        artistName: 'João Gilberto',
        origin: 'Juazeiro, Brazil',
        storefrontIso: 'BR',
        foundedYear: '1958',
        summary: 'João Gilberto pioneered Brazilian bossa nova with hushed vocals and syncopated guitar.',
        knownReleases: [
          { albumName: 'Chega de Saudade', releaseYear: '1959' },
          { albumName: 'Getz/Gilberto', releaseYear: '1964' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Diacritic Folding + BR',
      },
    ],
  },
  {
    taxonomyKey: 'world',
    displayName: 'World & Afrobeat',
    subgenresAndEdgeCases: 'Afrobeat, Highlife, Regional NG + Worldwide Catch-All',
    status: 'verified',
    canaries: [
      {
        id: 'world-fela-kuti',
        taxonomyKey: 'world',
        genreLabel: 'Afrobeat',
        artistName: 'Fela Kuti',
        origin: 'Lagos, Nigeria',
        storefrontIso: 'NG',
        foundedYear: '1963',
        summary: 'Fela Kuti built Afrobeat in Lagos out of jazz horns, funk grooves, and West African rhythm.',
        knownReleases: [
          { albumName: 'Zombie', releaseYear: '1976' },
          { albumName: 'Expensive Shit', releaseYear: '1975' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Regional NG + Worldwide Catch-All',
      },
    ],
  },
  {
    taxonomyKey: 'soundtrack',
    displayName: 'Soundtrack & Score',
    subgenresAndEdgeCases: 'Film Score, Original Score, Regional IT Storefront',
    status: 'verified',
    canaries: [
      {
        id: 'soundtrack-ennio-morricone',
        taxonomyKey: 'soundtrack',
        genreLabel: 'Film Score / Soundtrack',
        artistName: 'Ennio Morricone',
        origin: 'Rome, Italy',
        storefrontIso: 'IT',
        foundedYear: '1961',
        summary: 'Ennio Morricone composed iconic Italian cinema film scores across five decades.',
        knownReleases: [
          { albumName: 'The Good, the Bad and the Ugly', releaseYear: '1966' },
          { albumName: 'Cinema Paradiso', releaseYear: '1988' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Regional IT Storefront',
      },
    ],
  },
  {
    taxonomyKey: 'new age',
    displayName: 'New Age & Ambient',
    subgenresAndEdgeCases: 'New Age, Space Music, Dungeon Synth, Regional IE Storefront',
    status: 'verified',
    canaries: [
      {
        id: 'new-age-enya',
        taxonomyKey: 'new age',
        genreLabel: 'New Age',
        artistName: 'Enya',
        origin: 'Gweedore, Ireland',
        storefrontIso: 'IE',
        foundedYear: '1986',
        summary: 'Enya defined layered vocal and synth New Age music out of Ireland.',
        knownReleases: [
          { albumName: 'Watermark', releaseYear: '1988' },
          { albumName: 'Shepherd Moons', releaseYear: '1991' },
        ],
        expectedOutcome: 'verify',
        edgeCaseTag: 'Regional IE Storefront',
      },
    ],
  },
  {
    taxonomyKey: 'negative_bouncer',
    displayName: 'Fail-Closed Bouncer',
    subgenresAndEdgeCases: 'Unindexed Micro-Act Rejection, Out-of-Print Homonym Trap',
    status: 'verified',
    canaries: [
      {
        id: 'negative-unindexed-micro',
        taxonomyKey: 'negative_bouncer',
        genreLabel: 'Indie Rock',
        artistName: 'NonExistentZceneMicroAct99421',
        origin: 'USA',
        storefrontIso: 'US',
        foundedYear: '2024',
        summary: 'Unindexed micro-act absent from live music catalogs.',
        knownReleases: [{ albumName: 'Imaginary Basement Tape', releaseYear: '2024' }],
        expectedOutcome: 'reject',
        edgeCaseTag: 'Unindexed Micro-Act',
      },
      {
        id: 'negative-reason-to-believe',
        taxonomyKey: 'negative_bouncer',
        genreLabel: 'Melodic Hardcore',
        artistName: 'Reason to Believe',
        origin: 'Orange County, California, USA',
        storefrontIso: 'US',
        foundedYear: '1986',
        summary: 'Reason to Believe was a Southern California melodic hardcore group formed in 1986.',
        knownReleases: [
          { albumName: 'Next Time From the Heart', releaseYear: '1988' },
          { albumName: 'When the World Stood Still', releaseYear: '1990' },
        ],
        expectedOutcome: 'reject',
        isEscapeHatch: true,
        edgeCaseTag: 'Out-of-Print Homonym Trap',
      },
    ],
  },
];

export const POSITIVE_TAXONOMY_KEYS: string[] = GENRE_COVERAGE_ROWS
  .filter((row) => row.taxonomyKey !== 'negative_bouncer')
  .map((row) => row.taxonomyKey);

export const GENRE_SMOKE_CANARIES: GenreSmokeCanary[] = GENRE_COVERAGE_ROWS.flatMap(
  (row) => row.canaries
);
