import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  FileCode2,
  FileText,
  RotateCcw,
  Timer,
  Upload,
  X,
} from 'lucide-react';
import { dexieLogRepository } from '../db/repository';
import { bundleAdifFilesToZip, generatePotaAdifFiles } from '../engine/adifExporter';
import { generateCabrillo } from '../engine/cabrilloExporter';
import type { ContestSummary } from '../engine/contestEngine';
import { useLoggerStore } from '../store/useLoggerStore';
import type { ContestDefinition, OperatorLocationType, QsoRecord } from '../types/models';

interface InlineConfigBarProps {
  qsos: QsoRecord[];
  contestSummary: ContestSummary;
}

function triggerDownload(filename: string, data: string | Uint8Array, mime: string) {
  const blob =
    typeof data === 'string'
      ? new Blob([data], { type: mime })
      : new Blob([Uint8Array.from(data)], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const InlineConfigBar: React.FC<InlineConfigBarProps> = ({ qsos, contestSummary }) => {
  const activeInlinePanel = useLoggerStore((s) => s.activeInlinePanel);
  const setInlinePanel = useLoggerStore((s) => s.setInlinePanel);
  const session = useLoggerStore((s) => s.session);
  const contest = useLoggerStore((s) => s.contest);
  const enableOnlineHamDb = useLoggerStore((s) => s.enableOnlineHamDb);
  const setEnableOnlineHamDb = useLoggerStore((s) => s.setEnableOnlineHamDb);
  const updateSession = useLoggerStore((s) => s.updateSession);
  const updateContest = useLoggerStore((s) => s.updateContest);
  const scheduleTestRolloverInSeconds = useLoggerStore((s) => s.scheduleTestRolloverInSeconds);
  const resetLiveContestWindow = useLoggerStore((s) => s.resetLiveContestWindow);
  const init = useLoggerStore((s) => s.init);

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const contestFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);

  const cabrilloPreview = useMemo(() => {
    if (!session || !contest || activeInlinePanel !== 'EXPORT') return null;
    return generateCabrillo(session, contest, qsos, contestSummary);
  }, [session, contest, qsos, contestSummary, activeInlinePanel]);

  const adifFiles = useMemo(() => {
    if (!session || activeInlinePanel !== 'EXPORT') return [];
    return generatePotaAdifFiles(session, qsos);
  }, [session, qsos, activeInlinePanel]);

  if (activeInlinePanel === 'NONE' || !session || !contest) return null;

  const activeQsoCount = qsos.filter((q) => !q.deletedAtUtc).length;
  const potaOnlyExcludedCount = qsos.filter((q) => !q.deletedAtUtc && !q.contestEligible).length;

  const handleImportContestJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ContestDefinition;
      if (!parsed.id || !parsed.multipliers?.counties || !parsed.window?.startUtc) {
        throw new Error('Missing required ContestDefinition fields (id, window, multipliers.counties)');
      }
      await updateContest(parsed);
      await updateSession({ contestId: parsed.id });
      setStatusMsg(`Loaded contest definition: ${parsed.name}`);
    } catch (err) {
      setStatusMsg(`Failed to import contest JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
    e.target.value = '';
  };

  const handleExportBackup = async () => {
    const json = await dexieLogRepository.exportBackupJson(session.id);
    const ts = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    triggerDownload(`${session.stationCallsign}_POTAcontester_backup_${ts}.json`, json, 'application/json');
    setStatusMsg('Downloaded full session JSON backup.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { importedCount } = await dexieLogRepository.importBackupJson(text);
      await init();
      setStatusMsg(`Restored backup (${importedCount} QSOs).`);
    } catch (err) {
      setStatusMsg(`Backup import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    e.target.value = '';
  };

  return (
    <section className="shrink-0 border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/95 px-3 py-2.5 text-xs">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
          {activeInlinePanel === 'EXPORT'
            ? 'Dual-Export Engine (Cabrillo v3.0 & Multi-Park POTA ADIF 3.1.4)'
            : 'Station, Contest Window & Rule Configuration'}
        </h2>
        <div className="flex items-center gap-3">
          {statusMsg && (
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {statusMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => setInlinePanel('NONE')}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
            title="Close panel"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {activeInlinePanel === 'EXPORT' && cabrilloPreview && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Cabrillo Box */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-slate-900 dark:text-sky-300 flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                Contest Cabrillo (.cbr)
              </span>
              <span className="font-mono-ham text-[11px] text-slate-500">
                {cabrilloPreview.expandedLineCount} lines
              </span>
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-2">
              Includes <strong>{cabrilloPreview.rawQsoCount}</strong> contest QSOs (expanded to{' '}
              <strong>{cabrilloPreview.expandedLineCount}</strong> Cabrillo lines for county-lines). Excludes{' '}
              <strong>{potaOnlyExcludedCount}</strong> POTA-Only QSOs.
            </p>
            <button
              type="button"
              onClick={() => {
                triggerDownload(cabrilloPreview.filename, cabrilloPreview.content, 'text/plain;charset=utf-8');
                setStatusMsg(`Exported ${cabrilloPreview.filename}`);
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 font-semibold text-white hover:bg-sky-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download {cabrilloPreview.filename}</span>
            </button>
          </div>

          {/* POTA ADIF Multi-Park Box */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                <Archive className="h-3.5 w-3.5" />
                POTA ADIF Files ({adifFiles.length})
              </span>
              <span className="text-[11px] text-slate-500">{activeQsoCount} total QSOs</span>
            </div>
            <div className="flex flex-wrap gap-1 mb-2 max-h-16 overflow-y-auto">
              {adifFiles.length === 0 ? (
                <span className="text-[11px] text-slate-500 italic">Log QSOs with an active park to generate ADIF files.</span>
              ) : (
                adifFiles.map((f) => (
                  <button
                    key={f.filename}
                    type="button"
                    onClick={() => {
                      triggerDownload(f.filename, f.content, 'text/plain;charset=utf-8');
                      setStatusMsg(`Exported ${f.filename} (${f.recordCount} records)`);
                    }}
                    className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 font-mono-ham text-[10px] text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900"
                    title={`Download ${f.filename} (${f.recordCount} ADIF rows, ${f.p2pRecordCount} P2P)`}
                  >
                    <Download className="h-2.5 w-2.5" />
                    <span>{f.filename}</span>
                    <span className="opacity-70">({f.recordCount})</span>
                  </button>
                ))
              )}
            </div>
            <button
              type="button"
              disabled={adifFiles.length === 0}
              onClick={() => {
                if (adifFiles.length === 1) {
                  const f = adifFiles[0];
                  triggerDownload(f.filename, f.content, 'text/plain;charset=utf-8');
                  setStatusMsg(`Exported ${f.filename}`);
                } else {
                  const zipBytes = bundleAdifFilesToZip(adifFiles);
                  const ts = new Date().toISOString().slice(0, 10).replace(/-/g, '');
                  const zipName = `${session.stationCallsign}_POTA_ADIF_${ts}.zip`;
                  triggerDownload(zipName, zipBytes, 'application/zip');
                  setStatusMsg(`Exported ${adifFiles.length} ADIF files in ${zipName}`);
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {adifFiles.length <= 1 ? 'Download POTA ADIF (.adi)' : `Download All ${adifFiles.length} ADIF Files (.zip)`}
              </span>
            </button>
          </div>

          {/* Local Backup Box */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 flex flex-col justify-between">
            <div>
              <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 mb-1.5">
                <FileCode2 className="h-3.5 w-3.5" />
                Local-First JSON Backup
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400 mb-2">
                Export or restore the complete IndexedDB session (QSOs, parks, contest rules) as portable JSON.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleExportBackup()}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Backup JSON</span>
              </button>
              <button
                type="button"
                onClick={() => backupFileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Restore JSON</span>
              </button>
              <input
                ref={backupFileRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportBackup(e)}
                className="hidden"
              />
            </div>
          </div>
        </div>
      )}

      {activeInlinePanel === 'STATION_CONFIG' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Station Identity */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200">Station &amp; Sent Exchange</div>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[10px] uppercase text-slate-500">Station Callsign</span>
                <input
                  type="text"
                  value={session.stationCallsign}
                  onChange={(e) =>
                    void updateSession({
                      stationCallsign: e.target.value.toUpperCase(),
                      operatorCallsign: e.target.value.toUpperCase(),
                    })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-mono-ham uppercase text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] uppercase text-slate-500">My Grid Square</span>
                <input
                  type="text"
                  value={session.myGrid}
                  onChange={(e) => void updateSession({ myGrid: e.target.value.toUpperCase() })}
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-mono-ham uppercase text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] uppercase text-slate-500">Sent County / Line (e.g. KING or KING/SNO)</span>
                <input
                  type="text"
                  value={session.myCountyExchanges.join('/')}
                  onChange={(e) => {
                    const tokens = e.target.value
                      .toUpperCase()
                      .split(/[/+, ]+/)
                      .filter(Boolean);
                    void updateSession({ myCountyExchanges: tokens.length > 0 ? tokens : [''] });
                  }}
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-mono-ham uppercase text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] uppercase text-slate-500">Contest Location</span>
                <select
                  value={session.operatorLocationType}
                  onChange={(e) =>
                    void updateSession({ operatorLocationType: e.target.value as OperatorLocationType })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-white"
                >
                  <option value="IN_STATE">In-State ({contest.homeState})</option>
                  <option value="OUT_OF_STATE">Out-of-State</option>
                </select>
              </label>
            </div>
            <label className="inline-flex items-center gap-2 pt-1 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={enableOnlineHamDb}
                onChange={(e) => setEnableOnlineHamDb(e.target.checked)}
                className="rounded"
              />
              <span>Enable online HamDB callsign lookup (caches to IndexedDB; falls back offline)</span>
            </label>
          </div>

          {/* Contest Window & Rollover Tester */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
              <span>Contest Window (UTC)</span>
              <span className="font-mono-ham text-[10px] text-sky-600 dark:text-sky-400">
                {contest.cabrilloContestName}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-1.5 font-mono-ham text-[11px]">
              <label className="block">
                <span className="font-sans text-[10px] uppercase text-slate-500">Start UTC (ISO-8601)</span>
                <input
                  type="text"
                  value={contest.window.startUtc}
                  onChange={(e) =>
                    void updateContest({
                      ...contest,
                      window: { ...contest.window, startUtc: e.target.value },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="font-sans text-[10px] uppercase text-slate-500">End UTC (ISO-8601)</span>
                <input
                  type="text"
                  value={contest.window.endUtc}
                  onChange={(e) =>
                    void updateContest({
                      ...contest,
                      window: { ...contest.window, endUtc: e.target.value },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-white"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  void scheduleTestRolloverInSeconds(10);
                  setStatusMsg('Contest set to end in 10 seconds — watch automatic POTA-Only rollover!');
                }}
                className="inline-flex items-center gap-1 rounded bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
              >
                <Timer className="h-3 w-3" />
                <span>Test Rollover (End in 10s)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void resetLiveContestWindow();
                  setStatusMsg('Contest window reset to active (ends in 2h).');
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset Active 2h Window</span>
              </button>
            </div>
          </div>

          {/* Custom Contest JSON Loader */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 flex flex-col justify-between">
            <div>
              <div className="font-bold text-slate-800 dark:text-slate-200 mb-1">JSON Contest Rule Engine</div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Active: <strong>{contest.name}</strong> ({contest.multipliers.counties.length} counties, CW/DIG{' '}
                {contest.scoring.pointsByModeGroup.CW} pts, PH {contest.scoring.pointsByModeGroup.PH} pts, county-line
                delimiters <code className="font-mono-ham">{contest.countyLine.delimiters.join(' ')}</code>).
              </p>
            </div>
            <div className="flex gap-2 mt-2">
              <button
                type="button"
                onClick={() => contestFileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Load Contest JSON</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerDownload(
                    `${contest.id}.json`,
                    JSON.stringify(contest, null, 2),
                    'application/json',
                  );
                }}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Rules JSON</span>
              </button>
              <input
                ref={contestFileRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportContestJson(e)}
                className="hidden"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
