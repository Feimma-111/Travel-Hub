import type { Booking, Leg, Trip } from '../db/schema';
import { isLive, isTransport } from './bookingTypes';
import { addDays, datePart, toMs, todayIn, type ZonedTime } from './time';

export type TimelineEvent = {
  key: string;
  booking: Booking;
  /** Stays and rentals appear twice: once at each end. */
  part: 'start' | 'end';
  at: ZonedTime;
  ms: number;
};

/** Stays and rentals get a second line when they end. */
export const hasEndEvent = (b: Booking): boolean => (b.type === 'stay' || b.type === 'car') && b.end !== null;

export function buildEvents(bookings: Booking[]): TimelineEvent[] {
  const events: TimelineEvent[] = [];
  for (const booking of bookings) {
    events.push({ key: `${booking.id}:start`, booking, part: 'start', at: booking.start, ms: toMs(booking.start) });
    if (hasEndEvent(booking) && booking.end) {
      events.push({ key: `${booking.id}:end`, booking, part: 'end', at: booking.end, ms: toMs(booking.end) });
    }
  }
  return events.sort((a, b) => a.ms - b.ms || a.key.localeCompare(b.key));
}

/**
 * Runs of events on the same local date, in the order they really happen.
 * Flying east over the date line can bring the same date round twice.
 */
export function groupByDay(events: TimelineEvent[]): { date: string; events: TimelineEvent[] }[] {
  const days: { date: string; events: TimelineEvent[] }[] = [];
  for (const event of events) {
    const date = datePart(event.at);
    const last = days.at(-1);
    if (last?.date === date) last.events.push(event);
    else days.push({ date, events: [event] });
  }
  return days;
}

/** On a travel day the leg you arrive in wins. */
export const legOn = (legs: Leg[], date: string): Leg | undefined =>
  legs
    .filter((l) => l.arriveDate <= date && date <= l.departDate)
    .sort((a, b) => b.arriveDate.localeCompare(a.arriveDate))[0];

export type NextUp = {
  /** Under way now, such as a train you are on. */
  current: TimelineEvent | null;
  next: TimelineEvent | null;
  later: TimelineEvent[];
  tonight: Booking | null;
};

const NO_END_GRACE = 30 * 60_000;

export function findNextUp(bookings: Booking[], now: number): NextUp {
  const live = bookings.filter(isLive);
  const events = buildEvents(live);
  const underway = events.filter((e) => {
    if (!isTransport(e.booking) && e.booking.type !== 'ticket') return false;
    const end = e.booking.end ? toMs(e.booking.end) : e.ms + NO_END_GRACE;
    return e.ms <= now && now < end;
  });
  const upcoming = events.filter((e) => e.ms > now);

  const tonight = live.find((b) => {
    if (b.type !== 'stay' || !b.end) return false;
    const today = todayIn(b.start.tz, now);
    return datePart(b.start) <= today && today < datePart(b.end);
  });

  return {
    current: underway.at(-1) ?? null,
    next: upcoming[0] ?? null,
    later: upcoming.slice(1, 4),
    tonight: tonight ?? null,
  };
}

export type TripStatus = 'upcoming' | 'active' | 'archived';

/** A day of slack at each end covers late arrivals and other time zones. */
export function tripStatus(trip: Trip, today: string): TripStatus {
  if (trip.statusOverride) return trip.statusOverride;
  if (today < addDays(trip.startDate, -1)) return 'upcoming';
  return today > addDays(trip.endDate, 1) ? 'archived' : 'active';
}

/** The trip to open first: active, then soonest upcoming, then most recent. */
export function pickDefaultTrip(trips: Trip[], today: string): Trip | null {
  const by = (status: TripStatus) => trips.filter((t) => tripStatus(t, today) === status);
  const soonest = (a: Trip, b: Trip) => a.startDate.localeCompare(b.startDate);
  return by('active').sort(soonest)[0] ?? by('upcoming').sort(soonest)[0] ?? by('archived').sort(soonest).at(-1) ?? null;
}
