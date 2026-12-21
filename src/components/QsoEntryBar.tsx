import React, { useEffect, useMemo, useRef } from 'react';
import { AlertTriangle, Compass, CornerDownLeft, Info, MapPin, Sparkles, Trees, User } from 'lucide-react';
import { formatUtcDateYYYYMMDD, parseParkList } from '../engine/bands';
import {
  findPossibleDupes,
  parseContestExchange,
  type ContestWindowState,
} from '../engine/contestEngine';
import { useLoggerStore } from '../store/useLoggerStore';
import type { QsoRecord } from '../types/models';

interface QsoEntryBarProps {
  qsos: QsoRecord[];
  windowState: ContestWindowState;
}

export const QsoEntryBar: React.FC<QsoEntryBarProps> = ({ qsos, windowState }) => {
  const contest = useLoggerStore((s) => s.contest);
  const nowMs = useLoggerStore((s) => s.nowMs);
  const band = useLoggerStore((s) => s.band);
  const mode = useLoggerStore((s) => s.mode);

  const entryCallsign = useLoggerStore((s) => s.entryCallsign);
  const entryRstSent = useLoggerStore((s) => s.entryRstSent);
  const entryRstRcvd = useLoggerStore((s) => s.entryRstRcvd);
  const entryExchange = useLoggerStore((s) => s.entryExchange);
  const entryTheirParks = useLoggerStore((s) => s.entryTheirParks);
  const entryNotes = useLoggerStore((s) => s.entryNotes);
  const entryError = useLoggerStore((s) => s.entryError);
  const lookupResult = useLoggerStore((s) => s.lookupResult);
  const lookupLoading = useLoggerStore((s) => s.lookupLoading);
  const theirParkLookups = useLoggerStore((s) => s.theirParkLookups);

  const setEntryField = useLoggerStore((s) => s.setEntryField);
  const clearEntryForm = useLoggerStore((s) => s.clearEntryForm);
  const submitEntryQso = useLoggerStore((s) => s.submitEntryQso);

  const callRef = useRef<HTMLInputElement>(null);
  const rstSentRef = useRef<HTMLInputElement>(null);
  const rstRcvdRef = useRef<HTMLInputElement>(null);
  const exchangeRef = useRef<HTMLInputElement>(null);
  const theirParkRef = useRef<HTMLInputElement>(null);
  const notesRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        callRef.current?.focus();
        callRef.current?.select();
      }
    };
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  const currentUtcDate = formatUtcDateYYYYMMDD(new Date(nowMs));

  const possibleDupes = useMemo(() => {
    if (!contest) return [];
    return findPossibleDupes(
      entryCallsign,
      band,
      mode,
      currentUtcDate,
      qsos,
      contest,
      windowState.effectiveLogMode,
    );
  }, [entryCallsign, band, mode, currentUtcDate, qsos, contest, windowState.effectiveLogMode]);

  const parsedExchange = useMemo(() => {
    if (!contest) return null;
    return parseContestExchange(entryExchange, contest);
  }, [entryExchange, contest]);

  const parsedParks = useMemo(() => parseParkList(entryTheirParks), [entryTheirParks]);

  if (!contest) return null;

  const isDual = windowState.effectiveLogMode === 'CONTEST_POTA';
  const hasExactContestDupe = possibleDupes.some((d) => d.severity === 'EXACT_CONTEST_DUPE');
  const hasPotaDupe = possibleDupes.some((d) => d.severity === 'POTA_DUPE_TODAY');
  const primaryParkLookup = theirParkLookups[0];

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const ok = await submitEntryQso();
    if (ok) {
      callRef.current?.focus();
    }
  };

  const handleKeyDown = (
    field: 'call' | 'rstSent' | 'rstRcvd' | 'exchange' | 'theirPark' | 'notes',
    e: React.KeyboardEvent<HTMLInputElement>,
  ) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      clearEntryForm();
      callRef.current?.focus();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      void handleSubmit();
      return;
    }

    if (e.key === ' ' && field !== 'notes') {
      if (field === 'call') {
        e.preventDefault();
        exchangeRef.current?.focus();
        exchangeRef.current?.select();
      } else if (field === 'rstSent') {
        e.preventDefault();
        rstRcvdRef.current?.focus();
        rstRcvdRef.current?.select();
      } else if (field === 'rstRcvd') {
        e.preventDefault();
        exchangeRef.current?.focus();
        exchangeRef.current?.select();
      } else if (field === 'exchange') {
        e.preventDefault();
        theirParkRef.current?.focus();
        theirParkRef.current?.select();
      } else if (field === 'theirPark' && entryTheirParks.trim().length > 0 && !entryTheirParks.endsWith(',')) {
        e.preventDefault();
        notesRef.current?.focus();
      }
    }
  };

  return (
    <section className="shrink-0 border-b border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2">
      {/* Primary Entry Form Row */}
      <form onSubmit={(e) => void handleSubmit(e)} className="grid grid-cols-12 gap-1.5 items-end">
        {/* Callsign */}
        <div className="col-span-6 sm:col-span-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <label htmlFor="qso-callsign" className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Callsign
            </label>
            <span className="text-[9px] text-slate-400">Space→Exch</span>
          </div>
          <input
            ref={callRef}
            id="qso-callsign"
            type="text"
            autoFocus
            autoComplete="off"
            spellCheck={false}
            placeholder="K7ABC"
            value={entryCallsign}
            onChange={(e) => setEntryField('entryCallsign', e.target.value)}
            onKeyDown={(e) => handleKeyDown('call', e)}
            className={`mt-0.5 w-full rounded border-2 px-2 py-1.5 font-mono-ham text-base font-bold uppercase tracking-wider focus:outline-none ${
              hasExactContestDupe
                ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-200'
                : 'border-sky-500/70 bg-slate-50 dark:bg-slate-900 text-slate-950 dark:text-white focus:border-sky-500'
            }`}
          />
        </div>

        {/* Sent RST */}
        <div className="col-span-3 sm:col-span-1">
          <label htmlFor="qso-rst-sent" className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Sent
          </label>
          <input
            ref={rstSentRef}
            id="qso-rst-sent"
            type="text"
            autoComplete="off"
            value={entryRstSent}
            onChange={(e) => setEntryField('entryRstSent', e.target.value)}
            onKeyDown={(e) => handleKeyDown('rstSent', e)}
            className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-mono-ham text-base font-semibold text-center text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* Rcvd RST */}
        <div className="col-span-3 sm:col-span-1">
          <label htmlFor="qso-rst-rcvd" className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Rcvd
          </label>
          <input
            ref={rstRcvdRef}
            id="qso-rst-rcvd"
            type="text"
            autoComplete="off"
            value={entryRstRcvd}
            onChange={(e) => setEntryField('entryRstRcvd', e.target.value)}
            onKeyDown={(e) => handleKeyDown('rstRcvd', e)}
            className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 font-mono-ham text-base font-semibold text-center text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* Exchange (County / State / DX) */}
        <div className="col-span-6 sm:col-span-3 lg:col-span-2">
          <div className="flex items-center justify-between">
            <label htmlFor="qso-exchange" className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
              Exchange {!isDual && <span className="font-normal opacity-60">(Opt)</span>}
            </label>
            {parsedExchange?.isCountyLine && (
              <span className="rounded bg-indigo-600 px-1 text-[9px] font-bold text-white">
                CTY-LINE ×{parsedExchange.canonicalCodes.length}
              </span>
            )}
          </div>
          <input
            ref={exchangeRef}
            id="qso-exchange"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="KING / KNG/SNO / OR / DX"
            value={entryExchange}
            onChange={(e) => setEntryField('entryExchange', e.target.value)}
            onKeyDown={(e) => handleKeyDown('exchange', e)}
            className={`mt-0.5 w-full rounded border px-2 py-1.5 font-mono-ham text-base font-bold uppercase focus:outline-none ${
              parsedExchange && parsedExchange.invalidTokens.length > 0 && isDual
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:border-sky-500'
            }`}
          />
        </div>

        {/* Their Park (P2P) */}
        <div className="col-span-6 sm:col-span-2">
          <div className="flex items-center justify-between">
            <label htmlFor="qso-their-park" className="text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400">
              Their Park (P2P)
            </label>
            {parsedParks.valid.length > 0 && (
              <span className="rounded bg-purple-600 px-1 text-[9px] font-bold text-white">
                P2P ×{parsedParks.valid.length}
              </span>
            )}
          </div>
          <input
            ref={theirParkRef}
            id="qso-their-park"
            type="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="US-3159,US-4557"
            value={entryTheirParks}
            onChange={(e) => setEntryField('entryTheirParks', e.target.value)}
            onKeyDown={(e) => handleKeyDown('theirPark', e)}
            className={`mt-0.5 w-full rounded border px-2 py-1.5 font-mono-ham text-base font-semibold uppercase focus:outline-none ${
              parsedParks.invalid.length > 0
                ? 'border-rose-500 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-purple-200 focus:border-purple-500'
            }`}
          />
        </div>

        {/* Notes */}
        <div className="col-span-8 sm:col-span-6 lg:col-span-2">
          <label htmlFor="qso-notes" className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Notes
          </label>
          <input
            ref={notesRef}
            id="qso-notes"
            type="text"
            autoComplete="off"
            placeholder="Rig / QTH / Op notes"
            value={entryNotes}
            onChange={(e) => setEntryField('entryNotes', e.target.value)}
            onKeyDown={(e) => handleKeyDown('notes', e)}
            className="mt-0.5 w-full rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 py-1.5 text-sm text-slate-900 dark:text-slate-100 focus:border-sky-500 focus:outline-none"
          />
        </div>

        {/* Log Submit & Clear */}
        <div className="col-span-4 sm:col-span-6 lg:col-span-2 flex gap-1.5">
          <button
            type="submit"
            className={`flex-1 inline-flex items-center justify-center gap-1 rounded px-3 py-2 text-xs font-bold text-white shadow-sm transition ${
              isDual
                ? 'bg-emerald-600 hover:bg-emerald-500'
                : 'bg-amber-600 hover:bg-amber-500'
            }`}
          >
            <CornerDownLeft className="h-3.5 w-3.5" />
            <span>LOG</span>
          </button>
          <button
            type="button"
            onClick={() => {
              clearEntryForm();
              callRef.current?.focus();
            }}
            title="Clear form (Esc)"
            className="rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
          >
            Esc
          </button>
        </div>
      </form>

      {/* Inline Validation Error or Canonical County-Line Preview */}
      {(entryError || (parsedExchange && parsedExchange.canonicalCodes.length > 0 && entryExchange.trim().toUpperCase() !== parsedExchange.canonicalCodes.join('/'))) && (
        <div className="mt-1 flex items-center gap-2 text-[11px]">
          {entryError && <span className="font-semibold text-rose-600 dark:text-rose-400">{entryError}</span>}
          {!entryError && parsedExchange && parsedExchange.canonicalCodes.length > 0 && (
            <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300 font-mono-ham">
              <Sparkles className="h-3 w-3" />
              Canonical Exchange: <strong>{parsedExchange.canonicalCodes.join(' + ')}</strong>
              {parsedExchange.isCountyLine && ' (Expands to separate Contest entries, stays 1 POTA QSO)'}
            </span>
          )}
        </div>
      )}

      {/* Live Possible Dupes Banner */}
      <div
        className={`mt-1.5 flex items-center gap-2 rounded border px-2.5 py-1 text-xs min-h-[28px] overflow-x-auto ${
          hasExactContestDupe
            ? 'border-rose-500/70 bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200'
            : hasPotaDupe
              ? 'border-orange-500/60 bg-orange-50 dark:bg-orange-950/40 text-orange-900 dark:text-orange-200'
              : possibleDupes.length > 0
                ? 'border-amber-400/50 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-slate-500 dark:text-slate-400'
        }`}
      >
        <div className="shrink-0 flex items-center gap-1 font-bold uppercase tracking-wide text-[10px]">
          {hasExactContestDupe || hasPotaDupe ? (
            <AlertTriangle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
          ) : (
            <Info className="h-3.5 w-3.5 opacity-70" />
          )}
          <span>Possible Dupes:</span>
        </div>

        {possibleDupes.length === 0 ? (
          <span className="text-[11px] opacity-80">
            {entryCallsign.trim().length >= 2
              ? `No previous QSOs matching "${entryCallsign.trim()}" — Clear to work!`
              : 'Type a callsign to check live Contest & POTA dupes'}
          </span>
        ) : (
          <div className="flex items-center gap-2 whitespace-nowrap">
            {possibleDupes.slice(0, 5).map(({ qso, severity, reason }) => (
              <span
                key={qso.id}
                title={reason}
                className={`inline-flex items-center gap-1.5 rounded px-1.5 py-0.5 font-mono-ham text-[11px] ${
                  severity === 'EXACT_CONTEST_DUPE'
                    ? 'bg-rose-600 text-white font-bold'
                    : severity === 'POTA_DUPE_TODAY'
                      ? 'bg-orange-600 text-white font-bold'
                      : 'bg-white/80 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700'
                }`}
              >
                <strong>{qso.callsign}</strong>
                <span>{qso.band}</span>
                <span>{qso.mode}</span>
                {qso.contestExchanges.length > 0 && (
                  <span className="opacity-90">[{qso.contestExchanges.join('/')}]</span>
                )}
                <span
                  className={`rounded px-1 text-[9px] font-sans font-bold ${
                    qso.logMode === 'CONTEST_POTA'
                      ? 'bg-emerald-700/90 text-white'
                      : 'bg-amber-700/90 text-white'
                  }`}
                >
                  {qso.logMode === 'CONTEST_POTA' ? 'CONTEST+POTA' : 'POTA ONLY'}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Live Callsign + Offline P2P Park Lookup Strip */}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 min-h-[26px]">
        <span className="font-bold uppercase tracking-wide text-[10px] text-slate-500 dark:text-slate-400">
          Callbook:
        </span>

        {lookupLoading ? (
          <span className="italic text-slate-500">Looking up {entryCallsign}...</span>
        ) : lookupResult ? (
          <>
            <span className="inline-flex items-center gap-1">
              <User className="h-3 w-3 text-sky-600 dark:text-sky-400" />
              <strong>{lookupResult.name ?? 'Unknown Op'}</strong>
            </span>
            {lookupResult.grid && (
              <span className="inline-flex items-center gap-1 font-mono-ham">
                <MapPin className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                <span>Grid: <strong>{lookupResult.grid.toUpperCase()}</strong></span>
              </span>
            )}
            {lookupResult.bearingDeg !== undefined && (
              <span className="inline-flex items-center gap-1 font-mono-ham">
                <Compass className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                <span>
                  Bearing: <strong>{String(lookupResult.bearingDeg).padStart(3, '0')}°</strong>
                </span>
              </span>
            )}
            {lookupResult.distanceMi !== undefined && lookupResult.distanceKm !== undefined && (
              <span className="font-mono-ham">
                Dist: <strong>{lookupResult.distanceMi.toLocaleString()} mi</strong> ({lookupResult.distanceKm.toLocaleString()} km)
              </span>
            )}
            {(lookupResult.state || lookupResult.country) && (
              <span>
                QTH: <strong>{[lookupResult.county, lookupResult.state, lookupResult.country].filter(Boolean).join(', ')}</strong>
              </span>
            )}
            <span className="rounded bg-slate-200 dark:bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:text-slate-400">
              {lookupResult.source}
            </span>
          </>
        ) : !primaryParkLookup ? (
          <span className="text-slate-500 dark:text-slate-500">
            Name, Grid, Bearing &amp; Distance appear automatically (try <code className="font-mono-ham">W7DX</code>,{' '}
            <code className="font-mono-ham">K7ABC</code>, or P2P park <code className="font-mono-ham">US-3159</code>)
          </span>
        ) : null}

        {/* Offline P2P Park Info & State Prefill */}
        {theirParkLookups.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 ml-auto border-l border-purple-400/40 pl-3">
            <span className="inline-flex items-center gap-1 font-bold uppercase text-[10px] text-purple-700 dark:text-purple-400">
              <Trees className="h-3 w-3" />
              P2P Park:
            </span>
            {theirParkLookups.map((pk) => (
              <span
                key={pk.ref}
                className="inline-flex items-center gap-1.5 rounded bg-purple-100 dark:bg-purple-950/70 border border-purple-400/40 px-1.5 py-0.5 text-[11px] text-purple-900 dark:text-purple-200"
              >
                <strong className="font-mono-ham">{pk.ref}</strong>
                <span className="max-w-[200px] truncate">{pk.name}</span>
                <span className="font-mono-ham opacity-80">[{pk.locationDesc}]</span>
                {pk.grid && <span className="font-mono-ham opacity-80">{pk.grid.toUpperCase()}</span>}
                {pk.bearingDeg !== undefined && pk.distanceMi !== undefined && (
                  <span className="font-mono-ham text-[10px] opacity-80">
                    {String(pk.bearingDeg).padStart(3, '0')}°/{pk.distanceMi}mi
                  </span>
                )}
                {pk.isMultiState && (
                  <span className="rounded bg-amber-500 px-1 text-[9px] font-bold text-slate-950">
                    MULTI-ST
                  </span>
                )}
                {pk.suggestedExchange && !entryExchange.trim() && (
                  <button
                    type="button"
                    onClick={() => setEntryField('entryExchange', pk.suggestedExchange!)}
                    className="rounded bg-purple-600 px-1.5 py-0.5 text-[9px] font-bold text-white hover:bg-purple-500"
                    title={`Prefill Exchange with ${pk.suggestedExchange}`}
                  >
                    Use {pk.suggestedExchange}
                  </button>
                )}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
