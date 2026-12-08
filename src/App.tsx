import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  BatteryFull,
  Check,
  ChevronLeft,
  Copy,
  Phone,
  Signal,
  Wifi,
  X,
} from 'lucide-react';
import { auth, db } from './firebase';
import { handleFirestoreError, OperationType } from './lib/firestoreErrors';
import {
  checkIsFirestoreAdmin,
  ensureUserProfile,
  fetchStoreAppHtml,
} from './lib/nexoraDb';
import { AuthGate } from './components/AuthGate';
import { SetupAssistant } from './components/SetupAssistant';
import { AppStoreApp } from './components/AppStoreApp';
import { MessagesApp } from './components/MessagesApp';
import { SettingsApp } from './components/SettingsApp';
import {
  AppStoreIcon,
  MessagesIcon,
  SafeAppIcon,
  SettingsIcon,
} from './components/SystemIcons';
import { formatPhoneNumber } from './lib/api';
import { InstalledApp, NexoraUser, StoreApp } from './types';

type ActiveApp =
  | { kind: 'home' }
  | { kind: 'store' }
  | { kind: 'messages' }
  | { kind: 'settings' }
  | { kind: 'custom'; id: string; name: string; htmlContent: string };

function getDeviceModeLabel(width: number): string {
  if (width < 640) return 'Smartphone-Ansicht';
  if (width < 1024) return 'Tablet-Ansicht';
  return 'Großbild- / Tablet-Ansicht';
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<NexoraUser | null>(null);
  const [isFirestoreAdmin, setIsFirestoreAdmin] = useState(false);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);

  const [rawStoreApps, setRawStoreApps] = useState<
    Array<Omit<StoreApp, 'isInstalled'>>
  >([]);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [activeApp, setActiveApp] = useState<ActiveApp>({ kind: 'home' });
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  const [now, setNow] = useState(() => new Date());
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  const [copiedPhone, setCopiedPhone] = useState(false);

  const activeAppKindRef = useRef<ActiveApp['kind']>('home');
  activeAppKindRef.current = activeApp.kind;

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (user?.themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [user?.themeMode]);

  // Real-time clock & viewport tracking
  useEffect(() => {
    const clockTimer = window.setInterval(() => setNow(new Date()), 15_000);
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => {
      window.clearInterval(clockTimer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Auth Readiness Gate
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setIsFirestoreAdmin(false);
        setIsAdminUnlocked(false);
        setRawStoreApps([]);
        setInstalledApps([]);
        setActiveApp({ kind: 'home' });
        setAuthReady(true);
        return;
      }

      try {
        const [profile, adminFlag] = await Promise.all([
          ensureUserProfile(fbUser),
          checkIsFirestoreAdmin(fbUser),
        ]);
        setUser(profile);
        setIsFirestoreAdmin(adminFlag);
      } catch (err) {
        console.error(err);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  // Live Firestore subscriptions gated on authReady && user.uid
  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) return;

    const storeQuery = query(
      collection(db, 'storeApps'),
      where('name', '>=', ''),
      orderBy('name', 'asc'),
      limit(50)
    );
    const unsubStore = onSnapshot(
      storeQuery,
      (snap) => {
        setRawStoreApps(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              name: data.name || '',
              description: data.description || '',
              iconData: data.iconData || '',
              createdBy: data.createdBy || '',
            };
          })
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'storeApps');
      }
    );

    const installedQuery = query(
      collection(db, 'users', uid, 'installedApps'),
      orderBy('installedAt', 'asc'),
      limit(50)
    );
    const unsubInstalled = onSnapshot(
      installedQuery,
      (snap) => {
        setInstalledApps(
          snap.docs.map((d) => {
            const data = d.data();
            return {
              id: d.id,
              appId: data.appId || d.id,
              name: data.name || '',
              description: data.description || '',
              iconData: data.iconData || '',
            };
          })
        );
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, `users/${uid}/installedApps`);
      }
    );

    return () => {
      unsubStore();
      unsubInstalled();
    };
  }, [authReady, uid]);

  const installedIds = useMemo(
    () => new Set(installedApps.map((a) => a.appId)),
    [installedApps]
  );

  // Filter out apps deleted from storeApps on Home Screen too
  const storeIds = useMemo(() => new Set(rawStoreApps.map((a) => a.id)), [rawStoreApps]);
  const visibleInstalledApps = useMemo(
    () => installedApps.filter((a) => storeIds.has(a.appId)),
    [installedApps, storeIds]
  );

  const storeApps: StoreApp[] = useMemo(
    () =>
      rawStoreApps.map((a) => ({
        ...a,
        isInstalled: installedIds.has(a.id),
      })),
    [rawStoreApps, installedIds]
  );

  async function handleOpenCustomApp(appId: string) {
    if (launchingId) return;
    setLaunchingId(appId);
    try {
      const app = await fetchStoreAppHtml(appId);
      setActiveApp({
        kind: 'custom',
        id: app.id,
        name: app.name,
        htmlContent: app.htmlContent,
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLaunchingId(null);
    }
  }

  function copyOwnPhone() {
    if (!user) return;
    navigator.clipboard?.writeText(user.phoneNumber);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  }

  if (!authReady) {
    return (
      <div className="min-h-screen w-full bg-slate-950 text-white flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 rounded-2xl border-2 border-white/20 border-t-sky-400 animate-spin" />
        <span className="text-sm font-display font-semibold tracking-tight text-slate-300">
          NexoraOS 1.0v wird gestartet...
        </span>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  if (!user.isSetupComplete) {
    return (
      <SetupAssistant
        user={user}
        onComplete={(updated) => {
          setUser(updated);
          setActiveApp({ kind: 'home' });
        }}
      />
    );
  }

  const timeStr = now.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const dateStr = now.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  const deviceModeLabel = getDeviceModeLabel(viewportWidth);

  return (
    <div className="h-screen w-screen overflow-hidden relative select-none bg-slate-950 text-white flex flex-col">
      <img
        src={user.wallpaper}
        alt="NexoraOS Hintergrund"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover transition-all duration-700"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/10 to-black/45 pointer-events-none" />

      <header className="relative z-40 h-11 px-4 sm:px-6 flex items-center justify-between text-xs font-medium text-white shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-mono-num font-semibold">{timeStr}</span>
          <span className="hidden sm:inline text-white/75">· NexoraOS 1.0v</span>
        </div>

        <div className="h-7 px-3.5 rounded-full bg-black/85 backdrop-blur-md border border-white/10 flex items-center gap-2 shadow-sm">
          <span className="text-[11px] font-display font-semibold tracking-tight text-white/95">
            {activeApp.kind === 'home'
              ? 'NexoraOS'
              : activeApp.kind === 'store'
              ? 'App Store'
              : activeApp.kind === 'messages'
              ? 'Nachrichten'
              : activeApp.kind === 'settings'
              ? 'Einstellungen'
              : activeApp.name}
          </span>
        </div>

        <div className="flex items-center gap-2 text-white/95">
          <Signal className="w-3.5 h-3.5" />
          <Wifi className="w-3.5 h-3.5" />
          <BatteryFull className="w-4 h-4" />
        </div>
      </header>

      <div className="relative z-20 flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeApp.kind === 'home' ? (
            <motion.div
              key="home-screen"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.03 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="h-full w-full flex flex-col justify-between overflow-y-auto px-4 sm:px-8 lg:px-12 pt-4 pb-6"
            >
              <div className="max-w-6xl w-full mx-auto space-y-8">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="rounded-3xl bg-white/15 backdrop-blur-2xl border border-white/25 p-5 sm:p-6 shadow-xl flex flex-col justify-between">
                    <div className="text-xs font-medium text-white/80 capitalize">
                      {dateStr}
                    </div>
                    <div className="text-4xl sm:text-5xl font-display font-bold tracking-tight font-mono-num mt-1">
                      {timeStr}
                    </div>
                    <div className="mt-3 text-xs text-white/80">
                      Angemeldet als{' '}
                      <span className="font-semibold text-white">{user.username}</span>
                    </div>
                  </div>

                  <div className="rounded-3xl bg-white/15 backdrop-blur-2xl border border-white/25 p-5 sm:p-6 shadow-xl flex flex-col justify-between">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white/80 flex items-center gap-1.5">
                        <Phone className="w-3.5 h-3.5" />
                        Deine NexoraOS Nummer
                      </span>
                      <button
                        type="button"
                        onClick={copyOwnPhone}
                        className="h-8 px-3 rounded-xl bg-white/20 hover:bg-white/30 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {copiedPhone ? (
                          <Check className="w-3.5 h-3.5 text-emerald-300" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedPhone ? 'Kopiert' : 'Kopieren'}</span>
                      </button>
                    </div>
                    <div className="text-3xl sm:text-4xl font-mono-num font-bold tracking-wider mt-2">
                      {formatPhoneNumber(user.phoneNumber)}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveApp({ kind: 'messages' })}
                      className="mt-3 text-left text-xs text-sky-200 hover:text-white font-medium transition-colors cursor-pointer"
                    >
                      Nachrichten öffnen & Sprachnachricht senden →
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-x-4 gap-y-6">
                  <button
                    type="button"
                    onClick={() => setActiveApp({ kind: 'store' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div className="w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] shadow-lg group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden">
                      <AppStoreIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      App Store
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveApp({ kind: 'messages' })}
                    className="group relative flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div className="relative w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] shadow-lg group-hover:scale-105 group-active:scale-95 transition-transform duration-150">
                      <MessagesIcon className="w-full h-full rounded-[22%]" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Nachrichten
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveApp({ kind: 'settings' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div className="w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] shadow-lg group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden">
                      <SettingsIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Einstellungen
                    </span>
                  </button>

                  {visibleInstalledApps.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleOpenCustomApp(app.appId)}
                      className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                    >
                      <div className="w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] shadow-lg group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden bg-white/10">
                        <SafeAppIcon
                          src={app.iconData}
                          name={app.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full px-1">
                        {app.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-8 flex justify-center shrink-0">
                <div className="px-4 py-3 rounded-[28px] bg-white/20 backdrop-blur-2xl border border-white/25 shadow-2xl flex items-center gap-4 sm:gap-6">
                  <button
                    type="button"
                    onClick={() => setActiveApp({ kind: 'store' })}
                    title="App Store"
                    className="w-13 h-13 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <AppStoreIcon className="w-full h-full" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveApp({ kind: 'messages' })}
                    title="Nachrichten"
                    className="relative w-13 h-13 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <MessagesIcon className="w-full h-full" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveApp({ kind: 'settings' })}
                    title="Einstellungen"
                    className="w-13 h-13 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <SettingsIcon className="w-full h-full" />
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key={`app-${activeApp.kind}`}
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="h-full w-full relative overflow-hidden bg-white dark:bg-slate-950 rounded-t-3xl sm:rounded-none shadow-2xl"
            >
              {activeApp.kind === 'store' && (
                <AppStoreApp
                  uid={user.uid}
                  storeApps={storeApps}
                  onOpenApp={handleOpenCustomApp}
                />
              )}

              {activeApp.kind === 'messages' && <MessagesApp user={user} />}

              {activeApp.kind === 'settings' && (
                <SettingsApp
                  user={user}
                  isFirestoreAdmin={isFirestoreAdmin}
                  isAdminUnlocked={isAdminUnlocked}
                  installedApps={visibleInstalledApps}
                  storeApps={storeApps}
                  deviceModeLabel={deviceModeLabel}
                  onUserUpdated={setUser}
                  onAdminUnlockedChanged={setIsAdminUnlocked}
                  onResetComplete={(resetUser) => {
                    setUser(resetUser);
                    setActiveApp({ kind: 'home' });
                  }}
                />
              )}

              {activeApp.kind === 'custom' && (
                <div className="h-full w-full flex flex-col bg-white dark:bg-slate-950 pb-14">
                  <div className="h-12 px-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 shrink-0">
                    <button
                      type="button"
                      onClick={() => setActiveApp({ kind: 'home' })}
                      className="h-8 px-2.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Home</span>
                    </button>
                    <span className="text-sm font-display font-semibold truncate px-2">
                      {activeApp.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setActiveApp({ kind: 'home' })}
                      className="w-8 h-8 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
                      title="App schließen"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <iframe
                    title={activeApp.name}
                    sandbox="allow-scripts allow-forms allow-modals"
                    srcDoc={activeApp.htmlContent}
                    className="flex-1 w-full border-0 bg-white"
                  />
                </div>
              )}

              <div className="fixed bottom-0 inset-x-0 z-50 h-14 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-center px-6">
                <button
                  type="button"
                  onClick={() => setActiveApp({ kind: 'home' })}
                  className="group flex flex-col items-center justify-center gap-1 py-2 px-10 cursor-pointer"
                >
                  <span className="w-32 h-1.5 rounded-full bg-slate-900/75 dark:bg-white/80 group-hover:scale-x-110 transition-transform" />
                  <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                    Zurück zum Home-Bildschirm
                  </span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
