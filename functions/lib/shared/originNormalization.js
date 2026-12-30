"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isCityOriginNode = exports.formatCityCanvasLabel = exports.buildCityOriginNodeId = exports.canonicalizeOriginString = exports.parseCanonicalOrigin = exports.METRO_PROSE_ALIASES = exports.NON_CITY_REGIONS_BY_ISO = exports.CITY_ALIAS_MAP_BY_ISO = void 0;
const isoCountries_1 = require("./isoCountries");
const PLACEHOLDER_ORIGINS = new Set([
    'unknown',
    'unknown origin',
    'n/a',
    'na',
    'none',
    'not available',
    'not applicable',
    'global',
]);
const CITY_STATES = new Set(['sg', 'mc', 'va']);
const toAsciiSpaced = (str) => String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const toAsciiCitySlug = (str) => String(str || '')
    .replace(/[ðđ]/g, 'd')
    .replace(/[ÐĐ]/g, 'D')
    .replace(/[ø]/g, 'o')
    .replace(/[Ø]/g, 'O')
    .replace(/[ł]/g, 'l')
    .replace(/[Ł]/g, 'L')
    .replace(/[ß]/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’‘`]/g, '')
    .replace(/\./g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
/**
 * Curated borough, metro, and English exonym alias table scoped strictly by country ISO
 * so equivalent local scenes fold cleanly without ever crossing national borders.
 */
exports.CITY_ALIAS_MAP_BY_ISO = {
    us: {
        'new york': 'New York',
        'new york city': 'New York',
        'nyc': 'New York',
        'manhattan': 'New York',
        'brooklyn': 'New York',
        'queens': 'New York',
        'bronx': 'New York',
        'the bronx': 'New York',
        'staten island': 'New York',
        'harlem': 'New York',
        'lower east side': 'New York',
        'east village': 'New York',
        'greenwich village': 'New York',
        'soho': 'New York',
        'bushwick': 'New York',
        'williamsburg': 'New York',
        'washington dc': 'Washington, D.C.',
        'washington d c': 'Washington, D.C.',
        'dc': 'Washington, D.C.',
        'd c': 'Washington, D.C.',
        'district of columbia': 'Washington, D.C.',
        'los angeles': 'Los Angeles',
        'hollywood': 'Los Angeles',
        'west hollywood': 'Los Angeles',
        'venice': 'Los Angeles',
        'silver lake': 'Los Angeles',
        'echo park': 'Los Angeles',
        'south central los angeles': 'Los Angeles',
        'south central': 'Los Angeles',
        'la': 'Los Angeles',
        'l a': 'Los Angeles',
        'saint louis': 'St. Louis',
        'st louis': 'St. Louis',
        'saint paul': 'St. Paul',
        'st paul': 'St. Paul',
        'san francisco bay area': 'San Francisco',
        'sf': 'San Francisco',
    },
    gb: {
        'london': 'London',
        'greater london': 'London',
        'east london': 'London',
        'south london': 'London',
        'north london': 'London',
        'west london': 'London',
        'camden': 'London',
        'brixton': 'London',
        'hackney': 'London',
        'croydon': 'London',
        'islington': 'London',
        'soho': 'London',
        'wimbledon': 'London',
        'stratford': 'London',
        'manchester': 'Manchester',
        'greater manchester': 'Manchester',
        'salford': 'Manchester',
        'merseyside': 'Liverpool',
        'newcastle upon tyne': 'Newcastle',
        'tyneside': 'Newcastle',
        'brighton and hove': 'Brighton',
    },
    fr: {
        'paris': 'Paris',
        'paris region': 'Paris',
        'ile de france': 'Paris',
        'montmartre': 'Paris',
        'belleville': 'Paris',
        'pigalle': 'Paris',
        'st etienne': 'Saint-Étienne',
        'saint etienne': 'Saint-Étienne',
    },
    de: {
        'east berlin': 'Berlin',
        'west berlin': 'Berlin',
        'frankfurt am main': 'Frankfurt',
        'koln': 'Cologne',
        'koeln': 'Cologne',
        'munchen': 'Munich',
        'muenchen': 'Munich',
        'nurnberg': 'Nuremberg',
        'nuernberg': 'Nuremberg',
        'hannover': 'Hanover',
    },
    jp: {
        'tokyo': 'Tokyo',
        'shibuya': 'Tokyo',
        'shinjuku': 'Tokyo',
        'harajuku': 'Tokyo',
        'akihabara': 'Tokyo',
        'shimokitazawa': 'Tokyo',
        'koenji': 'Tokyo',
    },
    ca: {
        'greater toronto area': 'Toronto',
        'gta': 'Toronto',
        'montreal': 'Montreal',
        'quebec city': 'Quebec City',
        'st johns': "St. John's",
        'saint johns': "St. John's",
    },
    se: {
        'goteborg': 'Gothenburg',
        'gothenburg': 'Gothenburg',
        'malmo': 'Malmö',
    },
    it: {
        'roma': 'Rome',
        'milano': 'Milan',
        'firenze': 'Florence',
        'napoli': 'Naples',
        'torino': 'Turin',
        'venezia': 'Venice',
    },
    at: {
        'wien': 'Vienna',
    },
    nl: {
        'den haag': 'The Hague',
    },
    cz: {
        'praha': 'Prague',
    },
    ru: {
        'leningrad': 'Saint Petersburg',
        'st petersburg': 'Saint Petersburg',
        'saint petersburg': 'Saint Petersburg',
        'moskva': 'Moscow',
    },
    au: {
        'western sydney': 'Sydney',
    },
    br: {
        'sao paulo': 'São Paulo',
    },
    es: {
        'donostia': 'San Sebastián',
        'donostia san sebastian': 'San Sebastián',
        'san sebastian': 'San Sebastián',
    },
    kr: {
        'seoul special city': 'Seoul',
    },
};
/**
 * Broad subnational states, provinces, constituent nations, counties, and macro-regions
 * that should fold cleanly to canonical country-only instead of becoming fake City pins.
 */
exports.NON_CITY_REGIONS_BY_ISO = {
    us: new Set([
        'bay area', 'east bay', 'south bay', 'north bay', 'long island', 'hudson valley',
        'inland empire', 'orange county', 'twin cities', 'pacific northwest', 'palm desert',
        'coachella valley', 'silicon valley', 'new england', 'midwest', 'mississippi delta',
        'appalachia', 'piedmont', 'tri state area',
        'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado', 'connecticut',
        'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois', 'indiana', 'iowa',
        'kansas', 'kentucky', 'louisiana', 'maine', 'maryland', 'massachusetts', 'michigan',
        'minnesota', 'mississippi', 'missouri', 'montana', 'nebraska', 'nevada', 'new hampshire',
        'new jersey', 'new mexico', 'north carolina', 'north dakota', 'ohio', 'oklahoma',
        'oregon', 'pennsylvania', 'rhode island', 'south carolina', 'south dakota', 'tennessee',
        'texas', 'utah', 'vermont', 'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming',
        'al', 'ak', 'az', 'ar', 'ca', 'co', 'ct', 'de', 'fl', 'ga', 'hi', 'id', 'il', 'in', 'ia',
        'ks', 'ky', 'la', 'me', 'md', 'ma', 'mi', 'mn', 'ms', 'mo', 'mt', 'ne', 'nv', 'nh', 'nj',
        'nm', 'nc', 'nd', 'oh', 'ok', 'or', 'pa', 'ri', 'sc', 'sd', 'tn', 'tx', 'ut', 'vt', 'va',
        'wa', 'wv', 'wi', 'wy',
    ]),
    gb: new Set([
        'england', 'scotland', 'wales', 'northern ireland', 'great britain', 'britain',
        'midlands', 'west midlands', 'east midlands', 'east anglia', 'home counties',
        'yorkshire', 'west yorkshire', 'south yorkshire', 'north yorkshire', 'lancashire',
        'essex', 'kent', 'surrey', 'sussex', 'devon', 'cornwall', 'south wales', 'north wales',
        'clydeside', 'teesside',
    ]),
    ca: new Set([
        'ontario', 'quebec', 'british columbia', 'alberta', 'manitoba', 'saskatchewan',
        'nova scotia', 'new brunswick', 'newfoundland', 'newfoundland and labrador',
        'prince edward island', 'maritimes',
    ]),
    au: new Set([
        'new south wales', 'nsw', 'victoria', 'queensland', 'western australia',
        'south australia', 'tasmania',
    ]),
    de: new Set([
        'bavaria', 'bayern', 'rhineland', 'rheinland', 'saxony', 'swabia',
        'ruhr', 'ruhrgebiet', 'ruhr valley', 'west germany', 'east germany',
    ]),
    fr: new Set([
        'brittany', 'bretagne', 'normandy', 'normandie', 'provence', 'alsace',
        'occitanie', 'aquitaine', 'rhone alpes', 'cote d azur', 'french riviera',
    ]),
    jp: new Set([
        'kansai', 'kanto',
    ]),
};
/**
 * Prose aliases for major normalized metros so Marker underlines in bios and Zine essays
 * catch borough and abbreviation variants (e.g. "Brooklyn", "NYC") under canonical city Markers.
 */
exports.METRO_PROSE_ALIASES = {
    'us:new-york': ['New York', 'New York City', 'NYC', 'Brooklyn', 'Queens', 'Manhattan', 'Bronx'],
    'us:washington-dc': ['Washington, D.C.', 'Washington DC', 'Washington, DC', 'D.C.'],
    'us:los-angeles': ['Los Angeles', 'Hollywood', 'L.A.'],
    'gb:london': ['London', 'Camden', 'Brixton', 'East London', 'South London'],
    'gb:manchester': ['Manchester', 'Salford'],
    'jp:tokyo': ['Tokyo', 'Shibuya', 'Shinjuku'],
};
const WASHINGTON_DC_GUARD_RE = /^(?:washington(?:,?\s*d\.?c\.?)|d\.?c\.?|district of columbia)(?:\s*,\s*(.*))?$/i;
const BARE_CITY_ALIAS_TO_ISO = (() => {
    const map = {
        nyc: { iso: 'us', city: 'New York' },
        'new york city': { iso: 'us', city: 'New York' },
        brooklyn: { iso: 'us', city: 'New York' },
        manhattan: { iso: 'us', city: 'New York' },
        queens: { iso: 'us', city: 'New York' },
        bronx: { iso: 'us', city: 'New York' },
        'the bronx': { iso: 'us', city: 'New York' },
        'staten island': { iso: 'us', city: 'New York' },
        'washington dc': { iso: 'us', city: 'Washington, D.C.' },
        'washington d c': { iso: 'us', city: 'Washington, D.C.' },
        dc: { iso: 'us', city: 'Washington, D.C.' },
        'd c': { iso: 'us', city: 'Washington, D.C.' },
        'district of columbia': { iso: 'us', city: 'Washington, D.C.' },
        la: { iso: 'us', city: 'Los Angeles' },
        'l a': { iso: 'us', city: 'Los Angeles' },
        sf: { iso: 'us', city: 'San Francisco' },
        'greater london': { iso: 'gb', city: 'London' },
        'east london': { iso: 'gb', city: 'London' },
        'south london': { iso: 'gb', city: 'London' },
        'north london': { iso: 'gb', city: 'London' },
        'west london': { iso: 'gb', city: 'London' },
        camden: { iso: 'gb', city: 'London' },
        brixton: { iso: 'gb', city: 'London' },
        'greater manchester': { iso: 'gb', city: 'Manchester' },
        'greater toronto area': { iso: 'ca', city: 'Toronto' },
        gta: { iso: 'ca', city: 'Toronto' },
        shibuya: { iso: 'jp', city: 'Tokyo' },
        shinjuku: { iso: 'jp', city: 'Tokyo' },
    };
    return map;
})();
const US_STATE_NAMES_FOR_CITY_DISAMBIGUATION = new Set([
    'alabama', 'alaska', 'arizona', 'arkansas', 'california', 'colorado',
    'connecticut', 'delaware', 'florida', 'georgia', 'hawaii', 'idaho', 'illinois',
    'indiana', 'iowa', 'kansas', 'kentucky', 'louisiana', 'maine', 'maryland',
    'massachusetts', 'michigan', 'minnesota', 'mississippi', 'missouri', 'montana',
    'nebraska', 'nevada', 'new hampshire', 'new jersey', 'new mexico', 'north carolina',
    'north dakota', 'ohio', 'oklahoma', 'oregon', 'pennsylvania', 'rhode island',
    'south carolina', 'south dakota', 'tennessee', 'texas', 'utah', 'vermont',
    'virginia', 'washington', 'west virginia', 'wisconsin', 'wyoming',
    'ny', 'tx', 'fl', 'wa', 'nj', 'oh', 'mi', 'wi', 'az', 'nv', 'or', 'ct', 'ri', 'vt',
    'ak', 'hi', 'ia', 'ks', 'ky', 'nd', 'nm', 'ok', 'wv', 'wy', 'ca', 'md', 'ma', 'pa',
    'il', 'mn', 'co', 'ga', 'nc', 'sc', 'tn', 'in', 'mo', 'la', 'al', 'va',
]);
const cleanCityDisplay = (raw) => String(raw || '')
    .replace(/^[\s,.;:]+|[\s,.;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const makeEmptyOrigin = () => ({
    formatted: '',
    city: null,
    citySlug: null,
    cityKey: null,
    countryIso: null,
    countryName: null,
    isMultiOrigin: false,
});
const resolveTrailingCountryIsoFromParts = (parts, fallbackIso) => {
    for (let i = parts.length - 1; i >= 0; i--) {
        const candidate = parts[i];
        if (!candidate)
            continue;
        const rawIso = (0, isoCountries_1.normalizeIsoCode)((0, isoCountries_1.extractCountrySlug)(candidate));
        if (rawIso)
            return rawIso;
    }
    return fallbackIso;
};
const parseSingleOriginSegment = (rawSegment, expectedIso) => {
    const trimmed = String(rawSegment || '').replace(/\s+/g, ' ').trim();
    if (!trimmed)
        return makeEmptyOrigin();
    const lower = trimmed.toLowerCase();
    if (PLACEHOLDER_ORIGINS.has(lower))
        return makeEmptyOrigin();
    const normExpectedIso = (0, isoCountries_1.normalizeIsoCode)(expectedIso);
    // Guard "Washington, D.C." BEFORE splitting on commas so D.C. stays glued to Washington.
    const dcMatch = trimmed.match(WASHINGTON_DC_GUARD_RE);
    if (dcMatch) {
        const remainder = (dcMatch[1] || '').trim();
        const remIso = remainder ? (0, isoCountries_1.normalizeIsoCode)((0, isoCountries_1.extractCountrySlug)(remainder)) : null;
        const countryIso = remIso || normExpectedIso || 'us';
        if (countryIso === 'us') {
            const city = 'Washington, D.C.';
            const citySlug = 'washington-dc';
            const countryName = isoCountries_1.ISO_TO_COUNTRY_NAME.us;
            return {
                formatted: `${city}, ${countryName}`,
                city,
                citySlug,
                cityKey: `${countryIso}:${citySlug}`,
                countryIso,
                countryName,
                isMultiOrigin: false,
            };
        }
    }
    const parts = trimmed
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
    if (parts.length === 0)
        return makeEmptyOrigin();
    if (parts.length === 1) {
        const single = parts[0];
        const singleNorm = toAsciiSpaced(single);
        // Check explicit bare city alias first (e.g. "NYC", "LA", "Brooklyn")
        const bareCityMatch = BARE_CITY_ALIAS_TO_ISO[singleNorm];
        if (bareCityMatch && (!normExpectedIso || normExpectedIso === bareCityMatch.iso)) {
            const countryIso = bareCityMatch.iso;
            const countryName = isoCountries_1.ISO_TO_COUNTRY_NAME[countryIso] || null;
            const city = bareCityMatch.city;
            const citySlug = toAsciiCitySlug(city);
            return {
                formatted: countryName ? `${city}, ${countryName}` : city,
                city,
                citySlug,
                cityKey: countryIso && citySlug ? `${countryIso}:${citySlug}` : null,
                countryIso,
                countryName,
                isMultiOrigin: false,
            };
        }
        // Check if the single token is a country / constituent nation / sovereign alias
        const resolvedIso = (0, isoCountries_1.normalizeIsoCode)((0, isoCountries_1.extractCountrySlug)(single)) || normExpectedIso;
        if (resolvedIso && isoCountries_1.ISO_TO_COUNTRY_NAME[resolvedIso]) {
            const countryName = isoCountries_1.ISO_TO_COUNTRY_NAME[resolvedIso];
            // Distinguish bare city names accidentally known to EXTRA_COUNTRY_ALIASES (e.g. "London", "Tokyo", "Seoul", "Bangkok", "Taipei")
            // when they are NOT country names or non-city states/constituent nations.
            const cityAliases = exports.CITY_ALIAS_MAP_BY_ISO[resolvedIso];
            const nonCityRegions = exports.NON_CITY_REGIONS_BY_ISO[resolvedIso];
            if (cityAliases?.[singleNorm] && !US_STATE_NAMES_FOR_CITY_DISAMBIGUATION.has(singleNorm)) {
                const city = cityAliases[singleNorm];
                const citySlug = toAsciiCitySlug(city);
                return {
                    formatted: `${city}, ${countryName}`,
                    city,
                    citySlug,
                    cityKey: `${resolvedIso}:${citySlug}`,
                    countryIso: resolvedIso,
                    countryName,
                    isMultiOrigin: false,
                };
            }
            if (nonCityRegions?.has(singleNorm) ||
                CITY_STATES.has(resolvedIso) ||
                singleNorm === toAsciiSpaced(countryName) ||
                !normExpectedIso ||
                singleNorm === resolvedIso) {
                return {
                    formatted: countryName,
                    city: null,
                    citySlug: null,
                    cityKey: null,
                    countryIso: resolvedIso,
                    countryName,
                    isMultiOrigin: false,
                };
            }
        }
        // Preserve unrecognized single token as-is if no ISO could be resolved
        if (!resolvedIso) {
            return {
                formatted: single,
                city: null,
                citySlug: null,
                cityKey: null,
                countryIso: null,
                countryName: null,
                isMultiOrigin: false,
            };
        }
        const countryName = isoCountries_1.ISO_TO_COUNTRY_NAME[resolvedIso] || null;
        if (!countryName) {
            return {
                formatted: single,
                city: null,
                citySlug: null,
                cityKey: null,
                countryIso: resolvedIso,
                countryName: null,
                isMultiOrigin: false,
            };
        }
        const citySlug = toAsciiCitySlug(single);
        return {
            formatted: `${single}, ${countryName}`,
            city: single,
            citySlug: citySlug || null,
            cityKey: citySlug ? `${resolvedIso}:${citySlug}` : null,
            countryIso: resolvedIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    // Multi-part comma segment: e.g. "Brooklyn, New York, USA", "Baltimore, MD, USA", "London, England, UK", "Bristol, UK"
    // Also handle trailing "Washington, D.C." after a neighborhood (rare) or exact 2-part "City, Country".
    const countryIso = resolveTrailingCountryIsoFromParts(parts.slice(1), normExpectedIso);
    const countryName = countryIso ? isoCountries_1.ISO_TO_COUNTRY_NAME[countryIso] || null : null;
    const rawCity = cleanCityDisplay(parts[0]);
    const cityNorm = toAsciiSpaced(rawCity);
    if (!countryIso || !countryName) {
        return {
            formatted: parts.join(', '),
            city: rawCity || null,
            citySlug: rawCity ? toAsciiCitySlug(rawCity) || null : null,
            cityKey: null,
            countryIso: null,
            countryName: null,
            isMultiOrigin: false,
        };
    }
    // City-states (Singapore, Monaco, Vatican City) stay country-only so "Singapore, Singapore" never occurs.
    if (CITY_STATES.has(countryIso)) {
        return {
            formatted: countryName,
            city: null,
            citySlug: null,
            cityKey: null,
            countryIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    // Special case: "New York, United States" or "New York, NY, USA" MUST resolve to city "New York",
    // NOT get swallowed as a US state by NON_CITY_REGIONS_BY_ISO (note "new york" is intentionally omitted from NON_CITY_REGIONS_BY_ISO.us).
    const cityAliases = exports.CITY_ALIAS_MAP_BY_ISO[countryIso];
    if (cityAliases?.[cityNorm]) {
        const city = cityAliases[cityNorm];
        const citySlug = toAsciiCitySlug(city);
        return {
            formatted: `${city}, ${countryName}`,
            city,
            citySlug: citySlug || null,
            cityKey: citySlug ? `${countryIso}:${citySlug}` : null,
            countryIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    // Fold duplicate country names (e.g. "France, France" or "United Kingdom, UK") to country-only.
    if (!rawCity ||
        cityNorm === toAsciiSpaced(countryName) ||
        cityNorm === countryIso) {
        return {
            formatted: countryName,
            city: null,
            citySlug: null,
            cityKey: null,
            countryIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    // Fold broad non-city states, provinces, constituent nations, counties, and macro-regions to country-only.
    const nonCityRegions = exports.NON_CITY_REGIONS_BY_ISO[countryIso];
    if (nonCityRegions?.has(cityNorm)) {
        return {
            formatted: countryName,
            city: null,
            citySlug: null,
            cityKey: null,
            countryIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    // Special case for "Washington, United States" vs "Washington, D.C., United States":
    // "washington" is in NON_CITY_REGIONS_BY_ISO.us only as the US state, unless D.C. was in parts[1].
    if (countryIso === 'us' && cityNorm === 'washington' && parts[1] && /^d\.?c\.?$/i.test(parts[1].trim())) {
        const city = 'Washington, D.C.';
        const citySlug = 'washington-dc';
        return {
            formatted: `${city}, ${countryName}`,
            city,
            citySlug,
            cityKey: `us:${citySlug}`,
            countryIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    const citySlug = toAsciiCitySlug(rawCity);
    if (!citySlug) {
        return {
            formatted: countryName,
            city: null,
            citySlug: null,
            cityKey: null,
            countryIso,
            countryName,
            isMultiOrigin: false,
        };
    }
    return {
        formatted: `${rawCity}, ${countryName}`,
        city: rawCity,
        citySlug,
        cityKey: `${countryIso}:${citySlug}`,
        countryIso,
        countryName,
        isMultiOrigin: false,
    };
};
/**
 * Parses an origin string into canonical `City, Country` (or `Country` / multi-origin) components.
 * Supports optional `expectedIso` hint when disambiguating bare city aliases or countryless inputs.
 */
const parseCanonicalOrigin = (rawOrigin, expectedIso) => {
    if (!rawOrigin || typeof rawOrigin !== 'string')
        return makeEmptyOrigin();
    const trimmed = rawOrigin.trim();
    if (!trimmed)
        return makeEmptyOrigin();
    if (PLACEHOLDER_ORIGINS.has(trimmed.toLowerCase())) {
        return makeEmptyOrigin();
    }
    if (trimmed.includes('/')) {
        const rawSegments = trimmed
            .split('/')
            .map((s) => s.trim())
            .filter(Boolean);
        if (rawSegments.length >= 2) {
            const parsedSegments = rawSegments
                .map((seg) => parseSingleOriginSegment(seg))
                .filter((p) => Boolean(p.formatted));
            if (parsedSegments.length === 0)
                return makeEmptyOrigin();
            if (parsedSegments.length === 1)
                return parsedSegments[0];
            const normExpectedIso = (0, isoCountries_1.normalizeIsoCode)(expectedIso);
            const primaryIso = (normExpectedIso && isoCountries_1.ISO_TO_COUNTRY_NAME[normExpectedIso] ? normExpectedIso : null) ||
                parsedSegments.find((p) => Boolean(p.countryIso))?.countryIso ||
                null;
            const primaryCountryName = primaryIso ? isoCountries_1.ISO_TO_COUNTRY_NAME[primaryIso] || null : null;
            return {
                formatted: parsedSegments.map((p) => p.formatted).join(' / '),
                city: null,
                citySlug: null,
                cityKey: null,
                countryIso: primaryIso,
                countryName: primaryCountryName,
                isMultiOrigin: true,
            };
        }
    }
    return parseSingleOriginSegment(trimmed, expectedIso);
};
exports.parseCanonicalOrigin = parseCanonicalOrigin;
/**
 * Returns the canonical display string for an origin (e.g. "New York, United States",
 * "Bristol, United Kingdom", "Washington, D.C., United States", "United Kingdom", or
 * "Paris, France / New York, United States").
 */
const canonicalizeOriginString = (rawOrigin, expectedIso) => (0, exports.parseCanonicalOrigin)(rawOrigin, expectedIso).formatted;
exports.canonicalizeOriginString = canonicalizeOriginString;
/**
 * Builds the collision-proof canonical node ID for a promoted City Origin node.
 * Prefixed with `origin-city-` so cities like Boston, Chicago, Berlin, or Beirut
 * can never collide with bands sharing the same name.
 */
const buildCityOriginNodeId = (countryIso, citySlug) => `origin-city-${countryIso.trim().toLowerCase()}-${citySlug.trim().toLowerCase()}`;
exports.buildCityOriginNodeId = buildCityOriginNodeId;
/**
 * Formats the compact Connections canvas pin label for a promoted City Origin node:
 * uppercase ISO-2 with `gb` mapped to `UK` (e.g. "Bristol, UK", "New York, US",
 * "Barcelona, ES", "Athens, US", "Athens, GR", "Washington, D.C., US").
 */
const formatCityCanvasLabel = (city, countryIso) => {
    const iso = String(countryIso || '').trim().toLowerCase();
    const code = iso === 'gb' ? 'UK' : iso.toUpperCase();
    return code ? `${city.trim()}, ${code}` : city.trim();
};
exports.formatCityCanvasLabel = formatCityCanvasLabel;
/**
 * Returns true if the given node is a promoted City Origin node (still typed as `'country'`
 * for Legend/filter/color parity, differentiated by `originGranularity` or `origin-city-` ID prefix).
 */
const isCityOriginNode = (node) => {
    if (!node || node.type !== 'country')
        return false;
    if (node.originGranularity === 'city')
        return true;
    const raw = String(node.canonicalId || node.id || '').replace(/^scene-\d+::/i, '').trim().toLowerCase();
    return raw.startsWith('origin-city-');
};
exports.isCityOriginNode = isCityOriginNode;
//# sourceMappingURL=originNormalization.js.map