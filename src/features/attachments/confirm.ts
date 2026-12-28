import { db } from '../../db/db';
import { checkAttachment, recordFileCheck } from '../../db/repo';
import type { Attachment, FileCheck } from '../../db/schema';
import { FileError } from '../../lib/files';
import { canDisplay } from './canDisplay';

/**
 * Reads one file from this device, compares it with the original and opens it
 * the way the viewer does. Throws if the PDF viewer itself did not load, since
 * that says nothing about the file.
 */
export async function confirmFile(file: Attachment): Promise<FileCheck['result']> {
  let result: FileCheck['result'] = await checkAttachment(file);
  if (result === 'ok') {
    try {
      await canDisplay((await db.attachmentBytes.get(file.id))!.data, file.mime);
    } catch (error) {
      if (!(error instanceof FileError)) throw error;
      result = 'unreadable';
    }
  }
  await recordFileCheck(file.id, result);
  return result;
}

let running = false;

/** Files from an older version or a restored backup have not been opened here yet. */
export async function confirmNewFiles(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (const file of await db.attachments.filter((a) => !a.checked).toArray()) await confirmFile(file);
  } catch {
    // They stay marked as not checked, and the offline check shows why.
  } finally {
    running = false;
  }
}
