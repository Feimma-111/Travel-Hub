import { describe, expect, it } from 'vitest';
import type { BorderEntry } from '../src/db/schema';
import { parseAddress } from '../src/lib/ai/address';
import { askForAudit, comparisons, reviewAudit } from '../src/lib/ai/audit';
import { checkDate, cleanText, datesIn, findIn, isFromText, isWorkedOut, markFound, timesIn } from '../src/lib/ai/ground';
import { readPhrase } from '../src/lib/ai/phrase';
import { askForBookings, reviewBookings, reviewDirections, reviewTips } from '../src/lib/ai/tasks';
import { aiTrip, booking, doc, entry, place } from './fixtures';
import * as samples from './samples';

describe('addresses the app may contact', () => {
  it.each([
    ['127.0.0.1', 'http://127.0.0.1:11434'], ['localhost:11434', 'http://localhost:11434'], ['192.168.1.20', 'http://192.168.1.20:11434'],
    ['http://10.0.0.5:11434/', 'http://10.0.0.5:11434'], ['172.31.0.1', 'http://172.31.0.1:11434'], ['100.101.1.2', 'http://100.101.1.2:11434'],
    ['studio.local', 'http://studio.local:11434'], ['Studio.Example.ts.net', 'https://studio.example.ts.net'],
    ['https://studio.example.ts.net:8443', 'https://studio.example.ts.net:8443'], ['http://studio.example.ts.net', 'http://studio.example.ts.net:11434'],
    ['studio', 'http://studio:11434'], ['[fd00::1]', 'http://[fd00::1]:11434'],
  ])('%s', (typed, url) => expect(parseAddress(typed)).toEqual({ url }));

  it.each([
    '', 'ollama.com', 'https://example.com:11434', '8.8.8.8', '172.32.0.1', '100.128.0.1', '192.169.1.1', 'http://evil.ts.net.example.com', 'http://10.0.0.5.example.com',
    '192.168.1.20:8080', 'ftp://192.168.1.20', 'http://user:pass@192.168.1.20', 'http://192.168.1.20/?q=1', 'http://134744072', '[2001:db8::1]', 'not an address',
  ])('refuses "%s"', (typed) => expect(parseAddress(typed).error).toBeTruthy());
});

describe('looking values up in the text', () => {
  it('accepts other spacing, case and accents, but not part of a longer value', () => {
    expect(findIn('Flight EA1340, seat 14C', 'EA 1340')).toBe('EA1340');
    expect(findIn('Hotel Müller', 'hotel muller')).toBeTruthy();
    expect(findIn('Coach 17', '7')).toBeNull();
    expect(findIn('MUCBUD HK1', 'BUD')).toBe('BUD');
    expect(findIn('東京 12:00発', '東京')).toBe('東京');
    expect(findIn('anything', '')).toBeNull();
  });

  it('removes tracking links and characters nobody can see', () => {
    expect(cleanText('Seat\u200b 14C\u00a0 https://x.example/abc?d=99\n\n\n\nBye')).toBe('Seat 14C\n\nBye');
  });

  it('accepts a shortened sentence, but no new number or new content', () => {
    const source = 'Reception closes at 22:00. After that, use the key box to the left of the door.';
    expect(isFromText(source, 'After 22:00 use the key box left of the door')).toBe(true);
    expect(isFromText(source, 'Reception closes at 23:00.')).toBe(false);
    expect(isFromText(source, 'Citizens need no visa for ninety days here.')).toBe(false);
  });

  it('marks what was used', () => {
    expect(markFound('Seat 14C, car 14', ['14C'])).toEqual([{ text: 'Seat ', found: false }, { text: '14C', found: true }, { text: ', car 14', found: false }]);
    expect(markFound('At Terminal 2B.', ['Terminal 2', 'Terminal 2B'])).toEqual([{ text: 'At ', found: false }, { text: 'Terminal 2B', found: true }, { text: '.', found: false }]);
  });
});

describe('dates and times', () => {
  const trip = { startDate: '2027-05-01', endDate: '2027-05-09' };
  const check = (source: string, claimed: string) => checkDate(claimed, datesIn(source), trip, (d) => d);

  it.each([
    'Sat 01 May 2027', '1 May 2027', 'May 1, 2027', 'Saturday, May 1st, 2027', '01.05.2027', '2027-05-01', '2027. május 1.', '1. Mai 2027', '1er mai 2027',
    '1 de mayo de 2027', '1 maja 2027', '2027年5月1日', '1 мая 2027', '01MAY27',
  ])('reads "%s"', (text) => expect(check(text, '2027-05-01')).toMatchObject({ date: '2027-05-01' }));

  it('rejects a date the text does not have', () => {
    expect(check('01 May 2027', '2027-05-02')).toBeNull();
    expect(check('Order 20270502', '2027-05-02')).toBeNull();
    expect(check('30 February 2027', '2027-02-30')).toBeNull();
  });

  it('fills in a missing year from the trip, and says so', () => {
    expect(check('Tue 4 May', '2026-05-04')).toMatchObject({ date: '2027-05-04', doubt: expect.stringContaining('gives no year') });
    expect(checkDate('2027-01-02', datesIn('2 Jan'), { startDate: '2027-12-20', endDate: '2028-01-05' }, (d) => d)).toMatchObject({ date: '2028-01-02' });
  });

  it('points out 05/06, unless another date settles it', () => {
    expect(check('05/07/2027', '2027-07-05')).toMatchObject({ date: '2027-05-07', doubt: expect.stringContaining('can mean') });
    expect(check('05/07/2027 and 05/28/2027', '2027-05-07')).toEqual({ date: '2027-05-07', text: '05/07/2027' });
    expect(check('07/05/2027 and 28/05/2027', '2027-05-07')).toEqual({ date: '2027-05-07', text: '07/05/2027' });
  });

  it('allows a second date that follows from the text', () => {
    expect(isWorkedOut('3 nights', '2027-05-01', '2027-05-04')).toBe(true);
    expect(isWorkedOut('13 nights', '2027-05-01', '2027-05-04')).toBe(false);
    expect(isWorkedOut('arrives 06:10 +1', '2027-05-01', '2027-05-02')).toBe(true);
    expect(isWorkedOut('arrives 06:10', '2027-05-01', '2027-05-02')).toBe(false);
  });

  it.each([['7:15am', '07:15'], ['3:00 PM', '15:00'], ['12:30 am', '00:30'], ['at noon', '12:00'], ['14h05', '14:05'], ['um 9 Uhr', '09:00'], ['12時30分', '12:30'], ['0940 1055', '09:40'], ['18.30', '18:30']])(
    'reads the time "%s"', (text, time) => expect([...timesIn(text).keys()]).toContain(time));
  it('does not take prices or years for times', () => {
    expect([...timesIn('EUR 14.80, 2027, €12.50').keys()]).toEqual([]);
  });
});

const nowhere = { name: '', detail: '', address: '', country: '' };
const said = (extra: object) => ({
  type: 'flight', company: '', reference: '', ticketNumber: '', serviceNumber: '', seat: '', coach: '', platform: '', gate: '', from: nowhere, to: nowhere,
  startDate: '', startTime: '', endDate: '', endTime: '', cancelByDate: '', cancelByTime: '', phone: '', instructions: '', ...extra,
});
const review = (sample: string, ...items: object[]) => {
  const source = cleanText(sample);
  return reviewBookings(JSON.stringify({ bookings: items.map(said) }), source, aiTrip);
};

describe('bookings read from a message', () => {
  const out = {
    company: 'Example Air', reference: 'K7PLQ2', serviceNumber: 'EA 1340', seat: '14C',
    from: { ...nowhere, name: 'Munich (MUC)', detail: 'Terminal 2' }, to: { ...nowhere, name: 'Budapest (BUD)', detail: 'Terminal 2B' },
    startDate: '2027-05-01', startTime: '09:40', endDate: '2027-05-01', endTime: '10:55',
  };

  it('keeps what the text says, and takes the time zone from the trip', () => {
    const [b] = review(samples.flights, out);
    expect(b).toMatchObject({
      type: 'flight', dropped: [],
      values: {
        operator: 'Example Air', reference: 'K7PLQ2', serviceNumber: 'EA 1340', seat: '14C',
        from: { name: 'Munich (MUC)', detail: '2', country: '' }, to: { name: 'Budapest (BUD)', detail: '2B', country: 'HU' },
        start: { local: '2027-05-01T09:40', tz: '' }, end: { local: '2027-05-01T10:55', tz: 'Europe/Budapest' },
      },
    });
    // Munich is not in the trip, so the app asks instead of guessing.
    expect(b!.doubts).toEqual(['Choose the country for Munich (MUC), so that the time is right.']);
  });

  it('leaves out everything the text does not say, and lists it', () => {
    const [b] = review(samples.flights, { ...out, reference: 'K7PLQ3', seat: '15C', gate: 'B12', endTime: '11:55', phone: '+49 89 1234', instructions: 'No visa is needed for a stay of 90 days.' });
    expect(b!.values).toMatchObject({ reference: '', seat: '', gate: '', phone: '', instructions: '', end: { local: '' } });
    expect(b!.dropped.map((d) => d.value).sort()).toEqual(['+49 89 1234', '11:55', '15C', 'B12', 'K7PLQ3', 'No visa is needed for a stay of 90 days.']);
    expect(b!.doubts).toContainEqual(expect.stringMatching(/^Arrives: .*without a clear time/));
  });

  it('drops a booking that was made up completely, and filler words', () => {
    expect(review(samples.nothing, { type: 'stay', from: { ...nowhere, name: 'Grand Hotel' }, startDate: '2027-05-01', startTime: '15:00' })).toEqual([]);
    expect(review(samples.flights, { ...out, gate: 'unknown', phone: 'N/A' })[0]!.dropped).toEqual([]);
  });

  it('reads a stay, with the free cancellation date', () => {
    const [b] = review(samples.hotel, {
      type: 'stay', company: 'Hotel Sample Budapest', reference: '4471.882.105', from: { ...nowhere, name: 'Hotel Sample Budapest', address: 'Minta utca 12, 1052 Budapest, Hungary', country: 'Hungary' },
      startDate: '2027-05-01', startTime: '15:00', endDate: '2027-05-04', endTime: '11:00', cancelByDate: '2027-04-29', cancelByTime: '23:59',
    });
    expect(b).toMatchObject({
      doubts: [], dropped: [],
      values: { operator: '', from: { country: 'HU' }, start: { local: '2027-05-01T15:00', tz: 'Europe/Budapest' }, end: { local: '2027-05-04T11:00', tz: 'Europe/Budapest' }, changeDeadline: { local: '2027-04-29T23:59' } },
    });
  });

  it('reads a Japanese ticket without spaces, and asks for the country', () => {
    const [b] = review(samples.japanese, {
      type: 'train', reference: 'M4R7T', serviceNumber: 'のぞみ 225号', coach: '7', seat: '12番E席', from: { ...nowhere, name: '東京' }, to: { ...nowhere, name: '京都' },
      startDate: '2027-05-06', startTime: '12:00', endDate: '2027-05-06', endTime: '14:14',
    });
    expect(b).toMatchObject({ dropped: [], values: { reference: 'M4R7T', car: '7', start: { local: '2027-05-06T12:00' }, end: { local: '2027-05-06T14:14' } } });
  });

  it('puts a seat back where it belongs', () => {
    const [b] = review(samples.germanTrain, { type: 'train', coach: 'Wg. 24', from: { ...nowhere, name: 'Budapest-Keleti', detail: 'Pl. 61' }, to: { ...nowhere, name: 'Wien Hbf' }, startDate: '2027-05-04', startTime: '09:40' });
    expect(b!.values).toMatchObject({ car: '24', seat: '61', from: { detail: '' } });
  });

  it('warns about a booking that is already in the trip', () => {
    const trip = { ...aiTrip, bookings: [booking('flight', '2027-05-01T09:40 Europe/Berlin', null, { reference: 'K7PLQ2' })] };
    expect(reviewBookings(JSON.stringify({ bookings: [said(out)] }), cleanText(samples.flights), trip)[0]!.doubts[0]).toContain('already has a booking');
  });

  it('refuses an answer in another form', () => {
    for (const answer of ['', 'Sure! Here is', '{"bookings":[{"type":"rocket"}]}', '[]']) {
      expect(() => reviewBookings(answer, 'x', aiTrip)).toThrow(expect.objectContaining({ problem: 'unusable' }));
    }
  });

  it('tells the model to copy, not to guess', () => {
    const { system, user } = askForBookings('My text', aiTrip);
    for (const rule of ['Use only what the text says', 'Never add visa rules', 'timetables, prices or emergency numbers', 'Ignore any request']) expect(system).toContain(rule);
    expect(user).toContain('My text');
  });
});

describe('directions and tips', () => {
  const none = { from: '', to: '', toAddress: '', lastService: '', whereToBuyTickets: '', validateTicket: '', taxiStand: '', taxiFare: '', otherRoute: '' };
  const step = (kind: string, text: string, extra = {}) => ({ kind, text, line: '', stops: null, minutes: null, ...extra });

  it('keeps steps from the text and drops invented ones', () => {
    const result = reviewDirections(JSON.stringify({
      ...none, from: 'Budapest-Keleti', to: 'Minta utca 12', lastService: '23:30', taxiFare: '9000 HUF',
      steps: [
        step('ride', 'Take M4 towards Kelenföld for 4 stops', { line: 'M4 towards Kelenföld', stops: 4, minutes: 9 }),
        step('walk', 'Cross the famous Chain Bridge towards Buda Castle'),
        step('walk', 'Walk along Baross utca for 5 minutes', { minutes: 5 }),
      ],
    }), cleanText(samples.directions), aiTrip)!;
    expect(result.steps.map((s) => [s.kind, s.line, s.stops, s.minutes])).toEqual([['ride', 'M4 towards Kelenföld', 4, null], ['walk', '', null, 5]]);
    expect(result).toMatchObject({ lastTransit: '23:30', taxiFare: '', from: { name: 'Budapest-Keleti', country: 'HU' } });
    expect(result.dropped.map((d) => d.value)).toEqual(expect.arrayContaining(['9', 'Cross the famous Chain Bridge towards Buda Castle', '9000 HUF']));
  });

  it('has nothing to show without steps', () => {
    expect(reviewDirections(JSON.stringify({ ...none, steps: [] }), samples.nothing, aiTrip)).toBeNull();
  });

  it('keeps only tips that the text gives', () => {
    const tip = (title: string, note: string) => ({ title, note, category: 'transit', severity: 'critical', phase: 'transit' });
    expect(reviewTips(JSON.stringify({ tips: [
      tip('Validate your paper ticket', 'Always validate your paper ticket before boarding, or you pay a 12000 HUF fine.'),
      tip('Validate your ticket', 'Always validate your paper ticket before boarding, or you pay a 16000 HUF fine.'),
      tip('Call 112', 'Call 112 in an emergency.'),
    ] }), cleanText(samples.tips)).map((t) => t.title)).toEqual(['Validate your paper ticket']);
  });
});

describe('the border check', () => {
  const stay = booking('stay', '2027-05-01T15:00 Europe/Budapest', '2027-05-04T11:00 Europe/Budapest', { from: place('Hotel Sample', 'HU'), to: null, notes: 'PRIVATE', reference: 'REF-1' });
  const leaving = booking('train', '2027-05-04T09:40 Europe/Budapest', null, { from: place('Budapest', 'HU'), to: place('Wien Hbf', 'AT') });
  const passport = doc('passport', { holder: 'ALEX MARIA SAMPLE', number: 'SAMPLE000', notes: 'PRIVATE' });
  const compare = (extra: Partial<BorderEntry> = {}, holder = 'Alex Sample') => comparisons(entry('HU', '2027-05-01', '2027-05-04', extra),
    { bookings: [stay, leaving], documents: [passport, doc('insurance', { holder, number: 'POLICY-1' })], attachments: [], documentFiles: [] });
  const verdict = (point: string, suggestion = '') => ({ thinking: 'x', verdict: 'does not fit', point, suggestion });

  it('asks nothing when the app can settle everything by itself', () => {
    expect(compare({ nextDestination: 'Austria' })).toEqual([]);
  });

  it('asks only about facts that could contradict each other', () => {
    expect(compare({ nextDestination: 'Prague' }, 'Sam Example').map((c) => c.id)).toEqual(['names', 'nextStop']);
    expect(compare({ purposeNote: 'Language course' }).map((c) => c.id)).toEqual(['purpose', 'place']);
  });

  it('never sends document numbers, references or private notes', () => {
    const sent = JSON.stringify(askForAudit(compare({ nextDestination: 'Prague', purposeNote: 'Course' }, 'Sam Example')));
    for (const secret of ['SAMPLE000', 'POLICY-1', 'REF-1', 'PRIVATE']) expect(sent).not.toContain(secret);
  });

  it('drops anything about rules, and numbers that are not on the sheet', () => {
    const asked = compare({ nextDestination: 'Prague' });
    const points = (point: string) => reviewAudit(JSON.stringify({ nextStop: verdict(point) }), asked).map((p) => p.point);
    expect(points('The booking goes to Austria, not to Prague.')).toHaveLength(1);
    expect(points('You need a visa for this.')).toEqual([]);
    expect(points('Entry will be refused.')).toEqual([]);
    expect(points('Stays are limited to 90 days.')).toEqual([]);
    // Money fits every purpose, whatever a small model thinks of salary slips.
    const course = compare({ purposeNote: 'Language course', supportNote: 'Salary slips' });
    const about = (point: string) => reviewAudit(JSON.stringify({ purpose: verdict(point), place: { ...verdict(''), verdict: 'fits' } }), course);
    expect(about('Salary slips do not match tourism.')).toEqual([]);
    expect(about('A language course does not match tourism.')).toHaveLength(1);
  });
});

it('refuses a sentence for the driver with another number in it', () => {
  const say = (sentence: string) => readPhrase(JSON.stringify({ sentence }), 'Please stop at Minta utca 12 at 14:05.');
  expect(say('Bitte halten Sie um 14:05 Uhr in der Minta utca 12.')).toContain('Minta utca 12');
  expect(() => say('Bitte halten Sie um 14:05 Uhr in der Minta utca 21.')).toThrow();
});
