# POTAcontester — Product & Technical Specification

> Single-screen, keyboard-first Amateur Radio Contest & Parks on the Air (POTA) logging web application combining the dense single-dashboard ergonomics of **N3FJP State QSO Party** loggers with the field-ready simplicity of **HAMRS**.

---

## 1. Goals & Core Principles

1. **Zero Floating Windows**: Everything lives in a single, fixed, responsive viewport grid (`100dvh`) with no pop-up modals interrupting QSO entry.
2. **Keyboard-First Velocity**: An operator can log continuous contest/POTA runs without touching a mouse — auto-uppercase inputs, `Tab`/`Space` fast-advancement, `Enter` to log, `Esc` to clear, and hotkeys for mode/band/focus.
3. **Local-First & Offline-Capable**: All QSOs, contest definitions, session settings, and callbook cache entries persist locally in the browser (IndexedDB via Dexie.js). Zero server dependency in the field.
4. **Seamless Contest → POTA Rollover**: Operates in Dual Mode (`CONTEST + POTA`) inside the contest window and automatically transitions to `POTA_ONLY` at the exact UTC second the contest ends — without stealing focus or dropping a keystroke.
5. **Lossless Multi-Park & County-Line Modeling**: Every contact is stored once as a canonical QSO record. Contest county-line expansion and POTA multi-park / multi-P2P Cartesian expansion are computed deterministically at scoring and export time.

---

## 2. Technology Stack

| Layer | Choice | Rationale |
| :--- | :--- | :--- |
| Framework | React 19 + TypeScript + Vite | Fast HMR, strict type safety, zero-config static builds |
| Styling | Tailwind CSS v4 | Utility-first fixed dashboard grid, clean Light/Dark theme tokens |
| Local Persistence | IndexedDB via **Dexie.js** | Offline-first, reactive queries (`useLiveQuery`), works on any static host/GitHub Pages without COOP/COEP headers; abstracted behind a `LogRepository` interface for optional future SQLite/OPFS swap |
| Ephemeral UI State | Zustand | Sub-millisecond keystroke updates, clock ticks, active entry form, dupe/lookup strips, and rig bridge state |
| ZIP Packaging (Multi-File Export) | `fflate` (tiny, zero-dep) | Bundles multi-park / multi-UTC-day POTA `.adi` files into a single download (plus individual file download buttons) |
| Testing | Vitest + Testing Library | Unit tests for Contest Rule Engine, County-Line Splitter, POTA Cartesian Expander, Cabrillo Exporter, ADIF Exporter, and UTC Rollover |

---

## 3. UI/UX Dashboard Architecture (N3FJP-Inspired Single Grid)

### 3.1 Viewport Grid Structure

```text
+---------------------------------------------------------------------------------------------------+
| TOP HEADER BAR: Callsign (N7URH) | Freq / Band / Mode | CAT Stub | UTC Clock | Contest Badge/Mode |
|                 My Park(s) [US-0001, US-0002] | Theme | Session/Contest Config | Export Actions   |
+---------------------------------------------------------------------------------------------------+
| [Optional Non-Intrusive Alert Banner: e.g. "Contest Window Ended — Switched to POTA-Only Mode"]   |
+---------------------------------------------------------------------------------------------------+
| PRIMARY QSO ENTRY BAR (Keyboard-First):                                                           |
| [ Callsign ] [ Sent RST ] [ Rcvd RST ] [ Exchange (Cty/St/DX) ] [ Their Park(s) ] [ Notes ] [LOG] |
| LIVE POSSIBLE DUPES BANNER (Band, Mode, Exchange, Contest vs POTA-Only badge)                     |
| LIVE CALLSIGN LOOKUP STRIP (Name | Grid | Bearing | Distance | Entity/State | Lookup Source)      |
+-------------------------------------------------------+-----------------------+-------------------+
| MAIN LOG TABLE (Center-Left)                          | MULTIPLIERS PANEL     | LIVE STATS BOX    |
| Quick Filters: All | Contest | POTA | P2P | Search    | (Center-Right)*       | (Right)           |
|                                                       | - Counties Worked vs  | - Rate (20m/60m)  |
| Live scrolling table of recent QSOs                   |   Counties Remaining  | - Total QSOs      |
| - Inline click-to-edit (no modal)                     | - States / Provinces  | - Multipliers     |
| - Color-coded badges:                                 |   Worked Grid         | - Contest Score   |
|   [CONTEST+POTA] [POTA ONLY] [P2P] [CTY-LINE]         |   (0–9 Call Areas)    | - POTA Activation |
|                                                       |                       |   Progress Bars   |
|                                                       | *Collapses/dims on    |   (x/10 per park) |
|                                                       |  POTA-Only rollover   |                   |
+-------------------------------------------------------+-----------------------+-------------------+
```

### 3.2 Themes
- **Classic Light (N3FJP-Inspired)**: Crisp neutral gray/slate surfaces, high-contrast black monospace inputs, distinct green/amber/red status badges for bright daylight readability.
- **Field Dark**: Deep charcoal/slate surfaces (`#0f1419`), high-contrast off-white text, vivid cyan/emerald/amber badges engineered for low glare during evening/portable battery operation.

### 3.3 Top Header Bar
- **Active Callsign**: Default `N7URH` (inline click to configure station callsign, operator callsign, My Grid, My State, My County/County-Line, and Contest Location type).
- **Frequency / Band / Mode Selector**:
  - Editable frequency input in kHz (e.g., `14255.0` or `14.255` MHz auto-normalized) synced automatically with Band (`160m`, `80m`, `60m`, `40m`, `30m`, `20m`, `17m`, `15m`, `12m`, `10m`, `6m`, `2m`).
  - Mode selector (`CW`, `SSB`, `DIG`, `FM`, with submode awareness e.g., `USB`/`LSB`/`FT8`/`RTTY`). Changing mode updates default RST (`599` for CW/DIG, `59` for SSB/FM).
  - **CAT / Hamlib Bridge Stub**: Status pill (`RIG: MANUAL` / `RIG: SIM` / `RIG: WS` / `RIG: SERIAL`) wired to a clean `RigBridgeAdapter` interface supporting WebSocket (`rigctld` proxy), Web Serial stub, and an in-app simulated VFO mode for testing.
- **UTC Clock**: High-visibility live UTC clock (`YYYY-MM-DD HH:MM:SS UTC`), synchronized to system clock with optional simulated clock offset for testing rollover behavior.
- **Contest Clock & Status Badge**:
  - Shows active contest name (e.g., `WA Salmon Run`), live countdown (`STARTS IN HH:MM:SS` / `ENDS IN HH:MM:SS` / `ENDED`), and active logging mode badge (`CONTEST + POTA` or `POTA ONLY`).
  - **Manual Override Toggle**: 3-state selector (`AUTO` / `FORCE CONTEST` / `FORCE POTA-ONLY`) with clear visual indicator whenever an override is active.
- **Active My Park(s) Selector (1–4 Parks)**:
  - Compact pill bar displaying 1 to 4 simultaneous POTA park references (e.g., `US-0001`, `US-0002`).
  - Inline `+ Add Park` / `×` removal with format validation (e.g., `US-0001`, `CA-1234`, `K-0001`) and optional multi-state designator (e.g., `US-0680@NY` or per-park state metadata).
  - Adding/removing parks affects only subsequent QSOs; previously logged QSOs retain their snapshotted `myParks` array.

### 3.4 Primary QSO Entry Bar (Keyboard-First)
- **Field Order**: `Callsign` → `Sent RST` → `Rcvd RST` → `Exchange (County / State / DX)` → `Their Park (P2P)` → `Notes`.
- **Keyboard Ergonomics**:
  - Auto-uppercase for `Callsign`, `Exchange`, and `Their Park`.
  - `Space` fast-advancement: From `Callsign`, pressing `Space` jumps directly to `Exchange` (skipping pre-filled default `Sent RST` / `Rcvd RST`, matching N3FJP run-mode ergonomics). Pressing `Tab` steps through every field including RST for manual signal report edits.
  - `Enter`: Validates and logs QSO immediately from any field, clears entry inputs, keeps active Band/Mode/My Parks, and returns focus to `Callsign`.
  - `Esc`: Clears all current entry fields and returns focus to `Callsign` (or cancels an active inline log row edit).
  - `Alt+1..4` / `F`-key shortcuts (documented in compact key-hint footer): Jump to Callsign, toggle Mode, open Export drawer/bar, focus Log Search.
- **Inline Validation**:
  - Requires valid Callsign.
  - During `CONTEST + POTA`, highlights whether the entered `Exchange` matches a valid county/state/province/DX in the loaded contest JSON (supports county-line syntax like `KING/SNO` or `KNG+SNO` and warns on unrecognized abbreviations without hard-blocking non-standard entries if forced).
  - Validates P2P park references in `Their Park` (supports comma, space, or slash-separated multi-park P2P strings like `US-3159, US-4557`).

### 3.5 Live Possible Dupes Banner
Directly beneath the QSO Entry Bar (fixed height strip so the layout never jumps):
- Updates on every keystroke once Callsign length ≥ 2.
- Displays matching previous QSOs (exact match first, then partial matches) showing:
  - Callsign, UTC time, Band, Mode, Exchange, Their Park(s), and mode tag (`CONTEST + POTA` or `POTA ONLY`).
- **Smart Dupe Classification**:
  - `EXACT CONTEST DUPE` (red alert): Same callsign + same band + same contest mode group within contest window (unless county-line adds an unworked county).
  - `WORKED OTHER BAND/MODE` (amber info): Valid new contest QSO if band/mode differs per contest rules.
  - `POTA DUPE (TODAY)` (orange warning): Same callsign + same band + same mode on the same UTC date for POTA (note: P2P on a new park ref is still valid!).

### 3.6 Live Callsign Lookup Strip
Directly beneath the Dupes Banner:
- Displays `Name`, `Grid`, `Bearing (°)`, `Distance (mi / km)`, `State / Entity`, and `Source` (`LOCAL CACHE` / `MOCK` / `HAMDB` / `QRZ`).
- Pluggable `CallbookProvider` interface:
  1. IndexedDB local cache (instant, offline).
  2. Built-in offline prefix/DXCC & US call-area resolver + optional sample/local callbook JSON import.
  3. Optional external API hook (HamDB / QRZ XML API key stored locally in settings, disabled gracefully when offline).
- Calculates great-circle bearing and distance using Haversine/spherical trigonometry from operator's `myGrid` to the looked-up station's grid square.

### 3.7 Main Log Table (Center-Left)
- Scrollable high-density table (newest QSO at top by default).
- Columns: `#`, `UTC`, `Callsign`, `Freq/Band`, `Mode`, `RST S/R`, `Exchange`, `My Park(s)`, `Their Park (P2P)`, `Badges`, `Notes`, `Actions`.
- **Inline Click-to-Edit**: Clicking any row expands an inline edit row inside the table (no modal) allowing edits to Callsign, RST, Exchange, Band/Freq, Mode, My Park(s), Their Park(s), Notes, or `Contest Eligible` flag, plus soft-delete with Undo. Saving immediately recalculates multipliers, score, dupes, and POTA progress.
- **Badges**:
  - `CONTEST + POTA` (emerald/blue)
  - `POTA ONLY` (teal/amber)
  - `P2P` (purple)
  - `CTY-LINE ×N` (indigo — shown when a QSO expands into N contest county entries)
  - `BONUS` (gold — e.g., `W7DX`)
  - `DUPE` (red — 0 contest points)
- **Quick Filter Toggle**: `All` | `Contest` | `POTA Only` | `P2P` + text search input.

### 3.8 Multipliers Panel (Center-Right)
Visible during Contest Mode; collapses/dims gracefully when rolled over to POTA-Only Mode (expanding the Main Log Table & POTA Stats):
- **Split County Lists** (driven by JSON contest definition):
  - **Counties Worked** (with count badge & QSO count per county)
  - **Counties Remaining** (compact multi-column grid of abbreviations, hover shows full county name)
- **States / Provinces Worked Grid (0–9 Call Areas)**:
  - Color-coded compact grid grouped by US call areas (`0`–`9`), plus `VE` (Canadian Provinces/Territories) and `DX` entity counter (e.g., `3 / 10 DX`).
  - Unworked = muted neutral; Worked = crisp high-contrast highlight.

### 3.9 Live Stats Box (Right)
- **Rate Meter**:
  - `Last 20m`: QSOs/hr (`count_last_20m * 3`)
  - `Last 60m`: QSOs/hr (`count_last_60m`)
- **Contest Totals** (dimmed or summarized in POTA-Only Mode):
  - Contest QSOs (raw & expanded county-line count)
  - QSO Points (CW/Dig vs Phone breakdown)
  - Multipliers (Counties + States/Provinces + DX)
  - Bonus Points
  - **Total Contest Score** = `(QSO Points × Total Multipliers) + Bonus Points`
- **POTA Activation Progress Bars**:
  - One progress bar per active park in `myParks` (1–4 bars) for the **current UTC date**.
  - Tracks unique valid POTA QSOs toward the **10-QSO activation threshold** (e.g., `US-0001: 8 / 10` → turns emerald `ACTIVATED (14 QSOs)` once ≥ 10).
  - Also displays total P2P QSOs (and expanded P2P credit count).

---

## 4. Core Logic Specification

### 4.1 Contest Rule Engine (JSON-Driven)
- Contests are defined as standalone JSON files (bundled with **Washington Salmon Run** as the default reference definition, plus ability to import custom JSON contest files).
- Supports:
  - UTC start/end window (`startUtc`, `endUtc` in ISO-8601 UTC).
  - Operator location mode (`IN_STATE` vs `OUT_OF_STATE`) determining valid multiplier sets.
  - Per-mode-group scoring (e.g., `CW`: 3 pts, `DIG`: 3 pts, `PH`: 2 pts).
  - Per-band / per-mode-group dupe rules.
  - Multiplier dictionaries with canonical abbreviations, display names, and input aliases (e.g., `KNG` → `KING`, `GYS` → `GRAY`, `CLK` → `CLAR`).
  - **County-Line Splitting**:
    - Input like `KNG/SNO`, `KING+SNO`, or `KING/SNO/SKAG` splits on configured delimiters (`["/", "+", ","]`), normalizes each token through alias lookup, and stores `contestExchanges: ["KING", "SNO"]` on the single QSO record.
    - Contest scoring & multiplier engine iterates over each county in `contestExchanges` (producing 2 contest QSO credits and up to 2 county multipliers).
    - POTA engine ignores `contestExchanges` and treats the QSO as **1 single contact** per `(myPark, theirPark)` pair, avoiding POTA log bloat/duplication.
  - Bonus stations (e.g., `W7DX` awarding flat bonus points per mode group, unmultiplied).

### 4.2 Automatic Contest-to-POTA Transition
- A 1-second UTC clock ticker evaluates effective logging mode:
  - If `modeOverride === 'FORCE_CONTEST'` → `CONTEST_POTA`
  - If `modeOverride === 'FORCE_POTA_ONLY'` → `POTA_ONLY`
  - If `modeOverride === 'AUTO'`:
    - `nowUtc >= startUtc && nowUtc < endUtc` → `CONTEST_POTA`
    - Otherwise (`nowUtc < startUtc` or `nowUtc >= endUtc`) → `POTA_ONLY`
- **Exact Rollover Event** (transition from `CONTEST_POTA` → `POTA_ONLY` when `nowUtc >= endUtc`):
  1. Triggers a non-intrusive dismissible banner below the header:
     > `"Contest Window Ended — Switched to POTA-Only Mode"`
  2. Automatically collapses/dims the Contest Multipliers panel so the Main Log Table and POTA Stats expand.
  3. All subsequent QSOs are stamped with `logMode: 'POTA_ONLY'` and `contestEligible: false`.
  4. Never clears the active QSO entry inputs or steals keyboard focus.

### 4.3 Multi-Activation POTA & Dual-Export Engine

#### A. Cabrillo v3.0 Export (`.cbr` / `.log`)
- **Inclusion Filter**: Only non-deleted QSOs with `contestEligible === true` (i.e., logged in `CONTEST_POTA` mode / valid window, or manually included via override).
- **County-Line Expansion**:
  - If a QSO has `contestExchanges: ["KING", "SNO"]` (received county line) and operator `sentExchange` has `["PIERCE"]` (or operator is on a county line `["KING", "PIE"]`), generates the Cartesian expansion of `sentExchanges × contestExchanges` as separate `QSO:` lines in chronological order.
- **Formatting**: Standard Cabrillo v3.0 headers (`START-OF-LOG: 3.0`, `CONTEST`, `CALLSIGN`, `LOCATION`, `CATEGORY-*`, `CLAIMED-SCORE`, `OPERATORS`, `CREATED-BY`, `SOAPBOX`, `QSO:`, `END-OF-LOG:`).
- **Filename**: `<CALLSIGN>_<CONTEST_ID>_<YYYYMMDD>.cbr` (e.g., `N7URH_WA-SALMON-RUN_20260919.cbr`).

#### B. POTA ADIF 3.1.4 Export (`.adi`)
- **Inclusion Filter**: All non-deleted QSOs (both `CONTEST_POTA` and `POTA_ONLY`) that have ≥ 1 park in `myParks`.
- **Multi-Park File Splitting & UTC-Day Grouping**:
  - Groups QSOs by `(myPark, utcDateYYYYMMDD)` so multi-park activations (2-fer, 3-fer, 4-fer) and activations crossing `00:00 UTC` automatically produce separate compliant `.adi` files.
  - **Filename Convention**: `<CALLSIGN>@<PARKREF>-<YYYYMMDD>.adi` (e.g., `N7URH@US-0001-20260919.adi`, `N7URH@US-0002-20260919.adi`; slashes in portable callsigns sanitized per POTA upload norms).
- **Multi-Park P2P Cartesian Expansion**:
  - Within each `(myPark, utcDate)` file:
    - If `theirParks` is empty: emits **1** ADIF QSO record with `<MY_SIG:4>POTA` and `<MY_SIG_INFO:...><myPark>` (plus `<MY_POTA_REF:...>`).
    - If `theirParks` has `M` parks (e.g., `["US-3159", "US-4557"]`): emits **`M`** ADIF QSO records — one per `theirPark` — each with `<MY_SIG:4>POTA`, `<MY_SIG_INFO:...><myPark>`, `<SIG:4>POTA`, and `<SIG_INFO:...><theirPark>` (plus `<POTA_REF:...>`).
  - Across `N` active `myParks` and `M` `theirParks`, this yields the exact `N × M` Cartesian product across `N` files × `M` rows per file.
- **Export UX**: One-click Export panel/bar allows downloading:
  - Single Cabrillo `.cbr` file
  - All POTA `.adi` files as a single `.zip` OR individual `.adi` downloads per park/UTC day
  - Full session backup `.json` (lossless round-trip restore)

---

## 5. Implementation Roadmap

1. **Phase 1 (Current)**: Finalize and confirm `SPEC.md` and `SCHEMA.md` (data model for QSOs, multi-park activations, and JSON contest definitions).
2. **Phase 2**: Scaffold Vite + React + TypeScript + Tailwind CSS project, Dexie.js IndexedDB store, Zustand session store, and Washington Salmon Run JSON contest rules.
3. **Phase 3**: Implement Core Engines (Contest Scoring & County-Line Engine, Automatic UTC Rollover Controller, POTA Multi-Park Progress Engine, Cabrillo v3.0 Exporter, POTA ADIF 3.1.4 Exporter) with full Vitest unit test coverage.
4. **Phase 4**: Build the N3FJP-inspired Single-Screen Dashboard UI (Header, Keyboard-First Entry Bar, Live Dupes & Lookup Strips, Inline-Editable Main Log Table, Collapsible Multipliers Panel, Live Stats & POTA Progress Box, Light/Dark Themes, CAT Stub).
5. **Phase 5**: End-to-end verification (keyboard flow, rollover simulation, county-line Cabrillo output, multi-park P2P ADIF output) & GitHub repository setup.
