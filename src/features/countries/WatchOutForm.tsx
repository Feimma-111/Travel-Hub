import { useLocation } from 'wouter';
import { PHASES, SEVERITIES, WATCH_CATEGORIES, watchOutSchema, type WatchOut } from '../../db/schema';
import { deleteWatchOut, saveWatchOut } from '../../db/repo';
import type { TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { countryName } from '../../lib/places';
import { schemaErrors, useDraft } from '../../lib/useDraft';
import { categoryLabel, phaseLabel, severityLabel } from '../../lib/watchouts';
import { Button, ConfirmButton, Field, Segmented, TextArea, TextField } from '../../ui/controls';
import { FormEnd } from '../../ui/layout';
import { DraftMark } from '../ai/parts';

/** The usual moment for each kind, so most notes need no extra choice. */
const usualPhase: Partial<Record<WatchOut['category'], WatchOut['phase']>> = { entry: 'border', transit: 'transit', weather: 'before' };

export function WatchOutForm({ watchOut, scope, data }: { watchOut?: WatchOut; scope: WatchOut['scope']; data: TripData }) {
  const [, go] = useLocation();
  const { draft, patch, errors, failed, onSubmit } = useDraft<WatchOut>(() => {
    const travelling = scope.kind === 'transfer';
    return watchOut ?? {
      id: newId(), tripId: data.trip.id, scope, title: '', note: '', category: travelling ? 'transit' : 'safety', severity: 'important',
      phase: travelling ? 'transit' : 'ground', aiDraft: false, createdAt: Date.now(), updatedAt: Date.now(),
    };
  }, (d) => schemaErrors(watchOutSchema, d));
  const back = () => (history.length > 1 ? history.back() : go('/'));
  const countries = [...new Set([...data.legs.map((l) => l.country), ...(draft.scope.kind === 'country' ? [draft.scope.id] : [])])];
  const groups: [WatchOut['scope']['kind'], string, [string, string][]][] = [
    ['country', 'Country', countries.map((c) => [c, countryName(c)])],
    ['city', 'City', data.legs.filter((l) => l.city).map((l) => [l.id, l.city])],
    ['booking', 'Booking', data.bookings.map((b) => [b.id, b.title])],
    ['transfer', 'Transfer card', data.transfers.map((t) => [t.id, t.title])],
  ];

  return (
    <form onSubmit={onSubmit(async (d) => { await saveWatchOut(d); back(); })} noValidate className="max-w-2xl space-y-6 pb-8">
      <h1 className="text-2xl font-bold">{watchOut ? 'Edit' : 'New'} watch-out</h1>
      {draft.aiDraft && (
        <div className="space-y-2 rounded-md border border-warn bg-warn-bg p-3">
          <DraftMark />
          <p>The AI took this from a text you pasted. Compare it with a source you trust.</p>
          <Button onClick={() => patch({ aiDraft: false })}>I checked it</Button>
        </div>
      )}
      {watchOut?.aiDraft && !draft.aiDraft && <p role="status" className="font-semibold text-ok">Marked as checked. Save to keep it.</p>}
      <TextField label="What to watch out for" value={draft.title} error={errors.title} placeholder="Stamp your ticket before you board" onChange={(title) => patch({ title })} />
      <TextArea label="Details" value={draft.note} onChange={(note) => patch({ note })} />
      <Segmented label="How serious" value={draft.severity} options={SEVERITIES.map((s) => [s, severityLabel[s]])} onChange={(severity) => patch({ severity })} />
      <p className="-mt-4 text-sm text-muted">{draft.severity === 'info' ? 'Shows only where you saved it.' : 'Also shows on the bookings, transfer cards and border sheets it affects.'}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Kind">
          {(props) => (
            <select {...props} value={draft.category} className="control"
              onChange={(e) => { const category = e.target.value as WatchOut['category']; patch({ category, phase: usualPhase[category] ?? draft.phase }); }}>
              {WATCH_CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel[c]}</option>)}
            </select>
          )}
        </Field>
        <Field label="When it matters">
          {(props) => <select {...props} value={draft.phase} onChange={(e) => patch({ phase: e.target.value as WatchOut['phase'] })} className="control">{PHASES.map((p) => <option key={p} value={p}>{phaseLabel[p]}</option>)}</select>}
        </Field>
      </div>
      <Field label="Where">
        {(props) => (
          <select {...props} value={`${draft.scope.kind}:${draft.scope.id}`} className="control"
            onChange={(e) => { const [kind, id] = e.target.value.split(':') as [WatchOut['scope']['kind'], string]; patch({ scope: { kind, id } }); }}>
            {groups.map(([kind, label, options]) => options.length > 0 && <optgroup key={kind} label={label}>{options.map(([id, name]) => <option key={id} value={`${kind}:${id}`}>{name}</option>)}</optgroup>)}
          </select>
        )}
      </Field>
      <FormEnd save="Save watch-out" failed={failed} cancel={back} />
      {watchOut && (
        <div className="border-t border-line pt-5">
          <ConfirmButton title="Delete this watch-out?" action="Delete" body="It cannot be undone." onConfirm={async () => { await deleteWatchOut(watchOut.id); back(); }}>Delete watch-out</ConfirmButton>
        </div>
      )}
    </form>
  );
}
