import type { ParkReferenceConfig, QsoRecord } from '../types/models';

export const POTA_ACTIVATION_THRESHOLD = 10;

export interface ParkProgress {
  ref: string;
  name?: string;
  todayUniqueQsos: number;
  totalSessionQsos: number;
  todayP2pCredits: number;
  isActivatedToday: boolean;
  percentComplete: number;
}

export interface PotaStatsSummary {
  utcDate: string;
  parks: ParkProgress[];
  totalPotaQsos: number;
  totalP2pQsos: number;
  totalCartesianP2pCredits: number;
}

/**
 * Compute POTA activation progress toward the 10-QSO threshold per active park
 * for the current UTC day.
 *
 * Key rules enforced:
 * - County-line QSOs are NEVER duplicated (each QsoRecord counts once per myPark).
 * - Multi-park P2P contacts count distinct (callsign, band, mode, theirPark) credits.
 * - Includes BOTH CONTEST_POTA and POTA_ONLY QSOs.
 */
export function computePotaStats(
  qsos: QsoRecord[],
  activeMyParks: ParkReferenceConfig[],
  currentUtcDate: string,
): PotaStatsSummary {
  const activeQsos = qsos.filter((q) => !q.deletedAtUtc && q.myParks.length > 0);

  let totalP2pQsos = 0;
  let totalCartesianP2pCredits = 0;

  // Per park deduplication sets for current UTC day
  const parkTodayKeys = new Map<string, Set<string>>();
  const parkSessionCount = new Map<string, number>();
  const parkTodayP2p = new Map<string, number>();

  for (const park of activeMyParks) {
    parkTodayKeys.set(park.ref, new Set());
    parkSessionCount.set(park.ref, 0);
    parkTodayP2p.set(park.ref, 0);
  }

  for (const q of activeQsos) {
    if (q.theirParks.length > 0) {
      totalP2pQsos += 1;
      totalCartesianP2pCredits += q.myParks.length * q.theirParks.length;
    }

    for (const myPark of q.myParks) {
      parkSessionCount.set(myPark, (parkSessionCount.get(myPark) ?? 0) + 1);

      if (q.qsoDateUtc !== currentUtcDate) continue;
      if (!parkTodayKeys.has(myPark)) {
        parkTodayKeys.set(myPark, new Set());
        parkTodayP2p.set(myPark, 0);
      }

      const keySet = parkTodayKeys.get(myPark)!;
      if (q.theirParks.length > 0) {
        for (const theirPark of q.theirParks) {
          const p2pKey = `${q.callsign.toUpperCase()}|${q.band}|${q.mode}|${theirPark}`;
          if (!keySet.has(p2pKey)) {
            keySet.add(p2pKey);
            parkTodayP2p.set(myPark, (parkTodayP2p.get(myPark) ?? 0) + 1);
          }
        }
      } else {
        const hunterKey = `${q.callsign.toUpperCase()}|${q.band}|${q.mode}|HUNTER`;
        keySet.add(hunterKey);
      }
    }
  }

  const parks: ParkProgress[] = activeMyParks.map((park) => {
    const todayUniqueQsos = parkTodayKeys.get(park.ref)?.size ?? 0;
    const totalSessionQsos = parkSessionCount.get(park.ref) ?? 0;
    const todayP2pCredits = parkTodayP2p.get(park.ref) ?? 0;
    return {
      ref: park.ref,
      name: park.name,
      todayUniqueQsos,
      totalSessionQsos,
      todayP2pCredits,
      isActivatedToday: todayUniqueQsos >= POTA_ACTIVATION_THRESHOLD,
      percentComplete: Math.min(100, Math.round((todayUniqueQsos / POTA_ACTIVATION_THRESHOLD) * 100)),
    };
  });

  return {
    utcDate: currentUtcDate,
    parks,
    totalPotaQsos: activeQsos.length,
    totalP2pQsos,
    totalCartesianP2pCredits,
  };
}
