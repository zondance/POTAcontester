import React, { useMemo, useRef, useState } from 'react';
import {
  Archive,
  CalendarDays,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileCode2,
  FileText,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Timer,
  Trash2,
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
  const sessions = useLoggerStore((s) => s.sessions);
  const contest = useLoggerStore((s) => s.contest);
  const contests = useLoggerStore((s) => s.contests);
  const parksCatalogMeta = useLoggerStore((s) => s.parksCatalogMeta);
  const parksSyncing = useLoggerStore((s) => s.parksSyncing);
  const datesManifest = useLoggerStore((s) => s.datesManifest);

  const enableOnlineHamDb = useLoggerStore((s) => s.enableOnlineHamDb);
  const setEnableOnlineHamDb = useLoggerStore((s) => s.setEnableOnlineHamDb);
  const updateSession = useLoggerStore((s) => s.updateSession);
  const startNewSession = useLoggerStore((s) => s.startNewSession);
  const switchSession = useLoggerStore((s) => s.switchSession);
  const deleteSession = useLoggerStore((s) => s.deleteSession);
  const clearCurrentLog = useLoggerStore((s) => s.clearCurrentLog);
  const updateContest = useLoggerStore((s) => s.updateContest);
  const switchContest = useLoggerStore((s) => s.switchContest);
  const activateUpcomingEvent = useLoggerStore((s) => s.activateUpcomingEvent);
  const applyContestYearSchedule = useLoggerStore((s) => s.applyContestYearSchedule);
  const syncContestDatesFromManifest = useLoggerStore((s) => s.syncContestDatesFromManifest);
  const syncParksCatalog = useLoggerStore((s) => s.syncParksCatalog);
  const importParksCsv = useLoggerStore((s) => s.importParksCsv);
  const scheduleTestRolloverInSeconds = useLoggerStore((s) => s.scheduleTestRolloverInSeconds);
  const resetLiveContestWindow = useLoggerStore((s) => s.resetLiveContestWindow);
  const init = useLoggerStore((s) => s.init);

  const currentYear = new Date().getUTCFullYear();
  const [scheduleYear, setScheduleYear] = useState<number>(currentYear);
  const [builtInOnly, setBuiltInOnly] = useState(false);
  const [upcomingSearch, setUpcomingSearch] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [confirmResetLog, setConfirmResetLog] = useState(false);
  const contestFileRef = useRef<HTMLInputElement>(null);
  const backupFileRef = useRef<HTMLInputElement>(null);
  const parksCsvRef = useRef<HTMLInputElement>(null);

  const filteredUpcomingEvents = useMemo(() => {
    const feed = datesManifest?.upcomingFeed ?? [];
    const q = upcomingSearch.trim().toLowerCase();
    return feed
      .filter((ev) => (!builtInOnly ? true : Boolean(ev.matchedContestId)))
      .filter((ev) => {
        if (!q) return true;
        return (
          ev.title.toLowerCase().includes(q) ||
          (ev.state?.toLowerCase().includes(q) ?? false) ||
          (ev.description?.toLowerCase().includes(q) ?? false)
        );
      })
      .slice(0, 80);
  }, [datesManifest, builtInOnly, upcomingSearch]);

  const activeContestRulesUrl = contest
    ? datesManifest?.matchedOverrides[contest.id]?.link
    : undefined;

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

  const handleImportParksCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setStatusMsg(`Importing ${file.name}...`);
      const text = await file.text();
      const meta = await importParksCsv(text);
      setStatusMsg(`Imported ${meta.count.toLocaleString()} POTA parks into offline IndexedDB.`);
    } catch (err) {
      setStatusMsg(`CSV import failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    e.target.value = '';
  };

  const handleSyncParks = async () => {
    try {
      setStatusMsg('Syncing offline POTA parks catalog...');
      const meta = await syncParksCatalog(true);
      setStatusMsg(`Synced ${meta.count.toLocaleString()} POTA parks (${meta.scope ?? 'US_CA'}).`);
    } catch (err) {
      setStatusMsg(`Parks sync failed: ${err instanceof Error ? err.message : String(err)}`);
    }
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
    <section className="shrink-0 border-b border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/95 px-3 py-2.5 text-xs max-h-[42vh] overflow-y-auto">
      <div className="flex items-center justify-between mb-2">
        <h2 className="font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
          {activeInlinePanel === 'EXPORT'
            ? 'Dual-Export Engine (Cabrillo v3.0 & Multi-Park POTA ADIF 3.1.4)'
            : 'Station, Contest Library, Schedule & Offline POTA Parks Setup'}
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
        <div className="space-y-3">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          {/* Column 1: Session Management & Station Identity */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 space-y-2.5">
            <div className="space-y-1.5 pb-2 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-200">Session &amp; Logbook</span>
                <span className="font-mono-ham text-[10px] text-slate-500">
                  {activeQsoCount} QSO{activeQsoCount === 1 ? '' : 's'}
                </span>
              </div>

              <label className="block">
                <span className="text-[10px] uppercase text-slate-500">Session Name</span>
                <input
                  type="text"
                  value={session.name}
                  onChange={(e) => void updateSession({ name: e.target.value })}
                  placeholder="e.g. WA Salmon Run — N7URH"
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-white text-xs"
                />
              </label>

              {sessions.length > 1 && (
                <label className="block">
                  <span className="text-[10px] uppercase text-slate-500">Switch Session ({sessions.length})</span>
                  <div className="flex gap-1.5 mt-0.5">
                    <select
                      value={session.id}
                      onChange={(e) => void switchSession(e.target.value)}
                      className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 text-slate-900 dark:text-white text-xs font-semibold"
                    >
                      {sessions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.stationCallsign})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void deleteSession(session.id)}
                      className="rounded border border-slate-300 dark:border-slate-700 p-1 text-slate-400 hover:text-rose-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      title="Delete current session and its QSOs"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </label>
              )}

              <div className="flex gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    void startNewSession();
                    setStatusMsg('Created brand new empty activation session.');
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                  title="Start a new activation logbook (previous logs stay saved in IndexedDB)"
                >
                  <Plus className="h-3 w-3" />
                  <span>New Session</span>
                </button>

                {confirmResetLog ? (
                  <div className="flex-1 inline-flex items-center justify-between gap-1 rounded border border-rose-500 bg-rose-50 dark:bg-rose-950/70 px-1.5 py-0.5 text-[10px] font-bold text-rose-800 dark:text-rose-200">
                    <span>Clear {activeQsoCount} QSOs?</span>
                    <button
                      type="button"
                      onClick={async () => {
                        await clearCurrentLog();
                        setConfirmResetLog(false);
                        setStatusMsg('Log reset: all QSOs cleared for this session.');
                      }}
                      className="rounded bg-rose-600 text-white px-1.5 py-0.5 hover:bg-rose-500"
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmResetLog(false)}
                      className="text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 rounded px-1"
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={activeQsoCount === 0}
                    onClick={() => setConfirmResetLog(true)}
                    className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-rose-500 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40"
                    title="Clear / reset all QSOs in the active session"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>Reset Log</span>
                  </button>
                )}
              </div>
            </div>

            <div className="font-bold text-slate-800 dark:text-slate-200 pt-0.5">Station &amp; Sent Exchange</div>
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
                <span className="text-[10px] uppercase text-slate-500">My State</span>
                <input
                  type="text"
                  value={session.myState}
                  onChange={(e) => void updateSession({ myState: e.target.value.toUpperCase() })}
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-mono-ham uppercase text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="text-[10px] uppercase text-slate-500">Sent County / Line</span>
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
              <label className="col-span-2 block">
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
            <label className="inline-flex items-center gap-2 pt-0.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={enableOnlineHamDb}
                onChange={(e) => setEnableOnlineHamDb(e.target.checked)}
                className="rounded"
              />
              <span>Online HamDB callsign lookup (caches to IndexedDB)</span>
            </label>
          </div>

          {/* Column 2: Multi-Contest Library & Schedule Engine */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 space-y-2">
            <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Contest Library &amp; Schedule
              </span>
              <div className="flex items-center gap-2">
                {activeContestRulesUrl && (
                  <a
                    href={activeContestRulesUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                    title="Open official WA7BNM contest rules & summary"
                  >
                    <span>Rules</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </a>
                )}
                <span className="font-mono-ham text-[10px] text-slate-500">
                  {contest.multipliers.counties.length > 0
                    ? `${contest.multipliers.counties.length} cty`
                    : `${contest.multipliers.statesProvinces.length} mults`}
                </span>
              </div>
            </div>

            <div className="flex gap-1.5">
              <select
                aria-label="Active Contest"
                value={contest.id}
                onChange={(e) => {
                  void switchContest(e.target.value);
                  setStatusMsg(`Switched active contest to ${e.target.value}`);
                }}
                className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1 font-semibold text-slate-900 dark:text-white"
              >
                {contests.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                aria-label="Schedule Year"
                value={scheduleYear}
                onChange={(e) => setScheduleYear(Number(e.target.value))}
                className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-1 font-mono-ham text-slate-900 dark:text-white"
              >
                {[currentYear - 1, currentYear, currentYear + 1, currentYear + 2].map((y) => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>

            {contest.schedule && (
              <div className="text-[10px] text-slate-500 dark:text-slate-400">
                Rule: <strong className="text-slate-700 dark:text-slate-300">{contest.schedule.ruleDescription}</strong>
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5 font-mono-ham text-[10px]">
              <label className="block">
                <span className="font-sans text-[9px] uppercase text-slate-500">Start UTC</span>
                <input
                  type="text"
                  value={contest.window.startUtc}
                  onChange={(e) =>
                    void updateContest({
                      ...contest,
                      window: { ...contest.window, startUtc: e.target.value },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-1 text-slate-900 dark:text-white"
                />
              </label>
              <label className="block">
                <span className="font-sans text-[9px] uppercase text-slate-500">End UTC</span>
                <input
                  type="text"
                  value={contest.window.endUtc}
                  onChange={(e) =>
                    void updateContest({
                      ...contest,
                      window: { ...contest.window, endUtc: e.target.value },
                    })
                  }
                  className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-1 text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {contest.schedule && (
                <button
                  type="button"
                  onClick={() => {
                    void applyContestYearSchedule(scheduleYear);
                    setStatusMsg(`Applied ${scheduleYear} scheduled UTC dates for ${contest.shortName}.`);
                  }}
                  className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-500"
                >
                  <CalendarDays className="h-3 w-3" />
                  <span>Use {scheduleYear} Dates</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  void scheduleTestRolloverInSeconds(10);
                  setStatusMsg('Contest set to end in 10 seconds — watch automatic POTA-Only rollover!');
                }}
                className="inline-flex items-center gap-1 rounded bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500"
              >
                <Timer className="h-3 w-3" />
                <span>Rollover 10s</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void resetLiveContestWindow();
                  setStatusMsg('Contest window reset to active (ends in 2h).');
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Active 2h</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  void syncContestDatesFromManifest().then(setStatusMsg);
                }}
                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700"
                title="Sync upcoming schedules from repo WA7BNM RSS manifest"
              >
                <RefreshCw className="h-3 w-3" />
                <span>WA7BNM Sync</span>
              </button>
            </div>

            {datesManifest && (
              <div className="text-[10px] text-slate-500">
                WA7BNM feed cached: {datesManifest.upcomingCount} events ({datesManifest.generatedAtUtc.slice(0, 10)})
              </div>
            )}
          </div>

          {/* Column 3: Offline POTA Parks Catalog & Custom Contest JSON */}
          <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5 flex flex-col justify-between gap-2">
            <div className="space-y-1.5">
              <div className="font-bold text-emerald-700 dark:text-emerald-400 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5">
                  <Database className="h-3.5 w-3.5" />
                  Offline POTA Parks Directory
                </span>
                <span className="font-mono-ham text-[10px]">
                  {parksCatalogMeta.count.toLocaleString()} parks
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-400">
                Preloaded in IndexedDB for instant offline name, grid, bearing &amp; state prefill.
                {parksCatalogMeta.lastSyncedUtc && (
                  <> Last synced <strong className="font-mono-ham">{parksCatalogMeta.lastSyncedUtc.slice(0, 10)}</strong>.</>
                )}
              </p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={parksSyncing}
                  onClick={() => void handleSyncParks()}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${parksSyncing ? 'animate-spin' : ''}`} />
                  <span>{parksSyncing ? 'Syncing...' : 'Sync Parks DB'}</span>
                </button>
                <button
                  type="button"
                  disabled={parksSyncing}
                  onClick={() => parksCsvRef.current?.click()}
                  className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100"
                  title="Import official all_parks_ext.csv downloaded from pota.app"
                >
                  <Upload className="h-3 w-3" />
                  <span>Import CSV</span>
                </button>
                <input
                  ref={parksCsvRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleImportParksCsv(e)}
                  className="hidden"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 dark:border-slate-800 pt-2 flex gap-1.5">
              <button
                type="button"
                onClick={() => contestFileRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="h-3 w-3" />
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
                className="flex-1 inline-flex items-center justify-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Download className="h-3 w-3" />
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

        {/* Upcoming Contests Browser (WA7BNM 12-Month Calendar & State QSO Parties) */}
        <div className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                Upcoming Contests — WA7BNM 12-Month Calendar ({datesManifest?.upcomingCount ?? 0})
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={builtInOnly}
                  onChange={(e) => setBuiltInOnly(e.target.checked)}
                />
                <span>Built-in Scoring Only</span>
              </label>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
              <input
                type="text"
                value={upcomingSearch}
                onChange={(e) => setUpcomingSearch(e.target.value)}
                placeholder="Search Winter FD, Salmon Run, QSO Party..."
                className="w-60 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 pl-6 pr-2 py-0.5 text-[11px] text-slate-900 dark:text-white focus:border-sky-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded">
            {filteredUpcomingEvents.length === 0 ? (
              <div className="p-3 text-center text-[11px] text-slate-500">
                No matching upcoming contests. Click <strong>WA7BNM Sync</strong> above to refresh.
              </div>
            ) : (
              filteredUpcomingEvents.map((ev) => {
                const startMs = Date.parse(ev.startUtc);
                const endMs = Date.parse(ev.endUtc);
                const now = Date.now();
                const isLive = now >= startMs && now < endMs;
                const daysAway = Math.ceil((startMs - now) / (24 * 60 * 60 * 1000));
                return (
                  <div
                    key={`${ev.title}-${ev.startUtc}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-2 py-1 hover:bg-slate-50 dark:hover:bg-slate-900/70 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold font-mono-ham ${
                          isLive
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {isLive ? 'LIVE' : daysAway <= 0 ? 'TODAY' : `T-${daysAway}d`}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {ev.title}
                      </span>
                      {ev.matchedContestId ? (
                        <span
                          title="POTAcontester includes built-in multipliers (counties or ARRL/RAC sections) and scoring rules for this contest"
                          className="shrink-0 rounded bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-300"
                        >
                          BUILT-IN SCORING
                        </span>
                      ) : (
                        <span
                          title="Loads WA7BNM UTC rollover dates with standard US/CA States & DX multipliers"
                          className="shrink-0 rounded bg-slate-200/80 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-600 dark:text-slate-400"
                        >
                          DATES ONLY
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono-ham text-[10px] text-slate-500 dark:text-slate-400">
                        {ev.startUtc.slice(0, 16).replace('T', ' ')}Z → {ev.endUtc.slice(5, 16).replace('T', ' ')}Z
                      </span>
                      {ev.link && (
                        <a
                          href={ev.link}
                          target="_blank"
                          rel="noreferrer"
                          title="Open official WA7BNM contest rules & details in a new tab"
                          className="inline-flex items-center gap-0.5 rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 hover:border-sky-500 hover:text-sky-600 dark:hover:text-sky-400"
                        >
                          <span>Rules</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          void activateUpcomingEvent(ev).then(setStatusMsg);
                        }}
                        className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-sky-500"
                      >
                        <Play className="h-2.5 w-2.5" />
                        <span>Activate</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
        </div>
      )}
    </section>
  );
};
