import type { Booking, BookingStatus, BookingType } from '../db/schema';

type DetailField = 'serviceNumber' | 'ticketNumber' | 'seat' | 'car' | 'platform' | 'gate';

type TypeInfo = {
  label: string;
  /** Moves you from one place to another at fixed times. */
  transport: boolean;
  /** Has a second place: arrival, or car return. */
  hasTo: boolean;
  start: string;
  end: string;
  /** Read well before a countdown: "Check-in opens in 3 h". */
  startVerb: string;
  endVerb: string;
  from: string;
  to: string;
  /** Label for the terminal, entrance or meeting point. */
  detail: string;
  fields: [DetailField, string][];
};

const transport = (
  label: string,
  from: string,
  detail: string,
  fields: [DetailField, string][],
): TypeInfo => ({ label, transport: true, hasTo: true, start: 'Departs', end: 'Arrives', startVerb: 'Departs', endVerb: 'Arrives', from, to: 'To', detail, fields });

export const typeInfo: Record<BookingType, TypeInfo> = {
  flight: transport('Flight', 'From', 'Terminal', [
    ['serviceNumber', 'Flight number'], ['gate', 'Gate'], ['seat', 'Seat'], ['ticketNumber', 'Ticket number'],
  ]),
  train: transport('Train', 'From', 'Station entrance', [
    ['serviceNumber', 'Train number'], ['platform', 'Platform'], ['car', 'Coach'], ['seat', 'Seat'], ['ticketNumber', 'Ticket number'],
  ]),
  bus: transport('Bus', 'From', 'Terminal or stop', [
    ['serviceNumber', 'Line or service'], ['platform', 'Bay'], ['seat', 'Seat'], ['ticketNumber', 'Ticket number'],
  ]),
  ferry: transport('Ferry', 'From', 'Terminal or pier', [
    ['serviceNumber', 'Vessel or sailing'], ['gate', 'Gate'], ['car', 'Cabin or deck'], ['seat', 'Seat'], ['ticketNumber', 'Ticket number'],
  ]),
  shuttle: transport('Shuttle', 'From', 'Meeting point', [
    ['serviceNumber', 'Service'], ['platform', 'Bay'], ['seat', 'Seat'], ['ticketNumber', 'Ticket number'],
  ]),
  stay: {
    label: 'Stay', transport: false, hasTo: false, start: 'Check-in from', end: 'Check-out by',
    startVerb: 'Check-in opens', endVerb: 'Check out', from: 'Property', to: '',
    detail: 'Entrance or floor', fields: [['serviceNumber', 'Room'], ['ticketNumber', 'Confirmation number']],
  },
  car: {
    label: 'Car rental', transport: false, hasTo: true, start: 'Pick-up', end: 'Return',
    startVerb: 'Pick up', endVerb: 'Return', from: 'Pick-up at', to: 'Return to',
    detail: 'Desk or car park', fields: [['car', 'Car class or plate'], ['ticketNumber', 'Agreement number']],
  },
  ticket: {
    label: 'Ticket or tour', transport: false, hasTo: false, start: 'Starts', end: 'Ends', startVerb: 'Starts', endVerb: 'Ends', from: 'Venue', to: '',
    detail: 'Entrance or meeting point', fields: [['ticketNumber', 'Ticket number'], ['seat', 'Seat'], ['gate', 'Gate']],
  },
  custom: {
    label: 'Other', transport: false, hasTo: false, start: 'Starts', end: 'Ends', startVerb: 'Starts', endVerb: 'Ends', from: 'Place', to: '',
    detail: 'Entrance or meeting point', fields: [['ticketNumber', 'Ticket number'], ['seat', 'Seat']],
  },
};

export const statusLabel: Record<BookingStatus, string> = {
  confirmed: 'Confirmed',
  pending: 'Pending',
  cancelled: 'Cancelled',
  backup: 'Backup',
};

/** Bookings you actually expect to use. */
export const isLive = (b: Booking): boolean => b.status === 'confirmed' || b.status === 'pending';

export const isTransport = (b: Booking): boolean => typeInfo[b.type].transport;

export function defaultTitle(b: Pick<Booking, 'type' | 'from' | 'to' | 'operator'>): string {
  const from = b.from.name.trim();
  const to = b.to?.name.trim() ?? '';
  if (typeInfo[b.type].transport && from && to) return `${from} to ${to}`;
  return from || b.operator.trim() || typeInfo[b.type].label;
}
