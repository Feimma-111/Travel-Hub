import { db } from '../../db/db';
import { saveBooking, saveBorderEntry, saveTransfer, saveTrip, saveWatchOut, updateSettings } from '../../db/repo';
import { bookingSchema, borderEntrySchema, legSchema, transferSchema, tripSchema, watchOutSchema, type Place } from '../../db/schema';
import { newId } from '../../lib/ids';
import { addDays, deviceTz, todayIn } from '../../lib/time';

/** Saved in one step, so it appears complete or not at all. */
export const loadSampleTrip = (): Promise<void> => db.transaction('rw', db.tables, saveSample);

/** Made-up bookings, dated from today, so the app can be tried straight away. */
async function saveSample(): Promise<void> {
  const today = todayIn(deviceTz());
  const day = (n: number) => addDays(today, n);
  const now = Date.now();
  const tripId = newId();
  const stamps = { createdAt: now, updatedAt: now };
  const place = (name: string, country: string, address = '', detail = ''): Place => ({ name, country, address, detail, coords: '' });
  const at = (n: number, time: string, tz: string) => ({ local: `${day(n)}T${time}`, tz });
  const [vienna, budapest, london] = ['Europe/Vienna', 'Europe/Budapest', 'Europe/London'];

  const trip = tripSchema.parse({ id: tripId, title: 'Sample: Vienna to London', startDate: today, endDate: day(6), ...stamps });
  const leg = (country: string, city: string, from: number, to: number, tz: string) =>
    legSchema.parse({ id: newId(), tripId, country, city, arriveDate: day(from), departDate: day(to), tz });
  await saveTrip(trip, [leg('AT', 'Vienna', 0, 1, vienna), leg('HU', 'Budapest', 1, 4, budapest), leg('GB', 'London', 4, 6, london)]);

  const base = { tripId, status: 'confirmed', end: null, to: null, changeDeadline: null, ...stamps };
  const bookings = [
    {
      type: 'train', title: 'Vienna Hbf to Budapest-Keleti', operator: 'Sample Rail', reference: 'SMPL01', serviceNumber: 'SR 63',
      start: at(1, '09:42', vienna), end: at(1, '12:19', budapest), platform: '7', car: '24', seat: '61',
      from: place('Vienna Hbf', 'AT', 'Am Hauptbahnhof 1, 1100 Wien', 'Main hall'), to: place('Budapest-Keleti', 'HU'),
    },
    {
      type: 'stay', title: 'Sample Hotel Budapest', reference: 'SMPL-O0I1', phone: '+36 1 000 0000',
      start: at(1, '15:00', budapest), end: at(4, '11:00', budapest), changeDeadline: at(0, '18:00', budapest),
      from: place('Sample Hotel Budapest', 'HU', 'Example utca 12, 1000 Budapest'), instructions: 'Reception closes at 22:00. Late key box on the left of the door.',
    },
    {
      type: 'ticket', title: 'Thermal baths entry', reference: 'SMPL77', start: at(2, '10:30', budapest), end: at(2, '13:00', budapest),
      from: place('Sample Baths', 'HU', 'Example tér 1, 1000 Budapest', 'South entrance'),
    },
    {
      type: 'shuttle', title: 'Shuttle to Budapest airport', operator: 'Sample Shuttle', reference: 'SMPL40',
      start: at(4, '11:30', budapest), end: at(4, '12:10', budapest),
      from: place('Sample Hotel Budapest', 'HU', '', 'Outside reception'), to: place('Budapest Airport', 'HU', '', '2B'),
    },
    {
      type: 'flight', title: 'Budapest to London', operator: 'Sample Air', reference: 'SMPL9Q', serviceNumber: 'SA 412',
      start: at(4, '13:35', budapest), end: at(4, '15:15', london), seat: '14C',
      from: place('Budapest Airport', 'HU', '', '2B'), to: place('London', 'GB', '', '3'),
    },
  ];
  const saved = bookings.map((b) => bookingSchema.parse({ ...base, id: newId(), ...b }));
  for (const b of saved) await saveBooking(b);
  const [train, hotel] = saved;

  const step = (kind: string, text: string, minutes: number, line = '', stops: number | null = null) => ({ id: newId(), kind, text, line, stops, minutes });
  const card = { tripId, leaveBy: null, tickets: {}, planB: {}, driver: {}, ...stamps };
  await saveTransfer(transferSchema.parse({
    ...card, id: newId(), title: 'Home to Vienna Hbf', anchor: { kind: 'before', id: train!.id }, bufferMinutes: 20,
    from: place('Home', 'AT'), to: train!.from,
    steps: [step('walk', 'Walk to the metro stop', 6), step('ride', 'Ride to Vienna Hbf', 11, 'Sample line 1, towards the south', 5), step('walk', 'Follow signs to the main hall', 5)],
  }));
  await saveTransfer(transferSchema.parse({
    ...card, id: newId(), title: 'Keleti station to the hotel', anchor: { kind: 'after', id: train!.id }, bufferMinutes: 5, lastTransit: '23:30',
    from: place('Budapest-Keleti', 'HU', '', 'South exit'), to: hotel!.from,
    steps: [step('walk', 'Leave by the south exit and go down to the metro', 4), step('ride', 'Get off at the fourth stop', 8, 'Sample line 4, towards the river', 4), step('walk', 'Turn left out of the station. The hotel is on the corner', 5)],
    tickets: { buy: 'Machine at the top of the escalator', pay: ['card', 'contactless'], reservation: 'no', validation: 'Stamp the ticket before the platform', luggage: 'One large bag is free' },
    planB: { route: 'Night bus from the square in front of the station', taxiStand: 'Marked rank by the main entrance', taxiFare: 'Ask at the hotel for the usual price' },
    driver: { lang: 'hu', address: 'Példa utca 12, 1000 Budapest' },
  }));
  await saveBorderEntry(borderEntrySchema.parse({
    id: newId(), tripId, country: 'GB', purpose: 'Tourism', arriveDate: day(4), departDate: day(6), nextDestination: 'Home', ...stamps,
  }));
  await saveWatchOut(watchOutSchema.parse({
    id: newId(), tripId, scope: { kind: 'country', id: 'HU' }, title: 'Stamp your ticket before you board', note: 'Sample note. Write what you find out yourself.',
    category: 'transit', severity: 'important', phase: 'transit', ...stamps,
  }));
  await updateSettings({ currentTripId: tripId });
}
