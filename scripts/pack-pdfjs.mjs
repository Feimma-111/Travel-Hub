// PDF.js needs extra files on demand: character maps for Asian text, stand-in
// fonts and image decoders. Without them some tickets are blank offline.
// There are about 190, and saving them one by one took nearly a minute on a
// real host, so they are packed into one file. src/features/attachments/pdf.ts reads it.
//
// Layout: 4-byte little-endian index length, JSON index { name: [offset, size] }, then the data.
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';

const from = new URL('../node_modules/pdfjs-dist/', import.meta.url);
const to = new URL('../public/pdfjs/', import.meta.url);
const wanted = [
  ['cmaps', /\.bcmap$/],
  ['standard_fonts', /\.(pfb|ttf)$/],
  ['wasm', /^(jbig2|openjpeg)\.wasm$/],
];

await rm(to, { recursive: true, force: true });
await mkdir(to, { recursive: true });

const index = {};
const parts = [];
let offset = 0;
for (const [folder, pattern] of wanted) {
  const dir = new URL(`${folder}/`, from);
  for (const name of (await readdir(dir)).sort()) {
    if (/^LICENSE/.test(name)) await copyFile(new URL(name, dir), new URL(`${name}.${folder}.txt`, to));
    if (!pattern.test(name)) continue;
    if (index[name]) throw new Error(`Two PDF.js files are called ${name}`);
    const data = await readFile(new URL(name, dir));
    index[name] = [offset, data.length];
    parts.push(data);
    offset += data.length;
  }
}
const header = Buffer.from(JSON.stringify(index));
const length = Buffer.alloc(4);
length.writeUInt32LE(header.length);
await writeFile(new URL('support.bin', to), Buffer.concat([length, header, ...parts]));

// Plain-JavaScript decoders for devices that block WebAssembly, such as iPhones in Lockdown Mode.
for (const name of ['jbig2_nowasm_fallback.js', 'openjpeg_nowasm_fallback.js']) {
  await copyFile(new URL(`wasm/${name}`, from), new URL(name, to));
}
console.log(`Packed ${parts.length} PDF.js files, ${(offset / 1e6).toFixed(1)} MB`);
