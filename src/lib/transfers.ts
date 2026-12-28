import type { Booking, Place, Transfer } from '../db/schema';
import { isLive } from './bookingTypes';
import { countryName } from './places';
import { formatDuration, fromMs, toMs, type ZonedTime } from './time';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** The booking this card leads to or follows. */
export const anchorBooking = (t: Transfer, bookings: Booking[]): Booking | undefined =>
  t.anchor.kind === 'before' || t.anchor.kind === 'after' ? bookings.find((b) => b.id === t.anchor.id) : undefined;

/** Total of the steps, or null if any step has no time. A partial total would be too short. */
export function stepMinutes(t: Transfer): number | null {
  if (t.steps.length === 0) return null;
  let total = 0;
  for (const step of t.steps) {
    if (step.minutes === null) return null;
    total += step.minutes;
  }
  return total;
}

export type LeaveBy = { at: ZonedTime; source: 'set' | 'worked-out' };

/** null when it cannot be known. A late guess is worse than no answer. */
export function leaveBy(t: Transfer, bookings: Booking[]): LeaveBy | null {
  if (t.leaveBy) return { at: t.leaveBy, source: 'set' };
  const booking = t.anchor.kind === 'before' ? anchorBooking(t, bookings) : undefined;
  const minutes = stepMinutes(t);
  if (!booking || minutes === null) return null;
  const ms = toMs(booking.start) - (minutes + t.bufferMinutes) * MINUTE;
  return { at: fromMs(ms, booking.start.tz), source: 'worked-out' };
}

/** When you set off: the leave-by time, or your arrival plus time to get out. */
function setsOff(t: Transfer, bookings: Booking[]): ZonedTime | null {
  const booking = t.anchor.kind === 'after' ? anchorBooking(t, bookings) : undefined;
  if (booking?.end && !t.leaveBy) return fromMs(toMs(booking.end) + t.bufferMinutes * MINUTE, booking.end.tz);
  return leaveBy(t, bookings)?.at ?? null;
}

/** Night services belong to the evening before, so the day turns over at 04:00. */
const serviceMinute = (clock: string): number => {
  const [h = 0, m = 0] = clock.split(':').map(Number);
  return (h * 60 + m - 240 + 1440) % 1440;
};

export type LastTransit = { level: 'missed' | 'close' | 'ok' | 'unknown'; text: string };

/** Compares the last service with the time you reach the last ride of the route. */
export function lastTransitCheck(t: Transfer, bookings: Booking[]): LastTransit | null {
  if (!t.lastTransit) return null;
  const off = setsOff(t, bookings);
  if (!off) return { level: 'unknown', text: `Last service ${t.lastTransit}. Not compared with your plans.` };
  const lastRide = t.steps.findLastIndex((s) => s.kind === 'ride');
  const before = t.steps.slice(0, Math.max(0, lastRide)).reduce((sum, s) => sum + (s.minutes ?? 0), 0);
  const boards = fromMs(toMs(off) + before * MINUTE, off.tz).local.slice(11, 16);
  const spare = serviceMinute(t.lastTransit) - serviceMinute(boards);
  if (spare < 0) return { level: 'missed', text: `The last service is ${t.lastTransit}. You would reach it at ${boards}. Use Plan B.` };
  if (spare < 60) return { level: 'close', text: `Only ${spare} min to spare. The last service is ${t.lastTransit} and you reach it at ${boards}.` };
  return { level: 'ok', text: `Last service ${t.lastTransit}` };
}

export type TransferNow = { transfer: Transfer; when: 'leave' | 'arrived' };
const AFTER_ARRIVAL = 3 * HOUR;

/** Cards you need now: getting to what is next, and getting away from where you just arrived. */
export function transfersNow(transfers: Transfer[], bookings: Booking[], next: Booking | null, now: number): TransferNow[] {
  const found: TransferNow[] = [];
  for (const transfer of transfers) {
    const booking = anchorBooking(transfer, bookings);
    if (!booking || !isLive(booking)) continue;
    if (transfer.anchor.kind === 'before' && booking.id === next?.id && toMs(booking.start) > now) found.push({ transfer, when: 'leave' });
    if (transfer.anchor.kind === 'after' && toMs(booking.start) <= now) {
      const end = toMs(booking.end ?? booking.start);
      if (now < end + AFTER_ARRIVAL) found.push({ transfer, when: 'arrived' });
    }
  }
  return found.sort((a, b) => (a.when === b.when ? 0 : a.when === 'arrived' ? -1 : 1));
}

const COORDS = /^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/;
export function parseCoords(text: string): { lat: number; lng: number } | null {
  const match = COORDS.exec(text.trim());
  if (!match) return null;
  const [lat, lng] = [Number(match[1]), Number(match[2])];
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

/** Links that hand the place to a map app. The address leaves the device only when one is tapped. */
export function mapLinks(place: Place): { label: string; href: string }[] {
  const words = [place.name, place.address, countryName(place.country)].filter(Boolean).join(', ');
  if (!place.name && !place.address && !place.coords) return [];
  const coords = parseCoords(place.coords);
  const point = coords && `${coords.lat},${coords.lng}`;
  const query = encodeURIComponent(point ?? words);
  const label = encodeURIComponent(place.name || words);
  return [
    { label: 'Google Maps', href: `https://www.google.com/maps/search/?api=1&query=${query}` },
    { label: 'Apple Maps', href: point ? `https://maps.apple.com/?ll=${point}&q=${label}` : `https://maps.apple.com/?q=${query}` },
    { label: 'Other', href: point ? `geo:${point}?q=${point}(${label})` : `geo:0,0?q=${query}` },
  ];
}

export const minutesLabel = (minutes: number) => formatDuration(minutes * MINUTE);
