import { readFile } from 'node:fs/promises';
import { chromium, expect, test, type Page } from '@playwright/test';
import { APP_URL, day, installedApp } from './app';
import { ticketPdf } from './files';

const { open } = installedApp();

const rowCounts = (page: Page) => page.evaluate(async () => {
  const [{ name }] = await indexedDB.databases() as [{ name: string }];
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const counts: Record<string, number> = {};
  for (const table of db.objectStoreNames) {
    counts[table] = await new Promise((resolve) => {
      const request = db.transaction(table).objectStore(table).count();
      request.onsuccess = () => resolve(request.result);
    });
  }
  db.close();
  return counts;
});

test('a backup made on one device restores on another, with no network on either', async () => {
  const [first, a, errorsA] = await open();
  await a.goto(APP_URL);
  await a.getByRole('button', { name: 'Try a sample trip' }).click();
  await a.getByRole('region', { name: 'Next up' }).getByRole('link', { name: /^09:42/ }).click();
  await a.getByTestId('file-input').setInputFiles({ name: 'train-ticket.pdf', mimeType: 'application/pdf', buffer: ticketPdf() });
  await expect(a.getByRole('link', { name: 'Open train-ticket.pdf full screen' })).toBeVisible();
  await a.getByRole('link', { name: 'Border', exact: true }).click();
  await a.getByRole('link', { name: 'Passport' }).click();
  await a.getByLabel('Number', { exact: true }).fill('SAMPLE000');
  await a.getByLabel('Expires').fill(day(2000));
  await a.getByRole('button', { name: 'Save document' }).click();
  await a.evaluate(() => navigator.serviceWorker.ready);
  await first.setOffline(true);

  await a.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(a.getByText('No backup yet')).toBeVisible();
  await a.getByRole('link', { name: 'Make a backup' }).click();

  // Nothing happens until the passphrase is long enough, typed twice and stored.
  const make = a.getByRole('button', { name: 'Make backup' });
  await a.getByLabel('Passphrase', { exact: true }).fill('short');
  await make.click();
  await expect(a.getByText('Use at least 8 characters.')).toBeVisible();
  await expect(a.getByText('The two do not match.')).toBeVisible();
  await expect(a.getByText('Save the passphrase first, then tick this.')).toBeVisible();
  await a.getByRole('button', { name: 'Suggest one for me' }).click();
  const passphrase = await a.getByLabel('Passphrase', { exact: true }).inputValue();
  expect(passphrase).toHaveLength(24);
  await a.getByLabel('I have saved the passphrase').check();
  await make.click();
  await expect(a.getByText('The backup is ready and opens correctly')).toBeVisible();

  const [download] = await Promise.all([a.waitForEvent('download'), a.getByRole('button', { name: 'Save the file' }).click()]);
  expect(download.suggestedFilename()).toMatch(/^travel-hub-\d{4}-\d\d-\d\d\.travelvault$/);
  const bytes = await readFile(await download.path());
  for (const secret of ['SAMPLE000', 'train-ticket', 'Budapest', '%PDF', passphrase]) expect(bytes.includes(secret)).toBe(false);

  // It only counts as a backup once you say the file is there.
  await a.getByRole('link', { name: 'Settings', exact: true }).last().click();
  await expect(a.getByText('No backup yet')).toBeVisible();
  await a.goBack();
  expect(errorsA).toEqual([]);

  const browser = await chromium.launch({ channel: 'chrome' });
  const second = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Tokyo' });
  const b = await second.newPage();
  const errorsB: string[] = [];
  b.on('console', (m) => m.type() === 'error' && errorsB.push(m.text()));
  b.on('pageerror', (e) => errorsB.push(e.message));
  await b.goto(APP_URL);
  await expect(b.getByText('Saved. Travel Hub now opens with no signal.')).toBeVisible({ timeout: 40_000 });
  await second.setOffline(true);

  await b.getByRole('link', { name: 'Restore from a backup' }).click();
  const pick = (name: string, buffer: Buffer) => b.getByTestId('backup-input').setInputFiles({ name, mimeType: '', buffer });
  const field = b.getByLabel('Passphrase', { exact: true });
  const openIt = b.getByRole('button', { name: 'Open backup' });
  await pick('holiday.pdf', ticketPdf());
  await field.fill(passphrase);
  await openIt.click();
  await expect(b.getByRole('alert')).toContainText('not a Travel Hub backup');
  await pick(download.suggestedFilename(), bytes);
  await field.fill(passphrase.toUpperCase());
  await openIt.click();
  await expect(b.getByRole('alert')).toContainText('does not open this backup');
  await field.fill(passphrase);
  await openIt.click();
  await expect(b.getByText('Sample: Vienna to London')).toBeVisible();
  await expect(b.getByText('1 trip, 1 document, 1 attached file')).toBeVisible();
  await b.getByRole('button', { name: 'Restore', exact: true }).click();

  // Every table holds the same number of records on both devices.
  await expect(b.getByRole('region', { name: 'Next up' })).toBeVisible();
  expect(await rowCounts(b)).toEqual(await rowCounts(a));

  // Same trip, same local time, and the ticket really draws.
  await expect(b.getByRole('region', { name: 'Next up' })).toContainText('09:42');
  await b.getByRole('link', { name: 'Show ticket' }).click();
  await expect(b.locator('canvas').first()).toBeVisible();
  await b.getByRole('button', { name: 'Close' }).click();
  // The new device opens every restored file by itself, without being asked.
  await b.getByRole('link', { name: 'Files' }).click();
  await expect(b.getByRole('link', { name: 'Open train-ticket.pdf full screen' })).toBeVisible();
  await expect(b.getByText('Not checked offline yet')).toBeHidden();
  await b.getByRole('link', { name: 'Border', exact: true }).click();
  await b.getByRole('link', { name: /Passport/ }).first().click();
  await expect(b.getByLabel('Number', { exact: true })).toHaveValue('SAMPLE000');
  await b.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(b.getByText('Nothing has been added or changed since.')).toBeVisible();
  expect(errorsB).toEqual([]);
  await browser.close();
  await first.close();
});
