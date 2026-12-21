import Dexie, { type Table } from 'dexie';
import type {
  ActivationSession,
  CallbookCacheEntry,
  ContestDefinition,
  PotaParkRecord,
  QsoRecord,
  SettingRecord,
} from '../types/models';

export class PotaContesterDatabase extends Dexie {
  sessions!: Table<ActivationSession, string>;
  qsos!: Table<QsoRecord, string>;
  contests!: Table<ContestDefinition, string>;
  callbookCache!: Table<CallbookCacheEntry, string>;
  parks!: Table<PotaParkRecord, string>;
  settings!: Table<SettingRecord, string>;

  constructor() {
    super('PotaContesterDB');
    this.version(1).stores({
      sessions: 'id, contestId, updatedAtUtc',
      qsos: [
        'id',
        'sessionId',
        '[sessionId+seq]',
        '[sessionId+timestampUtc]',
        '[sessionId+callsign]',
        '[sessionId+qsoDateUtc]',
        '[sessionId+contestEligible]',
        '*myParks',
        '*theirParks',
      ].join(', '),
      contests: 'id, name',
      callbookCache: 'callsign, fetchedAtUtc',
      settings: 'key',
    });

    this.version(2).stores({
      sessions: 'id, contestId, updatedAtUtc',
      qsos: [
        'id',
        'sessionId',
        '[sessionId+seq]',
        '[sessionId+timestampUtc]',
        '[sessionId+callsign]',
        '[sessionId+qsoDateUtc]',
        '[sessionId+contestEligible]',
        '*myParks',
        '*theirParks',
      ].join(', '),
      contests: 'id, name',
      callbookCache: 'callsign, fetchedAtUtc',
      parks: 'ref, program, *states',
      settings: 'key',
    });
  }
}

export const db = new PotaContesterDatabase();
