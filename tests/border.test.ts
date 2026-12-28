import { describe, expect, it } from 'vitest';
import type { Attachment } from '../src/db/schema';
import {
  borderFindings, insuranceGaps, missingEntries, monthsAndDays, onwardProof, passportFinding, sheetFileIds, stayProof,
  suggestEntries, totalDays, verifiedFinding, type BorderData,
} from '../src/lib/border';
import { booking, doc, entry, leg, place } from './fixtures';

const file = (id: string, ownerId: string) => ({ id, ownerId }) as Attachment;
const fly = (from: string, to: string, day: string, extra = {}) =>
  booking('flight', `${day}T10:00 Europe/Vienna`, `${day}T12:00 Europe/Vienna`, { from: place('X', from), to: place('Y', to), ...extra });
const stay = (country: string, from: string, to: string, extra = {}) =>
  booking('stay', `${from}T15:00 Europe/Vienna`, `${to}T11:00 Europe/Vienna`, { from: place('Hotel', country), to: null, ...extra });

describe('passport', () => {
  it('flags under 3 and under 6 months after leaving, counted in calendar months', () => {
    const left = (expires: string | null) => passportFinding(expires, '2026-05-10')?.title ?? null;
    expect(left('2026-05-09')).toBe('Expires before you leave');
    expect(left('2026-08-09')).toBe('Under 3 months left after you leave');
    expect(left('2026-08-10')).toBe('Under 6 months left after you leave');
    expect(left('2026-11-10')).toBeNull();
    expect(left(null)).toBe('No expiry date');
  });
  it('writes the time left in words', () => {
    expect(monthsAndDays('2026-05-10', '2026-08-12')).toBe('3 months, 2 days');
    expect(monthsAndDays('2026-05-10', '2028-06-10')).toBe('2 years, 1 month');
  });
});

describe('visits', () => {
  const legs = [leg('Vienna', 'AT', '2026-05-01', '2026-05-02'), leg('Graz', 'AT', '2026-05-02', '2026-05-04'), leg('Budapest', 'HU', '2026-05-04', '2026-05-06'), leg('Linz', 'AT', '2026-05-06', '2026-05-08')];
  it('joins stops in one country and keeps a second visit apart', () => {
    expect(suggestEntries(legs).map((v) => [v.country, v.arriveDate, v.departDate, v.nextDestination])).toEqual([
      ['AT', '2026-05-01', '2026-05-04', 'Hungary'], ['HU', '2026-05-04', '2026-05-06', 'Austria'], ['AT', '2026-05-06', '2026-05-08', ''],
    ]);
  });
  it('offers only visits with no sheet', () => {
    expect(missingEntries(legs, [entry('HU', '2026-05-04', '2026-05-06')]).map((v) => v.arriveDate)).toEqual(['2026-05-01', '2026-05-06']);
  });
  it('stops asking about countries that need no sheet', () => {
    expect(missingEntries(legs, [], ['AT']).map((v) => v.country)).toEqual(['HU']);
  });
  it('counts the first and last day', () => expect(totalDays(entry('HU', '2026-05-04', '2026-05-06'))).toBe(3));
});

describe('proofs', () => {
  const hungary = entry('HU', '2026-05-04', '2026-05-08');
  it('finds the first live booking that leaves the country', () => {
    const inside = fly('HU', 'HU', '2026-05-05');
    const cancelled = fly('HU', 'GB', '2026-05-06', { status: 'cancelled' });
    const unknown = fly('HU', '', '2026-05-06');
    const out = fly('HU', 'GB', '2026-05-08');
    expect(onwardProof(hungary, [out, unknown, cancelled, inside])?.id).toBe(out.id);
    expect(onwardProof(hungary, [unknown, cancelled])).toBeNull();
    expect(onwardProof({ ...hungary, onwardBookingId: unknown.id }, [out, unknown])?.id).toBe(unknown.id);
  });
  it('lists nights with no bed', () => {
    const { stays, openNights } = stayProof(hungary, [stay('HU', '2026-05-04', '2026-05-06'), stay('GB', '2026-05-06', '2026-05-08'), stay('HU', '2026-05-07', '2026-05-08', { status: 'cancelled' })]);
    expect(stays).toHaveLength(1);
    expect(openNights).toEqual(['2026-05-06', '2026-05-07']);
  });
  it('finds gaps between insurance policies', () => {
    const policies = [doc('insurance', { validFrom: '2026-05-01', expires: '2026-05-04' }), doc('insurance', { validFrom: '2026-05-06', expires: '2026-05-07' }), doc('insurance', { validFrom: '2026-05-01' })];
    expect(insuranceGaps(policies, '2026-05-03', '2026-05-08')).toEqual([{ from: '2026-05-05', to: '2026-05-05' }, { from: '2026-05-08', to: '2026-05-08' }]);
  });
  it('treats an old check of the rules as not checked', () => {
    expect(verifiedFinding(null, '2026-05-04', '2026-05-01', 'Rules')?.title).toBe('Rules not checked');
    expect(verifiedFinding('2026-01-01', '2026-05-04', '2026-05-01', 'Rules')?.title).toBe('Rules checked 120 days ago');
    expect(verifiedFinding('2026-04-20', '2026-05-04', '2026-05-01', 'Rules')).toBeNull();
    expect(verifiedFinding('2026-04-20', '2026-05-04', '2026-09-01', 'Rules')).toBeNull();
  });
});

describe('a whole sheet', () => {
  const sheet = entry('HU', '2026-05-04', '2026-05-08', { rulesVerified: '2026-04-20' });
  const out = fly('HU', 'GB', '2026-05-08');
  const hotel = stay('HU', '2026-05-04', '2026-05-08');
  const other = fly('GB', 'US', '2026-05-20');
  const data: BorderData = {
    bookings: [out, hotel, other],
    documents: [doc('passport', { expires: '2030-01-01' }), doc('insurance', { validFrom: '2026-05-01', expires: '2026-05-31' }), doc('visa', { countries: ['US'] })],
    attachments: [file('f-out', out.id), file('f-hotel', hotel.id), file('f-other', other.id), file('f-funds', sheet.id), file('f-trip', 't1')],
    documentFiles: [file('f-pass', 'd-passport'), file('f-visa', 'd-visa')],
  };
  it('has nothing to report when complete', () => expect(borderFindings(sheet, data, '2026-05-01')).toEqual([]));
  it('reports everything missing from an empty one', () => {
    const titles = borderFindings(entry('HU', '2026-05-04', '2026-05-08'), { bookings: [], documents: [], attachments: [], documentFiles: [] }, '2026-05-01').map((f) => f.title);
    expect(titles).toEqual(['No passport or ID added', 'Entry rules not checked', 'No onward or return booking', '4 nights with no stay booked', 'No travel insurance added']);
  });
  it('lets you wave away a gap you do not have, but never an expired passport or unread rules', () => {
    const none = { bookings: [], documents: [doc('passport', { expires: '2026-05-05' })], attachments: [], documentFiles: [] };
    const all = ['insurance', 'nights', 'onward', 'rules', 'expiry:d-passport'];
    const left = borderFindings(entry('HU', '2026-05-04', '2026-05-08', { notNeeded: all }), none, '2026-05-01').map((f) => f.id);
    expect(left).toEqual(['expiry:d-passport', 'rules']);
  });
  it('opens only files that belong to it', () => {
    expect([...sheetFileIds(sheet, data)].sort()).toEqual(['f-funds', 'f-hotel', 'f-out', 'f-pass']);
  });
});
