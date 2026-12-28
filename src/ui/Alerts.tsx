import { CircleAlert, Info, TriangleAlert } from 'lucide-react';
import { Link } from 'wouter';
import type { TripAlert } from '../lib/alerts';

const looks = {
  critical: { Icon: CircleAlert, style: 'border-danger bg-danger-bg text-danger' },
  warning: { Icon: TriangleAlert, style: 'border-warn bg-warn-bg text-warn' },
  info: { Icon: Info, style: 'border-line bg-surface text-muted' },
};

export function AlertList({ alerts, linked = false }: { alerts: TripAlert[]; linked?: boolean }) {
  if (alerts.length === 0) return null;
  return (
    <ul className="space-y-2">
      {alerts.map((a) => {
        const { Icon, style } = looks[a.level];
        const body = (
          <>
            <Icon size={20} className="mt-0.5 shrink-0" aria-hidden />
            <span>
              <span className="block font-bold">{a.title}</span>
              <span className="block text-ink">{a.detail}</span>
            </span>
          </>
        );
        const box = `flex gap-3 rounded-md border p-3 ${style}`;
        return (
          <li key={a.id}>
            {linked ? <Link href={`/bookings/${a.bookingIds.at(-1)}`} className={box}>{body}</Link> : <div className={box}>{body}</div>}
          </li>
        );
      })}
    </ul>
  );
}
