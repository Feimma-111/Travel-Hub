import { House } from 'lucide-react';
import { useSettings } from '../lib/hooks';
import { dayShiftLabel, homeTime, offsetLabel, timePart, zoneCity, type ZonedTime } from '../lib/time';

/** Local time first. Home time is only ever a labelled second line. */
export function HomeTime({ at, className = 'text-muted', compact = false }: { at: ZonedTime; className?: string; compact?: boolean }) {
  const settings = useSettings();
  if (!settings?.showHomeTime) return null;
  const home = homeTime(at, settings.homeTz);
  if (!home) return null;
  if (compact) {
    return (
      <span className={`flex items-center justify-end gap-1 text-sm ${className}`}>
        <House size={13} aria-hidden /><span className="sr-only">Home time </span>
        <span className="font-mono">{home.time}</span>
        {home.dayShift !== 0 && <span>{home.dayShift > 0 ? '+' : '−'}{Math.abs(home.dayShift)}d</span>}
      </span>
    );
  }
  return (
    <span className={`block text-sm ${className}`}>
      <span className="font-mono">{home.time}</span> home{home.dayShift ? ` (${dayShiftLabel(home.dayShift)})` : ''}
    </span>
  );
}

export function LocalTime({ at, className = '' }: { at: ZonedTime; className?: string }) {
  return <time dateTime={at.local} className={`font-mono font-bold tracking-tight ${className}`}>{timePart(at)}</time>;
}

export const zoneNote = (at: ZonedTime) => `${zoneCity(at.tz)} time, ${offsetLabel(at)}`;
