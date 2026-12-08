import { useState } from 'react';
import { motion } from 'motion/react';
import { signInWithPopup } from 'firebase/auth';
import { ArrowRight, ShieldCheck, Smartphone } from 'lucide-react';
import { auth, googleProvider } from '../firebase';

export function AuthGate() {
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleGoogleSignIn() {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Anmeldung konnte nicht abgeschlossen werden.'
      );
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-slate-950 text-white flex items-center justify-center p-4 sm:p-8">
      <img
        src="/src/assets/images/wallpaper_aurora_blue_1796757571298.jpg"
        alt="NexoraOS Hintergrund"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover opacity-70 scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/50 to-slate-950/85 backdrop-blur-2xl" />

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 w-full max-w-md rounded-3xl bg-white/10 backdrop-blur-3xl border border-white/20 shadow-2xl p-6 sm:p-8"
      >
        <div className="flex flex-col items-center text-center mb-7">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 shadow-lg shadow-blue-500/30 flex items-center justify-center mb-4">
            <Smartphone className="w-8 h-8 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white">
            NexoraOS 1.0v
          </h1>
          <p className="mt-2 text-sm text-slate-200/85 leading-relaxed">
            Verbunden mit dauerhaftem kostenlosen Cloud-Speicher. Melde dich einmalig an – beim nächsten Start öffnet dein Gerät direkt.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded-xl bg-rose-500/20 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-100"
          >
            {error}
          </div>
        )}

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleSignIn}
          className="w-full h-12 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] disabled:opacity-60 text-slate-950 font-semibold text-sm flex items-center justify-center gap-2.5 transition-all shadow-lg cursor-pointer"
        >
          <span>{loading ? 'Verbinde mit Cloud...' : 'Mit Google-Account anmelden'}</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <div className="mt-5 flex items-start gap-2.5 text-xs text-slate-300/80 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
          <span>
            Dein gewünschter NexoraOS Benutzername, deine 6-stellige Nummer, Apps und Chats werden sicher in Firebase Firestore gespeichert.
          </span>
        </div>
      </motion.div>
    </div>
  );
}
