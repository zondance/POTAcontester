import type {
  AdifMode,
  Band,
  ContestDefinition,
  ContestModeGroup,
  LogMode,
  OperatorLocationType,
  QsoRecord,
  RolloverOverride,
} from '../types/models';
import { mapModeToContestGroup } from './bands';

export type ContestWindowPhase = 'PRE_CONTEST' | 'ACTIVE' | 'BREAK' | 'ENDED';

export interface ContestWindowState {
  phase: ContestWindowPhase;
  effectiveLogMode: LogMode;
  contestEligible: boolean;
  isOverridden: boolean;
  msUntilTransition: number | null;
  statusLabel: string;
}

/**
 * Evaluate the live contest window against current UTC time and operator override.
 */
export function evaluateContestWindow(
  contest: ContestDefinition,
  nowMs: number,
  override: RolloverOverride,
): ContestWindowState {
  const startMs = Date.parse(contest.window.startUtc);
  const endMs = Date.parse(contest.window.endUtc);

  let phase: ContestWindowPhase;
  let msUntilTransition: number | null = null;

  if (nowMs < startMs) {
    phase = 'PRE_CONTEST';
    msUntilTransition = startMs - nowMs;
  } else if (nowMs >= endMs) {
    phase = 'ENDED';
    msUntilTransition = null;
  } else {
    const activeBreak = (contest.window.breakWindowsUtc ?? []).find((b) => {
      const bStart = Date.parse(b.startUtc);
      const bEnd = Date.parse(b.endUtc);
      return nowMs >= bStart && nowMs < bEnd;
    });
    if (activeBreak) {
      phase = 'BREAK';
      msUntilTransition = Date.parse(activeBreak.endUtc) - nowMs;
    } else {
      phase = 'ACTIVE';
      msUntilTransition = endMs - nowMs;
    }
  }

  if (override === 'FORCE_CONTEST') {
    return {
      phase,
      effectiveLogMode: 'CONTEST_POTA',
      contestEligible: true,
      isOverridden: true,
      msUntilTransition,
      statusLabel: 'FORCED CONTEST + POTA',
    };
  }

  if (override === 'FORCE_POTA_ONLY') {
    return {
      phase,
      effectiveLogMode: 'POTA_ONLY',
      contestEligible: false,
      isOverridden: true,
      msUntilTransition,
      statusLabel: 'FORCED POTA-ONLY',
    };
  }

  const inContest = phase === 'ACTIVE';
  return {
    phase,
    effectiveLogMode: inContest ? 'CONTEST_POTA' : 'POTA_ONLY',
    contestEligible: inContest,
    isOverridden: false,
    msUntilTransition,
    statusLabel:
      phase === 'ACTIVE'
        ? 'CONTEST + POTA'
        : phase === 'PRE_CONTEST'
          ? 'PRE-CONTEST (POTA ONLY)'
          : phase === 'BREAK'
            ? 'CONTEST BREAK (POTA ONLY)'
            : 'POTA-ONLY (ENDED)',
  };
}

export interface ExchangeLookupMaps {
  countyMap: Map<string, string>; // UPPER code or alias -> canonical county code
  stateMap: Map<string, string>; // UPPER code or alias -> canonical state/province code
  dxToken: string;
}

export function buildExchangeLookupMaps(contest: ContestDefinition): ExchangeLookupMaps {
  const countyMap = new Map<string, string>();
  for (const c of contest.multipliers.counties) {
    countyMap.set(c.code.toUpperCase(), c.code.toUpperCase());
    for (const alias of c.aliases ?? []) {
      countyMap.set(alias.toUpperCase(), c.code.toUpperCase());
    }
  }

  const stateMap = new Map<string, string>();
  for (const s of contest.multipliers.statesProvinces) {
    stateMap.set(s.code.toUpperCase(), s.code.toUpperCase());
    for (const alias of s.aliases ?? []) {
      stateMap.set(alias.toUpperCase(), s.code.toUpperCase());
    }
  }

  return {
    countyMap,
    stateMap,
    dxToken: contest.multipliers.dxPolicy.dxExchangeToken.toUpperCase(),
  };
}

export interface ParsedExchangeResult {
  canonicalCodes: string[];
  kinds: Array<'COUNTY' | 'STATE_PROVINCE' | 'DX' | 'UNKNOWN'>;
  isCountyLine: boolean;
  invalidTokens: string[];
}

/**
 * Parse a contest exchange string, supporting county-line delimiters (e.g. "KNG/SNO", "KING+SNO")
 * and alias canonicalization (e.g. "KNG" -> "KING", "GYS" -> "GRAY").
 */
export function parseContestExchange(
  raw: string,
  contest: ContestDefinition,
  maps?: ExchangeLookupMaps,
): ParsedExchangeResult {
  const lookup = maps ?? buildExchangeLookupMaps(contest);
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed) {
    return { canonicalCodes: [], kinds: [], isCountyLine: false, invalidTokens: [] };
  }

  const delimPattern = contest.countyLine.enabled
    ? new RegExp(
        `[${contest.countyLine.delimiters
          .map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
          .join('')}\\s]+`,
      )
    : /\s+/;

  const rawTokens = trimmed
    .split(delimPattern)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, contest.countyLine.enabled ? contest.countyLine.maxCountiesPerQso : 1);

  const canonicalCodes: string[] = [];
  const kinds: Array<'COUNTY' | 'STATE_PROVINCE' | 'DX' | 'UNKNOWN'> = [];
  const invalidTokens: string[] = [];
  const seen = new Set<string>();

  for (const token of rawTokens) {
    const county = lookup.countyMap.get(token);
    if (county) {
      if (!seen.has(county)) {
        seen.add(county);
        canonicalCodes.push(county);
        kinds.push('COUNTY');
      }
      continue;
    }
    const st = lookup.stateMap.get(token);
    if (st) {
      if (!seen.has(st)) {
        seen.add(st);
        canonicalCodes.push(st);
        kinds.push('STATE_PROVINCE');
      }
      continue;
    }
    if (token === lookup.dxToken) {
      if (!seen.has(lookup.dxToken)) {
        seen.add(lookup.dxToken);
        canonicalCodes.push(lookup.dxToken);
        kinds.push('DX');
      }
      continue;
    }
    if (!seen.has(token)) {
      seen.add(token);
      canonicalCodes.push(token);
      kinds.push('UNKNOWN');
      invalidTokens.push(token);
    }
  }

  const countyCount = kinds.filter((k) => k === 'COUNTY').length;
  return {
    canonicalCodes,
    kinds,
    isCountyLine: contest.countyLine.enabled && countyCount > 1,
    invalidTokens,
  };
}

export type DupeSeverity = 'EXACT_CONTEST_DUPE' | 'POTA_DUPE_TODAY' | 'WORKED_OTHER' | 'PARTIAL';

export interface PossibleDupeMatch {
  qso: QsoRecord;
  severity: DupeSeverity;
  reason: string;
}

function makeContestDupeKey(
  callsign: string,
  band: Band,
  mode: AdifMode,
  modeGroup: ContestModeGroup,
  sentExchange: string,
  rcvdExchange: string,
  scope: ContestDefinition['scoring']['dupeScope'],
): string {
  const base =
    scope === 'BAND_ONLY'
      ? `${callsign}|${band}`
      : scope === 'BAND_AND_MODE'
        ? `${callsign}|${band}|${mode}`
        : `${callsign}|${band}|${modeGroup}`;
  return `${base}|${sentExchange}|${rcvdExchange}`;
}

/**
 * Live possible-dupes matcher invoked as the operator types a callsign.
 */
export function findPossibleDupes(
  inputCallsign: string,
  currentBand: Band,
  currentMode: AdifMode,
  currentUtcDate: string,
  qsos: QsoRecord[],
  contest: ContestDefinition,
  effectiveLogMode: LogMode,
): PossibleDupeMatch[] {
  const needle = inputCallsign.trim().toUpperCase();
  if (needle.length < 2) return [];

  const currentGroup = mapModeToContestGroup(currentMode, contest.modeGroupMapping);
  const matches: PossibleDupeMatch[] = [];

  for (const q of qsos) {
    if (q.deletedAtUtc) continue;
    const call = q.callsign.toUpperCase();
    const isExact = call === needle;
    const isPartial = !isExact && (call.startsWith(needle) || call.includes(needle));
    if (!isExact && !isPartial) continue;

    if (!isExact) {
      matches.push({
        qso: q,
        severity: 'PARTIAL',
        reason: `Partial match (${q.band} ${q.mode})`,
      });
      continue;
    }

    const sameBand = q.band === currentBand;
    const sameMode = q.mode === currentMode;
    const sameGroup = q.contestModeGroup === currentGroup;
    const sameContestBucket =
      contest.scoring.dupeScope === 'BAND_ONLY'
        ? sameBand
        : contest.scoring.dupeScope === 'BAND_AND_MODE'
          ? sameBand && sameMode
          : sameBand && sameGroup;

    if (effectiveLogMode === 'CONTEST_POTA' && q.contestEligible && sameContestBucket) {
      matches.push({
        qso: q,
        severity: 'EXACT_CONTEST_DUPE',
        reason: `Contest DUPE on ${q.band} ${q.contestModeGroup}`,
      });
    } else if (q.qsoDateUtc === currentUtcDate && sameBand && sameMode) {
      matches.push({
        qso: q,
        severity: 'POTA_DUPE_TODAY',
        reason: `Worked today on ${q.band} ${q.mode} (POTA dupe unless new P2P park)`,
      });
    } else {
      matches.push({
        qso: q,
        severity: 'WORKED_OTHER',
        reason: `Worked on ${q.band} ${q.mode} — OK on ${currentBand} ${currentMode}`,
      });
    }
  }

  const order: Record<DupeSeverity, number> = {
    EXACT_CONTEST_DUPE: 0,
    POTA_DUPE_TODAY: 1,
    WORKED_OTHER: 2,
    PARTIAL: 3,
  };

  return matches.sort((a, b) => {
    const diff = order[a.severity] - order[b.severity];
    if (diff !== 0) return diff;
    return b.qso.timestampUtc.localeCompare(a.qso.timestampUtc);
  });
}

export interface ContestSummary {
  rawContestQsos: number;
  expandedContestQsos: number;
  validExpandedContestQsos: number;
  dupeExpandedCount: number;
  dupeQsoIds: Set<string>;
  bonusQsoIds: Set<string>;

  pointsByModeGroup: Record<ContestModeGroup, number>;
  totalQsoPoints: number;

  countiesWorked: Record<string, number>;
  countiesRemaining: string[];
  statesWorked: Record<string, number>;
  dxWorkedCalls: string[];
  dxMultiplierCount: number;

  totalMultipliers: number;
  bonusPoints: number;
  totalScore: number;

  // Live rolling rates across ALL non-deleted QSOs (Contest + POTA)
  totalActiveQsos: number;
  rate20m: number;
  rate60m: number;
}

/**
 * Compute full Contest score, multipliers, dupes, bonus points, and live QSO/hr rates.
 */
export function computeContestSummary(
  qsos: QsoRecord[],
  contest: ContestDefinition,
  locationType: OperatorLocationType,
  nowMs: number,
): ContestSummary {
  const activeQsos = qsos
    .filter((q) => !q.deletedAtUtc)
    .sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc) || a.seq - b.seq);

  const maps = buildExchangeLookupMaps(contest);
  const seenKeys = new Set<string>();
  const dupeQsoIds = new Set<string>();
  const bonusQsoIds = new Set<string>();
  const awardedBonuses = new Set<string>();

  const countiesWorked: Record<string, number> = {};
  const statesWorked: Record<string, number> = {};
  const dxEntities = new Set<string>();

  const pointsByModeGroup: Record<ContestModeGroup, number> = { CW: 0, DIG: 0, PH: 0 };
  let rawContestQsos = 0;
  let expandedContestQsos = 0;
  let validExpandedContestQsos = 0;
  let dupeExpandedCount = 0;
  let bonusPoints = 0;

  for (const q of activeQsos) {
    if (!q.contestEligible) continue;
    rawContestQsos += 1;

    const sentList = q.sentExchanges.length > 0 ? q.sentExchanges : [''];
    const rcvdList = q.contestExchanges.length > 0 ? q.contestExchanges : [''];
    const modeGroup = q.contestModeGroup;

    let anyValidForThisQso = false;
    let allDupeForThisQso = true;

    for (const sentEx of sentList) {
      for (const rcvdEx of rcvdList) {
        expandedContestQsos += 1;
        const dupeKey = makeContestDupeKey(
          q.callsign.toUpperCase(),
          q.band,
          q.mode,
          modeGroup,
          sentEx.toUpperCase(),
          rcvdEx.toUpperCase(),
          contest.scoring.dupeScope,
        );

        if (seenKeys.has(dupeKey)) {
          dupeExpandedCount += 1;
          continue;
        }
        seenKeys.add(dupeKey);
        allDupeForThisQso = false;
        anyValidForThisQso = true;
        validExpandedContestQsos += 1;

        const pts = contest.scoring.pointsByModeGroup[modeGroup] ?? 1;
        pointsByModeGroup[modeGroup] += pts;

        // Multipliers
        const code = rcvdEx.toUpperCase();
        const canonicalCounty = maps.countyMap.get(code);
        if (canonicalCounty) {
          countiesWorked[canonicalCounty] = (countiesWorked[canonicalCounty] ?? 0) + 1;
          // Home-state county also implicitly satisfies home-state if needed,
          // though in WA Salmon Run WA counties are separate mults from other states.
        } else if (locationType === 'IN_STATE') {
          const canonicalState = maps.stateMap.get(code);
          if (canonicalState) {
            statesWorked[canonicalState] = (statesWorked[canonicalState] ?? 0) + 1;
          } else if (
            code === maps.dxToken &&
            contest.multipliers.dxPolicy.enabledForInState
          ) {
            // Use callsign prefix (first 2-3 chars) or full callsign as DX entity key
            const dxKey = extractDxEntityKey(q.callsign);
            dxEntities.add(dxKey);
          }
        }
      }
    }

    if (allDupeForThisQso && expandedContestQsos > 0) {
      dupeQsoIds.add(q.id);
    }

    // Bonus stations (only on non-dupe contact)
    if (anyValidForThisQso) {
      for (const bonus of contest.bonusStations) {
        if (q.callsign.toUpperCase() !== bonus.callsign.toUpperCase()) continue;
        const bonusKey =
          bonus.scope === 'ONCE_PER_CONTEST'
            ? bonus.callsign
            : bonus.scope === 'ONCE_PER_BAND'
              ? `${bonus.callsign}|${q.band}`
              : `${bonus.callsign}|${modeGroup}`;
        if (!awardedBonuses.has(bonusKey)) {
          awardedBonuses.add(bonusKey);
          bonusPoints += bonus.points;
          bonusQsoIds.add(q.id);
        }
      }
    }
  }

  const countiesRemaining = contest.multipliers.counties
    .map((c) => c.code.toUpperCase())
    .filter((code) => !(code in countiesWorked));

  const countyMultCount = Object.keys(countiesWorked).length;
  const stateMultCount = locationType === 'IN_STATE' ? Object.keys(statesWorked).length : 0;
  const rawDxCount = locationType === 'IN_STATE' ? dxEntities.size : 0;
  const dxCap = contest.multipliers.dxPolicy.maxDxMultipliers;
  const dxMultiplierCount = dxCap !== null ? Math.min(rawDxCount, dxCap) : rawDxCount;

  const totalMultipliers = countyMultCount + stateMultCount + dxMultiplierCount;
  const totalQsoPoints = pointsByModeGroup.CW + pointsByModeGroup.DIG + pointsByModeGroup.PH;
  const totalScore = totalQsoPoints * Math.max(totalMultipliers, 1) + bonusPoints;
  const effectiveScore = totalMultipliers === 0 ? bonusPoints : totalScore;

  // Rolling rates (20m and 60m)
  const cutoff20 = nowMs - 20 * 60 * 1000;
  const cutoff60 = nowMs - 60 * 60 * 1000;
  let count20 = 0;
  let count60 = 0;
  for (const q of activeQsos) {
    const t = Date.parse(q.timestampUtc);
    if (t >= cutoff60 && t <= nowMs + 60_000) {
      count60 += 1;
      if (t >= cutoff20) count20 += 1;
    }
  }

  return {
    rawContestQsos,
    expandedContestQsos,
    validExpandedContestQsos,
    dupeExpandedCount,
    dupeQsoIds,
    bonusQsoIds,
    pointsByModeGroup,
    totalQsoPoints,
    countiesWorked,
    countiesRemaining,
    statesWorked,
    dxWorkedCalls: Array.from(dxEntities),
    dxMultiplierCount,
    totalMultipliers,
    bonusPoints,
    totalScore: effectiveScore,
    totalActiveQsos: activeQsos.length,
    rate20m: count20 * 3,
    rate60m: count60,
  };
}

function extractDxEntityKey(callsign: string): string {
  const clean = callsign.toUpperCase().replace(/\/.*$/, '');
  const match = clean.match(/^([A-Z0-9]{1,2}\d)/);
  return match ? match[1] : clean.slice(0, 3);
}
