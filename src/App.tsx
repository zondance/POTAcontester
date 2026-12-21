import React, { useEffect, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BellRing, X } from 'lucide-react';
import { db } from './db/database';
import { formatUtcDateYYYYMMDD } from './engine/bands';
import { computeContestSummary, evaluateContestWindow } from './engine/contestEngine';
import { computePotaStats } from './engine/potaEngine';
import { InlineConfigBar } from './components/InlineConfigBar';
import { MainLogTable } from './components/MainLogTable';
import { MultipliersPanel } from './components/MultipliersPanel';
import { QsoEntryBar } from './components/QsoEntryBar';
import { StatsSidebar } from './components/StatsSidebar';
import { TopHeaderBar } from './components/TopHeaderBar';
import { useLoggerStore } from './store/useLoggerStore';

export const App: React.FC = () => {
  const initialized = useLoggerStore((s) => s.initialized);
  const session = useLoggerStore((s) => s.session);
  const contest = useLoggerStore((s) => s.contest);
  const nowMs = useLoggerStore((s) => s.nowMs);
  const rolloverBanner = useLoggerStore((s) => s.rolloverBanner);
  const multipliersCollapsed = useLoggerStore((s) => s.multipliersCollapsed);

  const init = useLoggerStore((s) => s.init);
  const tickClock = useLoggerStore((s) => s.tickClock);
  const dismissRolloverBanner = useLoggerStore((s) => s.dismissRolloverBanner);

  // Initialize IndexedDB & active session once on mount
  useEffect(() => {
    void init();
  }, [init]);

  // Live 1-second UTC clock & automatic rollover evaluator
  useEffect(() => {
    const id = setInterval(() => {
      tickClock();
    }, 1000);
    return () => clearInterval(id);
  }, [tickClock]);

  // Reactive live query of all QSOs for the active session from IndexedDB
  const qsos = useLiveQuery(
    async () => {
      if (!session) return [];
      return db.qsos
        .where('[sessionId+seq]')
        .between([session.id, 0], [session.id, Number.MAX_SAFE_INTEGER])
        .toArray();
    },
    [session?.id],
    [],
  );

  const windowState = useMemo(() => {
    if (!contest || !session) return null;
    return evaluateContestWindow(contest, nowMs, session.rolloverOverride);
  }, [contest, session, nowMs]);

  const contestSummary = useMemo(() => {
    if (!contest || !session) return null;
    return computeContestSummary(qsos, contest, session.operatorLocationType, nowMs);
  }, [qsos, contest, session, nowMs]);

  const potaStats = useMemo(() => {
    if (!session) return null;
    const utcDate = formatUtcDateYYYYMMDD(new Date(nowMs));
    return computePotaStats(qsos, session.activeMyParks, utcDate);
  }, [qsos, session, nowMs]);

  if (!initialized || !session || !contest || !windowState || !contestSummary || !potaStats) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 text-slate-200 font-mono-ham text-sm">
        Initializing POTAcontester local-first logbook...
      </div>
    );
  }

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* 1. Top Header Bar */}
      <TopHeaderBar windowState={windowState} />

      {/* 2. Non-Intrusive Automatic Rollover Alert Banner */}
      {rolloverBanner && (
        <div
          role="status"
          className="shrink-0 flex items-center justify-between gap-3 bg-amber-500 dark:bg-amber-600 px-3 py-1.5 text-xs font-bold text-slate-950 dark:text-white"
        >
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 shrink-0" />
            <span>{rolloverBanner}</span>
          </div>
          <button
            type="button"
            onClick={dismissRolloverBanner}
            className="rounded p-0.5 hover:bg-black/15"
            title="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* 3. Optional Inline Station Config / Dual Export Strip (No floating modals) */}
      <InlineConfigBar qsos={qsos} contestSummary={contestSummary} />

      {/* 4. Primary Keyboard-First QSO Entry Bar + Live Dupes + Callsign Lookup */}
      <QsoEntryBar qsos={qsos} windowState={windowState} />

      {/* 5. Fixed Single-Screen Main Dashboard Grid */}
      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Center-Left: Main Log Table (expands automatically when Multipliers collapse) */}
        <div className="flex-1 min-w-0 h-full">
          <MainLogTable qsos={qsos} contestSummary={contestSummary} />
        </div>

        {/* Center-Right: Multipliers Panel (Visible in Contest Mode, collapses on POTA-Only rollover) */}
        <div
          className={`h-full shrink-0 transition-all duration-200 ${
            multipliersCollapsed ? 'w-9' : 'w-80 xl:w-96'
          }`}
        >
          <MultipliersPanel contestSummary={contestSummary} windowState={windowState} />
        </div>

        {/* Right: Live Stats & POTA Activation Progress Sidebar */}
        <div className="w-64 xl:w-72 h-full shrink-0">
          <StatsSidebar
            contestSummary={contestSummary}
            potaStats={potaStats}
            windowState={windowState}
          />
        </div>
      </main>
    </div>
  );
};

export default App;
