import {
  bookingSchema, borderEntrySchema, documentSchema, legSchema, transferSchema, tripSchema, watchOutSchema,
  type Booking, type BorderEntry, type Leg, type Limits, type Place, type Transfer, type TransferStep, type TravelerDocument, type WatchOut,
} from '../src/db/schema';

export const limits: Limits = { domestic: 60, border: 120, ground: 20 };

export const place = (name: string, country = ''): Place => ({ name, country, address: '', detail: '', coords: '' });

let n = 0;
/** Times are "2026-05-02T09:00 Europe/Vienna". */
export function booking(
  type: Booking['type'],
  start: string,
  end: string | null,
  extra: Partial<Booking> = {},
): Booking {
  const at = (value: string) => {
    const [local, tz] = value.split(' ');
    return { local, tz };
  };
  n += 1;
  return bookingSchema.parse({
    id: `b${n}`,
    tripId: 't1',
    type,
    status: 'confirmed',
    title: `${type} ${n}`,
    start: at(start),
    end: end ? at(end) : null,
    from: place('A'),
    to: place('B'),
    changeDeadline: null,
    createdAt: 0,
    updatedAt: 0,
    ...extra,
  });
}

const stamps = { createdAt: 0, updatedAt: 0 };
export const leg = (id: string, country: string, arriveDate: string, departDate: string): Leg =>
  legSchema.parse({ id, tripId: 't1', country, city: id, arriveDate, departDate, tz: 'Europe/Vienna' });

export const transfer = (extra: Partial<Transfer> = {}): Transfer =>
  transferSchema.parse({
    id: 'x1', tripId: 't1', title: 'To the station', anchor: { kind: 'none', id: '' }, from: place('A'), to: place('B'),
    steps: [], bufferMinutes: 0, leaveBy: null, tickets: {}, planB: {}, driver: {}, ...stamps, ...extra,
  });
export const step = (kind: TransferStep['kind'], minutes: number | null): TransferStep =>
  ({ id: `s${kind}${minutes}`, kind, text: kind, line: '', stops: null, minutes });

export const entry = (country: string, arriveDate: string, departDate: string, extra: Partial<BorderEntry> = {}): BorderEntry =>
  borderEntrySchema.parse({ id: `e${country}`, tripId: 't1', country, purpose: 'Tourism', arriveDate, departDate, ...stamps, ...extra });

export const doc = (kind: TravelerDocument['kind'], extra: Partial<TravelerDocument> = {}): TravelerDocument =>
  documentSchema.parse({ id: `d-${kind}`, kind, ...stamps, ...extra });

export const watchOut = (id: string, scope: WatchOut['scope'], extra: Partial<WatchOut> = {}): WatchOut =>
  watchOutSchema.parse({ id, tripId: 't1', scope, title: id, category: 'transit', severity: 'critical', phase: 'transit', ...stamps, ...extra });

/** The trip that the messages in tests/samples.ts belong to. */
export const aiTrip = {
  trip: tripSchema.parse({ id: 't1', title: 'Spring', startDate: '2027-05-01', endDate: '2027-05-09', ...stamps }),
  legs: [
    legSchema.parse({ id: 'l1', tripId: 't1', country: 'HU', city: 'Budapest', arriveDate: '2027-05-01', departDate: '2027-05-04', tz: 'Europe/Budapest' }),
    legSchema.parse({ id: 'l2', tripId: 't1', country: 'AT', city: 'Vienna', arriveDate: '2027-05-04', departDate: '2027-05-09', tz: 'Europe/Vienna' }),
  ],
  bookings: [] as Booking[],
};
