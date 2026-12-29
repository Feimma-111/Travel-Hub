import type { Attachment, Booking, CountryInfo, Transfer } from '../db/schema';
import { documentLabel } from './border';
import { isLive, typeInfo } from './bookingTypes';
import type { TripData } from './hooks';
import { countryName } from './places';
import { datePart, formatDate, formatDay, formatRange, timePart, toMs, zoneCity, type ZonedTime } from './time';
import { minutesLabel } from './transfers';
import { bySeverity } from './watchouts';

/**
 * The emergency packet as plain data. The printed page and the text file are
 * both made from this, so they always say the same.
 */
export type PacketItem = {
  title: string;
  sub?: string;
  facts: [label: string, value: string][];
  /** Numbered lines. */
  steps?: string[];
  /** Left empty to fill in with a pen. */
  blanks?: string[];
};
export type PacketSection = { title: string; items: PacketItem[] };
export type Packet = { title: string; dates: string; travelers: string; sections: PacketSection[] };

/** Paper has no buttons, so the mark goes into the text. */
const DRAFT = 'AI Draft — Verify';

export type PacketOptions = { documentNumbers: boolean };

const when = (t: ZonedTime) => `${formatDay(datePart(t))}, ${timePart(t)} (${zoneCity(t.tz)} time)`;
/** "Budapest Airport (Terminal: 2B), Hungary" */
const where = (p: Booking['from'] | null, detail: string) =>
  (p ? [`${p.name}${p.detail && ` (${detail}: ${p.detail})`}`.trim(), p.address, countryName(p.country)].filter(Boolean).join(', ') : '');
const filled = (facts: [string, string][]) => facts.filter(([, value]) => value !== '');
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function tripCountries(data: Pick<TripData, 'legs' | 'borderEntries'>): string[] {
  return [...new Set([...data.legs, ...data.borderEntries].sort((a, b) => a.arriveDate.localeCompare(b.arriveDate)).map((x) => x.country))];
}

/** Private notes never go in: paper gets lost. */
export function buildPacket(data: TripData, info: CountryInfo[], options: PacketOptions): Packet {
  const { trip } = data;
  const live = data.bookings.filter(isLive).sort((a, b) => toMs(a.start) - toMs(b.start));
  const policies = data.documents.filter((d) => d.kind === 'insurance');
  const papers = data.documents.filter((d) => d.kind !== 'insurance');
  const number = (value: string) => (options.documentNumbers ? value : '');

  const emergency = tripCountries(data).map((code): PacketItem => {
    const c = info.find((i) => i.id === code);
    const known = filled([
      ['Emergency', c?.emergency ?? ''], ['Police', c?.police ?? ''], ['Ambulance', c?.ambulance ?? ''], ['Fire', c?.fire ?? ''],
      [c?.embassyName || 'Embassy or consulate', c?.embassyPhone ?? ''], ['Embassy address', c?.embassyAddress ?? ''],
    ]);
    return {
      title: countryName(code), facts: known,
      blanks: [...(c?.emergency || c?.police || c?.ambulance ? [] : ['Emergency number']), ...(c?.embassyPhone ? [] : ['Embassy phone'])],
    };
  });

  const plan = live.filter((b) => b.type !== 'stay').map((b): PacketItem => {
    const t = typeInfo[b.type];
    return {
      title: b.title, sub: [t.label, b.operator].filter(Boolean).join(', '),
      facts: filled([
        ['Reference', b.reference], [t.start, when(b.start)], [t.from, where(b.from, t.detail)],
        [t.end, b.end ? when(b.end) : ''], [t.to || 'To', where(b.to, t.detail)],
        ...t.fields.map(([key, label]): [string, string] => [label, b[key]]), ['Phone', b.phone], ['Instructions', b.instructions],
      ]),
    };
  });

  const stays = live.filter((b) => b.type === 'stay').map((b): PacketItem => ({
    title: b.from.name || b.title,
    facts: filled([
      ['Address', [b.from.address, countryName(b.from.country)].filter(Boolean).join(', ')], ['Phone', b.phone],
      ['Nights', b.end ? formatRange(datePart(b.start), datePart(b.end)) : formatDate(datePart(b.start))],
      ['Check-in from', timePart(b.start)], ['Check-out by', b.end ? timePart(b.end) : ''], ['Reference', b.reference], ['Instructions', b.instructions],
    ]),
  }));

  const sections: PacketSection[] = [
    { title: 'Emergency numbers', items: [
      ...emergency,
      ...policies.map((d): PacketItem => ({
        title: d.issuer || d.title || 'Travel insurance', sub: 'Travel insurance',
        facts: filled([
          ['24-hour help line', d.emergencyPhone], ['Policy number', d.number], ['Insured person', d.holder],
          ['Covers', d.validFrom && d.expires ? formatRange(d.validFrom, d.expires) : ''], ['Medical limit', d.medicalLimit], ['Repatriation', d.repatriation],
        ]),
        blanks: d.emergencyPhone ? [] : ['24-hour help line'],
      })),
    ] },
    { title: 'Fill in by hand', items: [{ title: 'About me', facts: [], blanks: ['Person to call at home', 'Health conditions and medicines'] }] },
    { title: 'Documents', items: papers.map((d): PacketItem => ({
      title: d.title || documentLabel[d.kind], sub: d.title ? documentLabel[d.kind] : undefined,
      facts: filled([
        ['Name', d.holder], ['Number', number(d.number)], ['Issued by', d.issuer],
        ['Expires', d.expires ? formatDate(d.expires) : ''], ['For', d.countries.map(countryName).join(', ')],
      ]),
    })) },
    { title: 'Where I am staying', items: stays },
    { title: 'Travel plan', items: plan },
    { title: 'Getting around', items: inTravelOrder(data).map(transferItem) },
    { title: 'Watch out for', items: data.watchOuts.filter((w) => w.severity !== 'info').sort(bySeverity).map((w): PacketItem => ({ title: w.aiDraft ? `${w.title} (${DRAFT})` : w.title, sub: w.note, facts: [] })) },
  ];

  return {
    title: trip.title,
    dates: formatRange(trip.startDate, trip.endDate),
    travelers: [...new Set(papers.map((d) => d.holder).filter(Boolean))].join(', '),
    sections: sections.filter((s) => s.items.length > 0),
  };
}

/** By the booking or stop each one belongs to. The rest go last. */
function inTravelOrder({ transfers, bookings, legs }: TripData): Transfer[] {
  const time = ({ anchor }: Transfer): number => {
    const booking = bookings.find((b) => b.id === anchor.id);
    // Getting to a train comes before it, getting away from it after.
    if (booking) return anchor.kind === 'before' ? toMs(booking.start) - 1 : toMs(booking.end ?? booking.start);
    const leg = legs.find((l) => l.id === anchor.id);
    return leg ? toMs({ local: `${leg.arriveDate}T00:00`, tz: leg.tz }) : Number.MAX_SAFE_INTEGER;
  };
  return [...transfers].sort((a, b) => time(a) - time(b));
}

function transferItem(t: Transfer): PacketItem {
  return {
    title: t.title,
    facts: filled([
      ['Last service', t.lastTransit], ['Buy tickets', t.tickets.buy], ['Validate', t.tickets.validation],
      ['For the driver', [t.driver.phrase, t.driver.name || t.to.name, t.driver.address || t.to.address].filter(Boolean).join(', ')],
      ['Also for the driver', t.driver.extra && [t.driver.extra, t.driver.extraMeaning && `(${t.driver.extraMeaning})`, t.driver.aiDraft && `(${DRAFT})`].filter(Boolean).join(' ')],
      ['Plan B', t.planB.route], ['Taxi stand', t.planB.taxiStand], ['Usual fare', t.planB.taxiFare], ['Ride app', t.planB.rideshare],
    ]),
    steps: t.steps.map((s) => {
      const extra = [s.line, s.stops ? count(s.stops, 'stop') : '', s.minutes === null ? '' : minutesLabel(s.minutes)].filter(Boolean).join(', ');
      return extra ? `${s.text} (${extra})` : s.text;
    }),
  };
}

/** Stops a name like "2 * 3" or "# 5" from turning into formatting. */
const md = (text: string) => text.replace(/[\\`*_[\]<>#|]/g, '\\$&').replace(/\s*\n\s*/g, ' / ');

export function packetMarkdown(packet: Packet, made: string): string {
  const out = [`# ${md(packet.title)}`, '', [packet.dates, packet.travelers && md(packet.travelers)].filter(Boolean).join('  \n'), '', `Made with Travel Hub on ${made}.`];
  for (const section of packet.sections) {
    out.push('', `## ${section.title}`);
    for (const item of section.items) {
      out.push('', `### ${md(item.title)}`, '');
      if (item.sub) out.push(md(item.sub), '');
      out.push(...item.facts.map(([label, value]) => `- **${md(label)}:** ${md(value)}`));
      out.push(...(item.blanks ?? []).map((label) => `- **${label}:** ____________________`));
      if (item.steps?.length) out.push('', ...item.steps.map((step, i) => `${i + 1}. ${md(step)}`));
    }
  }
  return `${out.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}

/** Which files can be printed as pictures. */
export function packetFiles(data: TripData, which: 'documents' | 'all'): Attachment[] {
  const unused = new Set(data.bookings.filter((b) => !isLive(b)).map((b) => b.id));
  const official = (a: Attachment) => a.ownerType === 'border' || ['visa', 'insurance', 'emergency'].includes(a.category);
  return [...data.documentFiles, ...data.attachments.filter((a) => !unused.has(a.ownerId) && (which === 'all' || official(a)))];
}

/** "Zürich & Köln" becomes "zurich-koln". */
export const fileSlug = (title: string): string =>
  title.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'trip';
