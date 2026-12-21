import { create } from 'zustand';
import { dexieLogRepository } from '../db/repository';
import {
  defaultFreqForBandAndMode,
  defaultRstForMode,
  defaultSubmodeForFreqAndMode,
  formatUtcDateYYYYMMDD,
  formatUtcTimeHHMMSS,
  freqKhzToBand,
  mapModeToContestGroup,
  parseParkList,
} from '../engine/bands';
import { evaluateContestWindow, parseContestExchange } from '../engine/contestEngine';
import {
  applyScheduledYearToContest,
  fetchContestDatesManifest,
  type Wa7bnmDatesManifest,
  type Wa7bnmUpcomingEvent,
} from '../engine/contestSchedule';
import {
  STANDARD_MODE_GROUP_MAPPING,
  US_CA_STATES_PROVINCES,
} from '../data/contests/sharedStatesProvinces';
import { lookupCallsign, type EnrichedCallbookResult } from '../services/callbookService';
import {
  getParksCatalogMeta,
  importParksFromCsvText,
  lookupParkOffline,
  lookupParksOffline,
  syncParksFromBundledJson,
  type EnrichedParkLookup,
  type ParksCatalogMeta,
} from '../services/potaParksService';
import { rigBridge, type RigBridgeType } from '../services/rigBridge';
import type {
  ActivationSession,
  AdifMode,
  Band,
  ContestDefinition,
  LogMode,
  ParkReferenceConfig,
  QsoRecord,
  RolloverOverride,
  ThemeMode,
} from '../types/models';

export type InlinePanelType = 'NONE' | 'STATION_CONFIG' | 'EXPORT';
export type LogFilterType = 'ALL' | 'CONTEST' | 'POTA_ONLY' | 'P2P';

interface LoggerState {
  initialized: boolean;
  session: ActivationSession | null;
  sessions: ActivationSession[];
  contest: ContestDefinition | null;
  contests: ContestDefinition[];

  // Offline Reference Data (POTA Parks + WA7BNM Dates)
  parksCatalogMeta: ParksCatalogMeta;
  parksSyncing: boolean;
  datesManifest: Wa7bnmDatesManifest | null;

  // Theme & Layout
  theme: ThemeMode;
  activeInlinePanel: InlinePanelType;
  multipliersCollapsed: boolean;

  // Live Clock & Automatic Rollover
  nowMs: number;
  clockOffsetMs: number;
  lastEffectiveMode: LogMode | null;
  rolloverBanner: string | null;

  // Active VFO / Rig State
  freqKhz: number;
  band: Band;
  mode: AdifMode;
  rigType: RigBridgeType;
  rigConnected: boolean;
  rigStatusMessage: string;
  rigWsUrl: string;

  // Primary QSO Entry Bar
  entryCallsign: string;
  entryRstSent: string;
  entryRstRcvd: string;
  entryExchange: string;
  entryTheirParks: string;
  entryNotes: string;
  entryError: string | null;

  // Live Callsign & P2P Park Lookup Strip
  enableOnlineHamDb: boolean;
  lookupResult: EnrichedCallbookResult | null;
  lookupLoading: boolean;
  theirParkLookups: EnrichedParkLookup[];

  // Main Log Table UI
  logFilter: LogFilterType;
  logSearch: string;
  editingQsoId: string | null;
  lastDeletedQsoId: string | null;

  // Actions
  init: () => Promise<void>;
  tickClock: () => void;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setInlinePanel: (panel: InlinePanelType) => void;
  setMultipliersCollapsed: (collapsed: boolean) => void;
  dismissRolloverBanner: () => void;

  // VFO & Rig
  setBand: (band: Band) => void;
  setMode: (mode: AdifMode) => void;
  setFreqKhz: (freqKhz: number) => void;
  connectRig: (type: RigBridgeType, wsUrl?: string) => void;

  // Session, Contest Library & Reference Sync
  updateSession: (patch: Partial<ActivationSession>) => Promise<void>;
  startNewSession: (name?: string) => Promise<ActivationSession>;
  switchSession: (sessionId: string) => Promise<void>;
  deleteSession: (sessionId: string) => Promise<void>;
  renameSession: (name: string) => Promise<void>;
  clearCurrentLog: () => Promise<number>;
  updateContest: (contest: ContestDefinition) => Promise<void>;
  switchContest: (contestId: string) => Promise<void>;
  activateUpcomingEvent: (event: Wa7bnmUpcomingEvent) => Promise<string>;
  applyContestYearSchedule: (year: number) => Promise<void>;
  syncContestDatesFromManifest: () => Promise<string>;
  syncParksCatalog: (force?: boolean) => Promise<ParksCatalogMeta>;
  importParksCsv: (csvText: string) => Promise<ParksCatalogMeta>;
  setRolloverOverride: (override: RolloverOverride) => Promise<void>;
  addMyPark: (ref: string, options?: { name?: string; applyGridAndState?: boolean }) => Promise<string | null>;
  applyParkLocationToStation: (ref: string) => Promise<boolean>;
  removeMyPark: (ref: string) => Promise<void>;
  scheduleTestRolloverInSeconds: (seconds: number) => Promise<void>;
  resetLiveContestWindow: () => Promise<void>;

  // Entry Form
  setEntryField: (
    field: 'entryCallsign' | 'entryRstSent' | 'entryRstRcvd' | 'entryExchange' | 'entryTheirParks' | 'entryNotes',
    value: string,
  ) => void;
  clearEntryForm: () => void;
  submitEntryQso: () => Promise<boolean>;
  setEnableOnlineHamDb: (enabled: boolean) => void;

  // Log Table actions
  setLogFilter: (filter: LogFilterType) => void;
  setLogSearch: (query: string) => void;
  setEditingQsoId: (id: string | null) => void;
  saveEditedQso: (qso: QsoRecord) => Promise<void>;
  deleteQso: (id: string) => Promise<void>;
  undoLastDelete: () => Promise<void>;
}

let lookupSeq = 0;
let parkLookupSeq = 0;

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem('potacontester-theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark';
}

function applyThemeToDom(theme: ThemeMode) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try {
    localStorage.setItem('potacontester-theme', theme);
  } catch {
    // ignore
  }
}

export const useLoggerStore = create<LoggerState>((set, get) => ({
  initialized: false,
  session: null,
  sessions: [],
  contest: null,
  contests: [],

  parksCatalogMeta: { count: 0, lastSyncedUtc: null, source: null, scope: null },
  parksSyncing: false,
  datesManifest: null,

  theme: readInitialTheme(),
  activeInlinePanel: 'NONE',
  multipliersCollapsed: false,

  nowMs: Date.now(),
  clockOffsetMs: 0,
  lastEffectiveMode: null,
  rolloverBanner: null,

  freqKhz: 14255.0,
  band: '20m',
  mode: 'SSB',
  rigType: 'MANUAL',
  rigConnected: false,
  rigStatusMessage: 'Manual VFO',
  rigWsUrl: 'ws://localhost:4533',

  entryCallsign: '',
  entryRstSent: '59',
  entryRstRcvd: '59',
  entryExchange: '',
  entryTheirParks: '',
  entryNotes: '',
  entryError: null,

  enableOnlineHamDb: false,
  lookupResult: null,
  lookupLoading: false,
  theirParkLookups: [],

  logFilter: 'ALL',
  logSearch: '',
  editingQsoId: null,
  lastDeletedQsoId: null,

  async init() {
    applyThemeToDom(get().theme);
    const { session, contest, contests, sessions } = await dexieLogRepository.ensureInitialized();
    const nowMs = Date.now() + get().clockOffsetMs;
    const win = evaluateContestWindow(contest, nowMs, session.rolloverOverride);
    const existingMeta = await getParksCatalogMeta();

    set({
      initialized: true,
      session,
      sessions,
      contest,
      contests,
      parksCatalogMeta: existingMeta,
      nowMs,
      lastEffectiveMode: win.effectiveLogMode,
      multipliersCollapsed: win.effectiveLogMode === 'POTA_ONLY' || Boolean(contest.isPotaOnlyPreset),
    });

    // Background seed of offline POTA parks catalog (only runs when empty)
    if (existingMeta.count === 0) {
      set({ parksSyncing: true });
      syncParksFromBundledJson(false)
        .then((meta) => set({ parksCatalogMeta: meta, parksSyncing: false }))
        .catch(() => set({ parksSyncing: false }));
    }

    // Background load of WA7BNM synced contest dates manifest
    fetchContestDatesManifest(false)
      .then((manifest) => {
        if (manifest) set({ datesManifest: manifest });
      })
      .catch(() => {});
  },

  tickClock() {
    const state = get();
    const nowMs = Date.now() + state.clockOffsetMs;
    if (!state.contest || !state.session) {
      set({ nowMs });
      return;
    }

    const win = evaluateContestWindow(state.contest, nowMs, state.session.rolloverOverride);
    const prev = state.lastEffectiveMode;

    if (
      prev === 'CONTEST_POTA' &&
      win.effectiveLogMode === 'POTA_ONLY' &&
      state.session.rolloverOverride === 'AUTO'
    ) {
      set({
        nowMs,
        lastEffectiveMode: win.effectiveLogMode,
        rolloverBanner: 'Contest Window Ended — Switched to POTA-Only Mode',
        multipliersCollapsed: true,
      });
      return;
    }

    if (
      prev === 'POTA_ONLY' &&
      win.effectiveLogMode === 'CONTEST_POTA' &&
      state.session.rolloverOverride === 'AUTO'
    ) {
      set({
        nowMs,
        lastEffectiveMode: win.effectiveLogMode,
        rolloverBanner: `Contest Window Active — Switched to Dual Mode (${state.contest.shortName} + POTA)`,
        multipliersCollapsed: false,
      });
      return;
    }

    set({ nowMs, lastEffectiveMode: win.effectiveLogMode });
  },

  setTheme(theme) {
    applyThemeToDom(theme);
    set({ theme });
  },

  toggleTheme() {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    applyThemeToDom(next);
    set({ theme: next });
  },

  setInlinePanel(panel) {
    set((s) => ({ activeInlinePanel: s.activeInlinePanel === panel ? 'NONE' : panel }));
  },

  setMultipliersCollapsed(collapsed) {
    set({ multipliersCollapsed: collapsed });
  },

  dismissRolloverBanner() {
    set({ rolloverBanner: null });
  },

  setBand(band) {
    const mode = get().mode;
    const freqKhz = defaultFreqForBandAndMode(band, mode);
    set({ band, freqKhz });
  },

  setMode(mode) {
    const band = get().band;
    const freqKhz = defaultFreqForBandAndMode(band, mode);
    const rst = defaultRstForMode(mode);
    set({ mode, freqKhz, entryRstSent: rst, entryRstRcvd: rst });
  },

  setFreqKhz(freqKhz) {
    const detectedBand = freqKhzToBand(freqKhz);
    set((s) => ({ freqKhz, band: detectedBand ?? s.band }));
  },

  connectRig(type, wsUrl) {
    const url = wsUrl ?? get().rigWsUrl;
    set({ rigType: type, rigWsUrl: url });
    rigBridge.connect(
      type,
      {
        onUpdate: ({ freqKhz, mode }) => {
          const detectedBand = freqKhzToBand(freqKhz);
          const rst = defaultRstForMode(mode);
          set((s) => ({
            freqKhz,
            band: detectedBand ?? s.band,
            mode,
            entryRstSent: s.mode !== mode ? rst : s.entryRstSent,
            entryRstRcvd: s.mode !== mode ? rst : s.entryRstRcvd,
          }));
        },
        onStatusChange: (connected, message) => {
          set({ rigConnected: connected, rigStatusMessage: message });
        },
      },
      url,
    );
  },

  async updateSession(patch) {
    const current = get().session;
    if (!current) return;
    const updated: ActivationSession = {
      ...current,
      ...patch,
      updatedAtUtc: new Date().toISOString(),
    };
    await dexieLogRepository.saveSession(updated);
    const sessions = await dexieLogRepository.listSessions();
    set({ session: updated, sessions });
  },

  async renameSession(name) {
    const clean = name.trim();
    if (!clean) return;
    await get().updateSession({ name: clean });
  },

  async clearCurrentLog() {
    const session = get().session;
    if (!session) return 0;
    const count = await dexieLogRepository.clearSessionQsos(session.id);
    set({
      editingQsoId: null,
      lastDeletedQsoId: null,
    });
    get().clearEntryForm();
    return count;
  },

  async startNewSession(name) {
    const current = get().session;
    const contest = get().contest;
    const parkStr = current?.activeMyParks.map((p) => p.ref).join('+') || 'POTA';
    const defaultName =
      name?.trim() ||
      `${current?.stationCallsign ?? 'N7URH'} @ ${parkStr} — ${new Date().toISOString().slice(0, 10)}`;

    const newSession = await dexieLogRepository.createSession({
      name: defaultName,
      stationCallsign: current?.stationCallsign,
      operatorCallsign: current?.operatorCallsign,
      myGrid: current?.myGrid,
      myState: current?.myState,
      myCountyExchanges: current?.myCountyExchanges,
      activeMyParks: current?.activeMyParks,
      contestId: contest?.id ?? current?.contestId,
      operatorLocationType: current?.operatorLocationType,
      rolloverOverride: 'AUTO',
      cabrilloMeta: current?.cabrilloMeta,
    });

    const sessions = await dexieLogRepository.listSessions();
    const nowMs = Date.now() + get().clockOffsetMs;
    const win = contest ? evaluateContestWindow(contest, nowMs, newSession.rolloverOverride) : null;

    set({
      session: newSession,
      sessions,
      lastEffectiveMode: win?.effectiveLogMode ?? get().lastEffectiveMode,
      multipliersCollapsed:
        win?.effectiveLogMode === 'POTA_ONLY' || Boolean(contest?.isPotaOnlyPreset),
      editingQsoId: null,
      lastDeletedQsoId: null,
      rolloverBanner: null,
    });
    get().clearEntryForm();
    return newSession;
  },

  async switchSession(sessionId) {
    const target = await dexieLogRepository.getSession(sessionId);
    if (!target) return;
    await dexieLogRepository.saveSession(target); // updates activeSessionId
    const { db } = await import('../db/database');
    await db.settings.put({ key: 'activeSessionId', value: target.id });

    let contest = await dexieLogRepository.getContest(target.contestId);
    if (!contest) {
      contest = get().contest ?? (await dexieLogRepository.listContests())[0];
    }
    const sessions = await dexieLogRepository.listSessions();
    const nowMs = Date.now() + get().clockOffsetMs;
    const win = contest ? evaluateContestWindow(contest, nowMs, target.rolloverOverride) : null;

    set({
      session: target,
      sessions,
      contest,
      lastEffectiveMode: win?.effectiveLogMode ?? get().lastEffectiveMode,
      multipliersCollapsed:
        win?.effectiveLogMode === 'POTA_ONLY' || Boolean(contest?.isPotaOnlyPreset),
      editingQsoId: null,
      lastDeletedQsoId: null,
      rolloverBanner: null,
    });
    get().clearEntryForm();
  },

  async deleteSession(sessionId) {
    const current = get().session;
    await dexieLogRepository.deleteSession(sessionId);
    let sessions = await dexieLogRepository.listSessions();
    if (sessions.length === 0) {
      const fresh = await dexieLogRepository.createSession();
      sessions = [fresh];
    }
    if (current?.id === sessionId) {
      await get().switchSession(sessions[0].id);
    } else {
      set({ sessions });
    }
  },

  async updateContest(contest) {
    await dexieLogRepository.saveContest(contest);
    const contests = await dexieLogRepository.listContests();
    const session = get().session;
    const nowMs = Date.now() + get().clockOffsetMs;
    const win = session ? evaluateContestWindow(contest, nowMs, session.rolloverOverride) : null;
    set({
      contest,
      contests,
      lastEffectiveMode: win?.effectiveLogMode ?? get().lastEffectiveMode,
      multipliersCollapsed: win
        ? win.effectiveLogMode === 'POTA_ONLY' || Boolean(contest.isPotaOnlyPreset)
        : get().multipliersCollapsed,
    });
  },

  async switchContest(contestId) {
    const state = get();
    if (!state.session) return;
    const target = await dexieLogRepository.getContest(contestId);
    if (!target) return;

    const autoLoc =
      target.multipliers.counties.length === 0
        ? 'IN_STATE'
        : state.session.myState.toUpperCase() === target.homeState.toUpperCase()
          ? 'IN_STATE'
          : 'OUT_OF_STATE';

    const updatedSession: ActivationSession = {
      ...state.session,
      contestId: target.id,
      operatorLocationType: autoLoc,
      updatedAtUtc: new Date().toISOString(),
    };
    await dexieLogRepository.saveSession(updatedSession);
    const nowMs = Date.now() + state.clockOffsetMs;
    const win = evaluateContestWindow(target, nowMs, updatedSession.rolloverOverride);
    set({
      session: updatedSession,
      contest: target,
      lastEffectiveMode: win.effectiveLogMode,
      multipliersCollapsed: win.effectiveLogMode === 'POTA_ONLY' || Boolean(target.isPotaOnlyPreset),
      rolloverBanner: null,
    });
  },

  async activateUpcomingEvent(event) {
    const state = get();
    if (!state.session) return 'No active session';

    if (event.matchedContestId) {
      const existing = await dexieLogRepository.getContest(event.matchedContestId);
      if (existing) {
        const updated: ContestDefinition = {
          ...existing,
          window: {
            startUtc: event.startUtc,
            endUtc: event.endUtc,
          },
        };
        await dexieLogRepository.saveContest(updated);
        const contests = await dexieLogRepository.listContests();
        set({ contests });
        await get().switchContest(updated.id);
        return `Activated ${updated.name} (${event.startUtc.slice(0, 10)} → ${event.endUtc.slice(0, 10)} UTC)`;
      }
    }

    // Create a dynamic ContestDefinition for any WA7BNM event not yet bundled
    const slug = event.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const id = `wa7bnm-${slug}`;
    const cabName = event.title
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 28);

    const dynamicContest: ContestDefinition = {
      schemaVersion: 1,
      id,
      name: event.title,
      shortName: event.title.length > 22 ? `${event.title.slice(0, 20)}…` : event.title,
      cabrilloContestName: cabName || 'CONTEST',
      homeState: state.session.myState || 'WA',
      window: {
        startUtc: event.startUtc,
        endUtc: event.endUtc,
      },
      allowedBands: ['160m', '80m', '40m', '20m', '15m', '10m', '6m'],
      modeGroupMapping: STANDARD_MODE_GROUP_MAPPING,
      scoring: {
        pointsByModeGroup: { CW: 2, DIG: 2, PH: 1 },
        dupeScope: 'BAND_AND_MODE_GROUP',
        multiplierScope: 'ONCE_PER_CONTEST',
        formula: 'POINTS_TIMES_MULTS_PLUS_BONUS',
      },
      countyLine: {
        enabled: event.category === 'STATE_QSO_PARTY',
        delimiters: ['/', '+', ','],
        maxCountiesPerQso: 4,
        expandInCabrillo: true,
        deduplicateInPota: true,
      },
      multipliers: {
        counties: [],
        statesProvinces: US_CA_STATES_PROVINCES,
        dxPolicy: {
          enabledForInState: true,
          enabledForOutOfState: true,
          maxDxMultipliers: null,
          dxExchangeToken: 'DX',
        },
      },
      bonusStations: [],
      cabrillo: {
        qsoLineFormat: 'STATE_QSO_PARTY_STANDARD',
        defaultSentRstByModeGroup: { CW: '599', DIG: '599', PH: '59' },
      },
    };

    await dexieLogRepository.saveContest(dynamicContest);
    const contests = await dexieLogRepository.listContests();
    set({ contests });
    await get().switchContest(dynamicContest.id);
    return `Loaded "${event.title}" from WA7BNM (${event.startUtc.slice(0, 10)} UTC)`;
  },

  async applyContestYearSchedule(year) {
    const state = get();
    if (!state.contest) return;
    const override = state.datesManifest?.matchedOverrides[state.contest.id];
    const overrideYear = override ? new Date(override.startUtc).getUTCFullYear() : null;
    const updated = applyScheduledYearToContest(
      state.contest,
      year,
      overrideYear === year ? override : undefined,
    );
    await state.updateContest(updated);
  },

  async syncContestDatesFromManifest() {
    const manifest = await fetchContestDatesManifest(true);
    if (!manifest) {
      return 'Could not load /data/contest-dates.json (offline or missing).';
    }
    set({ datesManifest: manifest });

    let appliedCount = 0;
    const contests = await dexieLogRepository.listContests();
    for (const c of contests) {
      const match = manifest.matchedOverrides[c.id];
      if (match) {
        const updated: ContestDefinition = {
          ...c,
          window: {
            startUtc: match.startUtc,
            endUtc: match.endUtc,
          },
        };
        await dexieLogRepository.saveContest(updated);
        if (get().contest?.id === c.id) {
          set({ contest: updated });
        }
        appliedCount++;
      }
    }
    const refreshed = await dexieLogRepository.listContests();
    set({ contests: refreshed });
    return `Synced WA7BNM feed (${manifest.upcomingCount} upcoming events, ${appliedCount} direct schedule override${appliedCount === 1 ? '' : 's'}).`;
  },

  async syncParksCatalog(force = true) {
    set({ parksSyncing: true });
    try {
      const meta = await syncParksFromBundledJson(force);
      set({ parksCatalogMeta: meta, parksSyncing: false });
      return meta;
    } catch (err) {
      set({ parksSyncing: false });
      throw err;
    }
  },

  async importParksCsv(csvText) {
    set({ parksSyncing: true });
    try {
      const meta = await importParksFromCsvText(csvText);
      set({ parksCatalogMeta: meta, parksSyncing: false });
      return meta;
    } catch (err) {
      set({ parksSyncing: false });
      throw err;
    }
  },

  async setRolloverOverride(override) {
    const state = get();
    if (!state.session || !state.contest) return;
    const updated: ActivationSession = {
      ...state.session,
      rolloverOverride: override,
      updatedAtUtc: new Date().toISOString(),
    };
    await dexieLogRepository.saveSession(updated);
    const win = evaluateContestWindow(state.contest, state.nowMs, override);
    set({
      session: updated,
      lastEffectiveMode: win.effectiveLogMode,
      multipliersCollapsed: win.effectiveLogMode === 'POTA_ONLY',
    });
  },

  async addMyPark(rawRef, options) {
    const state = get();
    if (!state.session) return 'No active session';
    const ref = rawRef.trim().toUpperCase();
    if (!/^[A-Z]{1,2}-\d{4,5}$/.test(ref)) {
      return 'Invalid park reference (expected e.g. US-0001)';
    }
    if (state.session.activeMyParks.length >= 4) {
      return 'Maximum 4 simultaneous active parks supported';
    }
    if (state.session.activeMyParks.some((p) => p.ref === ref)) {
      return `${ref} is already active`;
    }

    const offlinePark = await lookupParkOffline(ref, state.session.myGrid).catch(() => null);
    const newPark: ParkReferenceConfig = {
      ref,
      name: options?.name ?? offlinePark?.name,
      stateDesignator:
        offlinePark && !offlinePark.isMultiState && offlinePark.states.length === 1
          ? undefined
          : undefined,
    };

    const patch: Partial<ActivationSession> = {
      activeMyParks: [...state.session.activeMyParks, newPark],
    };

    if (options?.applyGridAndState && offlinePark) {
      if (offlinePark.grid) patch.myGrid = offlinePark.grid;
      if (offlinePark.states.length === 1) {
        patch.myState = offlinePark.states[0];
        if (state.contest) {
          patch.operatorLocationType =
            offlinePark.states[0].toUpperCase() === state.contest.homeState.toUpperCase()
              ? 'IN_STATE'
              : 'OUT_OF_STATE';
        }
      }
    }

    await state.updateSession(patch);
    return null;
  },

  async applyParkLocationToStation(ref) {
    const state = get();
    if (!state.session) return false;
    const park = await lookupParkOffline(ref, state.session.myGrid).catch(() => null);
    if (!park) return false;

    const patch: Partial<ActivationSession> = {};
    if (park.grid) patch.myGrid = park.grid;
    if (park.states.length === 1) {
      patch.myState = park.states[0];
      if (state.contest) {
        patch.operatorLocationType =
          park.states[0].toUpperCase() === state.contest.homeState.toUpperCase()
            ? 'IN_STATE'
            : 'OUT_OF_STATE';
      }
    }
    // Also backfill official name on the active park pill if missing
    patch.activeMyParks = state.session.activeMyParks.map((p) =>
      p.ref === park.ref ? { ...p, name: park.name } : p,
    );
    await state.updateSession(patch);
    return true;
  },

  async removeMyPark(ref) {
    const state = get();
    if (!state.session) return;
    const nextParks = state.session.activeMyParks.filter((p) => p.ref !== ref);
    await state.updateSession({ activeMyParks: nextParks });
  },

  async scheduleTestRolloverInSeconds(seconds) {
    const state = get();
    if (!state.contest || !state.session) return;
    const now = Date.now();
    const updatedContest: ContestDefinition = {
      ...state.contest,
      window: {
        startUtc: new Date(now - 30 * 60 * 1000).toISOString(),
        endUtc: new Date(now + seconds * 1000).toISOString(),
      },
    };
    await dexieLogRepository.saveContest(updatedContest);
    const updatedSession: ActivationSession = {
      ...state.session,
      rolloverOverride: 'AUTO',
      updatedAtUtc: new Date().toISOString(),
    };
    await dexieLogRepository.saveSession(updatedSession);
    const contests = await dexieLogRepository.listContests();
    set({
      contest: updatedContest,
      contests,
      session: updatedSession,
      clockOffsetMs: 0,
      nowMs: now,
      lastEffectiveMode: 'CONTEST_POTA',
      multipliersCollapsed: false,
      rolloverBanner: null,
    });
  },

  async resetLiveContestWindow() {
    const state = get();
    if (!state.contest || !state.session) return;
    const now = Date.now();
    const updatedContest: ContestDefinition = {
      ...state.contest,
      window: {
        startUtc: new Date(now - 60 * 60 * 1000).toISOString(),
        endUtc: new Date(now + 2 * 60 * 60 * 1000).toISOString(),
      },
    };
    await dexieLogRepository.saveContest(updatedContest);
    const contests = await dexieLogRepository.listContests();
    set({
      contest: updatedContest,
      contests,
      clockOffsetMs: 0,
      nowMs: now,
      lastEffectiveMode: 'CONTEST_POTA',
      multipliersCollapsed: false,
      rolloverBanner: null,
    });
  },

  setEntryField(field, value) {
    const upperFields = new Set(['entryCallsign', 'entryExchange', 'entryTheirParks']);
    const normalized = upperFields.has(field) ? value.toUpperCase() : value;
    set({ [field]: normalized, entryError: null } as Partial<LoggerState>);

    if (field === 'entryCallsign') {
      const clean = normalized.trim();
      const myGrid = get().session?.myGrid ?? '';
      const enableOnlineHamDb = get().enableOnlineHamDb;
      const seqId = ++lookupSeq;
      if (clean.length < 3) {
        set({ lookupResult: null, lookupLoading: false });
        return;
      }
      set({ lookupLoading: true });
      void lookupCallsign(clean, myGrid, { enableOnlineHamDb }).then((result) => {
        if (seqId !== lookupSeq) return;
        set({ lookupResult: result, lookupLoading: false });
      });
    }

    if (field === 'entryTheirParks') {
      const parsed = parseParkList(normalized);
      const myGrid = get().session?.myGrid ?? '';
      const seqId = ++parkLookupSeq;
      if (parsed.valid.length === 0) {
        set({ theirParkLookups: [] });
        return;
      }
      void lookupParksOffline(parsed.valid, myGrid).then((results) => {
        if (seqId !== parkLookupSeq) return;
        set({ theirParkLookups: results });
      });
    }
  },

  clearEntryForm() {
    const rst = defaultRstForMode(get().mode);
    lookupSeq += 1;
    parkLookupSeq += 1;
    set({
      entryCallsign: '',
      entryRstSent: rst,
      entryRstRcvd: rst,
      entryExchange: '',
      entryTheirParks: '',
      entryNotes: '',
      entryError: null,
      lookupResult: null,
      lookupLoading: false,
      theirParkLookups: [],
    });
  },

  async submitEntryQso() {
    const state = get();
    if (!state.session || !state.contest) return false;

    const callsign = state.entryCallsign.trim().toUpperCase();
    if (callsign.length < 3) {
      set({ entryError: 'Enter a valid callsign (at least 3 characters).' });
      return false;
    }

    const nowDate = new Date(Date.now() + state.clockOffsetMs);
    const win = evaluateContestWindow(state.contest, nowDate.getTime(), state.session.rolloverOverride);

    const parsedEx = parseContestExchange(state.entryExchange, state.contest);
    const parsedTheirParks = parseParkList(state.entryTheirParks);
    if (parsedTheirParks.invalid.length > 0) {
      set({
        entryError: `Invalid P2P park ref: ${parsedTheirParks.invalid.join(', ')} (expected e.g. US-1234)`,
      });
      return false;
    }

    const primaryP2pPark = state.theirParkLookups[0];
    const rstDefault = defaultRstForMode(state.mode);
    const rstSent = state.entryRstSent.trim() || rstDefault;
    const rstRcvd = state.entryRstRcvd.trim() || rstDefault;
    const myParks = state.session.activeMyParks.map((p) => p.ref);
    const timestampUtc = nowDate.toISOString();

    const newQso: Omit<QsoRecord, 'seq'> = {
      id: crypto.randomUUID(),
      sessionId: state.session.id,
      timestampUtc,
      qsoDateUtc: formatUtcDateYYYYMMDD(nowDate),
      timeOnUtc: formatUtcTimeHHMMSS(nowDate),
      callsign,
      freqKhz: state.freqKhz,
      band: state.band,
      mode: state.mode,
      submode: defaultSubmodeForFreqAndMode(state.freqKhz, state.mode),
      contestModeGroup: mapModeToContestGroup(state.mode, state.contest.modeGroupMapping),
      rstSent,
      rstRcvd,
      sentExchanges:
        state.session.myCountyExchanges.length > 0
          ? state.session.myCountyExchanges
          : [state.session.myState],
      exchangeRaw: state.entryExchange.trim().toUpperCase(),
      contestExchanges: parsedEx.canonicalCodes,
      logMode: win.effectiveLogMode,
      contestEligible: win.contestEligible,
      loggedViaOverride: state.session.rolloverOverride !== 'AUTO' ? state.session.rolloverOverride : undefined,
      myParks,
      theirParks: parsedTheirParks.valid,
      isP2P: parsedTheirParks.valid.length > 0,
      name: state.lookupResult?.name,
      grid: state.lookupResult?.grid ?? primaryP2pPark?.grid,
      state: state.lookupResult?.state ?? (primaryP2pPark?.states.length === 1 ? primaryP2pPark.states[0] : undefined),
      county: state.lookupResult?.county,
      bearingDeg: state.lookupResult?.bearingDeg ?? primaryP2pPark?.bearingDeg,
      distanceKm: state.lookupResult?.distanceKm ?? primaryP2pPark?.distanceKm,
      notes: state.entryNotes.trim() || undefined,
      createdAtUtc: timestampUtc,
      updatedAtUtc: timestampUtc,
      deletedAtUtc: null,
    };

    await dexieLogRepository.addQso(newQso);
    get().clearEntryForm();
    return true;
  },

  setEnableOnlineHamDb(enabled) {
    set({ enableOnlineHamDb: enabled });
  },

  setLogFilter(filter) {
    set({ logFilter: filter });
  },

  setLogSearch(query) {
    set({ logSearch: query });
  },

  setEditingQsoId(id) {
    set({ editingQsoId: id });
  },

  async saveEditedQso(qso) {
    await dexieLogRepository.updateQso(qso);
    set({ editingQsoId: null });
  },

  async deleteQso(id) {
    await dexieLogRepository.softDeleteQso(id);
    set({ lastDeletedQsoId: id, editingQsoId: null });
  },

  async undoLastDelete() {
    const id = get().lastDeletedQsoId;
    if (!id) return;
    await dexieLogRepository.restoreQso(id);
    set({ lastDeletedQsoId: null });
  },
}));
