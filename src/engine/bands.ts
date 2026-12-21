import type { AdifMode, Band, ContestModeGroup } from '../types/models';

export interface BandSpec {
  band: Band;
  minKhz: number;
  maxKhz: number;
  defaultCwKhz: number;
  defaultSsbKhz: number;
  defaultDigKhz: number;
  defaultFmKhz: number;
}

export const BAND_SPECS: BandSpec[] = [
  { band: '160m', minKhz: 1800, maxKhz: 2000, defaultCwKhz: 1825, defaultSsbKhz: 1925, defaultDigKhz: 1840, defaultFmKhz: 1925 },
  { band: '80m', minKhz: 3500, maxKhz: 4000, defaultCwKhz: 3545, defaultSsbKhz: 3860, defaultDigKhz: 3573, defaultFmKhz: 3860 },
  { band: '60m', minKhz: 5330, maxKhz: 5407, defaultCwKhz: 5332, defaultSsbKhz: 5357, defaultDigKhz: 5357, defaultFmKhz: 5357 },
  { band: '40m', minKhz: 7000, maxKhz: 7300, defaultCwKhz: 7045, defaultSsbKhz: 7245, defaultDigKhz: 7074, defaultFmKhz: 7245 },
  { band: '30m', minKhz: 10100, maxKhz: 10150, defaultCwKhz: 10115, defaultSsbKhz: 10115, defaultDigKhz: 10136, defaultFmKhz: 10115 },
  { band: '20m', minKhz: 14000, maxKhz: 14350, defaultCwKhz: 14045, defaultSsbKhz: 14255, defaultDigKhz: 14074, defaultFmKhz: 14255 },
  { band: '17m', minKhz: 18068, maxKhz: 18168, defaultCwKhz: 18080, defaultSsbKhz: 18130, defaultDigKhz: 18100, defaultFmKhz: 18130 },
  { band: '15m', minKhz: 21000, maxKhz: 21450, defaultCwKhz: 21045, defaultSsbKhz: 21325, defaultDigKhz: 21074, defaultFmKhz: 21325 },
  { band: '12m', minKhz: 24890, maxKhz: 24990, defaultCwKhz: 24905, defaultSsbKhz: 24950, defaultDigKhz: 24915, defaultFmKhz: 24950 },
  { band: '10m', minKhz: 28000, maxKhz: 29700, defaultCwKhz: 28045, defaultSsbKhz: 28425, defaultDigKhz: 28074, defaultFmKhz: 29600 },
  { band: '6m', minKhz: 50000, maxKhz: 54000, defaultCwKhz: 50095, defaultSsbKhz: 50125, defaultDigKhz: 50313, defaultFmKhz: 52525 },
  { band: '2m', minKhz: 144000, maxKhz: 148000, defaultCwKhz: 144100, defaultSsbKhz: 144200, defaultDigKhz: 144174, defaultFmKhz: 146520 },
];

export const ALL_BANDS: Band[] = BAND_SPECS.map((b) => b.band);
export const PRIMARY_MODES: AdifMode[] = ['SSB', 'CW', 'FT8', 'FT4', 'RTTY', 'FM', 'DATA'];

export function freqKhzToBand(freqKhz: number): Band | null {
  for (const spec of BAND_SPECS) {
    if (freqKhz >= spec.minKhz && freqKhz <= spec.maxKhz) {
      return spec.band;
    }
  }
  return null;
}

export function defaultFreqForBandAndMode(band: Band, mode: AdifMode): number {
  const spec = BAND_SPECS.find((b) => b.band === band) ?? BAND_SPECS[5];
  if (mode === 'CW') return spec.defaultCwKhz;
  if (mode === 'FM') return spec.defaultFmKhz;
  if (mode === 'SSB' || mode === 'AM') return spec.defaultSsbKhz;
  return spec.defaultDigKhz;
}

export function defaultRstForMode(mode: AdifMode): string {
  return mode === 'SSB' || mode === 'FM' || mode === 'AM' ? '59' : '599';
}

export function defaultSubmodeForFreqAndMode(freqKhz: number, mode: AdifMode): string | undefined {
  if (mode === 'SSB') {
    return freqKhz < 10000 ? 'LSB' : 'USB';
  }
  if (mode === 'FT4') return 'FT4';
  return undefined;
}

export function mapModeToContestGroup(
  mode: AdifMode,
  mapping?: Record<AdifMode, ContestModeGroup>,
): ContestModeGroup {
  if (mapping && mapping[mode]) return mapping[mode];
  if (mode === 'CW') return 'CW';
  if (mode === 'SSB' || mode === 'FM' || mode === 'AM') return 'PH';
  return 'DIG';
}

/**
 * Normalize user frequency input:
 * - "14.255" (MHz) -> 14255
 * - "14255" (kHz)  -> 14255
 */
export function parseFrequencyInputToKhz(raw: string): number | null {
  const cleaned = raw.trim().replace(/[^0-9.]/g, '');
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (num < 1000) {
    return Math.round(num * 1000 * 10) / 10;
  }
  return Math.round(num * 10) / 10;
}

/** POTA park ref regex: e.g. US-0001, K-1234, CA-0123, VE-12345, GB-0001 */
const PARK_REF_REGEX = /^[A-Z]{1,2}-\d{4,5}$/;

export function isValidParkRef(ref: string): boolean {
  return PARK_REF_REGEX.test(ref.trim().toUpperCase());
}

/**
 * Parse a comma, space, semicolon, or slash separated list of POTA park references.
 * Preserves order and removes duplicates.
 */
export function parseParkList(raw: string): { valid: string[]; invalid: string[] } {
  const tokens = raw
    .toUpperCase()
    .split(/[\s,;/+]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    if (isValidParkRef(token)) {
      if (!seen.has(token)) {
        seen.add(token);
        valid.push(token);
      }
    } else {
      invalid.push(token);
    }
  }
  return { valid, invalid };
}

export function formatUtcDateYYYYMMDD(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

export function formatUtcTimeHHMMSS(date: Date): string {
  const h = String(date.getUTCHours()).padStart(2, '0');
  const m = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return `${h}${m}${s}`;
}

export function formatUtcDateDashed(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatUtcClock(date: Date): { dateStr: string; timeStr: string } {
  const dateStr = formatUtcDateDashed(date);
  const h = String(date.getUTCHours()).padStart(2, '0');
  const m = String(date.getUTCMinutes()).padStart(2, '0');
  const s = String(date.getUTCSeconds()).padStart(2, '0');
  return { dateStr, timeStr: `${h}:${m}:${s}` };
}

export function formatCountdown(ms: number): string {
  if (ms <= 0) return '00:00:00';
  const totalSec = Math.floor(ms / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const hms = `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return days > 0 ? `${days}d ${hms}` : hms;
}
