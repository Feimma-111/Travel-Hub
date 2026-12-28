import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/repo';
import type { Attachment, Booking, Leg, Settings, Trip } from '../db/schema';
import { deviceTz, todayIn } from './time';
import { pickDefaultTrip } from './timeline';

/** Ticks while visible and catches up at once when the phone is unlocked. */
export function useNow(everyMs = 15_000): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const timer = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [everyMs]);
  return now;
}

export const useSettings = (): Settings | undefined => useLiveQuery(getSettings);

export const useTrips = (): Trip[] | undefined =>
  useLiveQuery(async () => (await db.trips.toArray()).sort((a, b) => a.startDate.localeCompare(b.startDate)));

export type TripData = { trip: Trip; legs: Leg[]; bookings: Booking[]; attachments: Attachment[] };

/** undefined while loading, null when there is no trip. */
export function useCurrentTrip(): TripData | null | undefined {
  const settings = useSettings();
  const trips = useTrips();
  const trip = useMemo(() => {
    if (!settings || !trips) return undefined;
    return trips.find((t) => t.id === settings.currentTripId) ?? pickDefaultTrip(trips, todayIn(deviceTz()));
  }, [settings, trips]);

  const tripId = trip?.id;
  const related = useLiveQuery(async () => {
    if (!tripId) return undefined;
    const of = { tripId };
    const [legs, bookings, attachments] = await Promise.all([
      db.legs.where(of).toArray(), db.bookings.where(of).toArray(), db.attachments.where(of).toArray(),
    ]);
    legs.sort((a, b) => a.arriveDate.localeCompare(b.arriveDate) || a.departDate.localeCompare(b.departDate));
    attachments.sort((a, b) => a.createdAt - b.createdAt);
    return { tripId, legs, bookings, attachments };
  }, [tripId]);

  if (trip === undefined) return undefined;
  if (trip === null) return null;
  // Right after a switch the query still holds the previous trip.
  if (!related || related.tripId !== trip.id) return undefined;
  return { trip, legs: related.legs, bookings: related.bookings, attachments: related.attachments };
}
