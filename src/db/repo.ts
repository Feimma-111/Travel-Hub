import { db } from './db';
import {
  attachmentSchema,
  bookingSchema,
  legSchema,
  settingsSchema,
  tripSchema,
  type Attachment,
  type AttachmentCategory,
  type Booking,
  type Leg,
  type Settings,
  type Trip,
} from './schema';
import { deviceTz } from '../lib/time';
import { newId } from '../lib/ids';
import { FileError, MAX_FILE_BYTES, formatBytes, sha256, sniffMime } from '../lib/files';

export const defaultSettings = (): Settings => settingsSchema.parse({ id: 'app', homeTz: deviceTz() });

export const getSettings = async (): Promise<Settings> => (await db.settings.get('app')) ?? defaultSettings();

export const updateSettings = (patch: Partial<Omit<Settings, 'id'>>) =>
  db.transaction('rw', db.settings, async () => {
    await db.settings.put(settingsSchema.parse({ ...(await getSettings()), ...patch }));
  });

/** Saves a trip and replaces its legs in one step. */
export async function saveTrip(trip: Trip, legs: Leg[]): Promise<void> {
  const validTrip = tripSchema.parse({ ...trip, updatedAt: Date.now() });
  const validLegs = legs.map((leg) => legSchema.parse({ ...leg, tripId: trip.id }));
  await db.transaction('rw', db.trips, db.legs, async () => {
    await db.trips.put(validTrip);
    await db.legs.where('tripId').equals(trip.id).delete();
    await db.legs.bulkPut(validLegs);
  });
}

export const deleteTrip = (tripId: string) =>
  db.transaction('rw', [db.trips, db.legs, db.bookings, db.attachments, db.attachmentBytes, db.settings], async () => {
    const files = await db.attachments.where('tripId').equals(tripId).primaryKeys();
    await db.attachmentBytes.bulkDelete(files);
    await db.attachments.bulkDelete(files);
    await db.bookings.where('tripId').equals(tripId).delete();
    await db.legs.where('tripId').equals(tripId).delete();
    await db.trips.delete(tripId);
    const settings = await db.settings.get('app');
    if (settings?.currentTripId === tripId) await db.settings.update('app', { currentTripId: null });
  });

export const saveBooking = (booking: Booking) =>
  db.bookings.put(bookingSchema.parse({ ...booking, updatedAt: Date.now() }));

export const deleteBooking = (bookingId: string) =>
  db.transaction('rw', db.bookings, db.attachments, db.attachmentBytes, async () => {
    const files = await db.attachments.where('[ownerType+ownerId]').equals(['booking', bookingId]).primaryKeys();
    await db.attachmentBytes.bulkDelete(files);
    await db.attachments.bulkDelete(files);
    await db.bookings.delete(bookingId);
  });

type NewAttachment = {
  tripId: string;
  ownerType: Attachment['ownerType'];
  ownerId: string;
  category: AttachmentCategory;
  name: string;
  data: ArrayBuffer;
};

/**
 * Stores a file, then reads it back and compares it with the original.
 * `canDisplay` should throw a FileError if this device cannot show the file.
 */
export async function addAttachment(
  input: NewAttachment,
  canDisplay?: (data: ArrayBuffer, mime: Attachment['mime']) => Promise<void>,
): Promise<Attachment> {
  const { data, ...details } = input;
  if (data.byteLength === 0) throw new FileError('This file is empty.');
  if (data.byteLength > MAX_FILE_BYTES) {
    throw new FileError(`This file is ${formatBytes(data.byteLength)}. The limit is ${formatBytes(MAX_FILE_BYTES)}.`);
  }
  const mime = sniffMime(data);
  if (!mime) throw new FileError('This is not a PDF, PNG, JPEG, WebP or GIF file. Take a screenshot and add that instead.');
  await canDisplay?.(data, mime);

  const attachment = attachmentSchema.parse({
    ...details,
    id: newId(),
    mime,
    size: data.byteLength,
    sha256: await sha256(data),
    createdAt: Date.now(),
  });

  try {
    await db.transaction('rw', db.attachments, db.attachmentBytes, async () => {
      await db.attachments.put(attachment);
      await db.attachmentBytes.put({ id: attachment.id, data });
    });
  } catch (error) {
    if (error instanceof Error && /quota/i.test(`${error.name} ${error.message}`)) {
      throw new FileError('This device is out of storage for the app. Free up some space and try again.');
    }
    throw error;
  }

  if ((await checkAttachment(attachment)) !== 'ok') {
    await deleteAttachment(attachment.id);
    throw new FileError('The file did not save correctly. Try adding it again.');
  }
  return attachment;
}

export async function checkAttachment(attachment: Attachment): Promise<'ok' | 'missing' | 'damaged'> {
  const stored = await db.attachmentBytes.get(attachment.id);
  if (!stored) return 'missing';
  if (stored.data.byteLength !== attachment.size) return 'damaged';
  if (attachment.sha256 && (await sha256(stored.data)) !== attachment.sha256) return 'damaged';
  return 'ok';
}

export const deleteAttachment = (attachmentId: string) =>
  db.transaction('rw', db.attachments, db.attachmentBytes, async () => {
    await db.attachmentBytes.delete(attachmentId);
    await db.attachments.delete(attachmentId);
  });
