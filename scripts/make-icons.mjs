// Redraws the PNG icons from icon.svg using the installed Chrome.
// Only needed after changing the SVG: node scripts/make-icons.mjs
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const dir = new URL('../public/icons/', import.meta.url);
const svg = await readFile(new URL('icon.svg', dir), 'utf8');
// Phones crop these to their own shape, so fill the corners and shrink the sign.
const full = svg.replace('rx="96"', '');
const maskable = full.replace(/(<rect x="88".*)<\/svg>/s, '<g transform="translate(51 51) scale(.8)">$1</g></svg>');

const browser = await chromium.launch({ channel: 'chrome' });
for (const [name, size, source] of [
  ['icon-192', 192, svg], ['icon-512', 512, svg], ['icon-maskable-512', 512, maskable], ['apple-touch-icon', 180, full],
]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await page.screenshot({ path: fileURLToPath(new URL(`${name}.png`, dir)), omitBackground: true });
  await page.close();
}
await browser.close();
