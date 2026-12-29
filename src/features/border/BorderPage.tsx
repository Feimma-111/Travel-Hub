import { Link } from 'wouter';
import { ChevronRight, CircleCheck, Pencil, Plus, RotateCcw } from 'lucide-react';
import { DOCUMENT_KINDS, type BorderEntry } from '../../db/schema';
import { setNoSheet, setNotNeeded } from '../../db/repo';
import { borderFindings, canSkip, documentLabel, missingEntries, passportFinding, skippedGaps, type Gap } from '../../lib/border';
import type { TripData } from '../../lib/hooks';
import { countryName } from '../../lib/places';
import { deviceTz, formatDate, formatRange, todayIn } from '../../lib/time';
import { forBorder } from '../../lib/watchouts';
import { Button, buttonClass } from '../../ui/controls';
import { BackLink, OutLink, Section } from '../../ui/layout';
import { WatchOutList } from '../../ui/WatchOuts';
import { AiCheck } from '../ai/AiCheck';
import { AddFiles } from '../attachments/Attachments';
import { CountryPlate } from '../bookings/Timeline';
import { HandOverButton } from './HandOver';
import { Sheet } from './Sheet';

const count = (n: number) => `${n} thing${n === 1 ? '' : 's'} to fix`;

export function BorderPage({ data }: { data: TripData }) {
  const today = todayIn(deviceTz());
  const missing = missingEntries(data.legs, data.borderEntries, data.trip.noSheet);
  return (
    <div className="max-w-3xl space-y-7">
      <div>
        <h1 className="text-2xl font-bold">Border Mode</h1>
        <p className="text-muted">One sheet for each country you enter, with everything an officer may ask for.</p>
      </div>

      {data.borderEntries.length > 0 && (
        <ul className="space-y-3">
          {data.borderEntries.map((e) => {
            const todo = borderFindings(e, data, today).length;
            return (
              <li key={e.id}>
                <Link href={`/border/${e.id}`} className="flex min-h-20 items-center gap-4 rounded-md border-2 border-ink bg-surface p-4">
                  <CountryPlate code={e.country} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xl leading-tight font-bold">{countryName(e.country)}</span>
                    <span className="block text-muted">{formatRange(e.arriveDate, e.departDate)}</span>
                    {todo ? <span className="block font-semibold text-warn">{count(todo)}</span> : <span className="flex items-center gap-1 font-semibold text-ok"><CircleCheck size={18} aria-hidden />Complete</span>}
                  </span>
                  <ChevronRight size={24} className="shrink-0" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {missing.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-bold">No sheet yet</h2>
          <ul className="divide-y divide-line rounded-md border border-line bg-surface">
            {missing.map((v) => (
              <li key={v.legId} className="flex flex-wrap items-center">
                <Link href={`/border/new/${v.legId}`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 p-3">
                  <CountryPlate code={v.country} />
                  <span className="min-w-0 flex-1"><span className="block font-bold">{countryName(v.country)}</span><span className="block text-sm text-muted">{formatRange(v.arriveDate, v.departDate)}</span></span>
                  <span className="font-semibold text-accent">Set up</span>
                </Link>
                <Button variant="quiet" aria-label={`${countryName(v.country)}: not needed`} onClick={() => setNoSheet(data.trip.id, v.country, true)}>Not needed</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {data.trip.noSheet.length > 0 && (
        <div>
          <p className="text-muted">No sheet needed, tap to undo:</p>
          <ul className="flex flex-wrap gap-x-2">{data.trip.noSheet.map((c) => <li key={c}><Button variant="quiet" onClick={() => setNoSheet(data.trip.id, c, false)}><RotateCcw size={16} aria-hidden />{countryName(c)}</Button></li>)}</ul>
        </div>
      )}
      {data.legs.length === 0 && data.borderEntries.length === 0 && (
        <p>Add the countries you visit to <Link href={`/trips/${data.trip.id}/edit`} className="font-semibold text-accent underline">this trip</Link>, or add a sheet by hand.</p>
      )}
      <Link href="/border/new" className={buttonClass('plain')}><Plus size={20} aria-hidden />Add another country</Link>

      <Section title="Your documents">
        <p className="mb-3 text-muted">Shared by all your trips. Each sheet picks the ones for its country.</p>
        {data.documents.length > 0 && (
          <ul className="mb-4 divide-y divide-line rounded-md border border-line bg-surface">
            {data.documents.map((d) => {
              const finding = d.kind === 'passport' ? passportFinding(d.expires, data.trip.endDate) : null;
              return (
                <li key={d.id}>
                  <Link href={`/documents/${d.id}`} className="flex min-h-14 items-center gap-3 p-3">
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{d.title || (d.kind === 'insurance' && d.issuer) || documentLabel[d.kind]}</span>
                      <span className="block text-sm text-muted">{[d.title ? documentLabel[d.kind] : '', d.expires ? `Expires ${formatDate(d.expires)}` : 'No expiry date'].filter(Boolean).join(' · ')}</span>
                      {finding && <span className={`block text-sm font-semibold ${finding.level === 'critical' ? 'text-danger' : 'text-warn'}`}>{finding.title}</span>}
                    </span>
                    <Pencil size={18} className="shrink-0 text-accent" aria-hidden />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <ul className="flex flex-wrap gap-2">
          {DOCUMENT_KINDS.map((kind) => <li key={kind}><Link href={`/documents/new/${kind}`} className={buttonClass('plain')}><Plus size={18} aria-hidden />{documentLabel[kind]}</Link></li>)}
        </ul>
      </Section>
    </div>
  );
}

function Findings({ entry, data }: { entry: BorderEntry; data: TripData }) {
  const today = todayIn(deviceTz());
  const items = borderFindings(entry, data, today);
  const off = skippedGaps(entry, data, today);
  return (
    <div className="space-y-2">
      <Open entryId={entry.id} items={items} />
      {off.length > 0 && (
        <div>
          <p className="text-muted">You set these aside, tap to undo:</p>
          <ul className="flex flex-wrap gap-x-2">{off.map((g) => <li key={g.id}><Button variant="quiet" onClick={() => setNotNeeded(entry.id, g.id, false)}><RotateCcw size={16} aria-hidden />{g.title}</Button></li>)}</ul>
        </div>
      )}
    </div>
  );
}

/** A short passport is a rule to look up, not something you can do without. */
const skipLabel = (g: Gap) => (g.id.startsWith('expiry:') ? 'I checked' : 'Not needed');

function Open({ entryId, items }: { entryId: string; items: Gap[] }) {
  if (items.length === 0) return <p className="flex items-center gap-2 font-semibold text-ok"><CircleCheck size={20} aria-hidden />Nothing missing from this sheet.</p>;
  return (
    <details className="rounded-md border border-warn bg-warn-bg" open>
      <summary className="min-h-12 px-4 py-3 font-bold text-warn">{count(items.length)}</summary>
      <ul className="space-y-3 px-4 pb-4">
        {items.map((g) => (
          <li key={g.id} className="flex items-center justify-between gap-3">
            <span className="min-w-0"><span className={`block font-bold ${g.level === 'critical' ? 'text-danger' : ''}`}>{g.title}</span><span className="block">{g.detail}</span></span>
            {canSkip(g) && <Button variant="quiet" className="-mr-3 shrink-0 text-sm!" aria-label={`${g.title}: ${skipLabel(g)}`} onClick={() => setNotNeeded(entryId, g.id, true)}>{skipLabel(g)}</Button>}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function BorderSheetPage({ entry, data }: { entry: BorderEntry; data: TripData }) {
  return (
    <div className="space-y-5">
      <div>
        <BackLink href="/border">All countries</BackLink>
        <h1 className="text-2xl font-bold">Border sheet: {countryName(entry.country)}</h1>
      </div>
      <div className="flex flex-wrap gap-3">
        <HandOverButton entryId={entry.id} />
        <Link href={`/border/${entry.id}/edit`} className={buttonClass('plain')}><Pencil size={18} aria-hidden />Edit</Link>
        <Link href={`/countries/${entry.country}`} className={buttonClass('quiet')}>Emergency numbers</Link>
      </div>
      <div className="max-w-3xl space-y-4">
        <Findings entry={entry} data={data} />
        <AiCheck entry={entry} data={data} />
        <WatchOutList items={forBorder(entry, data.watchOuts, data.legs)} />
        <div className="flex flex-wrap items-center gap-x-5">
          <p className="text-muted">{entry.rulesVerified ? `You checked the entry rules on ${formatDate(entry.rulesVerified)}.` : 'You have not checked the entry rules yet.'}</p>
          {entry.rulesUrl && <OutLink href={entry.rulesUrl}>Official page</OutLink>}
        </div>
      </div>
      <Sheet entry={entry} data={data} />
      <AddFiles owner={{ tripId: entry.tripId, ownerType: 'border', ownerId: entry.id }} category="visa" label="Add supporting paper" />
    </div>
  );
}
