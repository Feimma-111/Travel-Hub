import { describe, expect, it } from 'vitest';
import { zoneAfterCountryChange } from '../src/lib/places';
import {
  clockChangeIssue, daysBetween, formatDuration, fromMs, homeTime, offsetLabel, toMs, zoneCity,
} from '../src/lib/time';

const at = (local: string, tz: string) => ({ local, tz });
const HOUR = 3_600_000;

describe('time zones', () => {
  it('measures a flight that lands before it took off on the calendar', () => {
    const depart = at('2026-05-02T18:00', 'Asia/Tokyo');
    const arrive = at('2026-05-02T11:30', 'America/Los_Angeles');
    expect(toMs(arrive) - toMs(depart)).toBe(9.5 * HOUR);
  });

  it('loses an hour overnight when clocks go forward', () => {
    const depart = at('2026-03-28T22:00', 'Europe/Vienna');
    const arrive = at('2026-03-29T06:00', 'Europe/Vienna');
    expect(toMs(arrive) - toMs(depart)).toBe(7 * HOUR);
  });

  it('gains an hour overnight when clocks go back', () => {
    const depart = at('2026-10-24T22:00', 'Europe/Vienna');
    const arrive = at('2026-10-25T06:00', 'Europe/Vienna');
    expect(toMs(arrive) - toMs(depart)).toBe(9 * HOUR);
  });

  it('spots times that do not exist or happen twice', () => {
    expect(clockChangeIssue(at('2026-03-29T02:30', 'Europe/Vienna'))).toBe('skipped');
    expect(clockChangeIssue(at('2026-10-25T02:30', 'Europe/Vienna'))).toBe('repeated');
    expect(clockChangeIssue(at('2026-05-01T02:30', 'Europe/Vienna'))).toBeNull();
  });

  it('labels offsets, including part-hour zones and clock changes', () => {
    expect(offsetLabel(at('2026-01-10T12:00', 'Europe/Vienna'))).toBe('UTC+1');
    expect(offsetLabel(at('2026-07-10T12:00', 'Europe/Vienna'))).toBe('UTC+2');
    expect(offsetLabel(at('2026-07-10T12:00', 'Asia/Kathmandu'))).toBe('UTC+5:45');
    expect(offsetLabel(at('2026-01-10T12:00', 'America/St_Johns'))).toBe('UTC−3:30');
    expect(offsetLabel(at('2026-01-10T12:00', 'Europe/London'))).toBe('UTC');
  });

  it('shows home time with a day shift, and nothing when it matches', () => {
    expect(homeTime(at('2026-05-02T07:00', 'Asia/Tokyo'), 'America/New_York')).toEqual({ time: '18:00', dayShift: -1 });
    expect(homeTime(at('2026-05-02T07:00', 'Europe/Vienna'), 'Europe/Berlin')).toBeNull();
  });

  it('round-trips through an instant', () => {
    const t = at('2026-05-02T07:05', 'Asia/Kathmandu');
    expect(fromMs(toMs(t), t.tz)).toEqual(t);
  });
});

describe('formatting', () => {
  it('rounds durations down', () => {
    expect(formatDuration(59 * 60_000 + 59_000)).toBe('59 min');
    expect(formatDuration(135 * 60_000)).toBe('2 h 15 min');
    expect(formatDuration(26 * HOUR)).toBe('1 day 2 h');
  });
  it('counts calendar days and names zones', () => {
    expect(daysBetween('2026-02-27', '2026-03-02')).toBe(3);
    expect(zoneCity('America/Argentina/Buenos_Aires')).toBe('Buenos Aires');
  });
});

it('fills in the time zone of a country only when there is no choice to make', () => {
  expect(zoneAfterCountryChange('HU', '')).toBe('Europe/Budapest');
  // Two zones that always show the same time.
  expect(zoneAfterCountryChange('DE', '')).toBe('Europe/Berlin');
  // Madrid and the Canary Islands, or New York and Honolulu.
  expect(zoneAfterCountryChange('ES', '')).toBe('');
  expect(zoneAfterCountryChange('US', '')).toBe('');
  expect(zoneAfterCountryChange('US', 'America/Chicago')).toBe('America/Chicago');
});
