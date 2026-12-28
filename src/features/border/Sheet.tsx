import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { FileText, Image, Maximize2 } from 'lucide-react';
import type { Attachment, BorderEntry, Booking } from '../../db/schema';
import {
  documentLabel, identityDocs, insuranceDocs, monthsAndDays, onwardProof, stayProof, totalDays, type BorderData,
} from '../../lib/border';
import { countryName } from '../../lib/places';
import { datePart, formatDate, formatRange, timePart, zoneCity } from '../../lib/time';
import { Facts, OutLink } from '../../ui/layout';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-md border-2 border-ink bg-surface">
      <h2 className="bg-ink px-4 py-2 text-lg font-bold text-surface">{title}</h2>
      <div className="divide-y divide-line [&>*]:p-4">{children}</div>
    </section>
  );
}

type Open = ((fileId: string) => void) | undefined;

/** While handed over, files open in place. A link would leave the sheet. */
function SheetFiles({ files, open }: { files: Attachment[]; open: Open }) {
  if (files.length === 0) return null;
  const look = 'flex min-h-14 w-full items-center gap-3 rounded-md border border-accent px-3 py-2 text-left font-bold text-accent';
  return (
    <ul className="mt-3 space-y-2">
      {files.map((f) => {
        const Icon = f.mime === 'application/pdf' ? FileText : Image;
        const body = <><Icon size={22} className="shrink-0" aria-hidden /><span className="min-w-0 flex-1 truncate">{f.name}</span><Maximize2 size={18} className="shrink-0" aria-hidden /></>;
        return (
          <li key={f.id}>
            {open
              ? <button type="button" aria-label={`Open ${f.name}`} onClick={() => open(f.id)} className={look}>{body}</button>
              : <Link href={`/view/${f.id}`} aria-label={`Open ${f.name}`} className={look}>{body}</Link>}
          </li>
        );
      })}
    </ul>
  );
}

const when = (b: Booking) => `${formatDate(datePart(b.start))}, ${timePart(b.start)} (${zoneCity(b.start.tz)})`;
const Missing = ({ children }: { children: ReactNode }) => <p className="text-muted">{children}</p>;

/**
 * What a border officer may ask to see. With `open` set the phone is handed
 * over: gaps, warnings, links and private notes are left out.
 */
export function Sheet({ entry, data, open }: { entry: BorderEntry; data: BorderData; open?: (fileId: string) => void }) {
  const locked = Boolean(open);
  const filesOf = (id: string) => [...data.attachments, ...data.documentFiles].filter((a) => a.ownerId === id);
  const identity = identityDocs(entry.country, data.documents);
  const policies = insuranceDocs(entry.country, data.documents);
  const onward = onwardProof(entry, data.bookings);
  const { stays } = stayProof(entry, data.bookings);
  const support = filesOf(entry.id);

  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Card title="Entry">
        <Facts items={[
          ['Country', countryName(entry.country)], ['Purpose', entry.purposeNote ? `${entry.purpose}: ${entry.purposeNote}` : entry.purpose],
          ['Arrive', formatDate(entry.arriveDate)], ['Leave', formatDate(entry.departDate)],
          ['Total stay', `${totalDays(entry)} day${totalDays(entry) === 1 ? '' : 's'}`], ['Going next to', entry.nextDestination],
        ]} />
      </Card>

      {(identity.length > 0 || !locked) && (
        <Card title="Traveler documents">
          {identity.length === 0 && <Missing>No passport or ID added yet.</Missing>}
          {identity.map((d) => (
            <div key={d.id}>
              <h3 className="mb-2 text-lg font-bold">{d.title || documentLabel[d.kind]}</h3>
              <Facts items={[
                ['Name', d.holder], ['Number', d.number && <span className="font-mono">{d.number}</span>], ['Issued by', d.issuer],
                ['Valid from', d.validFrom && formatDate(d.validFrom)], ['Expires', d.expires && formatDate(d.expires)],
                ['Left after you leave', !locked && d.expires && d.expires >= entry.departDate ? monthsAndDays(entry.departDate, d.expires) : ''],
                ['Last checked', !locked && d.lastVerified ? formatDate(d.lastVerified) : ''],
              ]} />
              {!locked && d.officialUrl && <OutLink href={d.officialUrl}>Official page</OutLink>}
              <SheetFiles files={filesOf(d.id)} open={open} />
            </div>
          ))}
        </Card>
      )}

      {(onward || !locked) && (
        <Card title="Onward or return travel">
          {!onward && <Missing>No onward or return booking yet.</Missing>}
          {onward && (
            <div>
              <h3 className="mb-2 text-lg font-bold">{onward.title}</h3>
              <Facts items={[
                ['Booking reference', onward.reference && <span className="font-mono">{onward.reference}</span>], ['Carrier', [onward.operator, onward.serviceNumber].filter(Boolean).join(' ')],
                ['Departs', when(onward)], ['To', [onward.to?.name, countryName(onward.to?.country ?? '')].filter(Boolean).join(', ')],
              ]} />
              <SheetFiles files={filesOf(onward.id)} open={open} />
            </div>
          )}
        </Card>
      )}

      {(stays.length > 0 || !locked) && (
        <Card title="Where I am staying">
          {stays.length === 0 && <Missing>No stay booked yet.</Missing>}
          {stays.map((b) => (
            <div key={b.id}>
              <h3 className="mb-2 text-lg font-bold">{b.from.name || b.title}</h3>
              <Facts items={[
                ['Address', b.from.address], ['Nights', formatRange(datePart(b.start), datePart(b.end!))],
                ['Booking reference', b.reference && <span className="font-mono">{b.reference}</span>], ['Phone', b.phone],
              ]} />
              <SheetFiles files={filesOf(b.id)} open={open} />
            </div>
          ))}
        </Card>
      )}

      {(policies.length > 0 || !locked) && (
        <Card title="Travel insurance">
          {policies.length === 0 && <Missing>No policy added yet.</Missing>}
          {policies.map((d) => (
            <div key={d.id}>
              <h3 className="mb-2 text-lg font-bold">{d.issuer || d.title || 'Insurance'}</h3>
              <Facts items={[
                ['Policy number', d.number && <span className="font-mono">{d.number}</span>], ['Insured person', d.holder],
                ['Covers', d.validFrom && d.expires ? formatRange(d.validFrom, d.expires) : ''], ['Medical limit', d.medicalLimit],
                ['Repatriation', d.repatriation], ['24-hour help line', d.emergencyPhone],
              ]} />
              <SheetFiles files={filesOf(d.id)} open={open} />
            </div>
          ))}
        </Card>
      )}

      {(support.length > 0 || entry.supportNote || !locked) && (
        <Card title="Funds and supporting papers">
          <div>
            {entry.supportNote ? <p className="whitespace-pre-line select-text">{entry.supportNote}</p> : support.length === 0 && <Missing>Nothing added. Bank statement, invitation or conference letter go here.</Missing>}
            <SheetFiles files={support} open={open} />
          </div>
        </Card>
      )}
    </div>
  );
}
