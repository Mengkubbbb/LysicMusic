import { Pause, Play, RotateCcw, RotateCw } from 'lucide-react';
import { seekBy, setPlaybackRate, toggleAudio, usePlayer } from '../audio/player';
import { formatTime } from '../lib/time';
import { cx } from './ui';

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

export function TransportBar({
  showSpeed = true,
  className,
  large = false
}: {
  showSpeed?: boolean;
  className?: string;
  large?: boolean;
}) {
  const playing = usePlayer((s) => s.playing);
  const ready = usePlayer((s) => s.ready);
  const url = usePlayer((s) => s.url);
  const currentTime = usePlayer((s) => s.currentTime);
  const duration = usePlayer((s) => s.duration);
  const rate = usePlayer((s) => s.rate);
  const disabled = !url || !ready;

  const cycleSpeed = () => {
    const idx = SPEEDS.indexOf(rate);
    const next = SPEEDS[(idx + 1 + SPEEDS.length) % SPEEDS.length] ?? 1;
    setPlaybackRate(next);
  };

  return (
    <div className={cx('flex items-center justify-between gap-2', className)}>
      <div className="flex min-w-0 items-center gap-1.5">
        <button
          type="button"
          aria-label="Back 5 seconds"
          disabled={disabled}
          onClick={() => seekBy(-5)}
          className="flex h-11 w-11 items-center justify-center rounded-full text-slate-300 transition active:scale-90 disabled:opacity-35"
        >
          <RotateCcw size={20} />
        </button>
        <button
          type="button"
          aria-label={playing ? 'Pause' : 'Play'}
          disabled={disabled}
          onClick={toggleAudio}
          className={cx(
            'flex items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-glow transition active:scale-90 disabled:opacity-35 disabled:shadow-none',
            large ? 'h-14 w-14' : 'h-12 w-12'
          )}
        >
          {playing ? <Pause size={large ? 24 : 21} fill="currentColor" /> : <Play size={large ? 24 : 21} fill="currentColor" className="ml-0.5" />}
        </button>
        <button
          type="button"
          aria-label="Forward 5 seconds"
          disabled={disabled}
          onClick={() => seekBy(5)}
          className="flex h-11 w-11 items-center justify-center rounded-full text-slate-300 transition active:scale-90 disabled:opacity-35"
        >
          <RotateCw size={20} />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <div className="rounded-lg bg-ink-900/70 px-2.5 py-1.5 font-mono text-xs tabular-nums text-slate-200">
          <span className="text-white">{formatTime(currentTime, true)}</span>
          <span className="text-slate-500"> / {formatTime(duration)}</span>
        </div>
        {showSpeed && (
          <button
            type="button"
            onClick={cycleSpeed}
            disabled={disabled}
            aria-label="Playback speed"
            className="h-11 min-w-[52px] rounded-xl border border-white/10 bg-ink-800 px-2 text-xs font-semibold text-slate-200 transition active:scale-95 disabled:opacity-35"
          >
            {rate}x
          </button>
        )}
      </div>
    </div>
  );
}
