import { Link } from 'wouter';
import { ChevronRight, FileText, ListChecks, Plus, Route, Stamp, Printer } from 'lucide-react';
import type { Settings, Transfer } from '../../db/schema';
import { useNow, type TripData } from '../../lib/hooks';
import { findAlerts } from '../../lib/alerts';
import { typeInfo } from '../../lib/bookingTypes';
import { countryName } from '../../lib/places';
import { readiness } from '../../lib/readiness';
import { addDays, datePart, deviceTz, formatDate, formatDay, formatDuration, toMs, todayIn } from '../../lib/time';
import { findNextUp, tripStatus, type TimelineEvent } from '../../lib/timeline';
import { lastTransitCheck, leaveBy, minutesLabel, stepMinutes, transfersNow } from '../../lib/transfers';
import { forBooking, forTransfer } from '../../lib/watchouts';
import { AlertList } from '../../ui/Alerts';
import { CopyCode, buttonClass } from '../../ui/controls';
import { TypePlate } from '../../ui/icons';
import { HomeTime, LocalTime, zoneNote } from '../../ui/Time';
import { WatchOutList } from '../../ui/WatchOuts';
import { CountryPlate, EventRow } from '../bookings/Timeline';

/** The one yellow sign in the app: what you do next. */
function NextSign({ event, underway, now, data, way }: { event: TimelineEvent; underway: boolean; now: number; data: TripData; way?: Transfer }) {
  const leave = way && leaveBy(way, data.bookings);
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
      {way && (
        <Link href={`/bookings/transfer/${way.id}`} className="mt-4 flex min-h-14 items-center gap-3 rounded-md border-2 border-on-sign px-3 py-2">
          <Route size={24} className="shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">
            {leave && (
              <span className="block text-lg leading-tight font-bold">
                {toMs(leave.at) > now ? 'Leave by ' : 'You should have left at '}<LocalTime at={leave.at} />
                {datePart(leave.at) !== datePart(event.at) && ` on ${formatDay(datePart(leave.at))}`}
              </span>
            )}
            <span className={leave ? 'block' : 'block font-bold'}>{way.title}</span>
          </span>
          <ChevronRight size={22} className="shrink-0" aria-hidden />
        </Link>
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

/** You have just arrived, so the way out comes first. */
function WayOut({ transfer: t, data }: { transfer: Transfer; data: TripData }) {
  const minutes = stepMinutes(t);
  const last = lastTransitCheck(t, data.bookings);
  return (
    <Link href={`/bookings/transfer/${t.id}`} className="flex min-h-16 items-center gap-3 rounded-lg border-2 border-ink bg-surface p-4">
      <Route size={28} className="shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-muted">From here</span>
        <span className="block text-xl leading-tight font-bold">{t.title}</span>
        {minutes !== null && <span className="block">{minutesLabel(minutes)} on the way</span>}
        {last && last.level !== 'unknown' && <span className={`block font-semibold ${last.level === 'missed' ? 'text-danger' : last.level === 'close' ? 'text-warn' : ''}`}>{last.text}</span>}
      </span>
      <ChevronRight size={24} className="shrink-0" aria-hidden />
    </Link>
  );
}

/** Border papers for a country you enter today or tomorrow. */
function BorderAhead({ data, today }: { data: TripData; today: string }) {
  const entry = data.borderEntries.find((e) => addDays(e.arriveDate, -1) <= today && today <= e.arriveDate);
  if (!entry) return null;
  return (
    <Link href={`/border/${entry.id}`} className={buttonClass('primary', 'min-h-14 w-full text-lg')}>
      <Stamp size={24} aria-hidden />Border papers: {countryName(entry.country)}
    </Link>
  );
}

function Prepare({ data, now, today, lastBackupAt }: { data: TripData; now: number; today: string; lastBackupAt: number | null }) {
  const { done, total } = readiness(data, today, now, lastBackupAt);
  const codes = [...new Set(data.legs.map((l) => l.country))];
  const here = data.legs.find((l) => l.arriveDate <= today && today <= l.departDate)?.country;
  const notes = (code: string) => data.watchOuts.filter((w) => w.scope.id === code || data.legs.some((l) => l.id === w.scope.id && l.country === code)).length;
  const row = 'flex min-h-14 items-center gap-3 p-3';
  return (
    <section>
      <h2 className="mb-2 text-lg font-bold">This trip</h2>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        <li>
          <Link href="/checklist" className={row}>
            <ListChecks size={24} className="shrink-0" aria-hidden />
            <span className="min-w-0 flex-1"><span className="block font-bold">Before you go</span><span className={`block text-sm ${done === total ? 'text-ok' : 'text-muted'}`}>{done} of {total} ready</span></span>
            <ChevronRight size={20} className="shrink-0" aria-hidden />
          </Link>
        </li>
        <li>
          <Link href="/packet" className={row}>
            <Printer size={24} className="shrink-0" aria-hidden />
            <span className="min-w-0 flex-1"><span className="block font-bold">Emergency packet</span><span className="block text-sm text-muted">Print or save it in case your phone is lost</span></span>
            <ChevronRight size={20} className="shrink-0" aria-hidden />
          </Link>
        </li>
        {codes.map((code) => (
          <li key={code}>
            <Link href={`/countries/${code}`} className={row}>
              <CountryPlate code={code} />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{countryName(code)}{code === here && <span className="font-normal text-muted"> (you are here)</span>}</span>
                <span className="block text-sm text-muted">Emergency numbers{notes(code) > 0 && `, ${notes(code)} watch-out${notes(code) === 1 ? '' : 's'}`}</span>
              </span>
              <ChevronRight size={20} className="shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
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
  const missing = bookings.filter((b) => ahead.has(b.id) && b.status === 'confirmed' && !attachments.some((a) => a.ownerId === b.id))
    .sort((a, b) => toMs(a.start) - toMs(b.start));

  const today = todayIn(deviceTz(), now);
  const cards = transfersNow(data.transfers, bookings, up.next?.booking ?? null, now);
  const arrived = cards.filter((c) => c.when === 'arrived').map((c) => c.transfer);
  const way = up.next?.part === 'start' ? cards.find((c) => c.when === 'leave')?.transfer : undefined;
  const nextWatchOuts = [...new Map([
    ...(main ? forBooking(main.booking, data.watchOuts, data.legs) : []),
    ...cards.flatMap(({ transfer }) => forTransfer(transfer, data.watchOuts, data.legs, bookings.find((b) => b.id === transfer.anchor.id))),
  ].map((w) => [w.id, w])).values()];
  const prepare = <Prepare data={data} now={now} today={today} lastBackupAt={settings.lastBackupAt} />;
  const upcoming = tripStatus(trip, today) === 'upcoming';

  if (!main) {
    return (
      <div className="max-w-xl space-y-8 py-4">
        {arrived.map((t) => <WayOut key={t.id} transfer={t} data={data} />)}
        <BorderAhead data={data} today={today} />
        <div>
        <h1 className="text-2xl font-bold">{bookings.length ? 'Nothing left on this trip' : 'No bookings yet'}</h1>
        <p className="mt-1 mb-5 text-muted">{bookings.length ? `${trip.title} has no bookings still to come.` : 'Add your first booking and it will show here when it is next.'}</p>
        <Link href="/bookings/new" className={buttonClass('primary')}><Plus size={20} aria-hidden />Add booking</Link>
        </div>
        {prepare}
      </div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:items-start">
      <h1 className="sr-only">Now</h1>
      <div className="space-y-6">
        {arrived.map((t) => <WayOut key={t.id} transfer={t} data={data} />)}
        <NextSign event={main} underway={main === up.current} now={now} data={data} way={main === up.next ? way : undefined} />
        <BorderAhead data={data} today={today} />
        <WatchOutList items={nextWatchOuts} />
        <AlertList alerts={alerts} linked />
      </div>
      <div className="space-y-6">
        {upcoming && prepare}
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
        {!upcoming && prepare}
      </div>
    </div>
  );
}
