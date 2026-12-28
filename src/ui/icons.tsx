import {
  BedDouble, Bus, Car, Plane, Ship, Ticket, TrainFront, MapPin, BusFront, type LucideIcon,
} from 'lucide-react';
import type { BookingType } from '../db/schema';

const icons: Record<BookingType, LucideIcon> = {
  flight: Plane, train: TrainFront, bus: Bus, ferry: Ship, shuttle: BusFront,
  stay: BedDouble, car: Car, ticket: Ticket, custom: MapPin,
};

/** A square pictogram plate, like station signage. */
export function TypePlate({ type, tone = 'ink', size = 36 }: { type: BookingType; tone?: 'ink' | 'sign' | 'next' | 'quiet'; size?: number }) {
  const Icon = icons[type];
  const tones = {
    ink: 'bg-ink text-surface',
    /** Sits on yellow. */
    sign: 'bg-on-sign text-sign',
    next: 'bg-sign text-on-sign',
    quiet: 'bg-surface text-muted border border-line',
  };
  return (
    <span className={`grid shrink-0 place-items-center rounded ${tones[tone]}`} style={{ width: size, height: size }} aria-hidden>
      <Icon size={size * 0.58} strokeWidth={2.2} />
    </span>
  );
}
