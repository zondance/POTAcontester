import { db } from '../db/database';
import { gridToGridBearingDistance } from '../engine/maidenhead';
import type { PotaParkRecord } from '../types/models';

export interface CompactParksBundle {
  schemaVersion: 1;
  generatedAtUtc: string;
  source: string;
  scope: string;
  totalActiveGlobal: number;
  count: number;
  cols: string[];
  rows: Array<[string, string, string, string, number | null, number | null]>;
}

export interface ParksCatalogMeta {
  count: number;
  lastSyncedUtc: string | null;
  source: string | null;
  scope: string | null;
}

export interface EnrichedParkLookup extends PotaParkRecord {
  bearingDeg?: number;
  distanceKm?: number;
  distanceMi?: number;
  suggestedExchange?: string;
}

/**
 * Extract 2-letter US state or CA province codes from a POTA locationDesc string.
 * Examples:
 * - "US-WA" -> ["WA"]
 * - "US-OR,US-WA" -> ["OR", "WA"]
 * - "CA-BC" -> ["BC"]
 * - "GB-ENG" -> ["ENG"]
 */
export function extractSubdivisionsFromLocation(locationDesc: string): string[] {
  if (!locationDesc) return [];
  const parts = locationDesc
    .toUpperCase()
    .split(/[,\s;]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const codes: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const seg = part.includes('-') ? part.split('-').slice(1).join('-') : part;
    if (seg && !seen.has(seg)) {
      seen.add(seg);
      codes.push(seg);
    }
  }
  return codes;
}

export function buildParkRecord(
  ref: string,
  name: string,
  locationDesc: string,
  grid?: string,
  lat?: number | null,
  lon?: number | null,
): PotaParkRecord {
  const cleanRef = ref.trim().toUpperCase();
  const cleanLoc = locationDesc.trim().toUpperCase();
  const states = extractSubdivisionsFromLocation(cleanLoc);
  return {
    ref: cleanRef,
    name: name.trim(),
    locationDesc: cleanLoc,
    states,
    isMultiState: states.length > 1,
    program: cleanRef.split('-')[0] ?? '',
    grid: grid?.trim() || undefined,
    lat: lat ?? null,
    lon: lon ?? null,
  };
}

/** Parse a single RFC-4180 CSV line (handles quoted commas & escaped quotes). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

/**
 * Parse official POTA `all_parks_ext.csv` text into PotaParkRecord[].
 */
export function parsePotaParksCsv(csvText: string): PotaParkRecord[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
  const idx = {
    ref: headers.indexOf('reference'),
    name: headers.indexOf('name'),
    active: headers.indexOf('active'),
    loc: headers.indexOf('locationdesc') !== -1 ? headers.indexOf('locationdesc') : headers.indexOf('location'),
    lat: headers.indexOf('latitude'),
    lon: headers.indexOf('longitude'),
    grid: headers.indexOf('grid'),
  };

  if (idx.ref === -1 || idx.name === -1) {
    throw new Error(`Invalid POTA CSV headers: expected "reference" and "name"`);
  }

  const records: PotaParkRecord[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const ref = (cols[idx.ref] ?? '').trim().toUpperCase();
    if (!ref) continue;

    const activeRaw = idx.active !== -1 ? (cols[idx.active] ?? '1').trim() : '1';
    if (activeRaw !== '1' && activeRaw.toLowerCase() !== 'true') continue;

    const name = (cols[idx.name] ?? '').trim();
    const loc = idx.loc !== -1 ? (cols[idx.loc] ?? '').trim() : '';
    const grid = idx.grid !== -1 ? (cols[idx.grid] ?? '').trim() : '';
    const latNum = idx.lat !== -1 ? Number(cols[idx.lat]) : NaN;
    const lonNum = idx.lon !== -1 ? Number(cols[idx.lon]) : NaN;

    records.push(
      buildParkRecord(
        ref,
        name,
        loc,
        grid,
        Number.isFinite(latNum) ? latNum : null,
        Number.isFinite(lonNum) ? lonNum : null,
      ),
    );
  }
  return records;
}

/** Convert compact static JSON rows into PotaParkRecord[]. */
export function parseCompactParksBundle(bundle: CompactParksBundle): PotaParkRecord[] {
  return bundle.rows.map(([ref, name, loc, grid, lat, lon]) =>
    buildParkRecord(ref, name, loc, grid, lat, lon),
  );
}

/**
 * Bulk-upsert park records into IndexedDB in smooth chunks.
 */
export async function storeParksCatalog(
  records: PotaParkRecord[],
  meta: { source: string; scope: string; generatedAtUtc?: string },
): Promise<ParksCatalogMeta> {
  const CHUNK_SIZE = 2500;
  for (let i = 0; i < records.length; i += CHUNK_SIZE) {
    await db.parks.bulkPut(records.slice(i, i + CHUNK_SIZE));
  }
  const totalCount = await db.parks.count();
  const catalogMeta: ParksCatalogMeta = {
    count: totalCount,
    lastSyncedUtc: meta.generatedAtUtc ?? new Date().toISOString(),
    source: meta.source,
    scope: meta.scope,
  };
  await db.settings.put({ key: 'parksCatalogMeta', value: catalogMeta });
  return catalogMeta;
}

export async function getParksCatalogMeta(): Promise<ParksCatalogMeta> {
  const saved = await db.settings.get('parksCatalogMeta');
  if (saved && saved.value && typeof saved.value === 'object') {
    const count = await db.parks.count();
    return { ...(saved.value as ParksCatalogMeta), count };
  }
  const count = await db.parks.count();
  return { count, lastSyncedUtc: null, source: null, scope: null };
}

/**
 * Sync the offline IndexedDB parks table from the app's bundled/repo-hosted
 * `/data/pota-parks.json` (zero CORS!).
 */
export async function syncParksFromBundledJson(force = false): Promise<ParksCatalogMeta> {
  const existing = await getParksCatalogMeta();
  if (!force && existing.count > 0) {
    return existing;
  }
  const res = await fetch('/data/pota-parks.json', { cache: force ? 'no-cache' : 'default' });
  if (!res.ok) {
    throw new Error(`Could not load /data/pota-parks.json (HTTP ${res.status})`);
  }
  const bundle = (await res.json()) as CompactParksBundle;
  const records = parseCompactParksBundle(bundle);
  return storeParksCatalog(records, {
    source: bundle.source,
    scope: bundle.scope,
    generatedAtUtc: bundle.generatedAtUtc,
  });
}

/**
 * Import a user-supplied `all_parks_ext.csv` file completely offline into IndexedDB.
 */
export async function importParksFromCsvText(csvText: string): Promise<ParksCatalogMeta> {
  const records = parsePotaParksCsv(csvText);
  if (records.length === 0) {
    throw new Error('No active parks found in CSV file.');
  }
  return storeParksCatalog(records, {
    source: 'Manual CSV Import (all_parks_ext.csv)',
    scope: 'CUSTOM_CSV',
  });
}

/**
 * Instant offline lookup of a single park ref from IndexedDB, enriched with
 * bearing/distance from operator's `myGrid` and suggested single-state exchange.
 */
export async function lookupParkOffline(
  rawRef: string,
  myGrid?: string,
): Promise<EnrichedParkLookup | null> {
  const ref = rawRef.trim().toUpperCase();
  if (!ref) return null;

  const park = await db.parks.get(ref);
  if (!park) return null;

  const geo = park.grid && myGrid ? gridToGridBearingDistance(myGrid, park.grid) : null;
  const suggestedExchange =
    !park.isMultiState && park.states.length === 1 && (park.program === 'US' || park.program === 'CA' || park.program === 'K' || park.program === 'VE')
      ? park.states[0]
      : undefined;

  return {
    ...park,
    bearingDeg: geo?.bearingDeg,
    distanceKm: geo?.distanceKm,
    distanceMi: geo?.distanceMi,
    suggestedExchange,
  };
}

/**
 * Lookup multiple P2P park refs simultaneously from IndexedDB.
 */
export async function lookupParksOffline(
  refs: string[],
  myGrid?: string,
): Promise<EnrichedParkLookup[]> {
  if (refs.length === 0) return [];
  const results = await Promise.all(refs.map((r) => lookupParkOffline(r, myGrid)));
  return results.filter((r): r is EnrichedParkLookup => r !== null);
}
