#!/usr/bin/env node
/**
 * Syncs full 12-month amateur radio contest schedules and State QSO Parties from
 * the WA7BNM Contest Calendar:
 *   - https://www.contestcalendar.com/contestcal.php  (12-month rolling calendar)
 *   - https://www.contestcalendar.com/stateparties.php (State QSO Parties)
 *
 * Writes public/data/contest-dates.json for zero-CORS offline use in POTAcontester.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUTPUT_PATH = path.join(ROOT, 'public', 'data', 'contest-dates.json');

const CONTESTCAL_URL = 'https://www.contestcalendar.com/contestcal.php';
const STATEPARTIES_URL = 'https://www.contestcalendar.com/stateparties.php';
const USER_AGENT = 'POTAcontester-DataSync/0.2 (+https://github.com/zondance/POTAcontester)';

const CONTEST_MATCHERS = [
  { id: 'winter-field-day', patterns: [/^winter\s+field\s+day$/i, /\bwinter\s+field\s+day\b/i] },
  { id: 'arrl-field-day', patterns: [/^arrl\s+field\s+day$/i, /\barrl\s+field\s+day\b/i] },
  { id: 'wa-salmon-run', patterns: [/washington\s+state\s+salmon\s+run/i, /\bsalmon\s+run\b/i] },
  { id: 'ca-qso-party', patterns: [/california\s+qso\s+party/i] },
  { id: 'id-qso-party', patterns: [/idaho\s+qso\s+party/i] },
  { id: 'az-qso-party', patterns: [/arizona\s+qso\s+party/i] },
  { id: 'nv-qso-party', patterns: [/nevada\s+qso\s+party/i] },
];

const MONTHS = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function stripTags(html) {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function makeUtcIso(year, monthIdx, day, hh, mm) {
  // Handle "2400Z" cleanly as next day 00:00Z
  const h = Number(hh);
  const m = Number(mm);
  return new Date(Date.UTC(year, monthIdx, Number(day), h, m, 0)).toISOString();
}

/**
 * Parse WA7BNM date/time strings into { startUtc, endUtc }:
 * - "1600Z, Jan 23 to 2159Z, Jan 24"
 * - "1600Z, Sep 19 to 0700Z, Sep 20, 2026 and 1600Z-2400Z, Sep 20, 2026"
 * - "0000Z-2359Z, Dec 27"
 * - "0000Z-2400Z, Sep 20, 2026"
 */
function parseDateRange(text, defaultYear) {
  const clean = text.replace(/\s+/g, ' ').trim();

  // Extract explicit year if present
  const explicitYearMatch = clean.match(/\b(202\d)\b/);
  const baseYear = explicitYearMatch ? Number(explicitYearMatch[1]) : defaultYear;

  // Split multi-part "and" segments and take earliest start + latest end
  const segments = clean.split(/\band\b/i).map((s) => s.trim()).filter(Boolean);
  let earliestStart = null;
  let latestEnd = null;

  for (const seg of segments) {
    // Pattern A: "1600Z, Jan 23 to 2159Z, Jan 24" (with optional ", 2026")
    const multi = seg.match(
      /(\d{2})(\d{2})Z,\s*([A-Za-z]{3})\s+(\d{1,2})(?:,\s*(\d{4}))?\s+to\s+(\d{2})(\d{2})Z,\s*([A-Za-z]{3})\s+(\d{1,2})(?:,\s*(\d{4}))?/i,
    );
    if (multi) {
      const [, sh, sm, sMon, sDay, sYr, eh, em, eMon, eDay, eYr] = multi;
      const sM = MONTHS[sMon.toLowerCase()];
      const eM = MONTHS[eMon.toLowerCase()];
      if (sM !== undefined && eM !== undefined) {
        const sy = sYr ? Number(sYr) : baseYear;
        const ey = eYr ? Number(eYr) : eM < sM ? sy + 1 : sy;
        const st = makeUtcIso(sy, sM, sDay, sh, sm);
        const en = makeUtcIso(ey, eM, eDay, eh, em);
        if (!earliestStart || st < earliestStart) earliestStart = st;
        if (!latestEnd || en > latestEnd) latestEnd = en;
      }
      continue;
    }

    // Pattern B: "0000Z-2359Z, Dec 27" or "1600Z-2400Z, Sep 20, 2026"
    const single = seg.match(
      /(\d{2})(\d{2})Z\s*-\s*(\d{2})(\d{2})Z,\s*([A-Za-z]{3})\s+(\d{1,2})(?:,\s*(\d{4}))?/i,
    );
    if (single) {
      const [, sh, sm, eh, em, mon, day, yr] = single;
      const mIdx = MONTHS[mon.toLowerCase()];
      if (mIdx !== undefined) {
        const y = yr ? Number(yr) : baseYear;
        const st = makeUtcIso(y, mIdx, day, sh, sm);
        const en = makeUtcIso(y, mIdx, day, eh, em);
        if (!earliestStart || st < earliestStart) earliestStart = st;
        if (!latestEnd || en > latestEnd) latestEnd = en;
      }
    }
  }

  if (!earliestStart || !latestEnd) return null;
  return { startUtc: earliestStart, endUtc: latestEnd };
}

function matchBundledId(title) {
  for (const m of CONTEST_MATCHERS) {
    if (m.patterns.some((re) => re.test(title))) {
      return m.id;
    }
  }
  return undefined;
}

function classifyCategory(title, isStatePartyPage) {
  if (isStatePartyPage || /\bqso\s+party\b|\bsalmon\s+run\b|\b7th\s+call\s+area\b|\bnew\s+england\s+qso\b/i.test(title)) {
    return 'STATE_QSO_PARTY';
  }
  if (/field\s+day|sweepstakes|cq\s+world\s+wide|cq\s+wpx|arrl\s+dx|naqp|north\s+american\s+qso|iaru|rac\s+(winter|canada)/i.test(title)) {
    return 'MAJOR';
  }
  return 'CONTEST';
}

function parseContestCalHtml(html) {
  const events = [];
  let currentYear = new Date().getUTCFullYear();

  const trMatches = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  for (let i = 0; i < trMatches.length; i++) {
    const rowHtml = trMatches[i][1];

    // Check for month/year heading like <strong>January 2027</strong>
    const headerMatch = rowHtml.match(/<strong>\s*([A-Za-z]+)\s+(202\d)\s*<\/strong>/i);
    if (headerMatch) {
      currentYear = Number(headerMatch[2]);
      continue;
    }

    const tdMatches = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tdMatches.length < 2) continue;

    const linkMatch = tdMatches[0].match(/href="([^"]+)"/i);
    if (!linkMatch) continue;

    const title = stripTags(tdMatches[0]).replace(/^\+\s*/, '').trim();
    let dateDesc = stripTags(tdMatches[1]);

    // Handle split-session continuation rows (e.g., "... and" followed by a row whose first cell is empty)
    while (/\band$/i.test(dateDesc) && i + 1 < trMatches.length) {
      const nextTds = [...trMatches[i + 1][1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      if (nextTds.length >= 2 && stripTags(nextTds[0]) === '') {
        dateDesc = `${dateDesc} ${stripTags(nextTds[1])}`;
        i++;
      } else {
        break;
      }
    }

    if (!title || !dateDesc) continue;
    const parsed = parseDateRange(dateDesc, currentYear);
    if (!parsed) continue;

    events.push({
      title,
      link: linkMatch[1].startsWith('http')
        ? linkMatch[1]
        : `https://www.contestcalendar.com/${linkMatch[1]}`,
      description: dateDesc,
      startUtc: parsed.startUtc,
      endUtc: parsed.endUtc,
      category: classifyCategory(title, false),
      matchedContestId: matchBundledId(title),
    });
  }
  return events;
}

function parseStatePartiesHtml(html) {
  const events = [];
  const defaultYear = new Date().getUTCFullYear();
  const trMatches = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];

  for (let i = 0; i < trMatches.length; i++) {
    const rowHtml = trMatches[i][1];
    const tdMatches = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
    if (tdMatches.length < 3) continue;

    const linkMatch = tdMatches[1].match(/href="([^"]+)"/i);
    if (!linkMatch) continue;

    const stateLabel = stripTags(tdMatches[0]);
    const title = stripTags(tdMatches[1]).replace(/^\+\s*/, '').trim();
    let dateDesc = stripTags(tdMatches[2]);

    while (/\band$/i.test(dateDesc) && i + 1 < trMatches.length) {
      const nextTds = [...trMatches[i + 1][1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => m[1]);
      if (nextTds.length >= 3 && stripTags(nextTds[1]) === '') {
        dateDesc = `${dateDesc} ${stripTags(nextTds[2])}`;
        i++;
      } else {
        break;
      }
    }

    if (!title || !dateDesc) continue;
    const parsed = parseDateRange(dateDesc, defaultYear);
    if (!parsed) continue;

    events.push({
      title,
      state: stateLabel || undefined,
      link: linkMatch[1].startsWith('http')
        ? linkMatch[1]
        : `https://www.contestcalendar.com/${linkMatch[1]}`,
      description: dateDesc,
      startUtc: parsed.startUtc,
      endUtc: parsed.endUtc,
      category: 'STATE_QSO_PARTY',
      matchedContestId: matchBundledId(title),
    });
  }
  return events;
}

async function main() {
  console.log(`Fetching WA7BNM 12-Month Calendar & State QSO Parties...`);
  const [calRes, sqpRes] = await Promise.all([
    fetch(CONTESTCAL_URL, { headers: { 'User-Agent': USER_AGENT } }),
    fetch(STATEPARTIES_URL, { headers: { 'User-Agent': USER_AGENT } }),
  ]);

  if (!calRes.ok) throw new Error(`HTTP ${calRes.status} fetching ${CONTESTCAL_URL}`);
  if (!sqpRes.ok) throw new Error(`HTTP ${sqpRes.status} fetching ${STATEPARTIES_URL}`);

  const [calHtml, sqpHtml] = await Promise.all([calRes.text(), sqpRes.text()]);

  const calEvents = parseContestCalHtml(calHtml);
  const sqpEvents = parseStatePartiesHtml(sqpHtml);

  // Merge and deduplicate by title + startUtc (preferring State QSO Party metadata when present)
  const dedupMap = new Map();
  for (const ev of [...calEvents, ...sqpEvents]) {
    const key = `${ev.title.toLowerCase()}|${ev.startUtc.slice(0, 10)}`;
    const existing = dedupMap.get(key);
    if (!existing || (ev.category === 'STATE_QSO_PARTY' && existing.category !== 'STATE_QSO_PARTY')) {
      dedupMap.set(key, ev);
    }
  }

  const nowMs = Date.now();
  // Keep events that haven't ended more than 2 days ago, sorted chronologically
  const upcomingFeed = Array.from(dedupMap.values())
    .filter((ev) => Date.parse(ev.endUtc) >= nowMs - 2 * 24 * 60 * 60 * 1000)
    .sort((a, b) => a.startUtc.localeCompare(b.startUtc));

  // Build nearest upcoming override for each matched bundled contest ID
  const matchedOverrides = {};
  for (const ev of upcomingFeed) {
    if (ev.matchedContestId && !matchedOverrides[ev.matchedContestId]) {
      matchedOverrides[ev.matchedContestId] = {
        title: ev.title,
        link: ev.link,
        description: ev.description,
        startUtc: ev.startUtc,
        endUtc: ev.endUtc,
      };
    }
  }

  const payload = {
    schemaVersion: 2,
    generatedAtUtc: new Date().toISOString(),
    source: `${CONTESTCAL_URL} + ${STATEPARTIES_URL}`,
    matchedOverrides,
    upcomingCount: upcomingFeed.length,
    upcomingFeed,
  };

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
  await fs.writeFile(OUTPUT_PATH, JSON.stringify(payload, null, 2), 'utf8');

  console.log(
    `Wrote ${upcomingFeed.length} upcoming 12-month contests (${Object.keys(matchedOverrides).length} direct bundled overrides: ${Object.keys(matchedOverrides).join(', ')}) to ${OUTPUT_PATH}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
