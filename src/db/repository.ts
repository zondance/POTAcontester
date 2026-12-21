import { db } from './database';
import waSalmonRunRaw from '../data/contests/wa-salmon-run.json';
import type {
  ActivationSession,
  CallbookCacheEntry,
  ContestDefinition,
  QsoRecord,
} from '../types/models';

export const DEFAULT_CONTEST: ContestDefinition = waSalmonRunRaw as ContestDefinition;

export interface LogRepository {
  ensureInitialized(): Promise<{ session: ActivationSession; contest: ContestDefinition }>;
  getSession(sessionId: string): Promise<ActivationSession | undefined>;
  saveSession(session: ActivationSession): Promise<void>;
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

/**
 * Create a fresh default session anchored around N7URH in Washington State
 * with a 2-fer POTA activation and a live contest window starting shortly before now
 * (or aligned to the contest JSON). We keep the default WA Salmon Run window configurable
 * so operators can also test live rollover immediately.
 */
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
      { ref: 'US-0001', name: 'Mount Rainier NP' },
      { ref: 'US-0002', name: 'Olympic NP' },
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

/**
 * Create a live-playable demo contest definition whose UTC window is active right now
 * (started 1 hour ago, ends 2 hours from now) alongside the official WA Salmon Run schedule,
 * OR keep the official WA Salmon Run definition with an easy "Set Live Test Window" button.
 */
function buildInitialContest(): ContestDefinition {
  const nowMs = Date.now();
  const startUtc = new Date(nowMs - 60 * 60 * 1000).toISOString();
  const endUtc = new Date(nowMs + 2 * 60 * 60 * 1000).toISOString();
  return {
    ...DEFAULT_CONTEST,
    window: {
      startUtc,
      endUtc,
    },
  };
}

export const dexieLogRepository: LogRepository = {
  async ensureInitialized() {
    let contest = await db.contests.get(DEFAULT_CONTEST.id);
    if (!contest) {
      contest = buildInitialContest();
      await db.contests.put(contest);
    }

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
        session = createDefaultSession(contest.id);
        await db.sessions.put(session);
      }
      await db.settings.put({ key: 'activeSessionId', value: session.id });
    }

    const sessionContest = (await db.contests.get(session.contestId)) ?? contest;
    return { session, contest: sessionContest };
  },

  async getSession(sessionId) {
    return db.sessions.get(sessionId);
  },

  async saveSession(session) {
    const updated = { ...session, updatedAtUtc: new Date().toISOString() };
    await db.sessions.put(updated);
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
