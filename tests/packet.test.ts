import { expect, it } from 'vitest';
import { countryInfoSchema, tripSchema } from '../src/db/schema';
import type { TripData } from '../src/lib/hooks';
import { buildPacket, fileSlug, packetMarkdown } from '../src/lib/packet';
import { booking, doc, leg, place, step, transfer, watchOut } from './fixtures';

const trip = tripSchema.parse({ id: 't1', title: 'Spring *trip*', startDate: '2026-05-01', endDate: '2026-05-09', notes: 'SECRET trip', createdAt: 0, updatedAt: 0 });
const data: TripData = {
  trip, legs: [leg('Budapest', 'HU', '2026-05-01', '2026-05-04'), leg('London', 'GB', '2026-05-04', '2026-05-09')],
  bookings: [
    booking('train', '2026-05-01T09:42 Europe/Vienna', '2026-05-01T12:19 Europe/Budapest', { title: 'To Budapest', reference: 'ABC_123', platform: '7', notes: 'SECRET booking' }),
    booking('stay', '2026-05-01T15:00 Europe/Budapest', '2026-05-04T11:00 Europe/Budapest', { from: { ...place('Hotel <b>One</b>', 'HU'), address: 'Utca 1' }, to: null, phone: '+36 1' }),
    booking('bus', '2026-05-01T08:00 Europe/Vienna', null, { title: 'Cancelled bus', status: 'cancelled' }),
    booking('bus', '2026-05-01T08:00 Europe/Vienna', null, { title: 'Spare bus', status: 'backup' }),
  ],
  transfers: [transfer({ title: 'To the hotel', steps: [{ ...step('ride', 8), text: 'Get off', line: 'Line 4', stops: 4 }], lastTransit: '23:30' })],
  documents: [doc('passport', { holder: 'Sam Sample', number: 'P-NUMBER', notes: 'SECRET doc' }), doc('insurance', { issuer: 'Insurer', number: 'POL-1', emergencyPhone: '+99 1' })],
  watchOuts: [watchOut('Stamp it', { kind: 'country', id: 'HU' }), watchOut('Just so you know', { kind: 'country', id: 'HU' }, { severity: 'info' })],
  attachments: [], documentFiles: [], borderEntries: [], checks: [],
};
const hungary = countryInfoSchema.parse({ id: 'HU', emergency: '000', embassyPhone: '+36 2', updatedAt: 0 });
const text = (documentNumbers = true) => packetMarkdown(buildPacket(data, [hungary], { documentNumbers }), 'today');

it('puts what you need without a phone on paper, and leaves private notes out', () => {
  for (const wanted of ['Hungary', '**Emergency:** 000', '**24-hour help line:** +99 1', 'POL-1', 'Sam Sample', 'P-NUMBER', '**Reference:** ABC\\_123', 'Fri 1 May, 09:42 (Vienna time)', '**Platform:** 7', '1. Get off (Line 4, 4 stops, 8 min)', '**Last service:** 23:30', 'Stamp it']) expect(text()).toContain(wanted);
  for (const kept of ['SECRET', 'Cancelled bus', 'Spare bus', 'Just so you know']) expect(text()).not.toContain(kept);
});
it('lists directions in the order you travel, and says what a detail is', () => {
  const [train, hotel] = data.bookings;
  const flight = booking('flight', '2026-05-04T13:35 Europe/Budapest', '2026-05-04T15:15 Europe/London', { from: { ...place('Airport', 'HU'), detail: '2B' } });
  const go = (title: string, kind: 'before' | 'after' | 'none', id = '') => transfer({ id: title, title, anchor: { kind, id } });
  const trip = { ...data, bookings: [train!, hotel!, flight], transfers: [go('Any time', 'none'), go('To the airport', 'before', flight.id), go('From the train', 'after', train!.id), go('To the train', 'before', train!.id)] };
  const { sections } = buildPacket(trip, [], { documentNumbers: true });
  const items = (title: string) => sections.find((s) => s.title === title)!.items;
  expect(items('Getting around').map((i) => i.title)).toEqual(['To the train', 'From the train', 'To the airport', 'Any time']);
  expect(items('Travel plan')[1]!.facts).toContainEqual(['From', 'Airport (Terminal: 2B), Hungary']);
});
it('leaves a line to write on where a number is missing, and never makes one up', () => {
  const uk = text().split('### United Kingdom')[1]!.split('###')[0]!;
  expect(uk).toContain('**Emergency number:** ____');
  expect(uk).toContain('**Embassy phone:** ____');
  expect(uk).not.toMatch(/\d/);
});
it('can leave out document numbers, but keeps the policy number you need for help', () => {
  expect(text(false)).not.toContain('P-NUMBER');
  expect(text(false)).toContain('Sam Sample');
  expect(text(false)).toContain('POL-1');
});
it('keeps symbols in names from turning into formatting', () => {
  expect(text()).toContain('# Spring \\*trip\\*');
  expect(text()).toContain('Hotel \\<b\\>One\\</b\\>');
});
it('makes safe file names', () => {
  expect([fileSlug('Zürich & Köln 2026'), fileSlug('東京'), fileSlug('../etc')]).toEqual(['zurich-koln-2026', 'trip', 'etc']);
});
