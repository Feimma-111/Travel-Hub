import type { Attachment } from '../db/schema';

export const MAX_FILE_BYTES = 50 * 1024 * 1024;
export const LARGE_FILE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_FILES = 'application/pdf,image/png,image/jpeg,image/webp,image/gif';

/** Message is written for the user and can be shown as is. */
export class FileError extends Error {}

/** Goes by the file's contents, because names and reported types can be wrong. */
export function sniffMime(data: ArrayBuffer): Attachment['mime'] | null {
  const head = new Uint8Array(data, 0, Math.min(1024, data.byteLength));
  const ascii = String.fromCharCode(...head);
  if (ascii.includes('%PDF-')) return 'application/pdf';
  if (ascii.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'image/jpeg';
  if (ascii.startsWith('GIF8')) return 'image/gif';
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export async function sha256(data: ArrayBuffer): Promise<string> {
  // Web Crypto needs a secure page. Without it the size check still applies.
  if (!globalThis.crypto?.subtle) return '';
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
