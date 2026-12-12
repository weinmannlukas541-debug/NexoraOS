import { useEffect, useState } from 'react';
import { Clock, Flag, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { playTimerChime } from '../lib/sound';
import { SystemClockState } from '../types';

interface ClockAppProps {
  virtualNow: Date;
  clockState: SystemClockState;
  use24Hour: boolean;
  soundEnabled: boolean;
}

export function ClockApp({
  virtualNow,
  clockState,
  use24Hour,
  soundEnabled,
}: ClockAppProps) {
  const [tab, setTab] = useState<'clock' | 'stopwatch' | 'timer'>('clock');

  // Stopwatch state
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsedMs, setSwElapsedMs] = useState(0);
  const [swLastTick, setSwLastTick] = useState<number | null>(null);
  const [laps, setLaps] = useState<number[]>([]);

  // Timer state
  const [timerInputMin, setTimerInputMin] = useState(1);
  const [timerInputSec, setTimerInputSec] = useState(0);
  const [timerRemainingMs, setTimerRemainingMs] = useState(60_000);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerFinished, setTimerFinished] = useState(false);

  useEffect(() => {
    if (!swRunning) return;
    const id = window.setInterval(() => {
      const now = performance.now();
      setSwElapsedMs((prev) => prev + (swLastTick ? now - swLastTick : 50));
      setSwLastTick(now);
    }, 50);
    return () => window.clearInterval(id);
  }, [swRunning, swLastTick]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerRemainingMs((prev) => {
        if (prev <= 100) {
          setTimerRunning(false);
          setTimerFinished(true);
          playTimerChime(soundEnabled);
          return 0;
        }
        return prev - 100;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [timerRunning, soundEnabled]);

  const hours = virtualNow.getHours();
  const minutes = virtualNow.getMinutes();
  const seconds = virtualNow.getSeconds();
  const hourDeg = (hours % 12) * 30 + minutes * 0.5;
  const minDeg = minutes * 6 + seconds * 0.1;
  const secDeg = seconds * 6;

  const digitalStr = virtualNow.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: !use24Hour,
  });
  const dateStr = virtualNow.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  function formatSw(ms: number): string {
    const totalCs = Math.floor(ms / 10);
    const cs = totalCs % 100;
    const totalSec = Math.floor(totalCs / 100);
    const s = totalSec % 60;
    const m = Math.floor(totalSec / 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(cs).padStart(2, '0')}`;
  }

  function formatTimer(ms: number): string {
    const totalSec = Math.ceil(ms / 1000);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function setTimerPreset(mins: number, secs = 0) {
    setTimerRunning(false);
    setTimerFinished(false);
    setTimerInputMin(mins);
    setTimerInputSec(secs);
    setTimerRemainingMs((mins * 60 + secs) * 1000);
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-display font-bold tracking-tight">Uhr</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {clockState.mode === 'custom'
                ? `Admin-Systemzeit aktiv · Geschwindigkeit ${clockState.speed}x`
                : 'Synchronisierte Echtzeit'}
            </p>
          </div>

          <div className="grid grid-cols-3 p-1 rounded-2xl bg-slate-200/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTab('clock')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tab === 'clock'
                  ? 'bg-white dark:bg-slate-800 shadow-xs text-slate-950 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Weltuhr</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('stopwatch')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tab === 'stopwatch'
                  ? 'bg-white dark:bg-slate-800 shadow-xs text-slate-950 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Flag className="w-3.5 h-3.5" />
              <span>Stoppuhr</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('timer')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                tab === 'timer'
                  ? 'bg-white dark:bg-slate-800 shadow-xs text-slate-950 dark:text-white'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              <span>Timer</span>
            </button>
          </div>
        </div>

        {tab === 'clock' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 flex flex-col items-center text-center gap-6 shadow-sm">
            <div className="relative w-52 h-52 sm:w-60 sm:h-60 rounded-full bg-slate-100 dark:bg-slate-950 border-4 border-slate-200 dark:border-slate-800 shadow-inner flex items-center justify-center">
              {[...Array(12)].map((_, idx) => (
                <div
                  key={idx}
                  className="absolute inset-2 flex justify-center"
                  style={{ transform: `rotate(${idx * 30}deg)` }}
                >
                  <div className="w-1 h-2.5 rounded-full bg-slate-400 dark:bg-slate-600" />
                </div>
              ))}
              <div
                className="absolute bottom-1/2 left-1/2 w-1.5 h-16 -ml-[3px] origin-bottom rounded-full bg-slate-900 dark:bg-white"
                style={{ transform: `rotate(${hourDeg}deg)` }}
              />
              <div
                className="absolute bottom-1/2 left-1/2 w-1 h-22 -ml-[2px] origin-bottom rounded-full bg-slate-700 dark:bg-slate-200"
                style={{ transform: `rotate(${minDeg}deg)` }}
              />
              <div
                className="absolute bottom-1/2 left-1/2 w-0.5 h-24 -ml-[1px] origin-bottom rounded-full bg-amber-500"
                style={{ transform: `rotate(${secDeg}deg)` }}
              />
              <div className="w-3.5 h-3.5 rounded-full bg-amber-500 z-10 border-2 border-white dark:border-slate-900" />
            </div>

            <div>
              <div className="text-4xl sm:text-5xl font-display font-bold font-mono-num tracking-tight">
                {digitalStr}
              </div>
              <div className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 capitalize">
                {dateStr}
              </div>
            </div>
          </div>
        )}

        {tab === 'stopwatch' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6 shadow-sm">
            <div className="text-center text-5xl sm:text-6xl font-mono-num font-bold tracking-tight py-4">
              {formatSw(swElapsedMs)}
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={() => {
                  if (swRunning) {
                    setLaps((prev) => [swElapsedMs, ...prev]);
                  } else {
                    setSwElapsedMs(0);
                    setLaps([]);
                  }
                }}
                className="h-12 px-6 rounded-2xl bg-slate-100 dark:bg-slate-800 font-semibold text-sm cursor-pointer"
              >
                {swRunning ? 'Runde' : 'Zurücksetzen'}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (swRunning) {
                    setSwRunning(false);
                    setSwLastTick(null);
                  } else {
                    setSwLastTick(performance.now());
                    setSwRunning(true);
                  }
                }}
                className={`h-12 px-8 rounded-2xl font-semibold text-sm text-white flex items-center gap-2 cursor-pointer ${
                  swRunning ? 'bg-rose-500 hover:bg-rose-400' : 'bg-emerald-500 hover:bg-emerald-400'
                }`}
              >
                {swRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{swRunning ? 'Stopp' : 'Start'}</span>
              </button>
            </div>

            {laps.length > 0 && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-2">
                {laps.map((lap, idx) => (
                  <div key={idx} className="py-2.5 flex justify-between text-sm font-mono-num">
                    <span className="text-slate-500">Runde {laps.length - idx}</span>
                    <span className="font-semibold">{formatSw(lap)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'timer' && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-8 space-y-6 shadow-sm">
            <div className="text-center space-y-2 py-2">
              <div className="text-5xl sm:text-6xl font-mono-num font-bold tracking-tight">
                {formatTimer(timerRemainingMs)}
              </div>
              {timerFinished && (
                <p className="text-sm font-semibold text-amber-500">Timer abgelaufen!</p>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              {[1, 3, 5, 10].map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTimerPreset(m, 0)}
                  className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-amber-500 hover:text-white text-xs font-semibold cursor-pointer transition-colors"
                >
                  {m} Min
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 max-w-xs mx-auto">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Minuten</label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={timerInputMin}
                  onChange={(e) => setTimerPreset(Math.max(0, Number(e.target.value) || 0), timerInputSec)}
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Sekunden</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={timerInputSec}
                  onChange={(e) =>
                    setTimerPreset(timerInputMin, Math.min(59, Math.max(0, Number(e.target.value) || 0)))
                  }
                  className="w-full h-10 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-mono-num"
                />
              </div>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setTimerPreset(timerInputMin, timerInputSec)}
                className="h-12 px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                disabled={timerRemainingMs <= 0}
                onClick={() => {
                  setTimerFinished(false);
                  setTimerRunning((r) => !r);
                }}
                className="h-12 px-8 rounded-2xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer"
              >
                {timerRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{timerRunning ? 'Pause' : 'Start'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
