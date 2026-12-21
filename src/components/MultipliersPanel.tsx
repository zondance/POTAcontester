import React, { useMemo } from 'react';
import { ChevronLeft, ChevronRight, Globe2, Map as MapIcon } from 'lucide-react';
import type { ContestSummary, ContestWindowState } from '../engine/contestEngine';
import { useLoggerStore } from '../store/useLoggerStore';
import type { CallArea, StateProvinceMultiplierItem } from '../types/models';

interface MultipliersPanelProps {
  contestSummary: ContestSummary;
  windowState: ContestWindowState;
}

const CALL_AREA_ORDER: CallArea[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'VE'];

export const MultipliersPanel: React.FC<MultipliersPanelProps> = ({
  contestSummary,
  windowState,
}) => {
  const contest = useLoggerStore((s) => s.contest);
  const session = useLoggerStore((s) => s.session);
  const collapsed = useLoggerStore((s) => s.multipliersCollapsed);
  const setCollapsed = useLoggerStore((s) => s.setMultipliersCollapsed);

  const statesByArea = useMemo(() => {
    const map = new Map<CallArea, StateProvinceMultiplierItem[]>();
    for (const area of CALL_AREA_ORDER) map.set(area, []);
    for (const item of contest?.multipliers.statesProvinces ?? []) {
      map.get(item.callArea)?.push(item);
    }
    return map;
  }, [contest]);

  if (!contest || !session) return null;

  const isPotaOnly = windowState.effectiveLogMode === 'POTA_ONLY';
  const totalCounties = contest.multipliers.counties.length;
  const workedCountyEntries = contest.multipliers.counties.filter(
    (c) => c.code.toUpperCase() in contestSummary.countiesWorked,
  );
  const remainingCountyEntries = contest.multipliers.counties.filter(
    (c) => !(c.code.toUpperCase() in contestSummary.countiesWorked),
  );

  // Collapsed narrow strip (automatically activated on POTA-Only rollover, expandable on demand)
  if (collapsed) {
    return (
      <aside className="flex flex-col items-center justify-between h-full border-r border-slate-300 dark:border-slate-800 bg-slate-100/90 dark:bg-slate-900/60 py-2 px-1 w-9 shrink-0 select-none">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title="Expand Contest Multipliers Panel"
          className="rounded p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <div
          className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400"
          style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
        >
          {isPotaOnly ? 'Contest Ended — Mults Collapsed' : 'Multipliers'} ({contestSummary.totalMultipliers})
        </div>
        <div className="font-mono-ham text-[10px] font-bold text-slate-500">
          {workedCountyEntries.length}/{totalCounties}
        </div>
      </aside>
    );
  }

  return (
    <aside
      className={`flex flex-col h-full min-h-0 border-r border-slate-300 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 transition-opacity ${
        isPotaOnly ? 'opacity-65' : 'opacity-100'
      }`}
    >
      {/* Panel Header */}
      <div className="shrink-0 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5">
          <MapIcon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          <span className="text-xs font-bold uppercase tracking-wide text-slate-800 dark:text-slate-100">
            Multipliers
          </span>
          {isPotaOnly && (
            <span className="rounded bg-amber-500/20 border border-amber-500/40 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 dark:text-amber-300">
              FROZEN
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          title="Collapse Multipliers to expand Log Table"
          className="rounded p-0.5 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Multipliers Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2.5">
        {/* Split Lists: Counties Worked vs Counties Remaining (shown for County QSO Parties) */}
        {totalCounties > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {/* Worked */}
          <div className="rounded border border-emerald-500/30 bg-white dark:bg-slate-900/70 p-1.5 flex flex-col max-h-52">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1 mb-1">
              <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400">
                Counties Worked
              </span>
              <span className="font-mono-ham text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                {workedCountyEntries.length}/{totalCounties}
              </span>
            </div>
            <div className="flex-1 overflow-y-auto flex flex-wrap gap-1 content-start">
              {workedCountyEntries.length === 0 ? (
                <span className="text-[10px] text-slate-400 italic">None worked yet</span>
              ) : (
                workedCountyEntries.map((c) => {
                  const code = c.code.toUpperCase();
                  const count = contestSummary.countiesWorked[code] ?? 0;
                  return (
                    <span
                      key={code}
                      title={`${c.name} County (${count} QSO${count === 1 ? '' : 's'})`}
                      className="inline-flex items-center gap-0.5 rounded bg-emerald-600 dark:bg-emerald-500/25 px-1.5 py-0.5 font-mono-ham text-[10px] font-bold text-white dark:text-emerald-200 border border-emerald-500/40"
                    >
                      <span>{code}</span>
                      {count > 1 && <span className="text-[9px] opacity-80">×{count}</span>}
                    </span>
                  );
                })
              )}
            </div>
          </div>

          {/* Remaining */}
          <div className="rounded border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/40 p-1.5 flex flex-col max-h-52">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1 mb-1">
              <span className="text-[10px] font-bold uppercase text-slate-600 dark:text-slate-400">
                Remaining
              </span>
              <span className="font-mono-ham text-[10px] font-bold text-slate-500">
                {remainingCountyEntries.length}
              </span>
            </div>
            <div className="flex-1 overflow-y-auto flex flex-wrap gap-1 content-start">
              {remainingCountyEntries.length === 0 ? (
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  CLEAN SWEEP!
                </span>
              ) : (
                remainingCountyEntries.map((c) => (
                  <span
                    key={c.code}
                    title={`${c.name} County${c.aliases?.length ? ` (aliases: ${c.aliases.join(', ')})` : ''}`}
                    className="rounded bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 font-mono-ham text-[10px] text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700/60"
                  >
                    {c.code}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
        )}

        {/* States / Provinces / ARRL Sections Worked Grid (0–9 Call Areas + VE) */}
        <div className="rounded border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/60 p-2">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1 mb-1.5">
            <span className="text-[10px] font-bold uppercase text-slate-700 dark:text-slate-300">
              {contest.multipliers.statesProvinces.length > 70
                ? 'ARRL / RAC Sections (0–9 & VE)'
                : 'States / Provinces (0–9 Call Areas)'}
            </span>
            <span className="font-mono-ham text-[10px] font-bold text-sky-700 dark:text-sky-300">
              {Object.keys(contestSummary.statesWorked).length} worked
            </span>
          </div>

          {session.operatorLocationType === 'OUT_OF_STATE' && (
            <div className="mb-1.5 rounded bg-slate-100 dark:bg-slate-800/80 px-2 py-1 text-[10px] text-slate-500 dark:text-slate-400">
              Out-of-state mode: only {contest.homeState} counties count as multipliers.
            </div>
          )}

          <div className="space-y-1">
            {CALL_AREA_ORDER.map((area) => {
              const items = statesByArea.get(area) ?? [];
              if (items.length === 0) return null;
              return (
                <div key={area} className="flex items-start gap-1.5">
                  <span className="shrink-0 w-5 text-center rounded bg-slate-200 dark:bg-slate-800 py-0.5 font-mono-ham text-[10px] font-bold text-slate-700 dark:text-slate-300">
                    {area}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {items.map((st) => {
                      const code = st.code.toUpperCase();
                      const count = contestSummary.statesWorked[code] ?? 0;
                      const worked = count > 0;
                      return (
                        <span
                          key={code}
                          title={`${st.name}${worked ? ` (${count} QSOs)` : ''}`}
                          className={`rounded px-1.5 py-0.5 font-mono-ham text-[10px] font-bold transition ${
                            worked
                              ? 'bg-sky-600 dark:bg-sky-500/30 text-white dark:text-sky-200 border border-sky-500/50'
                              : 'bg-slate-100 dark:bg-slate-800/50 text-slate-400 dark:text-slate-600 border border-transparent'
                          }`}
                        >
                          {code}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* DX Multiplier Strip */}
          {contest.multipliers.dxPolicy.enabledForInState && (
            <div className="mt-2 pt-1.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px]">
              <span className="inline-flex items-center gap-1 font-bold text-slate-600 dark:text-slate-400">
                <Globe2 className="h-3 w-3 text-indigo-500" />
                DX Entities:
              </span>
              <span className="font-mono-ham font-bold text-indigo-700 dark:text-indigo-300">
                {contestSummary.dxMultiplierCount}
                {contest.multipliers.dxPolicy.maxDxMultipliers !== null
                  ? ` / ${contest.multipliers.dxPolicy.maxDxMultipliers}`
                  : ''}
              </span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
