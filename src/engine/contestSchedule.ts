import type { ContestDefinition, ContestScheduleRule } from '../types/models';

export interface Wa7bnmContestOverride {
  title: string;
  link?: string;
  description?: string;
  startUtc: string;
  endUtc: string;
}

export interface Wa7bnmDatesManifest {
  schemaVersion: 1;
  generatedAtUtc: string;
  source: string;
  matchedOverrides: Record<string, Wa7bnmContestOverride>;
  upcomingCount: number;
  upcomingFeed: Array<{
    title: string;
    link?: string;
    description?: string;
    startUtc?: string;
    endUtc?: string;
  }>;
}

/**
 * Compute the UTC start/end window (and optional break window) for a contest
 * recurrence rule in a given calendar year.
 */
export function computeScheduledWindowForYear(
  rule: ContestScheduleRule,
  year: number,
): ContestDefinition['window'] {
  const monthIdx = rule.month - 1; // 0-based
  const daysInMonth = new Date(Date.UTC(year, monthIdx + 1, 0)).getUTCDate();

  const matchingSaturdays: number[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const dow = new Date(Date.UTC(year, monthIdx, day)).getUTCDay();
    if (dow !== 6) continue; // 6 = Saturday
    if (rule.fullWeekend) {
      // Full weekend requires Sunday (day + 1) to also fall in the same month
      if (day + 1 <= daysInMonth) {
        matchingSaturdays.push(day);
      }
    } else {
      matchingSaturdays.push(day);
    }
  }

  let satDay: number;
  if (rule.nthWeekend < 0) {
    satDay = matchingSaturdays[matchingSaturdays.length + rule.nthWeekend] ?? matchingSaturdays[matchingSaturdays.length - 1];
  } else {
    satDay = matchingSaturdays[rule.nthWeekend - 1] ?? matchingSaturdays[matchingSaturdays.length - 1];
  }

  const startDay = satDay + (rule.startDayOffset ?? 0);
  const startMs = Date.UTC(
    year,
    monthIdx,
    startDay,
    rule.startHourUtc,
    rule.startMinuteUtc ?? 0,
    0,
  );
  const endMs = startMs + rule.durationHours * 60 * 60 * 1000;

  let breakWindowsUtc: ContestDefinition['window']['breakWindowsUtc'];
  if (rule.breakStartHourUtc !== undefined && rule.breakDurationHours !== undefined) {
    // Break starts on the next calendar day if breakStartHourUtc < startHourUtc
    const breakDayOffset = rule.breakStartHourUtc < rule.startHourUtc ? 1 : 0;
    const bStart = Date.UTC(year, monthIdx, startDay + breakDayOffset, rule.breakStartHourUtc, 0, 0);
    const bEnd = bStart + rule.breakDurationHours * 60 * 60 * 1000;
    breakWindowsUtc = [
      {
        startUtc: new Date(bStart).toISOString(),
        endUtc: new Date(bEnd).toISOString(),
        label: 'Overnight Break',
      },
    ];
  }

  return {
    startUtc: new Date(startMs).toISOString(),
    endUtc: new Date(endMs).toISOString(),
    ...(breakWindowsUtc ? { breakWindowsUtc } : {}),
  };
}

/**
 * Return a copy of `contest` with its UTC window resolved for `year`
 * (or overridden by a matched WA7BNM RSS date entry if provided).
 */
export function applyScheduledYearToContest(
  contest: ContestDefinition,
  year: number,
  wa7bnmOverride?: Wa7bnmContestOverride,
): ContestDefinition {
  if (wa7bnmOverride) {
    return {
      ...contest,
      window: {
        startUtc: wa7bnmOverride.startUtc,
        endUtc: wa7bnmOverride.endUtc,
      },
    };
  }
  if (!contest.schedule) return contest;
  return {
    ...contest,
    window: computeScheduledWindowForYear(contest.schedule, year),
  };
}

/**
 * Fetch the repo-hosted WA7BNM dates manifest (`/data/contest-dates.json`, zero CORS).
 */
export async function fetchContestDatesManifest(force = false): Promise<Wa7bnmDatesManifest | null> {
  try {
    const res = await fetch('/data/contest-dates.json', { cache: force ? 'no-cache' : 'default' });
    if (!res.ok) return null;
    return (await res.json()) as Wa7bnmDatesManifest;
  } catch {
    return null;
  }
}
