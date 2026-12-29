import { db } from './db';
import {
  attachmentSchema,
  bookingSchema,
  borderEntrySchema,
  checkSchema,
  countryInfoSchema,
  documentSchema,
  legSchema,
  settingsSchema,
  transferSchema,
  tripSchema,
  watchOutSchema,
  type AiSettings,
  type Attachment,
  type AttachmentCategory,
  type Booking,
  type BorderEntry,
  type Check,
  type CountryInfo,
  type FileCheck,
  type Leg,
  type Settings,
  type Transfer,
  type TravelerDocument,
  type Trip,
  type WatchOut,
} from './schema';
import { deviceTz } from '../lib/time';
import { newId } from '../lib/ids';
import { FileError, MAX_FILE_BYTES, formatBytes, sha256, sniffMime } from '../lib/files';

export const defaultSettings = (): Settings => settingsSchema.parse({ id: 'app', homeTz: deviceTz() });

/** Parsed on the way out, so settings added in a newer version get their defaults. */
export async function getSettings(): Promise<Settings> {
  const saved = await db.settings.get('app');
  return saved ? settingsSchema.parse(saved) : defaultSettings();
}

export const updateSettings = (patch: Partial<Omit<Settings, 'id'>>) =>
  db.transaction('rw', db.settings, async () => {
    await db.settings.put(settingsSchema.parse({ ...(await getSettings()), ...patch }));
  });

export const updateAi = (patch: Partial<AiSettings>) =>
  db.transaction('rw', db.settings, async () => {
    const { ai } = await getSettings();
    await updateSettings({ ai: { ...ai, ...patch } });
  });

/** An address that has answered may be contacted without a tap from now on. */
export const rememberAddress = (url: string) =>
  db.transaction('rw', db.settings, async () => {
    const { ai } = await getSettings();
    if (!ai.known.includes(url)) await updateSettings({ ai: { ...ai, known: [...ai.known, url] } });
  });

/** Saves a trip and replaces its legs in one step. */
export async function saveTrip(trip: Trip, legs: Leg[]): Promise<void> {
  const validTrip = tripSchema.parse({ ...trip, updatedAt: Date.now() });
  const validLegs = legs.map((leg) => legSchema.parse({ ...leg, tripId: trip.id }));
  await db.transaction('rw', db.trips, db.legs, db.transfers, db.watchOuts, async () => {
    await db.trips.put(validTrip);
    await releaseRemovedLegs(trip.id, new Set(validLegs.map((l) => l.id)));
    await db.legs.where('tripId').equals(trip.id).delete();
    await db.legs.bulkPut(validLegs);
  });
}

/** Cards and watch-outs on a removed stop are kept, not lost with it. */
async function releaseRemovedLegs(tripId: string, kept: Set<string>): Promise<void> {
  const removed = new Map((await db.legs.where({ tripId }).toArray()).filter((l) => !kept.has(l.id)).map((l) => [l.id, l]));
  if (removed.size === 0) return;
  await db.transfers.where({ tripId }).modify((t) => {
    if (t.anchor.kind === 'leg' && removed.has(t.anchor.id)) t.anchor = { kind: 'none', id: '' };
  });
  await db.watchOuts.where({ tripId }).modify((w) => {
    const leg = w.scope.kind === 'city' ? removed.get(w.scope.id) : undefined;
    if (leg) w.scope = { kind: 'country', id: leg.country };
  });
}

export const deleteTrip = (tripId: string) =>
  db.transaction('rw', db.tables, async () => {
    const files = await db.attachments.where('tripId').equals(tripId).primaryKeys();
    await db.attachmentBytes.bulkDelete(files);
    await db.attachments.bulkDelete(files);
    await db.bookings.where('tripId').equals(tripId).delete();
    await Promise.all([db.legs, db.transfers, db.borderEntries, db.watchOuts, db.checks].map((t) => t.where('tripId').equals(tripId).delete()));
    await db.trips.delete(tripId);
    const settings = await db.settings.get('app');
    if (settings?.currentTripId === tripId) await db.settings.update('app', { currentTripId: null });
  });

export const saveBooking = (booking: Booking) =>
  db.bookings.put(bookingSchema.parse({ ...booking, updatedAt: Date.now() }));

type FileOwner = Exclude<Attachment['ownerType'], 'trip'>;

/** Call inside a transaction. */
async function deleteFilesOf(ownerType: FileOwner, ownerId: string): Promise<void> {
  const files = await db.attachments.where('[ownerType+ownerId]').equals([ownerType, ownerId]).primaryKeys();
  await db.attachmentBytes.bulkDelete(files);
  await db.attachments.bulkDelete(files);
}

const deleteWatchOutsOn = (kind: WatchOut['scope']['kind'], id: string) =>
  db.watchOuts.filter((w) => w.scope.kind === kind && w.scope.id === id).delete();

export const deleteBooking = (bookingId: string) =>
  db.transaction('rw', db.tables, async () => {
    await deleteFilesOf('booking', bookingId);
    await deleteWatchOutsOn('booking', bookingId);
    // Directions are still useful without the booking.
    await db.transfers
      .filter((t) => (t.anchor.kind === 'before' || t.anchor.kind === 'after') && t.anchor.id === bookingId)
      .modify({ anchor: { kind: 'none', id: '' } });
    await db.borderEntries.filter((e) => e.onwardBookingId === bookingId).modify({ onwardBookingId: null });
    await db.bookings.delete(bookingId);
  });

export const saveTransfer = (transfer: Transfer) =>
  db.transfers.put(transferSchema.parse({ ...transfer, updatedAt: Date.now() }));

export const deleteTransfer = (id: string) =>
  db.transaction('rw', db.tables, async () => {
    await deleteFilesOf('transfer', id);
    await deleteWatchOutsOn('transfer', id);
    await db.transfers.delete(id);
  });

export const saveBorderEntry = (entry: BorderEntry) =>
  db.borderEntries.put(borderEntrySchema.parse({ ...entry, updatedAt: Date.now() }));

/** Marks one gap on a sheet as not needed, or brings it back. */
export const setNotNeeded = (entryId: string, gap: string, off: boolean) =>
  db.borderEntries.where({ id: entryId }).modify((e) => { e.notNeeded = [...e.notNeeded.filter((g) => g !== gap), ...(off ? [gap] : [])]; e.updatedAt = Date.now(); });

export const setNoSheet = (tripId: string, country: string, off: boolean) =>
  db.trips.where({ id: tripId }).modify((t) => { t.noSheet = [...t.noSheet.filter((c) => c !== country), ...(off ? [country] : [])]; t.updatedAt = Date.now(); });

export const deleteBorderEntry = (id: string) =>
  db.transaction('rw', db.tables, async () => {
    await deleteFilesOf('border', id);
    await db.borderEntries.delete(id);
  });

export const saveDocument = (document: TravelerDocument) =>
  db.documents.put(documentSchema.parse({ ...document, updatedAt: Date.now() }));

export const deleteDocument = (id: string) =>
  db.transaction('rw', db.tables, async () => {
    await deleteFilesOf('document', id);
    await db.documents.delete(id);
  });

export const saveWatchOut = (watchOut: WatchOut) =>
  db.watchOuts.put(watchOutSchema.parse({ ...watchOut, updatedAt: Date.now() }));
export const deleteWatchOut = (id: string) => db.watchOuts.delete(id);

export const saveCountryInfo = (info: CountryInfo) =>
  db.countryInfo.put(countryInfoSchema.parse({ ...info, updatedAt: Date.now() }));

export const saveCheck = (check: Check) => db.checks.put(checkSchema.parse(check));
export const deleteCheck = (id: string) => db.checks.delete(id);

type NewAttachment = {
  tripId: string | null;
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
  await recordFileCheck(attachment.id, 'ok');
  return attachment;
}

export const recordFileCheck = (id: string, result: FileCheck['result']) =>
  db.attachments.update(id, { checked: { at: Date.now(), result } });

/** One tag per word or phrase, in the order typed. "Visa" and "visa" are the same tag. */
export function parseTags(typed: string): string[] {
  const tags = new Map<string, string>();
  for (const part of typed.split(/[,\n]/)) {
    const tag = part.trim().replace(/^#+\s*/, '');
    if (tag && !tags.has(tag.toLowerCase())) tags.set(tag.toLowerCase(), tag);
  }
  return [...tags.values()];
}

export const saveFileDetails = (id: string, details: Pick<Attachment, 'name' | 'category' | 'tags'>) =>
  db.transaction('rw', db.attachments, async () => {
    const file = await db.attachments.get(id);
    if (file) await db.attachments.put(attachmentSchema.parse({ ...file, ...details, name: details.name.trim(), updatedAt: Date.now() }));
  });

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
