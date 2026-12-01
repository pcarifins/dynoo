import type { Timestamp } from 'firebase/firestore';

export function durationBetween(start?: Timestamp | null, finish?: Timestamp | null) {
  if (!start || !finish) return undefined;
  const duration = finish.toMillis() - start.toMillis();
  return duration >= 0 ? duration : undefined;
}

export function formatDuration(ms?: number) {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return 'Unavailable';
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  return [hours, Math.floor(seconds / 60) % 60, seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
