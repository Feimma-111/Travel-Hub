import { describe, expect, it } from 'vitest';
import { lastTransitCheck, leaveBy, mapLinks, parseCoords, transfersNow } from '../src/lib/transfers';
import { countries } from '../src/lib/places';
import { languages, languagesFor, phraseFor } from '../src/lib/phrases';
import { toMs } from '../src/lib/time';
import { booking, place, step, transfer } from './fixtures';

const flight = booking('flight', '2026-05-04T13:35 Europe/Budapest', '2026-05-04T15:15 Europe/London');
const before = { kind: 'before' as const, id: flight.id };
const after = { kind: 'after' as const, id: flight.id };

describe('leave-by time', () => {
  it('counts back from the departure through every step and the spare time', () => {
    const t = transfer({ anchor: before, steps: [step('walk', 5), step('ride', 40)], bufferMinutes: 120 });
    expect(leaveBy(t, [flight])).toEqual({ at: { local: '2026-05-04T10:50', tz: 'Europe/Budapest' }, source: 'worked-out' });
  });
  it('gives no time when a step has no duration, there are no steps, or no booking', () => {
    expect(leaveBy(transfer({ anchor: before, steps: [step('walk', 5), step('ride', null)] }), [flight])).toBeNull();
    expect(leaveBy(transfer({ anchor: before, bufferMinutes: 60 }), [flight])).toBeNull();
    expect(leaveBy(transfer({ steps: [step('walk', 5)] }), [flight])).toBeNull();
  });
  it('lets a time you set win', () => {
    const own = { local: '2026-05-04T09:00', tz: 'Europe/Budapest' };
    expect(leaveBy(transfer({ anchor: before, steps: [step('walk', 5)], leaveBy: own }), [flight])).toEqual({ at: own, source: 'set' });
  });
  it('counts real minutes when the clocks change in between', () => {
    const early = booking('train', '2026-03-29T03:30 Europe/Vienna', null);
    const t = transfer({ anchor: { kind: 'before', id: early.id }, steps: [step('ride', 60)] });
    expect(leaveBy(t, [early])?.at.local).toBe('2026-03-29T01:30');
  });
});

describe('last service of the night', () => {
  const late = (arrives: string) => booking('flight', '2026-05-04T21:00 Europe/London', `${arrives} Europe/Budapest`);
  const check = (arrives: string, lastTransit: string, extra = {}) => {
    const b = late(arrives);
    return lastTransitCheck(transfer({ anchor: { kind: 'after', id: b.id }, lastTransit, bufferMinutes: 40, steps: [step('walk', 5), step('ride', 30)], ...extra }), [b]);
  };
  it('warns when you land too late for it, on either side of midnight', () => {
    expect(check('2026-05-05T00:10', '00:32')?.level).toBe('missed'); // reached at 00:55
    expect(check('2026-05-04T23:10', '23:30')?.level).toBe('missed'); // reached at 23:55
  });
  it('warns when it is close and stays calm when it is not', () => {
    expect(check('2026-05-04T23:20', '00:32')).toMatchObject({ level: 'close', text: expect.stringContaining('27 min') });
    expect(check('2026-05-04T21:00', '00:32')?.level).toBe('ok');
  });
  it('does not treat an early morning start as missing last night’s service', () => {
    expect(check('2026-05-05T05:00', '00:32')?.level).toBe('ok');
  });
  it('says when it cannot compare', () => {
    expect(lastTransitCheck(transfer({ lastTransit: '00:32' }), [])?.level).toBe('unknown');
    expect(lastTransitCheck(transfer(), [])).toBeNull();
  });
});

describe('cards for right now', () => {
  const there = transfer({ id: 'there', anchor: before });
  const away = transfer({ id: 'away', anchor: after });
  const at = (local: string, tz: string) => toMs({ local, tz });
  it('shows the way there before, and the way out during and after', () => {
    const show = (now: number, next: typeof flight | null) => transfersNow([there, away], [flight], next, now).map((x) => x.transfer.id);
    expect(show(at('2026-05-04T09:00', 'Europe/Budapest'), flight)).toEqual(['there']);
    expect(show(at('2026-05-04T14:30', 'Europe/London'), null)).toEqual(['away']);
    expect(show(at('2026-05-04T17:00', 'Europe/London'), null)).toEqual(['away']);
    expect(show(at('2026-05-04T19:00', 'Europe/London'), null)).toEqual([]);
  });
  it('ignores cancelled bookings', () => {
    const off = { ...flight, status: 'cancelled' as const };
    expect(transfersNow([there], [off], off, at('2026-05-04T09:00', 'Europe/Budapest'))).toEqual([]);
  });
});

describe('map links', () => {
  it('escapes names so they cannot change the link', () => {
    const [google, , geo] = mapLinks({ ...place('Bar & Grill #1', 'HU'), address: 'Fő utca 1' });
    expect(google!.href).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent('Bar & Grill #1, Fő utca 1, Hungary')}`);
    expect(geo!.href).toMatch(/^geo:0,0\?q=Bar%20%26%20Grill%20%231/);
  });
  it('prefers coordinates and offers nothing for an empty place', () => {
    expect(mapLinks({ ...place('Pier'), coords: '47.5003, 19.0839' })[0]!.href).toContain('47.5003%2C19.0839');
    expect(mapLinks(place('', 'HU'))).toEqual([]);
  });
  it('rejects impossible coordinates', () => {
    expect(parseCoords('91, 10')).toBeNull();
    expect(parseCoords('47.5')).toBeNull();
    expect(parseCoords('-33.86, 151.2')).toEqual({ lat: -33.86, lng: 151.2 });
  });
});

it('has a phrase for every language it suggests', () => {
  const suggested = countries.flatMap((c) => languagesFor(c.code));
  expect(suggested.filter((l) => !phraseFor(l))).toEqual([]);
  expect(languages.every((l) => l.name && l.name !== l.code)).toBe(true);
});
