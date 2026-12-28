import type { BorderEntry, Check, Leg, Transfer, Trip, WatchOut } from '../db/schema';
import { borderFindings, missingEntries, verifiedFinding, type BorderData } from './border';
import { isLive } from './bookingTypes';
import { countryName } from './places';
import { formatMoment, latest, toMs } from './time';

export type ReadyItem = { id: string; label: string; done: boolean; detail: string; href?: string };
export type ReadyData = BorderData & { trip: Trip; legs: Leg[]; borderEntries: BorderEntry[]; checks: Check[]; transfers: Transfer[]; watchOuts: WatchOut[] };

/** Only you can know these, so they are ticked by hand. */
const BY_HAND: [key: string, label: string, detail: string, href?: string][] = [
  ['maps', 'Offline maps downloaded', 'Save each city in your map app while you have Wi-Fi.'],
  ['copies', 'Copies of tickets saved outside this app', 'For example in your email or cloud drive.'],
  ['paper', 'Paper copies printed', 'The emergency packet puts the main facts on a few pages.', '/packet'],
];

const list = (names: string[]) => (names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', '));

/** Worked out from the trip, so an item can never stay ticked after it stops being true. */
export function automaticItems(data: ReadyData, today: string, now: number, lastBackupAt: number | null): ReadyItem[] {
  const { legs, borderEntries: entries, bookings, attachments } = data;
  const unset = missingEntries(legs, entries, data.trip.noSheet).map((e) => countryName(e.country));
  const unread = entries.filter((e) => verifiedFinding(e.rulesVerified, e.arriveDate, today, '')).map((e) => countryName(e.country));
  const incomplete = entries.filter((e) => borderFindings(e, data, today).length > 0).map((e) => countryName(e.country));
  const ahead = bookings.filter((b) => isLive(b) && toMs(b.end ?? b.start) > now).sort((a, b) => toMs(a.start) - toMs(b.start));
  const noFile = ahead.filter((b) => !attachments.some((a) => a.ownerId === b.id)).map((b) => b.title);
  const nothing = legs.length === 0 && entries.length === 0;
  const files = [...attachments, ...data.documentFiles];
  const unopened = files.filter((f) => f.checked?.result !== 'ok').map((f) => f.name);
  const changed = latest([data.trip, ...bookings, ...attachments, ...entries, ...data.transfers, ...data.watchOuts, ...data.documents, ...data.documentFiles]);
  const still = (countries: string[]) => list([...new Set(countries)]);

  return [
    {
      id: 'rules', label: 'Entry rules checked on official sites', href: '/border',
      done: !nothing && unset.length === 0 && unread.length === 0,
      detail: nothing ? 'Add the countries you visit first.' : `Still to check: ${still([...unset, ...unread])}`,
    },
    {
      id: 'border', label: 'Border sheet complete for every country', href: '/border',
      done: !nothing && unset.length === 0 && incomplete.length === 0,
      detail: nothing ? 'Add the countries you visit first.' : `Not complete: ${still([...unset, ...incomplete])}`,
    },
    {
      id: 'files', label: 'PDF or QR code attached to every booking', href: '/bookings',
      done: bookings.length > 0 && noFile.length === 0,
      detail: bookings.length === 0 ? 'Add your bookings first.' : `Missing: ${list(noFile)}`,
    },
    {
      id: 'offline', label: 'Every saved file opens offline', href: '/settings/offline',
      done: files.length > 0 && unopened.length === 0,
      detail: files.length === 0 ? 'No files yet.' : `Not confirmed: ${list(unopened)}`,
    },
    {
      id: 'backup', label: 'Backup made since your last change', href: '/settings/backup',
      done: lastBackupAt !== null && changed <= lastBackupAt,
      detail: lastBackupAt === null ? 'No backup yet.' : `The last one is from ${formatMoment(lastBackupAt)}.`,
    },
  ];
}

export function manualItems({ trip, checks }: Pick<ReadyData, 'trip' | 'checks'>): (ReadyItem & { custom: boolean })[] {
  const saved = new Map(checks.map((c) => [c.id, c]));
  const standard = BY_HAND.map(([key, label, detail, href]) => {
    const id = `${trip.id}:${key}`;
    return { id, label, detail, href, done: saved.get(id)?.done ?? false, custom: false };
  });
  const known = new Set(standard.map((i) => i.id));
  const own = checks.filter((c) => !known.has(c.id)).sort((a, b) => a.createdAt - b.createdAt);
  return [...standard, ...own.map((c) => ({ id: c.id, label: c.label, detail: '', href: undefined, done: c.done, custom: true }))];
}

export function readiness(data: ReadyData, today: string, now: number, lastBackupAt: number | null): { done: number; total: number } {
  const items = [...automaticItems(data, today, now, lastBackupAt), ...manualItems(data)];
  return { done: items.filter((i) => i.done).length, total: items.length };
}
