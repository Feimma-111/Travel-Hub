import { useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { ChevronRight, CircleCheck, CircleDashed, Trash2 } from 'lucide-react';
import { deleteCheck, saveCheck } from '../../db/repo';
import type { Settings } from '../../db/schema';
import { useNow, type TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { automaticItems, manualItems } from '../../lib/readiness';
import { deviceTz, todayIn } from '../../lib/time';
import { beforeYouGo } from '../../lib/watchouts';
import { Button, TextField, buttonClass } from '../../ui/controls';
import { WatchOutList } from '../../ui/WatchOuts';

export function ChecklistPage({ data, settings }: { data: TripData; settings: Settings }) {
  const now = useNow(60_000);
  const [label, setLabel] = useState('');
  const automatic = automaticItems(data, todayIn(deviceTz(), now), now, settings.lastBackupAt);
  const manual = manualItems(data);
  const all = [...automatic, ...manual];
  const done = all.filter((i) => i.done).length;
  const createdAt = (id: string) => data.checks.find((c) => c.id === id)?.createdAt ?? Date.now();

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!label.trim()) return;
    await saveCheck({ id: newId(), tripId: data.trip.id, label, done: false, createdAt: Date.now() });
    setLabel('');
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Before you go</h1>
        <p className="text-lg font-semibold" role="status">{done === all.length ? 'Everything is ready.' : `${done} of ${all.length} ready`}</p>
      </div>
      <WatchOutList items={beforeYouGo(data.watchOuts)} />

      <section>
        <h2 className="text-lg font-bold">Checked for you</h2>
        <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-surface">
          {automatic.map((i) => (
            <li key={i.id}>
              <Link href={i.href ?? '/'} className="flex min-h-16 items-center gap-3 p-3">
                {i.done ? <CircleCheck size={28} className="shrink-0 text-ok" aria-hidden /> : <CircleDashed size={28} className="shrink-0 text-warn" aria-hidden />}
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{i.label}<span className="sr-only">{i.done ? ': ready' : ': not ready'}</span></span>
                  {!i.done && <span className="block text-muted">{i.detail}</span>}
                </span>
                <ChevronRight size={20} className="shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-lg font-bold">Tick these yourself</h2>
        <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-surface">
          {manual.map((i) => (
            <li key={i.id} className="flex items-center">
              <label className="flex min-h-16 flex-1 cursor-pointer items-center gap-3 p-3">
                <input type="checkbox" checked={i.done} className="size-7 shrink-0 accent-(--accent)"
                  onChange={(e) => saveCheck({ id: i.id, tripId: data.trip.id, label: i.label, done: e.target.checked, createdAt: createdAt(i.id) })} />
                <span><span className="block font-bold">{i.label}</span>{i.detail && <span className="block text-muted">{i.detail}</span>}</span>
              </label>
              {i.href && <Link href={i.href} aria-label={`Open: ${i.label}`} className={buttonClass('quiet')}>Open</Link>}
              {i.custom && <Button variant="quiet" aria-label={`Remove ${i.label}`} onClick={() => deleteCheck(i.id)}><Trash2 size={20} aria-hidden /></Button>}
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="mt-4 flex items-end gap-3">
          <div className="min-w-0 flex-1"><TextField label="Add your own" value={label} onChange={setLabel} /></div>
          <Button type="submit">Add</Button>
        </form>
      </section>
    </div>
  );
}
