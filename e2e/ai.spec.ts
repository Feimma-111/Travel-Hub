import { expect, test, type BrowserContext } from '@playwright/test';
import { APP_URL, installedApp } from './app';
import { flights } from '../tests/samples';

const { open, restartOffline } = installedApp();
const LOCAL = 'http://127.0.0.1:11434';
const PC = 'http://10.0.0.5:11434';

/** Pretends to be Ollama on two computers. No real one is contacted. */
type Fake = { up: boolean; blocks: boolean; answer: unknown; asked: string[] };
async function fakeOllama(context: BrowserContext, base: string, answer: unknown): Promise<Fake> {
  const fake: Fake = { up: true, blocks: false, answer, asked: [] };
  await context.route(`${base}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    fake.asked.push(path);
    if (!fake.up) return route.abort('connectionrefused');
    // What a page sees when Ollama has not been told about it.
    if (fake.blocks) return route.fulfill({ status: 403, body: '' });
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' };
    if (path === '/api/tags') return route.fulfill({ headers, json: { models: [{ name: 'big:cloud' }, { name: 'sample-model' }] } });
    const lines = [...JSON.stringify(fake.answer).match(/.{1,40}/gs)!.map((content) => ({ message: { content } })), { message: { content: '' }, done: true, done_reason: 'stop' }];
    return route.fulfill({ headers, contentType: 'application/x-ndjson', body: lines.map((l) => `${JSON.stringify(l)}\n`).join('') });
  });
  return fake;
}

const place = (name: string, detail = '') => ({ name, detail, address: '', country: '' });
const flight = (extra: object) => ({
  type: 'flight', company: 'Example Air', reference: 'K7PLQ2', ticketNumber: '', serviceNumber: 'EA 1340', seat: '14C', coach: '', platform: '', gate: 'B99',
  from: place('Munich (MUC)', 'Terminal 2'), to: place('Budapest (BUD)', 'Terminal 2B'), startDate: '2027-05-01', startTime: '09:40', endDate: '2027-05-01', endTime: '10:55',
  cancelByDate: '', cancelByTime: '', phone: '', instructions: '', ...extra,
});
const answer = { bookings: [flight({}), flight({ serviceNumber: 'EA 1343', seat: '15A', from: place('Budapest (BUD)'), to: place('Munich (MUC)'), startDate: '2027-05-09', startTime: '19:05', endDate: '2027-05-09', endTime: '20:25' })] };

test('AI fills in a form from a pasted email, and disappears without a trace when it is gone', async () => {
  let [context, page, errors] = await open();
  let [pc, local] = [await fakeOllama(context, PC, answer), await fakeOllama(context, LOCAL, answer)];
  await page.goto(APP_URL);
  await page.getByRole('button', { name: 'Try a sample trip' }).click();
  await page.getByRole('link', { name: 'Bookings' }).click();

  // Off until someone turns it on.
  const paste = () => page.getByRole('link', { name: 'Paste a confirmation' });
  await page.goto(`${APP_URL}#/bookings/new`);
  await expect(page.getByRole('link', { name: 'Flight' })).toBeVisible();
  await expect(paste()).toHaveCount(0);
  expect([...pc.asked, ...local.asked]).toEqual([]);

  await page.goto(`${APP_URL}#/settings/ai`);
  local.blocks = true;
  await page.getByRole('switch', { name: 'Use AI' }).click();
  await expect(page.getByText('This computer: does not accept this app')).toBeVisible();
  local.blocks = false;
  await page.getByRole('button', { name: 'Test and look again' }).click();
  await expect(page.getByText('This computer: in use')).toBeVisible();
  await page.getByText('A faster one at home').click();
  await page.getByLabel('Address').nth(1).fill('8.8.8.8');
  await expect(page.getByText('on the public internet')).toBeVisible();
  await page.getByLabel('Address').nth(1).fill('10.0.0.5');
  await page.getByRole('button', { name: 'Test and look again' }).click();
  await expect(page.getByText('Another computer: in use')).toBeVisible();
  // Models that run in someone's cloud are not offered.
  await expect(page.getByLabel('Model').first().locator('option')).toHaveText([/Automatic/, 'sample-model']);

  // The other computer goes away in between, so this one answers.
  pc.up = false;
  await page.goto(`${APP_URL}#/bookings/new`);
  await paste().click();
  await page.getByLabel('Text').fill(flights);
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page.getByRole('heading', { name: 'Check booking 1 of 2' })).toBeVisible();
  expect(pc.asked.filter((p) => p === '/api/chat')).toHaveLength(1);
  expect(local.asked.filter((p) => p === '/api/chat')).toHaveLength(1);

  await expect(page.getByLabel('Booking reference')).toHaveValue('K7PLQ2');
  await expect(page.getByLabel('Seat')).toHaveValue('14C');
  // Not in the email, so it is listed and not filled in.
  await expect(page.getByLabel('Gate')).toHaveValue('');
  await expect(page.getByText('Gate: B99')).toBeVisible();
  // Saving needs the time zone that nobody could know.
  await page.getByRole('button', { name: 'Save booking' }).click();
  await expect(page.getByRole('heading', { name: 'Check booking 1 of 2' })).toBeVisible();
  await page.getByLabel('Country').first().selectOption('DE');
  await page.getByRole('button', { name: 'Save booking' }).click();
  await expect(page.getByRole('heading', { name: 'Check booking 2 of 2' })).toBeVisible();
  await page.getByRole('button', { name: 'Skip this one' }).click();
  await expect(page.getByRole('heading', { name: 'Munich (MUC) to Budapest (BUD)' })).toBeVisible();
  await page.goto(`${APP_URL}#/bookings`);
  await expect(page.getByText('EA 1340')).toBeVisible();
  await expect(page.getByText('EA 1343')).toHaveCount(0);

  // Now nothing answers: the text stays, and says how to go on.
  await page.goto(`${APP_URL}#/bookings/paste/booking`);
  await page.getByLabel('Text').fill(flights);
  local.up = false;
  await page.getByRole('button', { name: 'Read it' }).click();
  await expect(page.getByRole('alert')).toContainText('stopped answering');
  await expect(page.getByLabel('Text')).toHaveValue(flights);
  await page.getByRole('link', { name: 'add it by hand' }).click();
  await expect(page.getByRole('link', { name: 'Flight' })).toBeVisible();
  await expect(paste()).toHaveCount(0);
  // It comes back with the same text once a computer answers.
  await page.goBack();
  local.up = true;
  await page.getByRole('button', { name: 'Read it' }).or(page.getByRole('button', { name: 'Try again' })).click();
  await expect(page.getByRole('heading', { name: 'Check booking 1 of 2' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  // Chrome itself reports each failed request. The app adds nothing to that.
  expect(errors.filter((e) => !/^Failed to load resource|blocked by CORS policy/.test(e))).toEqual([]);

  // Without any network the app is the same as without AI.
  [context, page, errors] = await restartOffline(context);
  await page.goto(`${APP_URL}#/bookings/new`);
  await expect(page.getByRole('link', { name: 'Flight' })).toBeVisible();
  await expect(paste()).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await context.close();
});
