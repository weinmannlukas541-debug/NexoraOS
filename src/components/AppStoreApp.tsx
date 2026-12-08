import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { CheckCircle2, Download, ExternalLink, Search, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { APP_STORE_BANNER, StoreApp } from '../types';
import { SafeAppIcon } from './SystemIcons';

interface InstallJob {
  progress: number; // 0..100
  phase: string;
}

interface AppStoreAppProps {
  storeApps: StoreApp[];
  onRefreshStore: () => Promise<void>;
  onRefreshInstalled: () => Promise<void>;
  onOpenApp: (appId: string) => void;
}

export function AppStoreApp({
  storeApps,
  onRefreshStore,
  onRefreshInstalled,
  onOpenApp,
}: AppStoreAppProps) {
  const [query, setQuery] = useState('');
  const [installing, setInstalling] = useState<Record<string, InstallJob>>({});
  const [error, setError] = useState('');
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    return () => {
      for (const id of Object.keys(timersRef.current)) {
        window.clearInterval(timersRef.current[id]);
      }
    };
  }, []);

  const filteredApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return storeApps;
    return storeApps.filter(
      (a) =>
        a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q)
    );
  }, [storeApps, query]);

  function startInstall(app: StoreApp) {
    if (installing[app.id] || app.isInstalled) return;
    setError('');

    // Realistic 5.5s - 9.2s download + installation duration
    const durationMs = 5500 + Math.random() * 3700;
    const startTime = performance.now();

    setInstalling((prev) => ({
      ...prev,
      [app.id]: { progress: 1, phase: 'Verbindung wird hergestellt...' },
    }));

    const intervalId = window.setInterval(async () => {
      const elapsed = performance.now() - startTime;
      const ratio = Math.min(1, elapsed / durationMs);
      // Slight easing for realistic download feel
      const eased = ratio < 0.7 ? ratio * 0.88 : 0.616 + ((ratio - 0.7) / 0.3) * 0.384;
      const pct = Math.min(100, Math.max(1, Math.round(eased * 100)));

      let phase = 'Wird geladen...';
      if (pct < 18) phase = 'Verbindung wird hergestellt...';
      else if (pct < 75) phase = `Wird geladen... ${pct}%`;
      else if (pct < 98) phase = `Wird installiert... ${pct}%`;
      else phase = 'Wird abgeschlossen...';

      setInstalling((prev) => ({
        ...prev,
        [app.id]: { progress: pct, phase },
      }));

      if (ratio >= 1) {
        window.clearInterval(intervalId);
        delete timersRef.current[app.id];
        try {
          await apiFetch(`/api/apps/${encodeURIComponent(app.id)}/install`, {
            method: 'POST',
          });
          await Promise.all([onRefreshStore(), onRefreshInstalled()]);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Installation fehlgeschlagen.');
        } finally {
          setInstalling((prev) => {
            const copy = { ...prev };
            delete copy[app.id];
            return copy;
          });
        }
      }
    }, 80);

    timersRef.current[app.id] = intervalId;
  }

  function cancelInstall(appId: string) {
    const timer = timersRef.current[appId];
    if (timer) {
      window.clearInterval(timer);
      delete timersRef.current[appId];
    }
    setInstalling((prev) => {
      const copy = { ...prev };
      delete copy[appId];
      return copy;
    });
  }

  async function handleUninstall(appId: string) {
    setError('');
    try {
      await apiFetch(`/api/apps/${encodeURIComponent(appId)}/uninstall`, {
        method: 'DELETE',
      });
      await Promise.all([onRefreshStore(), onRefreshInstalled()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deinstallation fehlgeschlagen.');
    }
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-7">
        {/* Header & Search */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-sky-600 dark:text-sky-400">
              NexoraOS App Store
            </p>
            <h1 className="text-3xl sm:text-4xl font-display font-bold tracking-tight mt-0.5">
              Heute entdecken
            </h1>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Apps suchen..."
              className="w-full h-11 pl-10 pr-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>
        </div>

        {/* Editorial Hero Card */}
        <div className="relative rounded-3xl overflow-hidden shadow-sm border border-slate-200/80 dark:border-slate-800 bg-slate-900 min-h-[190px] sm:min-h-[220px] flex items-end">
          <img
            src={APP_STORE_BANNER}
            alt="App Store Highlight"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent" />
          <div className="relative z-10 p-6 sm:p-8 text-white max-w-2xl">
            <p className="text-xs font-medium text-sky-300">Kuratierte HTML-Apps</p>
            <h2 className="text-xl sm:text-2xl font-display font-bold mt-1 text-balance">
              Installiere Apps direkt auf deinen NexoraOS Home-Bildschirm
            </h2>
            <p className="text-xs sm:text-sm text-slate-200/90 mt-1.5">
              {storeApps.length} {storeApps.length === 1 ? 'App' : 'Apps'} verfügbar · Sichere Sandbox-Ausführung
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 px-4 py-3 text-sm text-rose-700 dark:text-rose-200">
            {error}
          </div>
        )}

        {/* Apps Grid */}
        {filteredApps.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-10 text-center">
            <p className="text-base font-semibold">Keine passenden Apps gefunden</p>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {storeApps.length === 0
                ? 'Melde dich in den Einstellungen als Admin an, um neue HTML-Apps hochzuladen.'
                : 'Versuche einen anderen Suchbegriff.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredApps.map((app) => {
              const job = installing[app.id];
              const radius = 14;
              const circumference = 2 * Math.PI * radius;
              const dashOffset = job
                ? circumference - (job.progress / 100) * circumference
                : circumference;

              return (
                <motion.div
                  key={app.id}
                  layout
                  className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 p-5 flex flex-col justify-between gap-4 shadow-sm"
                >
                  <div className="flex items-start gap-4">
                    <SafeAppIcon
                      src={app.iconData}
                      name={app.name}
                      className="w-16 h-16 rounded-2xl object-cover shrink-0 shadow-sm"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-base font-display font-bold truncate">
                        {app.name}
                      </h3>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 line-clamp-3 leading-relaxed">
                        {app.description}
                      </p>
                    </div>
                  </div>

                  {/* Action / Progress Area */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                    {job ? (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <span className="text-xs font-medium text-sky-600 dark:text-sky-400 font-mono-num">
                            {job.phase}
                          </span>
                          <button
                            type="button"
                            onClick={() => cancelInstall(app.id)}
                            title="Abbrechen"
                            className="relative w-9 h-9 flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <svg className="w-9 h-9 -rotate-90" viewBox="0 0 36 36">
                              <circle
                                cx="18"
                                cy="18"
                                r={radius}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                className="text-slate-200 dark:text-slate-800"
                              />
                              <circle
                                cx="18"
                                cy="18"
                                r={radius}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                strokeDasharray={circumference}
                                strokeDashoffset={dashOffset}
                                strokeLinecap="round"
                                className="text-sky-500 transition-all duration-100"
                              />
                            </svg>
                            <X className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 absolute" />
                          </button>
                        </div>

                        {/* Linear animated progress bar */}
                        <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-sky-500 to-blue-600 rounded-full transition-all duration-100"
                            style={{ width: `${job.progress}%` }}
                          />
                        </div>
                      </div>
                    ) : app.isInstalled ? (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          Installiert
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleUninstall(app.id)}
                            title="Deinstallieren"
                            className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-slate-500 hover:text-rose-600 flex items-center justify-center transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenApp(app.id)}
                            className="h-9 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>Öffnen</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          HTML-App · Kostenlos
                        </span>
                        <button
                          type="button"
                          onClick={() => startInstall(app)}
                          className="h-9 px-5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-sky-500 hover:text-white text-sky-600 dark:text-sky-400 font-semibold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Laden</span>
                        </button>
                      </div>
                    )}
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
