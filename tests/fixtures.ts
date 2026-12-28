import { bookingSchema, type Booking, type Limits, type Place } from '../src/db/schema';

export const limits: Limits = { domestic: 60, border: 120, ground: 20 };

export const place = (name: string, country = ''): Place => ({ name, country, address: '', detail: '' });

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
