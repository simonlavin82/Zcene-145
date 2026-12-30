import { describe, it, expect } from 'vitest';
import {
  sanitizeBioText as backendSanitizeBioText,
  sanitizeNotableArtists as backendSanitizeNotableArtists,
  sanitizeAlbumName as backendSanitizeAlbumName,
  applyEssentialAlbumBadges,
  deduplicateDiscographyItems,
  sanitizeTextOnlyDiscography,
  ARTIST_NODE_DETAILS_SCHEMA,
  LABEL_NODE_DETAILS_SCHEMA,
  FETCH_NODE_DETAILS_PROMPT_TEMPLATE,
  buildHydrationIdentityLockBlock,
} from '../src/services/curatorService';
import { isPreRecordingClassicalComposer, parseHistoricalFoundedYear } from '../../shared/genreNormalization';
import { hasMemberNameCityCollision, sanitizeEntityOrigin } from '../../shared/isoCountries';
import {
  verifyOriginCityMatchesCountry,
  isOriginCityVerifiedForCountry,
  isPlaceVerifiedInCountry,
  findCountriesForPlace,
} from '../src/services/originGeoVerifier';
import { isFullyQualifiedEntityProfile } from '../src/services/cacheQualification';
import { normalizeDetailsForWrite, validateArtistDetailsSchema } from '../src/processCurationJob';
import {
  sanitizeBioText as frontendSanitizeBioText,
  sanitizeNotableArtists as frontendSanitizeNotableArtists,
  sanitizeAlbumName as frontendSanitizeAlbumName,
} from '../../services/geminiService';
import { enforceArtistCacheSchema } from '../../services/artistCacheService';

describe('Bio Scannability & Grounding Sanitization (curatorService & geminiService)', () => {
  describe('1. sanitizeBioText Lead-In Capitalization & Citation Trailing Space Removal', () => {
    it('strips leading space and capitalizes lowercase " key stylistic elements include:"', () => {
      const rawNailsBio = `**Nails** is an American extreme music outfit formed in Oxnard, California in 2007.

 key stylistic elements include:
* Down-tuned HM-2 guitar distortion creating a razor-sharp wall of sound.
* Blistering blast beats combined with suffocating sludge breakdowns.
* Unapologetically brief album durations delivering maximum sonic velocity.

Through unrelenting studio releases and chaotic live performances, they carved out a reputation.`;

      const cleanedBackend = backendSanitizeBioText(rawNailsBio);
      const cleanedFrontend = frontendSanitizeBioText(rawNailsBio);

      expect(cleanedBackend).toContain('\n\nKey stylistic elements include:\n* Down-tuned HM-2');
      expect(cleanedFrontend).toContain('\n\nKey stylistic elements include:\n* Down-tuned HM-2');
      expect(cleanedBackend).not.toContain(' key stylistic');
      expect(cleanedFrontend).not.toContain(' key stylistic');
    });

    it('capitalizes " key elements of their sound include:" and consumes citation trailing spaces', () => {
      const rawKnockedLooseBio = `**Knocked Loose** is an American hardcore punk band formed in Oldham County, Kentucky in 2013.[1]

[2] key elements of their sound include:
* Piercing high-register screams paired with subterranean breakdowns
* Heavy influence from late-90s metallic hardcore and death metal
* Dissonant guitar work coupled with unrelenting percussion`;

      const cleanedBackend = backendSanitizeBioText(rawKnockedLooseBio);
      const cleanedFrontend = frontendSanitizeBioText(rawKnockedLooseBio);

      expect(cleanedBackend).toContain('Kentucky in 2013.\n\nKey elements of their sound include:\n* Piercing');
      expect(cleanedFrontend).toContain('Kentucky in 2013.\n\nKey elements of their sound include:\n* Piercing');
      expect(cleanedBackend).not.toContain('[1]');
      expect(cleanedBackend).not.toContain('[2]');
    });

    it('capitalizes label lead-in lines like " key attributes of the label\'s roster include:"', () => {
      const rawLabelBio = `**Pure Noise Records** is an independent record label.

 key attributes of the label's roster include:
* **Genre Versatility**: Bridging melodic pop-punk and metallic hardcore.
* **Scene Dominance**: Champions of DIY counterculture.`;

      const cleaned = backendSanitizeBioText(rawLabelBio);
      expect(cleaned).toContain('\n\nKey attributes of the label\'s roster include:\n* **Genre Versatility**');
      expect(cleaned).not.toContain(' key attributes');
    });
  });

  describe('2. sanitizeBioText Clumped Single-Bullet Unpacking With Capitalized Items', () => {
    it('unpacks Vein.fm clumped single bullet into individual capitalized bullet items', () => {
      const rawVeinBio = `Formed in Boston, Massachusetts, **Vein.fm** quickly established themselves as one of the most volatile forces in modern heavy music.

Their groundbreaking debut LP *Errorzone* received widespread acclaim.

* **Key Characteristics**: blistering breakdowns, sample-heavy glitch textures, erratic mathcore tempo shifts, and oppressive atmosphere.`;

      const cleaned = backendSanitizeBioText(rawVeinBio);

      expect(cleaned).toContain('Key stylistic traits include:');
      expect(cleaned).toContain('* Blistering breakdowns');
      expect(cleaned).toContain('* Sample-heavy glitch textures');
      expect(cleaned).toContain('* Erratic mathcore tempo shifts');
      expect(cleaned).toContain('* Oppressive atmosphere');
      expect(cleaned).not.toContain('* **Key Characteristics**:');
    });

    it('frontend sanitizeBioText matches backend unpacking behavior with capitalized items', () => {
      const rawClumped = `Intro paragraph.

* **Key Characteristics**: heavy grooves, frantic blast beats, and dark ambience.`;

      const cleanedFrontend = frontendSanitizeBioText(rawClumped);

      expect(cleanedFrontend).toContain('Key stylistic traits include:');
      expect(cleanedFrontend).toContain('* Heavy grooves');
      expect(cleanedFrontend).toContain('* Frantic blast beats');
      expect(cleanedFrontend).toContain('* Dark ambience');
    });

    it('leaves already properly formatted multi-bullet lists untouched', () => {
      const multiBulletBio = `Intro.

Key stylistic traits include:
* Interlocking guitar melodies
* Earnest, high-energy vocals
* Dynamic song structures`;

      const cleaned = backendSanitizeBioText(multiBulletBio);
      expect(cleaned).toBe(multiBulletBio);
    });
  });

  describe('3. sanitizeNotableArtists Sentence-Pill & Category Phrase Filtering', () => {
    it('strips sentence-length descriptive clauses like Knocked Loose bug', () => {
      const rawNotable = [
        'Inclusive of modern metallic hardcore and beatdown acts',
        'Jesus Piece',
        'Code Orange',
        'Fleshwater'
      ];

      const cleanedBackend = backendSanitizeNotableArtists(rawNotable);
      const cleanedFrontend = frontendSanitizeNotableArtists(rawNotable);

      expect(cleanedBackend).toEqual(['Jesus Piece', 'Code Orange', 'Fleshwater']);
      expect(cleanedFrontend).toEqual(['Jesus Piece', 'Code Orange', 'Fleshwater']);
      expect(cleanedBackend).not.toContain('Inclusive of modern metallic hardcore and beatdown acts');
    });

    it('strips generic descriptive phrases, sentence prefixes, and category noise', () => {
      const dirtyList = [
        'associated with post-hardcore bands and peers',
        'Various artists from Boston scene',
        'Turnstile',
        'peers in modern aggressive music',
        'Terror',
        'Bands like Hatebreed and Madball.',
        'Incendiary'
      ];

      const cleaned = backendSanitizeNotableArtists(dirtyList);
      expect(cleaned).toEqual(['Turnstile', 'Terror', 'Incendiary']);
    });

    it('handles non-array and empty inputs safely', () => {
      expect(backendSanitizeNotableArtists(null)).toEqual([]);
      expect(backendSanitizeNotableArtists(undefined)).toEqual([]);
      expect(backendSanitizeNotableArtists([])).toEqual([]);
      expect(backendSanitizeNotableArtists('Not an array' as any)).toEqual([]);
    });
  });

  describe('4. sanitizeAlbumName Algorithmic Parenthesis Balancing & Normalization', () => {
    it('normalizes Southern Lord Sunn O))) release to 4 closing parentheses with notableArtists context', () => {
      const rawTitle = 'Flight of the Behemoth (Sunn O)))';
      const notable = ['Sunn O)))', 'Earth', 'Boris', 'Power Trip'];

      const cleanedBackend = backendSanitizeAlbumName(rawTitle, notable);
      const cleanedFrontend = frontendSanitizeAlbumName(rawTitle, notable);

      expect(cleanedBackend).toBe('Flight of the Behemoth (Sunn O))))');
      expect(cleanedFrontend).toBe('Flight of the Behemoth (Sunn O))))');
    });

    it('normalizes Southern Lord Sunn O))) release even without notableArtists context', () => {
      const rawTitle = 'Flight of the Behemoth (Sunn O)))';

      const cleanedBackend = backendSanitizeAlbumName(rawTitle);
      const cleanedFrontend = frontendSanitizeAlbumName(rawTitle);

      expect(cleanedBackend).toBe('Flight of the Behemoth (Sunn O))))');
      expect(cleanedFrontend).toBe('Flight of the Behemoth (Sunn O))))');
    });

    it('leaves already properly balanced 4-parentheses Sunn O)))) releases untouched', () => {
      const balancedTitle = 'Flight of the Behemoth (Sunn O))))';
      const notable = ['Sunn O)))'];

      expect(backendSanitizeAlbumName(balancedTitle, notable)).toBe('Flight of the Behemoth (Sunn O))))');
      expect(frontendSanitizeAlbumName(balancedTitle, notable)).toBe('Flight of the Behemoth (Sunn O))))');
    });

    it('leaves standard balanced releases completely untouched', () => {
      const release1 = 'HEX; Or Printing in the Infernal Method (Earth)';
      const release2 = 'Manifest Decimation (Power Trip)';

      expect(backendSanitizeAlbumName(release1, ['Earth'])).toBe(release1);
      expect(backendSanitizeAlbumName(release2, ['Power Trip'])).toBe(release2);
      expect(frontendSanitizeAlbumName(release1, ['Earth'])).toBe(release1);
      expect(frontendSanitizeAlbumName(release2, ['Power Trip'])).toBe(release2);
    });

    it('balances generic unclosed parentheses when openCount > closeCount', () => {
      const unclosedTitle = 'Live at the Roadburn Festival (Special Edition';
      expect(backendSanitizeAlbumName(unclosedTitle)).toBe('Live at the Roadburn Festival (Special Edition)');
      expect(frontendSanitizeAlbumName(unclosedTitle)).toBe('Live at the Roadburn Festival (Special Edition)');
    });

    it('balances parenthetical attributions for artists with parentheses like (hed) p.e.', () => {
      const rawTitle = 'Broke ((hed) p.e.';
      const notable = ['(hed) p.e.'];
      expect(backendSanitizeAlbumName(rawTitle, notable)).toBe('Broke ((hed) p.e.)');
      expect(frontendSanitizeAlbumName(rawTitle, notable)).toBe('Broke ((hed) p.e.)');
    });
  });

  describe('5. Systemic Label imageUrl: null Enforcement in Schema Enforcement', () => {
    it('forces imageUrl to null for label payload in enforceArtistCacheSchema', () => {
      const labelPayload = {
        type: 'label',
        imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/2/23/Roadrunner_Records_logo.svg',
        detailsCache: {
          summary: 'Roadrunner Records bio...',
          imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/2/23/Roadrunner_Records_logo.svg',
          details: {
            genre: 'Heavy Metal',
            origin: 'New York',
            founded: '1980',
            notableArtists: ['Slipknot', 'Sepultura']
          }
        }
      };

      enforceArtistCacheSchema(labelPayload);

      expect(labelPayload.imageUrl).toBeNull();
      expect(labelPayload.detailsCache.imageUrl).toBeNull();
    });

    it('forces imageUrl to null for labelId payload in enforceArtistCacheSchema', () => {
      const labelPayload = {
        labelId: 'pure-noise',
        imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d9/Pure_Noise_Records_logo.svg/1200px-Pure_Noise_Records_logo.svg.png',
        detailsCache: JSON.stringify({
          summary: 'Pure Noise Records bio...',
          imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d9/Pure_Noise_Records_logo.svg/1200px-Pure_Noise_Records_logo.svg.png',
          details: {
            genre: 'Punk',
            origin: 'Berkeley, CA',
            founded: '2009',
            notableArtists: ['Knocked Loose']
          }
        })
      };

      enforceArtistCacheSchema(labelPayload);

      expect(labelPayload.imageUrl).toBeNull();
      const parsed = JSON.parse(labelPayload.detailsCache as string);
      expect(parsed.imageUrl).toBeNull();
    });
  });

  describe('6. Pre-Recording Classical Helper & ESSENTIAL Badge Matching Hygiene', () => {
    it('classifies pre-1920 classical composers accurately without catching modern neoclassical or rock hybrids', () => {
      expect(isPreRecordingClassicalComposer('Classical', '1770')).toBe(true);
      expect(isPreRecordingClassicalComposer('Impressionist Classical', '1862')).toBe(true);
      expect(isPreRecordingClassicalComposer('Baroque', '1685')).toBe(true);
      expect(isPreRecordingClassicalComposer('Neoclassical', '1966')).toBe(false);
      expect(isPreRecordingClassicalComposer('Baroque Pop', '1966')).toBe(false);
      expect(isPreRecordingClassicalComposer('Symphonic Metal', '1996')).toBe(false);
      expect(isPreRecordingClassicalComposer('Hardcore Punk', '1988')).toBe(false);
      expect(isPreRecordingClassicalComposer('Classical', '')).toBe(false);
    });

    it('matches edition suffixes, symbol-only titles, Missing early record fallback (Set It Off), caps at 2, and hides <= 3', () => {
      // Missing early album ("Set It Off") skips cleanly to ranked #2 & #3 without injecting unplayable row
      const madballReconciled = [
        { albumName: 'Ball of Destruction', releaseYear: '1989', itunesCollectionId: 101 },
        { albumName: 'Demonstrating My Style (Bonus Track Version)', releaseYear: '1996', itunesCollectionId: 102 },
        { albumName: 'Look My Way [Remastered]', releaseYear: '1998', itunesCollectionId: 103 },
        { albumName: 'Hold It Down (Deluxe Edition)', releaseYear: '2000', itunesCollectionId: 104 },
      ];
      const madballBadged = applyEssentialAlbumBadges(madballReconciled, [
        'Set It Off',
        'Demonstrating My Style',
        'Hold It Down',
      ]);
      expect(madballBadged).toHaveLength(4);
      expect(madballBadged.some((d) => /set it off/i.test(d.albumName))).toBe(false);
      expect(madballBadged.map((d) => Boolean(d.isEssential))).toEqual([false, true, false, true]);

      // Symbol-only title + & vs and + hard cap at 2 even with 3 matches
      const symbolAndAmpReconciled = [
        { albumName: '( )', releaseYear: '2002', itunesCollectionId: 201 },
        { albumName: 'Ágætis byrjun', releaseYear: '1999', itunesCollectionId: 202 },
        { albumName: 'Takk & More', releaseYear: '2005', itunesCollectionId: 203 },
        { albumName: 'Valtari', releaseYear: '2012', itunesCollectionId: 204 },
      ];
      const symbolBadged = applyEssentialAlbumBadges(symbolAndAmpReconciled, [
        '( )',
        'Takk and More',
        'Valtari',
      ]);
      expect(symbolBadged.map((d) => Boolean(d.isEssential))).toEqual([true, false, true, false]);

      // <= 3 items strips all isEssential flags
      const shortBadged = applyEssentialAlbumBadges(madballReconciled.slice(0, 3), [
        'Demonstrating My Style',
        'Look My Way',
      ]);
      expect(shortBadged.every((d) => !('isEssential' in d))).toBe(true);

      // Empty essentialAlbums (e.g. $0.00 iTunes-only re-scrape) preserves existing flags capped at 2
      const preserved = applyEssentialAlbumBadges(
        [
          { albumName: 'A', releaseYear: '1990', isEssential: true },
          { albumName: 'B', releaseYear: '1992', isEssential: true },
          { albumName: 'C', releaseYear: '1994', isEssential: true },
          { albumName: 'D', releaseYear: '1996' },
        ],
        []
      );
      expect(preserved.map((d) => Boolean(d.isEssential))).toEqual([true, true, false, false]);
    });

    it('preserves isEssential in deduplicateDiscographyItems & sanitizeTextOnlyDiscography, enforces schema/write stripping, and keeps cacheQualification agnostic', () => {
      const deduped = deduplicateDiscographyItems([
        { albumName: 'Classic LP', releaseYear: '', isEssential: false },
        { albumName: 'Classic LP', releaseYear: '1994', isEssential: true, itunesCollectionId: 999 },
      ]);
      expect(deduped).toEqual([{ albumName: 'Classic LP', releaseYear: '1994', isEssential: true, itunesCollectionId: 999 }]);

      const textOnly = sanitizeTextOnlyDiscography([
        { albumName: 'Symphony No. 9', releaseYear: '1824', itunesCollectionId: 12345, isEssential: true },
      ]);
      expect(textOnly).toEqual([{ albumName: 'Symphony No. 9', releaseYear: '1824', isEssential: true }]);

      expect(ARTIST_NODE_DETAILS_SCHEMA.properties).toHaveProperty('essentialAlbums');
      expect(ARTIST_NODE_DETAILS_SCHEMA.required).toContain('essentialAlbums');
      expect(LABEL_NODE_DETAILS_SCHEMA.properties).not.toHaveProperty('essentialAlbums');

      const writeClean = normalizeDetailsForWrite({
        _isReadOnly: true,
        essentialAlbums: ['Album A', 'Album B'],
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/a.jpg',
        discography: [{ albumName: 'Album A', releaseYear: '1999', isEssential: true }],
      });
      expect(writeClean).not.toHaveProperty('_isReadOnly');
      expect(writeClean).not.toHaveProperty('essentialAlbums');
      expect(writeClean.discography[0].isEssential).toBe(true);

      const baseArtist = {
        summary: 'A landmark band with a long enough biography to satisfy qualification checks easily.',
        details: {
          artist: 'Test Band',
          genre: 'Post-Hardcore',
          style: 'Melodic',
          origin: 'Chicago, USA',
          founded: '1995',
          notableArtists: ['Peer One', 'Peer Two'],
        },
        members: ['Alex (Vocals)'],
        memberSlugs: ['alex'],
        producers: [],
        producerSlugs: [],
        discography: [
          { albumName: 'One', releaseYear: '1996' },
          { albumName: 'Two', releaseYear: '1998' },
        ],
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/test.jpg',
        recommendationReason: 'Essential bridge across 1990s Midwestern post-hardcore.',
        sonicDna: { aggression: 6, atmosphere: 5, melody: 7, experimentation: 5, electronic: 1, drive: 8 },
      };
      expect(isFullyQualifiedEntityProfile(baseArtist, false, 'us')).toBe(true);
      expect(
        isFullyQualifiedEntityProfile(
          {
            ...baseArtist,
            discography: [
              { albumName: 'One', releaseYear: '1996', isEssential: true },
              { albumName: 'Two', releaseYear: '1998' },
            ],
          },
          false,
          'us'
        )
      ).toBe(true);
    });
  });

  describe('Phase 2 (Track 1): Classical Prompt Exception, Identity Lock & Historical Founded Years', () => {
    it('documents the pre-1920 classical composition exception in schema, prompt, and Beethoven identity lock without loosening modern bands', () => {
      expect(ARTIST_NODE_DETAILS_SCHEMA.properties.discography.description).toContain('1920');
      expect(ARTIST_NODE_DETAILS_SCHEMA.properties.discography.description).toContain('4 to 6 landmark musical compositions');
      expect(FETCH_NODE_DETAILS_PROMPT_TEMPLATE).toContain('born before 1920');
      expect(FETCH_NODE_DETAILS_PROMPT_TEMPLATE).toContain('composition or premiere year (YYYY)');
      expect(FETCH_NODE_DETAILS_PROMPT_TEMPLATE).toContain('MUST return an empty array: "discography": []');

      const classicalLock = buildHydrationIdentityLockBlock('Ludwig van Beethoven', 'artist', {
        originHint: 'Germany',
        countryIso: 'de',
        genreHint: 'Classical',
      });
      expect(classicalLock).toContain('4 to 6 landmark musical compositions');

      const modernLock = buildHydrationIdentityLockBlock('Beethoven', 'artist', {
        originHint: 'USA',
        countryIso: 'us',
        genreHint: 'Indie Rock',
      });
      expect(modernLock).not.toContain('4 to 6 landmark musical compositions');
    });

    it('forbids parenthetical modern-border glosses like (now ...) in details.origin prompt & identity lock', () => {
      expect(FETCH_NODE_DETAILS_PROMPT_TEMPLATE).toContain("NEVER append parenthetical modern-border glosses like '(now ...)'");

      const hummelLock = buildHydrationIdentityLockBlock('Johann Nepomuk Hummel', 'artist', {
        originHint: 'Austria',
        countryIso: 'at',
        genreHint: 'Classical',
      });
      expect(hummelLock).toContain("without parenthetical '(now ...)' or '(formerly ...)' glosses");
    });

    it('parseHistoricalFoundedYear extracts pre-1900 composer birth years and modern years while rejecting invalid strings', () => {
      expect(parseHistoricalFoundedYear('1770')).toBe(1770);
      expect(parseHistoricalFoundedYear('Born 1756')).toBe(1756);
      expect(parseHistoricalFoundedYear(1732)).toBe(1732);
      expect(parseHistoricalFoundedYear('c. 1899')).toBe(1899);
      expect(parseHistoricalFoundedYear('1994')).toBe(1994);
      expect(parseHistoricalFoundedYear('Unknown')).toBeUndefined();
      expect(parseHistoricalFoundedYear('')).toBeUndefined();
    });
  });

  describe('Hydration Origin Guard & Member-Name-as-City Sanitizer', () => {
    it('allows country-only origins and forbids guessing cities or substituting founder/member names in schemas, prompts, and identity lock', () => {
      expect(ARTIST_NODE_DETAILS_SCHEMA.properties.details.properties.origin.description).toContain("'Country' alone");
      expect(ARTIST_NODE_DETAILS_SCHEMA.properties.details.properties.origin.description).toContain('NEVER guess a city');
      expect(LABEL_NODE_DETAILS_SCHEMA.properties.details.properties.origin.description).toContain("'Country' alone");
      expect(LABEL_NODE_DETAILS_SCHEMA.properties.details.properties.origin.description).toContain('NEVER guess a city');

      expect(FETCH_NODE_DETAILS_PROMPT_TEMPLATE).toContain("canonical 'Country' alone (e.g. 'France', 'United Kingdom')");
      expect(FETCH_NODE_DETAILS_PROMPT_TEMPLATE).toContain("NEVER guess a city or substitute a founder's or member's name");

      const igorrrLock = buildHydrationIdentityLockBlock('Igorrr', 'artist', {
        originHint: 'France',
        countryIso: 'fr',
        genreHint: 'Avant-Garde Metal',
      });
      expect(igorrrLock).toContain("or 'France' alone when no specific hometown city is established");
      expect(igorrrLock).toContain("never guess a city or substitute a founder's or member's name");
    });

    it('sanitizeEntityOrigin strips founder/member and artist-name city collisions down to canonical country while preserving verified real cities', () => {
      expect(
        sanitizeEntityOrigin(
          'Gautier, France',
          ['Gautier Serre (Guitars, Programming, Instrumentation, Vocals)', 'JB Le Bail (Harsh Vocals)'],
          'Igorrr',
          'fr'
        )
      ).toBe('France');

      expect(
        sanitizeEntityOrigin(
          'Serre, France',
          ['"Gautier" Serre (Vocals, Programming)'],
          'Igorrr',
          'fr'
        )
      ).toBe('France');

      expect(
        sanitizeEntityOrigin(
          'Igorrr, France',
          ['Gautier Serre (Programming)'],
          'Igorrr',
          'fr'
        )
      ).toBe('France');

      // Preserve verified real city collisions
      expect(sanitizeEntityOrigin('Boston, USA', ['Tom Scholz (Guitar)'], 'Boston', 'us')).toBe('Boston, USA');
      expect(sanitizeEntityOrigin('Austin, USA', ['Austin Carlile (Vocals)'], 'Of Mice & Men', 'us')).toBe('Austin, USA');
      expect(sanitizeEntityOrigin('Sydney, Australia', ['Sydney Sierota (Vocals)'], 'Echosmith', 'au')).toBe('Sydney, Australia');
      expect(sanitizeEntityOrigin('Jackson, USA', ['Michael Jackson (Vocals)'], 'Test Band', 'us')).toBe('Jackson, USA');
      expect(sanitizeEntityOrigin('Florence, Italy', ['Florence Welch (Vocals)'], 'Test Ensemble', 'it')).toBe('Florence, Italy');

      // Preserve country-only and multi-origin strings
      expect(sanitizeEntityOrigin('France', ['Gautier Serre (Programming)'], 'Igorrr', 'fr')).toBe('France');
      expect(sanitizeEntityOrigin('Paris, France / New York, USA', ['Fred Avril (Keys)'], 'Celluloid', null)).toBe('Paris, France / New York, USA');
      expect(hasMemberNameCityCollision('Gautier, France', ['Gautier Serre (Guitars)'], 'Igorrr')).toBe(true);
      expect(hasMemberNameCityCollision('France', ['Gautier Serre (Guitars)'], 'Igorrr')).toBe(false);
    });
  });

  describe('Pillar 1: Offline GeoNames Origin Verifier & Country-Only Hint Lock', () => {
    it('strips wrong-country and invented cities (Gauting, France -> France; Faketownville, France -> France) while detecting actual countries', () => {
      expect(isPlaceVerifiedInCountry('Gauting', 'de')).toBe(true);
      expect(isPlaceVerifiedInCountry('Gauting', 'fr')).toBe(false);
      expect(findCountriesForPlace('Gauting')).toEqual(['de']);

      const gautingCheck = verifyOriginCityMatchesCountry(
        'Gauting, France',
        ['Gautier Serre (Programming)'],
        'Igorrr',
        'fr'
      );
      expect(gautingCheck.wasStripped).toBe(true);
      expect(gautingCheck.sanitizedOrigin).toBe('France');
      expect(gautingCheck.reason).toBe('wrong_country_city');
      expect(gautingCheck.detectedCountries).toEqual(['de']);

      const gautierCheck = verifyOriginCityMatchesCountry(
        'Gautier, France',
        ['Gautier Serre (Programming)'],
        'Igorrr',
        'fr'
      );
      expect(gautierCheck.wasStripped).toBe(true);
      expect(gautierCheck.sanitizedOrigin).toBe('France');
      expect(gautierCheck.reason).toBe('member_or_artist_name_collision');

      const fakeCityCheck = verifyOriginCityMatchesCountry(
        'Faketownville, France',
        ['Jean Dupont'],
        'Test Band',
        'fr'
      );
      expect(fakeCityCheck.wasStripped).toBe(true);
      expect(fakeCityCheck.sanitizedOrigin).toBe('France');
      expect(fakeCityCheck.reason).toBe('unverified_nonexistent_city');
    });

    it('preserves 100% of legitimate cities, US boroughs, and music-scene regions without false positives and outputs canonical City, Country', () => {
      const validOrigins: Array<[string, string | null, string]> = [
        ['Villeurbanne, France', 'fr', 'Villeurbanne, France'],
        ['Paris, France / New York, USA', 'fr', 'Paris, France / New York, United States'],
        ['Bay Area, USA', 'us', 'United States'],
        ['Long Island, USA', 'us', 'United States'],
        ['Hudson Valley, USA', 'us', 'United States'],
        ['New Jersey, USA', 'us', 'United States'],
        ['Brooklyn, New York, USA', 'us', 'New York, United States'],
        ['Washington, D.C., USA', 'us', 'Washington, D.C., United States'],
        ['Winnipeg, Canada', 'ca', 'Winnipeg, Canada'],
        ['Rotterdam, Netherlands', 'nl', 'Rotterdam, Netherlands'],
        ['Stockholm, Sweden', 'se', 'Stockholm, Sweden'],
        ['Basel, Switzerland', 'ch', 'Basel, Switzerland'],
        ['Oslo, Norway', 'no', 'Oslo, Norway'],
        ['France', 'fr', 'France'],
      ];
      for (const [origin, iso, expectedCanonical] of validOrigins) {
        expect(isOriginCityVerifiedForCountry(origin, iso)).toBe(true);
        const res = verifyOriginCityMatchesCountry(origin, [], 'Test', iso);
        expect(res.wasStripped).toBe(false);
        expect(res.sanitizedOrigin).toBe(expectedCanonical);
      }
    });

    it('reinforces country-only Origin Hints in buildHydrationIdentityLockBlock and blocks wrong-country origins at Step 6 Write Gate', () => {
      const lock = buildHydrationIdentityLockBlock('Igorrr', 'artist', {
        originHint: 'France',
        countryIso: 'fr',
        genreHint: 'Breakcore',
      });
      expect(lock).toContain('Notice the Origin Hint ("France") is country-only');
      expect(lock).toContain('never guess a city');

      const badDetails: any = {
        summary: 'Igorrr is an experimental French electronic and extreme metal project founded by Gautier Serre in 2005.',
        recommendationReason: 'Core French breakcore and avant-garde metal hybrid.',
        imageUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/11/22/33/600x600bb.jpg',
        itunesArtistId: 256448715,
        itunesScrapeVersion: 4,
        discography: [{ albumName: 'Savage Sinusoid', releaseYear: '2017' }],
        members: ['Gautier Serre (Programming)'],
        memberSlugs: ['gautier-serre'],
        producers: [],
        producerSlugs: [],
        notableArtists: ['Ruby My Dear', 'Venetian Snares'],
        sonicDna: { aggression: 8, atmosphere: 7, melody: 5, experimentation: 10, electronic: 9, drive: 8 },
        details: {
          artist: 'Igorrr',
          origin: 'Gauting, France',
          genre: 'Breakcore',
          style: 'Experimental',
          founded: '2005',
        },
      };

      expect(() => validateArtistDetailsSchema('igorrr-fr', badDetails, 'fr')).toThrow(/OriginGeoVerifier/);

      badDetails.details.origin = 'France';
      expect(() => validateArtistDetailsSchema('igorrr-fr', badDetails, 'fr')).not.toThrow();
    });
  });
});

