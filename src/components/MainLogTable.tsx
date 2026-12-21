import React, { useMemo, useState } from 'react';
import { Check, Filter, Pencil, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { ALL_BANDS, PRIMARY_MODES, mapModeToContestGroup, parseParkList } from '../engine/bands';
import { parseContestExchange, type ContestSummary } from '../engine/contestEngine';
import { useLoggerStore, type LogFilterType } from '../store/useLoggerStore';
import type { AdifMode, Band, QsoRecord } from '../types/models';

interface MainLogTableProps {
  qsos: QsoRecord[];
  contestSummary: ContestSummary;
}

interface InlineEditDraft {
  callsign: string;
  freqKhz: string;
  band: Band;
  mode: AdifMode;
  rstSent: string;
  rstRcvd: string;
  exchangeRaw: string;
  myParksStr: string;
  theirParksStr: string;
  notes: string;
  contestEligible: boolean;
}

export const MainLogTable: React.FC<MainLogTableProps> = ({ qsos, contestSummary }) => {
  const contest = useLoggerStore((s) => s.contest);
  const logFilter = useLoggerStore((s) => s.logFilter);
  const logSearch = useLoggerStore((s) => s.logSearch);
  const editingQsoId = useLoggerStore((s) => s.editingQsoId);
  const lastDeletedQsoId = useLoggerStore((s) => s.lastDeletedQsoId);

  const setLogFilter = useLoggerStore((s) => s.setLogFilter);
  const setLogSearch = useLoggerStore((s) => s.setLogSearch);
  const setEditingQsoId = useLoggerStore((s) => s.setEditingQsoId);
  const saveEditedQso = useLoggerStore((s) => s.saveEditedQso);
  const deleteQso = useLoggerStore((s) => s.deleteQso);
  const undoLastDelete = useLoggerStore((s) => s.undoLastDelete);
  const clearCurrentLog = useLoggerStore((s) => s.clearCurrentLog);

  const [draft, setDraft] = useState<InlineEditDraft | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const activeQsos = useMemo(() => {
    const query = logSearch.trim().toUpperCase();
    return qsos
      .filter((q) => !q.deletedAtUtc)
      .filter((q) => {
        if (logFilter === 'CONTEST') return q.contestEligible;
        if (logFilter === 'POTA_ONLY') return q.logMode === 'POTA_ONLY';
        if (logFilter === 'P2P') return q.isP2P;
        return true;
      })
      .filter((q) => {
        if (!query) return true;
        return (
          q.callsign.toUpperCase().includes(query) ||
          q.exchangeRaw.toUpperCase().includes(query) ||
          q.contestExchanges.some((e) => e.includes(query)) ||
          q.theirParks.some((p) => p.includes(query)) ||
          q.myParks.some((p) => p.includes(query)) ||
          (q.notes?.toUpperCase().includes(query) ?? false)
        );
      })
      .sort((a, b) => b.seq - a.seq);
  }, [qsos, logFilter, logSearch]);

  const startEdit = (q: QsoRecord) => {
    setEditingQsoId(q.id);
    setDraft({
      callsign: q.callsign,
      freqKhz: q.freqKhz.toFixed(1),
      band: q.band,
      mode: q.mode,
      rstSent: q.rstSent,
      rstRcvd: q.rstRcvd,
      exchangeRaw: q.exchangeRaw,
      myParksStr: q.myParks.join(', '),
      theirParksStr: q.theirParks.join(', '),
      notes: q.notes ?? '',
      contestEligible: q.contestEligible,
    });
  };

  const commitEdit = async (original: QsoRecord) => {
    if (!draft || !contest) return;
    const freqNum = Number(draft.freqKhz);
    const parsedEx = parseContestExchange(draft.exchangeRaw, contest);
    const parsedMy = parseParkList(draft.myParksStr);
    const parsedTheir = parseParkList(draft.theirParksStr);

    const updated: QsoRecord = {
      ...original,
      callsign: draft.callsign.trim().toUpperCase() || original.callsign,
      freqKhz: Number.isFinite(freqNum) && freqNum > 0 ? freqNum : original.freqKhz,
      band: draft.band,
      mode: draft.mode,
      contestModeGroup: mapModeToContestGroup(draft.mode, contest.modeGroupMapping),
      rstSent: draft.rstSent.trim() || original.rstSent,
      rstRcvd: draft.rstRcvd.trim() || original.rstRcvd,
      exchangeRaw: draft.exchangeRaw.trim().toUpperCase(),
      contestExchanges: parsedEx.canonicalCodes,
      myParks: parsedMy.valid.length > 0 ? parsedMy.valid : original.myParks,
      theirParks: parsedTheir.valid,
      isP2P: parsedTheir.valid.length > 0,
      notes: draft.notes.trim() || undefined,
      contestEligible: draft.contestEligible,
      logMode: draft.contestEligible ? 'CONTEST_POTA' : 'POTA_ONLY',
      updatedAtUtc: new Date().toISOString(),
    };

    await saveEditedQso(updated);
    setDraft(null);
  };

  const filters: Array<{ id: LogFilterType; label: string }> = [
    { id: 'ALL', label: 'All' },
    { id: 'CONTEST', label: 'Contest+POTA' },
    { id: 'POTA_ONLY', label: 'POTA Only' },
    { id: 'P2P', label: 'P2P' },
  ];

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-slate-950 border-r border-slate-300 dark:border-slate-800">
      {/* Toolbar */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/80 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200 mr-1">
            Log ({activeQsos.length})
          </span>
          <div className="inline-flex rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 p-0.5">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setLogFilter(f.id)}
                className={`rounded px-2 py-0.5 text-[11px] font-semibold transition ${
                  logFilter === f.id
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {confirmReset ? (
            <div className="inline-flex items-center gap-1.5 rounded border border-rose-500/70 bg-rose-50 dark:bg-rose-950/70 px-2 py-0.5 text-[11px] font-semibold text-rose-800 dark:text-rose-200">
              <span>Reset all {activeQsos.length} QSOs?</span>
              <button
                type="button"
                onClick={async () => {
                  await clearCurrentLog();
                  setConfirmReset(false);
                }}
                className="rounded bg-rose-600 hover:bg-rose-500 text-white px-2 py-0.5 text-[10px] font-bold"
              >
                Yes, Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="rounded hover:bg-slate-200 dark:hover:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-400"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={activeQsos.length === 0}
              onClick={() => setConfirmReset(true)}
              title={
                activeQsos.length === 0
                  ? 'Log is already empty'
                  : `Reset / clear all ${activeQsos.length} QSOs in active session`
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-40 disabled:pointer-events-none transition"
            >
              <Trash2 className="h-3 w-3" />
              <span>Reset Log</span>
            </button>
          )}

          {lastDeletedQsoId && (
            <button
              type="button"
              onClick={() => void undoLastDelete()}
              className="inline-flex items-center gap-1 rounded border border-amber-500/60 bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Undo Delete</span>
            </button>
          )}
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
            <input
              type="text"
              value={logSearch}
              onChange={(e) => setLogSearch(e.target.value)}
              placeholder="Filter call/exch/park..."
              className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 pl-6 pr-2 py-0.5 text-xs text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Scrollable Log Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-900 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-b border-slate-300 dark:border-slate-700">
            <tr>
              <th className="py-1.5 px-2 w-10">#</th>
              <th className="py-1.5 px-2 w-16">UTC</th>
              <th className="py-1.5 px-2">Callsign</th>
              <th className="py-1.5 px-2">Band / Freq</th>
              <th className="py-1.5 px-2">Mode</th>
              <th className="py-1.5 px-2">RST</th>
              <th className="py-1.5 px-2">Exchange</th>
              <th className="py-1.5 px-2">Their Park</th>
              <th className="py-1.5 px-2">Status / Badges</th>
              <th className="py-1.5 px-2">Notes</th>
              <th className="py-1.5 px-2 w-14 text-right">Edit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800/80">
            {activeQsos.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-10 text-center text-slate-500 dark:text-slate-400">
                  <div className="font-semibold text-sm mb-1">No QSOs logged yet</div>
                  <div className="text-xs">
                    Type a callsign in the entry bar above, hit <kbd className="rounded border px-1 font-mono-ham">Space</kbd> to jump to Exchange, and press{' '}
                    <kbd className="rounded border px-1 font-mono-ham">Enter</kbd> to log immediately.
                  </div>
                </td>
              </tr>
            ) : (
              activeQsos.map((q) => {
                const isEditing = editingQsoId === q.id && draft !== null;
                const isDupe = contestSummary.dupeQsoIds.has(q.id);
                const isBonus = contestSummary.bonusQsoIds.has(q.id);
                const isCountyLine = q.contestExchanges.length > 1;
                const utcHm = `${q.timeOnUtc.slice(0, 2)}:${q.timeOnUtc.slice(2, 4)}`;

                if (isEditing && draft) {
                  return (
                    <tr key={q.id} className="bg-sky-50 dark:bg-sky-950/40">
                      <td colSpan={11} className="p-2">
                        <div className="grid grid-cols-2 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 items-end text-[11px]">
                          <label className="col-span-2">
                            <span className="text-[10px] uppercase text-slate-500">Callsign</span>
                            <input
                              type="text"
                              value={draft.callsign}
                              onChange={(e) => setDraft({ ...draft, callsign: e.target.value.toUpperCase() })}
                              className="w-full rounded border border-sky-500 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono-ham font-bold uppercase"
                            />
                          </label>
                          <label className="col-span-1">
                            <span className="text-[10px] uppercase text-slate-500">Band</span>
                            <select
                              value={draft.band}
                              onChange={(e) => setDraft({ ...draft, band: e.target.value as Band })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-1"
                            >
                              {ALL_BANDS.map((b) => (
                                <option key={b} value={b}>{b}</option>
                              ))}
                            </select>
                          </label>
                          <label className="col-span-1">
                            <span className="text-[10px] uppercase text-slate-500">Freq kHz</span>
                            <input
                              type="text"
                              value={draft.freqKhz}
                              onChange={(e) => setDraft({ ...draft, freqKhz: e.target.value })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono-ham"
                            />
                          </label>
                          <label className="col-span-1">
                            <span className="text-[10px] uppercase text-slate-500">Mode</span>
                            <select
                              value={draft.mode}
                              onChange={(e) => setDraft({ ...draft, mode: e.target.value as AdifMode })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-1"
                            >
                              {PRIMARY_MODES.map((m) => (
                                <option key={m} value={m}>{m}</option>
                              ))}
                            </select>
                          </label>
                          <label className="col-span-1">
                            <span className="text-[10px] uppercase text-slate-500">RST S/R</span>
                            <div className="flex gap-1">
                              <input
                                type="text"
                                value={draft.rstSent}
                                onChange={(e) => setDraft({ ...draft, rstSent: e.target.value })}
                                className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-1 font-mono-ham text-center"
                              />
                              <input
                                type="text"
                                value={draft.rstRcvd}
                                onChange={(e) => setDraft({ ...draft, rstRcvd: e.target.value })}
                                className="w-1/2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1 py-1 font-mono-ham text-center"
                              />
                            </div>
                          </label>
                          <label className="col-span-2">
                            <span className="text-[10px] uppercase text-slate-500">Exchange</span>
                            <input
                              type="text"
                              value={draft.exchangeRaw}
                              onChange={(e) => setDraft({ ...draft, exchangeRaw: e.target.value.toUpperCase() })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono-ham uppercase"
                            />
                          </label>
                          <label className="col-span-2">
                            <span className="text-[10px] uppercase text-slate-500">Their Park(s)</span>
                            <input
                              type="text"
                              value={draft.theirParksStr}
                              onChange={(e) => setDraft({ ...draft, theirParksStr: e.target.value.toUpperCase() })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono-ham uppercase"
                            />
                          </label>
                          <label className="col-span-2">
                            <span className="text-[10px] uppercase text-slate-500">My Park(s)</span>
                            <input
                              type="text"
                              value={draft.myParksStr}
                              onChange={(e) => setDraft({ ...draft, myParksStr: e.target.value.toUpperCase() })}
                              className="w-full rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 font-mono-ham uppercase"
                            />
                          </label>

                          <div className="col-span-full flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-3 flex-1 min-w-[200px]">
                              <input
                                type="text"
                                value={draft.notes}
                                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                                placeholder="Notes..."
                                className="flex-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs"
                              />
                              <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap">
                                <input
                                  type="checkbox"
                                  checked={draft.contestEligible}
                                  onChange={(e) => setDraft({ ...draft, contestEligible: e.target.checked })}
                                />
                                <span>Contest Eligible (Include in Cabrillo)</span>
                              </label>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => void commitEdit(q)}
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-500"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Save</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingQsoId(null);
                                  setDraft(null);
                                }}
                                className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs font-semibold"
                              >
                                <X className="h-3.5 w-3.5" />
                                <span>Cancel</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void deleteQso(q.id)}
                                className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-1 text-xs font-semibold text-white hover:bg-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={q.id}
                    onClick={() => startEdit(q)}
                    title="Click to edit inline"
                    className={`cursor-pointer transition-colors hover:bg-sky-50/80 dark:hover:bg-slate-800/70 ${
                      isDupe ? 'bg-rose-50/50 dark:bg-rose-950/20' : ''
                    }`}
                  >
                    <td className="py-1 px-2 font-mono-ham text-slate-400">{q.seq}</td>
                    <td className="py-1 px-2 font-mono-ham text-slate-700 dark:text-slate-300" title={`${q.qsoDateUtc} ${q.timeOnUtc} UTC`}>
                      {utcHm}
                    </td>
                    <td className="py-1 px-2 font-mono-ham font-bold text-slate-950 dark:text-white">
                      {q.callsign}
                    </td>
                    <td className="py-1 px-2 font-mono-ham text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">{q.band}</span>{' '}
                      <span className="text-[10px] text-slate-400">{q.freqKhz.toFixed(1)}</span>
                    </td>
                    <td className="py-1 px-2 font-mono-ham font-semibold text-slate-700 dark:text-slate-300">
                      {q.mode}
                    </td>
                    <td className="py-1 px-2 font-mono-ham text-slate-600 dark:text-slate-400">
                      {q.rstSent}/{q.rstRcvd}
                    </td>
                    <td className="py-1 px-2 font-mono-ham font-bold text-sky-700 dark:text-sky-300">
                      {q.contestExchanges.length > 0 ? q.contestExchanges.join('/') : q.exchangeRaw || '—'}
                    </td>
                    <td className="py-1 px-2 font-mono-ham text-purple-700 dark:text-purple-300">
                      {q.theirParks.length > 0 ? q.theirParks.join(', ') : '—'}
                    </td>
                    <td className="py-1 px-2">
                      <div className="flex flex-wrap items-center gap-1">
                        {q.logMode === 'CONTEST_POTA' ? (
                          <span className="rounded bg-emerald-600/90 dark:bg-emerald-500/25 px-1.5 py-0.5 text-[9px] font-bold text-white dark:text-emerald-300 border border-emerald-500/30">
                            CONTEST+POTA
                          </span>
                        ) : (
                          <span className="rounded bg-amber-500/90 dark:bg-amber-500/25 px-1.5 py-0.5 text-[9px] font-bold text-slate-950 dark:text-amber-300 border border-amber-500/30">
                            POTA ONLY
                          </span>
                        )}
                        {q.isP2P && (
                          <span className="rounded bg-purple-600 dark:bg-purple-500/30 px-1.5 py-0.5 text-[9px] font-bold text-white dark:text-purple-200 border border-purple-500/40">
                            P2P{q.theirParks.length > 1 ? ` ×${q.theirParks.length}` : ''}
                          </span>
                        )}
                        {isCountyLine && q.contestEligible && (
                          <span className="rounded bg-indigo-600 dark:bg-indigo-500/30 px-1.5 py-0.5 text-[9px] font-bold text-white dark:text-indigo-200 border border-indigo-500/40">
                            CTY ×{q.contestExchanges.length}
                          </span>
                        )}
                        {isBonus && (
                          <span className="rounded bg-yellow-500 px-1.5 py-0.5 text-[9px] font-bold text-slate-950">
                            BONUS
                          </span>
                        )}
                        {isDupe && (
                          <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold text-white">
                            DUPE
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-1 px-2 max-w-[140px] truncate text-slate-500 dark:text-slate-400" title={q.notes ?? ''}>
                      {q.notes ?? ''}
                    </td>
                    <td className="py-1 px-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startEdit(q);
                        }}
                        className="rounded p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700 hover:text-slate-800 dark:hover:text-white"
                        title="Edit QSO inline"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
