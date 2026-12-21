import { describe, expect, it } from 'vitest';
import waSalmonRunRaw from '../../data/contests/wa-salmon-run.json';
import { bundleAdifFilesToZip, generatePotaAdifFiles } from '../adifExporter';
import { generateCabrillo } from '../cabrilloExporter';
import {
  computeContestSummary,
  evaluateContestWindow,
  findPossibleDupes,
  parseContestExchange,
} from '../contestEngine';
import { gridToGridBearingDistance } from '../maidenhead';
import { computePotaStats } from '../potaEngine';
import type { ActivationSession, ContestDefinition, QsoRecord } from '../../types/models';

const contest = waSalmonRunRaw as ContestDefinition;

const baseSession: ActivationSession = {
  id: 'sess-1',
  name: 'Test WA Salmon Run',
  createdAtUtc: '2026-09-19T16:00:00.000Z',
  updatedAtUtc: '2026-09-19T16:00:00.000Z',
  stationCallsign: 'N7URH',
  operatorCallsign: 'N7URH',
  myGrid: 'CN87tq',
  myState: 'WA',
  myCountyExchanges: ['KING'],
  activeMyParks: [
    { ref: 'US-0001', name: 'Mount Rainier NP' },
    { ref: 'US-0002', name: 'Olympic NP' },
  ],
  contestId: contest.id,
  operatorLocationType: 'IN_STATE',
  rolloverOverride: 'AUTO',
  cabrilloMeta: {
    categoryOperator: 'SINGLE-OP',
    categoryAssisted: 'NON-ASSISTED',
    categoryBand: 'ALL',
    categoryPower: 'LOW',
    categoryMode: 'MIXED',
    categoryStation: 'PORTABLE',
  },
};

function makeQso(overrides: Partial<QsoRecord> & { id: string; seq: number; callsign: string }): QsoRecord {
  const ts = overrides.timestampUtc ?? '2026-09-19T18:00:00.000Z';
  const datePart = ts.slice(0, 10).replace(/-/g, '');
  const timePart = ts.slice(11, 19).replace(/:/g, '');
  return {
    sessionId: baseSession.id,
    timestampUtc: ts,
    qsoDateUtc: datePart,
    timeOnUtc: timePart,
    freqKhz: 14255.0,
    band: '20m',
    mode: 'SSB',
    submode: 'USB',
    contestModeGroup: 'PH',
    rstSent: '59',
    rstRcvd: '59',
    sentExchanges: ['KING'],
    exchangeRaw: 'SNO',
    contestExchanges: ['SNO'],
    logMode: 'CONTEST_POTA',
    contestEligible: true,
    myParks: ['US-0001', 'US-0002'],
    theirParks: [],
    isP2P: false,
    createdAtUtc: ts,
    updatedAtUtc: ts,
    deletedAtUtc: null,
    ...overrides,
  };
}

describe('Contest Window & Automatic Rollover', () => {
  it('transitions cleanly from PRE_CONTEST -> ACTIVE -> BREAK -> ENDED', () => {
    const pre = evaluateContestWindow(contest, Date.parse('2026-09-19T15:59:59Z'), 'AUTO');
    expect(pre.phase).toBe('PRE_CONTEST');
    expect(pre.effectiveLogMode).toBe('POTA_ONLY');
    expect(pre.contestEligible).toBe(false);

    const active = evaluateContestWindow(contest, Date.parse('2026-09-19T16:00:00Z'), 'AUTO');
    expect(active.phase).toBe('ACTIVE');
    expect(active.effectiveLogMode).toBe('CONTEST_POTA');
    expect(active.contestEligible).toBe(true);

    const brk = evaluateContestWindow(contest, Date.parse('2026-09-20T08:00:00Z'), 'AUTO');
    expect(brk.phase).toBe('BREAK');
    expect(brk.effectiveLogMode).toBe('POTA_ONLY');

    // Exact end timestamp rolls over to POTA_ONLY
    const ended = evaluateContestWindow(contest, Date.parse('2026-09-20T23:59:59Z'), 'AUTO');
    expect(ended.phase).toBe('ENDED');
    expect(ended.effectiveLogMode).toBe('POTA_ONLY');
    expect(ended.contestEligible).toBe(false);
  });

  it('respects manual overrides', () => {
    const forcedContest = evaluateContestWindow(contest, Date.parse('2026-09-21T01:00:00Z'), 'FORCE_CONTEST');
    expect(forcedContest.effectiveLogMode).toBe('CONTEST_POTA');
    expect(forcedContest.contestEligible).toBe(true);
    expect(forcedContest.isOverridden).toBe(true);

    const forcedPota = evaluateContestWindow(contest, Date.parse('2026-09-19T18:00:00Z'), 'FORCE_POTA_ONLY');
    expect(forcedPota.effectiveLogMode).toBe('POTA_ONLY');
    expect(forcedPota.contestEligible).toBe(false);
    expect(forcedPota.isOverridden).toBe(true);
  });
});

describe('County-Line Splitting & Contest Scoring', () => {
  it('parses county-line delimiters and resolves shorthand aliases', () => {
    const res1 = parseContestExchange('KNG/SNO', contest);
    expect(res1.canonicalCodes).toEqual(['KING', 'SNO']);
    expect(res1.isCountyLine).toBe(true);
    expect(res1.invalidTokens).toEqual([]);

    const res2 = parseContestExchange('GYS+CLA', contest);
    expect(res2.canonicalCodes).toEqual(['GRAY', 'CLAL']);
    expect(res2.isCountyLine).toBe(true);

    const dedup = parseContestExchange('KING/KNG', contest);
    expect(dedup.canonicalCodes).toEqual(['KING']);
    expect(dedup.isCountyLine).toBe(false);
  });

  it('expands county-line QSOs for scoring, applies bonus stations, and ignores POTA_ONLY QSOs', () => {
    const qsos: QsoRecord[] = [
      // County-line PH QSO: KNG/SNO => 2 expanded PH QSOs (4 pts), 2 county mults (KING, SNO)
      makeQso({
        id: 'q1',
        seq: 1,
        callsign: 'K7ABC',
        exchangeRaw: 'KNG/SNO',
        contestExchanges: ['KING', 'SNO'],
        mode: 'SSB',
        contestModeGroup: 'PH',
      }),
      // Bonus station W7DX on CW => 3 pts, 0 new mults (KING already worked), +500 bonus
      makeQso({
        id: 'q2',
        seq: 2,
        callsign: 'W7DX',
        exchangeRaw: 'KING',
        contestExchanges: ['KING'],
        mode: 'CW',
        contestModeGroup: 'CW',
        freqKhz: 14045,
      }),
      // State multiplier OR on CW => 3 pts, +1 state mult (OR)
      makeQso({
        id: 'q3',
        seq: 3,
        callsign: 'W7VO',
        exchangeRaw: 'OR',
        contestExchanges: ['OR'],
        mode: 'CW',
        contestModeGroup: 'CW',
        freqKhz: 14046,
      }),
      // Post-contest POTA_ONLY QSO => MUST NOT affect contest points or mults
      makeQso({
        id: 'q4',
        seq: 4,
        callsign: 'K6XX',
        exchangeRaw: 'CA',
        contestExchanges: ['CA'],
        logMode: 'POTA_ONLY',
        contestEligible: false,
        timestampUtc: '2026-09-21T00:05:00.000Z',
      }),
    ];

    const summary = computeContestSummary(qsos, contest, 'IN_STATE', Date.parse('2026-09-21T00:10:00Z'));
    expect(summary.rawContestQsos).toBe(3);
    expect(summary.validExpandedContestQsos).toBe(4);
    expect(summary.totalQsoPoints).toBe(4 + 3 + 3); // 10 pts
    expect(summary.totalMultipliers).toBe(3); // KING, SNO, OR (CA excluded)
    expect(summary.bonusPoints).toBe(500);
    expect(summary.totalScore).toBe(10 * 3 + 500);
    expect(summary.statesWorked['CA']).toBeUndefined();
  });

  it('detects live exact contest dupes and partial callsign matches', () => {
    const qsos = [
      makeQso({ id: 'q1', seq: 1, callsign: 'W7AW', band: '20m', mode: 'SSB', contestModeGroup: 'PH' }),
    ];
    const exact = findPossibleDupes('W7AW', '20m', 'SSB', '20260919', qsos, contest, 'CONTEST_POTA');
    expect(exact[0]?.severity).toBe('EXACT_CONTEST_DUPE');

    const otherBand = findPossibleDupes('W7AW', '40m', 'SSB', '20260919', qsos, contest, 'CONTEST_POTA');
    expect(otherBand[0]?.severity).toBe('WORKED_OTHER');

    const partial = findPossibleDupes('W7A', '20m', 'SSB', '20260919', qsos, contest, 'CONTEST_POTA');
    expect(partial[0]?.severity).toBe('PARTIAL');
  });
});

describe('Dual-Export Engine (Cabrillo & Multi-Park POTA ADIF)', () => {
  it('expands county-line in Cabrillo while excluding POTA_ONLY and deduplicating in POTA ADIF with full P2P Cartesian product', () => {
    const qsos: QsoRecord[] = [
      // Dual-mode QSO: 2-fer myParks × 2-fer theirParks AND county-line KNG/SNO
      makeQso({
        id: 'q1',
        seq: 1,
        callsign: 'K7ABC',
        exchangeRaw: 'KNG/SNO',
        contestExchanges: ['KING', 'SNO'],
        myParks: ['US-0001', 'US-0002'],
        theirParks: ['US-3159', 'US-4557'],
        isP2P: true,
        timestampUtc: '2026-09-19T18:42:15.000Z',
      }),
      // Post-rollover POTA-Only QSO on the same UTC day
      makeQso({
        id: 'q2',
        seq: 2,
        callsign: 'W7VO',
        exchangeRaw: '',
        contestExchanges: [],
        logMode: 'POTA_ONLY',
        contestEligible: false,
        myParks: ['US-0001', 'US-0002'],
        theirParks: [],
        isP2P: false,
        timestampUtc: '2026-09-19T23:55:00.000Z',
      }),
      // Next UTC day POTA-Only QSO (tests 00:00 UTC day split)
      makeQso({
        id: 'q3',
        seq: 3,
        callsign: 'K6XX',
        exchangeRaw: '',
        contestExchanges: [],
        logMode: 'POTA_ONLY',
        contestEligible: false,
        myParks: ['US-0001'],
        theirParks: [],
        isP2P: false,
        timestampUtc: '2026-09-20T00:05:00.000Z',
      }),
    ];

    const summary = computeContestSummary(qsos, contest, 'IN_STATE', Date.parse('2026-09-20T00:10:00Z'));

    // 1. Cabrillo verification
    const cab = generateCabrillo(baseSession, contest, qsos, summary);
    expect(cab.rawQsoCount).toBe(1);
    expect(cab.expandedLineCount).toBe(2); // KING + SNO only (NOT multiplied by parks, POTA_ONLY excluded)
    expect(cab.content).toContain('CONTEST: WA-SALMON-RUN');
    expect(cab.content).toContain('K7ABC         59  KING');
    expect(cab.content).toContain('K7ABC         59  SNO');
    expect(cab.content).not.toContain('W7VO');
    expect(cab.content).not.toContain('K6XX');

    // 2. POTA ADIF verification
    const adifFiles = generatePotaAdifFiles(baseSession, qsos);
    // Expected 3 files: US-0001 (20260919), US-0002 (20260919), US-0001 (20260920)
    expect(adifFiles.map((f) => f.filename)).toEqual([
      'N7URH@US-0001-20260919.adi',
      'N7URH@US-0002-20260919.adi',
      'N7URH@US-0001-20260920.adi',
    ]);

    // Inside N7URH@US-0001-20260919.adi:
    // q1 (K7ABC with 2 theirParks, county-line deduplicated) => 2 P2P records
    // q2 (W7VO hunter, POTA_ONLY included) => 1 record
    // Total = 3 records
    const file1 = adifFiles[0];
    expect(file1.recordCount).toBe(3);
    expect(file1.p2pRecordCount).toBe(2);
    expect(file1.content).toContain('<MY_SIG:4>POTA');
    expect(file1.content).toContain('<MY_SIG_INFO:7>US-0001');
    expect(file1.content).toContain('<SIG:4>POTA <SIG_INFO:7>US-3159');
    expect(file1.content).toContain('<SIG:4>POTA <SIG_INFO:7>US-4557');
    expect(file1.content).toContain('<CALL:4>W7VO');

    // ZIP bundling succeeds
    const zip = bundleAdifFilesToZip(adifFiles);
    expect(zip.byteLength).toBeGreaterThan(100);

    // 3. POTA Progress verification: county-line QSO does NOT double-count toward 10 QSOs
    const potaStats = computePotaStats(qsos, baseSession.activeMyParks, '20260919');
    expect(potaStats.parks[0].ref).toBe('US-0001');
    // 2 distinct P2P parks for K7ABC + 1 hunter W7VO = 3 valid credits on 20260919
    expect(potaStats.parks[0].todayUniqueQsos).toBe(3);
    expect(potaStats.parks[0].isActivatedToday).toBe(false);
    expect(potaStats.totalCartesianP2pCredits).toBe(4); // 2 myParks * 2 theirParks
  });
});

describe('Maidenhead Bearing & Distance', () => {
  it('computes accurate great-circle bearing and distance from Seattle (CN87tq) to W1AW (FN31pr)', () => {
    const geo = gridToGridBearingDistance('CN87tq', 'FN31pr');
    expect(geo).not.toBeNull();
    expect(geo!.bearingDeg).toBeGreaterThan(60);
    expect(geo!.bearingDeg).toBeLessThan(85);
    expect(geo!.distanceKm).toBeGreaterThan(3700);
    expect(geo!.distanceKm).toBeLessThan(4100);
  });
});
