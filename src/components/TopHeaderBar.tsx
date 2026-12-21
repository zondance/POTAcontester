import React, { useEffect, useState } from 'react';
import {
  Clock,
  Crosshair,
  Download,
  Moon,
  Plus,
  Radio,
  Settings2,
  Sun,
  Trees,
  X,
} from 'lucide-react';
import {
  ALL_BANDS,
  PRIMARY_MODES,
  formatCountdown,
  formatUtcClock,
  isValidParkRef,
  parseFrequencyInputToKhz,
} from '../engine/bands';
import type { ContestWindowState } from '../engine/contestEngine';
import { lookupParkOffline, type EnrichedParkLookup } from '../services/potaParksService';
import type { RigBridgeType } from '../services/rigBridge';
import { useLoggerStore } from '../store/useLoggerStore';
import type { AdifMode, Band, RolloverOverride } from '../types/models';

interface TopHeaderBarProps {
  windowState: ContestWindowState;
}

export const TopHeaderBar: React.FC<TopHeaderBarProps> = ({ windowState }) => {
  const session = useLoggerStore((s) => s.session);
  const contest = useLoggerStore((s) => s.contest);
  const nowMs = useLoggerStore((s) => s.nowMs);
  const theme = useLoggerStore((s) => s.theme);
  const activeInlinePanel = useLoggerStore((s) => s.activeInlinePanel);
  const freqKhz = useLoggerStore((s) => s.freqKhz);
  const band = useLoggerStore((s) => s.band);
  const mode = useLoggerStore((s) => s.mode);
  const rigType = useLoggerStore((s) => s.rigType);
  const rigConnected = useLoggerStore((s) => s.rigConnected);
  const rigStatusMessage = useLoggerStore((s) => s.rigStatusMessage);
  const parksCatalogMeta = useLoggerStore((s) => s.parksCatalogMeta);

  const setBand = useLoggerStore((s) => s.setBand);
  const setMode = useLoggerStore((s) => s.setMode);
  const setFreqKhz = useLoggerStore((s) => s.setFreqKhz);
  const connectRig = useLoggerStore((s) => s.connectRig);
  const setRolloverOverride = useLoggerStore((s) => s.setRolloverOverride);
  const addMyPark = useLoggerStore((s) => s.addMyPark);
  const applyParkLocationToStation = useLoggerStore((s) => s.applyParkLocationToStation);
  const removeMyPark = useLoggerStore((s) => s.removeMyPark);
  const toggleTheme = useLoggerStore((s) => s.toggleTheme);
  const setInlinePanel = useLoggerStore((s) => s.setInlinePanel);

  const [freqDraft, setFreqDraft] = useState<string | null>(null);
  const [addingPark, setAddingPark] = useState(false);
  const [parkDraft, setParkDraft] = useState('');
  const [parkPreview, setParkPreview] = useState<EnrichedParkLookup | null>(null);
  const [prefillStation, setPrefillStation] = useState(true);
  const [parkError, setParkError] = useState<string | null>(null);

  // Instant offline park lookup as the operator types a park ref
  useEffect(() => {
    let cancelled = false;
    const ref = parkDraft.trim().toUpperCase();
    if (!addingPark || !isValidParkRef(ref)) {
      setParkPreview(null);
      return;
    }
    void lookupParkOffline(ref, session?.myGrid).then((found) => {
      if (!cancelled) setParkPreview(found);
    });
    return () => {
      cancelled = true;
    };
  }, [addingPark, parkDraft, session?.myGrid]);

  if (!session || !contest) return null;

  const { dateStr, timeStr } = formatUtcClock(new Date(nowMs));
  const isDual = windowState.effectiveLogMode === 'CONTEST_POTA';

  const commitFreq = () => {
    if (freqDraft !== null) {
      const parsed = parseFrequencyInputToKhz(freqDraft);
      if (parsed !== null) setFreqKhz(parsed);
    }
    setFreqDraft(null);
  };

  const handleAddPark = async (e: React.FormEvent) => {
    e.preventDefault();
    const err = await addMyPark(parkDraft, {
      name: parkPreview?.name,
      applyGridAndState: prefillStation,
    });
    if (err) {
      setParkError(err);
    } else {
      setParkDraft('');
      setParkPreview(null);
      setParkError(null);
      setAddingPark(false);
    }
  };

  return (
    <header className="shrink-0 border-b border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-3 py-1.5 select-none">
      {/* Row 1: Identity, VFO/CAT, UTC Clock, Contest Window & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Left: Callsign + VFO + CAT */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setInlinePanel('STATION_CONFIG')}
            title="Configure Station, Grid, Sent County & Contest Rules"
            className="flex items-center gap-1.5 rounded bg-slate-900 dark:bg-emerald-500/20 px-2.5 py-1 text-sm font-bold tracking-wider text-white dark:text-emerald-300 border border-slate-700 dark:border-emerald-500/40 hover:opacity-90 font-mono-ham"
          >
            <Radio className="h-3.5 w-3.5" />
            <span>{session.stationCallsign}</span>
            <span className="text-[11px] font-normal text-slate-300 dark:text-emerald-200/80">
              [{session.myCountyExchanges.join('/') || session.myState}]
            </span>
          </button>

          {/* Frequency / Band / Mode */}
          <div className="flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-0.5">
            <input
              type="text"
              aria-label="Frequency in kHz"
              value={freqDraft ?? freqKhz.toFixed(1)}
              onFocus={(e) => {
                setFreqDraft(freqKhz.toFixed(1));
                e.currentTarget.select();
              }}
              onChange={(e) => setFreqDraft(e.target.value)}
              onBlur={commitFreq}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitFreq();
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setFreqDraft(null);
                  e.currentTarget.blur();
                }
              }}
              className="w-20 bg-transparent text-right text-xs font-bold font-mono-ham text-slate-900 dark:text-amber-300 focus:outline-none"
            />
            <span className="text-[10px] text-slate-500 dark:text-slate-400 mr-1">kHz</span>

            <select
              aria-label="Band"
              value={band}
              onChange={(e) => setBand(e.target.value as Band)}
              className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              {ALL_BANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              aria-label="Mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as AdifMode)}
              className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none"
            >
              {PRIMARY_MODES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          {/* CAT / Hamlib Bridge Stub */}
          <div className="flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-0.5 text-[11px]">
            <span
              className={`inline-block h-2 w-2 rounded-full ${
                rigConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400 dark:bg-slate-600'
              }`}
              title={rigStatusMessage}
            />
            <select
              aria-label="CAT Rig Bridge"
              value={rigType}
              onChange={(e) => connectRig(e.target.value as RigBridgeType)}
              className="bg-transparent font-medium text-slate-700 dark:text-slate-300 focus:outline-none"
              title={rigStatusMessage}
            >
              <option value="MANUAL">CAT: Manual</option>
              <option value="SIMULATOR">CAT: Sim VFO</option>
              <option value="WEBSOCKET">CAT: Hamlib WS</option>
              <option value="SERIAL">CAT: Serial Stub</option>
            </select>
          </div>
        </div>

        {/* Center: Live UTC Clock + Contest Status & Override */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-0.5 font-mono-ham">
            <Clock className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            <span className="text-[11px] text-slate-500 dark:text-slate-400">{dateStr}</span>
            <span className="text-sm font-bold text-slate-900 dark:text-sky-300">{timeStr}</span>
            <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">UTC</span>
          </div>

          <button
            type="button"
            onClick={() => setInlinePanel('STATION_CONFIG')}
            title="Click to switch Contest / State QSO Party or adjust UTC window"
            className={`flex items-center gap-2 rounded border px-2.5 py-0.5 text-xs font-bold hover:opacity-90 ${
              isDual
                ? 'border-emerald-500/50 bg-emerald-600 text-white dark:bg-emerald-500/20 dark:text-emerald-300'
                : 'border-amber-500/50 bg-amber-500 text-slate-950 dark:bg-amber-500/20 dark:text-amber-300'
            }`}
          >
            <span>{contest.shortName}</span>
            <span className="opacity-60">•</span>
            <span>{windowState.statusLabel}</span>
            {windowState.msUntilTransition !== null && (
              <span className="font-mono-ham text-[11px] opacity-90">
                ({windowState.phase === 'PRE_CONTEST' ? 'T-' : 'Rem '}
                {formatCountdown(windowState.msUntilTransition)})
              </span>
            )}
          </button>

          {/* Manual Override Selector */}
          <select
            aria-label="Contest Rollover Override"
            value={session.rolloverOverride}
            onChange={(e) => void setRolloverOverride(e.target.value as RolloverOverride)}
            title="Automatic rollover or manual mode override"
            className={`rounded border px-1.5 py-1 text-[11px] font-semibold focus:outline-none ${
              session.rolloverOverride === 'AUTO'
                ? 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                : 'border-rose-500 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
            }`}
          >
            <option value="AUTO">Mode: Auto Window</option>
            <option value="FORCE_CONTEST">Override: Force Contest</option>
            <option value="FORCE_POTA_ONLY">Override: Force POTA-Only</option>
          </select>
        </div>

        {/* Right: Config, Export, Theme */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setInlinePanel('EXPORT')}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold transition ${
              activeInlinePanel === 'EXPORT'
                ? 'border-sky-500 bg-sky-600 text-white'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={() => setInlinePanel('STATION_CONFIG')}
            className={`flex items-center gap-1 rounded border px-2 py-1 text-xs font-semibold transition ${
              activeInlinePanel === 'STATION_CONFIG'
                ? 'border-sky-500 bg-sky-600 text-white'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Setup</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to Classic Light Theme' : 'Switch to Field Dark Theme'}
            className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 p-1.5 text-slate-700 dark:text-amber-300 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Row 2: Active My Park(s) Selector (1-4 simultaneous parks) with Offline Park Prefill */}
      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200 dark:border-slate-800 pt-1.5 text-xs">
        <div className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
          <Trees className="h-3.5 w-3.5" />
          <span>My Park(s) ({session.activeMyParks.length}/4):</span>
        </div>

        {session.activeMyParks.length === 0 && (
          <span className="text-amber-600 dark:text-amber-400 text-[11px] italic">
            No active park selected — add 1 to 4 parks for POTA tracking
          </span>
        )}

        {session.activeMyParks.map((p) => (
          <span
            key={p.ref}
            className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 font-mono-ham text-[11px] font-bold text-emerald-800 dark:text-emerald-300"
          >
            <span>{p.ref}</span>
            {p.name && <span className="font-sans font-normal opacity-80 max-w-[180px] truncate">({p.name})</span>}
            <button
              type="button"
              onClick={() => void applyParkLocationToStation(p.ref)}
              title={`Prefill My Grid & State from ${p.ref} offline park record`}
              className="rounded-full p-0.5 hover:bg-emerald-200 dark:hover:bg-emerald-800"
            >
              <Crosshair className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              onClick={() => void removeMyPark(p.ref)}
              title={`Remove ${p.ref} from subsequent QSOs`}
              className="rounded-full p-0.5 hover:bg-emerald-200 dark:hover:bg-emerald-800"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </span>
        ))}

        {session.activeMyParks.length < 4 && !addingPark && (
          <button
            type="button"
            onClick={() => {
              setAddingPark(true);
              setParkError(null);
            }}
            className="inline-flex items-center gap-0.5 rounded border border-dashed border-emerald-500/60 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
          >
            <Plus className="h-3 w-3" />
            <span>Add Park</span>
          </button>
        )}

        {addingPark && (
          <form onSubmit={(e) => void handleAddPark(e)} className="inline-flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              autoFocus
              value={parkDraft}
              onChange={(e) => {
                setParkDraft(e.target.value.toUpperCase());
                setParkError(null);
              }}
              placeholder="US-3159"
              className="w-24 rounded border border-emerald-500 bg-white dark:bg-slate-950 px-1.5 py-0.5 font-mono-ham text-xs uppercase text-slate-900 dark:text-white focus:outline-none"
            />
            {parkPreview && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-100 dark:bg-emerald-900/60 px-1.5 py-0.5 text-[11px] text-emerald-900 dark:text-emerald-200">
                <strong>{parkPreview.name}</strong>
                <span className="font-mono-ham opacity-80">
                  [{parkPreview.locationDesc}{parkPreview.grid ? ` • ${parkPreview.grid}` : ''}]
                </span>
                {parkPreview.isMultiState && (
                  <span className="rounded bg-amber-500 px-1 text-[9px] font-bold text-slate-950">
                    MULTI-STATE
                  </span>
                )}
              </span>
            )}
            <label className="inline-flex items-center gap-1 text-[10px] text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={prefillStation}
                onChange={(e) => setPrefillStation(e.target.checked)}
              />
              <span>Prefill Grid/State</span>
            </label>
            <button
              type="submit"
              className="rounded bg-emerald-600 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-500"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingPark(false);
                setParkDraft('');
                setParkPreview(null);
                setParkError(null);
              }}
              className="rounded border border-slate-300 dark:border-slate-700 px-1.5 py-0.5 text-[11px] text-slate-600 dark:text-slate-300"
            >
              Cancel
            </button>
          </form>
        )}

        {parkError && <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400">{parkError}</span>}

        <div className="ml-auto hidden lg:flex items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            Grid: <strong className="font-mono-ham text-slate-700 dark:text-slate-200">{session.myGrid}</strong>
          </span>
          <span>
            State: <strong className="font-mono-ham text-slate-700 dark:text-slate-200">{session.myState}</strong>
          </span>
          {parksCatalogMeta.count > 0 && (
            <span title={`Offline POTA Park Directory (${parksCatalogMeta.scope ?? 'LOCAL'})`}>
              Parks DB:{' '}
              <strong className="font-mono-ham text-emerald-700 dark:text-emerald-400">
                {parksCatalogMeta.count.toLocaleString()}
              </strong>
            </span>
          )}
        </div>
      </div>
    </header>
  );
};
