# POTAcontester — Data Model & JSON Schema Specification

This document defines the canonical TypeScript interfaces, local-first IndexedDB (Dexie.js) tables, and JSON Contest Rule Definition schema used by **POTAcontester**.

---

## 1. Storage Architecture Decision

- **Primary Store**: Browser **IndexedDB** via **Dexie.js** (`PotaContesterDB`, version `1`).
- **Why IndexedDB over SQLite-WASM for v1**:
  - Works completely offline on any static host (including GitHub Pages) without requiring `Cross-Origin-Opener-Policy` / `Cross-Origin-Embedder-Policy` HTTP headers.
  - Native structured objects/arrays (e.g., `myParks`, `theirParks`, `contestExchanges`) with multiEntry compound indexes (`*myParks`, `callsign`, `timestampUtc`).
  - Reactive live queries (`useLiveQuery`) keep the Log Table, Dupes Banner, Multipliers, and POTA Progress Bars synchronized with zero manual cache invalidation.
- **Abstraction**: All persistence goes through a clean `LogRepository` interface so a SQLite/OPFS or desktop (Electron/Tauri) backend can be swapped in later without changing UI or domain engines.

---

## 2. Core TypeScript Data Models

### 2.1 Bands, Modes, and Logging Modes

```ts
export type Band =
  | '160m' | '80m' | '60m' | '40m' | '30m' | '20m'
  | '17m'  | '15m' | '12m' | '10m' | '6m'  | '2m';

/** Canonical ADIF primary mode */
export type AdifMode = 'CW' | 'SSB' | 'FM' | 'AM' | 'RTTY' | 'PSK' | 'FT8' | 'FT4' | 'MFSK' | 'DATA';

/** Contest scoring/dupe bucket */
export type ContestModeGroup = 'CW' | 'PH' | 'DIG';

/** Active logging classification stamped on each QSO */
export type LogMode = 'CONTEST_POTA' | 'POTA_ONLY';

/** Operator manual override for automatic contest window rollover */
export type RolloverOverride = 'AUTO' | 'FORCE_CONTEST' | 'FORCE_POTA_ONLY';

/** Operator contest geography */
export type OperatorLocationType = 'IN_STATE' | 'OUT_OF_STATE';
```

### 2.2 `ActivationSession` (Top-Level Logbook / Operating Session)

Each operating event (e.g., "WA Salmon Run 2026 @ US-0001 + US-0002") is stored as an `ActivationSession`.

```ts
export interface ActivationSession {
  id: string;                            // UUID v4
  name: string;                          // e.g. "WA Salmon Run 2026 — N7URH"
  createdAtUtc: string;                  // ISO-8601 UTC
  updatedAtUtc: string;                  // ISO-8601 UTC

  // Station & Operator Identity
  stationCallsign: string;               // e.g. "N7URH" (used in ADIF STATION_CALLSIGN & Cabrillo CALLSIGN)
  operatorCallsign: string;              // e.g. "N7URH" (used in ADIF OPERATOR)
  myGrid: string;                        // 4- or 6-char Maidenhead grid, e.g. "CN87tq"
  myState: string;                       // 2-letter state/province, e.g. "WA"
  myCountyExchanges: string[];           // Sent contest exchange(s), e.g. ["KING"] or ["KING", "SNO"] for county line

  // Active POTA Multi-Park Configuration (1 to 4 simultaneous parks)
  activeMyParks: ParkReferenceConfig[];  // Max length 4

  // Contest Configuration
  contestId: string;                     // References ContestDefinition.id (e.g. "wa-salmon-run")
  operatorLocationType: OperatorLocationType; // "IN_STATE" | "OUT_OF_STATE"
  rolloverOverride: RolloverOverride;    // "AUTO" | "FORCE_CONTEST" | "FORCE_POTA_ONLY"

  // Cabrillo Header Metadata
  cabrilloMeta: {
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
  };
}

export interface ParkReferenceConfig {
  ref: string;           // Canonical POTA reference, e.g. "US-0001"
  name?: string;         // Optional friendly label, e.g. "Mount Rainier NP"
  stateDesignator?: string; // Optional state suffix for multi-state parks (e.g. "WA")
}
```

### 2.3 `QsoRecord` (Canonical Single-Row QSO Model)

> **Key Design Principle**: One on-air contact = **one** `QsoRecord` in IndexedDB.
> - County-line contacts store all received counties in `contestExchanges: string[]` (expanded only in the Contest Engine & Cabrillo Exporter, never duplicated in POTA ADIF).
> - Multi-park activations and multi-park P2P contacts store arrays in `myParks: string[]` and `theirParks: string[]` (expanded via Cartesian product `myParks × theirParks` only in the POTA Progress Engine & ADIF Exporter, never duplicated in Cabrillo).

```ts
export interface QsoRecord {
  id: string;                      // UUID v4
  sessionId: string;               // Foreign key -> ActivationSession.id
  seq: number;                     // Monotonic display sequence number within session (1, 2, 3...)

  // Timestamps (UTC)
  timestampUtc: string;            // ISO-8601 UTC, e.g. "2026-09-19T18:42:15.000Z"
  qsoDateUtc: string;              // Derived "YYYYMMDD" UTC (indexed for POTA daily 10-QSO threshold & file split)
  timeOnUtc: string;               // Derived "HHMMSS" UTC

  // Contact RF Parameters
  callsign: string;                // Normalized uppercase, e.g. "K7ABC" or "W7DX"
  freqKhz: number;                 // Frequency in kHz, e.g. 14255.0 (exported as 14.2550 MHz in ADIF, 14255 in Cabrillo)
  band: Band;                      // e.g. "20m"
  mode: AdifMode;                  // e.g. "SSB", "CW", "FT8"
  submode?: string;                // e.g. "USB", "LSB" (optional ADIF SUBMODE)
  contestModeGroup: ContestModeGroup; // Mapped bucket: "CW" | "PH" | "DIG"

  // Signal Reports
  rstSent: string;                 // e.g. "59" or "599"
  rstRcvd: string;                 // e.g. "59" or "599"

  // Contest Exchange & County-Line Handling
  sentExchanges: string[];         // Snapshot of operator's sent exchange(s) at log time, e.g. ["KING"]
  exchangeRaw: string;             // Exact user input, e.g. "KNG/SNO" or "OR" or "DX"
  contestExchanges: string[];      // Normalized canonical codes, e.g. ["KING", "SNO"] or ["OR"] or ["DX"]

  // Mode & Eligibility Flags (Rollover Engine)
  logMode: LogMode;                // "CONTEST_POTA" | "POTA_ONLY"
  contestEligible: boolean;        // true => included in Contest Scoring & Cabrillo; false => excluded
  loggedViaOverride?: RolloverOverride; // Records if operator had a manual override active

  // Multi-Park & P2P Handling
  myParks: string[];               // Snapshot of active My Park(s) at log time (1..4), e.g. ["US-0001", "US-0002"]
  theirParks: string[];            // Parsed P2P park ref(s) (0..N), e.g. ["US-3159", "US-4557"]
  isP2P: boolean;                  // Derived: theirParks.length > 0

  // Enriched Metadata (from Callsign Lookup or Manual Notes)
  name?: string;
  grid?: string;
  state?: string;                  // ADIF STATE if known
  county?: string;                 // ADIF CNTY if known
  bearingDeg?: number;
  distanceKm?: number;
  notes?: string;

  // Audit & Soft Delete
  createdAtUtc: string;
  updatedAtUtc: string;
  deletedAtUtc?: string | null;    // Soft-delete timestamp (supports instant Undo)
}
```

### 2.4 `CallbookCacheEntry` (Local Callsign Lookup Cache)

```ts
export interface CallbookCacheEntry {
  callsign: string;          // Primary key (uppercase)
  name?: string;
  grid?: string;             // Maidenhead grid square
  state?: string;
  county?: string;
  country?: string;
  dxcc?: number;
  lat?: number;
  lon?: number;
  source: 'LOCAL' | 'MOCK' | 'HAMDB' | 'QRZ';
  fetchedAtUtc: string;      // ISO-8601 UTC (for TTL refresh when online)
}
```

---

## 3. IndexedDB (Dexie.js) Schema

```ts
// Database Name: "PotaContesterDB" (v1)
export const DB_STORES_V1 = {
  sessions: 'id, contestId, updatedAtUtc',
  qsos: [
    'id',
    'sessionId',
    '[sessionId+seq]',
    '[sessionId+timestampUtc]',
    '[sessionId+callsign]',
    '[sessionId+qsoDateUtc]',
    '[sessionId+contestEligible]',
    '*myParks',        // MultiEntry index for fast per-park POTA queries
    '*theirParks',     // MultiEntry index for fast P2P queries
  ].join(', '),
  contests: 'id, name',
  callbookCache: 'callsign, fetchedAtUtc',
  settings: 'key',     // Key-value store for theme, rig bridge config, QRZ credentials, UI prefs
};
```

---

## 4. JSON Contest Rule Definition Schema

Contest rules are pure declarative JSON documents stored in the `contests` table (with built-in definitions bundled in `src/data/contests/` and user-importable `.json` files).

### 4.1 TypeScript Interface (`ContestDefinition`)

```ts
export interface ContestDefinition {
  schemaVersion: 1;
  id: string;                          // Unique slug, e.g. "wa-salmon-run-2026"
  name: string;                        // Display name, e.g. "Washington Salmon Run"
  shortName: string;                   // Compact header badge, e.g. "WA Salmon Run"
  cabrilloContestName: string;         // Official Cabrillo CONTEST: tag, e.g. "WA-SALMON-RUN"
  homeState: string;                   // e.g. "WA"

  // Contest Window (UTC ISO-8601)
  window: {
    startUtc: string;                  // e.g. "2026-09-19T16:00:00Z"
    endUtc: string;                    // e.g. "2026-09-20T23:59:59Z"
    breakWindowsUtc?: Array<{          // Optional overnight/off-air break windows (e.g., WA Salmon Run 07:00Z–16:00Z)
      startUtc: string;
      endUtc: string;
      label?: string;
    }>;
  };

  // Permitted Contest Bands & Modes
  allowedBands: Band[];
  modeGroupMapping: Record<AdifMode, ContestModeGroup>;

  // QSO Scoring Rules
  scoring: {
    pointsByModeGroup: Record<ContestModeGroup, number>; // e.g. { CW: 3, DIG: 3, PH: 2 }
    dupeScope: 'BAND_AND_MODE_GROUP' | 'BAND_AND_MODE' | 'BAND_ONLY';
    multiplierScope: 'ONCE_PER_CONTEST' | 'PER_BAND' | 'PER_MODE_GROUP';
    formula: 'POINTS_TIMES_MULTS_PLUS_BONUS';
  };

  // County-Line Splitting Configuration
  countyLine: {
    enabled: boolean;
    delimiters: string[];              // e.g. ["/", "+", ","]
    maxCountiesPerQso: number;         // e.g. 4
    expandInCabrillo: boolean;         // true => emit 1 Cabrillo QSO line per county
    deduplicateInPota: boolean;        // true => keep as 1 QSO in POTA ADIF
  };

  // Multipliers Dictionary
  multipliers: {
    counties: MultiplierItem[];        // Home-state counties (e.g., 39 WA counties)
    statesProvinces: StateProvinceMultiplierItem[]; // US States + DC + Canadian Provinces/Territories
    dxPolicy: {
      enabledForInState: boolean;      // true for WA Salmon Run (WA stations count DXCC)
      enabledForOutOfState: boolean;   // false for WA Salmon Run
      maxDxMultipliers: number | null; // e.g. 10 for WA Salmon Run; null = unlimited
      dxExchangeToken: string;         // e.g. "DX"
    };
  };

  // Bonus Stations
  bonusStations: Array<{
    callsign: string;                  // e.g. "W7DX"
    points: number;                    // e.g. 500
    scope: 'ONCE_PER_CONTEST' | 'ONCE_PER_MODE_GROUP' | 'ONCE_PER_BAND';
    description?: string;
  }>;

  // Cabrillo Formatting Metadata
  cabrillo: {
    qsoLineFormat: 'STATE_QSO_PARTY_STANDARD';
    defaultSentRstByModeGroup: Record<ContestModeGroup, string>;
  };
}

export interface MultiplierItem {
  code: string;        // Canonical Cabrillo abbreviation, e.g. "KING", "GRAY", "SNO"
  name: string;        // Full display name, e.g. "King", "Grays Harbor", "Snohomish"
  aliases?: string[];  // Accepted shorthand inputs, e.g. ["KNG"] -> canonicalizes to "KING"
}

export interface StateProvinceMultiplierItem extends MultiplierItem {
  region: 'US' | 'CA';
  callArea: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | 'VE';
}
```

### 4.2 Reference Example: Washington Salmon Run (`wa-salmon-run.json` excerpt)

```json
{
  "schemaVersion": 1,
  "id": "wa-salmon-run-2026",
  "name": "Washington State Salmon Run",
  "shortName": "WA Salmon Run",
  "cabrilloContestName": "WA-SALMON-RUN",
  "homeState": "WA",
  "window": {
    "startUtc": "2026-09-19T16:00:00Z",
    "endUtc": "2026-09-20T23:59:59Z",
    "breakWindowsUtc": [
      {
        "startUtc": "2026-09-20T07:00:00Z",
        "endUtc": "2026-09-20T16:00:00Z",
        "label": "Overnight Break"
      }
    ]
  },
  "allowedBands": ["160m", "80m", "40m", "20m", "15m", "10m", "6m"],
  "modeGroupMapping": {
    "CW": "CW",
    "SSB": "PH",
    "FM": "PH",
    "AM": "PH",
    "RTTY": "DIG",
    "PSK": "DIG",
    "FT8": "DIG",
    "FT4": "DIG",
    "MFSK": "DIG",
    "DATA": "DIG"
  },
  "scoring": {
    "pointsByModeGroup": { "CW": 3, "DIG": 3, "PH": 2 },
    "dupeScope": "BAND_AND_MODE_GROUP",
    "multiplierScope": "ONCE_PER_CONTEST",
    "formula": "POINTS_TIMES_MULTS_PLUS_BONUS"
  },
  "countyLine": {
    "enabled": true,
    "delimiters": ["/", "+", ","],
    "maxCountiesPerQso": 4,
    "expandInCabrillo": true,
    "deduplicateInPota": true
  },
  "multipliers": {
    "counties": [
      { "code": "ADA",  "name": "Adams" },
      { "code": "ASO",  "name": "Asotin" },
      { "code": "BEN",  "name": "Benton" },
      { "code": "CHE",  "name": "Chelan" },
      { "code": "CLAL", "name": "Clallam",      "aliases": ["CLA"] },
      { "code": "CLAR", "name": "Clark",        "aliases": ["CLK"] },
      { "code": "COL",  "name": "Columbia" },
      { "code": "COW",  "name": "Cowlitz" },
      { "code": "DOU",  "name": "Douglas" },
      { "code": "FER",  "name": "Ferry" },
      { "code": "FRA",  "name": "Franklin" },
      { "code": "GAR",  "name": "Garfield" },
      { "code": "GRAN", "name": "Grant",        "aliases": ["GRA"] },
      { "code": "GRAY", "name": "Grays Harbor", "aliases": ["GYS", "GH"] },
      { "code": "ISL",  "name": "Island" },
      { "code": "JEFF", "name": "Jefferson",    "aliases": ["JEF"] },
      { "code": "KING", "name": "King",         "aliases": ["KNG"] },
      { "code": "KITS", "name": "Kitsap",       "aliases": ["KIT"] },
      { "code": "KITT", "name": "Kittitas",     "aliases": ["KTS"] },
      { "code": "KLI",  "name": "Klickitat" },
      { "code": "LEW",  "name": "Lewis" },
      { "code": "LIN",  "name": "Lincoln" },
      { "code": "MAS",  "name": "Mason" },
      { "code": "OKA",  "name": "Okanogan" },
      { "code": "PAC",  "name": "Pacific" },
      { "code": "PEND", "name": "Pend Oreille", "aliases": ["PEN"] },
      { "code": "PIE",  "name": "Pierce" },
      { "code": "SAN",  "name": "San Juan" },
      { "code": "SKAG", "name": "Skagit",       "aliases": ["SKA"] },
      { "code": "SKAM", "name": "Skamania",     "aliases": ["SKM"] },
      { "code": "SNO",  "name": "Snohomish" },
      { "code": "SPO",  "name": "Spokane" },
      { "code": "STE",  "name": "Stevens" },
      { "code": "THU",  "name": "Thurston" },
      { "code": "WAH",  "name": "Wahkiakum" },
      { "code": "WAL",  "name": "Walla Walla" },
      { "code": "WHA",  "name": "Whatcom" },
      { "code": "WHI",  "name": "Whitman" },
      { "code": "YAK",  "name": "Yakima" }
    ],
    "statesProvinces": [
      { "code": "WA", "name": "Washington", "region": "US", "callArea": "7" },
      { "code": "OR", "name": "Oregon",     "region": "US", "callArea": "7" },
      { "code": "BC", "name": "British Columbia", "region": "CA", "callArea": "VE" }
    ],
    "dxPolicy": {
      "enabledForInState": true,
      "enabledForOutOfState": false,
      "maxDxMultipliers": 10,
      "dxExchangeToken": "DX"
    }
  },
  "bonusStations": [
    {
      "callsign": "W7DX",
      "points": 500,
      "scope": "ONCE_PER_MODE_GROUP",
      "description": "WWDXC Bonus Station (500 pts per mode, max 1000)"
    }
  ],
  "cabrillo": {
    "qsoLineFormat": "STATE_QSO_PARTY_STANDARD",
    "defaultSentRstByModeGroup": { "CW": "599", "DIG": "599", "PH": "59" }
  }
}
```

---

## 5. Deterministic Projection Examples (Dual-Export Verification)

### Example QSO Logged in Dual Mode
- **Station**: `N7URH` (Sent Exchange: `["KING"]`)
- **Active My Parks**: `["US-0001", "US-0002"]` (2-fer)
- **Worked Callsign**: `K7ABC` on `20m` (`14255.0 kHz`), `SSB` (`USB`), `59 / 59`
- **Exchange Input**: `KNG/SNO` → canonicalized `contestExchanges: ["KING", "SNO"]`
- **Their Park (P2P)**: `US-3159, US-4557` → `theirParks: ["US-3159", "US-4557"]`
- **Timestamp**: `2026-09-19T18:42:15Z` (`CONTEST_POTA`)

### 5.1 Cabrillo Export Output (County-Line Expanded, Parks Ignored)
Produces **2** `QSO:` lines (1 per county; NOT duplicated for multi-park P2P):
```text
QSO: 14255 PH 2026-09-19 1842 N7URH         59  KING   K7ABC         59  KING
QSO: 14255 PH 2026-09-19 1842 N7URH         59  KING   K7ABC         59  SNO
```

### 5.2 POTA ADIF Export Output (Multi-Park Split + P2P Cartesian Product, County-Line Deduplicated)
Produces **2 separate files**, each containing **2** ADIF records (`2 myParks × 2 theirParks = 4 total P2P records`; NOT duplicated for county-line):

- **File 1**: `N7URH@US-0001-20260919.adi`
  - Row 1: `MY_SIG=POTA`, `MY_SIG_INFO=US-0001`, `SIG=POTA`, `SIG_INFO=US-3159`
  - Row 2: `MY_SIG=POTA`, `MY_SIG_INFO=US-0001`, `SIG=POTA`, `SIG_INFO=US-4557`
- **File 2**: `N7URH@US-0002-20260919.adi`
  - Row 1: `MY_SIG=POTA`, `MY_SIG_INFO=US-0002`, `SIG=POTA`, `SIG_INFO=US-3159`
  - Row 2: `MY_SIG=POTA`, `MY_SIG_INFO=US-0002`, `SIG=POTA`, `SIG_INFO=US-4557`

### 5.3 Post-Rollover QSO (Logged after `endUtc`)
- Stamped `logMode: "POTA_ONLY"`, `contestEligible: false`.
- **Cabrillo Export**: Excluded completely.
- **POTA ADIF Export**: Included in `N7URH@US-0001-20260919.adi` and `N7URH@US-0002-20260919.adi` (or `...-20260920.adi` if after `00:00 UTC`).
