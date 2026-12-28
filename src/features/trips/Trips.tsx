import { useState, type FormEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/db';
import { deleteTrip, saveTrip, updateSettings } from '../../db/repo';
import { legSchema, tripSchema, type Leg, type Settings, type Trip } from '../../db/schema';
import { useTrips } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { zoneAfterCountryChange } from '../../lib/places';
import { deviceTz, formatRange, todayIn } from '../../lib/time';
import { tripStatus, type TripStatus } from '../../lib/timeline';
import { Button, ConfirmButton, Segmented, TextArea, TextField, buttonClass } from '../../ui/controls';
import { CountrySelect, ZoneSelect } from '../../ui/place-fields';
import { toast } from '../../ui/toast';
import { loadSampleTrip } from './sample';

const groups: [TripStatus, string][] = [['active', 'Active'], ['upcoming', 'Upcoming'], ['archived', 'Archived']];

export function TripList({ currentId, onPick }: { currentId?: string; onPick?: () => void }) {
  const trips = useTrips();
  const today = todayIn(deviceTz());
  if (!trips) return null;
  return (
    <div className="space-y-5">
      {groups.map(([status, label]) => {
        const list = trips.filter((t) => tripStatus(t, today) === status);
        if (list.length === 0) return null;
        return (
          <section key={status}>
            <h2 className="mb-1 text-sm font-semibold text-muted">{label}</h2>
            <ul className="divide-y divide-line rounded-md border border-line bg-surface">
              {list.map((t) => (
                <li key={t.id} className="flex items-center">
                  <button type="button" aria-pressed={t.id === currentId} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 p-3 text-left"
                    onClick={async () => { await updateSettings({ currentTripId: t.id }); onPick?.(); }}>
                    <span className="min-w-0 flex-1">
                      <span className="block leading-snug font-bold">{t.title}</span>
                      <span className="block text-sm text-muted">{formatRange(t.startDate, t.endDate)}</span>
                    </span>
                    {t.id === currentId && <Check size={20} className="shrink-0 text-accent" aria-label="Open now" />}
                  </button>
                  <Link href={`/trips/${t.id}/edit`} aria-label={`Edit ${t.title}`} className="grid size-12 shrink-0 place-items-center text-muted"><Pencil size={18} aria-hidden /></Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

export function TripsPage({ currentId }: { currentId?: string }) {
  const [, go] = useLocation();
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Trips</h1>
        <Link href="/trips/new" className={buttonClass('primary')}><Plus size={20} aria-hidden />New trip</Link>
      </div>
      <TripList currentId={currentId} onPick={() => go('/')} />
    </div>
  );
}

export function Welcome() {
  const [, go] = useLocation();
  const sample = async () => {
    try {
      await loadSampleTrip();
      go('/');
    } catch {
      toast('The sample trip did not load. Try again.');
    }
  };
  return (
    <div className="mx-auto max-w-xl py-8">
      <h1 className="text-3xl leading-tight font-bold">Every booking, ready with no signal</h1>
      <p className="mt-3 text-lg text-muted">Add a trip, then its bookings, then the PDF or QR code for each one. Everything is stored on this device only.</p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/trips/new" className={buttonClass('primary')}><Plus size={20} aria-hidden />Create a trip</Link>
        <Button onClick={sample}>Try a sample trip</Button>
        <Link href="/settings/restore" className={buttonClass('quiet')}>Restore from a backup</Link>
      </div>
    </div>
  );
}

/** Loads an existing trip before showing the form. */
export function EditTrip({ tripId, settings }: { tripId: string; settings: Settings }) {
  const found = useLiveQuery(async () => {
    const trip = await db.trips.get(tripId);
    const legs = await db.legs.where({ tripId }).sortBy('arriveDate');
    return { trip, legs };
  }, [tripId]);
  if (!found) return null;
  if (!found.trip) return <p className="py-8">This trip no longer exists. <Link href="/trips" className="font-semibold text-accent underline">See all trips</Link></p>;
  return <TripForm key={tripId} trip={found.trip} legs={found.legs} settings={settings} />;
}

function checkTrip(trip: Trip, legs: Leg[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of tripSchema.safeParse(trip).error?.issues ?? []) errors[issue.path.join('.')] ??= issue.message;
  for (const leg of legs) {
    for (const issue of legSchema.safeParse(leg).error?.issues ?? []) errors[`${leg.id}.${issue.path.join('.')}`] ??= issue.message;
  }
  return errors;
}

export function TripForm({ trip, legs: savedLegs = [], settings }: { trip?: Trip; legs?: Leg[]; settings: Settings }) {
  const [, go] = useLocation();
  const [draft, setDraft] = useState<Trip>(
    () => trip ?? { id: newId(), title: '', startDate: '', endDate: '', statusOverride: null, noSheet: [], notes: '', createdAt: Date.now(), updatedAt: Date.now() },
  );
  const [legs, setLegs] = useState<Leg[]>(savedLegs);
  // Checked from the first save attempt on, so each error clears as it is fixed.
  const [tried, setTried] = useState(false);
  const errors = tried ? checkTrip(draft, legs) : {};
  const patch = (changes: Partial<Trip>) => setDraft((d) => ({ ...d, ...changes }));
  const patchLeg = (id: string, changes: Partial<Leg>) => setLegs((all) => all.map((l) => (l.id === id ? { ...l, ...changes } : l)));

  const addLeg = () => {
    const last = legs.at(-1);
    setLegs([...legs, {
      id: newId(), tripId: draft.id, country: '', city: '',
      arriveDate: last?.departDate ?? draft.startDate, departDate: draft.endDate, tz: last?.tz ?? settings.homeTz,
    }]);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.keys(checkTrip(draft, legs)).length > 0) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus());
      return;
    }
    try {
      await saveTrip(draft, legs);
      await updateSettings({ currentTripId: draft.id });
      go('/bookings');
    } catch {
      toast('The trip did not save. Your entries are still here.');
    }
  };

  return (
    <form onSubmit={submit} noValidate className="max-w-2xl space-y-7 pb-8">
      <h1 className="text-2xl font-bold">{trip ? 'Edit trip' : 'New trip'}</h1>
      <div className="space-y-3">
        <TextField label="Trip name" value={draft.title} error={errors.title} autoCapitalize="words" onChange={(title) => patch({ title })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="First day" type="date" value={draft.startDate} error={errors.startDate} onChange={(startDate) => patch({ startDate })} />
          <TextField label="Last day" type="date" value={draft.endDate} min={draft.startDate} error={errors.endDate} onChange={(endDate) => patch({ endDate })} />
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-lg font-bold">Countries and cities</legend>
        <p className="text-muted">Add one for each place you stay, in order.</p>
        {legs.map((leg, i) => (
          <div key={leg.id} role="group" aria-label={`Stop ${i + 1}`} className="space-y-3 rounded-md border border-line bg-surface p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <CountrySelect value={leg.country} error={errors[`${leg.id}.country`]}
                onChange={(country) => patchLeg(leg.id, { country, tz: zoneAfterCountryChange(country, leg.tz) })} />
              <TextField label="City" value={leg.city} autoCapitalize="words" onChange={(city) => patchLeg(leg.id, { city })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Arrive" type="date" value={leg.arriveDate} error={errors[`${leg.id}.arriveDate`]} onChange={(arriveDate) => patchLeg(leg.id, { arriveDate })} />
              <TextField label="Leave" type="date" value={leg.departDate} error={errors[`${leg.id}.departDate`]} onChange={(departDate) => patchLeg(leg.id, { departDate })} />
            </div>
            <ZoneSelect value={leg.tz} country={leg.country} error={errors[`${leg.id}.tz`]} onChange={(tz) => patchLeg(leg.id, { tz })} />
            <Button variant="quiet" className="-ml-4" onClick={() => setLegs(legs.filter((l) => l.id !== leg.id))}><Trash2 size={18} aria-hidden />Remove stop</Button>
          </div>
        ))}
        <Button onClick={addLeg}><Plus size={20} aria-hidden />Add a stop</Button>
      </fieldset>

      <TextArea label="Private notes" value={draft.notes} onChange={(notes) => patch({ notes })} />
      {trip && (
        <Segmented label="Show this trip as" value={draft.statusOverride ?? 'auto'} onChange={(v) => patch({ statusOverride: v === 'auto' ? null : v })}
          options={[['auto', 'By dates'], ['active', 'Active'], ['archived', 'Archived']]} />
      )}

      <div className="flex gap-3">
        <Button type="submit" variant="primary" className="flex-1 sm:flex-none">Save trip</Button>
        <Link href={trip ? '/bookings' : '/'} className={buttonClass('plain')}>Cancel</Link>
      </div>
      {trip && (
        <div className="border-t border-line pt-5">
          <ConfirmButton title={`Delete ${trip.title}?`} action="Delete trip" body="This deletes its bookings and every attached file from this device. It cannot be undone."
            onConfirm={async () => { await deleteTrip(trip.id); go('/', { replace: true }); }}>Delete trip</ConfirmButton>
        </div>
      )}
    </form>
  );
}
