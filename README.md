# POTAcontester

Single-screen, keyboard-first Amateur Radio Contest & Parks on the Air (POTA) logging web application built with **React + TypeScript + Tailwind CSS** and local-first **IndexedDB (Dexie.js)** persistence. Inspired by the dense single-dashboard ergonomics of **N3FJP State QSO Party** loggers and the field-ready simplicity of **HAMRS**.

## Features

- **Single-Screen Dashboard (Zero Floating Windows)**: Fixed viewport grid with Classic Light and Field Dark high-contrast themes.
- **Keyboard-First QSO Entry**: `Callsign → Sent RST → Rcvd RST → Exchange (County/State/DX) → Their Park (P2P) → Notes` with auto-uppercase, `Space` fast-advancement (Callsign → Exchange), `Tab` step-through, `Enter` to log, `Esc` to clear, and `Alt+C` focus callsign.
- **Live Possible Dupes & Callbook Lookup**: Instant Contest & POTA dupe strip plus Maidenhead grid bearing/distance calculation (local IndexedDB cache, offline callbook/prefix resolver, optional HamDB online hook).
- **Offline POTA Parks Directory (19,000+ US & CA Parks Preloaded)**:
  - Automatically seeds IndexedDB from `public/data/pota-parks.json` for instant offline lookup of park name, state(s), multi-state status, grid square, bearing, and distance.
  - Adding a park in **My Park(s)** resolves its official name and can prefill **My Grid** and **My State**; typing a park in **Their Park (P2P)** displays park info and offers one-click State exchange prefill.
  - Refresh anytime via **Setup → Sync Parks DB**, **Import `all_parks_ext.csv`**, `npm run sync:parks`, or the weekly GitHub Action.
- **Multi-Contest Library & Annual Schedule Engine**:
  - Bundled State QSO Parties: **Washington State Salmon Run** (39 counties), **California QSO Party** (58 counties), **Idaho QSO Party** (44 counties), **Arizona QSO Party** (15 counties), **Nevada QSO Party** (17 counties), plus **General POTA Only** and custom JSON rule imports.
  - Offline annual recurrence calculation for any year plus WA7BNM RSS date sync (`npm run sync:contests` + weekly GitHub Action).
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
