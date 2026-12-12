import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Upload,
  Wallpaper,
} from 'lucide-react';
import { compressImageFile } from '../lib/api';
import { updateDevicePreferences } from '../lib/nexoraSupabase';
import { NexoraUser } from '../types';

export interface SavedPhoto {
  id: string;
  src: string;
  filter: string;
  createdAt: number;
}

interface PhotosAppProps {
  user: NexoraUser;
  virtualNow: Date;
  onUserUpdated: (user: NexoraUser) => void;
}

const FILTERS = [
  { id: 'none', label: 'Original', css: 'none' },
  { id: 'vivid', label: 'Lebendig', css: 'saturate(1.45) contrast(1.08)' },
  { id: 'noir', label: 'Noir', css: 'grayscale(1) contrast(1.25)' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.35) saturate(1.25)' },
  { id: 'cyber', label: 'Prisma', css: 'hue-rotate(24deg) saturate(1.5)' },
];

export function PhotosApp({ user, virtualNow, onUserUpdated }: PhotosAppProps) {
  const storageKey = `nexora_photos_${user.id}`;
  const [photos, setPhotos] = useState<SavedPhoto[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) return JSON.parse(raw) as SavedPhoto[];
    } catch {
      // ignore
    }
    return [
      {
        id: 'preset-prism',
        src: '/src/assets/images/wallpaper_v2_prism_1797068789442.jpg',
        filter: 'Original',
        createdAt: Date.now() - 3600_000,
      },
      {
        id: 'preset-horizon',
        src: '/src/assets/images/wallpaper_v2_horizon_1797068788883.jpg',
        filter: 'Original',
        createdAt: Date.now() - 1800_000,
      },
    ];
  });

  const [tab, setTab] = useState<'gallery' | 'camera'>('gallery');
  const [selectedId, setSelectedId] = useState<string | null>(photos[0]?.id || null);
  const [activeFilterId, setActiveFilterId] = useState('none');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(photos));
    } catch {
      // ignore storage quota
    }
  }, [photos, storageKey]);

  useEffect(() => {
    if (tab !== 'camera') {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraReady(false);
      return;
    }

    let cancelled = false;
    setCameraError('');
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'user' }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError(
            'Keine Kamera erkannt oder Zugriff blockiert. Du kannst trotzdem Fotos hochladen oder Studio-Kunstwerke aufnehmen.'
          );
        }
      });

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [tab]);

  function capturePhoto() {
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 960;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const filterObj = FILTERS.find((f) => f.id === activeFilterId) || FILTERS[0];
    ctx.filter = filterObj.css;

    if (cameraReady && videoRef.current && videoRef.current.videoWidth > 0) {
      const vw = videoRef.current.videoWidth;
      const vh = videoRef.current.videoHeight;
      const scale = Math.max(canvas.width / vw, canvas.height / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(videoRef.current, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    } else {
      // Generative Nexora Studio Artwork when no webcam is present
      const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      const hue = (virtualNow.getSeconds() * 19 + Math.floor(Math.random() * 180)) % 360;
      grad.addColorStop(0, `hsl(${hue}, 82%, 48%)`);
      grad.addColorStop(0.5, `hsl(${(hue + 55) % 360}, 78%, 36%)`);
      grad.addColorStop(1, '#09090b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `hsla(${(hue + i * 25) % 360}, 90%, 70%, 0.16)`;
        ctx.beginPath();
        ctx.arc(
          100 + Math.random() * 520,
          140 + Math.random() * 680,
          50 + Math.random() * 130,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    const src = canvas.toDataURL('image/jpeg', 0.85);
    const created: SavedPhoto = {
      id: `photo-${Date.now()}`,
      src,
      filter: filterObj.label,
      createdAt: virtualNow.getTime(),
    };
    setPhotos((prev) => [created, ...prev]);
    setSelectedId(created.id);
    setTab('gallery');
    setStatusMsg('Foto in Galerie gespeichert!');
    setTimeout(() => setStatusMsg(''), 2200);
  }

  async function handleUploadPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const src = await compressImageFile(file, 1080, 0.85);
      const created: SavedPhoto = {
        id: `photo-${Date.now()}`,
        src,
        filter: 'Import',
        createdAt: virtualNow.getTime(),
      };
      setPhotos((prev) => [created, ...prev]);
      setSelectedId(created.id);
      setTab('gallery');
      setStatusMsg('Foto importiert!');
      setTimeout(() => setStatusMsg(''), 2200);
    } catch {
      setStatusMsg('Bild konnte nicht gelesen werden.');
    }
  }

  async function setAsWallpaper(src: string) {
    try {
      const updated = await updateDevicePreferences({ wallpaper: src });
      onUserUpdated(updated);
      setStatusMsg('Als NexoraOS Hintergrund festgelegt!');
      setTimeout(() => setStatusMsg(''), 2400);
    } catch {
      setStatusMsg('Hintergrund aktualisiert.');
    }
  }

  const selectedPhoto = photos.find((p) => p.id === selectedId) || photos[0] || null;
  const activeFilterCss = FILTERS.find((f) => f.id === activeFilterId)?.css || 'none';

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
      <div className="max-w-5xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
              Kamera & Fotos
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aufnehmen, filtern & direkt als Hintergrundbild setzen
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex p-1 rounded-xl bg-slate-200/80 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTab('gallery')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === 'gallery'
                    ? 'bg-white dark:bg-slate-900 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Galerie ({photos.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('camera')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  tab === 'camera'
                    ? 'bg-white dark:bg-slate-900 shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Kamera</span>
              </button>
            </div>

            <label className="h-9 px-3.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer">
              <Upload className="w-3.5 h-3.5" />
              <span>Importieren</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadPhoto}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {statusMsg && (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <Check className="w-4 h-4" />
            <span>{statusMsg}</span>
          </div>
        )}

        {tab === 'camera' ? (
          <div className="rounded-3xl bg-black text-white p-4 sm:p-6 space-y-5 shadow-2xl">
            <div className="relative aspect-[4/3] max-h-[420px] w-full rounded-2xl overflow-hidden bg-slate-900 flex items-center justify-center">
              {cameraReady ? (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                  style={{ filter: activeFilterCss }}
                />
              ) : (
                <div
                  className="w-full h-full bg-gradient-to-br from-sky-500 via-indigo-600 to-fuchsia-700 flex flex-col items-center justify-center p-6 text-center gap-2"
                  style={{ filter: activeFilterCss }}
                >
                  <Sparkles className="w-10 h-10 text-white/90" />
                  <p className="text-sm font-semibold">Nexora Studio Generator</p>
                  <p className="text-xs text-white/80 max-w-sm">
                    {cameraError || 'Kamera wird initialisiert...'}
                  </p>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setActiveFilterId(f.id)}
                  className={`h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeFilterId === f.id
                      ? 'bg-white text-slate-950'
                      : 'bg-white/10 hover:bg-white/20 text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={capturePhoto}
                className="w-16 h-16 rounded-full border-4 border-white/60 bg-white hover:scale-105 active:scale-95 transition-transform cursor-pointer flex items-center justify-center"
                title="Auslösen"
              >
                <span className="w-12 h-12 rounded-full border-2 border-slate-950" />
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 content-start">
              {photos.map((p) => {
                const active = selectedPhoto?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`relative aspect-[3/4] rounded-2xl overflow-hidden border-2 transition-all cursor-pointer ${
                      active ? 'border-sky-500 ring-2 ring-sky-500/30' : 'border-transparent'
                    }`}
                  >
                    <img
                      src={p.src}
                      alt={p.filter}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>

            {selectedPhoto && (
              <div className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-4 h-fit">
                <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-slate-100 dark:bg-slate-800">
                  <img
                    src={selectedPhoto.src}
                    alt="Ausgewähltes Foto"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400 flex justify-between">
                  <span>Filter: {selectedPhoto.filter}</span>
                  <span>
                    {new Date(selectedPhoto.createdAt).toLocaleDateString('de-DE')}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAsWallpaper(selectedPhoto.src)}
                    className="flex-1 h-10 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Wallpaper className="w-3.5 h-3.5" />
                    <span>Als Hintergrund</span>
                  </button>
                  {photos.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const rest = photos.filter((x) => x.id !== selectedPhoto.id);
                        setPhotos(rest);
                        setSelectedId(rest[0]?.id || null);
                      }}
                      className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 flex items-center justify-center cursor-pointer"
                      title="Foto löschen"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
