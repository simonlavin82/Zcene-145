import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_DIR = path.resolve(__dirname, '../public/catalog/v1');
const SPARQL_ENDPOINT = 'https://query.wikidata.org/sparql';
const USER_AGENT = 'ZceneCatalogBuilder/1.0 (https://zcene.online)';
const CHUNK_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const CHUNK_DELAY_MS = 500;
const MAX_RETRIES = 3;
const REQUEST_TIMEOUT_MS = 45000;

// Keep strictly identical to services/staticArtistCatalog.ts
export const STATIC_CATALOG_STOP_WORDS = [
  'the',
  'of',
  'and',
  'van',
  'von',
  'de',
  'la',
  'le',
  'les',
  'el',
  'los',
  'las',
  'in',
  'on',
  'at',
  'to',
  'for',
  'by',
  'with',
  'der',
  'den',
  'das',
  'an',
];

const STOP_WORD_SET = new Set(STATIC_CATALOG_STOP_WORDS);
const Q_ID_PATTERN = /^Q\d+$/i;
const PREFIX_PATTERN = /^[a-z0-9]{2}$/;

const DOTTED_INITIALISM_RE = /(^|[^a-z0-9])((?:[a-z]\.\s*)+[a-z]\.?)(?![a-z0-9])/g;

// Matches shared/artistWordPrefixMatch.ts word normalization
export const normalizeArtistWords = (raw) => {
  if (!raw) return [];
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['\u2019\u2018`]/g, '') // strip apostrophes without splitting words
    .replace(DOTTED_INITIALISM_RE, (_, lead, seq) => `${lead}${seq.replace(/[.\s]+/g, '')}`)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
};

export const normalizeMatchKey = (raw) => {
  if (!raw) return '';
  return String(raw)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
};

/**
 * Picks a clean artist display name, rejecting raw Wikidata Q-ID labels
 * and falling back to the decoded English Wikipedia title without parenthetical disambiguators.
 */
export const extractCleanArtistName = (labelRaw, articleUrl) => {
  const trimmedLabel = typeof labelRaw === 'string' ? labelRaw.trim() : '';
  if (trimmedLabel && !Q_ID_PATTERN.test(trimmedLabel)) {
    return trimmedLabel;
  }

  if (typeof articleUrl === 'string' && articleUrl.includes('/wiki/')) {
    try {
      const slug = articleUrl.split('/wiki/').pop() || '';
      const decoded = decodeURIComponent(slug).replace(/_/g, ' ').trim();
      const cleaned = decoded.replace(/\s+\([^)]+\)$/, '').trim();
      if (cleaned && !Q_ID_PATTERN.test(cleaned)) {
        return cleaned;
      }
    } catch {
      return null;
    }
  }

  return null;
};

export const getShardPrefixesForName = (name) => {
  const words = normalizeArtistWords(name);
  const significant = words.filter((w) => w.length >= 2 && !STOP_WORD_SET.has(w));
  const pool = significant.length > 0 ? significant : words.filter((w) => w.length >= 2);
  const prefixes = new Set();
  for (const word of pool) {
    const prefix = word.slice(0, 2);
    if (PREFIX_PATTERN.test(prefix)) {
      prefixes.add(prefix);
    }
  }
  return Array.from(prefixes);
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const buildSparqlQuery = (digit) => `SELECT DISTINCT ?item ?label ?article WHERE {
  ?item wdt:P2850 ?amId .
  FILTER(STRENDS(STR(?amId), "${digit}"))
  ?article schema:about ?item ;
           schema:isPartOf <https://en.wikipedia.org/> .
  OPTIONAL {
    ?item rdfs:label ?label .
    FILTER(LANG(?label) = "en")
  }
}`;

const fetchChunkWithRetry = async (digit) => {
  const query = buildSparqlQuery(digit);
  const url = `${SPARQL_ENDPOINT}?query=${encodeURIComponent(query)}`;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        headers: {
          Accept: 'application/sparql-results+json',
          'User-Agent': USER_AGENT,
        },
        signal: controller.signal,
      });

      if (res.status === 429 || res.status >= 500) {
        const delayMs = 1500 * Math.pow(2, attempt - 1);
        console.warn(`[catalog:build] Chunk ${digit} HTTP ${res.status} (attempt ${attempt}/${MAX_RETRIES}), retrying in ${delayMs}ms`);
        if (attempt === MAX_RETRIES) {
          throw new Error(`Wikidata chunk ${digit} failed with HTTP ${res.status}`);
        }
        await sleep(delayMs);
        continue;
      }

      if (!res.ok) {
        throw new Error(`Wikidata chunk ${digit} failed with HTTP ${res.status}`);
      }

      const json = await res.json();
      const bindings = json?.results?.bindings;
      if (!Array.isArray(bindings)) {
        throw new Error(`Wikidata chunk ${digit} returned unexpected payload`);
      }
      return bindings;
    } catch (err) {
      if (attempt === MAX_RETRIES) {
        throw err;
      }
      const delayMs = 1500 * Math.pow(2, attempt - 1);
      console.warn(`[catalog:build] Chunk ${digit} error (${err.message || err}), attempt ${attempt}/${MAX_RETRIES}, retrying in ${delayMs}ms`);
      await sleep(delayMs);
    } finally {
      clearTimeout(timer);
    }
  }
  return [];
};

const buildCatalog = async () => {
  const startMs = Date.now();
  const artistsByNorm = new Map();

  for (let i = 0; i < CHUNK_DIGITS.length; i++) {
    const digit = CHUNK_DIGITS[i];
    const chunkStart = Date.now();
    const bindings = await fetchChunkWithRetry(digit);
    let added = 0;

    for (const row of bindings) {
      const name = extractCleanArtistName(row?.label?.value, row?.article?.value);
      if (!name) continue;
      const norm = normalizeMatchKey(name);
      if (!norm || artistsByNorm.has(norm)) continue;
      artistsByNorm.set(norm, name);
      added++;
    }

    console.log(
      `[catalog:build] Chunk ${digit}: ${bindings.length} rows, +${added} unique (${artistsByNorm.size} total) in ${Date.now() - chunkStart}ms`
    );

    if (i < CHUNK_DIGITS.length - 1) {
      await sleep(CHUNK_DELAY_MS);
    }
  }

  const shards = new Map();
  for (const name of artistsByNorm.values()) {
    const prefixes = getShardPrefixesForName(name);
    for (const prefix of prefixes) {
      let bucket = shards.get(prefix);
      if (!bucket) {
        bucket = [];
        shards.set(prefix, bucket);
      }
      bucket.push(name);
    }
  }

  await fs.rm(OUTPUT_DIR, { recursive: true, force: true });
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  const sortedPrefixes = Array.from(shards.keys()).sort();
  let totalBytes = 0;

  for (const prefix of sortedPrefixes) {
    const names = shards.get(prefix).sort((a, b) => a.localeCompare(b));
    const payload = JSON.stringify(names);
    const outPath = path.join(OUTPUT_DIR, `${prefix}.json`);
    await fs.writeFile(outPath, payload, 'utf8');
    totalBytes += Buffer.byteLength(payload, 'utf8');
  }

  const manifest = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: 'wikidata-p2850-enwiki',
    totalArtists: artistsByNorm.size,
    shardCount: sortedPrefixes.length,
    totalBytes,
    prefixes: sortedPrefixes,
  };

  await fs.writeFile(
    path.join(OUTPUT_DIR, 'manifest.json'),
    JSON.stringify(manifest),
    'utf8'
  );

  console.log(
    `[catalog:build] Done in ${((Date.now() - startMs) / 1000).toFixed(1)}s: ${manifest.totalArtists} artists, ${manifest.shardCount} shards, ${(totalBytes / 1024).toFixed(1)} KB uncompressed -> ${OUTPUT_DIR}`
  );
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  buildCatalog().catch((err) => {
    console.error('[catalog:build] Failed:', err);
    process.exit(1);
  });
}
