import { addDays, daysBetween } from '../time';

/**
 * A model can make things up. Everything here answers one question: is this
 * value really in the text that was pasted? What cannot be found is left out.
 *
 * All of it expects text that has been through cleanText.
 */

/** Tracking links make up most of a booking email and hold nothing useful. */
export function cleanText(pasted: string): string {
  return pasted
    .normalize('NFKC')
    .replace(/<?\bhttps?:\/\/[^\s<>)\]]+>?/gi, ' ')
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u034f]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/^[>\s|]+$/gm, '')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
const words = (s: string): string[] => plain(s).match(/[\p{L}\p{N}]+/gu) ?? [];
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The value as it stands in the text, or null. Spacing, case and punctuation may differ. */
export function findIn(source: string, value: string): string | null {
  const parts = value.normalize('NFKC').match(/[\p{L}\p{N}]+/gu);
  if (!parts) return null;
  // "7" must not be found inside "17", but it stands in "7号車", and "東京" has no spaces around it.
  const spaced = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{N}]';
  const letter = new RegExp(spaced, 'u');
  const before = letter.test(parts[0]![0]!) ? `(?<!${spaced})` : '';
  const after = letter.test(parts.at(-1)!.at(-1)!) ? `(?!${spaced})` : '';
  const match = new RegExp(`${before}${parts.map(escape).join('[^\\p{L}\\p{N}]{0,4}')}${after}`, 'iu').exec(source);
  if (match) return match[0];
  // Airline printouts join two airport codes: "MUCBUD".
  if (/^[A-Z]{3}$/.test(value) && new RegExp(`(?<![A-Z])(?:${value}[A-Z]{3}|[A-Z]{3}${value})(?![A-Z])`).test(source)) return value;
  // "LH 1340" and "LH1340", or "Zurich" and "Zürich".
  const squashed = words(value).join('');
  return squashed.length >= 4 && words(source).join('').includes(squashed) ? value : null;
}

export const numbersIn = (s: string): string[] => plain(s).match(/\d+/g) ?? [];

/** For whole sentences: every number, and nearly every word, comes from the text. */
export function isFromText(source: string, sentence: string): boolean {
  const known = new Set(words(source));
  const numbers = new Set(numbersIn(source));
  if (!numbersIn(sentence).every((n) => numbers.has(n))) return false;
  const used = words(sentence).filter((w) => w.length > 3);
  if (used.length === 0) return findIn(source, sentence) !== null;
  const whole = words(source).join('');
  return used.filter((w) => known.has(w) || (w.length > 5 && whole.includes(w))).length / used.length >= 0.75;
}

// --- Dates ---------------------------------------------------------------

export type DateMention = { text: string; y: number | null; m: number; d: number; /** 05/06 read the other way round. */ swapped?: boolean };

const LANGUAGES = ['en', 'de', 'fr', 'es', 'it', 'pt', 'nl', 'hu', 'cs', 'sk', 'pl', 'sl', 'hr', 'ro', 'sv', 'da', 'nb', 'fi', 'tr', 'el', 'ru', 'uk', 'bg', 'sr', 'id', 'vi'];

/** Month names in many languages, from the browser's own data. */
const monthNames: Map<string, Set<number>> = (() => {
  const names = new Map<string, Set<number>>();
  const add = (key: string, m: number) => names.set(key, (names.get(key) ?? new Set()).add(m));
  for (const language of LANGUAGES) {
    for (const month of ['long', 'short'] as const) {
      const alone = new Intl.DateTimeFormat(language, { month, timeZone: 'UTC' });
      // "mai" on its own, but "maja" next to a day.
      const inDate = new Intl.DateTimeFormat(language, { day: 'numeric', month, timeZone: 'UTC' });
      for (let m = 0; m < 12; m += 1) {
        const date = new Date(Date.UTC(2024, m, 15));
        const forms = [alone.format(date), inDate.formatToParts(date).find((p) => p.type === 'month')?.value ?? ''];
        for (const form of forms) {
          const key = plain(form).replace(/\.$/, '');
          // "Listopad" is October in Croatian and November in Polish, so both count.
          if (/^\p{L}{3,}$/u.test(key)) add(key, m + 1);
        }
      }
    }
  }
  add('sept', 9);
  return names;
})();

const isRealDay = (m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= 31;
const fullYear = (y: string | undefined) => (y === undefined ? null : y.length === 2 ? 2000 + Number(y) : Number(y));

/** Every date in the text, in the ways tickets write them. */
export function datesIn(source: string): DateMention[] {
  const found: DateMention[] = [];
  const add = (text: string, y: number | null, m: number, d: number, swapped = false) => {
    if (isRealDay(m, d) && (y === null || (y >= 2000 && y < 2100))) found.push({ text: text.replace(/[\s,]+$/, ''), y, m, d, ...(swapped && { swapped }) });
  };
  for (const [all, y, m, d] of source.matchAll(/(?<!\d)(\d{4})\s?[-/.年]\s?(\d{1,2})\s?[-/.月]\s?(\d{1,2})(?!\d)/g)) add(all, Number(y), Number(m), Number(d));
  for (const [all, m, d] of source.matchAll(/(?<!\d|年\s?)(\d{1,2})月\s?(\d{1,2})日/g)) add(all, null, Number(m), Number(d));
  // 04.05.2027 is day first everywhere. 04/05/2027 depends on the country, unless another date in the text settles it.
  const numeric = [...source.matchAll(/(?<![\d.:/-])(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})(?![\d:])/g)];
  const open = numeric.filter(([, , sign]) => sign !== '.');
  const dayFirst = open.some(([, a]) => Number(a) > 12);
  const monthFirst = open.some(([, , , b]) => Number(b) > 12);
  for (const [all, first, sign, second, y] of numeric) {
    const [a, b] = [Number(first), Number(second)];
    if (sign === '.' || (dayFirst && !monthFirst)) add(all, fullYear(y), b, a);
    else if (monthFirst && !dayFirst) add(all, fullYear(y), a, b);
    else {
      const either = a !== b && a <= 12 && b <= 12;
      add(all, fullYear(y), b, a, either);
      if (either) add(all, fullYear(y), a, b, true);
    }
  }
  // "14.05." in German mail is always day first.
  for (const [all, d, m] of source.matchAll(/(?<![\d.:])(\d{1,2})\.\s?(\d{1,2})\.(?!\s?\d)/g)) add(all, null, Number(m), Number(d));
  const months = (name: string) => monthNames.get(plain(name)) ?? [];
  for (const [all, d, name, y] of source.matchAll(/(?<![\d:])(\d{1,2})(?:st|nd|rd|th|er|º)?\.?\s?(?:(?:de|of|di)\s)?(\p{L}{3,})\.?,?(?:\s(?:de\s)?|-|')?(\d{4}|(?<=[a-z'-])\d{2}(?![\d:]))?/giu)) {
    for (const m of months(name!)) add(all, fullYear(y), m, Number(d));
  }
  for (const [all, y, name, d] of source.matchAll(/(?<!\d)(\d{4})\.?\s(\p{L}{3,})\.?\s(\d{1,2})(?!\d)/gu)) {
    for (const m of months(name!)) add(all, Number(y), m, Number(d));
  }
  for (const [all, name, d, y] of source.matchAll(/(\p{L}{3,})\.?\s(\d{1,2})(?:st|nd|rd|th)?(?![\d:])(?:,?\s(\d{4}))?(?!\d|:)/giu)) {
    for (const m of months(name!)) add(all, fullYear(y), m, Number(d));
  }
  return found;
}

export type DateCheck = { date: string; text: string; /** Worth a second look. */ doubt?: string } | null;

const iso = (y: number, m: number, d: number): string | null => {
  const date = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const real = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(real.getTime()) || real.getUTCDate() !== d ? null : date;
};

export type Span = { startDate: string; endDate: string };
/** Days between a date and the trip. 0 when it is inside. */
const distance = (date: string, trip: Span) => (date < trip.startDate ? daysBetween(date, trip.startDate) : date > trip.endDate ? daysBetween(trip.endDate, date) : 0);
const nearest = (dates: string[], trip: Span) => dates.reduce((a, b) => (distance(b, trip) < distance(a, trip) ? b : a));

/** Accepts a date only if the text has it. A missing year, or 05/06, is settled by the trip's own dates and pointed out. */
export function checkDate(claimed: string, mentions: DateMention[], trip: Span, say: (date: string) => string): DateCheck {
  const [y, m, d] = claimed.split('-').map(Number) as [number, number, number];
  if (!isRealDay(m, d)) return null;
  const same = mentions.filter((x) => x.m === m && x.d === d && (x.y === null || x.y === y));
  // 30 February.
  if (same.some((x) => x.y === y) && !iso(y, m, d)) return null;
  const exact = same.find((x) => x.y === y && !x.swapped);
  if (exact) return { date: claimed, text: exact.text };
  const swapped = same.find((x) => x.swapped);
  if (swapped) {
    const other = iso(y, d, m);
    const options = [claimed, ...(other ? [other] : [])];
    const date = nearest(options, trip);
    return { date, text: swapped.text, doubt: other ? `“${swapped.text}” can mean ${say(claimed)} or ${say(other)}. Check which one is right.` : undefined };
  }
  const noYear = same[0] ?? mentions.find((x) => x.m === m && x.d === d && x.y === null);
  if (!noYear) return null;
  const year = Number(trip.startDate.slice(0, 4));
  const options = [year - 1, year, year + 1].flatMap((candidate) => iso(candidate, m, d) ?? []);
  if (options.length === 0) return null;
  const date = nearest(options, trip);
  return { date, text: noYear.text, doubt: `The text gives no year. ${date.slice(0, 4)} is used because of your trip dates.` };
}

/** "3 nights" or "+1 day" give the second date without writing it. */
export function isWorkedOut(source: string, start: string, end: string): boolean {
  const days = daysBetween(start, end);
  if (days < 1 || end !== addDays(start, days)) return false;
  const text = plain(source);
  if (new RegExp(`(?<!\\d)${days}\\s?-?(?:night|nacht|nuit|noche|notte|notti|noite|ej|noc|泊)`, 'u').test(text)) return true;
  return days === 1 && /\+\s?1\b|next day|following day|nachster tag|am nachsten tag|lendemain|dia siguiente|giorno successivo|kovetkezo nap|翌日/.test(text);
}

// --- Times ---------------------------------------------------------------

/** Minutes after midnight for every time in the text. */
export function timesIn(source: string): Map<string, string> {
  const found = new Map<string, string>();
  const add = (h: number, m: number, as: string) => {
    if (h > 24 || m > 59) return;
    const key = `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    if (!found.has(key)) found.set(key, as);
  };
  for (const [all, h, m, half] of source.matchAll(/(?<![\d:.,])(\d{1,2})(?:\s?[:.hH]\s?([0-5]\d))?(?::[0-5]\d)?\s?([ap])\.?\s?m\b\.?/gi)) {
    const hour = Number(h) % 12;
    if (Number(h) <= 12) add(half!.toLowerCase() === 'p' ? hour + 12 : hour, Number(m ?? 0), all);
  }
  for (const [all, h, m] of source.matchAll(/(?<![\d:.,])([01]?\d|2[0-4])\s?[:hH]\s?([0-5]\d)(?!\d|\s?[ap]\.?\s?m\b)/gi)) add(Number(h), Number(m), all);
  // "14.30", which could also be a price or a date.
  for (const [all, h, m] of source.matchAll(/(?<![\d:.,€$£])([01]?\d|2[0-3])\.([0-5]\d)(?![\d.,]|\s?[ap]\.?\s?m\b|\s?(?:€|eur|usd|gbp|chf|huf|kg|km))/gi)) add(Number(h), Number(m), all);
  for (const [all, h] of source.matchAll(/(?<![\d:.,])([01]?\d|2[0-4])\s?(?:uhr|h|時|o'clock)(?!\s?\d|\p{L})/giu)) add(Number(h), 0, all);
  for (const [all, h, m] of source.matchAll(/(\d{1,2})時\s?(\d{1,2})分/g)) add(Number(h), Number(m), all);
  // Airline printouts write 0940. Years look the same, so they do not count.
  for (const [all, h, m] of source.matchAll(/(?<![\d:.,+-])([01]\d|2[0-3])([0-5]\d)(?![\d:.,-])/g)) if (!/^(19|20)/.test(all)) add(Number(h), Number(m), all);
  if (/\bnoon\b/i.test(source)) add(12, 0, 'noon');
  if (/\bmidnight\b/i.test(source)) add(0, 0, 'midnight');
  return found;
}

// --- Marking the source ----------------------------------------------------

export type Piece = { text: string; found: boolean };

/** Splits the text so that everything that was used can be highlighted. */
export function markFound(source: string, values: string[]): Piece[] {
  const ranges: [number, number][] = [];
  const lower = source.toLowerCase();
  if (lower.length !== source.length) return [{ text: source, found: false }];
  for (const value of values) {
    const needle = value.toLowerCase();
    if (needle.length < 1) continue;
    for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, at + needle.length)) {
      const inWord = (i: number) => /[\p{L}\p{N}]/u.test(source[i] ?? '');
      const cut = needle.length < 4 && (inWord(at - 1) || inWord(at + needle.length));
      if (!cut) ranges.push([at, at + needle.length]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const pieces: Piece[] = [];
  let end = 0;
  for (const [from, to] of ranges) {
    if (to <= end) continue;
    const last = pieces.at(-1);
    // "Terminal 2" and "Terminal 2B" become one mark.
    if (from < end && last?.found) last.text += source.slice(end, to);
    else {
      if (from > end) pieces.push({ text: source.slice(end, from), found: false });
      pieces.push({ text: source.slice(from, to), found: true });
    }
    end = to;
  }
  if (end < source.length) pieces.push({ text: source.slice(end), found: false });
  return pieces;
}
