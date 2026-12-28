import { useLocation } from 'wouter';
import { X } from 'lucide-react';
import { documentSchema, type DocumentKind, type TravelerDocument } from '../../db/schema';
import { deleteDocument, saveDocument } from '../../db/repo';
import { documentLabel, documentNoun } from '../../lib/border';
import type { TripData } from '../../lib/hooks';
import { newId } from '../../lib/ids';
import { countryName } from '../../lib/places';
import { schemaErrors, useDraft } from '../../lib/useDraft';
import { Button, ConfirmButton, TextArea, TextField } from '../../ui/controls';
import { BackLink, FormEnd } from '../../ui/layout';
import { CountrySelect } from '../../ui/place-fields';
import { toast } from '../../ui/toast';
import { Attachments } from '../attachments/Attachments';
import { CheckedDate } from './EntryForm';

const check = (d: TravelerDocument) => {
  const errors = schemaErrors(documentSchema, d);
  if (d.validFrom && d.expires && d.expires < d.validFrom) errors.expires ??= 'It ends before it starts';
  return errors;
};

export function DocumentForm({ kind, document: saved, data }: { kind: DocumentKind; document?: TravelerDocument; data: TripData }) {
  const [, go] = useLocation();
  const { draft, patch, errors, failed, onSubmit } = useDraft<TravelerDocument>(() => saved ?? {
    id: newId(), kind, title: '', holder: '', number: '', issuer: '', validFrom: null, expires: null, countries: [], officialUrl: '', lastVerified: null,
    medicalLimit: '', repatriation: '', emergencyPhone: '', notes: '', createdAt: Date.now(), updatedAt: Date.now(),
  }, check);
  const insurance = kind === 'insurance';
  const label = documentLabel[kind];
  const save = onSubmit(async (d) => {
    await saveDocument(d);
    if (saved) return void go('/border');
    toast('Saved. Now attach the scan or PDF.');
    go(`/documents/${d.id}`, { replace: true });
  });

  return (
    <div className="max-w-2xl space-y-6 pb-8">
      <div>
        <BackLink href="/border">Border Mode</BackLink>
        <h1 className="text-2xl font-bold">{saved ? label : `Add ${documentNoun(kind)}`}</h1>
      </div>
      {saved && <Attachments files={data.documentFiles.filter((a) => a.ownerId === saved.id)} owner={{ tripId: null, ownerType: 'document', ownerId: saved.id }} category={insurance ? 'insurance' : 'visa'} />}

      <form onSubmit={save} noValidate className="space-y-7">
        <div className="space-y-3">
          <TextField label={insurance ? 'Insurer' : 'Issued by'} value={draft.issuer} autoCapitalize="words" onChange={(issuer) => patch({ issuer })} />
          <TextField label={insurance ? 'Policy number' : 'Number'} mono autoCapitalize="characters" value={draft.number} onChange={(number) => patch({ number })} />
          <TextField label={insurance ? 'Insured person' : 'Name on it'} value={draft.holder} autoCapitalize="words" onChange={(holder) => patch({ holder })} />
          <div className="grid grid-cols-2 gap-3">
            <TextField label={insurance ? 'Cover starts' : 'Valid from'} type="date" value={draft.validFrom ?? ''} error={errors.validFrom} onChange={(v) => patch({ validFrom: v || null })} />
            <TextField label={insurance ? 'Cover ends' : 'Expires'} type="date" value={draft.expires ?? ''} error={errors.expires} onChange={(v) => patch({ expires: v || null })} />
          </div>
          {insurance && (
            <>
              <TextField label="24-hour help line" type="tel" value={draft.emergencyPhone} onChange={(emergencyPhone) => patch({ emergencyPhone })} />
              <TextField label="Medical limit" value={draft.medicalLimit} placeholder="EUR 1,000,000" onChange={(medicalLimit) => patch({ medicalLimit })} />
              <TextField label="Repatriation" value={draft.repatriation} placeholder="Included" onChange={(repatriation) => patch({ repatriation })} />
            </>
          )}
          <TextField label="Title" value={draft.title} placeholder={label} hint="Useful if you have more than one" onChange={(title) => patch({ title })} />
        </div>

        <fieldset className="space-y-3">
          <legend className="text-lg font-bold">Countries it is for</legend>
          <p className="text-muted">{draft.countries.length ? 'It shows only on sheets for these countries.' : 'With none chosen, it shows on every border sheet.'}</p>
          {draft.countries.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {draft.countries.map((c) => <li key={c}><Button aria-label={`Remove ${countryName(c)}`} onClick={() => patch({ countries: draft.countries.filter((x) => x !== c) })}>{countryName(c)}<X size={18} aria-hidden /></Button></li>)}
            </ul>
          )}
          <CountrySelect label="Add a country" value="" suggested={[...new Set(data.legs.map((l) => l.country))]} onChange={(c) => c && !draft.countries.includes(c) && patch({ countries: [...draft.countries, c] })} />
        </fieldset>

        {!insurance && (
          <fieldset className="space-y-3">
            <legend className="mb-2 text-lg font-bold">Official check</legend>
            <TextField label="Official government page" type="url" inputMode="url" placeholder="https://" value={draft.officialUrl} error={errors.officialUrl} onChange={(officialUrl) => patch({ officialUrl })} />
            <CheckedDate label="Last checked on" value={draft.lastVerified} onChange={(lastVerified) => patch({ lastVerified })} />
          </fieldset>
        )}
        <TextArea label="Private notes" value={draft.notes} hint="Never shown on a border sheet" onChange={(notes) => patch({ notes })} />
        <FormEnd save="Save document" failed={failed} cancel={() => go('/border')} />
      </form>
      {saved && (
        <div className="border-t border-line pt-5">
          <ConfirmButton title={`Delete this ${documentNoun(kind)}?`} action="Delete" body="It and its files are removed from every trip. It cannot be undone."
            onConfirm={async () => { await deleteDocument(saved.id); go('/border', { replace: true }); }}>Delete document</ConfirmButton>
        </div>
      )}
    </div>
  );
}
