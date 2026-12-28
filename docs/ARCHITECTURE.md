# Architecture

Travel Hub is a local-first PWA. There is no server. The host only delivers the
app's own files; trips, tickets and settings never leave the device unless the
user exports them.

## Folders

```
src/
  db/         schema.ts (Zod schemas and types), db.ts (IndexedDB), repo.ts (every read and write)
  lib/        Logic with no UI: time, alerts, timeline, next-up, files, storage status
  ui/         Shared controls
  features/   One folder per screen area
scripts/      Packs PDF.js support files into one file for offline use
tests/        Unit tests (Vitest)
e2e/          Offline cold-start test (Playwright, installed Chrome)
```

## IndexedDB layout

Version 1 (Phase 1):

| Table | Indexes | Notes |
|---|---|---|
| `trips` | `id` | Status comes from the dates unless the user overrides it |
| `legs` | `id, tripId` | One country or city stop, with its own time zone |
| `bookings` | `id, tripId` | Every booking type in one shape |
| `attachments` | `id, tripId, [ownerType+ownerId]` | File details and SHA-256 |
| `attachmentBytes` | `id` | Raw bytes, apart from the details so lists stay fast |
| `settings` | `id` | One row, `app` |

Version 2 (Phase 2) adds tables, and gives old places an empty `coords` and old
trips an empty `noSheet`:

| Table | Indexes | Notes |
|---|---|---|
| `transfers` | `id, tripId` | Steps, fares, last service, Plan B, driver card. Anchored to a booking, a stop, or nothing |
| `borderEntries` | `id, tripId` | One per visit to a country. Onward and stay proof are found in the bookings, never copied |
| `documents` | `id` | Passport, visas, permits, insurance. Shared by all trips, so deleting a trip keeps them |
| `watchOuts` | `id, tripId` | Scoped to a country, stop, booking or transfer |
| `countryInfo` | `id` | Emergency numbers, embassy, currency, plugs. Keyed by country and shared by all trips |
| `checks` | `id, tripId` | Only the checklist items ticked by hand |

Never edit a version that has been published. Phones already hold data in it, so
add a new one. `tests/upgrade.test.ts` opens a real version 1 database.

Files on a document have `tripId: null`, so the vault in Phase 3 is a view over
the one `attachments` table.

## Rules

- **Time.** A time is stored as `{ local: "2026-03-14T09:40", tz: "Europe/Vienna" }`,
  exactly as printed on the ticket. UTC is worked out when needed and never
  stored, so it cannot go stale.
- **Alerts are calculated, never stored.** `Cancelled` and `Backup` bookings are ignored.
- **Unknown means cautious.** A flight or ferry with a missing country is checked
  against the longer border-crossing limit.
- **No answer beats a wrong one.** A leave-by time appears only when every step has
  its minutes. Country rules and emergency numbers are never filled in.
- **The checklist is worked out from the trip**, so an item cannot stay ticked
  after it stops being true.
- **Files are proven readable when added.** The app opens the file, writes it,
  reads it back and compares the hash before reporting success.
- **Updates wait for the user.** A new version never reloads the app by itself.

## Security model

- The production build ships a Content Security Policy that blocks requests to
  any other origin.
- Data at rest relies on the device's own lock and encryption. Anyone who can
  unlock the phone can open the app.
- Phase 3 backups use PBKDF2 and AES-256-GCM from Web Crypto. There is no
  passphrase reset.
- Handing over the phone is a convenience lock, not a security boundary. While
  `settings.handOverEntryId` is set, `App.tsx` renders `HandOver` instead of the
  whole app, so no address, back button or restart leads anywhere else. It leaves
  out warnings, watch-outs, links and private notes, and opens only the files that
  belong to that sheet.
- Links typed by the user must start with `http://` or `https://`, so a saved link
  cannot run code.

## Known platform limits

- iOS gives the Home Screen app separate storage from Safari. Install first,
  then add trips.
- Service workers need HTTPS. `localhost` is the only exception.
- Web pages cannot change screen brightness.
- The service worker saves its files one at a time, so the number of files sets
  how long the first visit takes. With 206 files it took 57 seconds on GitHub
  Pages. Keep the count low.
- Every GitHub Pages site under one account shares an origin, and so shares
  browser storage. Another project published there could read this app's data.
- Phase 4: a page served over HTTPS generally cannot call a plain `http://`
  Ollama address on another machine. The desktop model needs HTTPS (for example
  through Tailscale) or the app must run from `localhost`. The policy's
  `connect-src` also has to allow the Ollama addresses.
