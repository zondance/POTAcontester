import { strToU8, zipSync } from 'fflate';
import type { ActivationSession, QsoRecord } from '../types/models';

export interface GeneratedAdifFile {
  filename: string;
  parkRef: string;
  utcDate: string;
  recordCount: number;
  p2pRecordCount: number;
  content: string;
}

function adifField(tag: string, value: string | undefined | null): string {
  if (!value) return '';
  const str = String(value);
  return `<${tag.toUpperCase()}:${str.length}>${str}`;
}

function sanitizeCallsignForFilename(callsign: string): string {
  return callsign.trim().toUpperCase().replace(/\//g, '-').replace(/[^A-Z0-9-]/g, '');
}

function buildAdifRecord(
  session: ActivationSession,
  q: QsoRecord,
  myParkRef: string,
  theirParkRef?: string,
): string {
  const freqMhz = (q.freqKhz / 1000).toFixed(4);
  const fields: string[] = [
    adifField('STATION_CALLSIGN', session.stationCallsign.toUpperCase()),
    adifField('OPERATOR', session.operatorCallsign.toUpperCase()),
    adifField('CALL', q.callsign.toUpperCase()),
    adifField('QSO_DATE', q.qsoDateUtc),
    adifField('TIME_ON', q.timeOnUtc),
    adifField('BAND', q.band),
    adifField('FREQ', freqMhz),
    adifField('MODE', q.mode),
    adifField('SUBMODE', q.submode),
    adifField('RST_SENT', q.rstSent),
    adifField('RST_RCVD', q.rstRcvd),
    adifField('MY_SIG', 'POTA'),
    adifField('MY_SIG_INFO', myParkRef),
    adifField('MY_POTA_REF', myParkRef),
    adifField('MY_GRIDSQUARE', session.myGrid ? session.myGrid.toUpperCase() : undefined),
    adifField('MY_STATE', session.myState ? session.myState.toUpperCase() : undefined),
  ];

  if (theirParkRef) {
    fields.push(adifField('SIG', 'POTA'));
    fields.push(adifField('SIG_INFO', theirParkRef));
    fields.push(adifField('POTA_REF', theirParkRef));
  }

  if (q.grid) fields.push(adifField('GRIDSQUARE', q.grid.toUpperCase()));
  if (q.state) fields.push(adifField('STATE', q.state.toUpperCase()));
  if (q.name) fields.push(adifField('NAME', q.name));
  if (q.notes) fields.push(adifField('COMMENT', q.notes));

  return fields.filter(Boolean).join(' ') + ' <EOR>';
}

/**
 * Generate POTA-compliant ADIF 3.1.4 files split by (myPark, utcDate).
 *
 * Rules enforced:
 * - Includes ALL non-deleted QSOs (both CONTEST_POTA and POTA_ONLY) with >= 1 myPark.
 * - Multi-park activations produce separate files: CALLSIGN@PARKREF-YYYYMMDD.adi.
 * - Multi-park P2P QSOs produce full Cartesian product (myParks × theirParks):
 *   1 file per myPark × N records per theirPark inside each file.
 * - County-line QSOs are NEVER duplicated in POTA ADIF.
 */
export function generatePotaAdifFiles(
  session: ActivationSession,
  qsos: QsoRecord[],
): GeneratedAdifFile[] {
  const activeQsos = qsos
    .filter((q) => !q.deletedAtUtc && q.myParks.length > 0)
    .sort((a, b) => a.timestampUtc.localeCompare(b.timestampUtc) || a.seq - b.seq);

  const stateDesignatorByPark = new Map<string, string>();
  for (const p of session.activeMyParks) {
    if (p.stateDesignator) {
      stateDesignatorByPark.set(p.ref.toUpperCase(), p.stateDesignator.toUpperCase());
    }
  }

  // Group key: `${myPark}|${qsoDateUtc}`
  const grouped = new Map<string, { parkRef: string; utcDate: string; rows: string[]; p2pCount: number }>();

  for (const q of activeQsos) {
    for (const rawMyPark of q.myParks) {
      const myPark = rawMyPark.toUpperCase();
      const key = `${myPark}|${q.qsoDateUtc}`;
      let bucket = grouped.get(key);
      if (!bucket) {
        bucket = { parkRef: myPark, utcDate: q.qsoDateUtc, rows: [], p2pCount: 0 };
        grouped.set(key, bucket);
      }

      if (q.theirParks.length > 0) {
        // Cartesian expansion over theirParks for this myPark file
        for (const rawTheirPark of q.theirParks) {
          bucket.rows.push(buildAdifRecord(session, q, myPark, rawTheirPark.toUpperCase()));
          bucket.p2pCount += 1;
        }
      } else {
        bucket.rows.push(buildAdifRecord(session, q, myPark));
      }
    }
  }

  const safeCall = sanitizeCallsignForFilename(session.stationCallsign);
  const nowTimestamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15).replace(/^(\d{8})(\d{6}).*/, '$1 $2');

  const files: GeneratedAdifFile[] = [];

  for (const bucket of grouped.values()) {
    const stateSuffix = stateDesignatorByPark.get(bucket.parkRef) ?? '';
    const filename = `${safeCall}@${bucket.parkRef}${stateSuffix}-${bucket.utcDate}.adi`;

    const headerLines = [
      `POTA Activation Log for ${session.stationCallsign.toUpperCase()} at ${bucket.parkRef} (${bucket.utcDate})`,
      `${adifField('ADIF_VER', '3.1.4')} ${adifField('PROGRAMID', 'POTAcontester')} ${adifField('PROGRAMVERSION', '0.1.0')} ${adifField('CREATED_TIMESTAMP', nowTimestamp)}`,
      '<EOH>',
      '',
    ];

    files.push({
      filename,
      parkRef: bucket.parkRef,
      utcDate: bucket.utcDate,
      recordCount: bucket.rows.length,
      p2pRecordCount: bucket.p2pCount,
      content: headerLines.join('\r\n') + bucket.rows.join('\r\n') + '\r\n',
    });
  }

  return files.sort((a, b) => a.utcDate.localeCompare(b.utcDate) || a.parkRef.localeCompare(b.parkRef));
}

export function bundleAdifFilesToZip(files: GeneratedAdifFile[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) {
    entries[f.filename] = strToU8(f.content);
  }
  return zipSync(entries, { level: 6 });
}
