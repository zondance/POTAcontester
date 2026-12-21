#!/usr/bin/env node
/**
 * Downloads the official nightly POTA parks catalog from https://pota.app/all_parks_ext.csv
 * and emits a compact, zero-CORS static JSON bundle at public/data/pota-parks.json
 * (US & CA active parks by default, or pass --all for every active park worldwide).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'public', 'data', 'pota-parks.json');
const POTA_CSV_URL = 'https://pota.app/all_parks_ext.csv';

const includeAll = process.argv.includes('--all');
const ALLOWED_PROGRAMS = new Set(['US', 'CA', 'K', 'VE']);

function parseCsvLine(line) {
  const out = [];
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

async function main() {
  console.log(`Fetching ${POTA_CSV_URL}...`);
  const res = await fetch(POTA_CSV_URL, {
    headers: { 'User-Agent': 'POTAcontester-DataSync/0.1 (+https://github.com/zondance/POTAcontester)' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${POTA_CSV_URL}`);
  }
  const csvText = await res.text();
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    throw new Error('Unexpected empty CSV from pota.app');
  }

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
    throw new Error(`Unexpected CSV headers: ${headers.join(', ')}`);
  }

  const rows = [];
  let totalActiveGlobal = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const ref = (cols[idx.ref] ?? '').trim().toUpperCase();
    if (!ref) continue;

    const activeRaw = idx.active !== -1 ? (cols[idx.active] ?? '1').trim() : '1';
    if (activeRaw !== '1' && activeRaw.toLowerCase() !== 'true') continue;
    totalActiveGlobal++;

    const program = ref.split('-')[0];
    if (!includeAll && !ALLOWED_PROGRAMS.has(program)) continue;

    const name = (cols[idx.name] ?? '').trim();
    const loc = idx.loc !== -1 ? (cols[idx.loc] ?? '').trim().toUpperCase() : '';
    const grid = idx.grid !== -1 ? (cols[idx.grid] ?? '').trim() : '';
    const latNum = idx.lat !== -1 ? Number(cols[idx.lat]) : NaN;
    const lonNum = idx.lon !== -1 ? Number(cols[idx.lon]) : NaN;
    const lat = Number.isFinite(latNum) ? Math.round(latNum * 10000) / 10000 : null;
    const lon = Number.isFinite(lonNum) ? Math.round(lonNum * 10000) / 10000 : null;

    rows.push([ref, name, loc, grid, lat, lon]);
  }

  const payload = {
    schemaVersion: 1,
    generatedAtUtc: new Date().toISOString(),
    source: POTA_CSV_URL,
    scope: includeAll ? 'GLOBAL' : 'US_CA',
    totalActiveGlobal,
    count: rows.length,
    cols: ['ref', 'name', 'loc', 'grid', 'lat', 'lon'],
    rows,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload), 'utf8');

  const stat = await fs.stat(OUTPUT_PATH);
  console.log(
    `Wrote ${rows.length} parks (of ${totalActiveGlobal} active global) to ${OUTPUT_PATH} (${(stat.size / 1024).toFixed(1)} KB)`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
