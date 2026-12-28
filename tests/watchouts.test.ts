import { expect, it } from 'vitest';
import type { Check } from '../src/db/schema';
import { tripSchema } from '../src/db/schema';
import { automaticItems, manualItems, readiness } from '../src/lib/readiness';
import { forBooking, forBorder, forCountry, forTransfer } from '../src/lib/watchouts';
import { booking, entry, leg, place, transfer, watchOut } from './fixtures';

const legs = [leg('Budapest', 'HU', '2026-05-01', '2026-05-04'), leg('Eger', 'HU', '2026-05-10', '2026-05-12')];
const train = booking('train', '2026-05-02T09:00 Europe/Budapest', '2026-05-02T11:00 Europe/Budapest', { from: place('A', 'HU'), to: place('B', 'HU') });
const card = transfer({ from: place('A', 'HU'), anchor: { kind: 'before', id: train.id } });
const all = [
  watchOut('validate', { kind: 'country', id: 'HU' }),
  watchOut('info only', { kind: 'country', id: 'HU' }, { severity: 'info' }),
  watchOut('city now', { kind: 'city', id: 'Budapest' }, { severity: 'important' }),
  watchOut('city later', { kind: 'city', id: 'Eger' }),
  watchOut('at border', { kind: 'country', id: 'HU' }, { phase: 'border' }),
  watchOut('other country', { kind: 'country', id: 'GB' }),
  watchOut('own', { kind: 'booking', id: train.id }, { severity: 'info' }),
  watchOut('card', { kind: 'transfer', id: 'x1' }, { severity: 'info' }),
];
const ids = (list: { id: string }[]) => list.map((w) => w.id);

it('shows a booking its own notes and the serious ones for that place and day', () => {
  expect(ids(forBooking(train, all, legs))).toEqual(['validate', 'city now', 'own']);
});
it('shows a transfer card the same, in transit only', () => {
  expect(ids(forTransfer(card, all, legs, train))).toEqual(['validate', 'city now', 'card']);
});
it('shows border notes on the sheet and everything on the country page', () => {
  expect(ids(forBorder(entry('HU', '2026-05-01', '2026-05-04'), all, legs))).toEqual(['at border']);
  expect(ids(forCountry('HU', all, legs))).toEqual(['validate', 'city later', 'at border', 'city now', 'info only']);
});

it('works out the checklist from the trip and keeps ticks you made', () => {
  const trip = tripSchema.parse({ id: 't1', title: 'T', startDate: '2026-05-01', endDate: '2026-05-12', createdAt: 0, updatedAt: 0 });
  const checks: Check[] = [
    { id: 't1:maps', tripId: 't1', label: 'x', done: true, createdAt: 0 },
    { id: 'mine', tripId: 't1', label: 'Water the plants', done: false, createdAt: 1 },
  ];
  const data = { trip, legs, checks, bookings: [train], borderEntries: [], documents: [], attachments: [], documentFiles: [], transfers: [], watchOuts: [] };
  const now = Date.parse('2026-04-01');
  expect(automaticItems(data, '2026-04-01', now, null).map((i) => i.done)).toEqual([false, false, false, false, false]);
  expect(automaticItems(data, '2026-04-01', now, null)[2]!.detail).toContain(train.title);
  // Used tickets no longer need a file.
  expect(automaticItems(data, '2026-06-01', Date.parse('2026-06-01'), null)[2]!.done).toBe(true);
  expect(manualItems(data).map((i) => [i.label, i.done])).toContainEqual(['Water the plants', false]);
  expect(readiness(data, '2026-04-01', now, null)).toEqual({ done: 1, total: 9 });
  // A backup counts until something changes after it.
  const backup = (at: number) => automaticItems({ ...data, trip: { ...trip, updatedAt: 500 } }, '2026-04-01', now, at).find((i) => i.id === 'backup')!.done;
  expect([backup(499), backup(500)]).toEqual([false, true]);
});
