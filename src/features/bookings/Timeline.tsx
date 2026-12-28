import { Fragment } from 'react';
import { Link } from 'wouter';
import { Paperclip, Plus } from 'lucide-react';
import type { Settings, Transfer } from '../../db/schema';
import type { TripData } from '../../lib/hooks';
import { useNow } from '../../lib/hooks';
import { findAlerts, findConnections, type Connection } from '../../lib/alerts';
import { statusLabel, typeInfo } from '../../lib/bookingTypes';
import { countryName } from '../../lib/places';
import { datePart, dayShiftLabel, daysBetween, formatDay, formatDuration } from '../../lib/time';
import { buildEvents, findNextUp, groupByDay, hasEndEvent, legOn, type TimelineEvent } from '../../lib/timeline';
import { TransferRow } from '../transfers/TransferRow';
import { AlertList } from '../../ui/Alerts';
import { buttonClass } from '../../ui/controls';
import { TypePlate } from '../../ui/icons';
import { HomeTime, LocalTime } from '../../ui/Time';

export function CountryPlate({ code }: { code: string }) {
  return (
    <abbr title={countryName(code)} className="inline-block rounded-full border-2 border-ink px-2 text-xs leading-5 font-bold no-underline">
      {code}
    </abbr>
  );
}

const subtitle = (e: TimelineEvent): string => {
  const b = e.booking;
  const info = typeInfo[b.type];
  const verb = b.type === 'stay' || b.type === 'car' ? (e.part === 'start' ? info.startVerb : info.endVerb) : info.label;
  return [verb, b.operator, b.serviceNumber && info.transport ? b.serviceNumber : ''].filter(Boolean).join(' · ');
};

export function EventRow({ event, isNext, files, selected, connection }: { event: TimelineEvent; isNext: boolean; files: number; selected: boolean; connection?: Connection }) {
  const { booking: b, at } = event;
  const quiet = b.status === 'cancelled' || b.status === 'backup';
  const showEnd = typeInfo[b.type].transport && b.end;
  const shift = showEnd ? daysBetween(datePart(b.start), datePart(b.end!)) : 0;
  return (
    <li>
      {connection && (
        <div className="grid grid-cols-[4.75rem_2.25rem_1fr] gap-x-3 px-3">
          <span className="col-start-2 mx-auto h-full w-0.5 bg-line" aria-hidden />
          <p className={`my-1 w-fit rounded px-2 py-0.5 text-sm ${connection.tight ? 'border border-warn bg-warn-bg font-bold text-warn' : 'text-muted'}`}>
            {formatDuration(connection.gapMs)} to connect{connection.tight ? `, limit ${formatDuration(connection.limitMinutes * 60_000)}` : ''}
          </p>
        </div>
      )}
      <Link href={`/bookings/${b.id}`} aria-current={selected ? 'true' : undefined}
        className={`grid grid-cols-[4.75rem_2.25rem_1fr] items-start gap-x-3 rounded-md p-3 ${selected ? 'bg-surface ring-2 ring-accent' : 'hover:bg-surface'} ${quiet ? 'text-muted' : ''}`}>
        <span className="text-right">
          <LocalTime at={at} className={`block text-xl leading-9 ${b.status === 'cancelled' ? 'line-through' : ''}`} />
          {showEnd && (
            <span className="block text-sm text-muted">
              arr <LocalTime at={b.end!} className="font-medium" />
              {shift !== 0 && <span className="block">{dayShiftLabel(shift)}</span>}
            </span>
          )}
          <HomeTime at={at} compact />
        </span>
        <TypePlate type={b.type} tone={isNext ? 'next' : quiet ? 'quiet' : 'ink'} />
        <span className="min-w-0">
          <span className={`block leading-snug font-bold ${b.status === 'cancelled' ? 'line-through' : ''}`}>{b.title}</span>
          <span className="block text-sm text-muted">{subtitle(event)}</span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-sm">
            {isNext && <span className="rounded bg-sign px-1.5 font-bold text-on-sign">Next</span>}
            {b.status !== 'confirmed' && <span className="font-bold">{statusLabel[b.status]}</span>}
            {b.reference && event.part === 'start' && <span className="font-mono font-semibold">{b.reference}</span>}
            {files > 0 && event.part === 'start' && (
              <span className="inline-flex items-center gap-1 text-muted"><Paperclip size={14} aria-hidden />{files} {files === 1 ? 'file' : 'files'}</span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

export function Timeline({ data, settings, selectedId }: { data: TripData; settings: Settings; selectedId?: string }) {
  const now = useNow(30_000);
  const { bookings, legs, attachments, transfers } = data;
  const days = groupByDay(buildEvents(bookings));
  const alerts = findAlerts(bookings, settings.limits);
  const connections = findConnections(bookings, settings.limits);
  const up = findNextUp(bookings, now);
  const nextKey = (up.current ?? up.next)?.key;
  const row = (t: Transfer) => <TransferRow key={t.id} transfer={t} bookings={bookings} selected={t.id === selectedId} />;
  const beside = (kind: 'before' | 'after', id: string) => transfers.filter((t) => t.anchor.kind === kind && t.anchor.id === id).map(row);
  const loose = transfers.filter((t) => t.anchor.kind === 'none' || t.anchor.kind === 'leg');
  const around = loose.length > 0 && (
    <section>
      <h2 className="border-b-2 border-ink px-3 pb-1.5 text-lg font-bold">Getting around</h2>
      <ul className="pt-1">{loose.map(row)}</ul>
    </section>
  );

  if (bookings.length === 0) {
    return (
      <div className="space-y-8 px-3 py-10">
        <div>
        <h2 className="text-xl font-bold">No bookings yet</h2>
        <p className="mt-1 mb-5 max-w-prose text-muted">Add each flight, train, stay and ticket. Then attach the PDF or QR code so it opens with no signal.</p>
        <Link href="/bookings/new" className={buttonClass('primary')}><Plus size={20} aria-hidden />Add booking</Link>
        </div>
        {around}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <AlertList alerts={alerts} linked />
      {days.map((day, i) => {
        const leg = legOn(legs, day.date);
        const previous = days[i - 1];
        const repeats = previous && day.date <= previous.date;
        return (
          <section key={`${day.date}:${i}`} aria-label={formatDay(day.date)}>
            <h2 className="flex items-center gap-3 border-b-2 border-ink px-3 pb-1.5 text-lg font-bold">
              {formatDay(day.date)}
              {leg && <Link href={`/countries/${leg.country}`} className="ml-auto flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4"><CountryPlate code={leg.country} />{leg.city || countryName(leg.country)}</Link>}
            </h2>
            {repeats && <p className="px-3 pt-2 text-sm text-muted">You crossed the date line, so this date comes round again.</p>}
            <ol className="pt-1">
              {day.events.map((e) => (
                <Fragment key={e.key}>
                  {e.part === 'start' && beside('before', e.booking.id)}
                  <EventRow event={e} isNext={e.key === nextKey} selected={e.booking.id === selectedId}
                    files={attachments.filter((a) => a.ownerId === e.booking.id).length}
                    connection={e.part === 'start' ? connections.find((c) => c.toId === e.booking.id) : undefined} />
                  {(e.part === 'end' || !hasEndEvent(e.booking)) && beside('after', e.booking.id)}
                </Fragment>
              ))}
            </ol>
          </section>
        );
      })}
      {around}
    </div>
  );
}
