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
import { lookupCallsign, type EnrichedCallbookResult } from '../services/callbookService';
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
  contest: ContestDefinition | null;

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

  // Callsign Lookup Strip
  enableOnlineHamDb: boolean;
  lookupResult: EnrichedCallbookResult | null;
  lookupLoading: boolean;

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

  // Session & Contest Config
  updateSession: (patch: Partial<ActivationSession>) => Promise<void>;
  updateContest: (contest: ContestDefinition) => Promise<void>;
  setRolloverOverride: (override: RolloverOverride) => Promise<void>;
  addMyPark: (ref: string, name?: string) => Promise<string | null>;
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
  contest: null,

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

  logFilter: 'ALL',
  logSearch: '',
  editingQsoId: null,
  lastDeletedQsoId: null,

  async init() {
    applyThemeToDom(get().theme);
    const { session, contest } = await dexieLogRepository.ensureInitialized();
    const nowMs = Date.now() + get().clockOffsetMs;
    const win = evaluateContestWindow(contest, nowMs, session.rolloverOverride);
    set({
      initialized: true,
      session,
      contest,
      nowMs,
      lastEffectiveMode: win.effectiveLogMode,
      multipliersCollapsed: win.effectiveLogMode === 'POTA_ONLY',
    });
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

    // Detect exact automatic rollover from Contest+POTA -> POTA-Only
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

    // Detect transition from Pre-Contest/Break -> Contest Active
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
    set({ session: updated });
  },

  async updateContest(contest) {
    await dexieLogRepository.saveContest(contest);
    const session = get().session;
    const nowMs = Date.now() + get().clockOffsetMs;
    const win = session ? evaluateContestWindow(contest, nowMs, session.rolloverOverride) : null;
    set({
      contest,
      lastEffectiveMode: win?.effectiveLogMode ?? get().lastEffectiveMode,
      multipliersCollapsed: win ? win.effectiveLogMode === 'POTA_ONLY' : get().multipliersCollapsed,
    });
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

  async addMyPark(rawRef, name) {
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
    const nextParks: ParkReferenceConfig[] = [...state.session.activeMyParks, { ref, name }];
    await state.updateSession({ activeMyParks: nextParks });
    return null;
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
    set({
      contest: updatedContest,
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
    set({
      contest: updatedContest,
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
  },

  clearEntryForm() {
    const rst = defaultRstForMode(get().mode);
    lookupSeq += 1;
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
      grid: state.lookupResult?.grid,
      state: state.lookupResult?.state,
      county: state.lookupResult?.county,
      bearingDeg: state.lookupResult?.bearingDeg,
      distanceKm: state.lookupResult?.distanceKm,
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
