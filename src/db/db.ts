import Dexie, { type EntityTable } from 'dexie';
import type {
  Attachment, BorderEntry, Booking, Check, CountryInfo, Leg, Settings, Transfer, TravelerDocument, Trip, WatchOut,
} from './schema';

export type AttachmentBytes = { id: string; data: ArrayBuffer };

export class TravelDb extends Dexie {
  trips!: EntityTable<Trip, 'id'>;
  legs!: EntityTable<Leg, 'id'>;
  bookings!: EntityTable<Booking, 'id'>;
  attachments!: EntityTable<Attachment, 'id'>;
  attachmentBytes!: EntityTable<AttachmentBytes, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  transfers!: EntityTable<Transfer, 'id'>;
  borderEntries!: EntityTable<BorderEntry, 'id'>;
  documents!: EntityTable<TravelerDocument, 'id'>;
  watchOuts!: EntityTable<WatchOut, 'id'>;
  countryInfo!: EntityTable<CountryInfo, 'id'>;
  checks!: EntityTable<Check, 'id'>;

  constructor(name = 'travel-hub') {
    super(name);
    this.version(1).stores({
      trips: 'id',
      legs: 'id, tripId',
      bookings: 'id, tripId',
      attachments: 'id, tripId, [ownerType+ownerId]',
      attachmentBytes: 'id',
      settings: 'id',
    });
    // Never edit a published version. Phones already hold data in it.
    this.version(2)
      .stores({
        transfers: 'id, tripId',
        borderEntries: 'id, tripId',
        documents: 'id',
        watchOuts: 'id, tripId',
        countryInfo: 'id',
        checks: 'id, tripId',
      })
      .upgrade(async (tx) => {
        await tx.table<Trip>('trips').toCollection().modify((t) => { t.noSheet ??= []; });
        await tx.table<Booking>('bookings').toCollection().modify((b) => {
          b.from.coords ??= '';
          if (b.to) b.to.coords ??= '';
        });
      });
    this.version(3).stores({}).upgrade((tx) =>
      tx.table<Attachment>('attachments').toCollection().modify((a) => {
        a.tags ??= [];
        a.checked ??= null;
        a.updatedAt ??= 0;
      }));
    this.version(4).stores({}).upgrade(async (tx) => {
      await tx.table<Transfer>('transfers').toCollection().modify((t) => {
        t.driver = { ...t.driver, extra: t.driver.extra ?? '', extraMeaning: t.driver.extraMeaning ?? '', aiDraft: t.driver.aiDraft ?? false };
      });
      await tx.table<WatchOut>('watchOuts').toCollection().modify((w) => { w.aiDraft ??= false; });
    });
  }
}

export const db = new TravelDb();
