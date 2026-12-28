import { useLocation } from 'wouter';
import { PURPOSES, borderEntrySchema, type BorderEntry } from '../../db/schema';
import { deleteAttachment, deleteBorderEntry, saveBorderEntry } from '../../db/repo';
import { onwardProof, suggestEntries } from '../../lib/border';
import { isLive, isTransport } from '../../lib/bookingTypes';
import type { TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { datePart, deviceTz, formatDay, todayIn } from '../../lib/time';
import { schemaErrors, useDraft } from '../../lib/useDraft';
import { Button, ConfirmButton, Field, TextArea, TextField } from '../../ui/controls';
import { FormEnd } from '../../ui/layout';
import { CountrySelect } from '../../ui/place-fields';

export function CheckedDate({ label, value, onChange }: { label: string; value: string | null; onChange: (date: string | null) => void }) {
  const today = todayIn(deviceTz());
  return (
    <div className="flex items-end gap-3">
      <div className="min-w-0 flex-1"><TextField label={label} type="date" max={today} value={value ?? ''} onChange={(v) => onChange(v || null)} /></div>
      <Button onClick={() => onChange(today)}>Today</Button>
    </div>
  );
}

export function EntryForm({ entry, legId, data }: { entry?: BorderEntry; legId?: string; data: TripData }) {
  const [, go] = useLocation();
  const visit = suggestEntries(data.legs).find((v) => v.legId === legId);
  const { draft, patch, errors, failed, onSubmit } = useDraft<BorderEntry>(() => entry ?? {
    id: newId(), tripId: data.trip.id, country: visit?.country ?? '', purpose: 'Tourism', purposeNote: '',
    arriveDate: visit?.arriveDate ?? '', departDate: visit?.departDate ?? '', nextDestination: visit?.nextDestination ?? '', onwardBookingId: null,
    supportNote: '', rulesUrl: '', rulesVerified: null, notNeeded: [], createdAt: Date.now(), updatedAt: Date.now(),
  }, (d) => schemaErrors(borderEntrySchema, d));
  const automatic = onwardProof({ ...draft, onwardBookingId: null }, data.bookings);
  const papers = data.attachments.filter((a) => a.ownerId === draft.id);

  return (
    <form onSubmit={onSubmit(async (d) => { await saveBorderEntry(d); go(`/border/${d.id}`, { replace: true }); })} noValidate className="max-w-2xl space-y-7 pb-8">
      <h1 className="text-2xl font-bold">{entry ? 'Edit' : 'New'} border sheet</h1>
      <div className="space-y-3">
        <CountrySelect value={draft.country} error={errors.country} suggested={[...new Set(data.legs.map((l) => l.country))]} onChange={(country) => patch({ country })} />
        <div className="grid grid-cols-2 gap-3">
          <TextField label="Arrive" type="date" value={draft.arriveDate} error={errors.arriveDate} onChange={(arriveDate) => patch({ arriveDate })} />
          <TextField label="Leave" type="date" value={draft.departDate} min={draft.arriveDate} error={errors.departDate} onChange={(departDate) => patch({ departDate })} />
        </div>
        <Field label="Purpose">
          {(props) => <select {...props} value={draft.purpose} onChange={(e) => patch({ purpose: e.target.value as BorderEntry['purpose'] })} className="control">{PURPOSES.map((p) => <option key={p}>{p}</option>)}</select>}
        </Field>
        <TextField label="More about the purpose" value={draft.purposeNote} hint="Optional. The officer can see this" onChange={(purposeNote) => patch({ purposeNote })} />
        <TextField label="Going next to" value={draft.nextDestination} autoCapitalize="words" onChange={(nextDestination) => patch({ nextDestination })} />
        <Field label="Onward or return booking">
          {(props) => (
            <select {...props} value={draft.onwardBookingId ?? ''} onChange={(e) => patch({ onwardBookingId: e.target.value || null })} className="control">
              <option value="">{automatic ? `Automatic: ${automatic.title}` : 'Automatic: none found'}</option>
              {data.bookings.filter((b) => isLive(b) && isTransport(b)).map((b) => <option key={b.id} value={b.id}>{b.title}, {formatDay(datePart(b.start))}</option>)}
            </select>
          )}
        </Field>
        <TextArea label="Funds and supporting papers" value={draft.supportNote} hint="The officer can see this. Attach the papers on the sheet itself" onChange={(supportNote) => patch({ supportNote })} />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-lg font-bold">Entry rules</legend>
        <p className="text-muted">Travel Hub does not know any country’s rules. Read them on the official government site, save the address here, and note the day you checked.</p>
        <TextField label="Official page" type="url" inputMode="url" value={draft.rulesUrl} error={errors.rulesUrl} placeholder="https://" onChange={(rulesUrl) => patch({ rulesUrl })} />
        <CheckedDate label="Rules checked on" value={draft.rulesVerified} onChange={(rulesVerified) => patch({ rulesVerified })} />
      </fieldset>

      <FormEnd save="Save sheet" failed={failed} cancel={() => go(entry ? `/border/${entry.id}` : '/border')} />
      {entry && (
        <div className="space-y-4 border-t border-line pt-5">
          {papers.map((f) => (
            <div key={f.id} className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-semibold">{f.name}</span>
              <ConfirmButton title="Remove this file?" action="Remove" body={`${f.name} will be deleted from this device.`} onConfirm={() => deleteAttachment(f.id)}>Remove</ConfirmButton>
            </div>
          ))}
          <ConfirmButton title="Delete this sheet?" action="Delete" body="Its supporting papers are deleted too. Your bookings and documents stay. It cannot be undone."
            onConfirm={async () => { await deleteBorderEntry(entry.id); go('/border', { replace: true }); }}>Delete sheet</ConfirmButton>
        </div>
      )}
    </form>
  );
}
