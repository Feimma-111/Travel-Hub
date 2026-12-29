import { Link } from 'wouter';
import { CircleAlert, Info, Plus, TriangleAlert } from 'lucide-react';
import type { WatchOut } from '../db/schema';
import { DraftMark } from '../features/ai/parts';
import { categoryLabel, severityLabel } from '../lib/watchouts';
import { buttonClass } from './controls';

const looks = {
  critical: { Icon: CircleAlert, style: 'border-danger bg-danger-bg text-danger' },
  important: { Icon: TriangleAlert, style: 'border-warn bg-warn-bg text-warn' },
  info: { Icon: Info, style: 'border-line bg-surface text-muted' },
};

export function WatchOutList({ items }: { items: WatchOut[] }) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Watch-outs" className="space-y-2">
      {items.map((w) => {
        const { Icon, style } = looks[w.severity];
        return (
          <li key={w.id}>
            <Link href={`/watch/${w.id}`} className={`flex gap-3 rounded-md border p-3 ${style}`}>
              <Icon size={20} className="mt-0.5 shrink-0" aria-hidden />
              <span className="min-w-0">
                <span className="block font-bold">{w.title}</span>
                {w.note && <span className="block whitespace-pre-line text-ink">{w.note}</span>}
                <span className="block text-sm">{severityLabel[w.severity]} · {categoryLabel[w.category]}</span>
                {w.aiDraft && <DraftMark className="mt-1 border-current" />}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AddWatchOut({ scope }: { scope: WatchOut['scope'] }) {
  return <Link href={`/watch/new/${scope.kind}/${scope.id}`} className={buttonClass('quiet', '-ml-4')}><Plus size={20} aria-hidden />Add a watch-out</Link>;
}
