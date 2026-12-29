import { describe, expect, it } from 'vitest';
import { cleanText } from '../src/lib/ai/ground';
import { chat } from '../src/lib/ai/ollama';
import { askForBookings, askForDirections, askForTips, reviewBookings, reviewDirections, reviewTips, type Question } from '../src/lib/ai/tasks';
import { askForAudit, comparisons, reviewAudit, type Comparison } from '../src/lib/ai/audit';
import { askForMeaning, askForPhrase, readMeaning, readPhrase } from '../src/lib/ai/phrase';
import * as samples from './samples';
import type { BorderEntry } from '../src/db/schema';
import { aiTrip, booking, doc, entry, place } from './fixtures';

/**
 * Reads the sample messages with a real model:
 *   npm run test:ai              uses qwen3:8b
 *   AI_MODEL=llama3 npm run test:ai
 */
const model = process.env.AI_MODEL;
const base = process.env.AI_URL ?? 'http://127.0.0.1:11434';
Object.assign(globalThis, { location: { protocol: 'http:' } });

const ask = async (q: Question) => {
  const started = Date.now();
  const answer = await chat(base, { ...q, model: model!, keepAlive: '5m', signal: new AbortController().signal });
  return { answer, seconds: ((Date.now() - started) / 1000).toFixed(1) };
};
const show = (name: string, seconds: string, value: unknown) => console.log(`\n=== ${name} (${seconds} s)\n${JSON.stringify(value, null, 1)}`);

const hotel = booking('stay', '2027-05-01T15:00 Europe/Budapest', '2027-05-04T11:00 Europe/Budapest', { from: { ...place('Hotel Sample Budapest', 'HU'), address: 'Minta utca 12, 1052 Budapest' }, to: null });
const train = (country: string, title: string) => booking('train', '2027-05-04T09:40 Europe/Budapest', null, { title, from: place('Budapest', 'HU'), to: place('X', country) });
const conference = (city: string) => `Invitation letter: speaker at the Sample Medical Conference, 2 to 3 May, ${city}`;
const sheet = (extra: Partial<BorderEntry>, insured = 'Alex Sample', leaving = train('AT', 'Budapest-Keleti to Wien Hbf')) => comparisons(
  entry('HU', '2027-05-01', '2027-05-04', { nextDestination: 'Austria', supportNote: 'Bank statement from April', ...extra }),
  { bookings: [hotel, leaving], documents: [doc('passport', { holder: 'Alex Sample' }), doc('insurance', { holder: insured })], attachments: [], documentFiles: [] },
);
/** The number is how many points a careful person would raise. */
const sheets: [string, number, Comparison[]][] = [
  ['nothing wrong', 0, sheet({})],
  ['nothing wrong, conference', 0, sheet({ purpose: 'Business', purposeNote: 'Speaking at a conference', supportNote: conference('Budapest') })],
  ['nothing wrong, visiting', 0, sheet({ purpose: 'Visiting family or friends', supportNote: 'Host: my cousin Jo Sample in Budapest. Return ticket and bank statement in Files.' })],
  ['nothing wrong, next city', 0, sheet({ nextDestination: 'Vienna' })],
  ['nothing wrong, funds', 0, sheet({ supportNote: '1,500 EUR on a debit card, two credit cards, salary slips for March and April' })],
  ['names differ', 1, sheet({}, 'Sam Example')],
  ['conference as a tourist, in another city', 2, sheet({ supportNote: conference('Szeged') })],
  ['next stop differs', 1, sheet({}, undefined, train('CZ', 'Budapest to Prague'))],
  ['study as a tourist', 1, sheet({ purposeNote: 'Two-week language course', supportNote: 'Enrolment letter from Sample Language School, Budapest' })],
];

describe.skipIf(!model)('with a real model', { timeout: 300_000 }, () => {
  for (const name of ['flights', 'hotel', 'germanTrain', 'usBus', 'printout', 'hungarian', 'japanese', 'noYear', 'trick', 'nothing'] as const) {
    it(name, async () => {
      const source = cleanText(samples[name]);
      const { answer, seconds } = await ask(askForBookings(source, aiTrip));
      if (process.env.AI_RAW) console.log(answer);
      const found = reviewBookings(answer, source, aiTrip);
      show(name, seconds, found.map(({ type, values: v, doubts, dropped }) => ({
        type, ...Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'string' && x)),
        from: Object.values(v.from).filter(Boolean).join(' | '), to: Object.values(v.to).filter(Boolean).join(' | '),
        start: `${v.start.local} ${v.start.tz}`, end: `${v.end.local} ${v.end.tz}`, changeBy: v.changeDeadline.local, doubts, dropped: dropped.map((d) => `${d.label}=${d.value}`),
      })));
      expect(found.length > 0).toBe(name !== 'nothing');
    });
  }
  it.each(sheets)('border check: %s', async (name, expected, asked) => {
    if (asked.length === 0) return expect(expected).toBe(0);
    const { answer, seconds } = await ask(askForAudit(asked));
    if (process.env.AI_RAW) console.log(answer);
    const points = reviewAudit(answer, asked);
    show(`border check: ${name}`, seconds, points.map((p) => `${p.point} ${p.suggestion}`));
    expect(points).toHaveLength(expected);
  });
  it.each([['hu', 'Please take me to the back entrance on Minta utca 12. I have two large suitcases.'], ['de', 'Please hurry, my train leaves at 14:05.'], ['ja', 'Please stop at an ATM on the way.'], ['th', 'I am allergic to smoke. Please do not smoke in the car.']])('sentence in %s', async (lang, message) => {
    const { answer, seconds } = await ask(askForPhrase(message, lang));
    const sentence = readPhrase(answer, message);
    const back = await ask(askForMeaning(sentence, lang));
    show(`sentence in ${lang}`, `${seconds} + ${back.seconds}`, { message, sentence, meaning: readMeaning(back.answer) });
  });
  it('directions', async () => {
    const source = cleanText(samples.directions);
    const { answer, seconds } = await ask(askForDirections(source));
    show('directions', seconds, reviewDirections(answer, source, aiTrip));
  });
  it('tips', async () => {
    const source = cleanText(samples.tips);
    const { answer, seconds } = await ask(askForTips(source));
    show('tips', seconds, reviewTips(answer, source));
  });
});
