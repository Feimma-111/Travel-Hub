import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ChevronRight, ClipboardPaste } from 'lucide-react';
import { useAiReady } from './useAi';

export type PasteKind = 'booking' | 'directions' | 'tips';

/** The way in to pasting. Not there at all unless a model answers. */
export function PasteLink({ kind, title, children, className = '' }: { kind: PasteKind; title: string; children: ReactNode; className?: string }) {
  if (!useAiReady()) return null;
  return (
    <Link href={`/bookings/paste/${kind}`} className={`flex min-h-16 items-center gap-3 rounded-md border-2 border-accent bg-surface p-3 ${className}`}>
      <ClipboardPaste size={26} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1"><span className="block font-bold">{title}</span><span className="block text-sm text-muted">{children}</span></span>
      <ChevronRight size={20} className="shrink-0" aria-hidden />
    </Link>
  );
}
