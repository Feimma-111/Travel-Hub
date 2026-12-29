import { z } from 'zod';
import { db } from './db';
import {
  attachmentSchema, bookingSchema, borderEntrySchema, checkSchema, countryInfoSchema, documentSchema, legSchema, settingsSchema, transferSchema,
  tripSchema, watchOutSchema,
} from './schema';
import { checkAttachment, getSettings, updateSettings } from './repo';
import { sha256 } from '../lib/files';
import { newId } from '../lib/ids';
import { latest } from '../lib/time';
import { VaultError, openVault, writeVault } from '../lib/vault';

/** Every table except the raw file bytes, which follow as separate chunks. */
export const backupTables = z.object({
  trips: z.array(tripSchema),
  legs: z.array(legSchema),
  bookings: z.array(bookingSchema),
  attachments: z.array(attachmentSchema),
  settings: z.array(settingsSchema).max(1),
  transfers: z.array(transferSchema),
  borderEntries: z.array(borderEntrySchema),
  documents: z.array(documentSchema),
  watchOuts: z.array(watchOutSchema),
  countryInfo: z.array(countryInfoSchema),
  checks: z.array(checkSchema),
});
type Tables = z.infer<typeof backupTables>;
const names = Object.keys(backupTables.shape) as (keyof Tables)[];

const envelope = z.object({ app: z.literal('travel-hub'), db: z.number().int(), createdAt: z.number().int(), tables: z.unknown() });

export type Progress = (step: 'reading' | 'encrypting' | 'checking' | 'restoring', done: number, total: number) => void;
export type Backup = { file: File; createdAt: number; files: number; unreadable: string[] };

/** Makes the file, then opens it again with the same passphrase before calling it done. */
export async function createBackup(passphrase: string, onProgress: Progress = () => {}): Promise<Backup> {
  const createdAt = Date.now();
  const tables = await db.transaction('r', db.tables, async () => {
    const rows = await Promise.all(names.map((name) => db.table(name).toArray()));
    return Object.fromEntries(names.map((name, i) => [name, rows[i]])) as Tables;
  });

  // A file that is already broken must not block the backup, or go in unnoticed.
  const unreadable: string[] = [];
  const good: Tables['attachments'] = [];
  for (const [i, file] of tables.attachments.entries()) {
    if ((await checkAttachment(file)) === 'ok') good.push(file);
    else unreadable.push(file.name);
    onProgress('reading', i + 1, tables.attachments.length);
  }
  const manifest = { app: 'travel-hub', db: db.verno, createdAt, tables: { ...tables, attachments: good } };

  const load = (id: string) => async () => {
    const bytes = await db.attachmentBytes.get(id);
    if (!bytes) throw new Error('A file was deleted while the backup was being made. Try again.');
    return bytes.data;
  };
  const total = good.length + 1;
  const blob = await writeVault(
    passphrase,
    [async () => new TextEncoder().encode(JSON.stringify(manifest)).buffer, ...good.map((a) => load(a.id))],
    (done) => onProgress('encrypting', done, total),
  );

  const check = await openBackup(blob, passphrase);
  await check.verify((done) => onProgress('checking', done, total));

  const day = new Date(createdAt - new Date(createdAt).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  return { file: new File([blob], `travel-hub-${day}.travelvault`, { type: 'application/octet-stream' }), createdAt, files: good.length, unreadable };
}

export const markBackedUp = (createdAt: number) => updateSettings({ lastBackupAt: createdAt });

export type OpenBackup = {
  createdAt: number;
  tables: Tables;
  verify: (onFile?: (done: number) => void) => Promise<void>;
  restore: (onProgress?: Progress) => Promise<void>;
};

/** Checks the passphrase and every record. Changes nothing. */
export async function openBackup(file: Blob, passphrase: string): Promise<OpenBackup> {
  const vault = await openVault(file, passphrase);
  const unreadable = () => new VaultError('damaged', 'This backup holds something this version cannot read. Nothing was changed.');
  let meta: z.infer<typeof envelope>;
  try {
    meta = envelope.parse(JSON.parse(new TextDecoder().decode(await vault.read(0))));
  } catch {
    throw unreadable();
  }
  if (meta.db > db.verno) throw new VaultError('newer', 'This backup was made by a newer version of Travel Hub. Update the app, then try again.');
  const parsed = backupTables.safeParse(meta.tables);
  if (!parsed.success || parsed.data.attachments.length !== vault.count - 1) throw unreadable();
  const tables = parsed.data;

  /** Decrypts one file and compares it with the hash taken when it was first added. */
  const readFile = async (index: number) => {
    const attachment = tables.attachments[index]!;
    const data = await vault.read(index + 1);
    const matches = data.byteLength === attachment.size && (!attachment.sha256 || (await sha256(data)) === attachment.sha256);
    if (!matches) throw unreadable();
    return data;
  };
  const verify = async (onFile?: (done: number) => void) => {
    for (const index of tables.attachments.keys()) {
      await readFile(index);
      onFile?.(index + 2);
    }
  };
  return { createdAt: meta.createdAt, tables, verify, restore: (onProgress) => restore(meta.createdAt, tables, readFile, onProgress) };
}

/**
 * Replaces everything on this device. Files are stored first under new names,
 * where nothing uses them. Only when all of them are in place does one
 * transaction swap the data over, so a failure at any point leaves the old
 * trips as they were.
 */
async function restore(createdAt: number, tables: Tables, readFile: (index: number) => Promise<ArrayBuffer>, onProgress: Progress = () => {}): Promise<void> {
  await removeStrayBytes();
  const staged: string[] = [];
  try {
    for (const index of tables.attachments.keys()) {
      const id = newId();
      staged.push(id);
      await db.attachmentBytes.put({ id, data: await readFile(index) });
      onProgress('restoring', index + 1, tables.attachments.length);
    }
    // Whether a file opens was true for the old device. This one checks again.
    const attachments = tables.attachments.map((a, i) => ({ ...a, id: staged[i]!, checked: null }));
    await db.transaction('rw', db.tables, async () => {
      if ((await db.attachmentBytes.where('id').anyOf(staged).count()) !== staged.length) throw new Error('Some files did not save.');
      const kept = new Set(staged);
      await db.attachmentBytes.bulkDelete((await db.attachmentBytes.toCollection().primaryKeys()).filter((id) => !kept.has(id)));
      for (const name of names) {
        // A backup made before any setting was changed has none. Keep this device's.
        if (name === 'settings') continue;
        await db.table(name).clear();
        await db.table(name).bulkPut(name === 'attachments' ? attachments : tables[name]);
      }
      const own = await getSettings();
      const settings = tables.settings[0] ?? own;
      const currentTripId = tables.trips.some((t) => t.id === settings.currentTripId) ? settings.currentTripId : null;
      // Never restore into a locked screen. Which computer runs the AI belongs to the device, not to the trips.
      await db.settings.put({ ...settings, ai: own.ai, currentTripId, handOverEntryId: null, lastBackupAt: createdAt });
    });
  } catch (error) {
    await db.attachmentBytes.bulkDelete(staged);
    if (error instanceof Error && /quota/i.test(`${error.name} ${error.message}`)) {
      throw new VaultError('damaged', 'This device does not have enough free storage for this backup. Nothing was changed.');
    }
    throw error;
  }
}

/** Bytes with no file record: left behind if the app was closed in the middle of a restore. */
export const removeStrayBytes = () =>
  db.transaction('rw', db.attachments, db.attachmentBytes, async () => {
    const known = new Set(await db.attachments.toCollection().primaryKeys());
    await db.attachmentBytes.bulkDelete((await db.attachmentBytes.toCollection().primaryKeys()).filter((id) => !known.has(id)));
  });

/** When a trip, document or file was last added or edited. 0 when there is nothing to back up. */
export async function lastChange(): Promise<number> {
  // Ticking a checklist item is not worth a new backup.
  const rows = await Promise.all(names.filter((n) => n !== 'settings' && n !== 'checks').map((name) => db.table(name).toArray()));
  return latest(rows.flat());
}
