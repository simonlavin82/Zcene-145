"use strict";
/**
 * Architecture V41.5 / V42 [Rule 2, Rule 35, Rule 36, Rule 40]:
 * Unified Global 249-Country ISO-3166-1 Alpha-2 Registry & Suffix Utilities
 *
 * Single source of truth across frontend and backend (`functions/src/shared/isoCountries.ts`).
 * Guarantees that `extractCountrySlug` NEVER falls back to a full country word (e.g., "thailand"),
 * resolving strictly to a 2-letter lowercase ISO-3166-1 alpha-2 code or 'global'.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.shouldAdoptCanonicalSlugCandidate = exports.inferNodeOriginsFromCountryLinks = exports.inspectSlugDedupAmbiguity = exports.canonicalizeArtistSlugWithOrigin = exports.canonicalizeEntitySlugWithCountry = exports.resolveCanonicalNodeCountryIso = exports.isBareDisplayNameIsoCollision = exports.isCanonicalCountrySlugOrCode = exports.areCountryIsosCompatible = exports.sanitizeEntityOrigin = exports.hasMemberNameCityCollision = exports.VERIFIED_REAL_CITY_NAME_COLLISIONS = exports.doesOriginMatchExpectedIso = exports.stripCountrySlug = exports.extractTrailingCountryIso = exports.isGrammaticalCountryNamePrefix = exports.GRAMMATICAL_COUNTRY_PREFIX_RE = exports.resolveExpectedOriginIsos = exports.normalizeIsoCode = exports.extractAllOriginIsos = exports.extractCountrySlug = exports.COUNTRY_ISO_MAP = exports.ISO_TO_COUNTRY_NAME = void 0;
exports.stripLeadingTheFromSlug = stripLeadingTheFromSlug;
exports.isEntitySeedMatch = isEntitySeedMatch;
exports.ISO_TO_COUNTRY_NAME = {
    ad: 'Andorra',
    ae: 'United Arab Emirates',
    af: 'Afghanistan',
    ag: 'Antigua and Barbuda',
    ai: 'Anguilla',
    al: 'Albania',
    am: 'Armenia',
    ao: 'Angola',
    aq: 'Antarctica',
    ar: 'Argentina',
    as: 'American Samoa',
    at: 'Austria',
    au: 'Australia',
    aw: 'Aruba',
    ax: 'Åland Islands',
    az: 'Azerbaijan',
    ba: 'Bosnia and Herzegovina',
    bb: 'Barbados',
    bd: 'Bangladesh',
    be: 'Belgium',
    bf: 'Burkina Faso',
    bg: 'Bulgaria',
    bh: 'Bahrain',
    bi: 'Burundi',
    bj: 'Benin',
    bl: 'Saint Barthélemy',
    bm: 'Bermuda',
    bn: 'Brunei',
    bo: 'Bolivia',
    bq: 'Caribbean Netherlands',
    br: 'Brazil',
    bs: 'Bahamas',
    bt: 'Bhutan',
    bv: 'Bouvet Island',
    bw: 'Botswana',
    by: 'Belarus',
    bz: 'Belize',
    ca: 'Canada',
    cc: 'Cocos (Keeling) Islands',
    cd: 'DR Congo',
    cf: 'Central African Republic',
    cg: 'Republic of the Congo',
    ch: 'Switzerland',
    ci: 'Ivory Coast',
    ck: 'Cook Islands',
    cl: 'Chile',
    cm: 'Cameroon',
    cn: 'China',
    co: 'Colombia',
    cr: 'Costa Rica',
    cu: 'Cuba',
    cv: 'Cape Verde',
    cw: 'Curaçao',
    cx: 'Christmas Island',
    cy: 'Cyprus',
    cz: 'Czechia',
    de: 'Germany',
    dj: 'Djibouti',
    dk: 'Denmark',
    dm: 'Dominica',
    do: 'Dominican Republic',
    dz: 'Algeria',
    ec: 'Ecuador',
    ee: 'Estonia',
    eg: 'Egypt',
    eh: 'Western Sahara',
    er: 'Eritrea',
    es: 'Spain',
    et: 'Ethiopia',
    fi: 'Finland',
    fj: 'Fiji',
    fk: 'Falkland Islands',
    fm: 'Micronesia',
    fo: 'Faroe Islands',
    fr: 'France',
    ga: 'Gabon',
    gb: 'United Kingdom',
    gd: 'Grenada',
    ge: 'Georgia',
    gf: 'French Guiana',
    gg: 'Guernsey',
    gh: 'Ghana',
    gi: 'Gibraltar',
    gl: 'Greenland',
    gm: 'Gambia',
    gn: 'Guinea',
    gp: 'Guadeloupe',
    gq: 'Equatorial Guinea',
    gr: 'Greece',
    gs: 'South Georgia',
    gt: 'Guatemala',
    gu: 'Guam',
    gw: 'Guinea-Bissau',
    gy: 'Guyana',
    hk: 'Hong Kong',
    hm: 'Heard Island and McDonald Islands',
    hn: 'Honduras',
    hr: 'Croatia',
    ht: 'Haiti',
    hu: 'Hungary',
    id: 'Indonesia',
    ie: 'Ireland',
    il: 'Israel',
    im: 'Isle of Man',
    in: 'India',
    io: 'British Indian Ocean Territory',
    iq: 'Iraq',
    ir: 'Iran',
    is: 'Iceland',
    it: 'Italy',
    je: 'Jersey',
    jm: 'Jamaica',
    jo: 'Jordan',
    jp: 'Japan',
    ke: 'Kenya',
    kg: 'Kyrgyzstan',
    kh: 'Cambodia',
    ki: 'Kiribati',
    km: 'Comoros',
    kn: 'Saint Kitts and Nevis',
    kp: 'North Korea',
    kr: 'South Korea',
    kw: 'Kuwait',
    ky: 'Cayman Islands',
    kz: 'Kazakhstan',
    la: 'Laos',
    lb: 'Lebanon',
    lc: 'Saint Lucia',
    li: 'Liechtenstein',
    lk: 'Sri Lanka',
    lr: 'Liberia',
    ls: 'Lesotho',
    lt: 'Lithuania',
    lu: 'Luxembourg',
    lv: 'Latvia',
    ly: 'Libya',
    ma: 'Morocco',
    mc: 'Monaco',
    md: 'Moldova',
    me: 'Montenegro',
    mf: 'Saint Martin',
    mg: 'Madagascar',
    mh: 'Marshall Islands',
    mk: 'North Macedonia',
    ml: 'Mali',
    mm: 'Myanmar',
    mn: 'Mongolia',
    mo: 'Macau',
    mp: 'Northern Mariana Islands',
    mq: 'Martinique',
    mr: 'Mauritania',
    ms: 'Montserrat',
    mt: 'Malta',
    mu: 'Mauritius',
    mv: 'Maldives',
    mw: 'Malawi',
    mx: 'Mexico',
    my: 'Malaysia',
    mz: 'Mozambique',
    na: 'Namibia',
    nc: 'New Caledonia',
    ne: 'Niger',
    nf: 'Norfolk Island',
    ng: 'Nigeria',
    ni: 'Nicaragua',
    nl: 'Netherlands',
    no: 'Norway',
    np: 'Nepal',
    nr: 'Nauru',
    nu: 'Niue',
    nz: 'New Zealand',
    om: 'Oman',
    pa: 'Panama',
    pe: 'Peru',
    pf: 'French Polynesia',
    pg: 'Papua New Guinea',
    ph: 'Philippines',
    pk: 'Pakistan',
    pl: 'Poland',
    pm: 'Saint Pierre and Miquelon',
    pn: 'Pitcairn Islands',
    pr: 'Puerto Rico',
    ps: 'Palestine',
    pt: 'Portugal',
    pw: 'Palau',
    py: 'Paraguay',
    qa: 'Qatar',
    re: 'Réunion',
    ro: 'Romania',
    rs: 'Serbia',
    ru: 'Russia',
    rw: 'Rwanda',
    sa: 'Saudi Arabia',
    sb: 'Solomon Islands',
    sc: 'Seychelles',
    sd: 'Sudan',
    se: 'Sweden',
    sg: 'Singapore',
    sh: 'Saint Helena',
    si: 'Slovenia',
    sj: 'Svalbard and Jan Mayen',
    sk: 'Slovakia',
    sl: 'Sierra Leone',
    sm: 'San Marino',
    sn: 'Senegal',
    so: 'Somalia',
    sr: 'Suriname',
    ss: 'South Sudan',
    st: 'São Tomé and Príncipe',
    sv: 'El Salvador',
    sx: 'Sint Maarten',
    sy: 'Syria',
    sz: 'Eswatini',
    tc: 'Turks and Caicos Islands',
    td: 'Chad',
    tf: 'French Southern Territories',
    tg: 'Togo',
    th: 'Thailand',
    tj: 'Tajikistan',
    tk: 'Tokelau',
    tl: 'Timor-Leste',
    tm: 'Turkmenistan',
    tn: 'Tunisia',
    to: 'Tonga',
    tr: 'Turkey',
    tt: 'Trinidad and Tobago',
    tv: 'Tuvalu',
    tw: 'Taiwan',
    tz: 'Tanzania',
    ua: 'Ukraine',
    ug: 'Uganda',
    um: 'U.S. Outlying Islands',
    us: 'United States',
    uy: 'Uruguay',
    uz: 'Uzbekistan',
    va: 'Vatican City',
    vc: 'Saint Vincent and the Grenadines',
    ve: 'Venezuela',
    vg: 'British Virgin Islands',
    vi: 'U.S. Virgin Islands',
    vn: 'Vietnam',
    vu: 'Vanuatu',
    wf: 'Wallis and Futuna',
    ws: 'Samoa',
    ye: 'Yemen',
    yt: 'Mayotte',
    za: 'South Africa',
    zm: 'Zambia',
    zw: 'Zimbabwe',
};
const toAsciiSlug = (str) => str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
const toAsciiSpaced = (str) => str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
const EXTRA_COUNTRY_ALIASES = {
    // United States & constituent states / abbreviations that do not collide with ISO-3166 codes
    'usa': 'us',
    'u.s.': 'us',
    'u.s.a.': 'us',
    'u s a': 'us',
    'u s': 'us',
    'united states of america': 'us',
    'america': 'us',
    'american': 'us',
    'nyc': 'us',
    'new york': 'us',
    'new york city': 'us',
    'los angeles': 'us',
    'california': 'us',
    'texas': 'us',
    'florida': 'us',
    'washington dc': 'us',
    'washington d.c.': 'us',
    'district of columbia': 'us',
    'massachusetts': 'us',
    'pennsylvania': 'us',
    'illinois': 'us',
    'ohio': 'us',
    'michigan': 'us',
    'new jersey': 'us',
    'virginia': 'us',
    'north carolina': 'us',
    'south carolina': 'us',
    'tennessee': 'us',
    'indiana': 'us',
    'missouri': 'us',
    'maryland': 'us',
    'wisconsin': 'us',
    'colorado': 'us',
    'minnesota': 'us',
    'alabama': 'us',
    'louisiana': 'us',
    'kentucky': 'us',
    'oregon': 'us',
    'oklahoma': 'us',
    'connecticut': 'us',
    'utah': 'us',
    'iowa': 'us',
    'nevada': 'us',
    'arkansas': 'us',
    'mississippi': 'us',
    'kansas': 'us',
    'new mexico': 'us',
    'nebraska': 'us',
    'idaho': 'us',
    'west virginia': 'us',
    'hawaii': 'us',
    'new hampshire': 'us',
    'maine': 'us',
    'montana': 'us',
    'rhode island': 'us',
    'delaware': 'us',
    'south dakota': 'us',
    'north dakota': 'us',
    'alaska': 'us',
    'vermont': 'us',
    'wyoming': 'us',
    'arizona': 'us',
    // Non-ISO-colliding 2-letter US state codes
    'ny': 'us',
    'tx': 'us',
    'fl': 'us',
    'wa': 'us',
    'nj': 'us',
    'oh': 'us',
    'mi': 'us',
    'wi': 'us',
    'az': 'us',
    'nv': 'us',
    'or': 'us',
    'ct': 'us',
    'ri': 'us',
    'vt': 'us',
    'ak': 'us',
    'hi': 'us',
    'ia': 'us',
    'ks': 'us',
    'ky': 'us',
    'nd': 'us',
    'nm': 'us',
    'ok': 'us',
    'wv': 'us',
    'wy': 'us',
    'dc': 'us',
    // United Kingdom & constituent nations
    'uk': 'gb',
    'u.k.': 'gb',
    'great britain': 'gb',
    'britain': 'gb',
    'england': 'gb',
    'scotland': 'gb',
    'wales': 'gb',
    'northern ireland': 'gb',
    'british': 'gb',
    'english': 'gb',
    'scottish': 'gb',
    'welsh': 'gb',
    // Asia-Pacific aliases & demonyms
    'thai': 'th',
    'siam': 'th',
    'bangkok': 'th',
    'republic of korea': 'kr',
    'korea': 'kr',
    'south korean': 'kr',
    'korean': 'kr',
    'seoul': 'kr',
    'dprk': 'kp',
    'democratic peoples republic of korea': 'kp',
    'japanese': 'jp',
    'tokyo': 'jp',
    'chinese': 'cn',
    'prc': 'cn',
    'peoples republic of china': 'cn',
    'taiwanese': 'tw',
    'republic of china': 'tw',
    'taipei': 'tw',
    'hong kong sar': 'hk',
    'macao': 'mo',
    'viet nam': 'vn',
    'vietnamese': 'vn',
    'filipino': 'ph',
    'the philippines': 'ph',
    'indonesian': 'id',
    'malaysian': 'my',
    'singaporean': 'sg',
    'burma': 'mm',
    'east timor': 'tl',
    'lao pdr': 'la',
    'brunei darussalam': 'bn',
    'aus': 'au',
    'australian': 'au',
    'kiwi': 'nz',
    // Europe aliases & demonyms
    'the netherlands': 'nl',
    'holland': 'nl',
    'dutch': 'nl',
    'belgian': 'be',
    'french': 'fr',
    'german': 'de',
    'deutschland': 'de',
    'italian': 'it',
    'italia': 'it',
    'spanish': 'es',
    'espana': 'es',
    'portuguese': 'pt',
    'swedish': 'se',
    'norwegian': 'no',
    'danish': 'dk',
    'finnish': 'fi',
    'icelandic': 'is',
    'irish': 'ie',
    'republic of ireland': 'ie',
    'eire': 'ie',
    'swiss': 'ch',
    'austrian': 'at',
    'polish': 'pl',
    'czech republic': 'cz',
    'czech': 'cz',
    'slovak republic': 'sk',
    'hungarian': 'hu',
    'romanian': 'ro',
    'bulgarian': 'bg',
    'greek': 'gr',
    'hellas': 'gr',
    'turkiye': 'tr',
    'turkish': 'tr',
    'russian federation': 'ru',
    'russian': 'ru',
    'ukrainian': 'ua',
    'belarusian': 'by',
    'bosnia': 'ba',
    'macedonia': 'mk',
    'republic of north macedonia': 'mk',
    'moldova, republic of': 'md',
    'republic of moldova': 'md',
    'vatican': 'va',
    'holy see': 'va',
    'kosovo': 'xk',
    // Americas aliases & demonyms
    'canadian': 'ca',
    'mexican': 'mx',
    'brazilian': 'br',
    'brasil': 'br',
    'argentinian': 'ar',
    'argentine': 'ar',
    'chilean': 'cl',
    'colombian': 'co',
    'peruvian': 'pe',
    'venezuelan': 've',
    'uruguayan': 'uy',
    'trinidad': 'tt',
    'st kitts and nevis': 'kn',
    'st lucia': 'lc',
    'st vincent and the grenadines': 'vc',
    // Middle East & Africa aliases & demonyms
    'uae': 'ae',
    'emirates': 'ae',
    'israeli': 'il',
    'state of palestine': 'ps',
    'palestinian territories': 'ps',
    'iran, islamic republic of': 'ir',
    'syrian arab republic': 'sy',
    'cote divoire': 'ci',
    "cote d'ivoire": 'ci',
    'côte d’ivoire': 'ci',
    'cabo verde': 'cv',
    'democratic republic of the congo': 'cd',
    'congo-kinshasa': 'cd',
    'drc': 'cd',
    'congo': 'cg',
    'congo-brazzaville': 'cg',
    'swaziland': 'sz',
    'tanzania, united republic of': 'tz',
    'south african': 'za',
    'egyptian': 'eg',
    'nigerian': 'ng',
};
exports.COUNTRY_ISO_MAP = (() => {
    const map = {};
    for (const [iso, countryName] of Object.entries(exports.ISO_TO_COUNTRY_NAME)) {
        const lowerIso = iso.toLowerCase();
        map[lowerIso] = lowerIso;
        map[countryName.toLowerCase()] = lowerIso;
        const asciiSpaced = toAsciiSpaced(countryName);
        if (asciiSpaced)
            map[asciiSpaced] = lowerIso;
        const asciiSlug = toAsciiSlug(countryName);
        if (asciiSlug)
            map[asciiSlug] = lowerIso;
    }
    for (const [alias, iso] of Object.entries(EXTRA_COUNTRY_ALIASES)) {
        const targetIso = iso === 'xk' ? 'rs' : iso.toLowerCase();
        if (!exports.ISO_TO_COUNTRY_NAME[targetIso])
            continue;
        map[alias.toLowerCase()] = targetIso;
        const asciiSpaced = toAsciiSpaced(alias);
        if (asciiSpaced)
            map[asciiSpaced] = targetIso;
        const asciiSlug = toAsciiSlug(alias);
        if (asciiSlug)
            map[asciiSlug] = targetIso;
    }
    return map;
})();
// Pre-sorted multi-character country phrases (longest first) for safe whole-word boundary matching
// (e.g., "northern ireland" -> gb BEFORE "ireland" -> ie; "new mexico" -> us BEFORE "mexico" -> mx;
// "south korea" -> kr BEFORE "korea").
const PHRASE_PATTERNS = (() => {
    const entries = [];
    const seen = new Set();
    for (const [iso, countryName] of Object.entries(exports.ISO_TO_COUNTRY_NAME)) {
        const phrase = toAsciiSpaced(countryName);
        if (phrase.length >= 4 && !seen.has(phrase)) {
            seen.add(phrase);
            entries.push({ phrase, iso });
        }
    }
    for (const [alias, rawIso] of Object.entries(EXTRA_COUNTRY_ALIASES)) {
        const iso = rawIso === 'xk' ? 'rs' : rawIso.toLowerCase();
        if (!exports.ISO_TO_COUNTRY_NAME[iso])
            continue;
        const phrase = toAsciiSpaced(alias);
        if (phrase.length >= 3 && !seen.has(phrase)) {
            seen.add(phrase);
            entries.push({ phrase, iso });
        }
    }
    entries.sort((a, b) => b.phrase.length - a.phrase.length);
    return entries.map(({ phrase, iso }) => ({
        phrase,
        regex: new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'),
        iso,
    }));
})();
// Full-word kebab-case country suffixes (longest first) for legacy slug recovery and stripping
const FULL_WORD_COUNTRY_SUFFIXES = (() => {
    const slugToIso = new Map();
    for (const [iso, countryName] of Object.entries(exports.ISO_TO_COUNTRY_NAME)) {
        const slug = toAsciiSlug(countryName);
        if (slug.length >= 3) {
            slugToIso.set(slug, iso);
        }
    }
    const explicitFullSlugs = {
        'united-states': 'us',
        'united-states-of-america': 'us',
        'usa': 'us',
        'united-kingdom': 'gb',
        'great-britain': 'gb',
        'britain': 'gb',
        'england': 'gb',
        'scotland': 'gb',
        'wales': 'gb',
        'northern-ireland': 'gb',
        'south-korea': 'kr',
        'republic-of-korea': 'kr',
        'north-korea': 'kp',
        'czech-republic': 'cz',
        'the-netherlands': 'nl',
        'holland': 'nl',
        'viet-nam': 'vn',
        'ivory-coast': 'ci',
        'cote-divoire': 'ci',
        'south-africa': 'za',
        'new-zealand': 'nz',
        'russian-federation': 'ru',
        'united-arab-emirates': 'ae',
        'uae': 'ae',
        'gbr': 'gb',
        'can': 'ca',
        'aus': 'au',
        'deu': 'de',
        'ger': 'de',
        'fra': 'fr',
        'swe': 'se',
        'nor': 'no',
        'ita': 'it',
        'esp': 'es',
        'bra': 'br',
        'mex': 'mx',
        'jpn': 'jp',
        'kor': 'kr',
        'tha': 'th',
        'nld': 'nl',
        'che': 'ch',
        'sui': 'ch',
        'aut': 'at',
        'bel': 'be',
        'dnk': 'dk',
        'fin': 'fi',
        'irl': 'ie',
        'isl': 'is',
        'nzl': 'nz',
        'pol': 'pl',
        'prt': 'pt',
        'rus': 'ru',
        'zaf': 'za',
        'arg': 'ar',
        'chl': 'cl',
        'col': 'co',
        'per': 'pe',
        'idn': 'id',
        'phl': 'ph',
        'mys': 'my',
        'sgp': 'sg',
        'ind': 'in',
        'chn': 'cn',
        'twn': 'tw',
        'hkg': 'hk',
        'ukr': 'ua',
        'grc': 'gr',
        'tur': 'tr',
        'isr': 'il',
    };
    for (const [slug, iso] of Object.entries(explicitFullSlugs)) {
        slugToIso.set(slug, iso);
    }
    return Array.from(slugToIso.entries())
        .map(([slug, iso]) => ({ suffix: `-${slug}`, iso }))
        .sort((a, b) => b.suffix.length - a.suffix.length);
})();
const CANONICAL_COUNTRY_NODE_SLUGS = (() => {
    const set = new Set();
    for (const [iso, countryName] of Object.entries(exports.ISO_TO_COUNTRY_NAME)) {
        set.add(iso);
        set.add(toAsciiSlug(countryName));
    }
    for (const { suffix } of FULL_WORD_COUNTRY_SUFFIXES) {
        set.add(suffix.slice(1));
    }
    set.add('uk');
    set.add('global');
    return set;
})();
const HISTORICAL_BORDER_GLOSS_RE = /\(\s*(?:now|modern(?:-day)?|today|present-day|formerly)\b[^)]*\)/gi;
const resolveRawOriginSegmentToIso = (trimmed) => {
    const parts = trimmed.split(',').map(s => s.trim()).filter(Boolean);
    // 1. Inspect comma-separated parts from right to left (country is conventionally rightmost)
    for (let i = parts.length - 1; i >= 0; i--) {
        const partLower = parts[i].toLowerCase().replace(/\.+$/g, '').trim();
        const partAscii = toAsciiSpaced(parts[i]);
        // Avoid treating 2-letter US state abbreviations like "CA", "CO", "IN", "DE", "MD", "LA", "GA"
        // in a multi-part string ("Los Angeles, CA, USA") before checking the rightmost segment,
        // which we already check first because we iterate right-to-left!
        // However, if a 2-part string is "Los Angeles, CA" or "Denver, CO" (city + 2-letter US state),
        // wait: if i > 0 and parts.length === 2 and parts[1] is uppercase 2-letter US state vs ISO country:
        // check full name / alias first.
        if (partLower.length > 2 && exports.COUNTRY_ISO_MAP[partLower]) {
            return exports.COUNTRY_ISO_MAP[partLower];
        }
        if (partAscii.length > 2 && exports.COUNTRY_ISO_MAP[partAscii]) {
            return exports.COUNTRY_ISO_MAP[partAscii];
        }
        // Only match a 2-letter code when it is the sole segment (e.g. "US", "SE") or "UK" — never a 2-letter state abbreviation after a comma (e.g. "Indianapolis, IN", "Portland, ME")
        if (partLower.length === 2 && i === parts.length - 1 && (parts.length === 1 || partLower === 'uk') && exports.COUNTRY_ISO_MAP[partLower]) {
            return exports.COUNTRY_ISO_MAP[partLower];
        }
    }
    // 2. Direct lookup on the whole segment
    const wholeLower = trimmed.toLowerCase();
    if (exports.COUNTRY_ISO_MAP[wholeLower]) {
        return exports.COUNTRY_ISO_MAP[wholeLower];
    }
    const wholeSlug = toAsciiSlug(trimmed);
    if (exports.COUNTRY_ISO_MAP[wholeSlug]) {
        return exports.COUNTRY_ISO_MAP[wholeSlug];
    }
    // 3. Longest-phrase whole-word boundary scan (handles e.g. "Bangkok (Thailand)" or "Northern Ireland")
    const asciiSegment = toAsciiSpaced(trimmed);
    for (const { regex, iso } of PHRASE_PATTERNS) {
        if (regex.test(asciiSegment)) {
            return iso;
        }
    }
    return null;
};
const resolveSingleOriginSegmentToIso = (segment) => {
    if (!segment || typeof segment !== 'string')
        return null;
    const trimmed = segment.trim();
    if (!trimmed)
        return null;
    // Strip strictly temporal modern-border parenthetical glosses (e.g. "Pressburg, Austria (now Bratislava, Slovakia)")
    // without using stateful /g .test(), falling back to the raw segment only if the stripped prefix resolves to null.
    const withoutGloss = trimmed
        .replace(HISTORICAL_BORDER_GLOSS_RE, '')
        .replace(/\s+,/g, ',')
        .replace(/,\s*$/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    if (withoutGloss && withoutGloss !== trimmed) {
        const strippedIso = resolveRawOriginSegmentToIso(withoutGloss);
        if (strippedIso)
            return strippedIso;
    }
    return resolveRawOriginSegmentToIso(trimmed);
};
/**
 * Extracts a strict 2-letter ISO-3166-1 alpha-2 country code from an origin string,
 * or 'global' if unrecognizable.
 *
 * HARD ARCHITECTURAL GUARANTEE ([Rule 2] & [Rule 36]):
 * NEVER returns a full country word like "thailand". Return value is ALWAYS either
 * a verified 2-letter lowercase ISO-3166-1 alpha-2 key in `ISO_TO_COUNTRY_NAME` or `'global'`.
 */
const extractCountrySlug = (originStr) => {
    if (!originStr || typeof originStr !== 'string' || originStr.trim().length === 0) {
        return 'global';
    }
    // Rule 40 Border-Town Priority: Pre-split on '/' so "La Calamine, Belgium / Kelmis, Germany" -> 'be'
    const slashSegments = originStr.split('/').map(s => s.trim()).filter(Boolean);
    for (const seg of slashSegments) {
        const resolved = resolveSingleOriginSegmentToIso(seg);
        if (resolved && exports.ISO_TO_COUNTRY_NAME[resolved]) {
            return resolved;
        }
    }
    return 'global';
};
exports.extractCountrySlug = extractCountrySlug;
/**
 * Extracts all distinct 2-letter ISO-3166-1 alpha-2 codes present across slash-separated
 * multi-origin strings (e.g. "La Calamine, Belgium / Kelmis, Germany" -> ['be', 'de']).
 */
const extractAllOriginIsos = (originStr) => {
    if (!originStr || typeof originStr !== 'string' || originStr.trim().length === 0) {
        return [];
    }
    const isos = [];
    const slashSegments = originStr.split('/').map(s => s.trim()).filter(Boolean);
    for (const seg of slashSegments) {
        const resolved = resolveSingleOriginSegmentToIso(seg);
        if (resolved && exports.ISO_TO_COUNTRY_NAME[resolved] && !isos.includes(resolved)) {
            isos.push(resolved);
        }
    }
    return isos;
};
exports.extractAllOriginIsos = extractAllOriginIsos;
/**
 * Normalizes a 2-letter code or legacy alias ('uk' -> 'gb') to canonical ISO-3166-1 alpha-2,
 * or returns null if invalid.
 */
const normalizeIsoCode = (isoOrCode) => {
    if (!isoOrCode || typeof isoOrCode !== 'string')
        return null;
    const clean = isoOrCode.trim().toLowerCase();
    if (!clean || clean === 'global')
        return null;
    if (clean === 'uk')
        return 'gb';
    if (/^[a-z]{2}$/.test(clean) && exports.ISO_TO_COUNTRY_NAME[clean]) {
        return clean;
    }
    const resolved = (0, exports.extractCountrySlug)(clean);
    return resolved !== 'global' ? resolved : null;
};
exports.normalizeIsoCode = normalizeIsoCode;
const isCanonicalLowercaseSlug = (s) => Boolean(s) && typeof s === 'string' && !/\s/.test(s) && s === s.toLowerCase();
/**
 * Resolves an explicit 2-letter ISO code ("us", "gb", "se") or origin string
 * ("El Paso, Texas, United States", "Umeå, Sweden", "La Calamine, Belgium / Kelmis, Germany")
 * into its expected 2-letter ISO code(s), returning [] when undefined, empty, "Unknown", or a bare US city+state ("Indianapolis, IN").
 */
const resolveExpectedOriginIsos = (expectedOriginOrIso) => {
    if (!expectedOriginOrIso || typeof expectedOriginOrIso !== 'string')
        return [];
    const trimmed = expectedOriginOrIso.trim();
    if (!trimmed)
        return [];
    const lower = trimmed.toLowerCase();
    if (lower === 'global' || lower === 'unknown' || lower === 'n/a' || lower === 'none') {
        return [];
    }
    if (/^[a-z]{2}$/i.test(trimmed)) {
        const norm = (0, exports.normalizeIsoCode)(lower);
        return norm ? [norm] : [];
    }
    return (0, exports.extractAllOriginIsos)(trimmed);
};
exports.resolveExpectedOriginIsos = resolveExpectedOriginIsos;
exports.GRAMMATICAL_COUNTRY_PREFIX_RE = /(?:^|[-_])(of|in|from|to|for|on|at|by|with|without|into|onto|over|under|near|across|through|around|against|versus|vs|and|or|the|a|an|de|del|du|des|da|di|la|le|les|el|los|las|van|von)$/i;
/**
 * Returns true when the slug prefix immediately preceding a trailing country-name word
 * ends with a grammatical preposition, article, or connector (e.g. `"boards-of"` in
 * `"boards-of-canada"`, `"the-presidents-of-the"` in `"the-presidents-of-the-united-states-of-america"`),
 * indicating the country word is part of the artist's name rather than an origin routing suffix.
 */
const isGrammaticalCountryNamePrefix = (prefix) => Boolean(prefix && exports.GRAMMATICAL_COUNTRY_PREFIX_RE.test(prefix.trim()));
exports.isGrammaticalCountryNamePrefix = isGrammaticalCountryNamePrefix;
/**
 * Extracts the trailing ISO-3166-1 alpha-2 code from an entity ID, supporting both
 * canonical 2-letter suffixes (`klear-th` -> `'th'`, `architects-uk` -> `'gb'`) AND
 * legacy full-country-word recovery (`klear-thailand` -> `'th'`, `buggin-united-states` -> `'us'`).
 * Never extracts a 2-letter suffix from a human display name containing spaces or uppercase letters,
 * and never treats country words preceded by grammatical tokens (`boards-of-canada`) as suffixes.
 */
const extractTrailingCountryIso = (id) => {
    if (!id || typeof id !== 'string')
        return null;
    const trimmed = id.trim();
    const clean = trimmed.toLowerCase();
    if (!clean || clean.endsWith('-global'))
        return null;
    // 1. Check 2-letter trailing suffix (-th, -us, -gb, -uk) ONLY on canonical lowercase slugs
    if (isCanonicalLowercaseSlug(trimmed)) {
        const twoLetterMatch = clean.match(/^.+[-_]([a-z]{2})$/);
        if (twoLetterMatch) {
            const code = twoLetterMatch[1];
            if (code === 'uk')
                return 'gb';
            if (exports.ISO_TO_COUNTRY_NAME[code])
                return code;
        }
    }
    // 2. Check legacy full-country-word suffix (-thailand, -united-states, -south-korea, etc.)
    for (const { suffix, iso } of FULL_WORD_COUNTRY_SUFFIXES) {
        if (clean.length > suffix.length && clean.endsWith(suffix)) {
            const prefix = clean.slice(0, clean.length - suffix.length);
            if ((0, exports.isGrammaticalCountryNamePrefix)(prefix)) {
                return null;
            }
            return iso;
        }
    }
    return null;
};
exports.extractTrailingCountryIso = extractTrailingCountryIso;
const stripSingleCountrySlugPass = (cleanName, allowedIsos) => {
    const lower = cleanName.toLowerCase();
    if (lower.length > 7 && (lower.endsWith('-global') || lower.endsWith('_global'))) {
        return { prefix: cleanName.slice(0, cleanName.length - 7), strippedIso: 'global' };
    }
    for (const { suffix, iso } of FULL_WORD_COUNTRY_SUFFIXES) {
        const underscoreVariant = `_${suffix.slice(1)}`;
        if (lower.length > suffix.length && (lower.endsWith(suffix) || lower.endsWith(underscoreVariant))) {
            const prefix = cleanName.slice(0, cleanName.length - suffix.length);
            if ((0, exports.isGrammaticalCountryNamePrefix)(prefix)) {
                break;
            }
            if (!allowedIsos ||
                allowedIsos.length === 0 ||
                allowedIsos.some((allowedIso) => (0, exports.areCountryIsosCompatible)(iso, allowedIso))) {
                return { prefix, strippedIso: iso };
            }
            break;
        }
    }
    // 2-letter hyphen/underscore ISO suffixes ONLY apply to canonical lowercase slugs
    if (isCanonicalLowercaseSlug(cleanName)) {
        const twoLetterMatch = cleanName.match(/^(.+)[-_]([a-z]{2})$/);
        if (twoLetterMatch) {
            const prefix = twoLetterMatch[1];
            const code = twoLetterMatch[2].toLowerCase();
            const normalizedCode = code === 'uk' ? 'gb' : code;
            if (prefix.length > 0 && (code === 'uk' || Boolean(exports.ISO_TO_COUNTRY_NAME[code]))) {
                if (!allowedIsos ||
                    allowedIsos.length === 0 ||
                    allowedIsos.some((iso) => (0, exports.areCountryIsosCompatible)(normalizedCode, iso))) {
                    return { prefix, strippedIso: normalizedCode };
                }
            }
        }
    }
    return { prefix: cleanName, strippedIso: null };
};
/**
 * Strips trailing country routing suffix(es) (`-th`, `-us`, `-uk`, `-global`, `-thailand`,
 * `-usa`, `-usa-us`, `-united-states`, etc.) from a canonical entity slug when preceded by `-` or `_`.
 * - Never strips 2-letter hyphenated title words from human display names (`"At the Drive-In"`, `"Lo-Fi"`).
 * - When `expectedOriginOrIso` is provided (e.g., `"El Paso, Texas, United States"` or `"us"`), only strips
 *   2-letter suffixes compatible with that origin (preserving bare slugs like `"at-the-drive-in"` or `"end-it"`).
 */
const stripCountrySlug = (name, expectedOriginOrIso) => {
    if (!name || typeof name !== 'string')
        return '';
    const cleanName = name.trim();
    if (!cleanName)
        return '';
    const allowedIsos = (0, exports.resolveExpectedOriginIsos)(expectedOriginOrIso);
    const firstPass = stripSingleCountrySlugPass(cleanName, allowedIsos);
    if (!firstPass.strippedIso || firstPass.prefix === cleanName) {
        return cleanName;
    }
    let current = firstPass.prefix;
    const targetIso = firstPass.strippedIso;
    let guard = 0;
    while (guard++ < 3) {
        const nextPass = stripSingleCountrySlugPass(current, allowedIsos);
        if (!nextPass.strippedIso || nextPass.prefix === current)
            break;
        if (nextPass.strippedIso === targetIso || targetIso === 'global') {
            current = nextPass.prefix;
        }
        else {
            break;
        }
    }
    return current;
};
exports.stripCountrySlug = stripCountrySlug;
/**
 * Origin-Suffix Parity Check ([Rule 8], [Rule 17], [Rule 39], [Rule 40]):
 * Verifies whether a hydrated profile's `origin` string resolves to a country ISO matching
 * the entity's expected ISO code (or canonical suffixed ID like `klear-th`).
 *
 * - Returns `true` if `expectedIsoOrEntityId` has no country lock (`null` or `'global'`).
 * - Returns `true` if ANY slash-separated segment of `originStr` resolves to the expected ISO
 *   (preserving multi-origin border towns like "La Calamine, Belgium / Kelmis, Germany" for `-be`).
 * - Returns `false` if `originStr` resolves to a contradictory foreign homonym (e.g. "Buffalo, New York, USA" for `klear-th`)
 *   or fails to resolve to the expected country.
 */
const doesOriginMatchExpectedIso = (originStr, expectedIsoOrEntityId) => {
    if (!expectedIsoOrEntityId || typeof expectedIsoOrEntityId !== 'string')
        return true;
    const trimmedExpected = expectedIsoOrEntityId.trim().toLowerCase();
    if (!trimmedExpected || trimmedExpected === 'global')
        return true;
    // Accept a 2-letter ISO code ('th', 'uk'), an entity ID with a trailing country suffix ('klear-th', 'klear-thailand'),
    // or an explicit country name ('Thailand', 'United Kingdom').
    let expectedIso = null;
    if (/^[a-z]{2}$/.test(trimmedExpected)) {
        expectedIso = (0, exports.normalizeIsoCode)(trimmedExpected);
    }
    else if (trimmedExpected.includes('-') || trimmedExpected.includes('_')) {
        expectedIso = (0, exports.extractTrailingCountryIso)(trimmedExpected) || (exports.COUNTRY_ISO_MAP[trimmedExpected] ?? null);
    }
    else {
        // Single word > 2 chars: match official country names / sovereign aliases (never bare city/state band names like "texas")
        const matchingOfficialIso = Object.entries(exports.ISO_TO_COUNTRY_NAME).find(([, name]) => name.toLowerCase() === trimmedExpected || toAsciiSpaced(name) === trimmedExpected)?.[0];
        expectedIso = matchingOfficialIso || (['usa', 'britain', 'england', 'scotland', 'wales', 'holland', 'czechia', 'siam', 'burma', 'eire'].includes(trimmedExpected) ? exports.COUNTRY_ISO_MAP[trimmedExpected] : null);
    }
    if (!expectedIso)
        return true;
    const resolvedOriginIsos = (0, exports.extractAllOriginIsos)(originStr);
    if (resolvedOriginIsos.length === 0)
        return false;
    return resolvedOriginIsos.includes(expectedIso);
};
exports.doesOriginMatchExpectedIso = doesOriginMatchExpectedIso;
/**
 * Verified real city names that also commonly appear as personal given names, surnames,
 * or band names (e.g. "Boston, USA", "Austin, USA", "Sydney, Australia", "Jackson, USA").
 */
exports.VERIFIED_REAL_CITY_NAME_COLLISIONS = new Set([
    'austin', 'boston', 'chicago', 'sydney', 'jackson', 'charlotte', 'orlando',
    'madison', 'lincoln', 'cleveland', 'houston', 'dallas', 'florence', 'victoria',
    'regina', 'hamilton', 'salem', 'raleigh', 'richmond', 'nashville', 'memphis',
    'camden', 'preston', 'chester', 'bradford', 'derby', 'york', 'reading', 'kent',
    'devon', 'nelson', 'darwin', 'perth', 'adelaide', 'paris', 'lyon', 'milan',
    'rome', 'verona', 'geneva', 'nancy', 'troy', 'lawrence', 'beverly', 'savannah',
    'augusta', 'alexandria', 'norman', 'eugene', 'aurora', 'helena', 'gilbert',
    'chandler', 'henderson', 'tyler', 'marshall', 'garland', 'irving', 'logan',
    'pierce', 'warren', 'gary', 'wayne', 'clinton', 'franklin', 'monroe', 'odessa',
    'trenton', 'milton', 'phoenix', 'beirut', 'montreal', 'london', 'berlin',
    'tokyo', 'vienna', 'seattle', 'portland', 'denver', 'miami', 'atlanta',
    'baltimore', 'detroit', 'brooklyn', 'queens', 'harlem', 'new york',
    'new york city', 'washington', 'manchester', 'liverpool', 'leeds', 'bristol',
    'glasgow', 'dublin', 'belfast', 'toronto', 'vancouver', 'melbourne',
    'brisbane', 'auckland', 'stockholm', 'oslo', 'helsinki', 'copenhagen',
    'amsterdam', 'brussels', 'madrid', 'barcelona', 'lisbon', 'prague', 'warsaw',
    'budapest', 'athens', 'kyoto', 'osaka', 'yokohama', 'seoul', 'bangkok',
]);
const MEMBER_NAME_STOP_TOKENS = new Set([
    'van', 'von', 'del', 'der', 'den', 'los', 'las', 'san', 'des', 'les', 'the', 'and', 'for',
]);
const stripQuotesAndParens = (raw) => raw
    .replace(/\s*\(.*?\)/g, ' ')
    .replace(/["'“”‘’`]/g, ' ')
    .trim();
const hasMemberNameCityCollisionInSegment = (segment, members, artistName) => {
    const parts = segment.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length < 2)
        return false;
    const cityNorm = toAsciiSpaced(parts[0]);
    if (!cityNorm || cityNorm.length < 3)
        return false;
    if (exports.VERIFIED_REAL_CITY_NAME_COLLISIONS.has(cityNorm))
        return false;
    const memberList = Array.isArray(members) ? members : [];
    for (const m of memberList) {
        const rawMember = typeof m === 'string'
            ? m
            : (m && typeof m.name === 'string' ? m.name : '');
        const cleanedMember = stripQuotesAndParens(rawMember);
        if (!cleanedMember)
            continue;
        const memberNorm = toAsciiSpaced(cleanedMember);
        if (!memberNorm)
            continue;
        if (memberNorm === cityNorm)
            return true;
        const tokens = memberNorm.split(/\s+/).filter(Boolean);
        for (const token of tokens) {
            if (token.length >= 3 && !MEMBER_NAME_STOP_TOKENS.has(token) && token === cityNorm) {
                return true;
            }
        }
    }
    if (artistName && typeof artistName === 'string') {
        const artistNorm = toAsciiSpaced(artistName.replace(/["'“”‘’`]/g, ' ').trim());
        if (artistNorm && artistNorm.length >= 3 && cityNorm === artistNorm) {
            return true;
        }
    }
    return false;
};
/**
 * Detects whether the city prefix of an origin string collides with a founder/member name
 * token or the artist's own name (e.g. "Gautier, France" for founder Gautier Serre),
 * excluding verified real cities in VERIFIED_REAL_CITY_NAME_COLLISIONS.
 */
const hasMemberNameCityCollision = (origin, members, artistName) => {
    if (!origin || typeof origin !== 'string')
        return false;
    const slashSegments = origin.split('/').map((s) => s.trim()).filter(Boolean);
    return slashSegments.some((seg) => hasMemberNameCityCollisionInSegment(seg, members, artistName));
};
exports.hasMemberNameCityCollision = hasMemberNameCityCollision;
/**
 * Sanitizes hydrated entity origin strings: strips any polluted member/artist-name city
 * prefix down to the canonical country (e.g. "Gautier, France" -> "France") while
 * preserving valid "City, Country", country-only origins, and verified real city collisions.
 */
const sanitizeEntityOrigin = (rawOrigin, members, artistName, expectedIso) => {
    if (!rawOrigin || typeof rawOrigin !== 'string')
        return '';
    const trimmed = rawOrigin.trim();
    if (!trimmed)
        return '';
    const normExpected = (0, exports.normalizeIsoCode)(expectedIso);
    const slashSegments = trimmed.split('/').map((s) => s.trim()).filter(Boolean);
    const sanitizedSegments = slashSegments.map((seg) => {
        if (!hasMemberNameCityCollisionInSegment(seg, members, artistName)) {
            return seg;
        }
        const parts = seg.split(',').map((s) => s.trim()).filter(Boolean);
        if (parts.length < 2)
            return seg;
        const remainder = parts.slice(1).join(', ').trim();
        const remIso = (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(remainder));
        if (remIso && exports.ISO_TO_COUNTRY_NAME[remIso]) {
            return remainder.length === 2 ? exports.ISO_TO_COUNTRY_NAME[remIso] : remainder;
        }
        if (normExpected && exports.ISO_TO_COUNTRY_NAME[normExpected]) {
            return exports.ISO_TO_COUNTRY_NAME[normExpected];
        }
        return remainder || seg;
    });
    return sanitizedSegments.join(' / ');
};
exports.sanitizeEntityOrigin = sanitizeEntityOrigin;
/**
 * Cross-Homonym Slug Deduplication Guard ([Rule 2] & [Rule 9]):
 * Returns false when two entity IDs / ISO codes explicitly lock to DIFFERENT countries
 * (e.g., preventing `paradox-th` from adopting `paradox-de`, or `klear` [Thailand] from adopting `klear-us`).
 */
const areCountryIsosCompatible = (expectedIso, candidateIso) => {
    const normExpected = (0, exports.normalizeIsoCode)(expectedIso);
    const normCandidate = (0, exports.normalizeIsoCode)(candidateIso);
    if (!normExpected || !normCandidate)
        return true;
    return normExpected === normCandidate;
};
exports.areCountryIsosCompatible = areCountryIsosCompatible;
/**
 * Fast O(1) lookup for Step 4B `isCountryEndpoint` link reconciliation.
 */
const isCanonicalCountrySlugOrCode = (slug) => {
    if (!slug || typeof slug !== 'string')
        return false;
    return CANONICAL_COUNTRY_NODE_SLUGS.has(slug.trim().toLowerCase());
};
exports.isCanonicalCountrySlugOrCode = isCanonicalCountrySlugOrCode;
const normalizeEntitySlugInternal = (name) => {
    const clean = (name || '').replace(/^(?:scene-[1-5]::|scene-[1-5]-)/i, '');
    return clean
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/['’]/g, '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .substring(0, 256);
};
/**
 * Strips a leading `"the-"` article from a normalized lowercase slug (e.g. `"the-murder-city-devils"` -> `"murder-city-devils"`),
 * protecting `"the-the"` -> `"the-the"` and short 1-2 character slugs so `"The The"` never collides with `"The"`.
 */
function stripLeadingTheFromSlug(slug) {
    if (!slug || typeof slug !== 'string')
        return '';
    const trimmed = slug.trim();
    if (!trimmed.toLowerCase().startsWith('the-'))
        return trimmed;
    const rest = trimmed.slice(4);
    return rest.length >= 3 && rest.toLowerCase() !== 'the' ? rest : trimmed;
}
/**
 * Robust matching helper to reconcile disambiguated seed strings (e.g., "vein-fm-us", "klear-th")
 * with canonical AI node IDs, bare names, or search queries (e.g., "vein-fm", "klear").
 *
 * Architecture V41.5 / V43 [Rule 2, Rule 36]:
 * Base-to-Suffixed ISO Parity Inoculation:
 * If one slug is literally the country-suffixed version of the other base slug
 * (e.g. rawC="vein-fm-us" and rawS="vein-fm", or rawC="end-it-us" and rawS="end-it"),
 * they represent the exact same entity. The trailing 2 letters on the shorter base slug
 * (e.g. -fm, -it) are part of the band's identity, NOT a conflicting country routing code.
 */
function isEntitySeedMatch(seedNorm, candidateNorm) {
    if (!seedNorm || !candidateNorm)
        return false;
    const rawS = normalizeEntitySlugInternal(seedNorm);
    const rawC = normalizeEntitySlugInternal(candidateNorm);
    if (rawS === rawC)
        return true;
    const strippedS = (0, exports.stripCountrySlug)(rawS);
    const strippedC = (0, exports.stripCountrySlug)(rawC);
    const noTheS = stripLeadingTheFromSlug(strippedS);
    const noTheC = stripLeadingTheFromSlug(strippedC);
    // Base-to-Suffixed ISO Parity Inoculation ([Rule 2], [Rule 36]):
    // If one is literally the country-suffixed version of the other base slug
    // (e.g. rawC="vein-fm-us" and rawS="vein-fm", or rawC="end-it-us" and rawS="end-it"),
    // they are the exact same artist entity with/without country routing suffix!
    if (strippedC === rawS || strippedS === rawC) {
        return true;
    }
    const sIso = (0, exports.extractTrailingCountryIso)(rawS);
    const cIso = (0, exports.extractTrailingCountryIso)(rawC);
    if (sIso && cIso && !(0, exports.areCountryIsosCompatible)(sIso, cIso)) {
        return false;
    }
    if (strippedS === strippedC)
        return true;
    if (noTheS && noTheC && noTheS === noTheC)
        return true;
    return false;
}
/**
 * Detects when a canonical lowercase entity slug ends in a 2-letter ISO code that is actually
 * part of the artist's human display name rather than a country routing suffix
 * (e.g. `"against-me"` + `"Against Me!"`, `"end-it"` + `"End It"`, `"over-it"` + `"Over It"`,
 * `"at-the-drive-in"` + `"At the Drive-In"`, `"vein-fm"` + `"Vein.fm"`, `"as-it-is"` + `"As It Is"`).
 *
 * Returns `false` for genuine suffixed slugs (`"against-me-us"` + `"Against Me!"`, `"klear-th"` + `"Klear"`)
 * and when `displayName` simply echoes the raw slug verbatim.
 */
const isBareDisplayNameIsoCollision = (slug, displayName) => {
    if (!slug || !displayName || typeof slug !== 'string' || typeof displayName !== 'string') {
        return false;
    }
    const trimmedSlug = slug.trim();
    const trimmedDisplay = displayName.trim();
    if (!trimmedSlug || !trimmedDisplay || trimmedDisplay === trimmedSlug) {
        return false;
    }
    if (!isCanonicalLowercaseSlug(trimmedSlug))
        return false;
    if (!/^.+[-_]([a-z]{2})$/.test(trimmedSlug))
        return false;
    if (!(0, exports.extractTrailingCountryIso)(trimmedSlug))
        return false;
    return normalizeEntitySlugInternal(trimmedDisplay) === normalizeEntitySlugInternal(trimmedSlug);
};
exports.isBareDisplayNameIsoCollision = isBareDisplayNameIsoCollision;
/**
 * Resolves the authoritative 2-letter ISO country code for an artist node while preventing
 * bare display-name ISO collisions (e.g. `"against-me"` + `"Against Me!"` + `"United States"` -> `"us"`,
 * never `"me"` Montenegro).
 */
const resolveCanonicalNodeCountryIso = (params) => {
    const normExplicit = params.explicitIso ? (0, exports.normalizeIsoCode)(params.explicitIso) : null;
    if (normExplicit)
        return normExplicit;
    const originIso = params.originHint ? (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(params.originHint)) : null;
    const trailingIso = (0, exports.extractTrailingCountryIso)(params.entityId);
    if ((0, exports.isBareDisplayNameIsoCollision)(params.entityId, params.displayName)) {
        return originIso;
    }
    return trailingIso || originIso;
};
exports.resolveCanonicalNodeCountryIso = resolveCanonicalNodeCountryIso;
/**
 * Canonicalizes an entity slug with a country code or origin string ([Rule 2] & [Rule 36]):
 * - Strips any trailing 2-letter or 3-letter/full-word country suffix (including stacked `-usa-us` or `-usa`)
 *   before appending the canonical 2-letter ISO-3166-1 alpha-2 code (`-us`).
 * - Preserves spaced/hyphenated band names ending in 2-letter ISO words both when origin differs
 *   (e.g., `"end-it"` + `"us"` -> `"end-it-us"`) AND when origin matches the trailing word
 *   (e.g., `"all-of-us"` + `"us"` + `"All of Us"` -> `"all-of-us-us"`, idempotent).
 */
const canonicalizeEntitySlugWithCountry = (rawId, countrySlugOrOrigin, displayName) => {
    const normId = normalizeEntitySlugInternal(rawId);
    if (!normId)
        return '';
    const explicitIso = countrySlugOrOrigin ? (0, exports.normalizeIsoCode)(countrySlugOrOrigin) : null;
    const isBareCollision = (0, exports.isBareDisplayNameIsoCollision)(normId, displayName);
    const resolvedIso = explicitIso || (isBareCollision ? null : (0, exports.extractTrailingCountryIso)(normId));
    if (!resolvedIso)
        return normId;
    const normDisplay = displayName ? normalizeEntitySlugInternal(displayName) : '';
    let baseId = normId;
    let guard = 0;
    while (guard++ < 4) {
        const trailingIso = (0, exports.extractTrailingCountryIso)(baseId);
        if (trailingIso && (0, exports.areCountryIsosCompatible)(trailingIso, resolvedIso)) {
            if ((0, exports.isBareDisplayNameIsoCollision)(baseId, displayName) ||
                (!/-[a-z]{2}$/i.test(baseId) && normDisplay && baseId === normDisplay)) {
                break;
            }
            const pass = stripSingleCountrySlugPass(baseId, [resolvedIso]);
            if (!pass.strippedIso || pass.prefix === baseId)
                break;
            baseId = pass.prefix;
        }
        else {
            break;
        }
    }
    if ((0, exports.isBareDisplayNameIsoCollision)(baseId, displayName)) {
        return `${baseId}-${resolvedIso}`;
    }
    return baseId.endsWith(`-${resolvedIso}`) ? baseId : `${baseId}-${resolvedIso}`;
};
exports.canonicalizeEntitySlugWithCountry = canonicalizeEntitySlugWithCountry;
/**
 * Canonicalizes an artist slug with an origin hint ([Rule 2] & [Rule 36]):
 * - Preserves spaced/hyphenated band names ending in 2-letter ISO words when origin differs
 *   (e.g., `"end-it"` + `"Baltimore, MD, USA"` -> `"end-it-us"`).
 * - Preserves country words that belong to the band's actual name (`"boards-of-canada"` + UK -> `"boards-of-canada-gb"`,
 *   `"young-canada"` + Canada with displayName `"Young Canada"` -> `"young-canada-ca"`).
 * - Replaces legacy full-country-word suffixes, 3-letter suffixes, stacked `-usa-us`, or `-uk` aliases cleanly
 *   (e.g., `"klear-thailand"` + `"Bangkok, Thailand"` -> `"klear-th"`, `"brand-new-usa-us"` + `"USA"` -> `"brand-new-us"`).
 */
const canonicalizeArtistSlugWithOrigin = (rawId, origin, displayName) => {
    const normId = normalizeEntitySlugInternal(rawId);
    if (!origin)
        return normId;
    const originSlug = (0, exports.extractCountrySlug)(origin);
    if (!originSlug || originSlug === 'global')
        return normId;
    return (0, exports.canonicalizeEntitySlugWithCountry)(normId, originSlug, displayName);
};
exports.canonicalizeArtistSlugWithOrigin = canonicalizeArtistSlugWithOrigin;
/**
 * Inspects a Firestore `artistId >= baseNormId` snapshot batch to detect whether the bare artist
 * has an Evolved Ambiguous Stub (`isAmbiguous: true`) or multiple distinct country homonyms.
 */
const inspectSlugDedupAmbiguity = (docs, baseNormId) => {
    const targetBare = (0, exports.stripCountrySlug)(normalizeEntitySlugInternal(baseNormId));
    if (!targetBare)
        return false;
    const distinctIsos = new Set();
    for (const doc of docs) {
        if (!doc || !doc.id)
            continue;
        const dData = doc.data || {};
        const docBare = (0, exports.stripCountrySlug)(normalizeEntitySlugInternal(dData?.artistId || doc.id));
        if (docBare !== targetBare && normalizeEntitySlugInternal(doc.id) !== targetBare) {
            continue;
        }
        if (dData?.isAmbiguous || (Array.isArray(dData?.candidates) && dData.candidates.length > 1)) {
            return true;
        }
        if (!dData?._isStub && !dData?.redirectTo) {
            const suffixIso = (0, exports.extractTrailingCountryIso)(doc.id);
            const originIso = dData?.detailsCache?.details?.origin
                ? (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(dData.detailsCache.details.origin))
                : null;
            const resolvedIso = suffixIso || originIso;
            if (resolvedIso) {
                distinctIsos.add(resolvedIso);
            }
        }
    }
    return distinctIsos.size > 1;
};
exports.inspectSlugDedupAmbiguity = inspectSlugDedupAmbiguity;
/**
 * Infers missing `node.origin` on `artist` and `label` nodes directly from `artist/label <-> country`
 * edges in `links` BEFORE canonical slugging and hydration ([Rule 2], [Rule 9], [Rule 36]).
 *
 * Prevents deep cuts like `{ id: "paradox", type: "artist" }` linked to `{ id: "thailand", type: "country" }`
 * from entering Column 3 with `origin: null` and getting hijacked by foreign homonyms (`paradox-de`).
 */
const inferNodeOriginsFromCountryLinks = (nodes, links) => {
    if (!Array.isArray(nodes) || !Array.isArray(links) || nodes.length === 0 || links.length === 0) {
        return 0;
    }
    const nodeMap = new Map();
    for (const n of nodes) {
        if (!n || n.id == null)
            continue;
        const rawId = String(n.id);
        nodeMap.set(rawId, n);
        nodeMap.set(rawId.toLowerCase(), n);
        const norm = normalizeEntitySlugInternal(rawId);
        if (norm && !nodeMap.has(norm)) {
            nodeMap.set(norm, n);
        }
    }
    const resolveEndpointId = (ep) => {
        if (!ep)
            return '';
        return typeof ep === 'string' ? ep : (ep.id != null ? String(ep.id) : '');
    };
    const resolveCountryNameIfCountryEndpoint = (endpointId) => {
        if (!endpointId)
            return null;
        const matchedNode = nodeMap.get(endpointId) ||
            nodeMap.get(endpointId.toLowerCase()) ||
            nodeMap.get(normalizeEntitySlugInternal(endpointId));
        // Never treat an explicit non-country node (e.g. band named "Japan" or "Boston") as a country petal!
        if (matchedNode) {
            if (String(matchedNode.type || '').toLowerCase() !== 'country') {
                return null;
            }
            const rawCountry = String(matchedNode.label || matchedNode.id || endpointId).trim();
            const iso = (0, exports.extractCountrySlug)(rawCountry);
            if (iso && iso !== 'global' && exports.ISO_TO_COUNTRY_NAME[iso]) {
                return exports.ISO_TO_COUNTRY_NAME[iso];
            }
            return rawCountry || null;
        }
        if ((0, exports.isCanonicalCountrySlugOrCode)(endpointId)) {
            const iso = (0, exports.extractCountrySlug)(endpointId);
            if (iso && iso !== 'global' && exports.ISO_TO_COUNTRY_NAME[iso]) {
                return exports.ISO_TO_COUNTRY_NAME[iso];
            }
            return endpointId;
        }
        return null;
    };
    let inferredCount = 0;
    for (const link of links) {
        if (!link)
            continue;
        const sId = resolveEndpointId(link.source);
        const tId = resolveEndpointId(link.target);
        if (!sId || !tId)
            continue;
        const sCountry = resolveCountryNameIfCountryEndpoint(sId);
        const tCountry = resolveCountryNameIfCountryEndpoint(tId);
        if (tCountry && !sCountry) {
            const entityNode = nodeMap.get(sId) || nodeMap.get(sId.toLowerCase()) || nodeMap.get(normalizeEntitySlugInternal(sId));
            const nType = String(entityNode?.type || 'artist').toLowerCase();
            if (entityNode && (nType === 'artist' || nType === 'label') && (!entityNode.origin || !String(entityNode.origin).trim())) {
                const entityIdStr = String(entityNode.id || '');
                const entityDisplayLabel = typeof entityNode.label === 'string' ? entityNode.label : null;
                const existingSuffixIso = (nType === 'artist' && !(0, exports.isBareDisplayNameIsoCollision)(entityIdStr, entityDisplayLabel))
                    ? (0, exports.extractTrailingCountryIso)(entityIdStr)
                    : null;
                const linkIso = (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(tCountry));
                if (!existingSuffixIso || (0, exports.areCountryIsosCompatible)(existingSuffixIso, linkIso)) {
                    entityNode.origin = tCountry;
                    inferredCount++;
                }
            }
        }
        else if (sCountry && !tCountry) {
            const entityNode = nodeMap.get(tId) || nodeMap.get(tId.toLowerCase()) || nodeMap.get(normalizeEntitySlugInternal(tId));
            const nType = String(entityNode?.type || 'artist').toLowerCase();
            if (entityNode && (nType === 'artist' || nType === 'label') && (!entityNode.origin || !String(entityNode.origin).trim())) {
                const entityIdStr = String(entityNode.id || '');
                const entityDisplayLabel = typeof entityNode.label === 'string' ? entityNode.label : null;
                const existingSuffixIso = (nType === 'artist' && !(0, exports.isBareDisplayNameIsoCollision)(entityIdStr, entityDisplayLabel))
                    ? (0, exports.extractTrailingCountryIso)(entityIdStr)
                    : null;
                const linkIso = (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(sCountry));
                if (!existingSuffixIso || (0, exports.areCountryIsosCompatible)(existingSuffixIso, linkIso)) {
                    entityNode.origin = sCountry;
                    inferredCount++;
                }
            }
        }
    }
    return inferredCount;
};
exports.inferNodeOriginsFromCountryLinks = inferNodeOriginsFromCountryLinks;
/**
 * Cross-Homonym Slug Deduplication Guard ([Rule 2], [Rule 9], [Rule 10], [Rule 28], [Rule 36]):
 * Ensures range queries on `artistId` ONLY adopt canonical 2-letter ISO documents belonging to the
 * SAME bare artist AND compatible country ISO (preventing `paradox-th` from adopting `paradox-de`,
 * `klear` [Thailand] from adopting `klear-us`, or un-suffixed `paradox` in a Thai scene from adopting `paradox-de`).
 */
const shouldAdoptCanonicalSlugCandidate = (expectedIso, candidateDocId, candidateData, baseNormId, options) => {
    if (!candidateDocId)
        return false;
    // Rule 10 Invariant: Skip ALL stubs and redirect pointers
    if (candidateData?.redirectTo || candidateData?._isStub || candidateData?.isAmbiguous) {
        return false;
    }
    const lowerId = candidateDocId.trim().toLowerCase();
    // Rule 28: Reject filter-tag poisoned historical IDs
    if (/-(after|before|genre|inc_genres|exc_origins|inc_origins|label|inc_labels|anchor_labels):[^-\s]+/i.test(lowerId)) {
        return false;
    }
    // Rule 2 & Rule 36: Reject UK constituent word slugs and legacy full-country-word suffixes (-thailand, -scotland, -usa)
    const suffixIso = (0, exports.extractTrailingCountryIso)(lowerId);
    if (suffixIso && !/-[a-z]{2}$/i.test(lowerId)) {
        return false;
    }
    if (lowerId.endsWith('-uk')) {
        return false;
    }
    // Exact bare-artist identity guard (prevents prefix collisions like 'kala' matching 'kalapana-us')
    if (baseNormId) {
        const targetBare = (0, exports.stripCountrySlug)(normalizeEntitySlugInternal(baseNormId));
        const candBare = (0, exports.stripCountrySlug)(normalizeEntitySlugInternal(candidateData?.artistId || lowerId));
        if (candBare !== targetBare && (0, exports.stripCountrySlug)(lowerId) !== targetBare) {
            return false;
        }
    }
    // Internal Origin-Suffix Parity check on candidate document
    const rawOrigin = candidateData?.detailsCache?.details?.origin;
    if (suffixIso && rawOrigin && !(0, exports.doesOriginMatchExpectedIso)(rawOrigin, suffixIso)) {
        return false;
    }
    const originIso = rawOrigin ? (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(rawOrigin)) : null;
    const candIso = suffixIso || originIso;
    const normExpected = (0, exports.normalizeIsoCode)(expectedIso);
    // Scene-Aware & Ambiguity-Safe Guard when expectedIso is null:
    if (!normExpected) {
        // 1. Never blindly pick one homonym when an Evolved Ambiguous Stub or multi-ISO collision exists
        if (options?.hasAmbiguousSibling) {
            return false;
        }
        // 2. For non-seed deep cuts, never adopt a cached foreign homonym that conflicts with the scene's anchor country ISOs
        if (!options?.isSeed && options?.sceneAnchorIsos && candIso) {
            const normalizedSceneSet = new Set();
            for (const rawSceneIso of options.sceneAnchorIsos) {
                const normScene = (0, exports.normalizeIsoCode)(rawSceneIso) || (0, exports.normalizeIsoCode)((0, exports.extractCountrySlug)(rawSceneIso));
                if (normScene)
                    normalizedSceneSet.add(normScene);
            }
            if (normalizedSceneSet.size > 0 && !normalizedSceneSet.has(candIso)) {
                return false;
            }
        }
    }
    return (0, exports.areCountryIsosCompatible)(normExpected, candIso);
};
exports.shouldAdoptCanonicalSlugCandidate = shouldAdoptCanonicalSlugCandidate;
//# sourceMappingURL=isoCountries.js.map