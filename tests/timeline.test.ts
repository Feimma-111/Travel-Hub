import { describe, expect, it } from 'vitest';
import { buildEvents, findNextUp, groupByDay, pickDefaultTrip, tripStatus } from '../src/lib/timeline';
import { toMs } from '../src/lib/time';
import { tripSchema } from '../src/db/schema';
import { booking } from './fixtures';

const V = 'Europe/Vienna';
const ms = (local: string, tz = V) => toMs({ local, tz });

describe('timeline', () => {
  it('keeps real order when the date line repeats a day', () => {
    const flight = booking('flight', '2026-05-03T01:00 Asia/Tokyo', '2026-05-02T13:30 Pacific/Honolulu');
    const hotel = booking('stay', '2026-05-02T15:00 Pacific/Honolulu', null);
    const events = buildEvents([hotel, flight]);
    expect(events.map((e) => e.booking.id)).toEqual([flight.id, hotel.id]);
    expect(groupByDay(events).map((d) => d.date)).toEqual(['2026-05-03', '2026-05-02']);
  });

  it('lists a stay at check-in and check-out', () => {
    const stay = booking('stay', `2026-05-02T15:00 ${V}`, `2026-05-05T11:00 ${V}`);
    expect(buildEvents([stay]).map((e) => e.part)).toEqual(['start', 'end']);
  });
});

describe('next up', () => {
  const train = booking('train', `2026-05-02T09:00 ${V}`, `2026-05-02T11:00 ${V}`);
  const stay = booking('stay', `2026-05-02T15:00 ${V}`, `2026-05-04T11:00 ${V}`);
  const cancelled = booking('bus', `2026-05-02T08:30 ${V}`, null, { status: 'cancelled' });
  const all = [stay, train, cancelled];

  it('skips cancelled bookings', () => {
    expect(findNextUp(all, ms('2026-05-02T08:00')).next?.booking.id).toBe(train.id);
  });
  it('shows what you are on, then what follows', () => {
    const r = findNextUp(all, ms('2026-05-02T10:00'));
    expect([r.current?.booking.id, r.next?.booking.id]).toEqual([train.id, stay.id]);
  });
  it('keeps tonight’s stay visible after check-in opens', () => {
    const r = findNextUp(all, ms('2026-05-02T20:00'));
    expect([r.current, r.tonight?.id, r.next?.part]).toEqual([null, stay.id, 'end']);
  });
});

describe('trip status', () => {
  const trip = (id: string, startDate: string, endDate: string, statusOverride: null | 'archived' = null) =>
    tripSchema.parse({ id, title: id, startDate, endDate, statusOverride, createdAt: 0, updatedAt: 0 });
  it('follows the dates unless overridden', () => {
    const t = trip('a', '2026-05-02', '2026-05-10');
    expect(tripStatus(t, '2026-04-20')).toBe('upcoming');
    expect(tripStatus(t, '2026-05-05')).toBe('active');
    expect(tripStatus(t, '2026-06-01')).toBe('archived');
    expect(tripStatus({ ...t, statusOverride: 'archived' }, '2026-05-05')).toBe('archived');
  });
  it('opens the active trip, then the soonest upcoming one', () => {
    const later = trip('later', '2026-09-01', '2026-09-05');
    const soon = trip('soon', '2026-07-01', '2026-07-05');
    const now = trip('now', '2026-05-01', '2026-05-09');
    expect(pickDefaultTrip([later, soon, now], '2026-05-05')?.id).toBe('now');
    expect(pickDefaultTrip([later, soon], '2026-05-05')?.id).toBe('soon');
    expect(pickDefaultTrip([], '2026-05-05')).toBeNull();
  });
});
