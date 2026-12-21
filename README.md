# POTAcontester

Single-screen, keyboard-first Amateur Radio Contest & Parks on the Air (POTA) logging web application built with **React + TypeScript + Tailwind CSS** and local-first **IndexedDB (Dexie.js)** persistence. Inspired by the dense single-dashboard ergonomics of **N3FJP State QSO Party** loggers and the field-ready simplicity of **HAMRS**.

## Features

- **Single-Screen Dashboard (Zero Floating Windows)**: Fixed viewport grid with Classic Light and Field Dark high-contrast themes.
- **Keyboard-First QSO Entry**: `Callsign → Sent RST → Rcvd RST → Exchange (County/State/DX) → Their Park (P2P) → Notes` with auto-uppercase, `Space` fast-advancement (Callsign → Exchange), `Tab` step-through, `Enter` to log, `Esc` to clear, and `Alt+C` focus callsign.
- **Live Possible Dupes & Callbook Lookup**: Instant Contest & POTA dupe strip plus Maidenhead grid bearing/distance calculation (local IndexedDB cache, offline callbook/prefix resolver, optional HamDB online hook).
- **JSON-Driven Contest Engine**: Ships with **Washington State Salmon Run** (all 39 WA counties with shorthand aliases like `KNG` → `KING`, `0–9`/`VE` call-area state/province grid, `W7DX` bonus points, and county-line splitting for `KNG/SNO` or `KNG+SNO`).
- **Automatic Contest → POTA Rollover**: Logs in Dual Mode (`CONTEST + POTA`) during the UTC window and switches automatically to `POTA_ONLY` at `endUtc` with a non-intrusive banner, collapsing the Contest Multipliers panel to expand the Log Table & POTA stats, plus `AUTO` / `FORCE CONTEST` / `FORCE POTA-ONLY` overrides.
- **Multi-Park Activation & Dual Export**:
  - Supports 1–4 simultaneous active parks (`US-0001`, `US-0002`, …) with per-park 10-QSO UTC-day activation progress bars.
  - **Cabrillo v3.0 (`.cbr`)**: Exports only valid contest-window QSOs, expanding county-line contacts into separate `QSO:` lines.
  - **POTA ADIF 3.1.4 (`.adi` / `.zip`)**: Exports all QSOs (contest + post-contest), split into `CALLSIGN@PARKREF-YYYYMMDD.adi` files with `MY_SIG=POTA`, `MY_SIG_INFO`, `SIG=POTA`, `SIG_INFO`, and full `myParks × theirParks` P2P Cartesian expansion while keeping county-line contacts deduplicated.

## Quick Start

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start local development server
- `npm test` — Run Vitest unit test suite (contest scoring, county-line splitting, UTC rollover, Cabrillo & POTA ADIF exporters)
- `npm run build` — Type-check (`tsc -b`) and build production bundle

## Documentation

- [SPEC.md](./SPEC.md) — Product & UI/UX specification
- [SCHEMA.md](./SCHEMA.md) — Data models, IndexedDB schema, and JSON contest rule schema
