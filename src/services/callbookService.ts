import { dexieLogRepository } from '../db/repository';
import { gridToGridBearingDistance } from '../engine/maidenhead';
import type { CallbookCacheEntry } from '../types/models';

export interface EnrichedCallbookResult extends CallbookCacheEntry {
  bearingDeg?: number;
  distanceKm?: number;
  distanceMi?: number;
}

/**
 * Local built-in sample callbook for immediate offline lookup demos & PNW contest stations.
 */
const BUILTIN_SAMPLE_CALLBOOK: Record<string, Omit<CallbookCacheEntry, 'callsign' | 'fetchedAtUtc' | 'source'>> = {
  N7URH: { name: 'ZoneDancer (N7URH)', grid: 'CN87tq', state: 'WA', county: 'KING', country: 'United States' },
  W7DX: { name: 'Western WA DX Club (Bonus)', grid: 'CN87uq', state: 'WA', county: 'KING', country: 'United States' },
  K7ABC: { name: 'Alex Mercer', grid: 'CN87vx', state: 'WA', county: 'SNO', country: 'United States' },
  W7AW: { name: 'West Seattle ARC', grid: 'CN87tn', state: 'WA', county: 'KING', country: 'United States' },
  N7EPD: { name: 'Eric Peterson', grid: 'CN87sp', state: 'WA', county: 'PIE', country: 'United States' },
  K7RL: { name: 'Mitch Mason', grid: 'CN88cc', state: 'WA', county: 'SKAG', country: 'United States' },
  W7VO: { name: 'Mike Ritz', grid: 'CN85oo', state: 'OR', country: 'United States' },
  K7RAT: { name: 'Tree Tyree', grid: 'CN85nl', state: 'OR', country: 'United States' },
  VE7SAR: { name: 'Surrey ARC', grid: 'CN89pd', state: 'BC', country: 'Canada' },
  VA7ST: { name: 'Bud Trench', grid: 'DO00gg', state: 'BC', country: 'Canada' },
  K6XX: { name: 'Bob Wolbert', grid: 'CM87xj', state: 'CA', country: 'United States' },
  N6TV: { name: 'Bob Wilson', grid: 'CM97ag', state: 'CA', country: 'United States' },
  W1AW: { name: 'ARRL HQ Maxim Memorial', grid: 'FN31pr', state: 'CT', country: 'United States' },
  K0RF: { name: 'Chuck Cullian', grid: 'DN70la', state: 'CO', country: 'United States' },
  K5TR: { name: 'George Fremin', grid: 'EM00kg', state: 'TX', country: 'United States' },
  W4SVO: { name: 'Sam Vance', grid: 'EL96wv', state: 'FL', country: 'United States' },
  JA1YVT: { name: 'Tokyo Contest Club', grid: 'PM95vq', country: 'Japan' },
  G3PJT: { name: 'Bob Whelan', grid: 'IO91vl', country: 'England' },
  KL7RA: { name: 'Alaska Contest Club', grid: 'BP51ip', state: 'AK', country: 'United States' },
};

/**
 * Offline callsign prefix heuristic when a station is not in local cache or remote callbook.
 */
function inferCallsignHint(callsign: string): Omit<CallbookCacheEntry, 'callsign' | 'fetchedAtUtc' | 'source'> | null {
  const c = callsign.toUpperCase().replace(/\/.*$/, '');
  if (/^(VE7|VA7)/.test(c)) return { country: 'Canada', state: 'BC', grid: 'CN89' };
  if (/^(VE6|VA6)/.test(c)) return { country: 'Canada', state: 'AB', grid: 'DO31' };
  if (/^(VE3|VA3)/.test(c)) return { country: 'Canada', state: 'ON', grid: 'FN03' };
  if (/^(VE2|VA2)/.test(c)) return { country: 'Canada', state: 'QC', grid: 'FN35' };
  if (/^(KL7|AL7|NL7|WL7)/.test(c)) return { country: 'United States', state: 'AK', grid: 'BP51' };
  if (/^(KH6|AH6|NH6|WH6)/.test(c)) return { country: 'United States', state: 'HI', grid: 'BL11' };
  if (/^(JA|JE|JF|JG|JH|JI|JJ|JK|JL|JM|JN|JO|JP|JQ|JR)/.test(c)) return { country: 'Japan', grid: 'PM95' };
  if (/^(G|M|2E)\d/.test(c)) return { country: 'England', grid: 'IO91' };
  if (/^(DL|DA|DB|DC|DD|DF|DG|DH|DJ|DK)/.test(c)) return { country: 'Germany', grid: 'JO51' };
  if (/^(VK)/.test(c)) return { country: 'Australia', grid: 'QF56' };
  if (/^(ZL)/.test(c)) return { country: 'New Zealand', grid: 'RE78' };

  const usMatch = c.match(/^(?:K|N|W|AA|AB|AC|AD|AE|AF|AG|AI|AJ|AK|AL|KA|KB|KC|KD|KE|KF|KG|KI|KJ|KK|KM|KN|KO|KP|KQ|KR|KS|KT|KU|KV|KW|KX|KY|KZ|NA|NB|NC|ND|NE|NF|NG|NI|NJ|NK|NM|NN|NO|NP|NQ|NR|NS|NT|NU|NV|NW|NX|NY|NZ|WA|WB|WC|WD|WE|WF|WG|WI|WJ|WK|WM|WN|WO|WP|WQ|WR|WS|WT|WU|WV|WW|WX|WY|WZ)(\d)[A-Z]+$/);
  if (usMatch) {
    const area = usMatch[1];
    const areaGrids: Record<string, string> = {
      '0': 'EN11',
      '1': 'FN42',
      '2': 'FN21',
      '3': 'FM19',
      '4': 'EM73',
      '5': 'EM12',
      '6': 'CM97',
      '7': 'DN15',
      '8': 'EN81',
      '9': 'EN52',
    };
    return {
      country: `United States (Area ${area})`,
      grid: areaGrids[area],
    };
  }
  return null;
}

export interface LookupOptions {
  enableOnlineHamDb?: boolean;
}

export async function lookupCallsign(
  rawCallsign: string,
  myGrid: string,
  options: LookupOptions = {},
): Promise<EnrichedCallbookResult | null> {
  const clean = rawCallsign.trim().toUpperCase();
  if (clean.length < 3) return null;

  const baseCall = clean.replace(/\/(P|M|MM|AM|QRP|\d)$/i, '');

  const attachGeo = (entry: CallbookCacheEntry): EnrichedCallbookResult => {
    const geo = entry.grid && myGrid ? gridToGridBearingDistance(myGrid, entry.grid) : null;
    return {
      ...entry,
      bearingDeg: geo?.bearingDeg,
      distanceKm: geo?.distanceKm,
      distanceMi: geo?.distanceMi,
    };
  };

  // 1. Check IndexedDB local callbook cache
  try {
    const cached = await dexieLogRepository.getCallbookEntry(baseCall);
    if (cached) return attachGeo(cached);
  } catch {
    // Ignore DB lookup errors in non-browser test environments
  }

  // 2. Check built-in offline sample callbook
  const builtIn = BUILTIN_SAMPLE_CALLBOOK[baseCall];
  if (builtIn) {
    const entry: CallbookCacheEntry = {
      callsign: baseCall,
      ...builtIn,
      source: 'MOCK',
      fetchedAtUtc: new Date().toISOString(),
    };
    return attachGeo(entry);
  }

  // 3. Optional online HamDB lookup (graceful offline fallback)
  if (options.enableOnlineHamDb && typeof fetch === 'function') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`https://api.hamdb.org/v1/${encodeURIComponent(baseCall)}/json/POTAcontester`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          hamdb?: {
            messages?: { status?: string };
            callsign?: {
              fname?: string;
              name?: string;
              grid?: string;
              state?: string;
              country?: string;
            };
          };
        };
        if (data.hamdb?.messages?.status === 'OK' && data.hamdb.callsign) {
          const cs = data.hamdb.callsign;
          const fullName = [cs.fname, cs.name].filter(Boolean).join(' ').trim();
          const entry: CallbookCacheEntry = {
            callsign: baseCall,
            name: fullName || undefined,
            grid: cs.grid || undefined,
            state: cs.state || undefined,
            country: cs.country || undefined,
            source: 'HAMDB',
            fetchedAtUtc: new Date().toISOString(),
          };
          try {
            await dexieLogRepository.putCallbookEntry(entry);
          } catch {
            // ignore
          }
          return attachGeo(entry);
        }
      }
    } catch {
      // Offline or aborted — fall through to prefix heuristic
    }
  }

  // 4. Offline prefix heuristic fallback
  const hint = inferCallsignHint(baseCall);
  if (!hint) return null;
  return attachGeo({
    callsign: baseCall,
    ...hint,
    source: 'LOCAL',
    fetchedAtUtc: new Date().toISOString(),
  });
}
