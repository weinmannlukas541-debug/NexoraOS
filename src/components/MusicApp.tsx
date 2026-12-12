import { Disc3, Pause, Play, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { NEXORA_TRACKS, NexoraTrack } from '../lib/musicEngine';
import { NowPlayingState } from '../types';

interface MusicAppProps {
  nowPlaying: NowPlayingState;
  volume: number;
  onSelectTrack: (track: NexoraTrack) => void;
  onTogglePlay: () => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onVolumeChange: (val: number) => void;
}

export function MusicApp({
  nowPlaying,
  volume,
  onSelectTrack,
  onTogglePlay,
  onNextTrack,
  onPrevTrack,
  onVolumeChange,
}: MusicAppProps) {
  const activeTrack =
    NEXORA_TRACKS.find((t) => t.id === nowPlaying.trackId) || NEXORA_TRACKS[0];

  return (
    <div className="h-full w-full overflow-y-auto bg-slate-950 text-white pb-20">
      <div className="max-w-4xl mx-auto p-4 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight">
              Nexora Musik
            </h1>
            <p className="text-xs text-slate-400">
              Spielt live über den integrierten Synth – läuft auch im Hintergrund weiter
            </p>
          </div>
        </div>

        {/* Player Deck */}
        <div
          className={`rounded-3xl bg-gradient-to-br ${activeTrack.gradientClass} p-6 sm:p-8 shadow-2xl border border-white/20 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6 items-center`}
        >
          <div className="w-44 h-44 mx-auto md:w-48 md:h-48 rounded-3xl bg-black/30 backdrop-blur-xl border border-white/25 flex items-center justify-center relative overflow-hidden">
            <Disc3
              className={`w-24 h-24 text-white/90 ${
                nowPlaying.isPlaying ? 'animate-spin' : ''
              }`}
              style={{ animationDuration: '5s' }}
            />
          </div>

          <div className="space-y-5 text-center md:text-left">
            <div>
              <div className="text-xs uppercase tracking-wider text-white/75 font-semibold">
                {activeTrack.genre} · {activeTrack.bpm} BPM
              </div>
              <h2 className="text-2xl sm:text-3xl font-display font-bold mt-1">
                {activeTrack.title}
              </h2>
              <p className="text-sm text-white/85">{activeTrack.artist}</p>
            </div>

            {/* Equalizer Bars */}
            <div className="flex items-end justify-center md:justify-start gap-1.5 h-8">
              {[0.4, 0.8, 0.6, 1, 0.5, 0.9, 0.7, 0.45, 0.85, 0.6].map((h, i) => (
                <span
                  key={i}
                  className={`w-1.5 rounded-full bg-white/85 transition-all duration-300 ${
                    nowPlaying.isPlaying ? 'animate-pulse' : ''
                  }`}
                  style={{
                    height: nowPlaying.isPlaying ? `${Math.round(h * 100)}%` : '22%',
                    animationDelay: `${i * 90}ms`,
                  }}
                />
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center md:justify-start gap-4">
              <button
                type="button"
                onClick={onPrevTrack}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                title="Vorheriger Titel"
              >
                <SkipBack className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={onTogglePlay}
                className="w-14 h-14 rounded-full bg-white text-slate-950 hover:scale-105 active:scale-95 flex items-center justify-center shadow-xl transition-transform cursor-pointer"
                title={nowPlaying.isPlaying ? 'Pause' : 'Abspielen'}
              >
                {nowPlaying.isPlaying ? (
                  <Pause className="w-6 h-6 fill-current" />
                ) : (
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={onNextTrack}
                className="w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                title="Nächster Titel"
              >
                <SkipForward className="w-5 h-5" />
              </button>

              <div className="flex items-center gap-2 ml-0 sm:ml-4 bg-black/25 px-3.5 py-2 rounded-2xl">
                <Volume2 className="w-4 h-4 text-white/80" />
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={volume}
                  onChange={(e) => onVolumeChange(Number(e.target.value))}
                  className="w-24 accent-white cursor-pointer"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Playlist */}
        <div className="rounded-3xl bg-white/5 border border-white/10 p-4 sm:p-5 space-y-2">
          <h3 className="text-xs font-semibold text-slate-400 px-2 pb-1">
            Nexora Sound Library
          </h3>
          <div className="divide-y divide-white/10">
            {NEXORA_TRACKS.map((track) => {
              const isCurrent = track.id === activeTrack.id;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() => onSelectTrack(track)}
                  className={`w-full p-3 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isCurrent ? 'bg-white/10' : 'hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-xl bg-gradient-to-br ${track.gradientClass} flex items-center justify-center shrink-0`}
                    >
                      <Disc3 className="w-5 h-5 text-white" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">{track.title}</div>
                      <div className="text-xs text-slate-400 truncate">
                        {track.artist} · {track.genre}
                      </div>
                    </div>
                  </div>

                  <span className="text-xs font-mono-num text-slate-400 shrink-0">
                    {isCurrent && nowPlaying.isPlaying ? 'Läuft' : `${track.bpm} BPM`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
