import { z } from 'zod';
import { isValidTz } from '../lib/time';

const id = z.string().min(1);
const text = z.string().trim().default('');
const stamp = z.number().int();

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date');
export const zonedTime = z.object({
  local: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Enter a date and time'),
  tz: z.string().refine(isValidTz, 'Choose the time zone'),
});

export const tripSchema = z
  .object({
    id,
    title: z.string().trim().min(1, 'Give the trip a name'),
    startDate: isoDate,
    endDate: isoDate,
    /** null follows the dates. */
    statusOverride: z.enum(['upcoming', 'active', 'archived']).nullable().default(null),
    notes: text,
    createdAt: stamp,
    updatedAt: stamp,
  })
  .refine((t) => t.endDate >= t.startDate, { path: ['endDate'], message: 'The trip ends before it starts' });

export const legSchema = z
  .object({
    id,
    tripId: id,
    country: z.string().length(2, 'Choose a country'),
    city: text,
    arriveDate: isoDate,
    departDate: isoDate,
    tz: z.string().refine(isValidTz, 'Choose the time zone'),
  })
  .refine((l) => l.departDate >= l.arriveDate, { path: ['departDate'], message: 'You leave before you arrive' });

export const BOOKING_TYPES = ['flight', 'train', 'bus', 'ferry', 'shuttle', 'stay', 'car', 'ticket', 'custom'] as const;
export const BOOKING_STATUSES = ['confirmed', 'pending', 'cancelled', 'backup'] as const;

export const placeSchema = z.object({
  name: text,
  address: text,
  country: text,
  /** Terminal, entrance, meeting point */
  detail: text,
});

export const bookingSchema = z.object({
  id,
  tripId: id,
  type: z.enum(BOOKING_TYPES),
  status: z.enum(BOOKING_STATUSES),
  title: z.string().trim().min(1, 'Add a title'),
  operator: text,
  reference: text,
  start: zonedTime,
  end: zonedTime.nullable(),
  /** Departure point, or the place itself for stays, tickets and custom. */
  from: placeSchema,
  to: placeSchema.nullable(),
  serviceNumber: text,
  ticketNumber: text,
  seat: text,
  car: text,
  platform: text,
  gate: text,
  phone: text,
  instructions: text,
  changeDeadline: zonedTime.nullable(),
  /** Private. Never shown in Border Mode. */
  notes: text,
  createdAt: stamp,
  updatedAt: stamp,
});

export const ATTACHMENT_CATEGORIES = ['ticket', 'stay', 'insurance', 'visa', 'emergency', 'misc'] as const;

export const attachmentSchema = z.object({
  id,
  tripId: id,
  ownerType: z.enum(['trip', 'booking']),
  ownerId: id,
  name: z.string().min(1),
  mime: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  size: z.number().int().nonnegative(),
  sha256: z.string(),
  category: z.enum(ATTACHMENT_CATEGORIES),
  createdAt: stamp,
});

const minutes = z.number().int().min(0).max(1440);
export const settingsSchema = z.object({
  id: z.literal('app'),
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  highContrast: z.boolean().default(false),
  homeTz: z.string().refine(isValidTz),
  showHomeTime: z.boolean().default(false),
  currentTripId: z.string().nullable().default(null),
  /** Minutes. A shorter gap is flagged. */
  limits: z
    .object({ domestic: minutes, border: minutes, ground: minutes })
    .default({ domestic: 60, border: 120, ground: 20 }),
});

export type Trip = z.infer<typeof tripSchema>;
export type Leg = z.infer<typeof legSchema>;
export type Place = z.infer<typeof placeSchema>;
export type Booking = z.infer<typeof bookingSchema>;
export type BookingType = Booking['type'];
export type BookingStatus = Booking['status'];
export type Attachment = z.infer<typeof attachmentSchema>;
export type AttachmentCategory = Attachment['category'];
export type Settings = z.infer<typeof settingsSchema>;
export type Limits = Settings['limits'];
