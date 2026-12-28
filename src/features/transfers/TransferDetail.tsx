import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { CarTaxiFront, Footprints, Hourglass, MapPin, Pencil, TrainFront, type LucideIcon } from 'lucide-react';
import type { Place, Transfer, TransferStep } from '../../db/schema';
import { deleteTransfer } from '../../db/repo';
import { useNow, type TripData } from '../../lib/hooks';
import { countryName } from '../../lib/places';
import { datePart, formatDay, formatDuration, toMs } from '../../lib/time';
import { anchorBooking, lastTransitCheck, leaveBy, minutesLabel, stepMinutes } from '../../lib/transfers';
import { forTransfer } from '../../lib/watchouts';
import { ConfirmButton, buttonClass } from '../../ui/controls';
import { BackLink, Facts, MapLinks, Section } from '../../ui/layout';
import { LocalTime, zoneNote } from '../../ui/Time';
import { AddWatchOut, WatchOutList } from '../../ui/WatchOuts';
import { Attachments } from '../attachments/Attachments';

export const stepIcon: Record<TransferStep['kind'], LucideIcon> = { walk: Footprints, ride: TrainFront, wait: Hourglass, other: MapPin };
export const payLabel = { cash: 'Cash', card: 'Card', contactless: 'Contactless', app: 'App' };
const reservationLabel = { unknown: '', no: 'Not needed', yes: 'Needed' };

function End({ label, place }: { label: string; place: Place }) {
  if (!place.name && !place.address) return null;
  return (
    <div className="py-3">
      <p className="text-sm font-semibold text-muted">{label}</p>
      {place.detail && <p className="text-xl leading-snug font-bold">{place.detail}</p>}
      <p className={place.detail ? 'font-semibold' : 'text-xl leading-snug font-bold'}>{place.name}</p>
      {place.address && <p className="select-text">{place.address}</p>}
      {place.country && <p className="text-sm text-muted">{countryName(place.country)}</p>}
      <MapLinks place={place} />
    </div>
  );
}

function Notice({ level, children }: { level: 'danger' | 'warn'; children: ReactNode }) {
  return <p className={`rounded-md border p-3 font-bold ${level === 'danger' ? 'border-danger bg-danger-bg text-danger' : 'border-warn bg-warn-bg text-warn'}`}>{children}</p>;
}

export function TransferDetail({ transfer: t, data }: { transfer: Transfer; data: TripData }) {
  const [, go] = useLocation();
  const now = useNow();
  const booking = anchorBooking(t, data.bookings);
  const leg = data.legs.find((l) => l.id === t.anchor.id);
  const leave = leaveBy(t, data.bookings);
  const last = lastTransitCheck(t, data.bookings);
  const minutes = stepMinutes(t);
  const files = data.attachments.filter((a) => a.ownerId === t.id);
  const untilLeave = leave ? toMs(leave.at) - now : 0;
  const context = booking ? `${t.anchor.kind === 'before' ? 'Getting to' : 'After'} ${booking.title}` : leg ? leg.city || countryName(leg.country) : 'Transfer card';
  const hasTickets = t.tickets.buy || t.tickets.pay.length || t.tickets.validation || t.tickets.luggage || t.tickets.reservation !== 'unknown';
  const hasPlanB = Object.values(t.planB).some(Boolean);

  return (
    <article className="space-y-5 pb-8">
      <header>
        <div className="mb-3 flex items-center justify-between lg:justify-end">
          <BackLink href="/bookings" className="lg:hidden">Bookings</BackLink>
          <Link href={`/bookings/transfer/${t.id}/edit`} className={buttonClass('plain')}><Pencil size={18} aria-hidden />Edit</Link>
        </div>
        <h1 className="text-2xl leading-tight font-bold">{t.title}</h1>
        {booking ? <Link href={`/bookings/${booking.id}`} className="text-accent underline underline-offset-4">{context}</Link> : <p className="text-muted">{context}</p>}
      </header>

      {leave && (
        <div className="rounded-md border-2 border-ink bg-surface p-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="font-bold">Leave by</p>
              <LocalTime at={leave.at} className="block text-5xl leading-none" />
            </div>
            <p className="text-right font-bold">
              {untilLeave > 0 ? `in ${formatDuration(untilLeave)}` : untilLeave > -6 * 3_600_000 ? <span className="text-danger">{formatDuration(untilLeave)} ago</span> : ''}
              <span className="block font-normal text-muted">{formatDay(datePart(leave.at))}</span>
            </p>
          </div>
          <p className="mt-2 text-sm text-muted">
            {leave.source === 'set' ? 'Set by you.' : `${minutesLabel(minutes ?? 0)} on the way and ${minutesLabel(t.bufferMinutes)} to spare.`} {zoneNote(leave.at)}
          </p>
        </div>
      )}
      {!leave && t.anchor.kind === 'before' && booking && (
        <p className="rounded-md border border-line p-3">No leave-by time yet. {t.steps.length ? 'Add minutes to every step' : 'Add the steps with their minutes'} and it is worked out for you.</p>
      )}
      {last && (last.level === 'missed' || last.level === 'close'
        ? <Notice level={last.level === 'missed' ? 'danger' : 'warn'}>{last.text}</Notice>
        : <p className="font-semibold">{last.text}</p>)}

      {(t.to.name || t.driver.address) && (
        <Link href={`/driver/transfer/${t.id}`} className={buttonClass('primary', 'min-h-14 w-full text-lg')}><CarTaxiFront size={24} aria-hidden />Show the driver</Link>
      )}

      <WatchOutList items={forTransfer(t, data.watchOuts, data.legs, booking)} />

      {t.steps.length > 0 && (
        <ol aria-label="Steps" className="border-y-2 border-ink">
          {t.steps.map((s, i) => {
            const Icon = stepIcon[s.kind];
            return (
              <li key={s.id} className="grid grid-cols-[2.5rem_1fr_auto] gap-x-3 border-b border-line py-4 last:border-0">
                <span className="grid size-10 place-items-center rounded bg-ink text-surface"><Icon size={22} aria-hidden /><span className="sr-only">Step {i + 1}, {s.kind}</span></span>
                <span className="min-w-0">
                  <span className="block text-lg leading-snug font-bold whitespace-pre-line">{s.text}</span>
                  {s.line && <span className="block font-semibold">{s.line}</span>}
                  {s.stops !== null && <span className="block">{s.stops === 1 ? '1 stop' : `${s.stops} stops`}</span>}
                </span>
                {s.minutes !== null && <span className="font-mono text-lg font-bold whitespace-nowrap">{s.minutes} min</span>}
              </li>
            );
          })}
        </ol>
      )}

      <div className="divide-y divide-line">
        <End label="From" place={t.from} />
        <End label="To" place={t.to} />
      </div>

      {hasTickets && (
        <Section title="Tickets and fares">
          <Facts items={[
            ['Where to buy', t.tickets.buy], ['Pay with', t.tickets.pay.map((p) => payLabel[p]).join(', ')],
            ['Reservation', reservationLabel[t.tickets.reservation]], ['Validation', t.tickets.validation], ['Luggage', t.tickets.luggage],
          ]} />
        </Section>
      )}
      {hasPlanB && (
        <Section title="Plan B">
          <Facts className="grid-cols-1" items={[['Other route', t.planB.route], ['Official taxi stand', t.planB.taxiStand], ['Usual taxi fare', t.planB.taxiFare], ['Rideshare', t.planB.rideshare]]} />
        </Section>
      )}

      <Attachments files={files} owner={{ tripId: t.tripId, ownerType: 'transfer', ownerId: t.id }} category="ticket" />
      <AddWatchOut scope={{ kind: 'transfer', id: t.id }} />
      <div className="border-t border-line pt-5">
        <ConfirmButton title="Delete this card?" action="Delete" body="This also deletes its files and watch-outs. It cannot be undone."
          onConfirm={async () => { await deleteTransfer(t.id); go('/bookings', { replace: true }); }}>Delete card</ConfirmButton>
      </div>
    </article>
  );
}
