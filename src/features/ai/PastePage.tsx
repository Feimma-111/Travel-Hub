import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { Check } from 'lucide-react';
import { saveWatchOut } from '../../db/repo';
import type { WatchOut } from '../../db/schema';
import { cleanText } from '../../lib/ai/ground';
import {
  MAX_TEXT, askForBookings, askForDirections, askForTips, reviewBookings, reviewDirections, reviewTips,
  type BookingFill, type Question, type Reviewed, type Tip, type TransferFill,
} from '../../lib/ai/tasks';
import type { TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { countryName } from '../../lib/places';
import { categoryLabel, severityLabel } from '../../lib/watchouts';
import { Button, Field, Segmented, buttonClass } from '../../ui/controls';
import { BackLink } from '../../ui/layout';
import { toast } from '../../ui/toast';
import { BookingForm } from '../bookings/BookingForm';
import { TransferForm } from '../transfers/TransferForm';
import type { PasteKind } from './PasteLink';
import { DraftMark, ReviewNotes, Working } from './parts';
import { ai, problemText, useAiReady } from './useAi';

const kinds: Record<PasteKind, { tab: string; title: string; hint: string; none: string }> = {
  booking: {
    tab: 'Booking', title: 'Paste a confirmation', hint: 'The whole email is fine, in any language. One email can hold several bookings.',
    none: 'No booking was found in this text.',
  },
  directions: { tab: 'Directions', title: 'Paste directions', hint: 'For example “How to reach us” from your hotel.', none: 'No directions were found in this text.' },
  tips: { tab: 'Tips', title: 'Paste tips', hint: 'From a host, a friend or a guide. Each one can become a watch-out.', none: 'No tips were found in this text.' },
};

type Result =
  | { kind: 'booking'; items: Reviewed<BookingFill>[] }
  | { kind: 'directions'; item: Reviewed<TransferFill> }
  | { kind: 'tips'; items: Tip[] };

/** Survives leaving the screen, but is never written to the device. */
let kept = '';

/** Values that have already arrived, while the answer is still being written. */
const valuesIn = (partial: string): string[] =>
  [...partial.matchAll(/"(?!type|kind|category|severity|phase|country)\w+"\s*:\s*"((?:[^"\\]|\\.){2,80})"/g)].map((m) => m[1]!.replace(/\\(.)/g, '$1'));

export function PastePage({ kind, data }: { kind: PasteKind; data: TripData }) {
  const [, go] = useLocation();
  const ready = useAiReady();
  const [text, setText] = useState(kept);
  const [progress, setProgress] = useState<{ note: string; values: string[] } | null>(null);
  const [failed, setFailed] = useState('');
  const [answered, setResult] = useState<Result | null>(null);
  // An answer about a booking is of no use on the tab for tips.
  const result = answered?.kind === kind ? answered : null;
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const source = cleanText(text);
  const words = kinds[kind];

  const read = async (event: FormEvent) => {
    event.preventDefault();
    setFailed('');
    if (!source) return setFailed('Paste some text first.');
    if (source.length > MAX_TEXT) return setFailed(`This text has ${source.length.toLocaleString('en')} characters. The limit is ${MAX_TEXT.toLocaleString('en')}. Paste only the part that matters.`);
    const { signal } = (stop.current = new AbortController());
    const waiting = 'Starting the model. The first time can take a minute or two.';
    setProgress({ note: waiting, values: [] });
    const ask = (question: Question) => ai.ask({
      ...question, signal,
      onText: (partial) => setProgress({ note: 'Reading your text…', values: valuesIn(partial).slice(-4) }),
      onRestart: () => setProgress({ note: 'The other computer stopped answering. Trying again on this one.', values: [] }),
    });
    try {
      let next: Result | null = null;
      if (kind === 'booking') {
        const items = reviewBookings(await ask(askForBookings(source, data)), source, data);
        if (items.length) next = { kind, items };
      } else if (kind === 'directions') {
        const item = reviewDirections(await ask(askForDirections(source)), source, data);
        if (item) next = { kind, item };
      } else {
        const items = reviewTips(await ask(askForTips(source)), source);
        if (items.length) next = { kind, items };
      }
      if (signal.aborted) return;
      if (next) {
        setResult(next);
        window.scrollTo(0, 0);
      } else setFailed(words.none);
    } catch (error) {
      if (!signal.aborted) setFailed(problemText(error));
    } finally {
      if (stop.current?.signal === signal) setProgress(null);
    }
  };

  const finish = (path: string, message = '') => {
    kept = '';
    if (message) toast(message);
    go(path, { replace: true });
  };

  if (result?.kind === 'booking') return <ReviewEach items={result.items} source={source} data={data} finish={finish} />;
  if (result?.kind === 'directions') {
    const { item } = result;
    return (
      <TransferForm data={data} review={{
        fill: item, title: 'Check this transfer card', notes: <ReviewNotes source={source} {...item} />,
        onSaved: (id) => finish(`/bookings/transfer/${id}`), onSkip: () => setResult(null),
      }} />
    );
  }
  if (result?.kind === 'tips') return <TipList items={result.items} data={data} finish={finish} back={() => setResult(null)} />;

  // Without a model there is nothing to do here, unless some text is waiting.
  if (!ready && !text && !progress) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">{words.title}</h1>
        <p>This needs AI on a computer you own, and none is answering right now.</p>
        <div className="flex flex-wrap gap-3">
          <Link href="/settings/ai" className={buttonClass('primary')}>AI settings</Link>
          <Link href="/bookings/new" className={buttonClass('plain')}>Add it by hand</Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={read} className="space-y-5 pb-8">
      <div>
        <BackLink href="/bookings/new">Add by hand</BackLink>
        <h1 className="text-2xl font-bold">{words.title}</h1>
        <p className="text-muted">{words.hint}</p>
      </div>
      <Segmented label="What is it?" value={kind} options={(Object.keys(kinds) as PasteKind[]).map((k) => [k, kinds[k].tab])}
        onChange={(k) => { stop.current?.abort(); setProgress(null); setFailed(''); go(`/bookings/paste/${k}`, { replace: true }); }} />
      <Field label="Text" hint="It goes only to your own computer. Leave out card numbers and passwords.">
        {(props) => (
          <textarea {...props} value={text} rows={progress ? 3 : 10} readOnly={progress !== null} autoCorrect="off" spellCheck={false} className="control"
            onChange={(e) => { kept = e.target.value; setText(e.target.value); }} />
        )}
      </Field>
      {failed && <p role="alert" className="font-semibold text-danger">{failed}</p>}
      {failed && !ready && <p>Your text is still here. Check that Ollama is running and try again, or <Link href="/bookings/new" className="font-semibold text-accent underline">add it by hand</Link>.</p>}
      {progress ? (
        <>
          <Working onCancel={() => { stop.current?.abort(); setProgress(null); }}>{progress.note}</Working>
          {progress.values.length > 0 && <ul aria-hidden className="space-y-1 text-muted">{progress.values.map((v, i) => <li key={i} className="truncate">{v}</li>)}</ul>}
        </>
      ) : <Button type="submit" variant="primary" className="min-h-14 w-full text-lg sm:w-auto">{failed && failed !== words.none ? 'Try again' : 'Read it'}</Button>}
    </form>
  );
}

type Finish = (path: string, message?: string) => void;

/** One form after the other, so that each booking gets a look. */
function ReviewEach({ items, source, data, finish }: { items: Reviewed<BookingFill>[]; source: string; data: TripData; finish: Finish }) {
  const [index, setIndex] = useState(0);
  const [saved, setSaved] = useState<string[]>([]);
  const item = items[index]!;
  const next = (ids: string[]) => {
    setSaved(ids);
    if (index + 1 < items.length) {
      setIndex(index + 1);
      document.querySelector('form')?.parentElement?.scrollTo(0, 0);
      return window.scrollTo(0, 0);
    }
    if (ids.length === 1) return finish(`/bookings/${ids[0]}`);
    finish('/bookings', ids.length ? `${ids.length} bookings added` : 'Nothing was added');
  };
  return (
    <BookingForm key={index} type={item.type} data={data} review={{
      fill: item, title: items.length > 1 ? `Check booking ${index + 1} of ${items.length}` : 'Check this booking',
      notes: <ReviewNotes source={source} {...item} />,
      onSaved: (id) => next([...saved, id]), onSkip: () => next(saved),
    }} />
  );
}

function TipList({ items, data, finish, back }: { items: Tip[]; data: TripData; finish: Finish; back: () => void }) {
  const places: [string, WatchOut['scope'], string][] = [
    ...[...new Set(data.legs.map((l) => l.country))].map((c): [string, WatchOut['scope'], string] => [`country:${c}`, { kind: 'country', id: c }, countryName(c)]),
    ...data.legs.filter((l) => l.city).map((l): [string, WatchOut['scope'], string] => [`city:${l.id}`, { kind: 'city', id: l.id }, l.city]),
  ];
  const [where, setWhere] = useState(places.length === 1 ? places[0]![0] : '');
  const [added, setAdded] = useState<number[]>([]);
  const scope = places.find(([key]) => key === where)?.[1];
  const add = async (tip: Tip, i: number) => {
    await saveWatchOut({ ...tip, id: newId(), tripId: data.trip.id, scope: scope!, aiDraft: true, createdAt: Date.now(), updatedAt: Date.now() });
    setAdded((list) => [...list, i]);
  };
  if (places.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold">Add a stop first</h1>
        <p>A watch-out belongs to a country or city, and this trip has none yet. Your text is kept while you add one.</p>
        <Link href={`/trips/${data.trip.id}/edit`} className={buttonClass('primary')}>Edit this trip</Link>
      </div>
    );
  }
  return (
    <div className="space-y-5 pb-8">
      <div>
        <h1 className="text-2xl font-bold">{items.length} tip{items.length === 1 ? '' : 's'} found</h1>
        <p className="text-muted">Add the ones you want. They stay marked until you check them.</p>
      </div>
      <Field label="Where do they apply?" error={where ? undefined : 'Choose a place first'}>
        {(props) => (
          <select {...props} value={where} onChange={(e) => setWhere(e.target.value)} className="control">
            <option value="" disabled>Choose…</option>
            {places.map(([key, , name]) => <option key={key} value={key}>{name}</option>)}
          </select>
        )}
      </Field>
      <ul className="space-y-3">
        {items.map((tip, i) => (
          <li key={i} className="space-y-1 rounded-md border border-line bg-surface p-4">
            <DraftMark />
            <p className="font-bold">{tip.title}</p>
            <p>{tip.note}</p>
            <p className="text-sm text-muted">{severityLabel[tip.severity]} · {categoryLabel[tip.category]}</p>
            {added.includes(i)
              ? <p role="status" className="flex min-h-12 items-center gap-1 font-semibold text-ok"><Check size={18} aria-hidden />Added</p>
              : <Button disabled={!scope} aria-label={`Add: ${tip.title}`} onClick={() => add(tip, i)}>Add</Button>}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={() => finish(scope?.kind === 'country' ? `/countries/${scope.id}` : scope ? `/countries/${data.legs.find((l) => l.id === scope.id)!.country}` : '/')}>Done</Button>
        {added.length === 0 && <Button onClick={back}>Back to the text</Button>}
      </div>
    </div>
  );
}
