import { expect, test } from '@playwright/test';
import { APP_URL, day, installedApp } from './app';
import { qrPng, ticketPdf } from './files';

const { open, restartOffline } = installedApp();

test('transfer cards work offline, and a handed-over phone shows only the border papers', async () => {
  let [context, page, errors] = await open();
  await page.goto(APP_URL);
  await page.getByRole('button', { name: 'Try a sample trip' }).click();
  await expect(page.getByRole('region', { name: 'Next up' })).toContainText('Leave by 09:00');

  // A private note and a file that have nothing to do with the border.
  await page.getByRole('region', { name: 'Next up' }).getByRole('link', { name: /^09:42/ }).click();
  await page.getByTestId('file-input').setInputFiles({ name: 'train-ticket.pdf', mimeType: 'application/pdf', buffer: ticketPdf() });
  await expect(page.getByRole('link', { name: 'Open train-ticket.pdf full screen' })).toBeVisible();
  const secretFile = (await page.getByRole('link', { name: 'Open train-ticket.pdf full screen' }).getAttribute('href'))!;

  await page.getByRole('link', { name: 'Border', exact: true }).click();
  await page.getByRole('link', { name: 'Passport' }).click();
  await page.getByLabel('Number', { exact: true }).fill('SAMPLE000');
  await page.getByLabel('Expires').fill(day(100));
  await page.getByLabel('Private notes').fill('SECRET-NOTE');
  await page.getByRole('button', { name: 'Save document' }).click();
  await page.getByTestId('file-input').setInputFiles({ name: 'passport-scan.png', mimeType: 'image/png', buffer: await qrPng(page) });
  await expect(page.getByRole('link', { name: 'Open passport-scan.png full screen' })).toBeVisible();

  await page.getByRole('link', { name: 'Border', exact: true }).click();
  await page.getByRole('link', { name: /United Kingdom/ }).click();
  await expect(page.getByText('Passport: under 6 months left after you leave')).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  expect(errors).toEqual([]);

  [context, page, errors] = await restartOffline(context);

  // The way out of the station, with no signal.
  await page.getByRole('link', { name: 'Bookings' }).click();
  await page.getByRole('link', { name: /Keleti station to the hotel/ }).click();
  await expect(page.getByRole('list', { name: 'Steps' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByText('Stamp your ticket before you board')).toBeVisible();
  await page.getByRole('link', { name: 'Show the driver' }).click();
  await expect(page.getByText('Kérem, vigyen erre a címre.')).toBeVisible();
  await expect(page.getByText('Példa utca 12, 1000 Budapest')).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();

  // Hand over the phone.
  await page.getByRole('link', { name: 'Border', exact: true }).click();
  await page.getByRole('link', { name: /United Kingdom/ }).click();
  await page.getByRole('button', { name: 'Hand over phone' }).click();
  await expect(page.getByText('It is not a security lock')).toBeVisible();
  await page.getByRole('button', { name: 'Hand over', exact: true }).click();

  const onlyPapers = async () => {
    await expect(page.getByRole('heading', { name: 'Border papers: United Kingdom' })).toBeVisible();
    await expect(page.getByText('SAMPLE000')).toBeVisible();
    await expect(page.getByRole('link')).toHaveCount(0);
    const text = await page.locator('body').innerText();
    for (const hidden of ['Sample: Vienna', 'SMPL01', 'SECRET-NOTE', 'train-ticket', 'Stamp your ticket', 'to fix', 'under 6 months', 'Settings', 'Bookings']) expect(text).not.toContain(hidden);
  };
  await onlyPapers();

  // Its own scan opens. Nothing else does, whatever is typed or pressed.
  await page.getByRole('button', { name: 'Open passport-scan.png' }).click();
  await expect(page.getByRole('img', { name: 'passport-scan.png' })).toBeVisible();
  await page.getByRole('button', { name: 'Close' }).click();
  for (const path of ['#/bookings', '#/settings', '#/', secretFile]) {
    await page.evaluate((p) => { location.hash = p.replace(/^#/, ''); }, path);
    await onlyPapers();
  }
  await page.goBack();
  await onlyPapers();

  // Closing and reopening the app does not unlock it.
  await context.close();
  [context, page, errors] = await open();
  await context.setOffline(true);
  await page.goto(APP_URL);
  await onlyPapers();

  await page.getByRole('button', { name: 'Unlock' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Unlock' }).click();
  await expect(page.getByRole('link', { name: 'Bookings' })).toBeVisible();
  expect(errors).toEqual([]);
  await context.close();
});
