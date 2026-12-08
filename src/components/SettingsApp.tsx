import React, { useState } from 'react';
import { signOut } from 'firebase/auth';
import {
  Check,
  Cloud,
  Copy,
  FileCode2,
  ImagePlus,
  Info,
  LogOut,
  Moon,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { auth } from '../firebase';
import {
  apiFetch,
  compressImageFile,
  formatPhoneNumber,
  readFileAsText,
} from '../lib/api';
import {
  deleteStoreApp,
  publishStoreApp,
  resetUserDevice,
  seedStarterAppsForAdmin,
  uninstallStoreApp,
  updateUserPreferences,
} from '../lib/nexoraDb';
import {
  BUILTIN_WALLPAPERS,
  InstalledApp,
  NexoraUser,
  StoreApp,
} from '../types';
import { SafeAppIcon } from './SystemIcons';

interface SettingsAppProps {
  user: NexoraUser;
  isFirestoreAdmin: boolean;
  isAdminUnlocked: boolean;
  installedApps: InstalledApp[];
  storeApps: StoreApp[];
  deviceModeLabel: string;
  onUserUpdated: (user: NexoraUser) => void;
  onAdminUnlockedChanged: (unlocked: boolean) => void;
  onResetComplete: (user: NexoraUser) => void;
}

export function SettingsApp({
  user,
  isFirestoreAdmin,
  isAdminUnlocked,
  installedApps,
  storeApps,
  deviceModeLabel,
  onUserUpdated,
  onAdminUnlockedChanged,
  onResetComplete,
}: SettingsAppProps) {
  const [copied, setCopied] = useState(false);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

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

  function copyPhone() {
    navigator.clipboard?.writeText(user.phoneNumber);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  async function updatePrefs(patch: { wallpaper?: string; themeMode?: 'light' | 'dark' }) {
    setPrefError('');
    try {
      const updated = await updateUserPreferences(user, patch);
      onUserUpdated(updated);
    } catch (err) {
      setPrefError(
        err instanceof Error ? err.message : 'Einstellung konnte nicht gespeichert werden.'
      );
    }
  }

  async function handleCustomWallpaper(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPrefError('');
    try {
      const dataUrl = await compressImageFile(file, 1080, 0.78);
      if (dataUrl.length > 820_000) {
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
      await apiFetch<{ ok: boolean }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      setAdminPasscode('');
      onAdminUnlockedChanged(true);
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setAdminLoading(false);
    }
  }

  function handleAdminLogout() {
    onAdminUnlockedChanged(false);
    setShowNewAppForm(false);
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
      if (text.length > 500_000) {
        setUploadError('HTML-Datei darf maximal 500 KB groß sein.');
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
      const dataUrl = await compressImageFile(file, 256, 0.85);
      if (dataUrl.length > 420_000) {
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
      await publishStoreApp(user.uid, {
        name: appName,
        description: appDesc,
        iconData,
        htmlContent,
      });
      setAppName('');
      setAppDesc('');
      setHtmlFileName('');
      setHtmlContent('');
      setIconData('');
      setShowNewAppForm(false);
      setUploadSuccess('App wurde erfolgreich in den Cloud App Store hochgeladen.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload fehlgeschlagen.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSeedStarterApps() {
    setUploadError('');
    setUploadSuccess('');
    try {
      await seedStarterAppsForAdmin(user.uid);
      setUploadSuccess('Beispiel-Apps (Taschenrechner & Notizblock) wurden hinzugefügt.');
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Aktion fehlgeschlagen.');
    }
  }

  async function handleDeleteStoreApp(appId: string) {
    setUploadError('');
    try {
      await deleteStoreApp(appId);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'App konnte nicht gelöscht werden.');
    }
  }

  async function handleUninstallUserApp(appId: string) {
    await uninstallStoreApp(user.uid, appId);
  }

  async function handleResetDevice() {
    setResetting(true);
    try {
      const updated = await resetUserDevice(user);
      onResetComplete(updated);
    } finally {
      setResetting(false);
    }
  }

  async function handleSignOut() {
    await signOut(auth);
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 text-white flex items-center justify-center shadow-lg shadow-sky-500/20 shrink-0">
                <Smartphone className="w-8 h-8" />
              </div>
              <div>
                <h1 className="text-3xl sm:text-4xl font-display font-extrabold tracking-tight">
                  NexoraOS 1.0v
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
              <div className="text-base font-semibold mt-0.5">NexoraOS 1.0v</div>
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
                {installedApps.length} Store-Apps + 3 System-Apps
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Cloud-Server</div>
              <div className="text-base font-semibold mt-0.5 flex items-center gap-1.5">
                <Cloud className="w-4 h-4 text-sky-500" />
                <span>Firebase Cloud (Kostenlos)</span>
              </div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">Nachrichten-Speicher</div>
              <div className="text-base font-semibold mt-0.5">24 Stunden Aufbewahrung</div>
            </div>
          </div>
        </section>

        <section className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-display font-bold">Hintergrundbild & Design</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Wähle ein System-Hintergrundbild oder lade dein eigenes Foto hoch.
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
                  {isAdminUnlocked
                    ? 'Admin-Zugriff aktiv · HTML-Apps im Cloud App Store hochladen & löschen'
                    : 'Melde dich als Admin an, um HTML-Apps im App Store zu veröffentlichen.'}
                </p>
              </div>
            </div>

            {isAdminUnlocked && (
              <button
                type="button"
                onClick={handleAdminLogout}
                className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-medium cursor-pointer"
              >
                Admin beenden
              </button>
            )}
          </div>

          {!isAdminUnlocked ? (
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
          ) : !isFirestoreAdmin ? (
            <div className="rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-4 text-xs text-amber-800 dark:text-amber-200 leading-relaxed">
              Admin-Passwort bestätigt, jedoch besitzt dein aktueller Google-Account keine Schreibrechte auf den App Store in den Sicherheitsregeln. Melde dich mit dem Projekt-Inhaber-Account an.
            </div>
          ) : (
            <div className="space-y-5 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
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

                  {storeApps.length === 0 && (
                    <button
                      type="button"
                      onClick={handleSeedStarterApps}
                      className="h-11 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-sky-500" />
                      <span>Starter-Apps laden</span>
                    </button>
                  )}
                </div>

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
                onClick={handleSignOut}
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
