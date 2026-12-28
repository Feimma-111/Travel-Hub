import type { Booking, BorderEntry, Leg, Transfer, WatchOut } from '../db/schema';
import { isTransport } from './bookingTypes';
import { datePart } from './time';

export const categoryLabel: Record<WatchOut['category'], string> = {
  entry: 'Entry and border', transit: 'Transit and validation', safety: 'Scams and safety', payments: 'Payments and cash',
  hours: 'Hours and closures', weather: 'Weather and gear', etiquette: 'Etiquette', emergency: 'Emergency',
};
export const severityLabel: Record<WatchOut['severity'], string> = { info: 'Info', important: 'Important', critical: 'Critical' };
export const phaseLabel: Record<WatchOut['phase'], string> = {
  before: 'Before you go', border: 'At the border', transit: 'In transit', ground: 'While there',
};

const rank = { critical: 0, important: 1, info: 2 };
export const bySeverity = (a: WatchOut, b: WatchOut) => rank[a.severity] - rank[b.severity] || a.createdAt - b.createdAt;

const loud = (w: WatchOut) => w.severity !== 'info';
const unique = (list: WatchOut[]) => [...new Map(list.map((w) => [w.id, w])).values()].sort(bySeverity);

/** Stops visited on any day of a date range. */
const legsDuring = (legs: Leg[], from: string, to: string) => legs.filter((l) => l.arriveDate <= to && from <= l.departDate);

/** Watch-outs on a country, or on a city there that you are in on those days. */
function forPlaces(all: WatchOut[], legs: Leg[], countries: string[], from: string, to: string): WatchOut[] {
  const cities = new Set(legsDuring(legs, from, to).filter((l) => countries.includes(l.country)).map((l) => l.id));
  return all.filter((w) => (w.scope.kind === 'country' && countries.includes(w.scope.id)) || (w.scope.kind === 'city' && cities.has(w.scope.id)));
}

const countriesOf = (b: Pick<Booking, 'from' | 'to'>) => [b.from.country, b.to?.country ?? ''].filter(Boolean);

/** Its own watch-outs, plus the serious ones for where it takes you. */
export function forBooking(b: Booking, all: WatchOut[], legs: Leg[]): WatchOut[] {
  const phase = isTransport(b) ? 'transit' : 'ground';
  const nearby = forPlaces(all, legs, countriesOf(b), datePart(b.start), datePart(b.end ?? b.start));
  return unique([
    ...all.filter((w) => w.scope.kind === 'booking' && w.scope.id === b.id),
    ...nearby.filter((w) => loud(w) && w.phase === phase),
  ]);
}

export function forTransfer(t: Transfer, all: WatchOut[], legs: Leg[], booking?: Booking): WatchOut[] {
  const leg = t.anchor.kind === 'leg' ? legs.find((l) => l.id === t.anchor.id) : undefined;
  const countries = [...new Set([...countriesOf(t), leg?.country ?? ''].filter(Boolean))];
  const day = booking ? datePart(t.anchor.kind === 'after' ? (booking.end ?? booking.start) : booking.start) : null;
  const nearby = forPlaces(all, leg ? [leg] : legs, countries, day ?? leg?.arriveDate ?? '0000', day ?? leg?.departDate ?? '9999');
  return unique([
    ...all.filter((w) => w.scope.kind === 'transfer' && w.scope.id === t.id),
    ...all.filter((w) => loud(w) && w.phase === 'transit' && w.scope.kind === 'booking' && w.scope.id === booking?.id),
    ...nearby.filter((w) => loud(w) && w.phase === 'transit'),
  ]);
}

export function forBorder(e: BorderEntry, all: WatchOut[], legs: Leg[]): WatchOut[] {
  return unique(forPlaces(all, legs, [e.country], e.arriveDate, e.departDate).filter((w) => loud(w) && (w.phase === 'border' || w.category === 'entry')));
}

/** Everything about a country and its cities, for the country page. */
export const forCountry = (country: string, all: WatchOut[], legs: Leg[]): WatchOut[] => forPlaces(all, legs, [country], '0000', '9999').sort(bySeverity);

export const beforeYouGo = (all: WatchOut[]): WatchOut[] => all.filter((w) => w.phase === 'before' && loud(w)).sort(bySeverity);
