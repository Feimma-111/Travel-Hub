import { Link } from 'wouter';
import { FileText, Plus } from 'lucide-react';
import type { Settings } from '../../db/schema';
import { useNow, type TripData } from '../../lib/hooks';
import { findAlerts } from '../../lib/alerts';
import { typeInfo } from '../../lib/bookingTypes';
import { countryName } from '../../lib/places';
import { datePart, formatDate, formatDay, formatDuration, toMs } from '../../lib/time';
import { findNextUp, type TimelineEvent } from '../../lib/timeline';
import { AlertList } from '../../ui/Alerts';
import { CopyCode, buttonClass } from '../../ui/controls';
import { TypePlate } from '../../ui/icons';
import { HomeTime, LocalTime, zoneNote } from '../../ui/Time';
import { EventRow } from '../bookings/Timeline';

/** The one yellow sign in the app: what you do next. */
function NextSign({ event, underway, now, data }: { event: TimelineEvent; underway: boolean; now: number; data: TripData }) {
  const { booking: b } = event;
  const info = typeInfo[b.type];
  const at = underway && b.end ? b.end : event.at;
  const atEnd = underway || event.part === 'end';
  const place = atEnd ? (b.to ?? b.from) : b.from;
  const file = data.attachments.find((a) => a.ownerId === b.id);
  const facts = [
    [info.detail, place.detail], ['Platform', b.platform], ['Gate', b.gate], ['Coach', b.type === 'train' ? b.car : ''], ['Seat', b.seat],
  ].filter(([, value]) => value);

  return (
    <section aria-label={underway ? 'Right now' : 'Next up'} className="rounded-lg bg-sign p-4 text-on-sign sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-bold">{underway ? 'Right now' : 'Next up'}</h2>
        <p className="font-bold">
          {underway && !b.end ? 'Under way' : `${atEnd ? info.endVerb : info.startVerb} in ${formatDuration(toMs(at) - now)}`}
        </p>
      </div>
      <Link href={`/bookings/${b.id}`} className="mt-3 flex items-start gap-3">
        <TypePlate type={b.type} tone="sign" size={52} />
        <span className="min-w-0">
          <LocalTime at={at} className="block text-5xl leading-none" />
          <span className="mt-1 block text-sm font-semibold">{formatDay(datePart(at))}, {zoneNote(at)}</span>
          <HomeTime at={at} className="font-semibold text-on-sign" />
        </span>
      </Link>
      <p className="mt-3 text-2xl leading-tight font-bold">{b.title}</p>
      <p className="font-medium">{[b.operator, info.transport ? b.serviceNumber : ''].filter(Boolean).join(' · ')}</p>
      {facts.length > 0 && (
        <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {facts.map(([label, value]) => (
            <div key={label}><dt className="text-sm font-semibold">{label}</dt><dd className="text-xl font-bold">{value}</dd></div>
          ))}
        </dl>
      )}
      <div className="mt-4 flex flex-wrap items-stretch gap-3">
        {file && (
          <Link href={`/view/${file.id}`} className="inline-flex min-h-14 flex-1 items-center justify-center gap-2 rounded-md bg-on-sign px-5 text-lg font-bold whitespace-nowrap text-sign">
            <FileText size={22} aria-hidden />Show {b.type === 'stay' ? 'booking' : 'ticket'}
          </Link>
        )}
        {b.reference && <CopyCode label="Booking reference" value={b.reference} tone="sign" />}
      </div>
    </section>
  );
}

export function Home({ data, settings }: { data: TripData; settings: Settings }) {
  const now = useNow();
  const { bookings, trip, attachments } = data;
  const up = findNextUp(bookings, now);
  const main = up.current ?? up.next;
  const then = up.current && up.next ? [up.next, ...up.later].slice(0, 3) : up.later;
  // Old problems are no use on the day, so only keep alerts still ahead.
  const ahead = new Set(bookings.filter((b) => toMs(b.end ?? b.start) > now).map((b) => b.id));
  const alerts = findAlerts(bookings, settings.limits).filter((a) => a.bookingIds.some((id) => ahead.has(id)));
  const missing = bookings.filter((b) => ahead.has(b.id) && b.status === 'confirmed' && !attachments.some((a) => a.ownerId === b.id));

  if (!main) {
    return (
      <div className="py-8">
        <h1 className="text-2xl font-bold">{bookings.length ? 'Nothing left on this trip' : 'No bookings yet'}</h1>
        <p className="mt-1 mb-5 text-muted">{bookings.length ? `${trip.title} has no bookings still to come.` : 'Add your first booking and it will show here when it is next.'}</p>
        <Link href="/bookings/new" className={buttonClass('primary')}><Plus size={20} aria-hidden />Add booking</Link>
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <h1 className="sr-only">Now</h1>
      <div className="space-y-6">
        <NextSign event={main} underway={main === up.current} now={now} data={data} />
        <AlertList alerts={alerts} linked />
      </div>
      <div className="space-y-6">
        {up.tonight && (
          <section>
            <h2 className="mb-2 text-lg font-bold">Where you sleep tonight</h2>
            <Link href={`/bookings/${up.tonight.id}`} className="flex items-start gap-3 rounded-md border border-line bg-surface p-3">
              <TypePlate type="stay" />
              <span className="min-w-0">
                <span className="block font-bold">{up.tonight.title}</span>
                <span className="block">{up.tonight.from.address || countryName(up.tonight.from.country)}</span>
                {up.tonight.phone && <span className="block text-muted">{up.tonight.phone}</span>}
              </span>
            </Link>
          </section>
        )}
        {then.length > 0 && (
          <section>
            <h2 className="border-b-2 border-ink pb-1.5 text-lg font-bold">After that</h2>
            <ol>
              {then.map((e, i) => {
                const date = datePart(e.at);
                const before = i === 0 ? datePart(main.at) : datePart(then[i - 1]!.at);
                return (
                  <li key={e.key}>
                    {date !== before && <p className="px-3 pt-3 text-sm font-semibold text-muted">{formatDate(date)}</p>}
                    <ul><EventRow event={e} isNext={false} selected={false} files={attachments.filter((a) => a.ownerId === e.booking.id).length} /></ul>
                  </li>
                );
              })}
            </ol>
          </section>
        )}
        {missing.length > 0 && (
          <section>
            <h2 className="mb-1 text-lg font-bold">No file attached</h2>
            <p className="mb-2 text-muted">Add the PDF or QR code while you have signal.</p>
            <ul className="divide-y divide-line rounded-md border border-line bg-surface">
              {missing.map((b) => (
                <li key={b.id}><Link href={`/bookings/${b.id}`} className="flex min-h-12 items-center gap-3 p-3 font-semibold"><TypePlate type={b.type} tone="quiet" size={30} />{b.title}</Link></li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
