import React from 'react';
import { Award, CheckCircle2, Gauge, Trees, Trophy } from 'lucide-react';
import type { ContestSummary, ContestWindowState } from '../engine/contestEngine';
import { POTA_ACTIVATION_THRESHOLD, type PotaStatsSummary } from '../engine/potaEngine';

interface StatsSidebarProps {
  contestSummary: ContestSummary;
  potaStats: PotaStatsSummary;
  windowState: ContestWindowState;
}

export const StatsSidebar: React.FC<StatsSidebarProps> = ({
  contestSummary,
  potaStats,
  windowState,
}) => {
  const isPotaOnly = windowState.effectiveLogMode === 'POTA_ONLY';

  return (
    <aside className="flex flex-col h-full min-h-0 bg-slate-100/60 dark:bg-slate-900/70 p-2.5 gap-2.5 overflow-y-auto">
      {/* Live QSO Rate Box */}
      <div className="rounded border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 p-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
          <Gauge className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          <span>Live Rate (QSOs / Hr)</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-center">
            <div className="text-[10px] uppercase text-slate-500">Last 20m</div>
            <div className="font-mono-ham text-xl font-extrabold text-sky-700 dark:text-sky-300">
              {contestSummary.rate20m}
            </div>
          </div>
          <div className="rounded bg-slate-100 dark:bg-slate-900 px-2 py-1.5 text-center">
            <div className="text-[10px] uppercase text-slate-500">Last 60m</div>
            <div className="font-mono-ham text-xl font-extrabold text-slate-800 dark:text-slate-200">
              {contestSummary.rate60m}
            </div>
          </div>
        </div>
      </div>

      {/* POTA Activation Progress Bars (Highlighted especially in POTA-Only Mode) */}
      <div
        className={`rounded border p-2.5 ${
          isPotaOnly
            ? 'border-emerald-500/60 bg-white dark:bg-slate-950 ring-1 ring-emerald-500/30'
            : 'border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950'
        }`}
      >
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Trees className="h-3.5 w-3.5" />
            <span>POTA Activation</span>
          </div>
          <span className="font-mono-ham text-[10px] text-slate-500">UTC {potaStats.utcDate}</span>
        </div>

        {potaStats.parks.length === 0 ? (
          <div className="text-[11px] text-slate-500 italic">
            Add 1–4 parks in the header to track activation progress.
          </div>
        ) : (
          <div className="space-y-2.5">
            {potaStats.parks.map((park) => (
              <div key={park.ref} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono-ham font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                    {park.ref}
                    {park.isActivatedToday && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                    )}
                  </span>
                  <span
                    className={`font-mono-ham text-[11px] font-bold ${
                      park.isActivatedToday
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {park.todayUniqueQsos} / {POTA_ACTIVATION_THRESHOLD}
                    {park.isActivatedToday ? ' VALID' : ''}
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      park.isActivatedToday ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    style={{ width: `${park.percentComplete}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>{park.name ?? 'Active Park'}</span>
                  <span>P2P: {park.todayP2pCredits}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 grid grid-cols-2 gap-1 text-[11px]">
          <div>
            <span className="text-slate-500">Total POTA:</span>{' '}
            <strong className="font-mono-ham text-slate-900 dark:text-white">{potaStats.totalPotaQsos}</strong>
          </div>
          <div className="text-right">
            <span className="text-slate-500">P2P Credits:</span>{' '}
            <strong className="font-mono-ham text-purple-700 dark:text-purple-300">
              {potaStats.totalCartesianP2pCredits}
            </strong>
          </div>
        </div>
      </div>

      {/* Contest Score & Summary Box */}
      <div
        className={`rounded border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-950 p-2.5 transition-opacity ${
          isPotaOnly ? 'opacity-65' : 'opacity-100'
        }`}
      >
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <Trophy className="h-3.5 w-3.5 text-amber-500" />
            <span>Contest Score</span>
          </div>
          {isPotaOnly && (
            <span className="text-[9px] font-bold uppercase text-amber-600 dark:text-amber-400">
              Final / Frozen
            </span>
          )}
        </div>

        <div className="rounded bg-slate-900 dark:bg-slate-900/90 border border-slate-700 px-3 py-2 text-center mb-2">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Claimed Score</div>
          <div className="font-mono-ham text-2xl font-black text-emerald-400">
            {contestSummary.totalScore.toLocaleString()}
          </div>
        </div>

        <div className="space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Contest QSOs (Valid)</span>
            <span className="font-mono-ham font-bold text-slate-900 dark:text-slate-100">
              {contestSummary.validExpandedContestQsos}
              {contestSummary.expandedContestQsos !== contestSummary.rawContestQsos && (
                <span className="text-[10px] font-normal text-indigo-500 ml-1">
                  ({contestSummary.rawContestQsos} raw)
                </span>
              )}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">QSO Points</span>
            <span className="font-mono-ham font-bold text-slate-900 dark:text-slate-100">
              {contestSummary.totalQsoPoints}
              <span className="text-[10px] font-normal text-slate-400 ml-1">
                (CW/D:{contestSummary.pointsByModeGroup.CW + contestSummary.pointsByModeGroup.DIG} PH:{contestSummary.pointsByModeGroup.PH})
              </span>
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500 dark:text-slate-400">Total Multipliers</span>
            <span className="font-mono-ham font-bold text-sky-700 dark:text-sky-300">
              {contestSummary.totalMultipliers}
            </span>
          </div>
          {contestSummary.bonusPoints > 0 && (
            <div className="flex justify-between text-amber-600 dark:text-amber-400">
              <span className="inline-flex items-center gap-1 font-medium">
                <Award className="h-3 w-3" />
                Bonus Points
              </span>
              <span className="font-mono-ham font-bold">+{contestSummary.bonusPoints}</span>
            </div>
          )}
          {contestSummary.dupeExpandedCount > 0 && (
            <div className="flex justify-between text-rose-600 dark:text-rose-400 text-[11px]">
              <span>Contest Dupes (0 pts)</span>
              <span className="font-mono-ham font-bold">{contestSummary.dupeExpandedCount}</span>
            </div>
          )}
        </div>
      </div>

      {/* Compact Keyboard Hints Footer Card */}
      <div className="mt-auto rounded border border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/60 px-2.5 py-1.5 text-[10px] text-slate-500 dark:text-slate-400 space-y-0.5">
        <div className="font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">Hotkeys</div>
        <div className="flex justify-between">
          <span>Space (from Call)</span>
          <span className="font-mono-ham">Jump → Exchange</span>
        </div>
        <div className="flex justify-between">
          <span>Tab / Shift+Tab</span>
          <span className="font-mono-ham">Step All Fields</span>
        </div>
        <div className="flex justify-between">
          <span>Enter / Esc</span>
          <span className="font-mono-ham">Log / Clear</span>
        </div>
        <div className="flex justify-between">
          <span>Alt + C</span>
          <span className="font-mono-ham">Focus Callsign</span>
        </div>
      </div>
    </aside>
  );
};
