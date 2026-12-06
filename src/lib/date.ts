import { addDays, format, parseISO, subDays } from 'date-fns';

/**
 * Generates a timezone-safe local calendar key (`yyyy-MM-dd`).
 * Never use `toISOString().slice(0, 10)` because local midnight-05:30 IST
 * shifts backward by 1 day in UTC.
 */
export function toDateKey(date: Date = new Date()): string {
  return format(date, 'yyyy-MM-dd');
}

export function getOffsetDateKey(daysOffset: number, from: Date = new Date()): string {
  const target = daysOffset >= 0 ? addDays(from, daysOffset) : subDays(from, Math.abs(daysOffset));
  return toDateKey(target);
}

export function getRecentDateKeys(days: number, from: Date = new Date()): string[] {
  const keys: string[] = [];
  for (let i = days - 1; i >= 0; i -= 1) {
    keys.push(toDateKey(subDays(from, i)));
  }
  return keys;
}

export function formatShortDate(dateKey: string): string {
  return format(parseISO(dateKey), 'MMM d');
}

export function formatWeekdayShort(dateKey: string): string {
  return format(parseISO(dateKey), 'EEE');
}

export function formatDurationMinutes(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
