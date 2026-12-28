import { Temporal } from 'temporal-polyfill';

/** A wall-clock time exactly as printed on the ticket, plus its IANA zone. */
export type ZonedTime = { local: string; tz: string };

const MINUTE = 60_000;

export const deviceTz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export function isValidTz(tz: string): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const zoned = (t: ZonedTime, disambiguation: 'compatible' | 'earlier' | 'later' = 'compatible') =>
  Temporal.PlainDateTime.from(t.local).toZonedDateTime(t.tz, { disambiguation });

export const toMs = (t: ZonedTime): number => zoned(t).epochMilliseconds;

export function fromMs(ms: number, tz: string): ZonedTime {
  const local = Temporal.Instant.fromEpochMilliseconds(ms)
    .toZonedDateTimeISO(tz)
    .toPlainDateTime()
    .toString({ smallestUnit: 'minute' });
  return { local, tz };
}

/** Clock changes make some local times impossible and others happen twice. */
export function clockChangeIssue(t: ZonedTime): 'skipped' | 'repeated' | null {
  const early = zoned(t, 'earlier');
  const late = zoned(t, 'later');
  if (early.epochMilliseconds === late.epochMilliseconds) return null;
  const sameWallTime = early.toPlainDateTime().equals(Temporal.PlainDateTime.from(t.local));
  return sameWallTime ? 'repeated' : 'skipped';
}

export const datePart = (t: ZonedTime) => t.local.slice(0, 10);
export const timePart = (t: ZonedTime) => t.local.slice(11, 16);

export const daysBetween = (from: string, to: string): number =>
  Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to), { largestUnit: 'day' }).days;

export const addDays = (date: string, days: number): string =>
  Temporal.PlainDate.from(date).add({ days }).toString();

export const todayIn = (tz: string, now = Date.now()): string => datePart(fromMs(now, tz));

/** "UTC+1", "UTC-3:30", "UTC" */
export function offsetLabel(t: ZonedTime): string {
  const minutes = Math.round(zoned(t).offsetNanoseconds / 6e10);
  if (minutes === 0) return 'UTC';
  const abs = Math.abs(minutes);
  const mm = abs % 60;
  return `UTC${minutes > 0 ? '+' : '−'}${Math.floor(abs / 60)}${mm ? `:${String(mm).padStart(2, '0')}` : ''}`;
}

/** "Europe/Vienna" -> "Vienna", "America/Argentina/Buenos_Aires" -> "Buenos Aires" */
export const zoneCity = (tz: string): string => (tz.split('/').pop() ?? tz).replaceAll('_', ' ');

/** The same instant on the home clock, or null when home shows the same time. */
export function homeTime(t: ZonedTime, homeTz: string): { time: string; dayShift: number } | null {
  const home = fromMs(toMs(t), homeTz);
  if (home.local === t.local) return null;
  return { time: timePart(home), dayShift: daysBetween(datePart(t), datePart(home)) };
}

export const dayShiftLabel = (days: number): string =>
  days === 0 ? '' : `${days > 0 ? '+' : '−'}${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'}`;

const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dayYearFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const asUtc = (date: string) => new Date(`${date}T00:00:00Z`);

export const formatDay = (date: string): string => dayFormat.format(asUtc(date));
export const formatDate = (date: string): string => dayYearFormat.format(asUtc(date));
/** Dates never break across lines, only between them. */
export const formatRange = (from: string, to: string): string => {
  const whole = (date: string) => formatDate(date).replaceAll(' ', '\u00a0');
  return from === to ? whole(from) : `${whole(from)} – ${whole(to)}`;
};

/** Rounds down, so a connection is never shown longer than it is. */
export function formatDuration(ms: number): string {
  const total = Math.floor(Math.abs(ms) / MINUTE);
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  if (days >= 2) return `${days} days`;
  if (days === 1) return hours ? `1 day ${hours} h` : '1 day';
  if (hours) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  return `${minutes} min`;
}

/** A moment on this device's clock, such as when a backup was made. */
export const formatMoment = (ms: number): string => new Date(ms).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });

export const latest = (rows: { createdAt?: number; updatedAt?: number }[]): number =>
  rows.reduce((max, r) => Math.max(max, r.updatedAt ?? 0, r.createdAt ?? 0), 0);
