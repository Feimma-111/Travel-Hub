import type { Booking, Limits } from '../db/schema';
import { isLive, isTransport } from './bookingTypes';
import { datePart, formatDuration, toMs } from './time';

export type TripAlert = {
  id: string;
  level: 'critical' | 'warning' | 'info';
  bookingIds: string[];
  title: string;
  detail: string;
};

export type Connection = {
  fromId: string;
  toId: string;
  gapMs: number;
  limitMinutes: number;
  reason: string;
  tight: boolean;
};

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
/** Past this gap it is a stopover, not a connection. */
const CONNECTION_WINDOW = 12 * 60 * MINUTE;

const byStart = (a: Booking, b: Booking) => toMs(a.start) - toMs(b.start);

function crossesBorder(b: Booking): boolean | null {
  const from = b.from.country;
  const to = b.to?.country;
  return from && to ? from !== to : null;
}

function limitFor(a: Booking, b: Booking, limits: Limits): { minutes: number; reason: string } {
  const formal = [a, b].filter((x) => x.type === 'flight' || x.type === 'ferry');
  if (formal.length === 0) return { minutes: limits.ground, reason: 'a ground transfer' };
  const crossings = formal.map(crossesBorder);
  if (crossings.includes(true)) return { minutes: limits.border, reason: 'a border crossing' };
  if (crossings.includes(null)) return { minutes: limits.border, reason: 'a possible border crossing (country not set)' };
  return { minutes: limits.domestic, reason: 'a domestic connection' };
}

/** Each departure paired with the arrival just before it. */
export function findConnections(bookings: Booking[], limits: Limits): Connection[] {
  const legs = bookings.filter((b) => isLive(b) && isTransport(b)).sort(byStart);
  const found: Connection[] = [];
  for (const next of legs) {
    const departs = toMs(next.start);
    let previous: Booking | null = null;
    let arrived = -Infinity;
    for (const other of legs) {
      if (other.id === next.id || !other.end || toMs(other.start) >= departs) continue;
      const end = toMs(other.end);
      if (end <= departs && end > arrived) [previous, arrived] = [other, end];
    }
    if (!previous || departs - arrived > CONNECTION_WINDOW) continue;
    const { minutes, reason } = limitFor(previous, next, limits);
    const gapMs = departs - arrived;
    found.push({ fromId: previous.id, toId: next.id, gapMs, limitMinutes: minutes, reason, tight: gapMs < minutes * MINUTE });
  }
  return found;
}

const sharedNights = (a: Booking, b: Booking): number => {
  if (!a.end || !b.end) return 0;
  const from = datePart(a.start) > datePart(b.start) ? datePart(a.start) : datePart(b.start);
  const to = datePart(a.end) < datePart(b.end) ? datePart(a.end) : datePart(b.end);
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / DAY));
};

const nights = (n: number) => `${n} night${n === 1 ? '' : 's'}`;

export function findAlerts(bookings: Booking[], limits: Limits): TripAlert[] {
  const live = bookings.filter(isLive).sort(byStart);
  const title = new Map(live.map((b) => [b.id, b.title]));
  const alerts: TripAlert[] = [];

  for (const c of findConnections(live, limits)) {
    if (!c.tight) continue;
    alerts.push({
      id: `tight:${c.fromId}:${c.toId}`,
      level: 'warning',
      bookingIds: [c.fromId, c.toId],
      title: `Tight connection: ${formatDuration(c.gapMs)}`,
      detail: `Between ${title.get(c.fromId)} and ${title.get(c.toId)}. Your limit for ${c.reason} is ${formatDuration(c.limitMinutes * MINUTE)}.`,
    });
  }

  for (const [i, a] of live.entries()) {
    for (const b of live.slice(i + 1)) {
      const overlap = describeOverlap(a, b);
      if (overlap) alerts.push({ id: `overlap:${a.id}:${b.id}`, level: 'critical', bookingIds: [a.id, b.id], ...overlap });
    }
  }

  const transport = live.filter(isTransport);
  for (const b of transport) {
    if (b.end) continue;
    const start = toMs(b.start);
    const hasOnward = transport.some((o) => o.id !== b.id && toMs(o.start) > start && toMs(o.start) - start < DAY);
    if (!hasOnward) continue;
    alerts.push({
      id: `unchecked:${b.id}`,
      level: 'info',
      bookingIds: [b.id],
      title: 'Connection not checked',
      detail: `${b.title} has no arrival time. Add it to check the next connection.`,
    });
  }
  return alerts;
}

/** Expects `a` to start no later than `b`. */
function describeOverlap(a: Booking, b: Booking): { title: string; detail: string } | null {
  const pair = [a.type, b.type];
  if (pair.every((t) => t === 'stay')) {
    const n = sharedNights(a, b);
    return n ? { title: `Two stays for the same ${nights(n)}`, detail: `${a.title} and ${b.title} overlap.` } : null;
  }
  if (pair.every((t) => t === 'car')) {
    return a.end && toMs(b.start) < toMs(a.end)
      ? { title: 'Two car rentals at once', detail: `${a.title} and ${b.title} overlap.` }
      : null;
  }
  const fixed = (x: Booking) => isTransport(x) || x.type === 'ticket';
  if (!fixed(a) || !fixed(b) || !a.end) return null;
  const overlapMs = toMs(a.end) - toMs(b.start);
  if (overlapMs <= 0) return null;
  return {
    title: 'These overlap',
    detail: `${b.title} starts ${formatDuration(overlapMs)} before ${a.title} ends.`,
  };
}
