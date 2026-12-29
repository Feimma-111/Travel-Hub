import { useLocation } from 'wouter';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { PAYMENTS, STEP_KINDS, transferSchema, type Place, type Transfer, type TransferStep } from '../../db/schema';
import { saveTransfer } from '../../db/repo';
import { isLive, typeInfo } from '../../lib/bookingTypes';
import type { TransferFill } from '../../lib/ai/tasks';
import type { TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { languageName, languages, languagesFor, phraseFor } from '../../lib/phrases';
import { countryName } from '../../lib/places';
import { datePart, formatDay, type ZonedTime } from '../../lib/time';
import { parseCoords } from '../../lib/transfers';
import { schemaErrors, useDraft } from '../../lib/useDraft';
import { Button, Field, Segmented, TextArea, TextField } from '../../ui/controls';
import { FormEnd, FormPart } from '../../ui/layout';
import { CountrySelect, ZoneSelect } from '../../ui/place-fields';
import { DriverExtra } from '../ai/DriverExtra';
import { PasteLink } from '../ai/PasteLink';
import type { Review } from '../bookings/BookingForm';
import { payLabel } from './TransferDetail';

type Anchor = Transfer['anchor'];
type Draft = Omit<Transfer, 'leaveBy'> & { leaveBy: ZonedTime };

const emptyPlace = (): Place => ({ name: '', address: '', country: '', detail: '', coords: '' });
const newStep = (kind: TransferStep['kind'] = 'walk'): TransferStep => ({ id: newId(), kind, text: '', line: '', stops: null, minutes: null });

/** Fills both ends from your bookings: the stay you leave from, or the one you go to. */
function endsFor(anchor: Anchor, { bookings }: TripData): { from: Place; to: Place; tz: string } {
  const booking = bookings.find((b) => b.id === anchor.id);
  if (!booking || anchor.kind === 'none' || anchor.kind === 'leg') return { from: emptyPlace(), to: emptyPlace(), tz: '' };
  const at = anchor.kind === 'before' ? booking.start : (booking.end ?? booking.start);
  const day = datePart(at);
  const stay = bookings.find((b) => {
    if (b.id === booking.id || b.type !== 'stay' || !b.end || !isLive(b)) return false;
    const [checkIn, checkOut] = [datePart(b.start), datePart(b.end)];
    return anchor.kind === 'before' ? checkIn < day && day <= checkOut : checkIn <= day && day < checkOut;
  });
  const other = stay ? { ...stay.from } : emptyPlace();
  return anchor.kind === 'before'
    ? { from: other, to: { ...booking.from }, tz: at.tz }
    : { from: { ...(booking.to ?? booking.from) }, to: other, tz: at.tz };
}

function blank(anchor: Anchor, data: TripData): Draft {
  const { from, to, tz } = endsFor(anchor, data);
  return {
    id: newId(), tripId: data.trip.id, title: '', anchor, from, to, steps: [newStep()], bufferMinutes: 0, leaveBy: { local: '', tz }, lastTransit: '',
    tickets: { buy: '', pay: [], reservation: 'unknown', validation: '', luggage: '' },
    planB: { route: '', taxiStand: '', taxiFare: '', rideshare: '' }, driver: { lang: '', phrase: '', name: '', address: '', extra: '', extraMeaning: '', aiDraft: false },
    createdAt: Date.now(), updatedAt: Date.now(),
  };
}

const suggestedTitle = (d: Draft) => (d.from.name && d.to.name ? `${d.from.name} to ${d.to.name}` : d.to.name || d.from.name || 'Transfer');
/** Untouched rows are dropped, so an empty first step is not an error. */
const isUsed = (s: TransferStep) => Boolean(s.text.trim() || s.line.trim() || s.stops !== null || s.minutes !== null);

const finish = (d: Draft): Transfer => ({
  ...d,
  title: d.title.trim() || suggestedTitle(d),
  steps: d.steps.filter(isUsed),
  leaveBy: d.leaveBy.local ? d.leaveBy : null,
});

function check(d: Draft) {
  // Errors are keyed by step id, because unused rows shift the numbers.
  const errors = schemaErrors(transferSchema, finish(d));
  for (const s of d.steps.filter(isUsed)) if (!s.text.trim()) errors[s.id] = 'Say what to do';
  for (const side of ['from', 'to'] as const) {
    if (d[side].coords.trim() && !parseCoords(d[side].coords)) errors[`${side}.coords`] = 'Use the form 47.5003, 19.0839';
  }
  return errors;
}

export function NumberField({ label, value, onChange, max, hint, error }: { label: string; value: number | null; onChange: (value: number | null) => void; max: number; hint?: string; error?: string }) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(props) => (
        <input {...props} type="number" inputMode="numeric" min={0} max={max} value={value ?? ''} className="control font-mono"
          onChange={(e) => onChange(e.target.value === '' ? null : Math.min(max, Math.max(0, Math.round(Number(e.target.value)))))} />
      )}
    </Field>
  );
}

function filled(fill: TransferFill, empty: Draft): Draft {
  const { from, to, steps, lastTransit, buy, validation, route, taxiStand, taxiFare } = fill;
  return { ...empty, from, to, steps, lastTransit, tickets: { ...empty.tickets, buy, validation }, planB: { ...empty.planB, route, taxiStand, taxiFare } };
}

export function TransferForm({ transfer, anchor = { kind: 'none', id: '' }, data, review }: { transfer?: Transfer; anchor?: Anchor; data: TripData; review?: Review<TransferFill> }) {
  const [, go] = useLocation();
  const { draft, setDraft, patch, errors, failed, onSubmit } = useDraft<Draft>(() => {
    if (transfer) return { ...transfer, leaveBy: transfer.leaveBy ?? { local: '', tz: endsFor(transfer.anchor, data).tz } };
    return review ? filled(review.fill, blank(anchor, data)) : blank(anchor, data);
  }, check);
  const suggested = [...new Set(data.legs.map((l) => l.country))];
  const live = data.bookings.filter(isLive).sort((a, b) => a.start.local.localeCompare(b.start.local));
  const { tickets, planB, driver } = draft;

  const setAnchor = (value: string) => {
    const [kind, id = ''] = value.split(':') as [Anchor['kind'], string?];
    const next = { kind, id };
    const ends = endsFor(next, data);
    // Fill only what is still empty. Never overwrite something typed.
    const keep = (mine: Place, found: Place) => (mine.name || mine.address ? mine : found);
    setDraft((d) => ({ ...d, anchor: next, from: keep(d.from, ends.from), to: keep(d.to, ends.to), leaveBy: { ...d.leaveBy, tz: d.leaveBy.tz || ends.tz } }));
  };
  const patchStep = (id: string, changes: Partial<TransferStep>) => patch({ steps: draft.steps.map((s) => (s.id === id ? { ...s, ...changes } : s)) });
  const move = (index: number, by: number) => {
    const steps = [...draft.steps];
    const [step] = steps.splice(index, 1);
    steps.splice(index + by, 0, step!);
    patch({ steps });
  };
  const setLang = (lang: string) => {
    // Swap the phrase only if it is still a suggested one.
    const untouched = !driver.phrase || driver.phrase === phraseFor(driver.lang);
    // A draft in the old language is of no use to the new driver.
    patch({ driver: { ...driver, lang, phrase: untouched ? phraseFor(lang) : driver.phrase, ...(driver.aiDraft && { extra: '', aiDraft: false }) } });
  };

  const place = (side: 'from' | 'to', label: string) => {
    const value = draft[side];
    const set = (changes: Partial<Place>) => patch({ [side]: { ...value, ...changes } });
    return (
      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">{label}</legend>
        <TextField label="Place" value={value.name} autoCapitalize="words" onChange={(name) => set({ name })} />
        <TextField label="Exact spot" value={value.detail} hint="Terminal, entrance, exit or bus bay" onChange={(detail) => set({ detail })} />
        <TextField label="Address" value={value.address} autoCapitalize="words" onChange={(address) => set({ address })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <CountrySelect value={value.country} suggested={suggested} onChange={(country) => set({ country })} />
          <TextField label="Coordinates" value={value.coords} error={errors[`${side}.coords`]} placeholder="47.5003, 19.0839" hint="Optional. For places a map app cannot find" onChange={(coords) => set({ coords })} />
        </div>
      </fieldset>
    );
  };

  const likely = languagesFor(draft.to.country);
  const save = onSubmit(async (d) => {
    await saveTransfer(finish(d));
    if (review) review.onSaved(d.id);
    else go(`/bookings/transfer/${d.id}`, { replace: true });
  });

  return (
    <form onSubmit={save} noValidate className="space-y-7 pb-8">
      <h1 className="text-2xl font-bold">{review ? review.title : `${transfer ? 'Edit' : 'New'} transfer card`}</h1>
      {review && <><p className="-mt-4 text-muted">Nothing is saved yet. Compare it with your text.</p>{review.notes}</>}
      {!transfer && !review && <PasteLink kind="directions" title="Paste directions">The AI on your computer turns them into steps, and you check them.</PasteLink>}
      <Field label="Show it with" hint="The card appears next to this in your timeline">
        {(props) => (
          <select {...props} value={draft.anchor.kind === 'none' ? 'none' : `${draft.anchor.kind}:${draft.anchor.id}`} onChange={(e) => setAnchor(e.target.value)} className="control">
            <option value="none">On its own</option>
            {(['before', 'after'] as const).map((kind) => (
              <optgroup key={kind} label={kind === 'before' ? 'Getting to' : 'After'}>
                {live.map((b) => <option key={b.id} value={`${kind}:${b.id}`}>{kind === 'before' ? 'Getting to' : 'After'}: {b.title}, {formatDay(datePart(b.start))} ({typeInfo[b.type].label.toLowerCase()})</option>)}
              </optgroup>
            ))}
            {data.legs.length > 0 && <optgroup label="In a city">{data.legs.map((l) => <option key={l.id} value={`leg:${l.id}`}>{l.city || countryName(l.country)}</option>)}</optgroup>}
          </select>
        )}
      </Field>

      {place('from', 'From')}
      {place('to', 'To')}

      <fieldset className="space-y-3">
        <legend className="text-lg font-bold">Steps</legend>
        <p className="text-muted">Write each one as you would want to read it while walking.</p>
        {draft.steps.map((s, i) => (
          <div key={s.id} role="group" aria-label={`Step ${i + 1}`} className="space-y-3 rounded-md border border-line bg-surface p-3">
            <Segmented label={`Step ${i + 1}`} value={s.kind} onChange={(kind) => patchStep(s.id, { kind })}
              options={STEP_KINDS.map((k) => [k, { walk: 'Walk', ride: 'Ride', wait: 'Wait', other: 'Other' }[k]])} />
            <TextField label="What to do" value={s.text} error={errors[s.id]} placeholder={s.kind === 'ride' ? 'Take metro M4 to Kálvin tér' : 'Leave by the south exit'} onChange={(text) => patchStep(s.id, { text })} />
            {s.kind === 'ride' && <TextField label="Line and direction" value={s.line} placeholder="M4 towards Kelenföld" onChange={(line) => patchStep(s.id, { line })} />}
            <div className="grid grid-cols-2 gap-3">
              <NumberField label="Minutes" value={s.minutes} max={2880} onChange={(minutes) => patchStep(s.id, { minutes })} />
              {s.kind === 'ride' && <NumberField label="Number of stops" value={s.stops} max={200} onChange={(stops) => patchStep(s.id, { stops })} />}
            </div>
            <div className="flex items-center gap-2">
              <Button disabled={i === 0} aria-label={`Move step ${i + 1} up`} onClick={() => move(i, -1)}><ArrowUp size={18} aria-hidden /></Button>
              <Button disabled={i === draft.steps.length - 1} aria-label={`Move step ${i + 1} down`} onClick={() => move(i, 1)}><ArrowDown size={18} aria-hidden /></Button>
              <Button variant="quiet" className="ml-auto" onClick={() => patch({ steps: draft.steps.filter((x) => x.id !== s.id) })}><Trash2 size={18} aria-hidden />Remove</Button>
            </div>
          </div>
        ))}
        <Button onClick={() => patch({ steps: [...draft.steps, newStep(draft.steps.at(-1)?.kind === 'walk' ? 'ride' : 'walk')] })}><Plus size={20} aria-hidden />Add a step</Button>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">Timing</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <NumberField label={draft.anchor.kind === 'after' ? 'Minutes to get out first' : 'Spare minutes before departure'} value={draft.bufferMinutes} max={2880}
            hint={draft.anchor.kind === 'after' ? 'Bags, passport control, customs' : 'Check-in, security, finding the platform'} onChange={(m) => patch({ bufferMinutes: m ?? 0 })} />
          <TextField label="Last service of the night" type="time" value={draft.lastTransit} hint="You are warned if you would miss it" onChange={(lastTransit) => patch({ lastTransit })} />
          <TextField label="Leave by, if you want to set it yourself" type="datetime-local" value={draft.leaveBy.local} hint="Leave empty to work it out from the steps" onChange={(local) => patch({ leaveBy: { ...draft.leaveBy, local } })} />
          {draft.leaveBy.local && <ZoneSelect value={draft.leaveBy.tz} country={draft.from.country} error={errors['leaveBy.tz']} onChange={(tz) => patch({ leaveBy: { ...draft.leaveBy, tz } })} />}
        </div>
      </fieldset>

      <FormPart title="Show the driver" hint="Address in the local language" open={Boolean(driver.lang || driver.name || driver.address || driver.extra)}>
        <Field label="Language">
          {(props) => (
            <select {...props} value={driver.lang} onChange={(e) => setLang(e.target.value)} className="control">
              <option value="">{likely[0] ? `Automatic (${languageName(likely[0])})` : 'Not set'}</option>
              {likely.length > 0 && <optgroup label={`In ${countryName(draft.to.country)}`}>{likely.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}</optgroup>}
              <optgroup label="All">{languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}</optgroup>
            </select>
          )}
        </Field>
        <TextArea label="What to say" value={driver.phrase} hint={driver.phrase ? 'Check it with someone who speaks the language if you change it.' : `Leave empty to use: ${phraseFor(driver.lang || likely[0] || '') || 'only the name and address'}`} onChange={(phrase) => patch({ driver: { ...driver, phrase } })} />
        <TextField label="Name in local script" value={driver.name} placeholder={draft.to.name} onChange={(name) => patch({ driver: { ...driver, name } })} />
        <TextArea label="Address in local script" value={driver.address} hint="Copy it from the hotel’s own website or your booking" onChange={(address) => patch({ driver: { ...driver, address } })} />
        <DriverExtra driver={driver} lang={driver.lang || likely[0] || ''} 
          // The answer can arrive after other fields were edited.
          onChange={(changes) => setDraft((d) => ({ ...d, driver: { ...d.driver, ...changes } }))} />
      </FormPart>

      <FormPart title="Tickets and fares" open={Boolean(tickets.buy || tickets.pay.length || tickets.validation || tickets.luggage || tickets.reservation !== 'unknown')}>
        <TextField label="Where to buy" value={tickets.buy} onChange={(buy) => patch({ tickets: { ...tickets, buy } })} />
        <fieldset>
          <legend className="mb-1 text-sm font-semibold">Pay with</legend>
          <div className="flex flex-wrap gap-x-6">
            {PAYMENTS.map((p) => (
              <label key={p} className="flex min-h-12 items-center gap-2.5 font-medium">
                <input type="checkbox" className="size-6 accent-(--accent)" checked={tickets.pay.includes(p)}
                  onChange={(e) => patch({ tickets: { ...tickets, pay: PAYMENTS.filter((x) => (x === p ? e.target.checked : tickets.pay.includes(x))) } })} />{payLabel[p]}
              </label>
            ))}
          </div>
        </fieldset>
        <Segmented label="Reservation" value={tickets.reservation} options={[['unknown', 'Not sure'], ['no', 'Not needed'], ['yes', 'Needed']]} onChange={(reservation) => patch({ tickets: { ...tickets, reservation } })} />
        <TextField label="Validation" value={tickets.validation} placeholder="Stamp it before you board" onChange={(validation) => patch({ tickets: { ...tickets, validation } })} />
        <TextField label="Luggage" value={tickets.luggage} onChange={(luggage) => patch({ tickets: { ...tickets, luggage } })} />
      </FormPart>

      <FormPart title="Plan B" hint="If it is cancelled, closed or too late" open={Object.values(planB).some(Boolean)}>
        <TextArea label="Other route" value={planB.route} onChange={(route) => patch({ planB: { ...planB, route } })} />
        <TextField label="Official taxi stand" value={planB.taxiStand} onChange={(taxiStand) => patch({ planB: { ...planB, taxiStand } })} />
        <TextField label="Usual taxi fare" value={planB.taxiFare} hint="Useful for spotting an unfair price" onChange={(taxiFare) => patch({ planB: { ...planB, taxiFare } })} />
        <TextField label="Rideshare" value={planB.rideshare} hint="Which apps work, and where they pick up" onChange={(rideshare) => patch({ planB: { ...planB, rideshare } })} />
      </FormPart>

      <TextField label="Title" value={draft.title} placeholder={suggestedTitle(draft)} hint="Leave empty to use the suggestion" onChange={(title) => patch({ title })} />
      <FormEnd save="Save card" failed={failed} cancel={() => (review ? review.onSkip() : go(transfer ? `/bookings/transfer/${transfer.id}` : '/bookings'))} />
    </form>
  );
}
