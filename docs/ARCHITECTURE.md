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
mac/          The Mac app (Swift) and its test driver
scripts/      Packs PDF.js support files into one file, builds and tests the Mac app
tests/        Unit tests (Vitest)
e2e/          Offline tests (Playwright, installed Chrome)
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

Version 3 (Phase 3) adds no tables. Each attachment gets `tags`, `updatedAt`, and
`checked`: when this device last opened the file, and how that went.

Never edit a version that has been published. Phones already hold data in it, so
add a new one. `tests/upgrade.test.ts` opens a real version 1 database.

Files on a document have `tripId: null`. The Files screen is a view over the one
`attachments` table.

## Files and the offline check

`features/attachments/confirm.ts` reads a file from this device, compares its hash and
opens it the way the viewer does. The result goes into `checked`.

- It runs when a file is added, when the user starts the offline check, and in the
  background for files without a result.
- A restored backup clears every result, because the new device has not opened them.
- If the PDF viewer itself fails to load, nothing is recorded. That says nothing about
  the file.
- A check is not a change, so it never makes a backup look out of date.
- The heading "Ready for no signal" depends only on what stops something from opening:
  the app files and the attached files. Storage, installing and backups are advice.

## Emergency packet

`lib/packet.ts` turns a trip into plain data: sections, items, label and value. The page,
the printout, the saved web page and the Markdown file are all made from it, so they say
the same.

- Private notes, and cancelled or backup bookings, never go in.
- A missing emergency number becomes a line to write on, never a guess.
- `packet.css` is plain CSS because the saved web page carries a copy of it. That page
  has its pictures inside and loads nothing.
- Files are drawn as pictures, at most six pages each. The caption says if there are more.

## Backup file

`lib/vault.ts` is the container and knows nothing about trips. `db/backup.ts` puts
the tables in it. All numbers are little-endian, except the counter in the IV.

| Part | Content |
|---|---|
| `TRAVELVAULT` + 1 byte | Name and container version |
| 4 bytes + JSON | Key settings: PBKDF2-SHA-256, 600,000 rounds, 16-byte salt, 8-byte nonce, chunk count. Not secret |
| Chunk 0 | All tables except file bytes, as JSON |
| Chunk 1 and up | One attached file each, in the order of `attachments` |

- Each chunk is its length, then AES-256-GCM ciphertext. The IV is the nonce plus the
  chunk number. The header and chunk number are authenticated too, so a changed,
  moved, missing or extra chunk makes opening fail.
- A new backup is opened again with the same passphrase, and every file compared with
  its hash, before the user is told it is ready.
- Restoring stores the files first under new ids. One transaction then replaces every
  table, so a failure at any point leaves the old trips as they were.
- It counts as a backup (`settings.lastBackupAt`) only after the user confirms the file
  is there. A browser cannot tell the app whether a download was kept.
- A new table must be added to `backupTables`, and a test fails if it is not. Give new
  tables and fields a default, or older backups stop opening.
  `tests/first-backup.txt` is a frozen one that must always open.

## Mac app

`mac/TravelHub.swift` is one window with a WebKit view. The build in `dist/` is copied
into the app and served under `travelhub://app/`, so it needs no service worker and
loads nothing from the internet. Links to other sites open in the default browser.

- Trips belong to that address and to the bundle id. Changing either leaves them behind.
- They are stored in `~/Library/WebKit/io.github.feimma-111.travel-hub`, apart from the
  app, so replacing the app keeps them.
- Mac web views ignore `window.print()`, so the app replaces it and opens the Mac print
  window itself. File > Print does the same.
- WebKit deletes data that has not been used for a while, to stop tracking. The app
  turns that off. macOS can still clear it when the disk is almost full.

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
- Backups use PBKDF2 and AES-256-GCM from Web Crypto, with no other crypto code. A
  wrong passphrase and a changed file both fail closed. There is no passphrase reset.
  Anyone with the file can see its size and how many files it holds, nothing else.
- The emergency packet is not encrypted, and the screen says so. Passport and visa numbers
  can be left out.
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
