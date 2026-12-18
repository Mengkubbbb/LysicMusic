export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals = 3): number {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

/** mm:ss (or m:ss) with optional hundredths. */
export function formatTime(seconds: number | null | undefined, hundredths = false): string {
  if (seconds == null || !Number.isFinite(seconds)) return '--:--';
  const safe = Math.max(0, seconds);
  const totalSec = Math.floor(safe);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  const base = `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  if (!hundredths) return base;
  const cs = Math.floor((safe - totalSec) * 100);
  return `${base}.${String(cs).padStart(2, '0')}`;
}

/** Compact timestamp for filenames. */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.floor((safe - Math.floor(safe)) * 10);
  return `${m}:${String(s).padStart(2, '0')}.${cs}`;
}

/** Accepts "1:23.45", "01:23", "83.45" or "83". Returns null when invalid. */
export function parseTimeInput(input: string): number | null {
  const raw = input.trim().replace(',', '.');
  if (!raw) return null;
  const parts = raw.split(':');
  if (parts.length > 2) return null;
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isFinite(n) || n < 0)) return null;
  let value = 0;
  if (nums.length === 2) {
    if (nums[1] >= 60) return null;
    value = nums[0] * 60 + nums[1];
  } else {
    value = nums[0];
  }
  return value;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}
