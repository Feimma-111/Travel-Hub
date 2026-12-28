import type { Attachment } from '../../db/schema';
import { FileError } from '../../lib/files';

/** Opens the file for real, so a bad one is caught at home and not at the gate. */
export async function canDisplay(data: ArrayBuffer, mime: Attachment['mime']): Promise<void> {
  if (mime === 'application/pdf') {
    const { openPdf } = await import('./pdf');
    const doc = await openPdf(data);
    await doc.getPage(1);
    await doc.loadingTask.destroy();
    return;
  }
  try {
    (await createImageBitmap(new Blob([data], { type: mime }))).close();
  } catch {
    throw new FileError('This image is damaged and will not open. Take a new screenshot and add that.');
  }
}
