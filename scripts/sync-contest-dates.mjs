#!/usr/bin/env node
/**
 * Syncs upcoming amateur radio contest schedules from the WA7BNM Contest Calendar RSS feed
 * (https://www.contestcalendar.com/calendar.rss) into public/data/contest-dates.json.
 *
 * The app merges any matched contest dates over its built-in offline recurrence engine.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'public', 'data', 'contest-dates.json');
const RSS_URL = 'https://www.contestcalendar.com/calendar.rss';

const CONTEST_MATCHERS = [
  { id: 'wa-salmon-run', patterns: [/washington\s+state\s+salmon\s+run/i, /salmon\s+run/i] },
  { id: 'ca-qso-party', patterns: [/california\s+qso\s+party/i] },
  { id: 'id-qso-party', patterns: [/idaho\s+qso\s+party/i] },
  { id: 'az-qso-party', patterns: [/arizona\s+qso\s+party/i] },
  { id: 'nv-qso-party', patterns: [/nevada\s+qso\s+party/i] },
  { id: '7qp', patterns: [/7th\s+call\s+area\s+qso\s+party/i, /\b7qp\b/i] },
];

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

function decodeXml(str) {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

/**
 * Parse WA7BNM description strings such as:
 * "1600Z, Sep 19 to 2359Z, Sep 20" or "1500Z, Oct 10 to 0500Z, Oct 11"
 */
function parseWa7bnmWindow(desc, referenceYear) {
  const m = desc.match(
    /(\d{2})(\d{2})Z,\s+([A-Za-z]{3})\s+(\d{1,2})\s+to\s+(\d{2})(\d{2})Z,\s+([A-Za-z]{3})\s+(\d{1,2})/i,
  );
  if (!m) return null;
  const [, sh, sm, sMon, sDay, eh, em, eMon, eDay] = m;
  const sMonthIdx = MONTHS[sMon.toLowerCase()];
  const eMonthIdx = MONTHS[eMon.toLowerCase()];
  if (sMonthIdx === undefined || eMonthIdx === undefined) return null;

  const startYear = referenceYear;
  const endYear = eMonthIdx < sMonthIdx ? referenceYear + 1 : referenceYear;

  const startUtc = new Date(
    Date.UTC(startYear, sMonthIdx, Number(sDay), Number(sh), Number(sm), 0),
  ).toISOString();
  const endUtc = new Date(
    Date.UTC(endYear, eMonthIdx, Number(eDay), Number(eh), Number(em), 0),
  ).toISOString();

  return { startUtc, endUtc };
}

async function main() {
  console.log(`Fetching ${RSS_URL}...`);
  const res = await fetch(RSS_URL, {
    headers: { 'User-Agent': 'POTAcontester-DataSync/0.1 (+https://github.com/zondance/POTAcontester)' },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${RSS_URL}`);
  }
  const xml = await res.text();
  const itemMatches = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];

  const nowYear = new Date().getUTCFullYear();
  const upcomingFeed = [];
  const matchedOverrides = {};

  for (const match of itemMatches) {
    const block = match[1];
    const title = decodeXml(block.match(/<title>([\s\S]*?)<\/title>/i)?.[1] ?? '');
    const link = decodeXml(block.match(/<link>([\s\S]*?)<\/link>/i)?.[1] ?? '');
    const description = decodeXml(block.match(/<description>([\s\S]*?)<\/description>/i)?.[1] ?? '');
    if (!title) continue;

    const parsedWindow = parseWa7bnmWindow(description, nowYear);
    upcomingFeed.push({
      title,
      link,
      description,
      ...(parsedWindow ?? {}),
    });

    for (const matcher of CONTEST_MATCHERS) {
      if (matcher.patterns.some((re) => re.test(title)) && parsedWindow) {
        matchedOverrides[matcher.id] = {
          title,
          link,
          description,
          ...parsedWindow,
        };
      }
    }
  }

  const payload = {
    schemaVersion: 1,
    generatedAtUtc: new Date().toISOString(),
    source: RSS_URL,
    matchedOverrides,
    upcomingCount: upcomingFeed.length,
    upcomingFeed: upcomingFeed.slice(0, 80),
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log(
    `Wrote ${upcomingFeed.length} upcoming contests (${Object.keys(matchedOverrides).length} direct overrides) to ${OUTPUT_PATH}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
