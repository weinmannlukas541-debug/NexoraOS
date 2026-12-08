import React, { useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowRight,
  Check,
  Copy,
  ImagePlus,
  Moon,
  Phone,
  Sparkles,
  Sun,
  User,
} from 'lucide-react';
import { compressImageFile, formatPhoneNumber } from '../lib/api';
import { completeUserSetup } from '../lib/nexoraDb';
import { BUILTIN_WALLPAPERS, NexoraUser } from '../types';

interface SetupAssistantProps {
  user: NexoraUser;
  onComplete: (updatedUser: NexoraUser) => void;
}

export function SetupAssistant({ user, onComplete }: SetupAssistantProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [username, setUsername] = useState(user.username || 'Nexora');
  const [wallpaper, setWallpaper] = useState(user.wallpaper || BUILTIN_WALLPAPERS[0].src);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>(user.themeMode || 'light');
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleCustomWallpaper(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const dataUrl = await compressImageFile(file, 1080, 0.78);
      if (dataUrl.length > 820_000) {
        setError('Das Bild ist zu groß. Bitte ein kleineres Bild auswählen.');
        return;
      }
      setWallpaper(dataUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bild konnte nicht geladen werden.');
    }
  }

  function handleCopyPhone() {
    navigator.clipboard?.writeText(user.phoneNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function handleFinish() {
    setSaving(true);
    setError('');
    try {
      const updated = await completeUserSetup(user, {
        username,
        wallpaper,
        themeMode,
      });
      onComplete(updated);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Einrichtung konnte nicht abgeschlossen werden.'
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-slate-950 flex items-center justify-center p-4 sm:p-8">
      <img
        src={wallpaper}
        alt="Gewählter Hintergrund"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover transition-all duration-500"
      />
      <div className="absolute inset-0 bg-slate-950/55 backdrop-blur-2xl" />

      <div className="relative z-10 w-full max-w-xl rounded-3xl bg-white/95 dark:bg-slate-900/95 text-slate-900 dark:text-slate-100 shadow-2xl border border-white/25 overflow-hidden">
        <div className="px-6 pt-6 pb-2 flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            NexoraOS 1.0v Einrichten · Schritt {step} von 3
          </span>
          <div className="flex gap-1.5">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  idx <= step ? 'w-6 bg-sky-500' : 'w-2 bg-slate-300 dark:bg-slate-700'
                }`}
              />
            ))}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <AnimatePresence mode="wait">
            {step === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.22 }}
                className="space-y-5"
              >
                <div>
                  <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
                    Willkommen bei NexoraOS
                  </h1>
                  <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    Lege deinen gewünschten Benutzernamen fest. Deine persönliche NexoraOS Nummer ist bereits reserviert.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                    Gewünschter Benutzername
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      minLength={2}
                      maxLength={24}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="z.B. Lukas"
                      className="w-full h-12 pl-10 pr-4 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
                    />
                  </div>
                </div>

                <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-5 border border-slate-200/80 dark:border-slate-700/60">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                        <Phone className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          Deine 6-stellige System-Nummer
                        </div>
                        <div className="text-xl font-mono-num font-bold tracking-wider mt-0.5">
                          {formatPhoneNumber(user.phoneNumber)}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleCopyPhone}
                      className="h-10 px-3.5 rounded-xl bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-xs font-medium flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-600 transition-colors cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
                    </button>
                  </div>
                </div>

                {error && <p className="text-xs text-rose-500">{error}</p>}

                <button
                  type="button"
                  onClick={() => {
                    if (username.trim().length < 2) {
                      setError('Bitte mindestens 2 Zeichen für den Benutzernamen eingeben.');
                      return;
                    }
                    setError('');
                    setStep(2);
                  }}
                  className="w-full h-12 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <span>Weiter zur Gestaltung</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </motion.div>
            )}

            {step === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.22 }}
                className="space-y-5"
              >
                <div>
                  <h2 className="text-2xl font-display font-bold tracking-tight">
                    Hintergrund & Stil wählen
                  </h2>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                    Wähle ein System-Design oder lade dein eigenes Hintergrundbild hoch.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setThemeMode('light')}
                    className={`p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                      themeMode === 'light'
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Sun className="w-5 h-5 text-amber-500" />
                    <div>
                      <div className="text-sm font-semibold">Hell</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Klar & luftig</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setThemeMode('dark')}
                    className={`p-3.5 rounded-2xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                      themeMode === 'dark'
                        ? 'border-sky-500 bg-sky-500/10'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <Moon className="w-5 h-5 text-sky-400" />
                    <div>
                      <div className="text-sm font-semibold">Dunkel</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Ruhig & kontrastreich
                      </div>
                    </div>
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {BUILTIN_WALLPAPERS.map((wp) => {
                    const selected = wallpaper === wp.src;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        onClick={() => setWallpaper(wp.src)}
                        className={`group relative aspect-[3/4] rounded-2xl overflow-hidden border-2 transition-all cursor-pointer ${
                          selected ? 'border-sky-500 ring-2 ring-sky-500/30' : 'border-transparent'
                        }`}
                      >
                        <img
                          src={wp.src}
                          alt={wp.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/75 to-transparent text-[11px] font-medium text-white text-left">
                          {wp.name}
                        </div>
                      </button>
                    );
                  })}
                </div>

                <label className="w-full h-11 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 hover:border-sky-500 flex items-center justify-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer transition-colors">
                  <ImagePlus className="w-4 h-4" />
                  <span>Eigenes Hintergrundbild auswählen</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleCustomWallpaper}
                    className="hidden"
                  />
                </label>

                {error && <p className="text-xs text-rose-500">{error}</p>}

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="h-12 px-5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium cursor-pointer"
                  >
                    Zurück
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep(3)}
                    className="flex-1 h-12 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Weiter</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}

            {step === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.22 }}
                className="space-y-6 text-center"
              >
                <div className="w-16 h-16 mx-auto rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
                  <Sparkles className="w-8 h-8" />
                </div>
                <div>
                  <h2 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
                    Alles ist bereit, {username}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 max-w-sm mx-auto leading-relaxed">
                    Lade HTML-Apps im App Store, tausche Nachrichten & Sprachnotizen über deine Nummer {formatPhoneNumber(user.phoneNumber)} aus und passe alles jederzeit in den Einstellungen an.
                  </p>
                </div>

                {error && <p className="text-xs text-rose-500">{error}</p>}

                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className="h-12 px-5 rounded-xl bg-slate-100 dark:bg-slate-800 text-sm font-medium cursor-pointer"
                  >
                    Zurück
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleFinish}
                    className="flex-1 h-12 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-500/25 transition-all cursor-pointer"
                  >
                    <span>{saving ? 'Wird gestartet...' : 'NexoraOS starten'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
