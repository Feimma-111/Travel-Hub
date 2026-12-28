import Dexie, { type EntityTable } from 'dexie';
import type { Attachment, Booking, Leg, Settings, Trip } from './schema';

export type AttachmentBytes = { id: string; data: ArrayBuffer };

export class TravelDb extends Dexie {
  trips!: EntityTable<Trip, 'id'>;
  legs!: EntityTable<Leg, 'id'>;
  bookings!: EntityTable<Booking, 'id'>;
  attachments!: EntityTable<Attachment, 'id'>;
  attachmentBytes!: EntityTable<AttachmentBytes, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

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
  }
}

export const db = new TravelDb();
