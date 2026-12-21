import { db } from './database';
import { BUNDLED_CONTESTS, WA_SALMON_RUN } from '../data/contests';
import type {
  ActivationSession,
  CallbookCacheEntry,
  ContestDefinition,
  QsoRecord,
} from '../types/models';

export const DEFAULT_CONTEST: ContestDefinition = WA_SALMON_RUN;

export interface LogRepository {
  ensureInitialized(): Promise<{
    session: ActivationSession;
    contest: ContestDefinition;
    contests: ContestDefinition[];
    sessions: ActivationSession[];
  }>;
  getSession(sessionId: string): Promise<ActivationSession | undefined>;
  listSessions(): Promise<ActivationSession[]>;
  saveSession(session: ActivationSession): Promise<void>;
  createSession(template?: Partial<ActivationSession>): Promise<ActivationSession>;
  deleteSession(sessionId: string): Promise<void>;
  clearSessionQsos(sessionId: string): Promise<number>;
  getContest(contestId: string): Promise<ContestDefinition | undefined>;
  listContests(): Promise<ContestDefinition[]>;
  saveContest(contest: ContestDefinition): Promise<void>;
  listQsos(sessionId: string): Promise<QsoRecord[]>;
  addQso(qso: Omit<QsoRecord, 'seq'>): Promise<QsoRecord>;
  updateQso(qso: QsoRecord): Promise<void>;
  softDeleteQso(id: string): Promise<void>;
  restoreQso(id: string): Promise<void>;
  getCallbookEntry(callsign: string): Promise<CallbookCacheEntry | undefined>;
  putCallbookEntry(entry: CallbookCacheEntry): Promise<void>;
  exportBackupJson(sessionId: string): Promise<string>;
  importBackupJson(json: string): Promise<{ session: ActivationSession; importedCount: number }>;
}

export function createDefaultSession(contestId: string): ActivationSession {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    name: 'WA Salmon Run — N7URH POTA Activation',
    createdAtUtc: now,
    updatedAtUtc: now,
    stationCallsign: 'N7URH',
    operatorCallsign: 'N7URH',
    myGrid: 'CN87tq',
    myState: 'WA',
    myCountyExchanges: ['KING'],
    activeMyParks: [
      { ref: 'US-0001', name: 'Mount Rainier National Park' },
      { ref: 'US-0002', name: 'Olympic National Park' },
    ],
    contestId,
    operatorLocationType: 'IN_STATE',
    rolloverOverride: 'AUTO',
    cabrilloMeta: {
      categoryOperator: 'SINGLE-OP',
      categoryAssisted: 'NON-ASSISTED',
      categoryBand: 'ALL',
      categoryPower: 'LOW',
      categoryMode: 'MIXED',
      categoryStation: 'PORTABLE',
      name: 'N7URH Operator',
      soapbox: 'Logged with POTAcontester — Contest + Multi-Park POTA',
    },
  };
}

function buildLiveDemoWaContest(): ContestDefinition {
  const nowMs = Date.now();
  return {
    ...WA_SALMON_RUN,
    window: {
      startUtc: new Date(nowMs - 60 * 60 * 1000).toISOString(),
      endUtc: new Date(nowMs + 2 * 60 * 60 * 1000).toISOString(),
    },
  };
}

export const dexieLogRepository: LogRepository = {
  async ensureInitialized() {
    // Clean up legacy duplicate ID from v0.1 ("wa-salmon-run-2026" -> "wa-salmon-run")
    const legacyWa = await db.contests.get('wa-salmon-run-2026');
    if (legacyWa) {
      await db.contests.delete('wa-salmon-run-2026');
      const allSessions = await db.sessions.toArray();
      for (const s of allSessions) {
        if (s.contestId === 'wa-salmon-run-2026') {
          await db.sessions.put({ ...s, contestId: WA_SALMON_RUN.id });
        }
      }
    }

    // Seed any bundled contests that don't yet exist in IndexedDB (preserving user edits/imports)
    for (const bundled of BUNDLED_CONTESTS) {
      const exists = await db.contests.get(bundled.id);
      if (!exists) {
        await db.contests.put(
          bundled.id === WA_SALMON_RUN.id ? buildLiveDemoWaContest() : bundled,
        );
      }
    }

    const contests = await db.contests.toArray();
    const defaultContest = contests.find((c) => c.id === WA_SALMON_RUN.id) ?? contests[0];

    const activeSessionSetting = await db.settings.get('activeSessionId');
    let session: ActivationSession | undefined;
    if (activeSessionSetting && typeof activeSessionSetting.value === 'string') {
      session = await db.sessions.get(activeSessionSetting.value);
    }
    if (!session) {
      const existing = await db.sessions.orderBy('updatedAtUtc').reverse().first();
      if (existing) {
        session = existing;
      } else {
        session = createDefaultSession(defaultContest.id);
        await db.sessions.put(session);
      }
      await db.settings.put({ key: 'activeSessionId', value: session.id });
    }

    // Handle migration from legacy "wa-salmon-run-2026" id if present
    let sessionContest = await db.contests.get(session.contestId);
    if (!sessionContest) {
      sessionContest = defaultContest;
      session = { ...session, contestId: defaultContest.id };
      await db.sessions.put(session);
    }

    const sessions = await db.sessions.orderBy('updatedAtUtc').reverse().toArray();
    return { session, contest: sessionContest, contests, sessions };
  },

  async getSession(sessionId) {
    return db.sessions.get(sessionId);
  },

  async listSessions() {
    return db.sessions.orderBy('updatedAtUtc').reverse().toArray();
  },

  async saveSession(session) {
    const updated = { ...session, updatedAtUtc: new Date().toISOString() };
    await db.sessions.put(updated);
  },

  async createSession(template) {
    const now = new Date().toISOString();
    const contestId = template?.contestId ?? WA_SALMON_RUN.id;
    const newSession: ActivationSession = {
      id: crypto.randomUUID(),
      name: template?.name ?? `Activation — ${new Date().toISOString().slice(0, 10)}`,
      createdAtUtc: now,
      updatedAtUtc: now,
      stationCallsign: template?.stationCallsign ?? 'N7URH',
      operatorCallsign: template?.operatorCallsign ?? 'N7URH',
      myGrid: template?.myGrid ?? 'CN87tq',
      myState: template?.myState ?? 'WA',
      myCountyExchanges: template?.myCountyExchanges ?? ['KING'],
      activeMyParks: template?.activeMyParks ?? [
        { ref: 'US-0001', name: 'Mount Rainier National Park' },
      ],
      contestId,
      operatorLocationType: template?.operatorLocationType ?? 'IN_STATE',
      rolloverOverride: template?.rolloverOverride ?? 'AUTO',
      cabrilloMeta: template?.cabrilloMeta ?? {
        categoryOperator: 'SINGLE-OP',
        categoryAssisted: 'NON-ASSISTED',
        categoryBand: 'ALL',
        categoryPower: 'LOW',
        categoryMode: 'MIXED',
        categoryStation: 'PORTABLE',
        name: 'N7URH Operator',
        soapbox: 'Logged with POTAcontester — Contest + Multi-Park POTA',
      },
    };
    await db.sessions.put(newSession);
    await db.settings.put({ key: 'activeSessionId', value: newSession.id });
    return newSession;
  },

  async deleteSession(sessionId) {
    await db.transaction('rw', [db.sessions, db.qsos, db.settings], async () => {
      const qsos = await db.qsos.where('sessionId').equals(sessionId).toArray();
      await db.qsos.bulkDelete(qsos.map((q) => q.id));
      await db.sessions.delete(sessionId);
    });
  },

  async clearSessionQsos(sessionId) {
    return db.transaction('rw', db.qsos, async () => {
      const qsos = await db.qsos.where('sessionId').equals(sessionId).toArray();
      const ids = qsos.map((q) => q.id);
      await db.qsos.bulkDelete(ids);
      return ids.length;
    });
  },

  async getContest(contestId) {
    return db.contests.get(contestId);
  },

  async listContests() {
    return db.contests.toArray();
  },

  async saveContest(contest) {
    await db.contests.put(contest);
  },

  async listQsos(sessionId) {
    return db.qsos
      .where('[sessionId+seq]')
      .between([sessionId, 0], [sessionId, Number.MAX_SAFE_INTEGER])
      .toArray();
  },

  async addQso(qsoInput) {
    return db.transaction('rw', db.qsos, async () => {
      const last = await db.qsos
        .where('[sessionId+seq]')
        .between([qsoInput.sessionId, 0], [qsoInput.sessionId, Number.MAX_SAFE_INTEGER])
        .last();
      const seq = (last?.seq ?? 0) + 1;
      const record: QsoRecord = { ...qsoInput, seq };
      await db.qsos.put(record);
      return record;
    });
  },

  async updateQso(qso) {
    await db.qsos.put({ ...qso, updatedAtUtc: new Date().toISOString() });
  },

  async softDeleteQso(id) {
    const existing = await db.qsos.get(id);
    if (!existing) return;
    await db.qsos.put({
      ...existing,
      deletedAtUtc: new Date().toISOString(),
      updatedAtUtc: new Date().toISOString(),
    });
  },

  async restoreQso(id) {
    const existing = await db.qsos.get(id);
    if (!existing) return;
    await db.qsos.put({
      ...existing,
      deletedAtUtc: null,
      updatedAtUtc: new Date().toISOString(),
    });
  },

  async getCallbookEntry(callsign) {
    return db.callbookCache.get(callsign.toUpperCase());
  },

  async putCallbookEntry(entry) {
    await db.callbookCache.put({ ...entry, callsign: entry.callsign.toUpperCase() });
  },

  async exportBackupJson(sessionId) {
    const session = await db.sessions.get(sessionId);
    if (!session) throw new Error('Session not found');
    const contest = await db.contests.get(session.contestId);
    const qsos = await this.listQsos(sessionId);
    return JSON.stringify(
      {
        format: 'POTAcontester-backup-v1',
        exportedAtUtc: new Date().toISOString(),
        session,
        contest,
        qsos,
      },
      null,
      2,
    );
  },

  async importBackupJson(json) {
    const parsed = JSON.parse(json) as {
      session: ActivationSession;
      contest?: ContestDefinition;
      qsos: QsoRecord[];
    };
    if (!parsed.session || !Array.isArray(parsed.qsos)) {
      throw new Error('Invalid backup JSON format');
    }
    await db.transaction('rw', [db.sessions, db.contests, db.qsos, db.settings], async () => {
      if (parsed.contest) {
        await db.contests.put(parsed.contest);
      }
      await db.sessions.put(parsed.session);
      for (const q of parsed.qsos) {
        await db.qsos.put(q);
      }
      await db.settings.put({ key: 'activeSessionId', value: parsed.session.id });
    });
    return { session: parsed.session, importedCount: parsed.qsos.length };
  },
};
