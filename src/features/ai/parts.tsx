import type { ReactNode } from 'react';
import { LoaderCircle, Sparkles } from 'lucide-react';
import type { DroppedValue } from '../../lib/ai/tasks';
import { markFound } from '../../lib/ai/ground';
import { Button } from '../../ui/controls';

/** Stays on everything the AI wrote until someone has checked it. */
export function DraftMark({ className = 'border-warn text-warn' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded border px-1.5 text-sm font-bold whitespace-nowrap ${className}`}>
      <Sparkles size={14} aria-hidden />AI Draft — Verify
    </span>
  );
}

export function Working({ children, onCancel }: { children: ReactNode; onCancel: () => void }) {
  return (
    <div className="space-y-3 rounded-md border border-line bg-surface p-4">
      <p role="status" className="flex items-center gap-3 font-semibold"><LoaderCircle size={22} className="shrink-0 animate-spin" aria-hidden />{children}</p>
      <Button onClick={onCancel}>Stop</Button>
    </div>
  );
}

/** What to compare with the original, with the original next to it. */
export function ReviewNotes({ source, used, doubts, dropped }: { source: string; used: string[]; doubts: string[]; dropped: DroppedValue[] }) {
  return (
    <div className="space-y-3">
      {doubts.length > 0 && (
        <div className="rounded-md border border-warn bg-warn-bg p-3">
          <p className="font-bold text-warn">Look at these first</p>
          <ul className="list-disc space-y-1 pl-5">{doubts.map((d) => <li key={d}>{d}</li>)}</ul>
        </div>
      )}
      {dropped.length > 0 && (
        <div className="rounded-md border border-line bg-surface p-3">
          <p className="font-bold">Left out, because your text does not say it</p>
          <ul className="list-disc space-y-1 pl-5 text-muted">{dropped.map((d, i) => <li key={i} className="break-words">{d.label}: {d.value}</li>)}</ul>
        </div>
      )}
      <details className="rounded-md border border-line bg-surface">
        <summary className="min-h-12 px-4 py-3 font-bold">Your text, with the parts that were used</summary>
        <p className="max-h-80 overflow-y-auto border-t border-line p-4 leading-relaxed break-words whitespace-pre-wrap select-text">
          {markFound(source, used).map((p, i) => (p.found ? <mark key={i} className="rounded-sm bg-ink px-0.5 text-surface">{p.text}</mark> : p.text))}
        </p>
      </details>
    </div>
  );
}
