import { useMemo, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  FileText,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Smartphone,
} from 'lucide-react';
import { formatPhoneNumber } from '../lib/api';
import { InstalledApp, NexoraUser } from '../types';
import { SafeAppIcon } from './SystemIcons';

interface FilesAppProps {
  user: NexoraUser;
  installedApps: InstalledApp[];
  onOpenCustomApp: (appId: string) => void;
  onNavigateBuiltIn: (kind: 'notes' | 'calendar' | 'photos') => void;
}

export function FilesApp({
  user,
  installedApps,
  onOpenCustomApp,
  onNavigateBuiltIn,
}: FilesAppProps) {
  const [section, setSection] = useState<'all' | 'apps' | 'docs' | 'photos'>('all');

  const stats = useMemo(() => {
    let notesCount = 0;
    let eventsCount = 0;
    let photosCount = 0;
    try {
      const n = localStorage.getItem(`nexora_notes_${user.id}`);
      notesCount = n ? (JSON.parse(n) as unknown[]).length : 1;
      const e = localStorage.getItem(`nexora_calendar_${user.id}`);
      eventsCount = e ? (JSON.parse(e) as unknown[]).length : 0;
      const p = localStorage.getItem(`nexora_photos_${user.id}`);
      photosCount = p ? (JSON.parse(p) as unknown[]).length : 2;
    } catch {
      // ignore
    }
    return { notesCount, eventsCount, photosCount };
  }, [user.id]);

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
      <div className="max-w-5xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
              Dateien
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Nexora Drive · {user.username} ({formatPhoneNumber(user.phoneNumber)})
            </p>
          </div>

          <div className="inline-flex p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800 self-start">
            {([
              { id: 'all', label: 'Alle' },
              { id: 'apps', label: 'Apps' },
              { id: 'docs', label: 'Dokumente' },
              { id: 'photos', label: 'Bilder' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                  section === tab.id
                    ? 'bg-white dark:bg-slate-900 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Folder Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {(section === 'all' || section === 'docs') && (
            <button
              type="button"
              onClick={() => onNavigateBuiltIn('notes')}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-amber-400 transition-colors cursor-pointer space-y-3"
            >
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
                <FileText className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm">Notizen-Ordner</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {stats.notesCount} Dateien
                </div>
              </div>
            </button>
          )}

          {(section === 'all' || section === 'docs') && (
            <button
              type="button"
              onClick={() => onNavigateBuiltIn('calendar')}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-rose-400 transition-colors cursor-pointer space-y-3"
            >
              <div className="w-11 h-11 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm">Kalender-Einträge</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {stats.eventsCount} Termine
                </div>
              </div>
            </button>
          )}

          {(section === 'all' || section === 'photos') && (
            <button
              type="button"
              onClick={() => onNavigateBuiltIn('photos')}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 text-left hover:border-sky-400 transition-colors cursor-pointer space-y-3"
            >
              <div className="w-11 h-11 rounded-2xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
                <ImageIcon className="w-5 h-5" />
              </div>
              <div>
                <div className="font-semibold text-sm">Mediathek</div>
                <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                  {stats.photosCount} Fotos
                </div>
              </div>
            </button>
          )}

          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <div className="font-semibold text-sm">NexoraOS System</div>
              <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-num">
                V.2 · Bereit
              </div>
            </div>
          </div>
        </div>

        {/* Installed HTML Apps Archive */}
        {(section === 'all' || section === 'apps') && (
          <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-display font-bold">
                <FolderOpen className="w-4 h-4 text-sky-500" />
                <span>Installierte Store-Apps ({installedApps.length})</span>
              </div>
            </div>

            {installedApps.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
                <Smartphone className="w-7 h-7 mx-auto opacity-40" />
                <p>Noch keine Store-Apps installiert. Öffne den App Store, um Apps zu laden.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {installedApps.map((app) => (
                  <div
                    key={app.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <SafeAppIcon
                        src={app.iconData}
                        name={app.name}
                        className="w-11 h-11 rounded-xl object-cover shrink-0"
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
                      onClick={() => onOpenCustomApp(app.id)}
                      className="h-9 px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-sky-500 hover:text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                    >
                      <span>Öffnen</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
