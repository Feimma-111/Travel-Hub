import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useLocation } from 'wouter';
import { Minus, Plus, X } from 'lucide-react';
import { db } from '../../db/db';
import { checkAttachment } from '../../db/repo';
import type { Attachment } from '../../db/schema';
import { FileError } from '../../lib/files';
import type { PdfDocument, PdfPage } from './pdf';

const ZOOMS = [1, 1.5, 2, 3, 4, 6];
const MARGIN = 32;

type Loaded =
  | { kind: 'image'; url: string }
  | { kind: 'pdf'; doc: PdfDocument };

/** Keeps the screen on. Phones drop the lock when hidden, so ask again on return. */
function useWakeLock(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (closed) return void next.release();
        lock = next;
        setHeld(true);
        next.addEventListener('release', () => setHeld(false));
      } catch {
        setHeld(false);
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, []);
  return held;
}

function useSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/** Draws a page only when it is near the screen, so long PDFs stay light. */
function PdfPageView({ doc, number, width }: { doc: PdfDocument; number: number; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PdfPage | null>(null);
  const [near, setNear] = useState(number === 1);
  const [state, setState] = useState<'drawing' | 'ready' | 'failed'>('drawing');

  useEffect(() => {
    let live = true;
    doc.getPage(number).then((p) => live && setPage(p), () => live && setState('failed'));
    return () => { live = false; };
  }, [doc, number]);

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setNear(Boolean(entry?.isIntersecting)), { rootMargin: '600px' });
    if (box.current) observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!page || !near || !canvas.current || width === 0) return;
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null;
    let live = true;
    const el = canvas.current;
    void import('./pdf').then(({ renderPage }) => {
      if (!live) return;
      task = renderPage(page, el, width);
      task.promise.then(
        () => live && setState('ready'),
        (error: Error) => live && error.name !== 'RenderingCancelledException' && setState('failed'),
      );
    });
    return () => { live = false; task?.cancel(); };
  }, [page, near, width]);

  const view = page?.getViewport({ scale: 1 });
  return (
    <div ref={box} className="relative mx-auto bg-white" style={{ width, height: view ? (width * view.height) / view.width : width * 1.4 }}>
      <canvas ref={canvas} data-state={state} aria-label={`Page ${number}`} role="img" className="block size-full" />
      {state === 'failed' && <p className="absolute inset-0 grid place-items-center p-6 text-center font-bold">Page {number} could not be drawn.</p>}
    </div>
  );
}

export function Viewer({ attachmentId }: { attachmentId: string }) {
  const [, go] = useLocation();
  const [file, setFile] = useState<Attachment | null>(null);
  const [reference, setReference] = useState('');
  const [content, setContent] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState('');
  const [zoom, setZoom] = useState(1);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const size = useSize(scroller);
  const awake = useWakeLock();

  useEffect(() => {
    let live = true;
    let release = () => {};
    const load = async () => {
      const found = await db.attachments.get(attachmentId);
      if (!found) throw new FileError('This file is no longer on this device.');
      if (live) setFile(found);
      if (found.ownerType === 'booking') {
        const booking = await db.bookings.get(found.ownerId);
        if (live) setReference(booking?.reference ?? '');
      }
      const state = await checkAttachment(found);
      if (state !== 'ok') throw new FileError(`The saved copy is ${state}. Add the file again from its booking.`);
      const { data } = (await db.attachmentBytes.get(found.id))!;
      if (found.mime === 'application/pdf') {
        const { openPdf } = await import('./pdf');
        const doc = await openPdf(data);
        release = () => void doc.loadingTask.destroy();
        if (live) setContent({ kind: 'pdf', doc });
        else release();
      } else {
        const url = URL.createObjectURL(new Blob([data], { type: found.mime }));
        release = () => URL.revokeObjectURL(url);
        if (live) setContent({ kind: 'image', url });
        else release();
      }
    };
    load().catch((error) => live && setProblem(error instanceof FileError ? error.message : 'This file could not be opened.'));
    return () => { live = false; release(); };
  }, [attachmentId]);

  // Zoom images from the middle. PDFs hold the top edge, or the text being read jumps away.
  const lastZoom = useRef(1);
  useLayoutEffect(() => {
    const el = scroller.current;
    const ratio = zoom / lastZoom.current;
    lastZoom.current = zoom;
    if (!el || ratio === 1) return;
    el.scrollLeft = (el.scrollLeft + el.clientWidth / 2) * ratio - el.clientWidth / 2;
    const anchor = content?.kind === 'pdf' ? 0 : el.clientHeight / 2;
    el.scrollTop = (el.scrollTop + anchor) * ratio - anchor;
  }, [zoom, content]);

  const close = () => (history.length > 1 ? history.back() : go('/'));
  const step = (by: 1 | -1) => setZoom((z) => ZOOMS[ZOOMS.indexOf(z) + by] ?? z);
  const pageWidth = Math.min(size.width, 960) * zoom;
  // Scanners need clear white space around a QR code, even if the screenshot was cropped tight.
  const fit = natural ? Math.min((size.width - 2 * MARGIN) / natural.width, (size.height - 2 * MARGIN) / natural.height) : 0;

  // Always white, whatever the theme: scanners need a bright background.
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white text-black" role="dialog" aria-modal="true" aria-label={file?.name ?? 'File'}>
      <header className="pad-top flex items-center gap-3 border-b border-neutral-300 px-3 py-2">
        <button type="button" onClick={close} className="inline-flex min-h-12 items-center gap-2 rounded-md border border-black px-4 font-bold"><X size={20} aria-hidden />Close</button>
        <div className="min-w-0 flex-1 text-right">
          {reference && <p className="font-mono text-lg leading-tight font-bold tracking-wider">{reference}</p>}
          <p className="truncate text-sm">{file?.name}</p>
        </div>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-white" onDoubleClick={() => setZoom(zoom === 1 ? 2 : 1)}>
        {problem && <p role="alert" className="mx-auto max-w-md p-8 text-center text-lg font-bold">{problem}</p>}
        {!problem && !content && <p className="p-8 text-center">Opening…</p>}
        {content?.kind === 'pdf' && (
          <div className="space-y-2" style={{ width: Math.max(pageWidth, size.width) }}>
            {Array.from({ length: content.doc.numPages }, (_, i) => <PdfPageView key={i} doc={content.doc} number={i + 1} width={pageWidth} />)}
          </div>
        )}
        {content?.kind === 'image' && (
          <div className="grid min-h-full min-w-full place-items-center" style={{ width: natural ? Math.max(natural.width * fit * zoom, size.width) : undefined }}>
            <img src={content.url} alt={file?.name ?? ''} draggable={false} className="max-w-none"
              onLoad={(e) => setNatural({ width: e.currentTarget.naturalWidth, height: e.currentTarget.naturalHeight })}
              style={natural ? { width: natural.width * fit * zoom, height: natural.height * fit * zoom } : { visibility: 'hidden' }} />
          </div>
        )}
      </div>

      <footer className="pad-bottom border-t border-neutral-300 px-3 py-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm">{awake ? 'Screen stays on. ' : ''}Turn brightness up to scan.</p>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => step(-1)} disabled={zoom === ZOOMS[0]} aria-label="Zoom out" className="grid size-12 place-items-center rounded-md border border-black disabled:opacity-30"><Minus aria-hidden /></button>
            <span className="w-14 text-center font-mono font-bold" aria-live="polite">{Math.round(zoom * 100)}%</span>
            <button type="button" onClick={() => step(1)} disabled={zoom === ZOOMS.at(-1)} aria-label="Zoom in" className="grid size-12 place-items-center rounded-md border border-black disabled:opacity-30"><Plus aria-hidden /></button>
          </div>
        </div>
      </footer>
    </div>
  );
}
