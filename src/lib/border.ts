import { Temporal } from 'temporal-polyfill';
import type { Attachment, BorderEntry, Booking, DocumentKind, Leg, TravelerDocument } from '../db/schema';
import { isLive, isTransport } from './bookingTypes';
import { countryName } from './places';
import { addDays, datePart, daysBetween, formatDate, formatRange, toMs } from './time';

export const documentLabel: Record<DocumentKind, string> = {
  passport: 'Passport', idcard: 'ID card', visa: 'Visa', authorization: 'Travel authorization',
  residence: 'Residence permit', student: 'Student document', insurance: 'Travel insurance', other: 'Other document',
};

/** For use inside a sentence. */
export const documentNoun = (kind: DocumentKind) => (kind === 'idcard' ? 'ID card' : documentLabel[kind].toLowerCase());

export type Finding = { level: 'critical' | 'warning'; title: string; detail: string };
/** `id` names the gap, so it can be marked as not needed. */
export type Gap = Finding & { id: string };

/**
 * How long a passport lasts after you leave. Three and six months are the
 * limits countries often use, but the app never says what a country requires.
 */
export function passportFinding(expires: string | null, departDate: string): Finding | null {
  if (!expires) return { level: 'warning', title: 'No expiry date', detail: 'Add it from the passport to check it against this trip.' };
  const leaves = Temporal.PlainDate.from(departDate);
  const lastsPast = (months: number) => expires >= leaves.add({ months }).toString();
  const check = 'Check the official site for this country’s rule.';
  if (expires < departDate) return { level: 'critical', title: 'Expires before you leave', detail: `It expires on ${formatDate(expires)}.` };
  if (!lastsPast(3)) return { level: 'critical', title: 'Under 3 months left after you leave', detail: `Many countries refuse this. ${check}` };
  if (!lastsPast(6)) return { level: 'warning', title: 'Under 6 months left after you leave', detail: `Some countries refuse this. ${check}` };
  return null;
}

/** "3 months, 2 days" from one date to a later one. */
export function monthsAndDays(from: string, to: string): string {
  const { years, months, days } = Temporal.PlainDate.from(from).until(Temporal.PlainDate.from(to), { largestUnit: 'year' });
  const part = (n: number, word: string) => (n ? `${n} ${word}${n === 1 ? '' : 's'}` : '');
  return [part(years, 'year'), part(months, 'month'), years ? '' : part(days, 'day')].filter(Boolean).join(', ') || '0 days';
}

/** Counts the days you arrive and leave, as border officers do. */
export const totalDays = (e: Pick<BorderEntry, 'arriveDate' | 'departDate'>) => daysBetween(e.arriveDate, e.departDate) + 1;

export type SuggestedEntry = { legId: string; country: string; arriveDate: string; departDate: string; nextDestination: string };

/** One per visit to a country. Stops in a row in the same country are one visit. */
export function suggestEntries(legs: Leg[]): SuggestedEntry[] {
  const visits: SuggestedEntry[] = [];
  for (const leg of legs) {
    const last = visits.at(-1);
    if (last?.country === leg.country) {
      if (leg.departDate > last.departDate) last.departDate = leg.departDate;
      continue;
    }
    if (last) last.nextDestination = countryName(leg.country);
    visits.push({ legId: leg.id, country: leg.country, arriveDate: leg.arriveDate, departDate: leg.departDate, nextDestination: '' });
  }
  return visits;
}

/** Suggested visits with no sheet yet. */
export const missingEntries = (legs: Leg[], entries: BorderEntry[], noSheet: string[] = []): SuggestedEntry[] =>
  suggestEntries(legs).filter(
    (v) => !noSheet.includes(v.country) && !entries.some((e) => e.country === v.country && e.arriveDate <= v.departDate && v.arriveDate <= e.departDate),
  );

/** The chosen booking, or the first one that clearly leaves the country during the visit. */
export function onwardProof(entry: BorderEntry, bookings: Booking[]): Booking | null {
  if (entry.onwardBookingId) {
    const chosen = bookings.find((b) => b.id === entry.onwardBookingId);
    if (chosen && isLive(chosen)) return chosen;
  }
  const leaving = bookings.filter((b) => {
    const day = datePart(b.start);
    return isLive(b) && isTransport(b) && b.from.country === entry.country && Boolean(b.to?.country) && b.to?.country !== entry.country
      && day >= entry.arriveDate && day <= addDays(entry.departDate, 1);
  });
  return leaving.sort((a, b) => toMs(a.start) - toMs(b.start))[0] ?? null;
}

export function stayProof(entry: BorderEntry, bookings: Booking[]): { stays: Booking[]; openNights: string[] } {
  const stays = bookings
    .filter((b) => isLive(b) && b.type === 'stay' && b.from.country === entry.country && b.end
      && datePart(b.start) <= entry.departDate && datePart(b.end) >= entry.arriveDate)
    .sort((a, b) => toMs(a.start) - toMs(b.start));
  const openNights: string[] = [];
  for (let night = entry.arriveDate; night < entry.departDate; night = addDays(night, 1)) {
    if (!stays.some((b) => datePart(b.start) <= night && night < datePart(b.end!))) openNights.push(night);
  }
  return { stays, openNights };
}

const isFor = (d: TravelerDocument, country: string) => d.countries.length === 0 || d.countries.includes(country);

export const identityDocs = (country: string, docs: TravelerDocument[]) =>
  docs.filter((d) => d.kind !== 'insurance' && isFor(d, country));
export const insuranceDocs = (country: string, docs: TravelerDocument[]) =>
  docs.filter((d) => d.kind === 'insurance' && isFor(d, country));

/** Date ranges with no cover. Policies without both dates cannot be counted. */
export function insuranceGaps(policies: TravelerDocument[], from: string, to: string): { from: string; to: string }[] {
  const covered = (day: string) => policies.some((p) => p.validFrom && p.expires && p.validFrom <= day && day <= p.expires);
  const gaps: { from: string; to: string }[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (covered(day)) continue;
    const last = gaps.at(-1);
    if (last && addDays(last.to, 1) === day) last.to = day;
    else gaps.push({ from: day, to: day });
  }
  return gaps;
}

/** Rules change, so a check long before arrival does not count. */
const FRESH_DAYS = 30;
export function verifiedFinding(verified: string | null, arriveDate: string, today: string, what: string): Finding | null {
  if (!verified) return { level: 'warning', title: `${what} not checked`, detail: 'Read the official government page, then enter the date.' };
  const upTo = arriveDate < today ? arriveDate : today;
  const age = daysBetween(verified, upTo);
  return age > FRESH_DAYS
    ? { level: 'warning', title: `${what} checked ${age} days ago`, detail: 'Rules change. Check the official page again.' }
    : null;
}

export type BorderData = { bookings: Booking[]; documents: TravelerDocument[]; attachments: Attachment[]; documentFiles: Attachment[] };

/** Everything still missing from one sheet. Private: never shown while the phone is handed over. */
export function allGaps(entry: BorderEntry, data: BorderData, today: string): Gap[] {
  const found: Gap[] = [];
  const add = (id: string, finding: Finding | null) => { if (finding) found.push({ ...finding, id }); };
  const warn = (id: string, title: string, detail: string) => add(id, { level: 'warning', title, detail });
  const stop = (id: string, title: string, detail: string) => add(id, { level: 'critical', title, detail });
  const hasFile = (id: string) => data.attachments.some((a) => a.ownerId === id) || data.documentFiles.some((a) => a.ownerId === id);

  const identity = identityDocs(entry.country, data.documents);
  if (!identity.some((d) => d.kind === 'passport' || d.kind === 'idcard')) stop('identity', 'No passport or ID added', 'Add the one you will travel with.');
  for (const d of identity) {
    const name = d.title || documentLabel[d.kind];
    if (d.kind === 'passport') {
      const finding = passportFinding(d.expires, entry.departDate);
      if (finding) add(`expiry:${d.id}`, { ...finding, title: `${name}: ${finding.title.charAt(0).toLowerCase()}${finding.title.slice(1)}` });
      continue;
    }
    if (d.expires && d.expires < entry.departDate) stop(`expiry:${d.id}`, `${name}: expires before you leave`, `It expires on ${formatDate(d.expires)}.`);
    if (d.validFrom && d.validFrom > entry.arriveDate) stop(`start:${d.id}`, `${name}: not valid yet when you arrive`, `It starts on ${formatDate(d.validFrom)}.`);
    if (d.kind === 'visa' || d.kind === 'authorization') add(`checked:${d.id}`, verifiedFinding(d.lastVerified, entry.arriveDate, today, name));
  }
  add('rules', verifiedFinding(entry.rulesVerified, entry.arriveDate, today, 'Entry rules'));

  const onward = onwardProof(entry, data.bookings);
  if (!onward) warn('onward', 'No onward or return booking', 'Add it, or choose one if its countries are not set.');
  else if (!hasFile(onward.id)) warn(`file:${onward.id}`, 'Onward booking has no file', `Attach the PDF to ${onward.title}.`);

  const { stays, openNights } = stayProof(entry, data.bookings);
  if (openNights.length) warn('nights', `${openNights.length} night${openNights.length === 1 ? '' : 's'} with no stay booked`, `Starting ${formatDate(openNights[0]!)}.`);
  for (const stay of stays) if (!hasFile(stay.id)) warn(`file:${stay.id}`, 'Stay has no file', `Attach the confirmation to ${stay.title}.`);

  const policies = insuranceDocs(entry.country, data.documents);
  if (policies.length === 0) warn('insurance', 'No travel insurance added', 'Add your policy so the numbers are at hand.');
  else for (const gap of insuranceGaps(policies, entry.arriveDate, entry.departDate)) warn(`cover:${gap.from}`, 'Not insured on every day', `No cover for ${formatRange(gap.from, gap.to)}.`);
  return found;
}

/** Problems like an expired passport cannot be waved away. */
export const canSkip = (gap: Gap) => gap.level === 'warning' && gap.id !== 'rules';
const skipped = (entry: BorderEntry, gap: Gap) => canSkip(gap) && entry.notNeeded.includes(gap.id);

export const borderFindings = (entry: BorderEntry, data: BorderData, today: string): Gap[] =>
  allGaps(entry, data, today).filter((g) => !skipped(entry, g));
export const skippedGaps = (entry: BorderEntry, data: BorderData, today: string): Gap[] =>
  allGaps(entry, data, today).filter((g) => skipped(entry, g));

/** The only files that open while the phone is handed over. */
export function sheetFileIds(entry: BorderEntry, data: BorderData): Set<string> {
  const owners = new Set([
    entry.id,
    onwardProof(entry, data.bookings)?.id,
    ...stayProof(entry, data.bookings).stays.map((b) => b.id),
    ...identityDocs(entry.country, data.documents).map((d) => d.id),
    ...insuranceDocs(entry.country, data.documents).map((d) => d.id),
  ]);
  return new Set([...data.attachments, ...data.documentFiles].filter((a) => owners.has(a.ownerId)).map((a) => a.id));
}
