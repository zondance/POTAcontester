import type { ActivationSession, AdifMode, ContestDefinition, QsoRecord } from '../types/models';
import { formatUtcDateDashed, formatUtcDateYYYYMMDD } from './bands';
import type { ContestSummary } from './contestEngine';

export interface CabrilloExportResult {
  filename: string;
  content: string;
  rawQsoCount: number;
  expandedLineCount: number;
}

function formatCabrilloFreq(freqKhz: number): string {
  if (freqKhz >= 50000 && freqKhz < 54000) return '50';
  if (freqKhz >= 144000 && freqKhz < 148000) return '144';
  return String(Math.round(freqKhz));
}

function formatCabrilloMode(mode: AdifMode): string {
  if (mode === 'CW') return 'CW';
  if (mode === 'FM') return 'FM';
  if (mode === 'SSB' || mode === 'AM') return 'PH';
  if (mode === 'RTTY') return 'RY';
  return 'DG';
}

function padRight(val: string, len: number): string {
  return val.length >= len ? val : val + ' '.repeat(len - val.length);
}

function padLeft(val: string, len: number): string {
  return val.length >= len ? val : ' '.repeat(len - val.length) + val;
}

/**
 * Generate a Cabrillo v3.0 log file for State QSO Parties.
 *
 * Rules enforced:
 * - Strictly excludes deleted QSOs and POTA_ONLY (`contestEligible === false`) QSOs.
 * - Automatically expands county-line QSOs (sentExchanges × contestExchanges) into separate QSO: lines.
 * - Never duplicates QSOs for multi-park POTA activations or multi-park P2P.
 */
export function generateCabrillo(
  session: ActivationSession,
  contest: ContestDefinition,
  qsos: QsoRecord[],
  summary: ContestSummary,
): CabrilloExportResult {
  const eligible = qsos
    .filter((q) => !q.deletedAtUtc && q.contestEligible)
    .sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc) || a.seq - b.seq);

  const lines: string[] = [
    'START-OF-LOG: 3.0',
    `CONTEST: ${contest.cabrilloContestName}`,
    `CALLSIGN: ${session.stationCallsign.toUpperCase()}`,
    `LOCATION: ${session.myState.toUpperCase()}`,
    `CATEGORY-OPERATOR: ${session.cabrilloMeta.categoryOperator}`,
    `CATEGORY-ASSISTED: ${session.cabrilloMeta.categoryAssisted}`,
    `CATEGORY-BAND: ${session.cabrilloMeta.categoryBand}`,
    `CATEGORY-POWER: ${session.cabrilloMeta.categoryPower}`,
    `CATEGORY-MODE: ${session.cabrilloMeta.categoryMode}`,
    `CATEGORY-STATION: ${session.cabrilloMeta.categoryStation}`,
    `CLAIMED-SCORE: ${summary.totalScore}`,
    `OPERATORS: ${session.operatorCallsign.toUpperCase()}`,
    `CREATED-BY: POTAcontester 0.1.0`,
  ];

  if (session.cabrilloMeta.club) {
    lines.push(`CLUB: ${session.cabrilloMeta.club}`);
  }
  if (session.cabrilloMeta.name) {
    lines.push(`NAME: ${session.cabrilloMeta.name}`);
  }
  if (session.cabrilloMeta.email) {
    lines.push(`EMAIL: ${session.cabrilloMeta.email}`);
  }
  if (session.cabrilloMeta.soapbox) {
    lines.push(`SOAPBOX: ${session.cabrilloMeta.soapbox}`);
  }

  let expandedLineCount = 0;

  for (const q of eligible) {
    const dt = new Date(q.timestampUtc);
    const dateStr = formatUtcDateDashed(dt);
    const timeStr = `${String(dt.getUTCHours()).padStart(2, '0')}${String(dt.getUTCMinutes()).padStart(2, '0')}`;
    const freqStr = padLeft(formatCabrilloFreq(q.freqKhz), 5);
    const modeStr = formatCabrilloMode(q.mode);

    const sentList =
      contest.countyLine.expandInCabrillo && q.sentExchanges.length > 0
        ? q.sentExchanges
        : [q.sentExchanges[0] ?? session.myCountyExchanges[0] ?? session.myState];

    const rcvdList =
      contest.countyLine.expandInCabrillo && q.contestExchanges.length > 0
        ? q.contestExchanges
        : [q.contestExchanges[0] ?? q.exchangeRaw ?? ''];

    for (const sentEx of sentList) {
      for (const rcvdEx of rcvdList) {
        const qsoLine = [
          'QSO:',
          freqStr,
          modeStr,
          dateStr,
          timeStr,
          padRight(session.stationCallsign.toUpperCase(), 13),
          padRight(q.rstSent, 3),
          padRight(sentEx.toUpperCase(), 6),
          padRight(q.callsign.toUpperCase(), 13),
          padRight(q.rstRcvd, 3),
          rcvdEx.toUpperCase(),
        ].join(' ');

        lines.push(qsoLine);
        expandedLineCount += 1;
      }
    }
  }

  lines.push('END-OF-LOG:');

  const fileDate =
    eligible.length > 0
      ? eligible[0].qsoDateUtc
      : formatUtcDateYYYYMMDD(new Date());
  const safeCall = session.stationCallsign.toUpperCase().replace(/[^A-Z0-9-]/g, '_');

  return {
    filename: `${safeCall}_${contest.cabrilloContestName}_${fileDate}.cbr`,
    content: lines.join('\r\n') + '\r\n',
    rawQsoCount: eligible.length,
    expandedLineCount,
  };
}
