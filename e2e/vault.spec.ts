import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { APP_URL, installedApp } from './app';
import { policyPdf, qrPng, ticketPdf } from './files';

const { open, restartOffline } = installedApp();

async function readPdf(data: Buffer): Promise<string[]> {
  const doc = await getDocument({ data: new Uint8Array(data), verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const { items } = await (await doc.getPage(n)).getTextContent();
    pages.push(items.map((i) => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' '));
  }
  return pages;
}

/** What a failing disk would do: one changed byte in the saved copy. */
const damage = (page: Page, name: string) => page.evaluate(async (name) => {
  const wrap = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const db = await wrap(indexedDB.open('travel-hub'));
  const tx = db.transaction(['attachments', 'attachmentBytes'], 'readwrite');
  const file = (await wrap(tx.objectStore('attachments').getAll())).find((a) => a.name === name);
  const stored = await wrap(tx.objectStore('attachmentBytes').get(file.id));
  new Uint8Array(stored.data)[50]! ^= 1;
  await wrap(tx.objectStore('attachmentBytes').put(stored));
  db.close();
}, name);

test('files can be found, checked and printed with no network and no server', async () => {
  let [context, page, errors] = await open();
  await page.goto(APP_URL);
  await page.getByRole('button', { name: 'Try a sample trip' }).click();
  await page.getByRole('region', { name: 'Next up' }).getByRole('link', { name: /^09:42/ }).click();
  await page.getByTestId('file-input').setInputFiles([
    { name: 'train.pdf', mimeType: 'application/pdf', buffer: ticketPdf() },
    { name: 'code.png', mimeType: 'image/png', buffer: await qrPng(page) },
  ]);
  await expect(page.getByRole('link', { name: 'Open code.png full screen' })).toBeVisible();
  await page.getByRole('link', { name: 'Border', exact: true }).click();
  await page.getByRole('link', { name: 'Passport' }).click();
  await page.getByLabel('Name on it').fill('Sam Sample');
  await page.getByLabel('Number', { exact: true }).fill('SAMPLE000');
  await page.getByLabel('Private notes').fill('PRIVATE NOTE');
  await page.getByRole('button', { name: 'Save document' }).click();
  await page.getByRole('link', { name: 'Files' }).click();
  await page.getByLabel('Type').selectOption('insurance');
  await page.getByTestId('file-input').setInputFiles({ name: 'policy.pdf', mimeType: 'application/pdf', buffer: await policyPdf(page) });
  await expect(page.getByRole('link', { name: 'Open policy.pdf full screen' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(errors).toEqual([]);

  [context, page, errors] = await restartOffline(context);

  // Find by booking reference, tag and type. Every preview is drawn from this device.
  await page.getByRole('link', { name: 'Files' }).click();
  const files = page.getByRole('list', { name: 'Files' }).getByRole('listitem');
  await expect(files).toHaveCount(3);
  await expect(page.locator('[data-preview="ready"]')).toHaveCount(3);
  await page.getByLabel('Search').fill('smpl01');
  await expect(files).toHaveCount(2);
  await page.getByLabel('Search').fill('code');
  await page.getByRole('link', { name: 'Details of code.png' }).click();
  await page.getByLabel('Tags').fill('Printed, gate');
  await page.getByLabel('Name').fill('Gate code.png');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: '#Printed' }).click();
  await expect(files).toHaveCount(1);
  await expect(files).toContainText('Gate code.png');
  await page.getByRole('button', { name: 'Show all' }).click();
  await page.getByRole('button', { name: 'Insurance (1)' }).click();
  await expect(files).toHaveCount(1);
  await expect(files).toContainText('policy.pdf');

  // A damaged file is found, named and removed.
  const check = page.getByRole('link', { name: 'Check that files open offline' });
  await check.click();
  await expect(page.getByText('Ready for no signal', { exact: true })).toBeVisible();
  await expect(page.getByText('All 3 files open offline')).toBeVisible();
  await damage(page, 'Gate code.png');
  await page.getByRole('button', { name: 'Check again' }).click();
  await expect(page.getByText('Not ready for no signal yet')).toBeVisible();
  await expect(page.getByText('1 file will not open')).toBeVisible();
  await page.getByRole('link', { name: 'Gate code.png' }).click();
  await expect(page.getByRole('article').getByText('Does not open. Add it again')).toBeVisible();
  await page.getByRole('button', { name: 'Delete file' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(files).toHaveCount(2);
  await check.click();
  await expect(page.getByText('Ready for no signal', { exact: true })).toBeVisible();

  // The packet.
  await page.getByRole('link', { name: 'Now', exact: true }).click();
  await page.goto(`${APP_URL}#/packet`);
  await page.getByText('All files', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Print or save as PDF' })).toBeEnabled();
  await expect(page.getByText('policy.pdf, page 6 of 6')).toBeVisible();
  for (const format of ['A4', 'Letter']) {
    const pages = await readPdf(await page.pdf({ format, preferCSSPageSize: false }));
    const text = pages.join(' ');
    for (const wanted of ['Sample: Vienna to London', 'Hungary', 'United Kingdom', 'Sam Sample', 'SAMPLE000', 'SMPL01', 'Example utca 12', 'train.pdf', 'page 6 of 6']) expect(text).toContain(wanted);
    // Buttons, menus and private notes stay off the paper.
    for (const kept of ['Print or save', 'Settings', 'Bookings', 'PRIVATE NOTE', 'Home time']) expect(text).not.toContain(kept);
    expect(pages[0]).toContain('Emergency numbers');
    // A page with a picture and no caption would read as empty.
    expect(pages.filter((p) => p.trim() === '')).toEqual([]);
    expect(pages.length).toBeLessThan(14);
  }
  await page.getByText('Show passport and visa numbers').click();
  await expect(page.getByRole('article')).not.toContainText('SAMPLE000');

  const save = async (button: string) => {
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: button }).click()]);
    return { name: download.suggestedFilename(), text: await readFile(await download.path(), 'utf8') };
  };
  const text = await save('Save as text');
  expect(text.name).toMatch(/^emergency-packet-sample-vienna-to-london-\d{4}-\d\d-\d\d\.md$/);
  expect(text.text).toContain('- **Reference:** SMPL01');
  for (const kept of ['SAMPLE000', 'PRIVATE NOTE']) expect(text.text).not.toContain(kept);

  // The web page works alone: pictures inside, and nothing to fetch.
  const web = await save('Save as a web page');
  expect(web.text).not.toMatch(/(src|href)="(?!data:)|url\(|<script/);
  for (const kept of ['SAMPLE000', 'PRIVATE NOTE']) expect(web.text).not.toContain(kept);
  const alone = await context.newPage();
  await alone.setContent(web.text);
  await expect(alone.getByRole('heading', { name: 'Sample: Vienna to London' })).toBeVisible();
  expect(await alone.locator('img').evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth > 500).length)).toBe(7);
  expect(errors).toEqual([]);
  await context.close();
});
