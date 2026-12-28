import type { Attachment, AttachmentCategory } from '../db/schema';
import { LARGE_FILE_BYTES } from './files';

export const categoryLabel: Record<AttachmentCategory, string> = {
  ticket: 'Tickets and QR codes', stay: 'Accommodation', insurance: 'Insurance',
  visa: 'Passports, visas and permits', emergency: 'Emergency scans', misc: 'Other',
};

/** Lets "zurich" find "Zürich". */
const plain = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** `about` is anything else worth finding a file by, such as its booking and reference. */
export const searchText = (file: Attachment, about: string[]): string =>
  plain([file.name, categoryLabel[file.category], ...file.tags, ...about].join(' '));

/** Every word has to appear somewhere, in any order. */
export const matches = (text: string, query: string): boolean =>
  plain(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word));

export type Warning = { level: 'critical' | 'warning'; text: string };

export function fileWarnings(file: Attachment): Warning[] {
  const found: Warning[] = [];
  if (!file.checked) found.push({ level: 'warning', text: 'Not checked offline yet' });
  else if (file.checked.result !== 'ok') found.push({ level: 'critical', text: 'Does not open. Add it again' });
  if (file.size > LARGE_FILE_BYTES) found.push({ level: 'warning', text: 'Large file, slow to open' });
  return found;
}
