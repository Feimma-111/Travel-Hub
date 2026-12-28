import { describe, expect, it } from 'vitest';
import { findAlerts, findConnections } from '../src/lib/alerts';
import { booking, limits, place } from './fixtures';

const V = 'Europe/Vienna';
const alertIds = (...bookings: Parameters<typeof findAlerts>[0]) => findAlerts(bookings, limits).map((a) => a.id.split(':')[0]);
const domestic = { from: place('Vienna', 'AT'), to: place('Graz', 'AT') };
const abroad = { from: place('Vienna', 'AT'), to: place('London', 'GB') };

describe('tight connections', () => {
  it('uses 60 minutes for domestic flights', () => {
    const a = booking('flight', `2026-05-02T08:00 ${V}`, `2026-05-02T09:00 ${V}`, domestic);
    expect(alertIds(a, booking('flight', `2026-05-02T09:59 ${V}`, `2026-05-02T11:00 ${V}`, domestic))).toEqual(['tight']);
    expect(alertIds(a, booking('flight', `2026-05-02T10:00 ${V}`, `2026-05-02T11:00 ${V}`, domestic))).toEqual([]);
  });

  it('uses 120 minutes when either flight crosses a border', () => {
    const a = booking('flight', `2026-05-02T08:00 ${V}`, `2026-05-02T09:00 ${V}`, domestic);
    const b = booking('flight', `2026-05-02T10:45 ${V}`, '2026-05-02T12:00 Europe/London', abroad);
    expect(findConnections([a, b], limits)[0]).toMatchObject({ limitMinutes: 120, tight: true });
  });

  it('is cautious when a flight has no country', () => {
    const a = booking('train', `2026-05-02T08:00 ${V}`, `2026-05-02T09:00 ${V}`, domestic);
    const b = booking('flight', `2026-05-02T10:30 ${V}`, `2026-05-02T12:00 ${V}`);
    expect(findAlerts([a, b], limits)[0]?.detail).toContain('country not set');
  });

  it('uses 20 minutes between trains, even across a border', () => {
    const a = booking('train', `2026-05-02T08:00 ${V}`, `2026-05-02T09:00 ${V}`, abroad);
    expect(alertIds(a, booking('train', `2026-05-02T09:19 ${V}`, `2026-05-02T11:00 ${V}`))).toEqual(['tight']);
    expect(alertIds(a, booking('train', `2026-05-02T09:20 ${V}`, `2026-05-02T11:00 ${V}`))).toEqual([]);
  });

  it('compares real elapsed time across zones', () => {
    // Lands 09:00 in London, which is 10:00 in Vienna and Paris.
    const a = booking('flight', `2026-05-02T08:00 ${V}`, '2026-05-02T09:00 Europe/London', abroad);
    const b = booking('train', '2026-05-02T11:30 Europe/Paris', '2026-05-02T13:00 Europe/Paris');
    expect(findConnections([a, b], limits)[0]?.gapMs).toBe(90 * 60_000);
  });

  it('sees the shorter gap when clocks go forward', () => {
    const a = booking('train', `2026-03-28T23:00 ${V}`, `2026-03-29T01:50 ${V}`);
    const b = booking('train', `2026-03-29T03:05 ${V}`, `2026-03-29T05:00 ${V}`);
    expect(findConnections([a, b], limits)[0]).toMatchObject({ gapMs: 15 * 60_000, tight: true });
  });

  it('ignores cancelled and backup bookings, and long stopovers', () => {
    const a = booking('train', `2026-05-02T08:00 ${V}`, `2026-05-02T09:00 ${V}`);
    for (const status of ['cancelled', 'backup'] as const) {
      expect(alertIds(a, booking('train', `2026-05-02T09:05 ${V}`, `2026-05-02T10:00 ${V}`, { status }))).toEqual([]);
    }
    expect(findConnections([a, booking('train', `2026-05-03T09:05 ${V}`, null)], limits)).toEqual([]);
  });
});

describe('overlaps', () => {
  it('flags leaving before you arrive', () => {
    const a = booking('train', `2026-05-02T08:00 ${V}`, `2026-05-02T10:00 ${V}`);
    const b = booking('bus', `2026-05-02T09:30 ${V}`, `2026-05-02T11:00 ${V}`);
    expect(findAlerts([b, a], limits)).toMatchObject([{ level: 'critical', bookingIds: [a.id, b.id] }]);
  });

  it('flags two stays on the same night but not a same-day move', () => {
    const a = booking('stay', `2026-05-02T15:00 ${V}`, `2026-05-05T11:00 ${V}`);
    expect(alertIds(a, booking('stay', `2026-05-04T15:00 ${V}`, `2026-05-06T11:00 ${V}`))).toEqual(['overlap']);
    expect(alertIds(a, booking('stay', `2026-05-05T10:00 ${V}`, `2026-05-06T11:00 ${V}`))).toEqual([]);
  });

  it('lets a train leave during a hotel stay', () => {
    const stay = booking('stay', `2026-05-02T15:00 ${V}`, `2026-05-05T11:00 ${V}`);
    expect(alertIds(stay, booking('train', `2026-05-03T09:00 ${V}`, `2026-05-03T10:00 ${V}`))).toEqual([]);
  });

  it('says so when a missing arrival time means a connection is unchecked', () => {
    const a = booking('bus', `2026-05-02T08:00 ${V}`, null);
    expect(alertIds(a, booking('flight', `2026-05-02T11:00 ${V}`, `2026-05-02T12:00 ${V}`))).toEqual(['unchecked']);
  });
});
