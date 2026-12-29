import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { Route } from 'lucide-react';
import { BOOKING_STATUSES, BOOKING_TYPES, bookingSchema, type Booking, type BookingType, type Place } from '../../db/schema';
import type { TripData } from '../../lib/hooks';
import { saveBooking } from '../../db/repo';
import { newId } from '../../lib/ids';
import type { BookingFill } from '../../lib/ai/tasks';
import { defaultTitle, statusLabel, typeInfo } from '../../lib/bookingTypes';
import { zoneAfterCountryChange } from '../../lib/places';
import { clockChangeIssue, toMs, type ZonedTime } from '../../lib/time';
import { Button, Field, Segmented, TextArea, TextField, buttonClass } from '../../ui/controls';
import { TypePlate } from '../../ui/icons';
import { CountrySelect, ZoneSelect } from '../../ui/place-fields';
import { PasteLink } from '../ai/PasteLink';

export function TypePicker() {
  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">What are you adding?</h1>
      <PasteLink kind="booking" title="Paste a confirmation" className="mb-3">The AI on your computer fills in the form, and you check it.</PasteLink>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {BOOKING_TYPES.map((type) => (
          <li key={type}>
            <Link href={`/bookings/new/${type}`} className="flex h-full min-h-16 items-center gap-3 rounded-md border border-line bg-surface p-3 font-semibold hover:border-accent">
              <TypePlate type={type} />{typeInfo[type].label}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/bookings/transfer/new" className="flex h-full min-h-16 items-center gap-3 rounded-md border border-line bg-surface p-3 font-semibold hover:border-accent">
            <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-ink" aria-hidden><Route size={19} /></span>Transfer card
          </Link>
        </li>
      </ul>
      <p className="mt-4 text-muted">A transfer card holds step-by-step directions between two places.</p>
    </div>
  );
}

/** Times stay as raw input until saving; an empty optional time becomes null. */
type Draft = Omit<Booking, 'end' | 'changeDeadline' | 'to'> & { end: ZonedTime; changeDeadline: ZonedTime; to: Place };

const emptyPlace = (country = ''): Place => ({ name: '', address: '', country, detail: '', coords: '' });

/**
 * Country and zone are filled in only when the whole trip is in one country.
 * Otherwise they start empty: a wrong guess would save a wrong time.
 */
function newDraft(type: BookingType, { trip, legs }: TripData): Draft {
  const only = new Set(legs.map((l) => l.country)).size === 1 ? legs[0] : undefined;
  const country = only?.country ?? '';
  const start = { local: '', tz: only && legs.every((l) => l.tz === only.tz) ? only.tz : '' };
  const blank = { local: '', tz: typeInfo[type].hasTo ? '' : start.tz };
  return {
    id: newId(), tripId: trip.id, type, status: 'confirmed', title: '', operator: '', reference: '',
    start, end: blank, changeDeadline: blank,
    from: emptyPlace(country), to: emptyPlace(),
    serviceNumber: '', ticketNumber: '', seat: '', car: '', platform: '', gate: '',
    phone: '', instructions: '', notes: '', createdAt: Date.now(), updatedAt: Date.now(),
  };
}

const toDraft = (b: Booking): Draft => {
  const blank = { local: '', tz: b.start.tz };
  return { ...b, end: b.end ?? blank, changeDeadline: b.changeDeadline ?? blank, to: b.to ?? emptyPlace() };
};

function fromDraft(d: Draft): Booking {
  const orNull = (t: ZonedTime) => (t.local ? t : null);
  const { hasTo } = typeInfo[d.type];
  const booking = { ...d, end: orNull(d.end), changeDeadline: orNull(d.changeDeadline), to: hasTo ? d.to : null };
  return { ...booking, title: d.title.trim() || defaultTitle(booking) };
}

function check(booking: Booking): Record<string, string> {
  const errors: Record<string, string> = {};
  const result = bookingSchema.safeParse(booking);
  for (const issue of result.error?.issues ?? []) errors[issue.path.join('.')] ??= issue.message;
  if (typeInfo[booking.type].transport || booking.type === 'stay') {
    if (!booking.from.name.trim()) errors['from.name'] = booking.type === 'stay' ? 'Enter the property name' : 'Enter where it leaves from';
    if (booking.to && !booking.to.name.trim()) errors['to.name'] = 'Enter where it goes';
  }
  if (booking.type === 'stay' && !booking.end) errors['end.local'] = 'Enter the check-out time';
  if (result.success && booking.end && toMs(booking.end) <= toMs(booking.start)) {
    errors['end.local'] = 'This is not after the start. Check both dates and time zones.';
  }
  return errors;
}

const clockNote = (t: ZonedTime): string | undefined => {
  if (!t.local || !t.tz) return undefined;
  try {
    const issue = clockChangeIssue(t);
    if (issue === 'skipped') return 'Clocks go forward and skip this time. Check your ticket.';
    if (issue === 'repeated') return 'Clocks go back, so this time happens twice. The first one is used.';
  } catch { /* a half-typed date is not a problem yet */ }
  return undefined;
};

/** A form that was filled in from pasted text. Nothing in it is saved until you press Save. */
export type Review<T> = { fill: T; title: string; notes: ReactNode; onSaved: (id: string) => void; onSkip: () => void };

/** Country and zone from the trip stay unless the text gave its own. */
function filledDraft({ type, values }: BookingFill, data: TripData): Draft {
  const empty = newDraft(type, data);
  const from = { ...values.from, country: values.from.country || (values.from.name ? '' : empty.from.country) };
  return { ...empty, ...values, from };
}

export function BookingForm({ type, booking, data, review }: { type: BookingType; booking?: Booking; data: TripData; review?: Review<BookingFill> }) {
  const [, go] = useLocation();
  const [draft, setDraft] = useState<Draft>(() => (booking ? toDraft(booking) : review ? filledDraft(review.fill, data) : newDraft(type, data)));
  // Checked from the first save attempt on, so each error clears as it is fixed.
  // A filled-in form shows at once what is still missing.
  const [tried, setTried] = useState(Boolean(review));
  const errors = tried ? check(fromDraft(draft)) : {};
  const [failed, setFailed] = useState('');
  const info = typeInfo[draft.type];
  const suggested = [...new Set(data.legs.map((l) => l.country))];
  const patch = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));

  const setCountry = (side: 'from' | 'to', country: string) =>
    setDraft((d) => {
      const next = { ...d, [side]: { ...d[side], country } };
      if (side === 'from') next.start = { ...d.start, tz: zoneAfterCountryChange(country, d.start.tz) };
      if (side === 'to') next.end = { ...d.end, tz: zoneAfterCountryChange(country, d.end.tz) };
      // One place means one clock.
      if (!info.hasTo) next.end = { ...d.end, tz: next.start.tz };
      return next;
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next = fromDraft(draft);
    setTried(true);
    if (Object.keys(check(next)).length > 0) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus());
      return;
    }
    try {
      await saveBooking(next);
      if (review) review.onSaved(next.id);
      else go(`/bookings/${next.id}`, { replace: true });
    } catch (error) {
      setFailed(`This did not save: ${error instanceof Error ? error.message : 'unknown error'}. Your entries are still here.`);
    }
  };

  const time = (key: 'start' | 'end', label: string, country: string) => (
    <div className="grid gap-3 sm:grid-cols-2">
      <TextField label={label} type="datetime-local" value={draft[key].local} error={errors[`${key}.local`]} hint={clockNote(draft[key])}
        onChange={(local) => patch({ [key]: { ...draft[key], local } })} />
      {(key === 'start' || info.hasTo) && (
        <ZoneSelect value={draft[key].tz} country={country} error={errors[`${key}.tz`]} hint={draft[key].tz ? 'Local time where this happens' : 'Filled in when you choose the country'}
          onChange={(tz) => patch({ [key]: { ...draft[key], tz }, ...(info.hasTo ? {} : { end: { ...draft.end, tz } }) })} />
      )}
    </div>
  );

  const place = (side: 'from' | 'to', label: string) => (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label={label} value={draft[side].name} error={errors[`${side}.name`]} autoCapitalize="words"
          onChange={(name) => patch({ [side]: { ...draft[side], name } })} />
        <CountrySelect value={draft[side].country} suggested={suggested} onChange={(c) => setCountry(side, c)} />
      </div>
      <TextField label={info.detail} value={draft[side].detail} onChange={(detail) => patch({ [side]: { ...draft[side], detail } })} />
      <TextField label="Address" value={draft[side].address} autoCapitalize="words"
        onChange={(address) => patch({ [side]: { ...draft[side], address } })} />
    </>
  );

  return (
    <form onSubmit={submit} noValidate className="space-y-7 pb-8">
      <h1 className="flex items-center gap-3 text-2xl font-bold">
        <TypePlate type={draft.type} />{review ? review.title : `${booking ? 'Edit' : 'Add'} ${info.label.toLowerCase()}`}
      </h1>
      {review && (
        <>
          <p className="-mt-4 text-muted">Nothing is saved yet. Compare it with your text{Object.keys(errors).length > 0 && <>, and fill in <strong className="text-danger">what is marked in red</strong></>}.</p>
          {review.notes}
          <Field label="Kind of booking">
            {(props) => <select {...props} value={draft.type} onChange={(e) => patch({ type: e.target.value as BookingType })} className="control">{BOOKING_TYPES.map((t) => <option key={t} value={t}>{typeInfo[t].label}</option>)}</select>}
          </Field>
        </>
      )}

      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">{info.hasTo ? info.start : 'Where and when'}</legend>
        {place('from', info.from)}
        {time('start', info.start, draft.from.country)}
        {!info.hasTo && time('end', info.end, draft.from.country)}
      </fieldset>

      {info.hasTo && (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-lg font-bold">{info.end}</legend>
          {place('to', info.to)}
          {time('end', info.end, draft.to.country)}
        </fieldset>
      )}

      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">Booking</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Booking reference" mono value={draft.reference} autoCapitalize="characters" onChange={(reference) => patch({ reference })} />
          <TextField label={info.transport ? 'Carrier' : 'Company'} value={draft.operator} autoCapitalize="words" onChange={(operator) => patch({ operator })} />
          {info.fields.map(([key, label]) => (
            <TextField key={key} label={label} mono value={draft[key]} autoCapitalize="characters" onChange={(value) => patch({ [key]: value })} />
          ))}
          <TextField label="Phone" type="tel" value={draft.phone} onChange={(phone) => patch({ phone })} />
        </div>
        <Segmented label="Status" value={draft.status} onChange={(status) => patch({ status })}
          options={BOOKING_STATUSES.map((s) => [s, statusLabel[s]])} />
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">Notes and deadlines</legend>
        <TextField label="Title" value={draft.title} placeholder={defaultTitle(draft)} hint="Leave empty to use the suggestion" onChange={(title) => patch({ title })} />
        <TextArea label="Check-in instructions" value={draft.instructions} onChange={(instructions) => patch({ instructions })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Change or cancel by" type="datetime-local" value={draft.changeDeadline.local} error={errors['changeDeadline.local']}
            onChange={(local) => patch({ changeDeadline: { local, tz: draft.changeDeadline.tz || draft.start.tz } })} />
          {draft.changeDeadline.local && (
            <ZoneSelect value={draft.changeDeadline.tz} country={draft.from.country} error={errors['changeDeadline.tz']}
              onChange={(tz) => patch({ changeDeadline: { ...draft.changeDeadline, tz } })} />
          )}
        </div>
        <TextArea label="Private notes" value={draft.notes} onChange={(notes) => patch({ notes })} />
      </fieldset>

      {failed && <p role="alert" className="font-semibold text-danger">{failed}</p>}
      {!booking && <p className="text-muted">You can attach the PDF or QR code after saving.</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" variant="primary" className="flex-1 sm:flex-none">Save booking</Button>
        {review ? <Button onClick={review.onSkip}>Skip this one</Button> : <Link href={booking ? `/bookings/${booking.id}` : '/bookings'} className={buttonClass('plain')}>Cancel</Link>}
      </div>
    </form>
  );
}
