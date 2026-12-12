import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BatteryFull,
  Check,
  ChevronLeft,
  Clock as ClockBadgeIcon,
  CloudSun,
  Copy,
  Disc3,
  Maximize2,
  MessageCircle,
  Minimize2,
  Moon,
  MoonStar,
  Pause,
  Phone,
  Plane,
  Play,
  Signal,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { SetupAssistant } from './components/SetupAssistant';
import { SupabaseSetupScreen } from './components/SupabaseSetupScreen';
import { UpdateExperience } from './components/UpdateExperience';
import { AppStoreApp } from './components/AppStoreApp';
import { MessagesApp } from './components/MessagesApp';
import { SettingsApp } from './components/SettingsApp';
import { ClockApp } from './components/ClockApp';
import { CalendarApp } from './components/CalendarApp';
import { CalculatorApp } from './components/CalculatorApp';
import { NotesApp } from './components/NotesApp';
import { WeatherApp } from './components/WeatherApp';
import { MusicApp } from './components/MusicApp';
import { PhotosApp } from './components/PhotosApp';
import { FilesApp } from './components/FilesApp';
import {
  AppStoreIcon,
  CalculatorIcon,
  CalendarIcon,
  ClockIcon,
  FilesIcon,
  MessagesIcon,
  MusicIcon,
  NotesIcon,
  PhotosIcon,
  SafeAppIcon,
  SettingsIcon,
  WeatherIcon,
} from './components/SystemIcons';
import { formatPhoneNumber } from './lib/api';
import {
  NEXORA_TRACKS,
  NexoraTrack,
  startMusicSynth,
  stopMusicSynth,
} from './lib/musicEngine';
import {
  checkSupabaseHealth,
  completeV2Update,
  fetchInstalledApps,
  fetchSession,
  fetchStoreApps,
  fetchSystemClock,
  fetchThreads,
  launchAppById,
  logoutAccount,
  markThreadRead,
  updateDevicePreferences,
  updateUserSettings,
} from './lib/nexoraSupabase';
import { playNotificationChime, playSystemTick } from './lib/sound';
import {
  AccentColorId,
  AuthState,
  DEFAULT_USER_PREFERENCES,
  InstalledApp,
  MessageNotificationItem,
  NexoraUser,
  NowPlayingState,
  StoreApp,
  SystemClockState,
  UserPreferences,
} from './types';

type ActiveApp =
  | { kind: 'home' }
  | { kind: 'store' }
  | { kind: 'messages'; partnerId?: string | null }
  | { kind: 'clock' }
  | { kind: 'calendar' }
  | { kind: 'calculator' }
  | { kind: 'notes' }
  | { kind: 'weather' }
  | { kind: 'music' }
  | { kind: 'photos' }
  | { kind: 'files' }
  | { kind: 'settings' }
  | { kind: 'custom'; id: string; name: string; htmlContent: string; miniMode: boolean };

const V2_DEVICE_KEY = 'nexora_v2_device_upgraded_v1';

function getUserV2Key(userId: string): string {
  return `nexora_v2_user_${userId}`;
}

function isDeviceV2Upgraded(): boolean {
  try {
    return localStorage.getItem(V2_DEVICE_KEY) === '1';
  } catch {
    return false;
  }
}

function markDeviceV2Upgraded(userId?: string): void {
  try {
    localStorage.setItem(V2_DEVICE_KEY, '1');
    if (userId) localStorage.setItem(getUserV2Key(userId), '1');
  } catch {
    // ignore storage errors
  }
}

function isUserV2Upgraded(u: NexoraUser): boolean {
  if (u.osVersion === '2.0') return true;
  try {
    return localStorage.getItem(getUserV2Key(u.id)) === '1';
  } catch {
    return false;
  }
}

function getDeviceModeLabel(width: number): string {
  if (width < 640) return 'Smartphone-Ansicht';
  if (width < 1024) return 'Tablet-Ansicht';
  return 'Großbild- / Tablet-Ansicht';
}

function computeVirtualMs(clock: SystemClockState, realNowMs: number): number {
  if (clock.mode === 'realtime') {
    return realNowMs;
  }
  const elapsed = Math.max(0, realNowMs - clock.anchorRealMs);
  return clock.baseVirtualMs + elapsed * clock.speed;
}

const ACCENT_RING_CLASSES: Record<AccentColorId, string> = {
  sky: 'text-sky-300',
  emerald: 'text-emerald-300',
  violet: 'text-violet-300',
  amber: 'text-amber-300',
  rose: 'text-rose-300',
};

const ACCENT_BG_CLASSES: Record<AccentColorId, string> = {
  sky: 'bg-sky-500',
  emerald: 'bg-emerald-500',
  violet: 'bg-violet-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-500',
};

export default function App() {
  const [booting, setBooting] = useState(true);
  const [supabaseSetup, setSupabaseSetup] = useState<{
    supabaseUrl: string;
    schemaSql: string;
  } | null>(null);

  const [user, setUser] = useState<NexoraUser | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  // V.2 One-time Update Gate
  const [needsV2Update, setNeedsV2Update] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'register' | 'login'>('register');

  const [storeApps, setStoreApps] = useState<StoreApp[]>([]);
  const [installedApps, setInstalledApps] = useState<InstalledApp[]>([]);
  const [activeApp, setActiveApp] = useState<ActiveApp>({ kind: 'home' });
  const [launchingId, setLaunchingId] = useState<string | null>(null);

  // Unread Messages & Live Push Notifications
  const [unreadByPartner, setUnreadByPartner] = useState<Record<string, number>>({});
  const [activeBanner, setActiveBanner] = useState<MessageNotificationItem | null>(null);
  const lastSeenPollAtRef = useRef<Record<string, number>>({});
  const mySentAtRef = useRef<Record<string, number>>({});
  const initialThreadsLoadedRef = useRef(false);
  const bannerTimerRef = useRef<number | null>(null);

  // Background Music Engine State
  const [musicVolume, setMusicVolume] = useState(65);
  const [nowPlaying, setNowPlaying] = useState<NowPlayingState>({
    trackId: NEXORA_TRACKS[0].id,
    title: NEXORA_TRACKS[0].title,
    artist: NEXORA_TRACKS[0].artist,
    isPlaying: false,
    accentHex: NEXORA_TRACKS[0].accentHex,
  });

  // Global System Clock (synced across all NexoraOS devices)
  const [clockState, setClockState] = useState<SystemClockState>(() => {
    const now = Date.now();
    return {
      mode: 'realtime',
      baseVirtualMs: now,
      anchorRealMs: now,
      speed: 1,
      updatedAt: now,
    };
  });
  const [clockSchemaOutdated, setClockSchemaOutdated] = useState(false);
  const [realTickMs, setRealTickMs] = useState(() => Date.now());

  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1200
  );
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [controlCenterOpen, setControlCenterOpen] = useState(false);

  const prefs: UserPreferences = useMemo(
    () => ({
      ...DEFAULT_USER_PREFERENCES,
      ...(user?.preferences || {}),
    }),
    [user?.preferences]
  );

  const totalUnreadCount = useMemo(
    () => Object.values(unreadByPartner).reduce((sum, n) => sum + (n > 0 ? n : 0), 0),
    [unreadByPartner]
  );

  // Sync dark mode class & root font scale on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (user?.themeMode === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const fontSizePx =
      prefs.fontScale === 'sm' ? '14.5px' : prefs.fontScale === 'lg' ? '17.5px' : '16px';
    root.style.fontSize = fontSizePx;
  }, [user?.themeMode, prefs.fontScale]);

  // Smooth virtual time ticker + viewport resize tracking
  useEffect(() => {
    const clockTimer = window.setInterval(() => setRealTickMs(Date.now()), 250);
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => {
      window.clearInterval(clockTimer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Sync background music engine
  useEffect(() => {
    const track = NEXORA_TRACKS.find((t) => t.id === nowPlaying.trackId) || NEXORA_TRACKS[0];
    if (nowPlaying.isPlaying) {
      startMusicSynth(track, musicVolume);
    } else {
      stopMusicSynth();
    }
    return () => {
      // keep running unless unmount
    };
  }, [nowPlaying.isPlaying, nowPlaying.trackId, musicVolume]);

  useEffect(() => {
    return () => stopMusicSynth();
  }, []);

  const virtualNow = useMemo(
    () => new Date(computeVirtualMs(clockState, realTickMs)),
    [clockState, realTickMs]
  );

  const syncSystemClock = useCallback(async () => {
    try {
      const res = await fetchSystemClock();
      setClockState(res.clock);
      setClockSchemaOutdated(res.schemaOutdated);
    } catch {
      // ignore transient poll failures
    }
  }, []);

  const refreshStore = useCallback(async () => {
    const apps = await fetchStoreApps();
    setStoreApps(apps);
  }, []);

  const refreshInstalled = useCallback(async () => {
    const apps = await fetchInstalledApps();
    setInstalledApps(apps);
  }, []);

  const showLiveNotificationBanner = useCallback(
    (item: MessageNotificationItem) => {
      if (prefs.doNotDisturb || !prefs.messageNotifications) return;
      playNotificationChime(prefs.notificationSound);
      setActiveBanner(item);
      if (bannerTimerRef.current) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setActiveBanner(null);
      }, 6000);
    },
    [prefs.doNotDisturb, prefs.messageNotifications, prefs.notificationSound]
  );

  const pollUnreadMessages = useCallback(async () => {
    if (!user?.id || !user.isSetupComplete || prefs.airplaneMode) return;
    try {
      const threads = await fetchThreads();
      const currentOpenPartnerId =
        activeApp.kind === 'messages' ? activeApp.partnerId || null : null;

      const nextUnread: Record<string, number> = {};
      for (const t of threads) {
        const prevSeen = lastSeenPollAtRef.current[t.id] || 0;
        const mySentAt = mySentAtRef.current[t.id] || 0;
        const isIncoming = t.lastSenderId ? t.lastSenderId !== user.id : t.lastMessageAt > mySentAt;

        if (currentOpenPartnerId === t.id) {
          nextUnread[t.id] = 0;
          lastSeenPollAtRef.current[t.id] = Math.max(prevSeen, t.lastMessageAt);
        } else if (typeof t.unreadCount === 'number') {
          nextUnread[t.id] = t.unreadCount;
        } else {
          // Fallback before migration_v3 SQL is applied
          const existingUnread = unreadByPartner[t.id] || 0;
          if (initialThreadsLoadedRef.current && t.lastMessageAt > prevSeen && isIncoming) {
            nextUnread[t.id] = existingUnread + 1;
          } else {
            nextUnread[t.id] = existingUnread;
          }
        }

        // Trigger pop-up banner on genuinely new incoming message
        if (
          initialThreadsLoadedRef.current &&
          t.lastMessageAt > prevSeen &&
          isIncoming &&
          currentOpenPartnerId !== t.id
        ) {
          showLiveNotificationBanner({
            id: `${t.id}-${t.lastMessageAt}`,
            partnerId: t.id,
            senderUsername: t.username,
            senderPhone: t.phoneNumber,
            preview:
              t.lastMessageType === 'voice'
                ? 'Hat dir eine Sprachnachricht gesendet'
                : t.lastMessagePreview,
            type: t.lastMessageType,
            createdAt: t.lastMessageAt,
          });
        }

        lastSeenPollAtRef.current[t.id] = Math.max(prevSeen, t.lastMessageAt);
      }

      initialThreadsLoadedRef.current = true;
      setUnreadByPartner(nextUnread);
    } catch {
      // ignore transient thread polling errors
    }
  }, [
    user?.id,
    user?.isSetupComplete,
    prefs.airplaneMode,
    activeApp,
    unreadByPartner,
    showLiveNotificationBanner,
  ]);

  const bootSession = useCallback(async () => {
    try {
      const health = await checkSupabaseHealth();
      if (!health.ready) {
        setSupabaseSetup({
          supabaseUrl: health.supabaseUrl,
          schemaSql: health.schemaSql || '',
        });
        return;
      }
      setSupabaseSetup(null);

      const [auth] = await Promise.all([fetchSession(), syncSystemClock()]);
      setUser(auth.user);
      setIsAdmin(Boolean(auth.isAdmin));

      if (auth.user) {
        const needsUpdate = !isUserV2Upgraded(auth.user);
        setNeedsV2Update(needsUpdate);
        await Promise.all([refreshStore(), refreshInstalled()]);
      } else {
        setStoreApps([]);
        setInstalledApps([]);
        setNeedsV2Update(!isDeviceV2Upgraded());
      }
    } catch (err) {
      console.error(err);
    } finally {
      setBooting(false);
    }
  }, [refreshStore, refreshInstalled, syncSystemClock]);

  useEffect(() => {
    void bootSession();
  }, [bootSession]);

  // Poll global system clock every 4s for all devices
  useEffect(() => {
    const intervalMs = prefs.batterySaver ? 8000 : 4000;
    const clockPoll = window.setInterval(() => {
      void syncSystemClock();
    }, intervalMs);
    return () => window.clearInterval(clockPoll);
  }, [syncSystemClock, prefs.batterySaver]);

  // Poll unread messages & live notifications
  useEffect(() => {
    if (!user?.id || !user.isSetupComplete) return;
    void pollUnreadMessages();
    const intervalMs = prefs.batterySaver ? 6000 : 3000;
    const timer = window.setInterval(() => {
      void pollUnreadMessages();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [user?.id, user?.isSetupComplete, pollUnreadMessages, prefs.batterySaver]);

  // Periodic background sync for store updates when signed in
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    const timer = window.setInterval(() => {
      void refreshStore();
      void refreshInstalled();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [userId, refreshStore, refreshInstalled]);

  async function handleAuthenticated(auth: AuthState) {
    setUser(auth.user);
    setIsAdmin(Boolean(auth.isAdmin));
    setActiveApp({ kind: 'home' });
    initialThreadsLoadedRef.current = false;
    setUnreadByPartner({});

    if (auth.user) {
      if (isDeviceV2Upgraded() || auth.user.osVersion === '2.0') {
        markDeviceV2Upgraded(auth.user.id);
        setNeedsV2Update(false);
        if (auth.user.osVersion !== '2.0') {
          void completeV2Update().then((u) => {
            if (u) setUser(u);
          });
        }
      } else {
        setNeedsV2Update(true);
      }
      await Promise.all([refreshStore(), refreshInstalled(), syncSystemClock()]);
    }
  }

  async function handleLogout() {
    stopMusicSynth();
    setNowPlaying((p) => ({ ...p, isPlaying: false }));
    try {
      await logoutAccount();
    } finally {
      setUser(null);
      setIsAdmin(false);
      setStoreApps([]);
      setInstalledApps([]);
      setUnreadByPartner({});
      initialThreadsLoadedRef.current = false;
      setControlCenterOpen(false);
      setActiveBanner(null);
      setActiveApp({ kind: 'home' });
      setAuthInitialMode('login');
    }
  }

  function openBuiltInApp(next: Exclude<ActiveApp, { kind: 'custom' }>) {
    playSystemTick(prefs.soundEffects);
    setControlCenterOpen(false);
    setActiveApp(next);
  }

  async function handleOpenCustomApp(appId: string) {
    if (launchingId) return;
    playSystemTick(prefs.soundEffects);
    setControlCenterOpen(false);
    setLaunchingId(appId);
    try {
      const app = await launchAppById(appId);
      setActiveApp({
        kind: 'custom',
        id: app.id,
        name: app.name,
        htmlContent: app.htmlContent,
        miniMode: app.id === 'starter-tiktok',
      });
    } catch (err) {
      console.error(err);
    } finally {
      setLaunchingId(null);
    }
  }

  async function quickPatchPreference(patch: Partial<UserPreferences>) {
    if (!user) return;
    playSystemTick(prefs.soundEffects);
    const optimistic: NexoraUser = {
      ...user,
      preferences: { ...(user.preferences || {}), ...patch },
    };
    setUser(optimistic);
    try {
      const updated = await updateUserSettings(patch);
      setUser(updated);
    } catch {
      // keep optimistic UI locally
    }
  }

  async function quickToggleTheme() {
    if (!user) return;
    playSystemTick(prefs.soundEffects);
    const nextTheme = user.themeMode === 'dark' ? 'light' : 'dark';
    setUser({ ...user, themeMode: nextTheme });
    try {
      const updated = await updateDevicePreferences({ themeMode: nextTheme });
      setUser(updated);
    } catch {
      // ignore
    }
  }

  function handleSelectMusicTrack(track: NexoraTrack) {
    setNowPlaying({
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      isPlaying: true,
      accentHex: track.accentHex,
    });
  }

  function handleToggleMusicPlay() {
    setNowPlaying((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
  }

  function handleStepMusicTrack(dir: 1 | -1) {
    const idx = NEXORA_TRACKS.findIndex((t) => t.id === nowPlaying.trackId);
    const nextIdx = (idx + dir + NEXORA_TRACKS.length) % NEXORA_TRACKS.length;
    handleSelectMusicTrack(NEXORA_TRACKS[nextIdx]);
  }

  function copyOwnPhone() {
    if (!user) return;
    navigator.clipboard?.writeText(user.phoneNumber);
    setCopiedPhone(true);
    setTimeout(() => setCopiedPhone(false), 1800);
  }

  const handleThreadOpened = useCallback((partnerId: string) => {
    setUnreadByPartner((prev) => ({ ...prev, [partnerId]: 0 }));
    void markThreadRead(partnerId);
  }, []);

  const handleMessageSent = useCallback((partnerId: string, createdAt: number) => {
    mySentAtRef.current[partnerId] = createdAt;
    lastSeenPollAtRef.current[partnerId] = Math.max(
      lastSeenPollAtRef.current[partnerId] || 0,
      createdAt
    );
  }, []);

  const handleV2Persisted = useCallback(async () => {
    markDeviceV2Upgraded(user?.id);
    if (user) {
      const updated = await completeV2Update();
      if (updated) setUser(updated);
    }
  }, [user]);

  if (booting) {
    return (
      <div className="min-h-screen w-full bg-slate-950 text-white flex flex-col items-center justify-center gap-4">
        <div className="w-12 h-12 rounded-2xl border-2 border-white/20 border-t-sky-400 animate-spin" />
        <span className="text-sm font-display font-semibold tracking-tight text-slate-300">
          NexoraOS V.2 wird gestartet...
        </span>
      </div>
    );
  }

  if (supabaseSetup) {
    return (
      <SupabaseSetupScreen
        supabaseUrl={supabaseSetup.supabaseUrl}
        schemaSql={supabaseSetup.schemaSql}
        onRetry={bootSession}
      />
    );
  }

  if (needsV2Update) {
    return (
      <UpdateExperience
        user={user}
        soundEnabled={prefs.soundEffects}
        onUpgradePersisted={handleV2Persisted}
        onFinishIntoApp={() => {
          markDeviceV2Upgraded(user?.id);
          setNeedsV2Update(false);
        }}
        onGoToLogin={() => {
          markDeviceV2Upgraded();
          setAuthInitialMode('login');
          setNeedsV2Update(false);
        }}
        onGoToRegister={() => {
          markDeviceV2Upgraded();
          setAuthInitialMode('register');
          setNeedsV2Update(false);
        }}
      />
    );
  }

  if (!user) {
    return <AuthGate initialMode={authInitialMode} onAuthenticated={handleAuthenticated} />;
  }

  if (!user.isSetupComplete) {
    return (
      <SetupAssistant
        user={user}
        onComplete={(updated) => {
          markDeviceV2Upgraded(updated.id);
          setUser(updated);
          setActiveApp({ kind: 'home' });
        }}
      />
    );
  }

  const timeStr = virtualNow.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    ...(prefs.showSeconds ? { second: '2-digit' } : {}),
    hour12: !prefs.use24Hour,
  });

  const statusTimeStr = virtualNow.toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !prefs.use24Hour,
  });

  const dateStr = virtualNow.toLocaleDateString('de-DE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const weekdayShort = virtualNow
    .toLocaleDateString('de-DE', { weekday: 'short' })
    .replace('.', '')
    .toUpperCase();
  const dayNumber = virtualNow.getDate();

  const hour = virtualNow.getHours();
  const widgetTemp = 17 + Math.round(Math.sin(((hour - 9) / 24) * Math.PI * 2) * 4);

  const deviceModeLabel = getDeviceModeLabel(viewportWidth);
  const animDuration = prefs.reduceMotion ? 0.05 : 0.22;
  const dimOpacity = Math.max(0, Math.min(0.62, (100 - prefs.brightness) / 115));

  const iconFrameClass =
    prefs.iconStyle === 'glass'
      ? 'ring-1 ring-white/25 shadow-xl'
      : 'shadow-lg';

  const appTitle =
    activeApp.kind === 'home'
      ? 'NexoraOS V.2'
      : activeApp.kind === 'store'
      ? 'App Store'
      : activeApp.kind === 'messages'
      ? 'Nachrichten'
      : activeApp.kind === 'clock'
      ? 'Uhr'
      : activeApp.kind === 'calendar'
      ? 'Kalender'
      : activeApp.kind === 'calculator'
      ? 'Rechner'
      : activeApp.kind === 'notes'
      ? 'Notizen'
      : activeApp.kind === 'weather'
      ? 'Wetter'
      : activeApp.kind === 'music'
      ? 'Musik'
      : activeApp.kind === 'photos'
      ? 'Kamera & Fotos'
      : activeApp.kind === 'files'
      ? 'Dateien'
      : activeApp.kind === 'settings'
      ? 'Einstellungen'
      : activeApp.name;

  return (
    <div className="h-screen w-screen overflow-hidden relative select-none bg-slate-950 text-white flex flex-col">
      <img
        src={user.wallpaper}
        alt="NexoraOS V.2 Hintergrund"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover transition-all duration-700"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-black/15 to-black/50 pointer-events-none" />

      {/* Display Brightness Overlay */}
      <div
        className="fixed inset-0 bg-black pointer-events-none z-[80] transition-opacity duration-150"
        style={{ opacity: dimOpacity }}
      />

      {/* Status Bar & Dynamic Bar */}
      <header className="relative z-40 h-11 px-4 sm:px-6 flex items-center justify-between text-xs font-medium text-white shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-mono-num font-semibold">{statusTimeStr}</span>
          {clockState.mode === 'custom' && (
            <span className="px-1.5 py-0.5 rounded-md bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[10px] font-mono-num font-semibold">
              {clockState.speed === 0 ? 'Pause' : `${clockState.speed}×`}
            </span>
          )}
          <span className="hidden sm:inline text-white/75">· NexoraOS V.2</span>
        </div>

        {prefs.showDynamicIsland ? (
          <button
            type="button"
            onClick={() =>
              nowPlaying.isPlaying
                ? openBuiltInApp({ kind: 'music' })
                : setControlCenterOpen((v) => !v)
            }
            className="h-7 px-3.5 rounded-full bg-black/85 hover:bg-black backdrop-blur-md border border-white/15 flex items-center gap-2 shadow-sm cursor-pointer transition-all"
            title={nowPlaying.isPlaying ? 'Zur Musik-App' : 'Kontrollzentrum öffnen'}
          >
            {nowPlaying.isPlaying ? (
              <>
                <Disc3 className="w-3.5 h-3.5 text-rose-400 animate-spin" />
                <span className="text-[11px] font-display font-semibold tracking-tight text-white/95 truncate max-w-[140px]">
                  {nowPlaying.title}
                </span>
              </>
            ) : totalUnreadCount > 0 ? (
              <>
                <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-[11px] font-display font-semibold tracking-tight text-white/95 truncate max-w-[150px]">
                  {totalUnreadCount} ungelesen
                </span>
              </>
            ) : (
              <span className="text-[11px] font-display font-semibold tracking-tight text-white/95 truncate max-w-[140px]">
                {appTitle}
              </span>
            )}
          </button>
        ) : (
          <span className="text-[11px] font-display font-semibold tracking-tight text-white/90 truncate max-w-[140px]">
            {appTitle}
          </span>
        )}

        <button
          type="button"
          onClick={() => setControlCenterOpen((v) => !v)}
          className="flex items-center gap-2 text-white/95 px-2.5 py-1 rounded-full hover:bg-white/15 transition-colors cursor-pointer"
          title="Kontrollzentrum öffnen"
        >
          {prefs.doNotDisturb && <MoonStar className="w-3.5 h-3.5 text-violet-300" />}
          {prefs.airplaneMode ? (
            <Plane className="w-3.5 h-3.5 text-amber-300" />
          ) : (
            <>
              <Signal className="w-3.5 h-3.5" />
              <Wifi className="w-3.5 h-3.5" />
            </>
          )}
          <BatteryFull className="w-4 h-4" />
        </button>
      </header>

      {/* Live Incoming Message Notification Banner */}
      <AnimatePresence>
        {activeBanner && (
          <motion.div
            key={activeBanner.id}
            initial={{ opacity: 0, y: -32, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="fixed top-13 inset-x-0 z-50 flex justify-center px-3 pointer-events-none"
          >
            <div className="pointer-events-auto w-full max-w-md rounded-3xl bg-slate-900/90 backdrop-blur-2xl border border-white/20 shadow-2xl p-3.5 flex items-center gap-3 text-white">
              <button
                type="button"
                onClick={() => {
                  const pid = activeBanner.partnerId;
                  setActiveBanner(null);
                  handleThreadOpened(pid);
                  openBuiltInApp({ kind: 'messages', partnerId: pid });
                }}
                className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
              >
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white font-display font-bold flex items-center justify-center shrink-0">
                  {activeBanner.senderUsername.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-white truncate">
                      {activeBanner.senderUsername}
                    </span>
                    <span className="text-[10px] text-emerald-300 font-semibold shrink-0">
                      Nachrichten · Jetzt
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 truncate mt-0.5">{activeBanner.preview}</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveBanner(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer shrink-0"
                title="Ausblenden"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Control Center Popover */}
      <AnimatePresence>
        {controlCenterOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setControlCenterOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.97 }}
              transition={{ duration: 0.16 }}
              className="fixed top-12 right-3 sm:right-6 z-50 w-80 rounded-3xl bg-slate-900/90 backdrop-blur-2xl border border-white/20 p-4 shadow-2xl text-white space-y-4"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-display font-semibold text-white/80 flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Kontrollzentrum V.2
                </span>
                <button
                  type="button"
                  onClick={() => openBuiltInApp({ kind: 'settings' })}
                  className="text-[11px] font-semibold text-sky-300 hover:text-sky-200 cursor-pointer"
                >
                  Alle Einstellungen →
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => quickPatchPreference({ airplaneMode: !prefs.airplaneMode })}
                  className={`h-12 px-3 rounded-2xl border flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    prefs.airplaneMode
                      ? 'bg-amber-500 border-amber-400 text-slate-950'
                      : 'bg-white/10 border-white/15 hover:bg-white/15 text-white'
                  }`}
                >
                  <Plane className="w-4 h-4 shrink-0" />
                  <span>Flugmodus</span>
                </button>

                <button
                  type="button"
                  onClick={() => quickPatchPreference({ doNotDisturb: !prefs.doNotDisturb })}
                  className={`h-12 px-3 rounded-2xl border flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    prefs.doNotDisturb
                      ? 'bg-violet-500 border-violet-400 text-white'
                      : 'bg-white/10 border-white/15 hover:bg-white/15 text-white'
                  }`}
                >
                  <MoonStar className="w-4 h-4 shrink-0" />
                  <span>Nicht stören</span>
                </button>

                <button
                  type="button"
                  onClick={quickToggleTheme}
                  className="h-12 px-3 rounded-2xl border bg-white/10 border-white/15 hover:bg-white/15 flex items-center gap-2.5 text-xs font-semibold cursor-pointer"
                >
                  {user.themeMode === 'dark' ? (
                    <Moon className="w-4 h-4 text-sky-300 shrink-0" />
                  ) : (
                    <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                  )}
                  <span>{user.themeMode === 'dark' ? 'Dunkelmodus' : 'Hellmodus'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => quickPatchPreference({ soundEffects: !prefs.soundEffects })}
                  className={`h-12 px-3 rounded-2xl border flex items-center gap-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    prefs.soundEffects
                      ? `${ACCENT_BG_CLASSES[prefs.accentColor]} border-white/25 text-white`
                      : 'bg-white/10 border-white/15 hover:bg-white/15 text-white/75'
                  }`}
                >
                  {prefs.soundEffects ? (
                    <Volume2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <VolumeX className="w-4 h-4 shrink-0" />
                  )}
                  <span>System-Töne</span>
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-white/10 border border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 text-white/85">
                    <Sun className="w-3.5 h-3.5" />
                    Helligkeit
                  </span>
                  <span className="font-mono-num font-semibold">{prefs.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={35}
                  max={100}
                  value={prefs.brightness}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    void quickPatchPreference({ brightness: val });
                  }}
                  className="w-full accent-sky-400 cursor-pointer"
                />
              </div>

              <div className="p-3 rounded-2xl bg-white/10 border border-white/10 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 text-white/85">
                  <ClockBadgeIcon className="w-3.5 h-3.5 text-amber-300" />
                  <span>Globale System-Uhr</span>
                </div>
                <span className="font-mono-num font-semibold text-white">
                  {clockState.mode === 'custom'
                    ? `${clockState.speed === 0 ? 'Pausiert' : `${clockState.speed}×`}`
                    : 'Echtzeit 1×'}
                </span>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Viewport */}
      <div className="relative z-20 flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeApp.kind === 'home' ? (
            <motion.div
              key="home-screen"
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.03 }}
              transition={{ duration: animDuration, ease: [0.16, 1, 0.3, 1] }}
              className="h-full w-full flex flex-col justify-between overflow-y-auto px-4 sm:px-8 lg:px-12 pt-4 pb-6"
            >
              <div className="max-w-6xl w-full mx-auto space-y-8">
                {/* V.2 Adaptive Widgets Strip */}
                {prefs.showWidgets && (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <button
                      type="button"
                      onClick={() => openBuiltInApp({ kind: 'clock' })}
                      className="text-left rounded-3xl bg-white/15 hover:bg-white/20 backdrop-blur-2xl border border-white/25 p-5 shadow-xl flex flex-col justify-between transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white/85 capitalize truncate">
                          {dateStr}
                        </span>
                        {clockState.mode === 'custom' && (
                          <span className="px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-[10px] font-semibold shrink-0">
                            {clockState.speed === 0 ? 'Pause' : `${clockState.speed}×`}
                          </span>
                        )}
                      </div>
                      <div className="text-4xl font-display font-bold tracking-tight font-mono-num mt-1">
                        {timeStr}
                      </div>
                      <div className="mt-3 text-xs text-white/80 flex items-center justify-between">
                        <span>
                          Hallo <span className="font-semibold text-white">{user.username}</span>
                        </span>
                        <span className={`${ACCENT_RING_CLASSES[prefs.accentColor]} font-medium`}>
                          Uhr →
                        </span>
                      </div>
                    </button>

                    {/* Weather & Live Music Widget */}
                    <div className="rounded-3xl bg-white/15 backdrop-blur-2xl border border-white/25 p-5 shadow-xl flex flex-col justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => openBuiltInApp({ kind: 'weather' })}
                        className="flex items-center justify-between text-left hover:opacity-90 cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5">
                          <CloudSun className="w-7 h-7 text-amber-300" />
                          <div>
                            <div className="text-xs text-white/75">Berlin · Wetter</div>
                            <div className="text-sm font-semibold">
                              {hour < 6 || hour >= 20 ? 'Klare Nacht' : 'Heiter'}
                            </div>
                          </div>
                        </div>
                        <span className="text-3xl font-display font-bold font-mono-num">
                          {widgetTemp}°
                        </span>
                      </button>

                      <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openBuiltInApp({ kind: 'music' })}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                        >
                          <Disc3
                            className={`w-6 h-6 text-rose-300 shrink-0 ${
                              nowPlaying.isPlaying ? 'animate-spin' : ''
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{nowPlaying.title}</div>
                            <div className="text-[11px] text-white/70 truncate">
                              {nowPlaying.artist}
                            </div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={handleToggleMusicPlay}
                          className="w-9 h-9 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center shrink-0 cursor-pointer"
                          title={nowPlaying.isPlaying ? 'Musik pausieren' : 'Musik abspielen'}
                        >
                          {nowPlaying.isPlaying ? (
                            <Pause className="w-4 h-4 fill-current" />
                          ) : (
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Phone Number & Unread Messages Widget */}
                    <div className="rounded-3xl bg-white/15 backdrop-blur-2xl border border-white/25 p-5 shadow-xl flex flex-col justify-between md:col-span-2 lg:col-span-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-white/85 flex items-center gap-1.5">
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
                      <div className="text-3xl font-mono-num font-bold tracking-wider mt-2">
                        {formatPhoneNumber(user.phoneNumber)}
                      </div>
                      <button
                        type="button"
                        onClick={() => openBuiltInApp({ kind: 'messages' })}
                        className={`mt-3 text-left text-xs ${ACCENT_RING_CLASSES[prefs.accentColor]} hover:text-white font-medium transition-colors flex items-center justify-between cursor-pointer`}
                      >
                        <span>Nachrichten öffnen →</span>
                        {totalUnreadCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white font-mono-num text-[11px] font-bold">
                            {totalUnreadCount} neu
                          </span>
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {/* Home Screen Icon Grid (11 Built-In Standard Apps + Installed Store Apps) */}
                <div className="grid grid-cols-4 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8 gap-x-4 gap-y-6">
                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'store' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <AppStoreIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      App Store
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'messages' })}
                    className="group relative flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`relative w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150`}
                    >
                      <MessagesIcon className="w-full h-full rounded-[22%]" />
                      {totalUnreadCount > 0 && (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-500 text-white text-[11px] font-bold font-mono-num flex items-center justify-center shadow-md ring-2 ring-black/25">
                          {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Nachrichten
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'weather' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <WeatherIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Wetter
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'music' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <MusicIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Musik
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'photos' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <PhotosIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Fotos
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'clock' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <ClockIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Uhr
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'calendar' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <CalendarIcon
                        dayNumber={dayNumber}
                        weekdayShort={weekdayShort}
                        className="w-full h-full"
                      />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Kalender
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'calculator' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <CalculatorIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Rechner
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'notes' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <NotesIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Notizen
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'files' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <FilesIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Dateien
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'settings' })}
                    className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                  >
                    <div
                      className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden`}
                    >
                      <SettingsIcon className="w-full h-full" />
                    </div>
                    <span className="text-xs font-medium text-white drop-shadow-sm truncate max-w-full">
                      Einstellungen
                    </span>
                  </button>

                  {installedApps.map((app) => (
                    <button
                      key={app.id}
                      type="button"
                      onClick={() => handleOpenCustomApp(app.id)}
                      className="group flex flex-col items-center gap-2 focus:outline-none cursor-pointer"
                    >
                      <div
                        className={`w-15 h-15 sm:w-16 sm:h-16 rounded-[22%] ${iconFrameClass} group-hover:scale-105 group-active:scale-95 transition-transform duration-150 overflow-hidden bg-white/10`}
                      >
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

              {/* Adaptive Apple Dock V.2 */}
              <div className="mt-8 flex justify-center shrink-0">
                <div className="px-4 py-3 rounded-[28px] bg-white/20 backdrop-blur-2xl border border-white/25 shadow-2xl flex items-center gap-3.5 sm:gap-5">
                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'store' })}
                    title="App Store"
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <AppStoreIcon className="w-full h-full" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'messages' })}
                    title="Nachrichten"
                    className="relative w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <MessagesIcon className="w-full h-full rounded-[22%]" />
                    {totalUnreadCount > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold font-mono-num flex items-center justify-center shadow-md ring-2 ring-black/25">
                        {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'music' })}
                    title="Musik"
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <MusicIcon className="w-full h-full" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'photos' })}
                    title="Fotos"
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
                  >
                    <PhotosIcon className="w-full h-full" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openBuiltInApp({ kind: 'settings' })}
                    title="Einstellungen"
                    className="w-12 h-12 sm:w-14 sm:h-14 rounded-[22%] hover:scale-110 active:scale-95 transition-transform duration-150 shadow-md cursor-pointer"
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
              transition={{ duration: animDuration, ease: [0.16, 1, 0.3, 1] }}
              className={`h-full w-full relative overflow-hidden ${
                activeApp.kind === 'custom' && activeApp.miniMode
                  ? 'bg-black/45 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 pb-16'
                  : 'bg-white dark:bg-slate-950 rounded-t-3xl sm:rounded-none shadow-2xl'
              }`}
            >
              {activeApp.kind === 'store' && (
                <AppStoreApp
                  storeApps={storeApps}
                  onRefreshStore={refreshStore}
                  onRefreshInstalled={refreshInstalled}
                  onOpenApp={handleOpenCustomApp}
                />
              )}

              {activeApp.kind === 'messages' && (
                <MessagesApp
                  user={user}
                  airplaneMode={prefs.airplaneMode}
                  initialPartnerId={activeApp.partnerId}
                  unreadByPartner={unreadByPartner}
                  onThreadOpened={handleThreadOpened}
                  onMessageSent={handleMessageSent}
                />
              )}

              {activeApp.kind === 'weather' && <WeatherApp virtualNow={virtualNow} />}

              {activeApp.kind === 'music' && (
                <MusicApp
                  nowPlaying={nowPlaying}
                  volume={musicVolume}
                  onSelectTrack={handleSelectMusicTrack}
                  onTogglePlay={handleToggleMusicPlay}
                  onNextTrack={() => handleStepMusicTrack(1)}
                  onPrevTrack={() => handleStepMusicTrack(-1)}
                  onVolumeChange={setMusicVolume}
                />
              )}

              {activeApp.kind === 'photos' && (
                <PhotosApp user={user} virtualNow={virtualNow} onUserUpdated={setUser} />
              )}

              {activeApp.kind === 'clock' && (
                <ClockApp
                  virtualNow={virtualNow}
                  clockState={clockState}
                  use24Hour={prefs.use24Hour}
                  soundEnabled={prefs.soundEffects}
                />
              )}

              {activeApp.kind === 'calendar' && (
                <CalendarApp userId={user.id} virtualNow={virtualNow} />
              )}

              {activeApp.kind === 'calculator' && <CalculatorApp />}

              {activeApp.kind === 'notes' && (
                <NotesApp userId={user.id} virtualNow={virtualNow} />
              )}

              {activeApp.kind === 'files' && (
                <FilesApp
                  user={user}
                  installedApps={installedApps}
                  onOpenCustomApp={handleOpenCustomApp}
                  onNavigateBuiltIn={(kind) => openBuiltInApp({ kind })}
                />
              )}

              {activeApp.kind === 'settings' && (
                <SettingsApp
                  user={user}
                  isAdmin={isAdmin}
                  installedApps={installedApps}
                  storeApps={storeApps}
                  deviceModeLabel={deviceModeLabel}
                  virtualNow={virtualNow}
                  clockState={clockState}
                  clockSchemaOutdated={clockSchemaOutdated}
                  onUserUpdated={setUser}
                  onAdminChanged={setIsAdmin}
                  onClockUpdated={(nextClock) => {
                    setClockState(nextClock);
                    setClockSchemaOutdated(false);
                  }}
                  onRefreshStore={refreshStore}
                  onRefreshInstalled={refreshInstalled}
                  onResetComplete={(resetUser) => {
                    setUser(resetUser);
                    setActiveApp({ kind: 'home' });
                  }}
                  onLogout={handleLogout}
                />
              )}

              {activeApp.kind === 'custom' && (
                <div
                  className={
                    activeApp.miniMode
                      ? 'w-full max-w-[390px] h-[min(740px,calc(100vh-8.5rem))] rounded-[34px] border border-white/25 shadow-2xl overflow-hidden flex flex-col bg-zinc-950'
                      : 'h-full w-full flex flex-col bg-white dark:bg-slate-950 pb-14'
                  }
                >
                  <div
                    className={`h-12 px-3.5 border-b flex items-center justify-between shrink-0 ${
                      activeApp.miniMode
                        ? 'bg-zinc-900/95 border-white/10 text-white'
                        : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openBuiltInApp({ kind: 'home' })}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1 cursor-pointer ${
                        activeApp.miniMode
                          ? 'hover:bg-white/10 text-white/90'
                          : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                      }`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>Home</span>
                    </button>

                    <div className="flex items-center gap-1.5 min-w-0 px-2">
                      <span className="text-sm font-display font-semibold truncate">
                        {activeApp.name}
                      </span>
                      {activeApp.miniMode && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-white/75 font-medium shrink-0">
                          Mini-App
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setActiveApp((prev) =>
                            prev.kind === 'custom'
                              ? { ...prev, miniMode: !prev.miniMode }
                              : prev
                          )
                        }
                        className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                          activeApp.miniMode
                            ? 'hover:bg-white/10 text-white/85'
                            : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                        title={
                          activeApp.miniMode
                            ? 'Als Vollbild anzeigen'
                            : 'Als Mini-App-Fenster anzeigen'
                        }
                      >
                        {activeApp.miniMode ? (
                          <Maximize2 className="w-3.5 h-3.5" />
                        ) : (
                          <Minimize2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openBuiltInApp({ kind: 'home' })}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer ${
                          activeApp.miniMode
                            ? 'hover:bg-white/10 text-white/85'
                            : 'hover:bg-slate-200/70 dark:hover:bg-slate-800'
                        }`}
                        title="App schließen"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <iframe
                    title={activeApp.name}
                    sandbox="allow-scripts allow-forms allow-modals"
                    srcDoc={activeApp.htmlContent}
                    className="flex-1 w-full border-0 bg-black"
                  />
                </div>
              )}

              {/* Bottom Apple Home Indicator */}
              <div className="fixed bottom-0 inset-x-0 z-50 h-14 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-center px-6">
                <button
                  type="button"
                  onClick={() => openBuiltInApp({ kind: 'home' })}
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
