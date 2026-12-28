// PDF.js loads these on demand: CJK character maps, stand-in fonts, colour
// profiles and image decoders. Without them some tickets render blank offline,
// so they are copied into public/ and precached with the app shell.
import { cp, mkdir, rm } from 'node:fs/promises';

const from = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const to = new URL('../public/pdfjs/', import.meta.url);

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });
for (const dir of ['cmaps', 'standard_fonts', 'iccs', 'wasm']) {
  await cp(new URL(dir, from), new URL(dir, to), {
    recursive: true,
    // quickjs only runs scripts embedded in PDF forms, which this app never does.
    filter: (src) => !src.includes('quickjs-eval'),
  });
}
