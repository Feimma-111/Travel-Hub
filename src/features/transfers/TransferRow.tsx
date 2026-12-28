import { Link } from 'wouter';
import { Route } from 'lucide-react';
import type { Booking, Transfer } from '../../db/schema';
import { lastTransitCheck, leaveBy, minutesLabel, stepMinutes } from '../../lib/transfers';
import { LocalTime } from '../../ui/Time';

/** Same columns as a booking, but lighter: it sits between two bookings. */
export function TransferRow({ transfer: t, bookings, selected = false }: { transfer: Transfer; bookings: Booking[]; selected?: boolean }) {
  const leave = leaveBy(t, bookings);
  const minutes = stepMinutes(t);
  const last = lastTransitCheck(t, bookings);
  const steps = t.steps.length ? `${t.steps.length} step${t.steps.length === 1 ? '' : 's'}` : 'No steps yet';
  return (
    <li>
      <Link href={`/bookings/transfer/${t.id}`} aria-current={selected ? 'true' : undefined}
        className={`grid grid-cols-[4.75rem_2.25rem_1fr] items-start gap-x-3 rounded-md px-3 py-2 ${selected ? 'bg-surface ring-2 ring-accent' : 'hover:bg-surface'}`}>
        <span className="text-right">
          {leave && <><span className="block text-sm text-muted">Leave by</span><LocalTime at={leave.at} className="block leading-5" /></>}
        </span>
        <span className="mx-auto grid size-8 place-items-center rounded-full border-2 border-ink" aria-hidden><Route size={17} /></span>
        <span className="min-w-0">
          <span className="block leading-snug font-semibold">{t.title}</span>
          <span className="block text-sm text-muted">{[steps, minutes === null ? '' : minutesLabel(minutes)].filter(Boolean).join(' · ')}</span>
          {(last?.level === 'missed' || last?.level === 'close') && <span className={`block text-sm font-bold ${last.level === 'missed' ? 'text-danger' : 'text-warn'}`}>{last.level === 'missed' ? 'Misses the last service' : 'Close to the last service'}</span>}
        </span>
      </Link>
    </li>
  );
}
