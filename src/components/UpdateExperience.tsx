import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, Download, Sparkles, Smartphone } from 'lucide-react';
import { playStartupChime } from '../lib/sound';
import { NexoraUser } from '../types';

type UpdateStage = 'prompt' | 'logo' | 'waiting' | 'hello';

interface UpdateExperienceProps {
  user: NexoraUser | null;
  soundEnabled?: boolean;
  onFinishIntoApp: () => void;
  onGoToLogin: () => void;
  onGoToRegister: () => void;
  onUpgradePersisted: () => Promise<void>;
}

const GREETINGS = ['Hallo', 'Hello', 'Bonjour', 'Ciao', 'Hola', 'Servus'];

export function UpdateExperience({
  user,
  soundEnabled = true,
  onFinishIntoApp,
  onGoToLogin,
  onGoToRegister,
  onUpgradePersisted,
}: UpdateExperienceProps) {
  const [stage, setStage] = useState<UpdateStage>('prompt');
  const [logoProgress, setLogoProgress] = useState(0);
  const [waitRemainingSec, setWaitRemainingSec] = useState(5);
  const [greetingIdx, setGreetingIdx] = useState(0);

  // Stage 1: 10 seconds glowing Nexora logo
  useEffect(() => {
    if (stage !== 'logo') return;
    const totalMs = 10_000;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - started;
      const pct = Math.min(100, (elapsed / totalMs) * 100);
      setLogoProgress(pct);
      if (elapsed >= totalMs) {
        window.clearInterval(timer);
        setStage('waiting');
      }
    }, 60);
    return () => window.clearInterval(timer);
  }, [stage]);

  // Stage 2: 5 seconds "Bitte warte einen moment"
  useEffect(() => {
    if (stage !== 'waiting') return;
    const totalMs = 5_000;
    const started = performance.now();
    setWaitRemainingSec(5);
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - started;
      const rem = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      setWaitRemainingSec(rem);
      if (elapsed >= totalMs) {
        window.clearInterval(timer);
        playStartupChime(soundEnabled);
        void onUpgradePersisted();
        setStage('hello');
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [stage, soundEnabled, onUpgradePersisted]);

  // Cycle Apple-style multilingual greetings in Hello stage
  useEffect(() => {
    if (stage !== 'hello') return;
    const timer = window.setInterval(() => {
      setGreetingIdx((i) => (i + 1) % GREETINGS.length);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [stage]);

  if (stage === 'prompt') {
    return (
      <div className="min-h-screen w-full relative overflow-hidden bg-slate-950 text-white flex items-center justify-center p-4 sm:p-8">
        <img
          src="/src/assets/images/wallpaper_v2_prism_1797068789442.jpg"
          alt="NexoraOS V.2"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-75 scale-105"
        />
        <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-2xl" />

        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 w-full max-w-md rounded-3xl bg-white/12 backdrop-blur-3xl border border-white/20 shadow-2xl p-6 sm:p-7 space-y-5"
        >
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 shadow-lg shadow-sky-500/30 flex items-center justify-center shrink-0">
              <Smartphone className="w-7 h-7 text-white" />
            </div>
            <div>
              <div className="text-xs font-medium text-sky-300">Software-Update</div>
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight text-white">
                Ein neues Update ist verfügbar
              </h1>
            </div>
          </div>

          <div className="rounded-2xl bg-black/30 border border-white/10 p-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="font-display font-bold text-white">NexoraOS V.2</span>
              <span className="text-xs font-mono-num text-slate-300">Build 2.0 · Einmalig</span>
            </div>
            <p className="text-xs text-slate-200/85 leading-relaxed">
              Komplett neues Design mit Live-Nachrichten-Benachrichtigungen, Badge-Zähler, Dynamic Bar, Wetter, Musik-Studio, Kamera & Fotos, Dateien sowie erweiterten Systemeinstellungen.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => setStage('logo')}
              className="w-full h-12 rounded-2xl bg-sky-500 hover:bg-sky-400 active:scale-[0.99] text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-500/30 transition-all cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Downloaden</span>
            </button>

            {!user && (
              <button
                type="button"
                onClick={onGoToRegister}
                className="w-full h-10 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200 transition-colors cursor-pointer"
              >
                Neuen Account direkt auf V.2 erstellen
              </button>
            )}
          </div>
        </motion.div>
      </div>
    );
  }

  if (stage === 'logo') {
    return (
      <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
        <motion.div
          animate={{ opacity: [0.35, 0.85, 0.45], scale: [0.95, 1.08, 0.98] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute w-80 h-80 rounded-full bg-gradient-to-tr from-sky-500/30 via-indigo-500/25 to-cyan-400/30 blur-3xl pointer-events-none"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.86 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 flex flex-col items-center gap-6"
        >
          <motion.div
            animate={{
              boxShadow: [
                '0 0 30px rgba(56,189,248,0.25)',
                '0 0 70px rgba(56,189,248,0.65)',
                '0 0 30px rgba(56,189,248,0.25)',
              ],
            }}
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
            className="w-24 h-24 rounded-[28px] bg-gradient-to-b from-sky-400 via-blue-600 to-indigo-700 border border-white/25 flex items-center justify-center"
          >
            <svg viewBox="0 0 80 80" className="w-12 h-12" aria-hidden="true">
              <path
                d="M22 58V22L58 58V22"
                fill="none"
                stroke="#ffffff"
                strokeWidth="7.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </motion.div>

          <div className="text-center space-y-1">
            <div className="text-2xl font-display font-bold tracking-tight">NexoraOS V.2</div>
            <div className="text-xs text-slate-400 font-mono-num">
              Update wird geladen · {Math.round(logoProgress)}%
            </div>
          </div>

          <div className="w-56 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 to-indigo-400 rounded-full transition-all duration-100"
              style={{ width: `${logoProgress}%` }}
            />
          </div>
        </motion.div>
      </div>
    );
  }

  if (stage === 'waiting') {
    return (
      <div className="min-h-screen w-full bg-black text-white flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col items-center gap-5 text-center"
        >
          <div className="w-12 h-12 rounded-full border-2 border-white/15 border-t-white animate-spin" />
          <div className="space-y-1.5">
            <h2 className="text-xl sm:text-2xl font-display font-semibold tracking-tight">
              Bitte warte einen moment
            </h2>
            <p className="text-xs text-slate-400 font-mono-num">
              NexoraOS V.2 wird eingerichtet · {waitRemainingSec}s
            </p>
          </div>
        </motion.div>
      </div>
    );
  }

  // Stage 4: Apple-style "Hello / Hallo" cursive + aurora reveal
  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-slate-950 text-white flex flex-col items-center justify-between p-6 sm:p-10 select-none">
      {/* Animated multi-layer aurora backdrop */}
      <motion.div
        animate={{
          transform: ['translate(-8%, -6%) scale(1)', 'translate(6%, 5%) scale(1.12)', 'translate(-8%, -6%) scale(1)'],
        }}
        transition={{ duration: 10, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-32 -left-24 w-[480px] h-[480px] rounded-full bg-sky-500/35 blur-[110px] pointer-events-none"
      />
      <motion.div
        animate={{
          transform: ['translate(6%, 8%) scale(1.05)', 'translate(-6%, -5%) scale(0.95)', 'translate(6%, 8%) scale(1.05)'],
        }}
        transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-32 -right-24 w-[520px] h-[520px] rounded-full bg-indigo-500/35 blur-[120px] pointer-events-none"
      />
      <motion.div
        animate={{ opacity: [0.18, 0.35, 0.18] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[380px] h-[380px] rounded-full bg-cyan-400/20 blur-[100px] pointer-events-none"
      />

      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="relative z-10 text-xs font-medium text-white/75 tracking-wide flex items-center gap-2 pt-2"
      >
        <Sparkles className="w-3.5 h-3.5 text-sky-300" />
        <span>NexoraOS V.2</span>
      </motion.div>

      {/* Center Cursive Apple-style Hello/Hallo Stroke + Morphing Typography */}
      <div className="relative z-10 flex flex-col items-center text-center space-y-6 max-w-xl">
        <svg
          viewBox="0 0 420 130"
          className="w-72 sm:w-96 h-auto overflow-visible"
          aria-label="Hallo"
        >
          <defs>
            <linearGradient id="nexoraHelloGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="50%" stopColor="#bae6fd" />
              <stop offset="100%" stopColor="#c7d2fe" />
            </linearGradient>
          </defs>
          {/* Fluid cursive "Hallo" stroke path */}
          <motion.path
            d="M 38 96 C 48 64, 58 28, 62 18 M 42 58 C 60 54, 82 52, 92 48 M 96 18 C 90 48, 86 78, 86 96 M 114 78 C 102 66, 128 52, 140 66 C 148 76, 134 98, 118 94 C 110 92, 112 72, 136 62 L 138 94 C 140 100, 152 94, 162 72 C 174 44, 184 18, 178 16 C 170 14, 162 56, 166 86 C 168 98, 182 96, 194 74 C 206 46, 218 18, 210 16 C 202 14, 194 56, 198 86 C 200 98, 214 94, 224 76 C 234 58, 258 56, 266 72 C 274 88, 254 102, 238 94 C 228 88, 230 66, 248 64 C 266 62, 276 74, 294 68"
            fill="none"
            stroke="url(#nexoraHelloGrad)"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 2.1, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.circle
            cx="316"
            cy="88"
            r="4.5"
            fill="#38bdf8"
            initial={{ scale: 0, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 1.95, duration: 0.35 }}
          />
        </svg>

        <div className="h-16 flex items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.h1
              key={GREETINGS[greetingIdx]}
              initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{ opacity: 0, y: -12, filter: 'blur(6px)' }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="text-4xl sm:text-5xl font-display font-bold tracking-tight bg-gradient-to-r from-white via-sky-100 to-indigo-200 bg-clip-text text-transparent"
            >
              {GREETINGS[greetingIdx]}
            </motion.h1>
          </AnimatePresence>
        </div>

        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.7 }}
          className="text-sm sm:text-base text-slate-300 max-w-md leading-relaxed"
        >
          Willkommen bei NexoraOS V.2. Alles wurde neu gestaltet – schneller, persönlicher und mit Live-Benachrichtigungen.
        </motion.p>
      </div>

      {/* Bottom Action */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.9, duration: 0.45 }}
        className="relative z-10 w-full max-w-xs flex flex-col items-center gap-3 pb-2"
      >
        {user ? (
          <>
            <div className="text-xs text-sky-200 font-medium">
              Bereits angemeldet als <span className="font-bold text-white">{user.username}</span>
            </div>
            <button
              type="button"
              onClick={onFinishIntoApp}
              className="w-full h-12 rounded-2xl bg-white text-slate-950 hover:bg-sky-50 active:scale-[0.99] font-semibold text-sm flex items-center justify-center gap-2 shadow-xl transition-all cursor-pointer"
            >
              <span>NexoraOS V.2 starten</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onGoToLogin}
              className="w-full h-12 rounded-2xl bg-white text-slate-950 hover:bg-sky-50 active:scale-[0.99] font-semibold text-sm flex items-center justify-center gap-2 shadow-xl transition-all cursor-pointer"
            >
              <span>Einloggen</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onGoToRegister}
              className="text-xs text-slate-300 hover:text-white transition-colors cursor-pointer py-1"
            >
              Oder neuen Account erstellen
            </button>
          </>
        )}
      </motion.div>
    </div>
  );
}
