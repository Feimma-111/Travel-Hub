import { expect, test, type Page } from '@playwright/test';
import { APP_URL, day, installedApp } from './app';
import { policyPdf, qrPng, ticketPdf } from './files';

const { open, restartOffline } = installedApp();

/** Share of dark pixels between two heights (of 400), so a blank or missing line fails. */
const inkIn = (page: Page, selector: string, [top, bottom] = [0, 180]) =>
  page.locator(selector).evaluate((el, [top, bottom]) => {
    const source = el as HTMLCanvasElement | HTMLImageElement;
    const canvas = Object.assign(document.createElement('canvas'), { width: 300, height: 400 });
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 300, 400);
    ctx.drawImage(source, 0, 0, 300, 400);
    const { data } = ctx.getImageData(0, top, 300, bottom - top);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i]! < 128) dark++;
    return dark / (data.length / 4);
  }, [top, bottom] as const);

test('everything opens after a cold start with no network and no server', async () => {
  let [context, page, errors] = await open();
  await page.goto(APP_URL);

  await page.getByRole('link', { name: 'Create a trip' }).click();
  await page.getByLabel('Trip name').fill('Winter in Budapest');
  await page.getByLabel('First day').fill(day(1));
  await page.getByLabel('Last day').fill(day(8));
  await page.getByRole('button', { name: 'Add a stop' }).click();
  await page.getByLabel('Country').selectOption('HU');
  await page.getByLabel('City').fill('Budapest');
  await expect(page.getByLabel('Time zone')).toHaveValue('Europe/Budapest');
  await page.getByRole('button', { name: 'Save trip' }).click();

  await page.getByRole('link', { name: 'Add booking' }).first().click();
  await page.getByRole('link', { name: 'Train' }).click();
  await page.getByLabel('From', { exact: true }).fill('Vienna Hbf');
  await page.getByLabel('Country').first().selectOption('AT');
  await page.getByLabel('Departs').fill(`${day(1)}T09:42`);
  await page.getByLabel('To', { exact: true }).fill('Budapest-Keleti');
  await page.getByLabel('Country').nth(1).selectOption('HU');
  await page.getByLabel('Arrives').fill(`${day(1)}T12:19`);
  await page.getByLabel('Booking reference').fill('SMPL01');
  await page.getByRole('button', { name: 'Save booking' }).click();
  await expect(page.getByRole('heading', { name: 'Vienna Hbf to Budapest-Keleti' })).toBeVisible();

  await page.getByTestId('file-input').setInputFiles([
    { name: 'ticket.pdf', mimeType: 'application/pdf', buffer: ticketPdf() },
    { name: 'qr.png', mimeType: 'image/png', buffer: await qrPng(page) },
    { name: 'policy.pdf', mimeType: 'application/pdf', buffer: await policyPdf(page) },
  ]);
  await expect(page.getByRole('link', { name: 'Open ticket.pdf full screen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open qr.png full screen' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open policy.pdf full screen' })).toBeVisible();

  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(errors).toEqual([]);

  [context, page, errors] = await restartOffline(context);
  await expect(page.getByRole('region', { name: 'Next up' })).toContainText('Vienna Hbf to Budapest-Keleti');
  await expect(page.getByRole('button', { name: 'Copy Booking reference SMPL01' })).toBeVisible();

  await page.getByRole('link', { name: 'Show ticket' }).click();
  await expect(page.locator('canvas[data-state="ready"]')).toBeVisible();
  expect(await inkIn(page, 'canvas', [30, 65])).toBeGreaterThan(0.01);
  // The Japanese line needs a character map from the packed support file.
  expect(await inkIn(page, 'canvas', [90, 130])).toBeGreaterThan(0.01);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await expect(page.getByText('150%')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('link', { name: 'Files' }).click();
  await page.getByRole('link', { name: 'Open qr.png full screen' }).click();
  await expect(page.getByRole('img', { name: 'qr.png' })).toBeVisible();
  expect(await inkIn(page, 'img')).toBeGreaterThan(0.2);
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('link', { name: 'Open policy.pdf full screen' }).click();
  const sixth = page.getByRole('img', { name: 'Page 6' });
  await sixth.scrollIntoViewIfNeeded();
  await expect(sixth).toHaveAttribute('data-state', 'ready');
  expect(await inkIn(page, 'canvas[aria-label="Page 6"]')).toBeGreaterThan(0.01);
  await page.getByRole('button', { name: 'Close' }).click();

  await page.getByRole('link', { name: 'Settings' }).click();
  await expect(page.getByText('App opens offline')).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});
