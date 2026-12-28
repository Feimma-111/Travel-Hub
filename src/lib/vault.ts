import { z } from 'zod';

/*
 * The .travelvault container. Only the browser's own Web Crypto is used.
 *
 *   "TRAVELVAULT" + version byte
 *   header length (4 bytes) + header JSON (readable: how the key is made)
 *   for each chunk: length (4 bytes) + AES-256-GCM ciphertext with its tag
 *
 * The key comes from the passphrase through PBKDF2 with a new random salt for
 * every backup. Each chunk is locked to the header and to its own position, so
 * changing, moving, dropping or adding one makes opening fail.
 */
const MAGIC = new TextEncoder().encode('TRAVELVAULT');
const VERSION = 1;
const ITERATIONS = 600_000;
const TAG_BYTES = 16;
const MAX_HEADER = 4096;

export type VaultProblem = 'passphrase' | 'not-a-backup' | 'damaged' | 'newer';

/** Message is written for the user and can be shown as is. */
export class VaultError extends Error {
  constructor(readonly problem: VaultProblem, message: string) {
    super(message);
  }
}
const damaged = () => new VaultError('damaged', 'This backup is damaged or incomplete. Nothing was changed.');

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const base64Bytes = (length: number) =>
  z.base64().transform((text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))).refine((b) => b.length === length);

const headerSchema = z.object({
  kdf: z.literal('PBKDF2-SHA-256'),
  cipher: z.literal('AES-256-GCM'),
  // The upper limit stops a doctored file from freezing the phone.
  iterations: z.number().int().min(100_000).max(5_000_000),
  salt: base64Bytes(16),
  nonce: base64Bytes(8),
  chunks: z.number().int().min(1).max(100_000),
});

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number, use: 'encrypt' | 'decrypt') {
  // The same accented letter can be typed as different bytes on a phone and a laptop.
  const typed = new TextEncoder().encode(passphrase.normalize('NFKC'));
  const base = await crypto.subtle.importKey('raw', typed, 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, [use]);
}

const uint32 = (value: number, littleEndian: boolean) => {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, littleEndian);
  return bytes;
};

/** The key is new for every backup, so a counter is enough to never repeat an IV. */
function gcm(nonce: Uint8Array, header: Uint8Array, index: number) {
  const position = uint32(index, false);
  return { name: 'AES-GCM', iv: new Uint8Array([...nonce, ...position]), additionalData: new Uint8Array([...header, ...position]), tagLength: TAG_BYTES * 8 };
}

/** Chunks are loaded one at a time, so only one file is in memory. */
export async function writeVault(passphrase: string, chunks: (() => Promise<ArrayBuffer>)[], onChunk?: (done: number) => void): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(8));
  const header = new TextEncoder().encode(JSON.stringify({
    kdf: 'PBKDF2-SHA-256', cipher: 'AES-256-GCM', iterations: ITERATIONS, salt: toBase64(salt), nonce: toBase64(nonce), chunks: chunks.length,
  }));
  const key = await deriveKey(passphrase, salt, ITERATIONS, 'encrypt');
  const parts: BlobPart[] = [MAGIC, new Uint8Array([VERSION]), uint32(header.length, true), header];
  for (const [index, load] of chunks.entries()) {
    const sealed = await crypto.subtle.encrypt(gcm(nonce, header, index), key, await load());
    parts.push(uint32(sealed.byteLength, true), new Blob([sealed]));
    onChunk?.(index + 1);
  }
  return new Blob(parts, { type: 'application/octet-stream' });
}

export type OpenVault = { count: number; read: (index: number) => Promise<ArrayBuffer> };

/** Opens the first chunk to prove the passphrase. Throws a VaultError, and never returns unchecked data. */
export async function openVault(file: Blob, passphrase: string): Promise<OpenVault> {
  const bytes = async (from: number, length: number) => {
    if (from + length > file.size) throw damaged();
    return new Uint8Array(await file.slice(from, from + length).arrayBuffer());
  };
  const length = async (at: number) => new DataView((await bytes(at, 4)).buffer).getUint32(0, true);

  const start = MAGIC.length + 1;
  const magic = file.size > start ? await bytes(0, start) : new Uint8Array();
  if (magic.length === 0 || !MAGIC.every((b, i) => b === magic[i])) throw new VaultError('not-a-backup', 'This is not a Travel Hub backup. Choose a file that ends in .travelvault.');
  if (magic[MAGIC.length] !== VERSION) throw new VaultError('newer', 'This backup was made by a newer version of Travel Hub. Update the app, then try again.');

  const headerLength = await length(start);
  if (headerLength > MAX_HEADER) throw damaged();
  const header = await bytes(start + 4, headerLength);
  let parsed: z.infer<typeof headerSchema>;
  try {
    parsed = headerSchema.parse(JSON.parse(new TextDecoder().decode(header)));
  } catch {
    throw damaged();
  }

  const spans: { from: number; length: number }[] = [];
  let at = start + 4 + headerLength;
  while (at < file.size) {
    const size = await length(at);
    if (size < TAG_BYTES || spans.length >= parsed.chunks) throw damaged();
    spans.push({ from: at + 4, length: size });
    at += 4 + size;
  }
  if (at !== file.size || spans.length !== parsed.chunks) throw damaged();

  const key = await deriveKey(passphrase, parsed.salt, parsed.iterations, 'decrypt');
  const read = async (index: number) => {
    const span = spans[index];
    if (!span) throw damaged();
    const sealed = await bytes(span.from, span.length);
    try {
      return await crypto.subtle.decrypt(gcm(parsed.nonce, header, index), key, sealed);
    } catch {
      throw damaged();
    }
  };
  const first = await read(0).catch(() => {
    throw new VaultError('passphrase', 'That passphrase does not open this backup. Check capitals and spaces. If you are sure it is right, the file is damaged.');
  });
  return { count: spans.length, read: async (index) => (index === 0 ? first : read(index)) };
}

export const canEncrypt = (): boolean => Boolean(globalThis.crypto?.subtle);

export const MIN_PASSPHRASE = 8;
export const GOOD_PASSPHRASE = 14;

/** No i, l, o, 0 or 1, so it can be copied from paper. */
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

/** Five groups of four, about 99 bits. */
export function suggestPassphrase(): string {
  let out = '';
  while (out.length < 20) {
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      // Dropping the uneven end keeps every letter equally likely.
      if (byte < 256 - (256 % LETTERS.length) && out.length < 20) out += LETTERS[byte % LETTERS.length];
    }
  }
  return out.match(/.{4}/g)!.join('-');
}
