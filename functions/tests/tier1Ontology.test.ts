import fs from 'fs';
import path from 'path';
import { describe, it, expect } from 'vitest';
import {
  ARTIST_NODE_DETAILS_SCHEMA,
  LABEL_NODE_DETAILS_SCHEMA,
  sanitizeNotableArtistNotes,
} from '../src/services/curatorService';
import {
  isFullyQualifiedEntityProfile,
  qualifyCacheEntry,
} from '../src/services/cacheQualification';
import {
  validateArtistDetailsSchema,
} from '../src/processCurationJob';
import { sanitizeLabelProfile as sanitizeHealLabelProfile } from '../src/healOrphanedAsset';
import {
  enforceArtistCacheSchema,
  sanitizeLabelProfile as sanitizeClientLabelProfile,
} from '../../services/artistCacheService';

const BASE_SONIC_DNA = {
  aggression: 5,
  atmosphere: 6,
  melody: 7,
  experimentation: 5,
  electronic: 2,
  drive: 6,
};

function makeQualifiedArtist(overrides: any = {}) {
  return {
    summary: 'A landmark alternative rock band from Boston whose loud-quiet dynamics transformed late 1980s guitar music.',
    imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/aa/bb/cc/art.jpg',
    itunesArtistId: 2001,
    details: {
      artist: 'Pixies',
      genre: 'Alternative',
      style: 'Raw',
      origin: 'Boston, USA',
      founded: '1986',
      notableArtists: ['Sonic Youth', 'The Breeders'],
      ...(overrides.details || {}),
    },
    members: ['Black Francis (Vocals, Guitar)'],
    memberSlugs: ['black-francis'],
    producers: ['Steve Albini'],
    producerSlugs: ['steve-albini'],
    discography: [{ albumName: 'Surfer Rosa', releaseYear: '1988' }],
    links: [],
    recommendationReason: 'Blueprint for alternative rock dynamic contrast.',
    youtubeSearchQuery: 'Pixies Surfer Rosa live',
    sonicDna: BASE_SONIC_DNA,
    ...overrides,
  };
}

function makeQualifiedLabel(overrides: any = {}) {
  return {
    summary: 'Influential British independent record label founded in 1980 known for ethereal dream pop and stark monochrome artwork.',
    imageUrl: null,
    details: {
      artist: '4AD',
      genre: 'Dream Pop',
      origin: 'London, United Kingdom',
      founded: '1980',
      parentLabel: 'Beggars Group',
      parentLabelSlug: 'beggars',
      notableArtists: ['Cocteau Twins', 'Pixies'],
      ...(overrides.details || {}),
    },
    founders: ['Ivo Watts-Russell', 'Peter Kent'],
    founderSlugs: ['ivo-watts-russell', 'peter-kent'],
    discography: [],
    links: [],
    recommendationReason: 'Shaped the visual and sonic language of 1980s art-rock.',
    youtubeSearchQuery: '4AD documentary',
    ...overrides,
  };
}

describe('v50.1 Tier 1 Ontology Backend Contracts', () => {
  it('enforces required ontology fields on ARTIST and LABEL schemas with clean separation', () => {
    expect(ARTIST_NODE_DETAILS_SCHEMA.properties.producers).toBeDefined();
    expect(ARTIST_NODE_DETAILS_SCHEMA.required).toContain('producers');
    expect((ARTIST_NODE_DETAILS_SCHEMA.properties as any).founders).toBeUndefined();
    expect((ARTIST_NODE_DETAILS_SCHEMA.properties.details.properties as any).parentLabel).toBeUndefined();
    expect((ARTIST_NODE_DETAILS_SCHEMA.properties.details.properties as any).notableArtistNotes).toBeDefined();
    expect(ARTIST_NODE_DETAILS_SCHEMA.properties.details.required).toContain('notableArtistNotes');

    expect(LABEL_NODE_DETAILS_SCHEMA.properties.founders).toBeDefined();
    expect(LABEL_NODE_DETAILS_SCHEMA.required).toContain('founders');
    expect(LABEL_NODE_DETAILS_SCHEMA.properties.details.properties.parentLabel).toBeDefined();
    expect(LABEL_NODE_DETAILS_SCHEMA.properties.details.required).toContain('parentLabel');
    expect((LABEL_NODE_DETAILS_SCHEMA.properties.details.properties as any).notableArtistNotes).toBeDefined();
    expect(LABEL_NODE_DETAILS_SCHEMA.properties.details.required).toContain('notableArtistNotes');
    expect((LABEL_NODE_DETAILS_SCHEMA.properties as any).producers).toBeUndefined();
    expect((LABEL_NODE_DETAILS_SCHEMA.properties as any).sonicDna).toBeUndefined();
  });

  it('sanitizes notableArtistNotes from Gemini array or slug map, strips em-dashes, and drops leaked non-peers', () => {
    const cleaned = sanitizeNotableArtistNotes(
      [
        { artist: 'R.E.M.', reason: 'Shared college-radio touring circuits — shaping indie guitar tones [1]' },
        { artist: 'Black Francis', reason: 'Band member who should be stripped from notes.' },
        { artist: 'The Breeders', reason: 'Co-founded by Kim Deal alongside Pixies lineage' },
      ],
      ['R.E.M.', 'The Breeders']
    );
    expect(cleaned).toEqual({
      'r-e-m': 'Shared college-radio touring circuits, shaping indie guitar tones.',
      'the-breeders': 'Co-founded by Kim Deal alongside Pixies lineage.',
    });
    expect(sanitizeNotableArtistNotes(cleaned, ['R.E.M.', 'The Breeders'])).toEqual(cleaned);
    expect(Object.values(cleaned!).join(' ')).not.toContain('\u2014');
    expect(sanitizeNotableArtistNotes([], ['The Breeders'])).toBeUndefined();
  });

  it('strictly enforces ontology presence in isFullyQualifiedEntityProfile, qualifyCacheEntry, validateArtistDetailsSchema, and enforceArtistCacheSchema', () => {
    const artist = makeQualifiedArtist();
    const label = makeQualifiedLabel();
    expect(isFullyQualifiedEntityProfile(artist, false, 'us')).toBe(true);
    expect(isFullyQualifiedEntityProfile(label, true)).toBe(true);
    expect(() => validateArtistDetailsSchema('pixies-us', artist, 'us')).not.toThrow();
    expect(() => enforceArtistCacheSchema({ isDeep: true, detailsCache: artist })).not.toThrow();
    expect(() => enforceArtistCacheSchema({ type: 'label', isDeep: true, detailsCache: label })).not.toThrow();

    // Honest empty arrays pass
    const undergroundArtist = makeQualifiedArtist({ members: [], memberSlugs: [], producers: [], producerSlugs: [] });
    const indieLabel = makeQualifiedLabel({
      details: { artist: 'Dischord', genre: 'Post-Hardcore', origin: 'Washington, D.C., USA', founded: '1980', parentLabel: null, parentLabelSlug: null, notableArtists: ['Fugazi'] },
      founders: [],
      founderSlugs: [],
    });
    expect(isFullyQualifiedEntityProfile(undergroundArtist, false, 'us')).toBe(true);
    expect(isFullyQualifiedEntityProfile(indieLabel, true)).toBe(true);

    // Pre-ontology docs fail strictly (clean-slate, zero legacy fallbacks)
    const legacyArtist = { ...artist };
    delete (legacyArtist as any).memberSlugs;
    delete (legacyArtist as any).producers;
    delete (legacyArtist as any).producerSlugs;
    expect(isFullyQualifiedEntityProfile(legacyArtist, false, 'us')).toBe(false);
    expect(() => validateArtistDetailsSchema('pixies-us', legacyArtist, 'us')).toThrow(/memberSlugs/);
    expect(() => enforceArtistCacheSchema({ isDeep: true, detailsCache: legacyArtist })).toThrow(/memberSlugs/);

    const legacyLabel = { ...label, details: { ...label.details } };
    delete (legacyLabel as any).founders;
    delete (legacyLabel as any).founderSlugs;
    delete (legacyLabel.details as any).parentLabel;
    expect(isFullyQualifiedEntityProfile(legacyLabel, true)).toBe(false);
    expect(() => enforceArtistCacheSchema({ type: 'label', isDeep: true, detailsCache: legacyLabel })).toThrow(/founders/);

    const qual = qualifyCacheEntry({
      artistId: 'pixies',
      graphData: JSON.stringify({ nodes: [{ id: 'pixies-us', type: 'artist' }], links: [{ source: 'pixies-us', target: 'alt' }] }),
      synthesisRationale: 'This is a sufficiently long editorial synthesis rationale describing the scene lineage.',
      detailsCache: legacyArtist,
    }, 'pixies-us');
    expect(qual.verdict).toBe('STUB');
    expect(qual.missing).toContain('ontology');
  });

  it('preserves label ontology and strips artist-only fields in sanitizeLabelProfile across backend and client', () => {
    const baseLabel = makeQualifiedLabel();
    const raw = {
      ...baseLabel,
      details: {
        ...baseLabel.details,
        notableArtistNotes: [
          { artist: 'Cocteau Twins', reason: 'Defined the ethereal dream-pop signature of 4AD.' },
          { artist: 'Pixies', reason: 'Launched American alt-rock dynamics onto the label roster.' },
        ],
      },
      memberSlugs: ['bad-leak'],
      producers: ['Should Strip'],
      producerSlugs: ['should-strip'],
      sonicDna: BASE_SONIC_DNA,
    };
    const fromHeal = sanitizeHealLabelProfile(raw);
    const fromClient = sanitizeClientLabelProfile(raw);

    for (const sanitized of [fromHeal, fromClient]) {
      expect(sanitized.details.parentLabel).toBe('Beggars Group');
      expect(sanitized.details.parentLabelSlug).toBe('beggars');
      expect(sanitized.details.notableArtistNotes).toEqual({
        'cocteau-twins': 'Defined the ethereal dream-pop signature of 4AD.',
        pixies: 'Launched American alt-rock dynamics onto the label roster.',
      });
      expect(sanitized.founders).toEqual(['Ivo Watts-Russell', 'Peter Kent']);
      expect(sanitized.founderSlugs).toEqual(['ivo-watts-russell', 'peter-kent']);
      expect(sanitized.memberSlugs).toBeUndefined();
      expect(sanitized.producers).toBeUndefined();
      expect(sanitized.producerSlugs).toBeUndefined();
      expect(sanitized.sonicDna).toBeUndefined();
    }
  });

  it('enforces Column 2 Tabula Rasa, Step 3/3B receipt injection, and wallet-preserving clean reset script', () => {
    const pipelineSrc = fs.readFileSync(path.resolve(__dirname, '../src/executeCurationPipeline.ts'), 'utf8');
    expect(pipelineSrc).not.toContain('shared/ontology');
    expect(pipelineSrc).not.toContain('computeProjectOntologyReceipts');

    const curatorSrc = fs.readFileSync(path.resolve(__dirname, '../src/services/curatorService.ts'), 'utf8');
    expect(curatorSrc).toContain('VERIFIED SCENE LINEAGE RECEIPTS');
    expect(curatorSrc).toContain('VERIFIED CROSS-SCENE & PROJECT LINEAGE RECEIPTS');
    expect(curatorSrc).toContain('stripMachineOntologySlugs');

    const healSrc = fs.readFileSync(path.resolve(__dirname, '../src/healOrphanedAsset.ts'), 'utf8');
    expect(healSrc).toContain('delete synthesizedDetails.producers;');
    expect(healSrc).toContain('delete synthesizedDetails.memberSlugs;');

    const resetSrc = fs.readFileSync(path.resolve(__dirname, '../../scripts/execute_v49_clean_reset.cjs'), 'utf8');
    expect(resetSrc).toContain("'ttsDailyUsage'");
    expect(resetSrc).toContain('--reset-wallets');
    expect(resetSrc).toContain('const BASE_OWNER_SUBCOLLECTION_TARGETS');
    expect(resetSrc).toContain('const WALLET_SUBCOLLECTION_TARGETS');
    expect(resetSrc).toContain('ttsEnabled: FieldValue.delete()');
  });
});
