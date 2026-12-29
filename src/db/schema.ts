import { z } from 'zod';
import { isValidTz } from '../lib/time';

// The security policy blocks eval, so stop Zod from testing for it.
z.config({ jitless: true });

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
    /** Countries that need no border sheet, such as home. */
    noSheet: z.array(z.string()).default([]),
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
  /** "47.5003, 19.0839", for map links. */
  coords: text,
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
  /** null for files on a traveler document, which outlive any one trip. */
  tripId: id.nullable(),
  ownerType: z.enum(['trip', 'booking', 'transfer', 'border', 'document']),
  ownerId: id,
  name: z.string().min(1),
  mime: z.enum(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']),
  size: z.number().int().nonnegative(),
  sha256: z.string(),
  category: z.enum(ATTACHMENT_CATEGORIES),
  tags: z.array(z.string().trim().min(1)).default([]),
  /** The last time this device really opened the file. null until it has. */
  checked: z.object({ at: stamp, result: z.enum(['ok', 'missing', 'damaged', 'unreadable']) }).nullable().default(null),
  createdAt: stamp,
  /** When you last changed its name, type or tags. */
  updatedAt: stamp.default(0),
});

const optionalDate = isoDate.nullable().default(null);
/** Only web addresses, so a stored link can never run code. */
const webAddress = text.refine((v) => v === '' || /^https?:\/\/\S+$/i.test(v), 'Enter a web address that starts with https://');
const wholeMinutes = z.number().int().min(0).max(2880);

export const STEP_KINDS = ['walk', 'ride', 'wait', 'other'] as const;
export const PAYMENTS = ['cash', 'card', 'contactless', 'app'] as const;

export const transferSchema = z.object({
  id,
  tripId: id,
  title: z.string().trim().min(1),
  /** Where the card shows up: beside a booking, in a city, or on its own. */
  anchor: z.object({ kind: z.enum(['none', 'before', 'after', 'leg']), id: z.string() }),
  from: placeSchema,
  to: placeSchema,
  steps: z.array(
    z.object({
      id,
      kind: z.enum(STEP_KINDS),
      text: z.string().trim().min(1, 'Say what to do'),
      /** Line and direction */
      line: text,
      stops: z.number().int().min(0).max(200).nullable(),
      minutes: wholeMinutes.nullable(),
    }),
  ),
  /** Spare time before the booking it leads to, or time to get out after the one it follows. */
  bufferMinutes: wholeMinutes,
  /** Set by hand. When null it is worked out from the booking. */
  leaveBy: zonedTime.nullable(),
  /** Local time of the last service of the night, "00:32". */
  lastTransit: z.string().regex(/^(\d{2}:\d{2})?$/).default(''),
  tickets: z.object({
    buy: text,
    pay: z.array(z.enum(PAYMENTS)).default([]),
    reservation: z.enum(['unknown', 'no', 'yes']).default('unknown'),
    validation: text,
    luggage: text,
  }),
  planB: z.object({ route: text, taxiStand: text, taxiFare: text, rideshare: text }),
  /** What the driver sees, in their own language. */
  driver: z.object({
    lang: text, phrase: text, name: text, address: text,
    /** One more line for the driver, and what it means in your own language. */
    extra: text, extraMeaning: text,
    /** The extra line was written by AI and nobody has checked it yet. */
    aiDraft: z.boolean().default(false),
  }),
  createdAt: stamp,
  updatedAt: stamp,
});

export const PURPOSES = ['Tourism', 'Visiting family or friends', 'Business', 'Study', 'Work', 'Transit', 'Other'] as const;

export const borderEntrySchema = z
  .object({
    id,
    tripId: id,
    country: z.string().length(2, 'Choose a country'),
    purpose: z.enum(PURPOSES),
    purposeNote: text,
    arriveDate: isoDate,
    departDate: isoDate,
    nextDestination: text,
    /** null picks the first booking that leaves the country. */
    onwardBookingId: z.string().nullable().default(null),
    /** Shown on the sheet: funds, invitation, conference. */
    supportNote: text,
    rulesUrl: webAddress,
    rulesVerified: optionalDate,
    /** Gaps you marked as not needed, such as insurance. */
    notNeeded: z.array(z.string()).default([]),
    createdAt: stamp,
    updatedAt: stamp,
  })
  .refine((e) => e.departDate >= e.arriveDate, { path: ['departDate'], message: 'You leave before you arrive' });

export const DOCUMENT_KINDS = ['passport', 'idcard', 'visa', 'authorization', 'residence', 'student', 'insurance', 'other'] as const;

/** Shared by every trip. */
export const documentSchema = z.object({
  id,
  kind: z.enum(DOCUMENT_KINDS),
  title: text,
  holder: text,
  number: text,
  /** Issuing authority, or the insurer. */
  issuer: text,
  validFrom: optionalDate,
  expires: optionalDate,
  /** Countries it is for. Empty means all. */
  countries: z.array(z.string().length(2)).default([]),
  officialUrl: webAddress,
  lastVerified: optionalDate,
  medicalLimit: text,
  repatriation: text,
  emergencyPhone: text,
  /** Private. Never shown in Border Mode. */
  notes: text,
  createdAt: stamp,
  updatedAt: stamp,
});

export const WATCH_CATEGORIES = ['entry', 'transit', 'safety', 'payments', 'hours', 'weather', 'etiquette', 'emergency'] as const;
export const SEVERITIES = ['info', 'important', 'critical'] as const;
export const PHASES = ['before', 'border', 'transit', 'ground'] as const;

export const watchOutSchema = z.object({
  id,
  tripId: id,
  /** id is a country code, or the id of a stop, booking or transfer. */
  scope: z.object({ kind: z.enum(['country', 'city', 'booking', 'transfer']), id }),
  title: z.string().trim().min(1, 'Add a title'),
  note: text,
  category: z.enum(WATCH_CATEGORIES),
  severity: z.enum(SEVERITIES),
  phase: z.enum(PHASES),
  /** Written by AI, and nobody has checked it yet. */
  aiDraft: z.boolean().default(false),
  createdAt: stamp,
  updatedAt: stamp,
});

/** Keyed by country code and shared by every trip. */
export const countryInfoSchema = z.object({
  id: z.string().length(2),
  emergency: text,
  police: text,
  ambulance: text,
  fire: text,
  embassyName: text,
  embassyPhone: text,
  embassyAddress: text,
  currency: text,
  tipping: text,
  plugs: text,
  updatedAt: stamp,
});

export const checkSchema = z.object({
  id,
  tripId: id,
  label: z.string().trim().min(1),
  done: z.boolean(),
  createdAt: stamp,
});

const minutes = z.number().int().min(0).max(1440);
const probeMs = z.number().int().min(200).max(10_000);

export const AI_MODES = ['off', 'auto', 'pc', 'local'] as const;
/** Belongs to this device. A restored backup leaves it alone. */
export const aiSchema = z.object({
  /** auto prefers the other computer and falls back to this device. */
  mode: z.enum(AI_MODES).default('off'),
  pcUrl: text,
  /** Empty uses the newest installed model. */
  pcModel: text,
  pcTimeoutMs: probeMs.default(1500),
  localUrl: z.string().trim().default('http://127.0.0.1:11434'),
  localModel: text,
  localTimeoutMs: probeMs.default(1000),
  /** How long Ollama keeps the model in memory. */
  keepAlive: z.enum(['0s', '5m', '30m', '2h']).default('5m'),
  /** Addresses that have answered. Only these are contacted without a tap. */
  known: z.array(z.string()).default([]),
});

export const settingsSchema = z.object({
  id: z.literal('app'),
  theme: z.enum(['system', 'light', 'dark']).default('system'),
  highContrast: z.boolean().default(false),
  homeTz: z.string().refine(isValidTz),
  showHomeTime: z.boolean().default(false),
  currentTripId: z.string().nullable().default(null),
  /** While set, only this border sheet can be seen, even after a restart. */
  handOverEntryId: z.string().nullable().default(null),
  /** When the last backup you saved was made. */
  lastBackupAt: z.number().int().nullable().default(null),
  /** Minutes. A shorter gap is flagged. */
  limits: z
    .object({ domestic: minutes, border: minutes, ground: minutes })
    .default({ domestic: 60, border: 120, ground: 20 }),
  ai: aiSchema.prefault({}),
});

export type Trip = z.infer<typeof tripSchema>;
export type Leg = z.infer<typeof legSchema>;
export type Place = z.infer<typeof placeSchema>;
export type Booking = z.infer<typeof bookingSchema>;
export type BookingType = Booking['type'];
export type BookingStatus = Booking['status'];
export type Attachment = z.infer<typeof attachmentSchema>;
export type AttachmentCategory = Attachment['category'];
export type FileCheck = NonNullable<Attachment['checked']>;
export type Transfer = z.infer<typeof transferSchema>;
export type TransferStep = Transfer['steps'][number];
export type BorderEntry = z.infer<typeof borderEntrySchema>;
export type TravelerDocument = z.infer<typeof documentSchema>;
export type DocumentKind = TravelerDocument['kind'];
export type WatchOut = z.infer<typeof watchOutSchema>;
export type CountryInfo = z.infer<typeof countryInfoSchema>;
export type Check = z.infer<typeof checkSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type Limits = Settings['limits'];
export type AiSettings = Settings['ai'];
