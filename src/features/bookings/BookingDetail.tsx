import { Link, useLocation } from 'wouter';
import { ArrowLeft, CarTaxiFront, Pencil, Phone, Plus } from 'lucide-react';
import type { Booking, Place, Settings } from '../../db/schema';
import type { TripData } from '../../lib/hooks';
import { deleteBooking } from '../../db/repo';
import { findAlerts } from '../../lib/alerts';
import { statusLabel, typeInfo } from '../../lib/bookingTypes';
import { countryName } from '../../lib/places';
import { datePart, formatDay, formatDuration, toMs, type ZonedTime } from '../../lib/time';
import { AlertList } from '../../ui/Alerts';
import { ConfirmButton, CopyCode, buttonClass } from '../../ui/controls';
import { TypePlate } from '../../ui/icons';
import { MapLinks, Section } from '../../ui/layout';
import { AddWatchOut, WatchOutList } from '../../ui/WatchOuts';
import { forBooking } from '../../lib/watchouts';
import { TransferRow } from '../transfers/TransferRow';
import { HomeTime, LocalTime, zoneNote } from '../../ui/Time';
import { Attachments } from '../attachments/Attachments';

function TimePlace({ label, at, place, detailLabel }: { label: string; at: ZonedTime | null; place: Place | null; detailLabel: string }) {
  if (!at && !place?.name && !place?.address) return null;
  return (
    <div className="grid grid-cols-[6.5rem_1fr] gap-x-4 py-4">
      <div>
        <p className="text-sm font-semibold text-muted">{label}</p>
        {at ? (
          <>
            <LocalTime at={at} className="block text-3xl leading-tight" />
            <p className="text-sm font-semibold">{formatDay(datePart(at))}</p>
            <HomeTime at={at} />
          </>
        ) : <p className="font-semibold">No time set</p>}
      </div>
      <div className="min-w-0 pt-5">
        {place?.name && <p className="text-lg leading-snug font-bold">{place.name}</p>}
        {place?.detail && <p><span className="text-muted">{detailLabel}:</span> <strong>{place.detail}</strong></p>}
        {place?.address && <p className="select-text">{place.address}</p>}
        {place?.country && <p className="text-sm text-muted">{countryName(place.country)}</p>}
        {at && <p className="text-sm text-muted">{zoneNote(at)}</p>}
        {place && <MapLinks place={place} />}
      </div>
    </div>
  );
}

export function BookingDetail({ booking: b, data, settings }: { booking: Booking; data: TripData; settings: Settings }) {
  const [, go] = useLocation();
  const info = typeInfo[b.type];
  const alerts = findAlerts(data.bookings, settings.limits).filter((a) => a.bookingIds.includes(b.id));
  const files = data.attachments.filter((a) => a.ownerType === 'booking' && a.ownerId === b.id);
  const cards = data.transfers.filter((t) => (t.anchor.kind === 'before' || t.anchor.kind === 'after') && t.anchor.id === b.id);
  const details = info.fields.map(([key, label]) => [label, b[key]] as const).filter(([, value]) => value);

  return (
    <article className="space-y-5 pb-8">
      <header>
        <div className="mb-3 flex items-center justify-between lg:justify-end">
          <Link href="/bookings" className={buttonClass('quiet', '-ml-4 lg:hidden')}><ArrowLeft size={20} aria-hidden />Bookings</Link>
          <Link href={`/bookings/${b.id}/edit`} className={buttonClass('plain')}><Pencil size={18} aria-hidden />Edit</Link>
        </div>
        <div className="flex items-start gap-3">
          <TypePlate type={b.type} size={44} />
          <div className="min-w-0">
            <h1 className="text-2xl leading-tight font-bold">{b.title}</h1>
            <p className="text-muted">{[info.label, b.operator, info.transport ? b.serviceNumber : ''].filter(Boolean).join(' · ')}</p>
            <p className={`font-bold ${b.status === 'confirmed' ? 'text-ok' : b.status === 'cancelled' ? 'text-danger' : 'text-warn'}`}>{statusLabel[b.status]}</p>
          </div>
        </div>
      </header>

      <AlertList alerts={alerts} />
      <WatchOutList items={forBooking(b, data.watchOuts, data.legs)} />
      {b.reference && <CopyCode label="Booking reference" value={b.reference} large />}
      <Attachments files={files} owner={{ tripId: b.tripId, ownerType: 'booking', ownerId: b.id }}
        category={b.type === 'stay' ? 'stay' : 'ticket'} />

      <div className="divide-y divide-line border-y border-line">
        <TimePlace label={info.start} at={b.start} place={b.from} detailLabel={info.detail} />
        {(b.end || b.to) && <TimePlace label={info.end} at={b.end} place={b.to} detailLabel={info.detail} />}
      </div>
      {b.type === 'stay' && (b.from.address || b.from.name) && (
        <Link href={`/driver/booking/${b.id}`} className={buttonClass('plain', 'w-full')}><CarTaxiFront size={22} aria-hidden />Show the driver this address</Link>
      )}
      {info.transport && b.end && <p className="text-muted">Journey time {formatDuration(toMs(b.end) - toMs(b.start))}</p>}

      {details.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {details.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-sm font-semibold text-muted">{label}</dt>
              <dd className="font-mono text-lg font-bold break-words select-text">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      {b.phone && <a href={`tel:${b.phone.replace(/[^+\d]/g, '')}`} className={buttonClass('plain')}><Phone size={18} aria-hidden />Call {b.phone}</a>}
      {b.changeDeadline && (
        <Section title="Change or cancel by">
          <p className="font-semibold">{formatDay(datePart(b.changeDeadline))}, <LocalTime at={b.changeDeadline} /></p>
          <p className="text-sm text-muted">{zoneNote(b.changeDeadline)}</p>
        </Section>
      )}
      {b.instructions && <Section title="Check-in instructions"><p className="whitespace-pre-line select-text">{b.instructions}</p></Section>}
      {b.notes && <Section title="Private notes"><p className="whitespace-pre-line select-text">{b.notes}</p></Section>}

      <Section title="Getting there and away">
        {cards.length > 0 && <ul className="-mx-3 mb-2">{cards.map((t) => <TransferRow key={t.id} transfer={t} bookings={data.bookings} />)}</ul>}
        <div className="flex flex-wrap gap-3">
          <Link href={`/bookings/transfer/new/before/${b.id}`} className={buttonClass('plain')}><Plus size={20} aria-hidden />Directions to here</Link>
          <Link href={`/bookings/transfer/new/after/${b.id}`} className={buttonClass('plain')}><Plus size={20} aria-hidden />Directions from here</Link>
        </div>
      </Section>
      <AddWatchOut scope={{ kind: 'booking', id: b.id }} />

      <div className="border-t border-line pt-5">
        <ConfirmButton title="Delete this booking?" action="Delete"
          body={files.length ? `This also deletes ${files.length} attached ${files.length === 1 ? 'file' : 'files'}. It cannot be undone.` : 'It cannot be undone.'}
          onConfirm={async () => { await deleteBooking(b.id); go('/bookings', { replace: true }); }}>
          Delete booking
        </ConfirmButton>
      </div>
    </article>
  );
}
