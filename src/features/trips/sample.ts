import { saveBooking, saveTrip, updateSettings } from '../../db/repo';
import { bookingSchema, legSchema, tripSchema, type Place } from '../../db/schema';
import { newId } from '../../lib/ids';
import { addDays, deviceTz, todayIn } from '../../lib/time';

/** Made-up bookings, dated from today, so the app can be tried straight away. */
export async function loadSampleTrip(): Promise<void> {
  const today = todayIn(deviceTz());
  const day = (n: number) => addDays(today, n);
  const now = Date.now();
  const tripId = newId();
  const stamps = { createdAt: now, updatedAt: now };
  const place = (name: string, country: string, address = '', detail = ''): Place => ({ name, country, address, detail });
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
  for (const b of bookings) await saveBooking(bookingSchema.parse({ ...base, id: newId(), ...b }));
  await updateSettings({ currentTripId: tripId });
}
