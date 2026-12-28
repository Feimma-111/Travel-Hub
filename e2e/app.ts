import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';

const PORT = 4179;
/** Set TRAVEL_HUB_URL to test a published copy instead of the local build. */
const LIVE = process.env.TRAVEL_HUB_URL;
export const APP_URL = LIVE ?? `http://localhost:${PORT}/`;

export const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** One installed app: a browser profile that survives restarts, and the server it came from. */
export function installedApp() {
  let profile = '';
  let server: ChildProcess | undefined;

  test.beforeAll(async () => {
    profile = await mkdtemp(join(tmpdir(), 'travel-hub-'));
    if (LIVE) return;
    // Vite allows one preview per project, so a preview left open would block this one.
    const args = ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort', '--bypass-lock'];
    server = spawn('node', args, { stdio: 'ignore' });
    await expect.poll(() => fetch(APP_URL).then((r) => r.ok, () => false), { timeout: 15_000 }).toBe(true);
  });
  test.afterAll(async () => {
    server?.kill();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  const open = async (): Promise<[BrowserContext, Page, string[]]> => {
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chrome', viewport: { width: 390, height: 844 }, timezoneId: 'Europe/Vienna',
    });
    const page = context.pages()[0] ?? (await context.newPage());
    const errors: string[] = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(e.message));
    return [context, page, errors];
  };

  /** Close the app completely, stop the server, cut the network and start again. */
  const restartOffline = async (context: BrowserContext): Promise<[BrowserContext, Page, string[]]> => {
    await context.close();
    server?.kill();
    if (!LIVE) await expect.poll(() => fetch(APP_URL).then(() => 'up', () => 'down')).toBe('down');
    const next = await open();
    await next[0].setOffline(true);
    await next[1].goto(APP_URL);
    return next;
  };
  return { open, restartOffline };
}
