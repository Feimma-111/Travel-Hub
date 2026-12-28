// Loaded only when a PDF is added or opened. The legacy build is used because
// the modern one needs browser features that older iPhones lack.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { FileError } from '../../lib/files';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const folder = new URL('pdfjs/', document.baseURI).href;

type Pack = { index: Record<string, [offset: number, size: number]>; data: Uint8Array };
let pack: Promise<Pack> | null = null;

/** One file built by scripts/pack-pdfjs.mjs, fetched only when a PDF needs it. */
function loadPack(): Promise<Pack> {
  pack ??= fetch(`${folder}support.bin`).then(async (response) => {
    if (!response.ok) throw new Error(`PDF support file: ${response.status}`);
    const buffer = await response.arrayBuffer();
    const length = new DataView(buffer).getUint32(0, true);
    const index = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length))) as Pack['index'];
    return { index, data: new Uint8Array(buffer, 4 + length) };
  });
  // Allow another try after a failure.
  pack.catch(() => { pack = null; });
  return pack;
}

/** Stands in for PDF.js's own loader, which fetches each file separately. */
class PackedFiles {
  async fetch({ filename }: { filename: string }): Promise<Uint8Array> {
    const { index, data } = await loadPack();
    const entry = index[filename];
    if (!entry) throw new Error(`Not in the PDF support file: ${filename}`);
    return data.slice(entry[0], entry[0] + entry[1]);
  }
}

export type PdfDocument = pdfjs.PDFDocumentProxy;
export type PdfPage = pdfjs.PDFPageProxy;

export async function openPdf(data: ArrayBuffer): Promise<PdfDocument> {
  const task = pdfjs.getDocument({
    // PDF.js takes ownership of the buffer, so give it a copy.
    data: new Uint8Array(data.slice(0)),
    BinaryDataFactory: PackedFiles,
    useWorkerFetch: false,
    // PDF.js checks that these are set. wasmUrl also locates the plain-JavaScript decoders.
    cMapUrl: folder,
    standardFontDataUrl: folder,
    wasmUrl: folder,
  });
  try {
    return await task.promise;
  } catch (error) {
    if (error instanceof pdfjs.PasswordException) {
      throw new FileError('This PDF needs a password. Save an unlocked copy and add that.');
    }
    // A viewer that did not load says nothing about the file.
    if (error instanceof Error && /worker/i.test(error.message)) throw error;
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
