import { describe, expect, it } from 'vitest';
import {
  ARRL_FIELD_DAY,
  AZ_QSO_PARTY,
  BUNDLED_CONTESTS,
  CA_QSO_PARTY,
  ID_QSO_PARTY,
  NV_QSO_PARTY,
  WA_SALMON_RUN,
  WINTER_FIELD_DAY,
} from '../../data/contests';
import {
  extractSubdivisionsFromLocation,
  parsePotaParksCsv,
} from '../../services/potaParksService';
import { applyScheduledYearToContest, computeScheduledWindowForYear } from '../contestSchedule';

describe('Offline POTA Parks CSV Parser & Location Extractor', () => {
  it('parses quoted CSV fields, skips inactive parks, and flags multi-state parks', () => {
    const sampleCsv = [
      'reference,name,active,entityId,locationDesc,latitude,longitude,grid',
      'US-0001,"Mount Rainier National Park",1,291,US-WA,46.8523,-121.7603,CN96du',
      'US-0680,"Appalachian Trail, Mid-Atlantic",1,291,"US-NY,US-NJ",41.2000,-74.5000,FN21re',
      'US-9999,"Retired Park",0,291,US-OR,45.0000,-122.0000,CN95aa',
      'CA-0001,"Banff National Park",1,1,CA-AB,51.4968,-115.9281,DO21al',
    ].join('\n');

    const parks = parsePotaParksCsv(sampleCsv);
    expect(parks).toHaveLength(3);

    expect(parks[0]).toMatchObject({
      ref: 'US-0001',
      name: 'Mount Rainier National Park',
      states: ['WA'],
      isMultiState: false,
      grid: 'CN96du',
    });

    expect(parks[1]).toMatchObject({
      ref: 'US-0680',
      name: 'Appalachian Trail, Mid-Atlantic',
      states: ['NY', 'NJ'],
      isMultiState: true,
    });

    expect(parks[2]).toMatchObject({
      ref: 'CA-0001',
      program: 'CA',
      states: ['AB'],
      isMultiState: false,
    });
  });

  it('extracts clean state/province codes from POTA locationDesc strings', () => {
    expect(extractSubdivisionsFromLocation('US-WA')).toEqual(['WA']);
    expect(extractSubdivisionsFromLocation('US-OR,US-WA')).toEqual(['OR', 'WA']);
    expect(extractSubdivisionsFromLocation('CA-BC')).toEqual(['BC']);
  });
});

describe('Multi-Contest Library & Recurrence Schedule Engine', () => {
  it('bundles all expected contests with verified county counts', () => {
    const ids = BUNDLED_CONTESTS.map((c) => c.id);
    expect(new Set(ids).size).toBe(BUNDLED_CONTESTS.length);

    expect(WA_SALMON_RUN.multipliers.counties).toHaveLength(39);
    expect(CA_QSO_PARTY.multipliers.counties).toHaveLength(58);
    expect(ID_QSO_PARTY.multipliers.counties).toHaveLength(44);
    expect(AZ_QSO_PARTY.multipliers.counties).toHaveLength(15);
    expect(NV_QSO_PARTY.multipliers.counties).toHaveLength(17);
    expect(WINTER_FIELD_DAY.multipliers.statesProvinces).toHaveLength(85);
    expect(ARRL_FIELD_DAY.multipliers.statesProvinces).toHaveLength(85);
  });

  it('computes accurate Winter Field Day & ARRL Field Day 2027 UTC windows', () => {
    // Winter Field Day 2027: 4th full weekend of January => Sat Jan 23 16:00Z -> Sun Jan 24 22:00Z (30h)
    const wfd = computeScheduledWindowForYear(WINTER_FIELD_DAY.schedule!, 2027);
    expect(wfd.startUtc).toBe('2027-01-23T16:00:00.000Z');
    expect(wfd.endUtc).toBe('2027-01-24T22:00:00.000Z');

    // ARRL Field Day 2027: 4th full weekend of June => Sat Jun 26 18:00Z -> Sun Jun 27 21:00Z (27h)
    const fd = computeScheduledWindowForYear(ARRL_FIELD_DAY.schedule!, 2027);
    expect(fd.startUtc).toBe('2027-06-26T18:00:00.000Z');
    expect(fd.endUtc).toBe('2027-06-27T21:00:00.000Z');
  });

  it('computes accurate 2026 annual UTC windows from recurrence rules', () => {
    // WA Salmon Run 2026: 3rd full weekend of September => Sat Sep 19 16:00Z -> Mon Sep 21 00:00Z (32h) + Sun 07:00Z-16:00Z break
    const waWin = computeScheduledWindowForYear(WA_SALMON_RUN.schedule!, 2026);
    expect(waWin.startUtc).toBe('2026-09-19T16:00:00.000Z');
    expect(waWin.endUtc).toBe('2026-09-21T00:00:00.000Z');
    expect(waWin.breakWindowsUtc?.[0]).toMatchObject({
      startUtc: '2026-09-20T07:00:00.000Z',
      endUtc: '2026-09-20T16:00:00.000Z',
    });

    // California QSO Party 2026: 1st full weekend of October => Sat Oct 3 16:00Z -> Sun Oct 4 22:00Z (30h)
    const caWin = computeScheduledWindowForYear(CA_QSO_PARTY.schedule!, 2026);
    expect(caWin.startUtc).toBe('2026-10-03T16:00:00.000Z');
    expect(caWin.endUtc).toBe('2026-10-04T22:00:00.000Z');

    // Idaho QSO Party 2026: 2nd full weekend of March => Sat Mar 14 19:00Z -> Sun Mar 15 19:00Z (24h)
    const idWin = computeScheduledWindowForYear(ID_QSO_PARTY.schedule!, 2026);
    expect(idWin.startUtc).toBe('2026-03-14T19:00:00.000Z');
    expect(idWin.endUtc).toBe('2026-03-15T19:00:00.000Z');

    // Arizona QSO Party 2026: 2nd Saturday of October => Sat Oct 10 15:00Z -> Sun Oct 11 05:00Z (14h)
    const azWin = computeScheduledWindowForYear(AZ_QSO_PARTY.schedule!, 2026);
    expect(azWin.startUtc).toBe('2026-10-10T15:00:00.000Z');
    expect(azWin.endUtc).toBe('2026-10-11T05:00:00.000Z');
  });

  it('prefers WA7BNM override when supplied for a contest year', () => {
    const updated = applyScheduledYearToContest(CA_QSO_PARTY, 2026, {
      title: 'California QSO Party',
      startUtc: '2026-10-03T16:00:00.000Z',
      endUtc: '2026-10-04T22:00:00.000Z',
    });
    expect(updated.window.startUtc).toBe('2026-10-03T16:00:00.000Z');
    expect(updated.window.endUtc).toBe('2026-10-04T22:00:00.000Z');
  });
});
