// Loaded only when a PDF is added or opened. The legacy build is used because
// the modern one needs browser features that older iPhones lack.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { FileError } from '../../lib/files';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const support = (folder: string) => new URL(`pdfjs/${folder}/`, document.baseURI).href;

export type PdfDocument = pdfjs.PDFDocumentProxy;
export type PdfPage = pdfjs.PDFPageProxy;

export async function openPdf(data: ArrayBuffer): Promise<PdfDocument> {
  const task = pdfjs.getDocument({
    // PDF.js takes ownership of the buffer, so give it a copy.
    data: new Uint8Array(data.slice(0)),
    cMapUrl: support('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: support('standard_fonts'),
    wasmUrl: support('wasm'),
    iccUrl: support('iccs'),
  });
  try {
    return await task.promise;
  } catch (error) {
    if (error instanceof pdfjs.PasswordException) {
      throw new FileError('This PDF needs a password. Save an unlocked copy and add that.');
    }
    throw new FileError('This PDF is damaged and will not open. Download it again and retry.');
  }
}

/** Safari refuses canvases above about 16.7 million pixels. */
const MAX_PIXELS = 16_000_000;

export function renderPage(page: PdfPage, canvas: HTMLCanvasElement, cssWidth: number) {
  const base = page.getViewport({ scale: 1 });
  const wanted = (cssWidth / base.width) * (window.devicePixelRatio || 1);
  const scale = Math.min(wanted, Math.sqrt(MAX_PIXELS / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  return page.render({ canvas, viewport });
}
