import React, { useEffect, useState } from 'react';
import {
  BatteryCharging,
  Bell,
  Check,
  Clock,
  Cloud,
  Copy,
  Database,
  FileCode2,
  Gauge,
  HardDrive,
  ImagePlus,
  Info,
  Layers,
  LayoutGrid,
  LogOut,
  Moon,
  MoonStar,
  Palette,
  Plane,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Type,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  compressImageFile,
  formatPhoneNumber,
  readFileAsText,
} from '../lib/api';
import {
  adminSetSystemClock,
  createStoreApp,
  deleteStoreAppById,
  getMigrationV2Sql,
  getMigrationV3Sql,
  loginAsAdmin,
  logoutAdmin,
  resetDeviceAccount,
  uninstallAppById,
  updateDevicePreferences,
  updateUserSettings,
} from '../lib/nexoraSupabase';
import {
  AccentColorId,
  BUILTIN_WALLPAPERS,
  DEFAULT_USER_PREFERENCES,
  FontScaleId,
  InstalledApp,
  NexoraUser,
  StoreApp,
  SystemClockState,
  UserPreferences,
} from '../types';
import { SafeAppIcon } from './SystemIcons';

interface SettingsAppProps {
  user: NexoraUser;
  isAdmin: boolean;
  installedApps: InstalledApp[];
  storeApps: StoreApp[];
  deviceModeLabel: string;
  virtualNow: Date;
  clockState: SystemClockState;
  clockSchemaOutdated: boolean;
  onUserUpdated: (user: NexoraUser) => void;
  onAdminChanged: (isAdmin: boolean) => void;
  onClockUpdated: (clock: SystemClockState) => void;
  onRefreshStore: () => Promise<void>;
  onRefreshInstalled: () => Promise<void>;
  onResetComplete: (user: NexoraUser) => void;
  onLogout: () => Promise<void>;
}

const ACCENT_OPTIONS: Array<{ id: AccentColorId; label: string; dotClass: string }> = [
  { id: 'sky', label: 'Saphir', dotClass: 'bg-sky-500' },
  { id: 'emerald', label: 'Smaragd', dotClass: 'bg-emerald-500' },
  { id: 'violet', label: 'Violett', dotClass: 'bg-violet-500' },
  { id: 'amber', label: 'Bernstein', dotClass: 'bg-amber-500' },
  { id: 'rose', label: 'Koralle', dotClass: 'bg-rose-500' },
];

const SPEED_PRESETS = [
  { label: 'Pause (0x)', value: 0 },
  { label: '0.5x', value: 0.5 },
  { label: '1x Echt', value: 1 },
  { label: '2x', value: 2 },
  { label: '10x', value: 10 },
  { label: '60x (1m/s)', value: 60 },
  { label: '600x', value: 600 },
  { label: '3600x (1h/s)', value: 3600 },
];

function formatDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTimeInput(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

export function SettingsApp({
  user,
  isAdmin,
  installedApps,
  storeApps,
  deviceModeLabel,
  virtualNow,
  clockState,
  clockSchemaOutdated,
  onUserUpdated,
  onAdminChanged,
  onClockUpdated,
  onRefreshStore,
  onRefreshInstalled,
  onResetComplete,
  onLogout,
}: SettingsAppProps) {
  const prefs: UserPreferences = {
    ...DEFAULT_USER_PREFERENCES,
    ...(user.preferences || {}),
  };

  const [copied, setCopied] = useState(false);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

  // Admin Global Clock Editor
  const [clockDate, setClockDate] = useState(() => formatDateInput(virtualNow));
  const [clockTime, setClockTime] = useState(() => formatTimeInput(virtualNow));
  const [clockSpeed, setClockSpeed] = useState<number>(clockState.speed);
  const [clockSaving, setClockSaving] = useState(false);
  const [clockMessage, setClockMessage] = useState('');
  const [clockError, setClockError] = useState('');
  const [copiedSql, setCopiedSql] = useState(false);

  useEffect(() => {
    setClockSpeed(clockState.speed);
  }, [clockState.speed]);

  const [showNewAppForm, setShowNewAppForm] = useState(false);
  const [appName, setAppName] = useState('');
  const [appDesc, setAppDesc] = useState('');
  const [htmlFileName, setHtmlFileName] = useState('');
  const [htmlContent, setHtmlContent] = useState('');
  const [iconData, setIconData] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccess, setUploadSuccess] = useState('');
  const [uploading, setUploading] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [prefError, setPrefError] = useState('');

  const [copiedV3Sql, setCopiedV3Sql] = useState(false);

  function copyPhone() {
    navigator.clipboard?.writeText(user.phoneNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  function copyMigrationSql() {
    navigator.clipboard?.writeText(getMigrationV2Sql());
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2200);
  }

  function copyMigrationV3Sql() {
    navigator.clipboard?.writeText(getMigrationV3Sql());
    setCopiedV3Sql(true);
    setTimeout(() => setCopiedV3Sql(false), 2200);
  }

  async function updatePrefs(patch: { wallpaper?: string; themeMode?: 'light' | 'dark' }) {
    setPrefError('');
    try {
      const updatedUser = await updateDevicePreferences(patch);
      onUserUpdated(updatedUser);
    } catch (err) {
      setPrefError(
        err instanceof Error ? err.message : 'Einstellung konnte nicht gespeichert werden.'
      );
    }
  }

  async function updateExtraSettings(patch: Partial<UserPreferences>) {
    setPrefError('');
    // Optimistically reflect immediately on the device
    onUserUpdated({
      ...user,
      preferences: { ...prefs, ...patch },
    });
    try {
      const updatedUser = await updateUserSettings(patch);
      onUserUpdated(updatedUser);
    } catch {
      // If user hasn't run migration_v2.sql yet, keep local state cleanly without crashing
    }
  }

  async function handleCustomWallpaper(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPrefError('');
    try {
      const dataUrl = await compressImageFile(file, 1280, 0.84);
      if (dataUrl.length > 2_000_000) {
        setPrefError('Das Bild ist zu groß. Bitte ein kleineres Bild auswählen.');
        return;
      }
      await updatePrefs({ wallpaper: dataUrl });
    } catch (err) {
      setPrefError(
        err instanceof Error ? err.message : 'Hintergrund konnte nicht geladen werden.'
      );
    }
  }

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setAdminError('');
    setAdminLoading(true);
    try {
      await loginAsAdmin(adminPasscode);
      setAdminPasscode('');
      setClockDate(formatDateInput(virtualNow));
      setClockTime(formatTimeInput(virtualNow));
      onAdminChanged(true);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setAdminLoading(false);
    }
  }

  async function handleAdminLogout() {
    try {
      await logoutAdmin();
    } finally {
      onAdminChanged(false);
      setShowNewAppForm(false);
    }
  }

  async function handleSaveGlobalClock(e: React.FormEvent) {
    e.preventDefault();
    setClockError('');
    setClockMessage('');
    const parsed = new Date(`${clockDate}T${clockTime || '00:00:00'}`);
    if (Number.isNaN(parsed.getTime())) {
      setClockError('Bitte gültiges Datum und Uhrzeit eingeben.');
      return;
    }
    setClockSaving(true);
    try {
      const next = await adminSetSystemClock({
        mode: 'custom',
        virtualMs: parsed.getTime(),
        speed: clockSpeed,
      });
      onClockUpdated(next);
      setClockMessage('Globale Systemzeit & Geschwindigkeit für ALLE Geräte aktualisiert!');
    } catch (err) {
      setClockError(
        err instanceof Error
          ? err.message
          : 'Bitte zuerst das neue SQL-Skript in Supabase ausführen.'
      );
    } finally {
      setClockSaving(false);
    }
  }

  async function handleResetGlobalClock() {
    setClockError('');
    setClockMessage('');
    setClockSaving(true);
    try {
      const nowMs = Date.now();
      const next = await adminSetSystemClock({
        mode: 'realtime',
        virtualMs: nowMs,
        speed: 1,
      });
      onClockUpdated(next);
      const d = new Date(nowMs);
      setClockDate(formatDateInput(d));
      setClockTime(formatTimeInput(d));
      setClockSpeed(1);
      setClockMessage('Systemzeit auf allen Geräten auf Echtzeit (1x) zurückgesetzt.');
    } catch (err) {
      setClockError(
        err instanceof Error
          ? err.message
          : 'Bitte zuerst das neue SQL-Skript in Supabase ausführen.'
      );
    } finally {
      setClockSaving(false);
    }
  }

  async function handleHtmlFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    if (!/\.(html|htm)$/i.test(file.name)) {
      setUploadError('Nur HTML-Dateien (.html / .htm) sind erlaubt.');
      return;
    }
    try {
      const text = await readFileAsText(file);
      if (text.length > 2_200_000) {
        setUploadError('HTML-Datei darf maximal 2,2 MB groß sein.');
        return;
      }
      setHtmlFileName(file.name);
      setHtmlContent(text);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'HTML-Datei nicht lesbar.');
    }
  }

  async function handleAppIconChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError('');
    try {
      const dataUrl = await compressImageFile(file, 256, 0.88);
      if (dataUrl.length > 1_200_000) {
        setUploadError('App-Bild ist zu groß.');
        return;
      }
      setIconData(dataUrl);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'App-Bild konnte nicht geladen werden.'
      );
    }
  }

  async function handleUploadApp(e: React.FormEvent) {
    e.preventDefault();
    setUploadError('');
    setUploadSuccess('');

    if (!htmlFileName || !htmlContent) {
      setUploadError('Bitte zuerst eine HTML-Datei einlegen.');
      return;
    }
    if (!iconData) {
      setUploadError('Bitte ein Bild für die App auswählen.');
      return;
    }

    setUploading(true);
    try {
      await createStoreApp({
        name: appName,
        description: appDesc,
        iconData,
        htmlContent,
        fileName: htmlFileName,
      });
      await onRefreshStore();
      setAppName('');
      setAppDesc('');
      setHtmlFileName('');
      setHtmlContent('');
      setIconData('');
      setShowNewAppForm(false);
      setUploadSuccess('App wurde erfolgreich in den Supabase App Store hochgeladen.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload fehlgeschlagen.');
    } finally {
      setUploading(false);
    }
  }

  async function handleDeleteStoreApp(appId: string) {
    setUploadError('');
    try {
      await deleteStoreAppById(appId);
      await Promise.all([onRefreshStore(), onRefreshInstalled()]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'App konnte nicht gelöscht werden.');
    }
  }

  async function handleUninstallUserApp(appId: string) {
    try {
      await uninstallAppById(appId);
      await Promise.all([onRefreshStore(), onRefreshInstalled()]);
    } catch (err) {
      setPrefError(err instanceof Error ? err.message : 'App konnte nicht entfernt werden.');
    }
  }

  async function handleResetDevice() {
    setResetting(true);
    try {
      const updatedUser = await resetDeviceAccount();
      await Promise.all([onRefreshStore(), onRefreshInstalled()]);
      onResetComplete(updatedUser);
    } finally {
      setResetting(false);
    }
  }

  const liveDateTimeLabel = virtualNow.toLocaleString('de-DE', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: !prefs.use24Hour,
  });

  const usedStorageMb = 148 + installedApps.length * 14;
  const maxStorageMb = 2048;

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* System-Info Header */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20 shrink-0">
                <Smartphone className="w-8 h-8" />
              </div>
              <div>
                <h1 className="text-3xl sm:text-4xl font-display font-extrabold tracking-tight">
                  NexoraOS V.2
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  System-Einstellungen & Geräteinformationen
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <Info className="w-4 h-4 text-sky-500" />
              <span>{deviceModeLabel}</span>
            </div>
          </div>

          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Systemversion</div>
              <div className="text-base font-semibold mt-0.5">NexoraOS V.2 (2.0)</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Benutzername</div>
              <div className="text-base font-semibold mt-0.5 truncate">{user.username}</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">NexoraOS Nummer</div>
                <div className="text-base font-mono-num font-bold mt-0.5">
                  {formatPhoneNumber(user.phoneNumber)}
                </div>
              </div>
              <button
                type="button"
                onClick={copyPhone}
                className="h-9 px-3 rounded-xl bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-xs font-medium flex items-center gap-1 cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copied ? 'Kopiert' : 'Kopieren'}</span>
              </button>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Installierte Apps</div>
              <div className="text-base font-semibold mt-0.5 font-mono-num">
                {installedApps.length} Store-Apps + 11 System-Apps
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Cloud-Server</div>
              <div className="text-base font-semibold mt-0.5 flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-emerald-500" />
                <span>Supabase Cloud (Kostenlos)</span>
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Systemzeit-Status</div>
              <div className="text-base font-semibold mt-0.5 font-mono-num">
                {clockState.mode === 'custom'
                  ? `Admin-Zeit (${clockState.speed}x)`
                  : 'Echtzeit (1x)'}
              </div>
            </div>
          </div>
        </section>

        {/* Datum & Uhrzeit (+ Admin Globale Zeitsteuerung) */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-display font-bold">Datum & Uhrzeit</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  Aktuell: {liveDateTimeLabel} · Tempo: {clockState.speed}x
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-sm font-semibold">24-Stunden-Format</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Zeigt 14:30 statt 2:30 PM
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.use24Hour}
                onChange={(e) => updateExtraSettings({ use24Hour: e.target.checked })}
                className="w-5 h-5 accent-sky-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-sm font-semibold">Sekunden anzeigen</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Live-Sekunden im Home-Widget
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.showSeconds}
                onChange={(e) => updateExtraSettings({ showSeconds: e.target.checked })}
                className="w-5 h-5 accent-sky-500 cursor-pointer"
              />
            </label>
          </div>

          {isAdmin && (
            <form
              onSubmit={handleSaveGlobalClock}
              className="rounded-2xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/60 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h3 className="text-sm font-display font-bold">
                    Admin: Globale Zeit & Geschwindigkeit (ALLE Geräte)
                  </h3>
                </div>
                <span className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                  Wirkt sofort geräteübergreifend
                </span>
              </div>

              {clockSchemaOutdated && (
                <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-200">
                  <span className="flex items-center gap-1.5">
                    <Database className="w-4 h-4 shrink-0" />
                    Führe einmalig die SQL-Migration v2 in Supabase aus, damit alle Geräte synchronisieren.
                  </span>
                  <button
                    type="button"
                    onClick={copyMigrationSql}
                    className="h-8 px-3 rounded-lg bg-amber-500 text-slate-950 font-semibold shrink-0 cursor-pointer"
                  >
                    {copiedSql ? 'SQL kopiert!' : 'SQL-Migration kopieren'}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Systemdatum</label>
                  <input
                    type="date"
                    required
                    value={clockDate}
                    onChange={(e) => setClockDate(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">Systemzeit</label>
                  <input
                    type="time"
                    step="1"
                    required
                    value={clockTime}
                    onChange={(e) => setClockTime(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    Geschwindigkeit (0 – 86400x)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={86400}
                    step="0.5"
                    value={clockSpeed}
                    onChange={(e) => setClockSpeed(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full h-10 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-mono-num"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {SPEED_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setClockSpeed(preset.value)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      clockSpeed === preset.value
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {clockError && <p className="text-xs text-rose-500">{clockError}</p>}
              {clockMessage && (
                <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  {clockMessage}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={clockSaving}
                  className="h-10 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {clockSaving ? 'Speichere...' : 'Für ALLE Geräte übernehmen'}
                </button>
                <button
                  type="button"
                  disabled={clockSaving}
                  onClick={handleResetGlobalClock}
                  className="h-10 px-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Auf Echtzeit zurücksetzen
                </button>
              </div>
            </form>
          )}
        </section>

        {/* Anzeige, Helligkeit, Akzentfarbe & Schriftgröße */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-bold">Anzeige, Helligkeit & Hintergrund</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Passe Design, Bildschirmhelligkeit, Akzentfarbe und Hintergrundbild an.
              </p>
            </div>

            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800 self-start">
              <button
                type="button"
                onClick={() => updatePrefs({ themeMode: 'light' })}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  user.themeMode === 'light'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                <span>Hell</span>
              </button>
              <button
                type="button"
                onClick={() => updatePrefs({ themeMode: 'dark' })}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                  user.themeMode === 'dark'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>Dunkel</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  Bildschirmhelligkeit
                </span>
                <span className="font-mono-num">{prefs.brightness}%</span>
              </div>
              <input
                type="range"
                min={35}
                max={100}
                value={prefs.brightness}
                onChange={(e) => updateExtraSettings({ brightness: Number(e.target.value) })}
                className="w-full accent-sky-500 cursor-pointer"
              />
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-sky-500" />
                <span>Akzentfarbe</span>
              </div>
              <div className="flex items-center gap-2">
                {ACCENT_OPTIONS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    title={a.label}
                    onClick={() => updateExtraSettings({ accentColor: a.id })}
                    className={`w-7 h-7 rounded-full ${a.dotClass} cursor-pointer transition-transform ${
                      prefs.accentColor === a.id
                        ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white scale-110'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <Type className="w-3.5 h-3.5 text-indigo-500" />
                <span>Schriftgröße</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'sm', label: 'Klein' },
                  { id: 'md', label: 'Normal' },
                  { id: 'lg', label: 'Groß' },
                ] as Array<{ id: FontScaleId; label: string }>).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateExtraSettings({ fontScale: opt.id })}
                    className={`h-8 rounded-lg text-xs font-semibold cursor-pointer ${
                      prefs.fontScale === opt.id
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {BUILTIN_WALLPAPERS.map((wp) => {
              const active = user.wallpaper === wp.src;
              return (
                <button
                  key={wp.id}
                  type="button"
                  onClick={() => updatePrefs({ wallpaper: wp.src })}
                  className={`relative aspect-[3/4] rounded-2xl overflow-hidden border-2 transition-all cursor-pointer ${
                    active ? 'border-sky-500 ring-2 ring-sky-500/30' : 'border-transparent'
                  }`}
                >
                  <img
                    src={wp.src}
                    alt={wp.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/75 to-transparent text-xs font-medium text-white text-left">
                    {wp.name}
                  </div>
                </button>
              );
            })}
          </div>

          <label className="w-full h-11 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-sky-500 flex items-center justify-center gap-2 text-xs font-medium cursor-pointer transition-colors">
            <ImagePlus className="w-4 h-4" />
            <span>Eigenen Hintergrund vom Gerät wählen</span>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={handleCustomWallpaper}
              className="hidden"
            />
          </label>
          {prefError && <p className="text-xs text-rose-500">{prefError}</p>}
        </section>

        {/* Töne, Fokus, Verbindungen & Speicher */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-sm">
          <h2 className="text-lg font-display font-bold">Verbindungen, Fokus & Speicher</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Plane className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Flugmodus</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Deaktiviert das Senden von Nachrichten
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.airplaneMode}
                onChange={(e) => updateExtraSettings({ airplaneMode: e.target.checked })}
                className="w-5 h-5 accent-amber-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <MoonStar className="w-4 h-4 text-indigo-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Nicht stören</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Blendet Mitteilungs-Hinweise aus
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.doNotDisturb}
                onChange={(e) => updateExtraSettings({ doNotDisturb: e.target.checked })}
                className="w-5 h-5 accent-indigo-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Volume2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">System-Töne</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Klick- und Timer-Signaltöne
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.soundEffects}
                onChange={(e) => updateExtraSettings({ soundEffects: e.target.checked })}
                className="w-5 h-5 accent-emerald-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Sparkles className="w-4 h-4 text-sky-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Bewegung reduzieren</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Sanftere Übergänge ohne Zoom
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.reduceMotion}
                onChange={(e) => updateExtraSettings({ reduceMotion: e.target.checked })}
                className="w-5 h-5 accent-sky-500 cursor-pointer"
              />
            </label>
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="flex items-center gap-1.5">
                <HardDrive className="w-4 h-4 text-slate-500" />
                NexoraOS Speicher
              </span>
              <span className="font-mono-num text-slate-500 dark:text-slate-400">
                {usedStorageMb} MB von {maxStorageMb} MB belegt
              </span>
            </div>
            <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden flex">
              <div className="bg-sky-500 h-full" style={{ width: '7%' }} title="NexoraOS System" />
              <div
                className="bg-emerald-500 h-full"
                style={{ width: `${Math.min(40, installedApps.length * 2)}%` }}
                title="Installierte Apps"
              />
              <div className="bg-amber-400 h-full" style={{ width: '3%' }} title="24h Cache" />
            </div>
            <div className="flex flex-wrap gap-4 text-[11px] text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-sky-500" /> NexoraOS V.2
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500" /> Store-Apps ({installedApps.length})
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-400" /> Nachrichten (24h Auto-Löschung)
              </span>
            </div>
          </div>
        </section>

        {/* NexoraOS V.2 Mitteilungen, Widgets & Oberfläche */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-display font-bold">Mitteilungen, Home & V.2 Extras</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Steuere Live-Nachrichtenbanner, Dynamic Pill, Widgets und Energieoptionen.
              </p>
            </div>
            <button
              type="button"
              onClick={copyMigrationV3Sql}
              className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer self-start"
            >
              <Database className="w-3.5 h-3.5 text-sky-500" />
              <span>{copiedV3Sql ? 'V.2 SQL kopiert' : 'V.2 SQL für Supabase kopieren'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Bell className="w-4 h-4 text-rose-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Nachrichten-Banner</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Pop-up bei neuen Chat-Nachrichten anzeigen
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.messageNotifications}
                onChange={(e) => updateExtraSettings({ messageNotifications: e.target.checked })}
                className="w-5 h-5 accent-rose-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Volume2 className="w-4 h-4 text-sky-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Benachrichtigungston</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Signalton bei neuer Nachricht abspielen
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.notificationSound}
                onChange={(e) => updateExtraSettings({ notificationSound: e.target.checked })}
                className="w-5 h-5 accent-sky-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <LayoutGrid className="w-4 h-4 text-emerald-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Home-Widgets anzeigen</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Uhr, Wetter, Musik & Nummer auf dem Startbildschirm
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.showWidgets}
                onChange={(e) => updateExtraSettings({ showWidgets: e.target.checked })}
                className="w-5 h-5 accent-emerald-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <Layers className="w-4 h-4 text-violet-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Dynamic Bar oben</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Live-Aktivität für Musik, Zeit & Hinweise
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.showDynamicIsland}
                onChange={(e) => updateExtraSettings({ showDynamicIsland: e.target.checked })}
                className="w-5 h-5 accent-violet-500 cursor-pointer"
              />
            </label>

            <label className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3 cursor-pointer">
              <div className="flex items-center gap-3">
                <BatteryCharging className="w-4 h-4 text-amber-500 shrink-0" />
                <div>
                  <div className="text-sm font-semibold">Energiesparmodus</div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Reduziert Hintergrund-Abfragen leicht
                  </div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={prefs.batterySaver}
                onChange={(e) => updateExtraSettings({ batterySaver: e.target.checked })}
                className="w-5 h-5 accent-amber-500 cursor-pointer"
              />
            </label>

            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">App-Icon Rahmen</div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  Glas-Rahmen um Home-Icons
                </div>
              </div>
              <div className="flex gap-1.5">
                {(['glass', 'classic'] as const).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => updateExtraSettings({ iconStyle: style })}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      prefs.iconStyle === style
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                        : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {style === 'glass' ? 'Glas' : 'Pur'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Admin Panel */}
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-display font-bold">Als Admin anmelden</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isAdmin
                    ? 'Admin-Zugriff aktiv · HTML-Apps hochladen & globale Systemzeit für alle Geräte steuern'
                    : 'Melde dich als Admin an, um HTML-Apps hochzuladen und die globale Systemzeit zu steuern.'}
                </p>
              </div>
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={handleAdminLogout}
                className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                Admin beenden
              </button>
            )}
          </div>

          {!isAdmin ? (
            <form onSubmit={handleAdminLogin} className="flex flex-col sm:flex-row gap-3">
              <input
                type="password"
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder="Admin-Passwort eingeben"
                className="flex-1 h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
              <button
                type="submit"
                disabled={adminLoading || !adminPasscode}
                className="h-11 px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-semibold text-sm disabled:opacity-50 cursor-pointer"
              >
                {adminLoading ? 'Prüfe...' : 'Als Admin anmelden'}
              </button>
            </form>
          ) : (
            <div className="space-y-5 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewAppForm((v) => !v);
                    setUploadError('');
                    setUploadSuccess('');
                  }}
                  className="h-11 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-semibold text-sm flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Neue App</span>
                </button>

                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Nur HTML-Dateien (.html / .htm)
                </span>
              </div>

              {uploadSuccess && (
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                  {uploadSuccess}
                </div>
              )}

              {showNewAppForm && (
                <form
                  onSubmit={handleUploadApp}
                  className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 p-5 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium mb-1.5">App-Name</label>
                      <input
                        type="text"
                        required
                        maxLength={40}
                        value={appName}
                        onChange={(e) => setAppName(e.target.value)}
                        placeholder="z.B. Wetter Studio"
                        className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1.5">
                        HTML-Datei einlegen (.html)
                      </label>
                      <label className="w-full h-11 px-3.5 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-600 hover:border-sky-500 flex items-center gap-2 text-xs font-medium cursor-pointer truncate">
                        <FileCode2 className="w-4 h-4 text-sky-500 shrink-0" />
                        <span className="truncate">
                          {htmlFileName ? htmlFileName : 'HTML-Datei auswählen...'}
                        </span>
                        <input
                          type="file"
                          accept=".html,.htm,text/html"
                          onChange={handleHtmlFileChange}
                          className="hidden"
                        />
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium mb-1.5">Beschreibung</label>
                    <textarea
                      required
                      maxLength={300}
                      rows={2}
                      value={appDesc}
                      onChange={(e) => setAppDesc(e.target.value)}
                      placeholder="Beschreibe kurz, was die App macht..."
                      className="w-full p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm resize-none"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <label className="flex-1 h-14 px-4 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-600 hover:border-sky-500 flex items-center gap-3 text-xs font-medium cursor-pointer">
                      <ImagePlus className="w-4 h-4 text-sky-500 shrink-0" />
                      <span>
                        {iconData ? 'App-Bild ändern' : 'Bild der App auswählen (PNG, JPG, WebP)'}
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAppIconChange}
                        className="hidden"
                      />
                    </label>

                    {iconData && (
                      <div className="flex items-center gap-2.5">
                        <img
                          src={iconData}
                          alt="App-Vorschau"
                          className="w-14 h-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700"
                        />
                        <span className="text-xs text-slate-500">Vorschau</span>
                      </div>
                    )}
                  </div>

                  {uploadError && <p className="text-xs text-rose-500">{uploadError}</p>}

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowNewAppForm(false)}
                      className="h-10 px-4 rounded-xl bg-slate-200 dark:bg-slate-700 text-xs font-medium cursor-pointer"
                    >
                      Abbrechen
                    </button>
                    <button
                      type="submit"
                      disabled={uploading}
                      className="h-10 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploading ? 'Lädt hoch...' : 'Hochladen'}</span>
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Apps im App Store ({storeApps.length})
                </h3>
                {storeApps.length === 0 ? (
                  <p className="text-xs text-slate-500">Keine Apps im Store vorhanden.</p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                    {storeApps.map((app) => (
                      <div
                        key={app.id}
                        className="p-3.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <SafeAppIcon
                            src={app.iconData}
                            name={app.name}
                            className="w-10 h-10 rounded-xl object-cover shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold truncate">{app.name}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {app.description}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteStoreApp(app.id)}
                          className="h-9 px-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-600 dark:text-rose-300 text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Löschen</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {adminError && <p className="text-xs text-rose-500">{adminError}</p>}
        </section>

        {installedApps.length > 0 && (
          <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-3 shadow-sm">
            <h2 className="text-lg font-display font-bold">Installierte Apps</h2>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {installedApps.map((app) => (
                <div key={app.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <SafeAppIcon
                      src={app.iconData}
                      name={app.name}
                      className="w-10 h-10 rounded-xl object-cover shrink-0"
                    />
                    <span className="text-sm font-medium truncate">{app.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUninstallUserApp(app.id)}
                    className="h-9 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:text-rose-500 text-xs font-medium cursor-pointer"
                  >
                    Entfernen
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-4 shadow-sm">
          <h2 className="text-lg font-display font-bold">Account & Zurücksetzen</h2>

          {!confirmReset ? (
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="flex-1 h-12 px-5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-300 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Zurücksetzen</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex-1 h-12 px-5 rounded-2xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>Abmelden</span>
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-4 space-y-3">
              <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                Gerät wirklich zurücksetzen?
              </p>
              <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
                Alle installierten Apps, dein Hintergrundbild und deine Chats werden gelöscht. Dein Account und deine Nummer ({formatPhoneNumber(user.phoneNumber)}) bleiben erhalten. Danach richtest du NexoraOS neu ein.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="h-10 px-4 rounded-xl bg-white dark:bg-slate-800 text-xs font-medium cursor-pointer"
                >
                  Abbrechen
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={handleResetDevice}
                  className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  {resetting ? 'Wird zurückgesetzt...' : 'Jetzt zurücksetzen'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
