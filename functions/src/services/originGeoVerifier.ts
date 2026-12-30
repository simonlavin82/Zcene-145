import * as fs from 'fs';
import * as path from 'path';
import * as zlib from 'zlib';
import {
  extractCountrySlug,
  ISO_TO_COUNTRY_NAME,
  normalizeIsoCode,
  sanitizeEntityOrigin,
} from '../shared/isoCountries';
import { canonicalizeOriginString } from '../shared/originNormalization';

const toAsciiSpaced = (str: string): string =>
  String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * Curated cultural music scenes, sub-city boroughs/neighborhoods, historical place names,
 * and standard English exonyms per country ISO so legitimate regional/borough origins
 * (e.g. "Bay Area, USA", "Long Island, USA", "Hudson Valley, USA", "Washington, D.C., USA")
 * always verify cleanly alongside GeoNames cities and admin1/admin2 regions.
 */
export const KNOWN_MUSIC_REGIONS_AND_HISTORICAL_PLACES_BY_ISO: Readonly<Record<string, ReadonlySet<string>>> = {
  us: new Set([
    'bay area',
    'san francisco bay area',
    'east bay',
    'south bay',
    'north bay',
    'long island',
    'hudson valley',
    'inland empire',
    'orange county',
    'twin cities',
    'pacific northwest',
    'washington dc',
    'washington d c',
    'dc',
    'd c',
    'new york city',
    'nyc',
    'manhattan',
    'queens',
    'staten island',
    'bronx',
    'the bronx',
    'harlem',
    'lower east side',
    'east village',
    'greenwich village',
    'soho',
    'bushwick',
    'williamsburg',
    'hollywood',
    'west hollywood',
    'venice',
    'silver lake',
    'echo park',
    'compton',
    'watts',
    'palm desert',
    'coachella valley',
    'silicon valley',
    'new england',
    'midwest',
    'mississippi delta',
    'appalachia',
    'piedmont',
    'tri state area',
    'south central los angeles',
    'south central',
    'st louis',
    'saint louis',
    'st paul',
    'saint paul',
  ]),
  gb: new Set([
    'greater london',
    'east london',
    'south london',
    'north london',
    'west london',
    'camden',
    'brixton',
    'hackney',
    'croydon',
    'soho',
    'greater manchester',
    'merseyside',
    'tyneside',
    'teesside',
    'clydeside',
    'midlands',
    'west midlands',
    'east midlands',
    'east anglia',
    'home counties',
    'yorkshire',
    'west yorkshire',
    'south yorkshire',
    'north yorkshire',
    'lancashire',
    'essex',
    'kent',
    'surrey',
    'sussex',
    'devon',
    'cornwall',
    'south wales',
    'north wales',
    'northern ireland',
    'england',
    'scotland',
    'wales',
  ]),
  fr: new Set([
    'ile de france',
    'paris region',
    'montmartre',
    'belleville',
    'pigalle',
    'brittany',
    'bretagne',
    'normandy',
    'normandie',
    'provence',
    'alsace',
    'occitanie',
    'aquitaine',
    'rhone alpes',
    'cote d azur',
    'french riviera',
    'saint etienne',
    'st etienne',
  ]),
  de: new Set([
    'ruhr',
    'ruhrgebiet',
    'ruhr valley',
    'bavaria',
    'bayern',
    'rhineland',
    'rheinland',
    'saxony',
    'swabia',
    'east berlin',
    'west berlin',
    'west germany',
    'east germany',
    'frankfurt am main',
    'hanover',
    'hannover',
    'cologne',
    'koeln',
    'munich',
    'munchen',
    'nuremberg',
    'nuernberg',
  ]),
  at: new Set(['vienna', 'wien', 'salzburg', 'styria', 'tyrol']),
  ch: new Set(['zurich', 'zuerich', 'geneva', 'geneve', 'basel', 'bern', 'berne']),
  nl: new Set(['the hague', 'den haag', 'randstad', 'north holland', 'south holland']),
  se: new Set(['gothenburg', 'goteborg', 'stockholm', 'malmo', 'scania', 'skane']),
  no: new Set(['oslo', 'bergen', 'trondheim', 'stavanger']),
  ru: new Set(['saint petersburg', 'st petersburg', 'leningrad', 'moscow', 'moskva', 'siberia']),
  it: new Set(['rome', 'roma', 'milan', 'milano', 'venice', 'venezia', 'florence', 'firenze', 'naples', 'napoli', 'turin', 'torino', 'lombardy', 'sicily']),
  ca: new Set(['greater toronto area', 'gta', 'quebec city', 'maritimes', 'st johns', 'saint johns']),
  jp: new Set(['tokyo', 'osaka', 'kyoto', 'kansai', 'kanto', 'shibuya', 'shinjuku', 'harajuku', 'akihabara']),
  cz: new Set(['prague', 'praha', 'bohemia', 'moravia']),
  au: new Set(['melbourne', 'sydney', 'brisbane', 'perth', 'adelaide', 'western sydney']),
  ie: new Set(['dublin', 'cork', 'galway', 'limerick']),
};

let cachedGeoIndex: Map<string, Set<string>> | null = null;

const resolveGeoDataPath = (): string => {
  const candidates = [
    path.resolve(__dirname, '../data/geoPlacesByIso.json.gz'),
    path.resolve(__dirname, '../../src/data/geoPlacesByIso.json.gz'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error('[OriginGeoVerifier] Missing geoPlacesByIso.json.gz dataset at expected paths.');
};

/**
 * Lazy-loads and caches the gzipped GeoNames city/admin1/admin2 lookup map keyed by ISO-3166 alpha-2 lowercase code.
 */
export const getGeoPlacesIndex = (): Map<string, Set<string>> => {
  if (cachedGeoIndex) return cachedGeoIndex;

  const dataPath = resolveGeoDataPath();
  const compressed = fs.readFileSync(dataPath);
  const jsonText = zlib.gunzipSync(compressed).toString('utf8');
  const rawRecord = JSON.parse(jsonText) as Record<string, string[]>;

  const index = new Map<string, Set<string>>();
  for (const [iso, places] of Object.entries(rawRecord)) {
    index.set(iso.toLowerCase(), new Set(places));
  }
  cachedGeoIndex = index;
  return cachedGeoIndex;
};

const expandPlaceLookupVariants = (normPlace: string): string[] => {
  const variants = new Set<string>([normPlace]);
  if (normPlace.startsWith('st ')) {
    variants.add('saint ' + normPlace.slice(3));
  } else if (normPlace.startsWith('saint ')) {
    variants.add('st ' + normPlace.slice(6));
  }
  if (normPlace.startsWith('mt ')) {
    variants.add('mount ' + normPlace.slice(3));
  } else if (normPlace.startsWith('mount ')) {
    variants.add('mt ' + normPlace.slice(6));
  }
  if (normPlace.startsWith('the ')) {
    variants.add(normPlace.slice(4));
  }
  return Array.from(variants);
};

/**
 * Checks whether a single city/region string belongs to the specified ISO country code
 * using the offline GeoNames index plus curated music-scene region overrides.
 */
export const isPlaceVerifiedInCountry = (place: string, countryIso: string): boolean => {
  const iso = normalizeIsoCode(countryIso);
  if (!iso) return false;

  const normPlace = toAsciiSpaced(place);
  if (!normPlace || normPlace.length < 2) return false;

  const index = getGeoPlacesIndex();
  const countryPlaces = index.get(iso);
  const curatedRegions = KNOWN_MUSIC_REGIONS_AND_HISTORICAL_PLACES_BY_ISO[iso];

  for (const variant of expandPlaceLookupVariants(normPlace)) {
    if (curatedRegions?.has(variant)) return true;
    if (countryPlaces?.has(variant)) return true;
  }

  return false;
};

/**
 * Finds all ISO country codes in the offline GeoNames index that contain the given place name.
 */
export const findCountriesForPlace = (place: string): string[] => {
  const normPlace = toAsciiSpaced(place);
  if (!normPlace || normPlace.length < 2) return [];

  const index = getGeoPlacesIndex();
  const variants = expandPlaceLookupVariants(normPlace);
  const matchedIsos: string[] = [];

  for (const [iso, places] of index.entries()) {
    const curatedRegions = KNOWN_MUSIC_REGIONS_AND_HISTORICAL_PLACES_BY_ISO[iso];
    if (variants.some((v) => curatedRegions?.has(v) || places.has(v))) {
      matchedIsos.push(iso);
    }
  }
  return matchedIsos.sort();
};

const canonicalCountryNameForSegment = (
  countryPart: string,
  expectedIso?: string | null
): string => {
  const partIso = normalizeIsoCode(extractCountrySlug(countryPart));
  if (partIso && ISO_TO_COUNTRY_NAME[partIso]) {
    return ISO_TO_COUNTRY_NAME[partIso];
  }
  const fallbackIso = normalizeIsoCode(expectedIso);
  if (fallbackIso && ISO_TO_COUNTRY_NAME[fallbackIso]) {
    return ISO_TO_COUNTRY_NAME[fallbackIso];
  }
  return countryPart;
};

const verifySegmentCityAgainstCountry = (
  segment: string,
  expectedIso?: string | null
): {
  verifiedSegment: string;
  wasStripped: boolean;
  strippedCity?: string;
  detectedCountries?: string[];
} => {
  const parts = segment.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) {
    return { verifiedSegment: segment, wasStripped: false };
  }

  const countryPart = parts[parts.length - 1];
  const segIso = normalizeIsoCode(extractCountrySlug(countryPart)) || normalizeIsoCode(expectedIso);
  if (!segIso) {
    return { verifiedSegment: segment, wasStripped: false };
  }

  const index = getGeoPlacesIndex();
  if (!index.has(segIso) && !KNOWN_MUSIC_REGIONS_AND_HISTORICAL_PLACES_BY_ISO[segIso]) {
    return { verifiedSegment: segment, wasStripped: false };
  }

  const cityCandidate = parts[0];
  if (isPlaceVerifiedInCountry(cityCandidate, segIso)) {
    return { verifiedSegment: segment, wasStripped: false };
  }

  const detectedCountries = findCountriesForPlace(cityCandidate);
  return {
    verifiedSegment: canonicalCountryNameForSegment(countryPart, segIso),
    wasStripped: true,
    strippedCity: cityCandidate,
    detectedCountries,
  };
};

/**
 * Returns true if every "City, Country" segment in the origin string has a verified city/region
 * in that segment's country (or is already a clean country-only string like "France").
 */
export const isOriginCityVerifiedForCountry = (
  origin?: string | null,
  expectedIso?: string | null
): boolean => {
  if (!origin || typeof origin !== 'string') return true;
  const trimmed = origin.trim();
  if (!trimmed) return true;

  const segments = trimmed.split('/').map((s) => s.trim()).filter(Boolean);
  for (const seg of segments) {
    const res = verifySegmentCityAgainstCountry(seg, expectedIso);
    if (res.wasStripped) return false;
  }
  return true;
};

export interface VerifyOriginCityResult {
  sanitizedOrigin: string;
  wasStripped: boolean;
  strippedCities: string[];
  detectedCountries: string[];
  reason?: string;
}

/**
 * Runs member/artist-name city collision sanitization first, then offline GeoNames verification
 * across every segment of an origin string, stripping wrong-country or invented cities cleanly
 * down to canonical "Country" (e.g. "Gauting, France" -> "France").
 */
export const verifyOriginCityMatchesCountry = (
  rawOrigin?: string | null,
  members?: unknown[] | null,
  artistName?: string | null,
  expectedIso?: string | null
): VerifyOriginCityResult => {
  const memberCleaned = sanitizeEntityOrigin(rawOrigin, members, artistName, expectedIso);
  if (!memberCleaned) {
    return {
      sanitizedOrigin: '',
      wasStripped: false,
      strippedCities: [],
      detectedCountries: [],
    };
  }

  const originalTrimmed = String(rawOrigin || '').trim();
  const memberStripped = memberCleaned !== originalTrimmed;

  const segments = memberCleaned.split('/').map((s) => s.trim()).filter(Boolean);
  const verifiedSegments: string[] = [];
  const strippedCities: string[] = [];
  const detectedCountriesSet = new Set<string>();
  let geoStripped = false;

  for (const seg of segments) {
    const res = verifySegmentCityAgainstCountry(seg, expectedIso);
    verifiedSegments.push(res.verifiedSegment);
    if (res.wasStripped) {
      geoStripped = true;
      if (res.strippedCity) strippedCities.push(res.strippedCity);
      for (const iso of res.detectedCountries || []) {
        detectedCountriesSet.add(iso);
      }
    }
  }

  const verifiedOrigin = verifiedSegments.join(' / ');
  const sanitizedOrigin = canonicalizeOriginString(verifiedOrigin, expectedIso) || verifiedOrigin;
  const wasStripped = memberStripped || geoStripped;
  const detectedCountries = Array.from(detectedCountriesSet).sort();

  let reason: string | undefined;
  if (memberStripped && geoStripped) {
    reason = 'member_collision_and_geo_mismatch';
  } else if (memberStripped) {
    reason = 'member_or_artist_name_collision';
  } else if (geoStripped) {
    reason = detectedCountries.length > 0 ? 'wrong_country_city' : 'unverified_nonexistent_city';
  }

  return {
    sanitizedOrigin,
    wasStripped,
    strippedCities,
    detectedCountries,
    reason,
  };
};
