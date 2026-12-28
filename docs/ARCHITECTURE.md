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

Version 1, built in Phase 1:

| Table | Indexes | Notes |
|---|---|---|
| `trips` | `id` | Status comes from the dates unless the user overrides it |
| `legs` | `id, tripId` | One country or city stop, with its own time zone |
| `bookings` | `id, tripId` | Every booking type in one shape |
| `attachments` | `id, tripId, [ownerType+ownerId]` | File details and SHA-256 |
| `attachmentBytes` | `id` | Raw bytes, apart from the details so lists stay fast |
| `settings` | `id` | One row, `app` |

Planned. Dexie adds tables in a new version without touching existing data:

| Table | Phase | Notes |
|---|---|---|
| `transferCards` | 2 | Steps, fares, last transit, Plan B, local-script card |
| `borderEntries` | 2 | One per crossing. Onward and stay proof point to bookings, never copy them |
| `travelerDocs` | 2 | Passport, visas, permits, insurance. Shared across trips |
| `watchOuts` | 2 | Attached to a country, city, booking or transfer card |
| `countryInfo` | 2 | Emergency numbers, embassy, currency, plugs |
| `checklist` | 2 | Pre-departure items |

`attachments.ownerType` gains a value for each new owner, so the vault in
Phase 3 is a view over this one table.

## Rules

- **Time.** A time is stored as `{ local: "2026-03-14T09:40", tz: "Europe/Vienna" }`,
  exactly as printed on the ticket. UTC is worked out when needed and never
  stored, so it cannot go stale.
- **Alerts are calculated, never stored.** `Cancelled` and `Backup` bookings are ignored.
- **Unknown means cautious.** A flight or ferry with a missing country is checked
  against the longer border-crossing limit.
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
- Privacy Safe Mode (Phase 2) is a convenience lock, not a security boundary.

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
