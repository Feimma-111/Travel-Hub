import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/db';
import {
  addAttachment, checkAttachment, deleteBooking, deleteTrip, getSettings, saveBooking, saveTrip, updateSettings,
} from '../src/db/repo';
import { tripSchema } from '../src/db/schema';
import { booking } from './fixtures';

const pdf = () => new TextEncoder().encode('%PDF-1.4 ticket \u0000\u00ff').buffer as ArrayBuffer;
const trip = tripSchema.parse({
  id: 't1', title: 'Trip', startDate: '2026-05-01', endDate: '2026-05-09', createdAt: 0, updatedAt: 0,
});
const attach = (ownerId: string, data = pdf()) =>
  addAttachment({ tripId: 't1', ownerType: 'booking', ownerId, category: 'ticket', name: 'ticket.pdf', data });

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('attachments', () => {
  it('stores bytes unchanged', async () => {
    const saved = await attach('b1');
    const stored = await db.attachmentBytes.get(saved.id);
    expect(new Uint8Array(stored!.data)).toEqual(new Uint8Array(pdf()));
    expect(await checkAttachment(saved)).toBe('ok');
  });

  it('detects damaged and missing files', async () => {
    const saved = await attach('b1');
    const data = pdf();
    new Uint8Array(data)[8] = 0;
    await db.attachmentBytes.put({ id: saved.id, data });
    expect(await checkAttachment(saved)).toBe('damaged');
    await db.attachmentBytes.delete(saved.id);
    expect(await checkAttachment(saved)).toBe('missing');
  });

  it('refuses unsupported, empty and unreadable files', async () => {
    await expect(attach('b1', new TextEncoder().encode('<svg></svg>').buffer as ArrayBuffer)).rejects.toThrow('not a PDF');
    await expect(attach('b1', new ArrayBuffer(0))).rejects.toThrow('empty');
    const unreadable = addAttachment(
      { tripId: 't1', ownerType: 'trip', ownerId: 't1', category: 'misc', name: 'x.pdf', data: pdf() },
      async () => { throw new Error('locked'); },
    );
    await expect(unreadable).rejects.toThrow('locked');
    expect(await db.attachments.count()).toBe(0);
  });
});

describe('deleting', () => {
  it('removes a booking with its files and leaves others alone', async () => {
    const [a, b] = [booking('train', '2026-05-02T09:00 Europe/Vienna', null), booking('bus', '2026-05-03T09:00 Europe/Vienna', null)];
    await saveBooking(a);
    await saveBooking(b);
    await attach(a.id);
    const kept = await attach(b.id);
    await deleteBooking(a.id);
    expect(await db.bookings.toCollection().primaryKeys()).toEqual([b.id]);
    expect(await db.attachmentBytes.toCollection().primaryKeys()).toEqual([kept.id]);
  });

  it('removes everything in a trip', async () => {
    await saveTrip(trip, []);
    await updateSettings({ currentTripId: 't1' });
    const a = booking('train', '2026-05-02T09:00 Europe/Vienna', null);
    await saveBooking(a);
    await attach(a.id);
    await deleteTrip('t1');
    const counts = await Promise.all([db.trips, db.bookings, db.attachments, db.attachmentBytes].map((t) => t.count()));
    expect(counts).toEqual([0, 0, 0, 0]);
    expect((await getSettings()).currentTripId).toBeNull();
  });
});

describe('validation', () => {
  it('rejects a trip that ends before it starts', async () => {
    await expect(saveTrip({ ...trip, endDate: '2026-04-01' }, [])).rejects.toThrow();
    expect(await db.trips.count()).toBe(0);
  });
  it('rejects an unknown time zone', () => {
    const bad = { ...booking('train', '2026-05-02T09:00 Europe/Vienna', null), start: { local: '2026-05-02T09:00', tz: 'Mars/Base' } };
    expect(() => saveBooking(bad)).toThrow('Choose the time zone');
  });
});
