import { getSharedAudioContext } from './sound';

export interface NexoraTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  accentHex: string;
  gradientClass: string;
  notes: number[];
}

export const NEXORA_TRACKS: NexoraTrack[] = [
  {
    id: 'aurora-midnight',
    title: 'Aurora Midnight',
    artist: 'Nexora Sound Lab',
    genre: 'Ambient Synth',
    bpm: 92,
    accentHex: '#38bdf8',
    gradientClass: 'from-sky-500 via-blue-600 to-indigo-700',
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 349.23],
  },
  {
    id: 'titanium-pulse',
    title: 'Titanium Pulse',
    artist: 'Spatial Beats',
    genre: 'Electronic',
    bpm: 116,
    accentHex: '#a855f7',
    gradientClass: 'from-violet-500 via-purple-600 to-fuchsia-700',
    notes: [220.0, 261.63, 329.63, 440.0, 392.0, 329.63, 293.66, 329.63],
  },
  {
    id: 'horizon-lofi',
    title: 'Horizon Sunset',
    artist: 'Chill Tape 2.0',
    genre: 'Lo-Fi Chill',
    bpm: 82,
    accentHex: '#f59e0b',
    gradientClass: 'from-amber-500 via-orange-500 to-rose-600',
    notes: [246.94, 293.66, 369.99, 440.0, 369.99, 329.63, 293.66, 246.94],
  },
  {
    id: 'emerald-rain',
    title: 'Smaragd Regen',
    artist: 'Studio Nord',
    genre: 'Deep Focus',
    bpm: 76,
    accentHex: '#10b981',
    gradientClass: 'from-emerald-500 via-teal-600 to-cyan-700',
    notes: [196.0, 246.94, 293.66, 392.0, 349.23, 293.66, 246.94, 220.0],
  },
];

let loopTimer: number | null = null;
let stepIndex = 0;

export function startMusicSynth(track: NexoraTrack, volume: number): void {
  stopMusicSynth();
  const playStep = () => {
    try {
      const ctx = getSharedAudioContext();
      if (!ctx) return;
      const freq = track.notes[stepIndex % track.notes.length];
      const osc = ctx.createOscillator();
      const sub = ctx.createOscillator();
      const gain = ctx.createGain();
      const vol = Math.max(0.005, Math.min(0.2, (volume / 100) * 0.1));

      osc.type = 'triangle';
      osc.frequency.value = freq;
      sub.type = 'sine';
      sub.frequency.value = freq / 2;

      const dur = 60 / track.bpm;
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, ctx.currentTime + dur * 0.9);

      osc.connect(gain);
      sub.connect(gain);
      gain.connect(ctx.destination);

      osc.start();
      sub.start();
      osc.stop(ctx.currentTime + dur * 0.95);
      sub.stop(ctx.currentTime + dur * 0.95);
      stepIndex += 1;
    } catch {
      // ignore autoplay blocks
    }
  };

  playStep();
  const intervalMs = Math.round((60 / track.bpm) * 1000);
  loopTimer = window.setInterval(playStep, intervalMs);
}

export function stopMusicSynth(): void {
  if (loopTimer !== null) {
    window.clearInterval(loopTimer);
    loopTimer = null;
  }
}
