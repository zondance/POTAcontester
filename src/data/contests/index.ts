import waSalmonRunRaw from './wa-salmon-run.json';
import {
  ARRL_RAC_SECTIONS,
  STANDARD_MODE_GROUP_MAPPING,
  US_CA_STATES_PROVINCES,
} from './sharedStatesProvinces';
import { computeScheduledWindowForYear } from '../../engine/contestSchedule';
import type { ContestDefinition, MultiplierItem } from '../../types/models';

const CURRENT_YEAR = new Date().getUTCFullYear();

function makeContest(
  base: Omit<ContestDefinition, 'schemaVersion' | 'modeGroupMapping' | 'window' | 'cabrillo'> & {
    window?: ContestDefinition['window'];
  },
): ContestDefinition {
  const window =
    base.window ??
    (base.schedule
      ? computeScheduledWindowForYear(base.schedule, CURRENT_YEAR)
      : {
          startUtc: '2026-01-01T00:00:00.000Z',
          endUtc: '2026-01-01T00:00:00.000Z',
        });

  return {
    schemaVersion: 1,
    ...base,
    window,
    modeGroupMapping: STANDARD_MODE_GROUP_MAPPING,
    cabrillo: {
      qsoLineFormat: 'STATE_QSO_PARTY_STANDARD',
      defaultSentRstByModeGroup: { CW: '599', DIG: '599', PH: '59' },
    },
  };
}

const CA_COUNTIES: MultiplierItem[] = [
  { code: 'ALAM', name: 'Alameda' },
  { code: 'ALPI', name: 'Alpine' },
  { code: 'AMAD', name: 'Amador' },
  { code: 'BUTT', name: 'Butte' },
  { code: 'CALA', name: 'Calaveras' },
  { code: 'COLU', name: 'Colusa' },
  { code: 'CCOS', name: 'Contra Costa' },
  { code: 'DELN', name: 'Del Norte' },
  { code: 'ELDO', name: 'El Dorado' },
  { code: 'FRES', name: 'Fresno' },
  { code: 'GLEN', name: 'Glenn' },
  { code: 'HUMB', name: 'Humboldt' },
  { code: 'IMPE', name: 'Imperial' },
  { code: 'INYO', name: 'Inyo' },
  { code: 'KERN', name: 'Kern' },
  { code: 'KING', name: 'Kings' },
  { code: 'LAKE', name: 'Lake' },
  { code: 'LASS', name: 'Lassen' },
  { code: 'LANG', name: 'Los Angeles', aliases: ['LAX', 'LA'] },
  { code: 'MADE', name: 'Madera' },
  { code: 'MARN', name: 'Marin' },
  { code: 'MARP', name: 'Mariposa' },
  { code: 'MEND', name: 'Mendocino' },
  { code: 'MERC', name: 'Merced' },
  { code: 'MODO', name: 'Modoc' },
  { code: 'MONO', name: 'Mono' },
  { code: 'MONT', name: 'Monterey' },
  { code: 'NAPA', name: 'Napa' },
  { code: 'NEVA', name: 'Nevada' },
  { code: 'ORAN', name: 'Orange' },
  { code: 'PLAC', name: 'Placer' },
  { code: 'PLUM', name: 'Plumas' },
  { code: 'RIVE', name: 'Riverside' },
  { code: 'SACR', name: 'Sacramento' },
  { code: 'SBEN', name: 'San Benito' },
  { code: 'SBER', name: 'San Bernardino' },
  { code: 'SDIE', name: 'San Diego' },
  { code: 'SFRA', name: 'San Francisco' },
  { code: 'SJOA', name: 'San Joaquin' },
  { code: 'SLUI', name: 'San Luis Obispo' },
  { code: 'SMAT', name: 'San Mateo' },
  { code: 'SBAR', name: 'Santa Barbara' },
  { code: 'SCLA', name: 'Santa Clara' },
  { code: 'SCRU', name: 'Santa Cruz' },
  { code: 'SHAS', name: 'Shasta' },
  { code: 'SIER', name: 'Sierra' },
  { code: 'SISK', name: 'Siskiyou' },
  { code: 'SOLA', name: 'Solano' },
  { code: 'SONO', name: 'Sonoma' },
  { code: 'STAN', name: 'Stanislaus' },
  { code: 'SUTT', name: 'Sutter' },
  { code: 'TEHA', name: 'Tehama' },
  { code: 'TRIN', name: 'Trinity' },
  { code: 'TULA', name: 'Tulare' },
  { code: 'TUOL', name: 'Tuolumne' },
  { code: 'VENT', name: 'Ventura' },
  { code: 'YOLO', name: 'Yolo' },
  { code: 'YUBA', name: 'Yuba' },
];

const ID_COUNTIES: MultiplierItem[] = [
  { code: 'ADA', name: 'Ada' },
  { code: 'ADM', name: 'Adams' },
  { code: 'BAN', name: 'Bannock' },
  { code: 'BEA', name: 'Bear Lake' },
  { code: 'BEN', name: 'Benewah' },
  { code: 'BIN', name: 'Bingham' },
  { code: 'BLA', name: 'Blaine' },
  { code: 'BOI', name: 'Boise' },
  { code: 'BNR', name: 'Bonner' },
  { code: 'BNV', name: 'Bonneville' },
  { code: 'BOU', name: 'Boundary' },
  { code: 'BUT', name: 'Butte' },
  { code: 'CAM', name: 'Camas' },
  { code: 'CAN', name: 'Canyon' },
  { code: 'CAR', name: 'Caribou' },
  { code: 'CAS', name: 'Cassia' },
  { code: 'CLA', name: 'Clark' },
  { code: 'CLE', name: 'Clearwater' },
  { code: 'CUS', name: 'Custer' },
  { code: 'ELM', name: 'Elmore' },
  { code: 'FRA', name: 'Franklin' },
  { code: 'FRE', name: 'Fremont' },
  { code: 'GEM', name: 'Gem' },
  { code: 'GOO', name: 'Gooding' },
  { code: 'IDA', name: 'Idaho' },
  { code: 'JEF', name: 'Jefferson' },
  { code: 'JER', name: 'Jerome' },
  { code: 'KOO', name: 'Kootenai' },
  { code: 'LAT', name: 'Latah' },
  { code: 'LEM', name: 'Lemhi' },
  { code: 'LEW', name: 'Lewis' },
  { code: 'LIN', name: 'Lincoln' },
  { code: 'MAD', name: 'Madison' },
  { code: 'MIN', name: 'Minidoka' },
  { code: 'NEZ', name: 'Nez Perce' },
  { code: 'ONE', name: 'Oneida' },
  { code: 'OWY', name: 'Owyhee' },
  { code: 'PAY', name: 'Payette' },
  { code: 'POW', name: 'Power' },
  { code: 'SHO', name: 'Shoshone' },
  { code: 'TET', name: 'Teton' },
  { code: 'TWI', name: 'Twin Falls' },
  { code: 'VAL', name: 'Valley' },
  { code: 'WAS', name: 'Washington' },
];

const AZ_COUNTIES: MultiplierItem[] = [
  { code: 'APH', name: 'Apache' },
  { code: 'CHS', name: 'Cochise' },
  { code: 'CNO', name: 'Coconino' },
  { code: 'GLA', name: 'Gila' },
  { code: 'GHM', name: 'Graham' },
  { code: 'GLE', name: 'Greenlee' },
  { code: 'LPZ', name: 'La Paz' },
  { code: 'MCP', name: 'Maricopa' },
  { code: 'MHV', name: 'Mohave' },
  { code: 'NVO', name: 'Navajo' },
  { code: 'PMA', name: 'Pima' },
  { code: 'PNL', name: 'Pinal' },
  { code: 'SCZ', name: 'Santa Cruz' },
  { code: 'YVP', name: 'Yavapai' },
  { code: 'YMA', name: 'Yuma' },
];

const NV_COUNTIES: MultiplierItem[] = [
  { code: 'NVCAR', name: 'Carson City', aliases: ['CAR'] },
  { code: 'NVCHU', name: 'Churchill', aliases: ['CHU'] },
  { code: 'NVCLA', name: 'Clark', aliases: ['CLA'] },
  { code: 'NVDOU', name: 'Douglas', aliases: ['DOU'] },
  { code: 'NVELK', name: 'Elko', aliases: ['ELK'] },
  { code: 'NVESM', name: 'Esmeralda', aliases: ['ESM'] },
  { code: 'NVEUR', name: 'Eureka', aliases: ['EUR'] },
  { code: 'NVHUM', name: 'Humboldt', aliases: ['HUM'] },
  { code: 'NVLAN', name: 'Lander', aliases: ['LAN'] },
  { code: 'NVLIN', name: 'Lincoln', aliases: ['LIN'] },
  { code: 'NVLYO', name: 'Lyon', aliases: ['LYO'] },
  { code: 'NVMIN', name: 'Mineral', aliases: ['MIN'] },
  { code: 'NVNYE', name: 'Nye', aliases: ['NYE'] },
  { code: 'NVPER', name: 'Pershing', aliases: ['PER'] },
  { code: 'NVSTO', name: 'Storey', aliases: ['STO'] },
  { code: 'NVWAS', name: 'Washoe', aliases: ['WAS'] },
  { code: 'NVWHI', name: 'White Pine', aliases: ['WHI'] },
];

export const WA_SALMON_RUN: ContestDefinition = {
  ...(waSalmonRunRaw as ContestDefinition),
  id: 'wa-salmon-run',
  schedule: {
    ruleDescription: '3rd full weekend of September, 16:00Z Sat – 23:59Z Sun (07:00Z–16:00Z Sun break)',
    month: 9,
    nthWeekend: 3,
    fullWeekend: true,
    startHourUtc: 16,
    durationHours: 32,
    breakStartHourUtc: 7,
    breakDurationHours: 9,
  },
};

export const CA_QSO_PARTY: ContestDefinition = makeContest({
  id: 'ca-qso-party',
  name: 'California QSO Party (CQP)',
  shortName: 'CA QSO Party',
  cabrilloContestName: 'CA-QSO-PARTY',
  homeState: 'CA',
  schedule: {
    ruleDescription: '1st full weekend of October, 16:00Z Sat – 22:00Z Sun (30 hrs)',
    month: 10,
    nthWeekend: 1,
    fullWeekend: true,
    startHourUtc: 16,
    durationHours: 30,
  },
  allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m'],
  scoring: {
    pointsByModeGroup: { CW: 3, DIG: 3, PH: 3 },
    dupeScope: 'BAND_AND_MODE_GROUP',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: true,
    delimiters: ['/', '+', ','],
    maxCountiesPerQso: 4,
    expandInCabrillo: true,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: CA_COUNTIES,
    statesProvinces: US_CA_STATES_PROVINCES,
    dxPolicy: {
      enabledForInState: false,
      enabledForOutOfState: false,
      maxDxMultipliers: 0,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const ID_QSO_PARTY: ContestDefinition = makeContest({
  id: 'id-qso-party',
  name: 'Idaho QSO Party (Spud Run)',
  shortName: 'ID QSO Party',
  cabrilloContestName: 'ID-QSO-PARTY',
  homeState: 'ID',
  schedule: {
    ruleDescription: '2nd full weekend of March, 19:00Z Sat – 19:00Z Sun (24 hrs)',
    month: 3,
    nthWeekend: 2,
    fullWeekend: true,
    startHourUtc: 19,
    durationHours: 24,
  },
  allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m'],
  scoring: {
    pointsByModeGroup: { CW: 2, DIG: 2, PH: 1 },
    dupeScope: 'BAND_AND_MODE_GROUP',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: true,
    delimiters: ['/', '+', ','],
    maxCountiesPerQso: 4,
    expandInCabrillo: true,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: ID_COUNTIES,
    statesProvinces: US_CA_STATES_PROVINCES,
    dxPolicy: {
      enabledForInState: true,
      enabledForOutOfState: false,
      maxDxMultipliers: null,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const AZ_QSO_PARTY: ContestDefinition = makeContest({
  id: 'az-qso-party',
  name: 'Arizona QSO Party',
  shortName: 'AZ QSO Party',
  cabrilloContestName: 'AZ-QSO-PARTY',
  homeState: 'AZ',
  schedule: {
    ruleDescription: '2nd Saturday of October, 15:00Z Sat – 05:00Z Sun (14 hrs)',
    month: 10,
    nthWeekend: 2,
    fullWeekend: false,
    startHourUtc: 15,
    durationHours: 14,
  },
  allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m'],
  scoring: {
    pointsByModeGroup: { CW: 2, DIG: 2, PH: 1 },
    dupeScope: 'BAND_AND_MODE_GROUP',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: true,
    delimiters: ['/', '+', ','],
    maxCountiesPerQso: 4,
    expandInCabrillo: true,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: AZ_COUNTIES,
    statesProvinces: US_CA_STATES_PROVINCES,
    dxPolicy: {
      enabledForInState: true,
      enabledForOutOfState: false,
      maxDxMultipliers: null,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const NV_QSO_PARTY: ContestDefinition = makeContest({
  id: 'nv-qso-party',
  name: 'Nevada QSO Party',
  shortName: 'NV QSO Party',
  cabrilloContestName: 'NV-QSO-PARTY',
  homeState: 'NV',
  schedule: {
    ruleDescription: '2nd weekend of October, 03:00Z Sat – 21:00Z Sun (42 hrs)',
    month: 10,
    nthWeekend: 2,
    fullWeekend: false,
    startHourUtc: 3,
    durationHours: 42,
  },
  allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'],
  scoring: {
    pointsByModeGroup: { CW: 2, DIG: 2, PH: 1 },
    dupeScope: 'BAND_AND_MODE_GROUP',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: true,
    delimiters: ['/', '+', ','],
    maxCountiesPerQso: 4,
    expandInCabrillo: true,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: NV_COUNTIES,
    statesProvinces: US_CA_STATES_PROVINCES,
    dxPolicy: {
      enabledForInState: true,
      enabledForOutOfState: false,
      maxDxMultipliers: null,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const POTA_ONLY_PRESET: ContestDefinition = makeContest({
  id: 'pota-only',
  name: 'General POTA Activation (No Contest)',
  shortName: 'POTA Only',
  cabrilloContestName: 'POTA-ONLY',
  homeState: 'WA',
  isPotaOnlyPreset: true,
  window: {
    startUtc: '2020-01-01T00:00:00.000Z',
    endUtc: '2020-01-01T00:00:00.000Z',
  },
  allowedBands: ['160m', '80m', '60m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m', '2m'],
  scoring: {
    pointsByModeGroup: { CW: 1, DIG: 1, PH: 1 },
    dupeScope: 'BAND_AND_MODE',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: false,
    delimiters: ['/'],
    maxCountiesPerQso: 1,
    expandInCabrillo: false,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: [],
    statesProvinces: US_CA_STATES_PROVINCES,
    dxPolicy: {
      enabledForInState: false,
      enabledForOutOfState: false,
      maxDxMultipliers: 0,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const WINTER_FIELD_DAY: ContestDefinition = makeContest({
  id: 'winter-field-day',
  name: 'Winter Field Day',
  shortName: 'Winter FD',
  cabrilloContestName: 'WFD',
  homeState: 'WA',
  schedule: {
    ruleDescription: '4th full weekend of January, 16:00Z Sat – 21:59Z Sun (30 hrs)',
    month: 1,
    nthWeekend: 4,
    fullWeekend: true,
    startHourUtc: 16,
    durationHours: 30,
  },
  allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'],
  scoring: {
    pointsByModeGroup: { CW: 2, DIG: 2, PH: 1 },
    dupeScope: 'BAND_AND_MODE_GROUP',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: false,
    delimiters: ['/'],
    maxCountiesPerQso: 1,
    expandInCabrillo: false,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: [],
    statesProvinces: ARRL_RAC_SECTIONS,
    dxPolicy: {
      enabledForInState: true,
      enabledForOutOfState: true,
      maxDxMultipliers: null,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const ARRL_FIELD_DAY: ContestDefinition = makeContest({
  id: 'arrl-field-day',
  name: 'ARRL Field Day',
  shortName: 'ARRL FD',
  cabrilloContestName: 'ARRL-FIELD-DAY',
  homeState: 'WA',
  schedule: {
    ruleDescription: '4th full weekend of June, 18:00Z Sat – 20:59Z Sun (27 hrs)',
    month: 6,
    nthWeekend: 4,
    fullWeekend: true,
    startHourUtc: 18,
    durationHours: 27,
  },
  allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m', '2m'],
  scoring: {
    pointsByModeGroup: { CW: 2, DIG: 2, PH: 1 },
    dupeScope: 'BAND_AND_MODE_GROUP',
    multiplierScope: 'ONCE_PER_CONTEST',
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
  },
  countyLine: {
    enabled: false,
    delimiters: ['/'],
    maxCountiesPerQso: 1,
    expandInCabrillo: false,
    deduplicateInPota: true,
  },
  multipliers: {
    counties: [],
    statesProvinces: ARRL_RAC_SECTIONS,
    dxPolicy: {
      enabledForInState: true,
      enabledForOutOfState: true,
      maxDxMultipliers: null,
      dxExchangeToken: 'DX',
    },
  },
  bonusStations: [],
});

export const BUNDLED_CONTESTS: ContestDefinition[] = [
  WA_SALMON_RUN,
  WINTER_FIELD_DAY,
  ARRL_FIELD_DAY,
  CA_QSO_PARTY,
  ID_QSO_PARTY,
  AZ_QSO_PARTY,
  NV_QSO_PARTY,
  POTA_ONLY_PRESET,
];
