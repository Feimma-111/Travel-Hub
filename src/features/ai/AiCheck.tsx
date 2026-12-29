import { useEffect, useRef, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import { saveCheck } from '../../db/repo';
import type { BorderEntry } from '../../db/schema';
import { askForAudit, comparisons, reviewAudit, type AuditPoint } from '../../lib/ai/audit';
import type { TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { countryName } from '../../lib/places';
import { Button } from '../../ui/controls';
import { DraftMark, Working } from './parts';
import { ai, problemText, useAiReady } from './useAi';

/** Looks for facts on one sheet that contradict each other. It adds to the app's own checks and never replaces them. */
export function AiCheck({ entry, data }: { entry: BorderEntry; data: TripData }) {
  const ready = useAiReady();
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'nothing'>('idle');
  const [points, setPoints] = useState<AuditPoint[]>([]);
  const [added, setAdded] = useState<string[]>([]);
  const [failed, setFailed] = useState('');
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);
  // An answer about an older version of the sheet would only confuse.
  const asked = comparisons(entry, data);
  const key = JSON.stringify(asked);
  useEffect(() => {
    stop.current?.abort();
    setState('idle');
    setPoints([]);
  }, [key]);
  if (!ready && state === 'idle' && !failed) return null;

  const run = async () => {
    setFailed('');
    if (asked.length === 0) return setState('nothing');
    const { signal } = (stop.current = new AbortController());
    setState('busy');
    try {
      const found = reviewAudit(await ai.ask({ ...askForAudit(asked), signal }), asked);
      if (signal.aborted) return;
      setPoints(found);
      setState('done');
    } catch (error) {
      if (signal.aborted) return;
      setFailed(problemText(error));
      setState('idle');
    }
  };
  const add = async (p: AuditPoint) => {
    await saveCheck({ id: newId(), tripId: entry.tripId, label: `${countryName(entry.country)}: ${p.point}`, done: false, createdAt: Date.now() });
    setAdded((list) => [...list, p.point]);
  };

  return (
    <section aria-label="AI check" className="space-y-3">
      {state !== 'busy' && <Button onClick={run}><Sparkles size={18} aria-hidden />{state === 'idle' ? 'Let AI look for mismatches' : 'Look again'}</Button>}
      {state === 'busy' && <Working onCancel={() => { stop.current?.abort(); setState('idle'); }}>Comparing names, purpose, next stop and places…</Working>}
      {failed && <p role="alert" className="font-semibold text-danger">{failed}</p>}
      {state === 'nothing' && <p role="status">There is nothing to compare yet. Notes, supporting papers or a second document give it something to work with.</p>}
      {state === 'done' && points.length === 0 && <p role="status">Nothing stood out. The AI can miss things, and it does not know any country’s rules.</p>}
      {state === 'done' && points.length > 0 && (
        <div className="space-y-3 rounded-md border border-line bg-surface p-4">
          <DraftMark />
          <ul className="space-y-4">
            {points.map((p) => (
              <li key={p.point} className="space-y-1">
                <p className="font-bold">{p.point}</p>
                {p.suggestion && <p>{p.suggestion}</p>}
                <ul className="text-sm text-muted">{p.facts.map((f) => <li key={f.label + f.value}>{f.label}: {f.value}</li>)}</ul>
                {added.includes(p.point)
                  ? <p className="flex min-h-11 items-center gap-1 font-semibold text-ok"><Check size={18} aria-hidden />On your checklist</p>
                  : <Button variant="quiet" className="-ml-4" onClick={() => add(p)}>Add to checklist</Button>}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">It compares only what is on this sheet. It does not know any country’s rules.</p>
        </div>
      )}
    </section>
  );
}
