import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { expect, it } from 'vitest';
import { TravelDb } from '../src/db/db';
import { aiSchema, bookingSchema, settingsSchema, transferSchema, watchOutSchema, type Transfer } from '../src/db/schema';
import { transfer, watchOut } from './fixtures';

/** Rows exactly as the first published version saved them. */
const oldPlace = (name: string) => ({ name, address: '', country: 'HU', detail: '' });
const oldBooking = {
  id: 'b1', tripId: 't1', type: 'train', status: 'confirmed', title: 'Vienna to Budapest', operator: '', reference: 'ABC123',
  start: { local: '2026-05-02T09:42', tz: 'Europe/Vienna' }, end: null, from: oldPlace('Vienna'), to: oldPlace('Budapest'),
  serviceNumber: '', ticketNumber: '', seat: '', car: '', platform: '', gate: '', phone: '', instructions: '',
  changeDeadline: null, notes: 'mine', createdAt: 1, updatedAt: 1,
};
const oldSettings = {
  id: 'app', homeTz: 'Europe/Vienna', showHomeTime: true, theme: 'dark', highContrast: false,
  limits: { domestic: 45, border: 120, ground: 20 }, currentTripId: 't1',
};

it('keeps every trip, booking and file when an installed app updates from version 1', async () => {
  const old = new Dexie('upgrade-test');
  old.version(1).stores({
    trips: 'id', legs: 'id, tripId', bookings: 'id, tripId',
    attachments: 'id, tripId, [ownerType+ownerId]', attachmentBytes: 'id', settings: 'id',
  });
  const bytes = new Uint8Array([37, 80, 68, 70, 0, 255]);
  await old.table('trips').put({ id: 't1', title: 'Trip' });
  await old.table('bookings').bulkPut([oldBooking, { ...oldBooking, id: 'b2', type: 'stay', to: null }]);
  await old.table('attachments').put({ id: 'a1', tripId: 't1', ownerType: 'booking', ownerId: 'b1' });
  await old.table('attachmentBytes').put({ id: 'a1', data: bytes.buffer });
  await old.table('settings').put(oldSettings);
  old.close();

  const db = new TravelDb('upgrade-test');
  await db.open();
  expect(db.verno).toBe(4);
  expect(await db.attachments.get('a1')).toMatchObject({ ownerId: 'b1', tags: [], checked: null, updatedAt: 0 });
  expect(await db.trips.get('t1')).toEqual({ id: 't1', title: 'Trip', noSheet: [] });
  const [b1, b2] = await db.bookings.orderBy('id').toArray();
  expect(b1).toEqual({ ...oldBooking, from: { ...oldBooking.from, coords: '' }, to: { ...oldBooking.to, coords: '' } });
  expect(bookingSchema.safeParse(b1).success).toBe(true);
  expect(b2!.to).toBeNull();
  expect(new Uint8Array((await db.attachmentBytes.get('a1'))!.data)).toEqual(bytes);
  expect(settingsSchema.parse(await db.settings.get('app'))).toEqual({ ...oldSettings, handOverEntryId: null, lastBackupAt: null, ai: aiSchema.parse({}) });
  // Nobody gets AI without asking for it.
  expect(aiSchema.parse({}).mode).toBe('off');
  expect(await db.transfers.count()).toBe(0);
  await db.delete();
});

it('adds the marks for AI drafts to cards and watch-outs from version 3', async () => {
  const old = new Dexie('upgrade-test-3');
  old.version(3).stores({
    trips: 'id', legs: 'id, tripId', bookings: 'id, tripId',
    attachments: 'id, tripId, [ownerType+ownerId]', attachmentBytes: 'id', settings: 'id',
    transfers: 'id, tripId', borderEntries: 'id, tripId', documents: 'id', watchOuts: 'id, tripId', countryInfo: 'id', checks: 'id, tripId',
  });
  await old.open();
  const { extra: _a, extraMeaning: _b, aiDraft: _c, ...driver } = transfer({ driver: { lang: 'hu', name: 'Hotel', address: 'Példa utca 12' } as Transfer['driver'] }).driver;
  const card = { ...transfer(), driver };
  const { aiDraft: _d, ...tip } = watchOut('w', { kind: 'country', id: 'HU' });
  await old.table('transfers').put(card);
  await old.table('watchOuts').put(tip);
  old.close();

  const db = new TravelDb('upgrade-test-3');
  await db.open();
  const saved = await db.transfers.get('x1');
  expect(saved).toEqual({ ...card, driver: { ...driver, extra: '', extraMeaning: '', aiDraft: false } });
  expect(transferSchema.safeParse(saved).success).toBe(true);
  expect(watchOutSchema.parse(await db.watchOuts.get('w'))).toEqual({ ...tip, aiDraft: false });
  await db.delete();
});
