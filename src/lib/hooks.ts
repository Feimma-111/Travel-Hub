import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/db';
import { getSettings } from '../db/repo';
import type {
  Attachment, BorderEntry, Booking, Check, Leg, Settings, Transfer, TravelerDocument, Trip, WatchOut,
} from '../db/schema';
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

export type TripData = {
  trip: Trip;
  legs: Leg[];
  bookings: Booking[];
  attachments: Attachment[];
  transfers: Transfer[];
  borderEntries: BorderEntry[];
  watchOuts: WatchOut[];
  checks: Check[];
  /** Shared by every trip. */
  documents: TravelerDocument[];
  documentFiles: Attachment[];
};

async function loadTrip(tripId: string): Promise<TripData | null> {
  const of = { tripId };
  const [trip, legs, bookings, attachments, transfers, borderEntries, watchOuts, checks, documents, documentFiles] = await Promise.all([
    db.trips.get(tripId), db.legs.where(of).toArray(), db.bookings.where(of).toArray(), db.attachments.where(of).toArray(),
    db.transfers.where(of).toArray(), db.borderEntries.where(of).toArray(), db.watchOuts.where(of).toArray(), db.checks.where(of).toArray(),
    db.documents.toArray(), db.attachments.where('[ownerType+ownerId]').between(['document', ''], ['document', '\uffff']).toArray(),
  ]);
  if (!trip) return null;
  const oldestFirst = (a: { createdAt: number }, b: { createdAt: number }) => a.createdAt - b.createdAt;
  legs.sort((a, b) => a.arriveDate.localeCompare(b.arriveDate) || a.departDate.localeCompare(b.departDate));
  borderEntries.sort((a, b) => a.arriveDate.localeCompare(b.arriveDate) || a.departDate.localeCompare(b.departDate));
  for (const list of [attachments, transfers, watchOuts, checks, documents, documentFiles]) list.sort(oldestFirst);
  return { trip, legs, bookings, attachments, transfers, borderEntries, watchOuts, checks, documents, documentFiles };
}

/** undefined while loading, null when there is no such trip. */
export function useTripData(tripId: string | null | undefined): TripData | null | undefined {
  const found = useLiveQuery(async () => (tripId ? { tripId, data: await loadTrip(tripId) } : undefined), [tripId]);
  if (tripId === null) return null;
  // Right after a switch the query still holds the previous trip.
  return found && found.tripId === tripId ? found.data : undefined;
}

export function useCurrentTrip(): TripData | null | undefined {
  const settings = useSettings();
  const trips = useTrips();
  const tripId = useMemo(() => {
    if (!settings || !trips) return undefined;
    return (trips.find((t) => t.id === settings.currentTripId) ?? pickDefaultTrip(trips, todayIn(deviceTz())))?.id ?? null;
  }, [settings, trips]);
  return useTripData(tripId);
}

/** Keeps the screen on. Phones drop the lock when hidden, so ask again on return. */
export function useWakeLock(): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (closed) return void next.release();
        lock = next;
        setHeld(true);
        next.addEventListener('release', () => setHeld(false));
      } catch {
        setHeld(false);
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      closed = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, []);
  return held;
}
