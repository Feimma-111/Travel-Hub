import { db } from '../../db/db';
import type { Attachment } from '../../db/schema';
import { FileError } from '../../lib/files';

export type Pictures = { urls: string[]; pages: number };

/** Draws the first pages of a file as pictures that can be shown or printed. */
export async function drawPictures(file: Attachment, width: number, maxPages: number): Promise<Pictures> {
  const stored = await db.attachmentBytes.get(file.id);
  if (!stored) throw new FileError('The saved copy is missing.');
  const canvas = document.createElement('canvas');

  if (file.mime === 'application/pdf') {
    const { openPdf, renderPage } = await import('./pdf');
    const doc = await openPdf(stored.data);
    try {
      const urls: string[] = [];
      for (let n = 1; n <= Math.min(maxPages, doc.numPages); n += 1) {
        await renderPage(await doc.getPage(n), canvas, width / (window.devicePixelRatio || 1)).promise;
        urls.push(canvas.toDataURL('image/jpeg', 0.88));
      }
      return { urls, pages: doc.numPages };
    } finally {
      await doc.loadingTask.destroy();
    }
  }

  const image = await createImageBitmap(new Blob([stored.data], { type: file.mime }));
  const scale = Math.min(1, width / image.width);
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const paint = canvas.getContext('2d')!;
  // JPEG has no transparency, and a code on black does not scan.
  paint.fillStyle = '#fff';
  paint.fillRect(0, 0, canvas.width, canvas.height);
  paint.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return { urls: [canvas.toDataURL('image/jpeg', 0.92)], pages: 1 };
}
