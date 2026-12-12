import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Lock, User, Smartphone } from 'lucide-react';
import { loginAccount, registerAccount } from '../lib/nexoraSupabase';
import { AuthState } from '../types';

interface AuthGateProps {
  initialMode?: 'register' | 'login';
  onAuthenticated: (auth: AuthState) => void;
}

export function AuthGate({ initialMode = 'register', onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'register'
          ? await registerAccount(username, password)
          : await loginAccount(username, password);
      onAuthenticated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler bei der Anmeldung.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-slate-950 text-white flex items-center justify-center p-4 sm:p-8">
      <img
        src="/src/assets/images/wallpaper_v2_prism_1797068789442.jpg"
        alt="NexoraOS V.2 Hintergrund"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-75 scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/50 to-slate-950/85 backdrop-blur-2xl" />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md rounded-3xl bg-white/10 backdrop-blur-3xl border border-white/20 shadow-2xl p-6 sm:p-8"
      >
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-b from-sky-400 via-blue-600 to-indigo-700 shadow-lg shadow-blue-500/30 flex items-center justify-center mb-4">
            <Smartphone className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
            NexoraOS V.2
          </h1>
          <p className="mt-1.5 text-sm text-slate-200/85">
            {mode === 'register'
              ? 'Account erstellen und sofort mit V.2 starten – kein Update nötig.'
              : 'Mit deinem NexoraOS Account anmelden.'}
          </p>
        </div>

        <div className="grid grid-cols-2 p-1 rounded-xl bg-black/30 border border-white/10 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError('');
            }}
            className={`py-2.5 text-sm font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              mode === 'register'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Account erstellen
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError('');
            }}
            className={`py-2.5 text-sm font-medium rounded-lg transition-all whitespace-nowrap cursor-pointer ${
              mode === 'login'
                ? 'bg-white text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Einloggen
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1.5">
              Gewünschter Benutzername
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                required
                minLength={2}
                maxLength={24}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="z.B. Lukas"
                className="w-full h-12 pl-10 pr-4 rounded-xl bg-black/30 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1.5">
              Passwort
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                required
                minLength={4}
                maxLength={128}
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mindestens 4 Zeichen"
                className="w-full h-12 pl-10 pr-4 rounded-xl bg-black/30 border border-white/15 text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400 text-sm"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl bg-rose-500/20 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-100"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 rounded-xl bg-sky-500 hover:bg-sky-400 active:scale-[0.99] disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-all shadow-lg shadow-sky-500/25 cursor-pointer"
          >
            <span>
              {loading
                ? 'Bitte warten...'
                : mode === 'register'
                ? 'Account erstellen & Einrichten'
                : 'Einloggen'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-300/75 leading-relaxed">
          Hinweis: Passwörter können aus Sicherheitsgründen nicht zurückgesetzt werden. Du bleibst automatisch angemeldet, bis du dich abmeldest.
        </p>
      </motion.div>
    </div>
  );
}
