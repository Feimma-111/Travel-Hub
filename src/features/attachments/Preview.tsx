import { useEffect, useRef, useState } from 'react';
import { FileText, Image } from 'lucide-react';
import type { Attachment } from '../../db/schema';
import { LARGE_FILE_BYTES } from '../../lib/files';
import { drawPictures } from './pictures';

/** Small enough to keep for as long as the app is open. */
const drawn = new Map<string, string>();
let queue: Promise<unknown> = Promise.resolve();

/** One at a time, so a long list does not load every file into memory at once. */
const drawInTurn = (file: Attachment, width: number): Promise<string> => {
  const next = queue.then(async () => (await drawPictures(file, width, 1)).urls[0]!);
  queue = next.catch(() => {});
  return next;
};

export function Preview({ file, large = false }: { file: Attachment; large?: boolean }) {
  const key = `${file.id}:${large}`;
  const box = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState(() => drawn.get(key) ?? '');
  // Drawing a very large file only for a thumbnail would slow the whole list down.
  const skip = !large && file.size > LARGE_FILE_BYTES;

  useEffect(() => {
    if (url || skip || !box.current) return;
    let live = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      drawInTurn(file, large ? 900 : 160).then((next) => {
        drawn.set(key, next);
        if (live) setUrl(next);
      }, () => {});
    }, { rootMargin: '200px' });
    observer.observe(box.current);
    return () => { live = false; observer.disconnect(); };
  }, [file, key, large, skip, url]);

  const Icon = file.mime === 'application/pdf' ? FileText : Image;
  return (
    <span ref={box} data-preview={url ? 'ready' : 'waiting'}
      className={`grid shrink-0 place-items-center overflow-hidden border border-line bg-white text-neutral-600 ${large ? 'min-h-48 w-full rounded-md' : 'h-16 w-13 rounded'}`}>
      {url ? <img src={url} alt="" className={large ? 'max-h-[60dvh] w-auto max-w-full' : 'size-full object-cover object-top'} /> : <Icon size={large ? 40 : 24} aria-hidden />}
    </span>
  );
}
