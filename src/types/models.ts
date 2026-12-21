export type Band =
  | '160m'
  | '80m'
  | '60m'
  | '40m'
  | '30m'
  | '20m'
  | '17m'
  | '15m'
  | '12m'
  | '10m'
  | '6m'
  | '2m';

export type AdifMode =
  | 'CW'
  | 'SSB'
  | 'FM'
  | 'AM'
  | 'RTTY'
  | 'PSK'
  | 'FT8'
  | 'FT4'
  | 'MFSK'
  | 'DATA';

export type ContestModeGroup = 'CW' | 'PH' | 'DIG';

export type LogMode = 'CONTEST_POTA' | 'POTA_ONLY';

export type RolloverOverride = 'AUTO' | 'FORCE_CONTEST' | 'FORCE_POTA_ONLY';

export type OperatorLocationType = 'IN_STATE' | 'OUT_OF_STATE';

export type ThemeMode = 'dark' | 'light';

export interface ParkReferenceConfig {
  ref: string;
  name?: string;
  stateDesignator?: string;
}

export interface CabrilloMeta {
  categoryOperator: 'SINGLE-OP' | 'MULTI-OP' | 'CHECKLOG';
  categoryAssisted: 'ASSISTED' | 'NON-ASSISTED';
  categoryBand: 'ALL' | '160M' | '80M' | '40M' | '20M' | '15M' | '10M';
  categoryPower: 'HIGH' | 'LOW' | 'QRP';
  categoryMode: 'CW' | 'SSB' | 'MIXED' | 'DIGI';
  categoryStation: 'FIXED' | 'MOBILE' | 'PORTABLE' | 'ROVER';
  club?: string;
  email?: string;
  name?: string;
  soapbox?: string;
}

export interface ActivationSession {
  id: string;
  name: string;
  createdAtUtc: string;
  updatedAtUtc: string;

  stationCallsign: string;
  operatorCallsign: string;
  myGrid: string;
  myState: string;
  myCountyExchanges: string[];

  activeMyParks: ParkReferenceConfig[];

  contestId: string;
  operatorLocationType: OperatorLocationType;
  rolloverOverride: RolloverOverride;

  cabrilloMeta: CabrilloMeta;
}

export interface QsoRecord {
  id: string;
  sessionId: string;
  seq: number;

  timestampUtc: string;
  qsoDateUtc: string;
  timeOnUtc: string;

  callsign: string;
  freqKhz: number;
  band: Band;
  mode: AdifMode;
  submode?: string;
  contestModeGroup: ContestModeGroup;

  rstSent: string;
  rstRcvd: string;

  sentExchanges: string[];
  exchangeRaw: string;
  contestExchanges: string[];

  logMode: LogMode;
  contestEligible: boolean;
  loggedViaOverride?: RolloverOverride;

  myParks: string[];
  theirParks: string[];
  isP2P: boolean;

  name?: string;
  grid?: string;
  state?: string;
  county?: string;
  bearingDeg?: number;
  distanceKm?: number;
  notes?: string;

  createdAtUtc: string;
  updatedAtUtc: string;
  deletedAtUtc?: string | null;
}

export interface CallbookCacheEntry {
  callsign: string;
  name?: string;
  grid?: string;
  state?: string;
  county?: string;
  country?: string;
  dxcc?: number;
  lat?: number;
  lon?: number;
  source: 'LOCAL' | 'MOCK' | 'HAMDB' | 'QRZ';
  fetchedAtUtc: string;
}

export interface MultiplierItem {
  code: string;
  name: string;
  aliases?: string[];
}

export type CallArea = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'VE';

export interface StateProvinceMultiplierItem extends MultiplierItem {
  region: 'US' | 'CA';
  callArea: CallArea;
}

export interface ContestScheduleRule {
  ruleDescription: string;
  month: number;            // 1..12
  nthWeekend: number;       // 1..4 (or -1 for last)
  fullWeekend?: boolean;    // true => Saturday & Sunday both fall in `month`
  startDayOffset?: number;  // 0 = Saturday (default), 1 = Sunday
  startHourUtc: number;
  startMinuteUtc?: number;
  durationHours: number;
  breakStartHourUtc?: number;
  breakDurationHours?: number;
}

export interface ContestDefinition {
  schemaVersion: 1;
  id: string;
  name: string;
  shortName: string;
  cabrilloContestName: string;
  homeState: string;
  isPotaOnlyPreset?: boolean;
  schedule?: ContestScheduleRule;

  window: {
    startUtc: string;
    endUtc: string;
    breakWindowsUtc?: Array<{
      startUtc: string;
      endUtc: string;
      label?: string;
    }>;
  };

  allowedBands: Band[];
  modeGroupMapping: Record<AdifMode, ContestModeGroup>;

  scoring: {
    pointsByModeGroup: Record<ContestModeGroup, number>;
    dupeScope: 'BAND_AND_MODE_GROUP' | 'BAND_AND_MODE' | 'BAND_ONLY';
    multiplierScope: 'ONCE_PER_CONTEST' | 'PER_BAND' | 'PER_MODE_GROUP';
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS';
  };

  countyLine: {
    enabled: boolean;
    delimiters: string[];
    maxCountiesPerQso: number;
    expandInCabrillo: boolean;
    deduplicateInPota: boolean;
  };

  multipliers: {
    counties: MultiplierItem[];
    statesProvinces: StateProvinceMultiplierItem[];
    dxPolicy: {
      enabledForInState: boolean;
      enabledForOutOfState: boolean;
      maxDxMultipliers: number | null;
      dxExchangeToken: string;
    };
  };

  bonusStations: Array<{
    callsign: string;
    points: number;
    scope: 'ONCE_PER_CONTEST' | 'ONCE_PER_MODE_GROUP' | 'ONCE_PER_BAND';
    description?: string;
  }>;

  cabrillo: {
    qsoLineFormat: 'STATE_QSO_PARTY_STANDARD';
    defaultSentRstByModeGroup: Record<ContestModeGroup, string>;
  };
}

export interface PotaParkRecord {
  ref: string;           // Primary key uppercase, e.g. "US-0001"
  name: string;          // Official park name, e.g. "Mount Rainier National Park"
  locationDesc: string;  // Raw POTA location string, e.g. "US-WA" or "US-OR,US-WA"
  states: string[];      // Extracted subdivision codes, e.g. ["WA"] or ["OR", "WA"]
  isMultiState: boolean; // True when park spans 2+ states/provinces
  program: string;       // Country/program prefix, e.g. "US", "CA"
  grid?: string;         // Maidenhead locator, e.g. "CN96du"
  lat?: number | null;
  lon?: number | null;
}

export interface SettingRecord {
  key: string;
  value: unknown;
}
