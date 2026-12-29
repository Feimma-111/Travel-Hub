import 'fake-indexeddb/auto';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it } from 'vitest';
import { backupTables, createBackup, lastChange, openBackup, removeStrayBytes } from '../src/db/backup';
import { db } from '../src/db/db';
import {
  addAttachment, checkAttachment, getSettings, saveBooking, saveBorderEntry, saveCheck, saveCountryInfo, saveDocument, saveTransfer, saveTrip,
  saveWatchOut, updateSettings,
} from '../src/db/repo';
import { countryInfoSchema, tripSchema } from '../src/db/schema';
import { openVault, suggestPassphrase, writeVault } from '../src/lib/vault';
import { booking, doc, entry, leg, transfer, watchOut } from './fixtures';

const PASS = 'correct horse battery';
const trip = (id: string, title = id) => tripSchema.parse({ id, title, startDate: '2026-05-01', endDate: '2026-05-09', createdAt: 5, updatedAt: 5 });
const pdf = (text: string) => new TextEncoder().encode(`%PDF-1.4 ${text} \u0000\u00ff`).buffer as ArrayBuffer;
const attach = (tripId: string | null, ownerId: string, text: string) =>
  addAttachment({ tripId, ownerType: tripId ? 'booking' : 'document', ownerId, category: 'ticket', name: `${text}.pdf`, data: pdf(text) });

/** Everything on the device except file ids and offline checks, which a restore renews. */
async function snapshot() {
  const out: Record<string, unknown> = {};
  for (const table of db.tables) if (table.name !== 'attachmentBytes') out[table.name] = await table.toArray();
  const files = await db.attachments.orderBy('id').toArray();
  out.attachments = (await Promise.all(files.map(async ({ id, checked: _, ...file }) => ({ ...file, bytes: [...new Uint8Array((await db.attachmentBytes.get(id))!.data)] }))))
    .sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

async function fill() {
  await saveTrip(trip('t1', 'Zürich 東京'), [leg('Budapest', 'HU', '2026-05-01', '2026-05-04')]);
  const train = booking('train', '2026-05-02T09:00 Europe/Vienna', null);
  await saveBooking(train);
  await saveTransfer(transfer());
  await saveBorderEntry(entry('HU', '2026-05-01', '2026-05-04'));
  await saveDocument(doc('passport', { number: 'SAMPLE000' }));
  await saveWatchOut(watchOut('w', { kind: 'country', id: 'HU' }));
  await saveCountryInfo(countryInfoSchema.parse({ id: 'HU', emergency: '000', updatedAt: 1 }));
  await saveCheck({ id: 'c', tripId: 't1', label: 'Maps', done: true, createdAt: 1 });
  await updateSettings({ currentTripId: 't1', theme: 'dark' });
  await attach('t1', train.id, 'ticket');
  await attach(null, 'd-passport', 'scan');
}

beforeEach(async () => {
  await db.delete();
  await db.open();
});

describe('a full backup', () => {
  it('covers every table, so a new one cannot be forgotten', () => {
    expect([...Object.keys(backupTables.shape), 'attachmentBytes'].sort()).toEqual(db.tables.map((t) => t.name).sort());
  });

  it('brings everything back on an empty device, files included', async () => {
    await fill();
    const before = await snapshot();
    const { file, files, createdAt } = await createBackup(PASS);
    expect(files).toBe(2);
    expect(file.name).toMatch(/^travel-hub-\d{4}-\d\d-\d\d\.travelvault$/);
    await db.delete();
    await db.open();
    await (await openBackup(file, PASS)).restore();
    const after = await snapshot();
    expect(after).toEqual({ ...before, settings: [{ ...(before.settings as object[])[0], lastBackupAt: createdAt }] });
    for (const a of await db.attachments.toArray()) {
      expect(await checkAttachment(a)).toBe('ok');
      // The new device has not opened it yet.
      expect(a.checked).toBeNull();
    }
  });

  it('shows nothing readable in the file', async () => {
    await fill();
    const text = new TextDecoder('latin1').decode(await (await createBackup(PASS)).file.arrayBuffer());
    for (const secret of ['SAMPLE000', 'Budapest', 'ticket.pdf', '%PDF', PASS]) expect(text).not.toContain(secret);
  });

  it('replaces what was there and leaves no old files behind', async () => {
    await fill();
    const { file } = await createBackup(PASS);
    await saveTrip(trip('t2'), []);
    await attach('t2', 'x', 'later');
    await updateSettings({ currentTripId: 't2', handOverEntryId: 'eHU' });
    await (await openBackup(file, PASS)).restore();
    expect(await db.trips.toCollection().primaryKeys()).toEqual(['t1']);
    expect(await db.attachmentBytes.count()).toBe(2);
    expect(await getSettings()).toMatchObject({ currentTripId: 't1', handOverEntryId: null });
  });

  it('keeps this device’s own AI settings, because the other computer may not exist here', async () => {
    await fill();
    await updateSettings({ ai: { ...(await getSettings()).ai, mode: 'auto', pcUrl: 'studio.example.ts.net', known: ['https://studio.example.ts.net'] } });
    const { file } = await createBackup(PASS);
    await db.delete();
    await db.open();
    await (await openBackup(file, PASS)).restore();
    expect((await getSettings()).ai).toMatchObject({ mode: 'off', pcUrl: '', known: [] });
    expect((await getSettings()).theme).toBe('dark');
  });

  it('backs up the rest when one file is already broken, and names it', async () => {
    await fill();
    const scan = (await db.attachments.toArray()).find((a) => a.name === 'scan.pdf')!;
    await db.attachmentBytes.delete(scan.id);
    const backup = await createBackup(PASS);
    expect(backup).toMatchObject({ files: 1, unreadable: ['scan.pdf'] });
    expect((await openBackup(backup.file, PASS)).tables.attachments.map((a) => a.name)).toEqual(['ticket.pdf']);
  });
});

describe('when something is wrong', () => {
  const expectUnchanged = async (attempt: () => Promise<unknown>, message: string | RegExp) => {
    const before = await snapshot();
    await expect(attempt()).rejects.toThrow(message);
    expect(await snapshot()).toEqual(before);
    expect(await db.attachmentBytes.count()).toBe(await db.attachments.count());
  };

  it('rejects a wrong passphrase and changes nothing', async () => {
    await fill();
    const { file } = await createBackup(PASS);
    for (const wrong of ['Correct horse battery', `${PASS} `, '']) await expectUnchanged(() => openBackup(file, wrong), 'does not open this backup');
  });

  it('rejects a file with any part changed, cut off, swapped or added', async () => {
    await fill();
    const good = new Uint8Array(await (await createBackup(PASS)).file.arrayBuffer());
    const attempt = (bytes: Uint8Array<ArrayBuffer>) => async () => (await openBackup(new Blob([bytes]), PASS)).restore();
    // One flipped bit in the name, version, header, first chunk and last file.
    for (const at of [0, 11, 13, 40, 120, 400, good.length - 5]) {
      const bad = good.slice();
      bad[at]! ^= 1;
      await expectUnchanged(attempt(bad), /Nothing was changed|does not open|not a Travel Hub|newer version/);
    }
    await expectUnchanged(attempt(good.slice(0, -40)), /damaged/);
    await expectUnchanged(attempt(new Uint8Array([...good, 0, 0, 0, 0])), /damaged/);
  });

  it('notices chunks that were swapped or dropped', async () => {
    const chunk = (n: number) => async () => new Uint8Array(8).fill(n).buffer;
    const whole = new Uint8Array(await (await writeVault(PASS, [chunk(0), chunk(1), chunk(2)])).arrayBuffer());
    const size = 4 + 8 + 16;
    const [head, one, two] = [whole.slice(0, -2 * size), whole.slice(-2 * size, -size), whole.slice(-size)];
    const swapped = await openVault(new Blob([head, two, one]), PASS);
    await expect(swapped.read(1)).rejects.toThrow('damaged');
    await expect(openVault(new Blob([head, one]), PASS)).rejects.toThrow('damaged');
  });

  it('keeps the old trips if storing fails halfway', async () => {
    await fill();
    const backup = await openBackup((await createBackup(PASS)).file, PASS);
    const put = db.attachmentBytes.put.bind(db.attachmentBytes);
    let calls = 0;
    db.attachmentBytes.put = ((row: never) => (++calls === 2 ? Promise.reject(new DOMException('full', 'QuotaExceededError')) : put(row))) as typeof put;
    try {
      await expectUnchanged(() => backup.restore(), 'not have enough free storage');
    } finally {
      db.attachmentBytes.put = put;
    }
  });

  it('refuses other files and backups from a newer version', async () => {
    await expect(openBackup(new Blob(['hello']), PASS)).rejects.toThrow('not a Travel Hub backup');
    await expect(openBackup(new Blob([pdf('a long enough other file')]), PASS)).rejects.toThrow('not a Travel Hub backup');
    const json = (value: unknown) => [async () => new TextEncoder().encode(JSON.stringify(value)).buffer];
    const newer = await writeVault(PASS, json({ app: 'travel-hub', db: 99, createdAt: 1, tables: {} }));
    await expect(openBackup(newer, PASS)).rejects.toThrow('newer version');
    const odd = await writeVault(PASS, json({ app: 'travel-hub', db: 2, createdAt: 1, tables: { trips: [{ id: 'x' }] } }));
    await expect(openBackup(odd, PASS)).rejects.toThrow('cannot read');
  });
});

/** Made by the first version with backups. Never make it again: it stands for the files people already have. */
it('still opens a backup from the first version', async () => {
  const bytes = Uint8Array.from(atob(await readFile(new URL('./first-backup.txt', import.meta.url), 'utf8')), (c) => c.charCodeAt(0));
  await (await openBackup(new Blob([bytes]), PASS)).restore();
  expect((await db.trips.toArray()).map((t) => t.title)).toEqual(['Z\u00fcrich \u6771\u4eac']);
  expect(await db.documents.get('d-passport')).toMatchObject({ number: 'SAMPLE000' });
  const files = await db.attachments.toArray();
  expect(files.map((a) => a.name).sort()).toEqual(['scan.pdf', 'ticket.pdf']);
  for (const file of files) expect(await checkAttachment(file)).toBe('ok');
});
it('uses a new salt and nonce every time', async () => {
  const one = async () => new Uint8Array(await (await writeVault(PASS, [async () => new ArrayBuffer(4)])).arrayBuffer()).toString();
  expect(await one()).not.toBe(await one());
});
it('opens however the accents were typed', async () => {
  const vault = await writeVault('Zu\u0308rich caf\u00e9 2026', [async () => new ArrayBuffer(4)]);
  expect((await openVault(vault, 'Z\u00fcrich cafe\u0301 2026')).count).toBe(1);
});
it('suggests passphrases that are long, different and easy to read', () => {
  const made = Array.from({ length: 200 }, suggestPassphrase);
  expect(new Set(made).size).toBe(200);
  for (const p of made) expect(p).toMatch(/^([a-hjkmnp-z2-9]{4}-){4}[a-hjkmnp-z2-9]{4}$/);
});
it('cleans up files left by an interrupted restore, and knows the last change', async () => {
  expect(await lastChange()).toBe(0);
  await fill();
  await db.attachmentBytes.put({ id: 'stray', data: new ArrayBuffer(4) });
  await removeStrayBytes();
  expect(await db.attachmentBytes.count()).toBe(2);
  expect(Date.now() - (await lastChange())).toBeLessThan(5000);
});
