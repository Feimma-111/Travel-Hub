# Architecture

Travel Hub is a local-first PWA. There is no server. The host only delivers the
app's own files; trips, tickets and settings never leave the device unless the
user exports them, or turns on AI and sends a text to Ollama on a computer they own.

## Folders

```
src/
  db/         schema.ts (Zod schemas and types), db.ts (IndexedDB), repo.ts (every read and write)
  lib/        Logic with no UI: time, alerts, timeline, next-up, files, storage status
  lib/ai/     Finding Ollama, asking it, and checking every answer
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

Version 4 (Phase 4) adds no tables. A watch-out gets `aiDraft`. The driver card gets
`extra` and `extraMeaning`, one more line and what it means, and `aiDraft` for that line.
The settings row gets `ai`, which is off by default.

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

## AI

Optional, off by default, and only ever Ollama on a computer the user owns.

| File in `lib/ai/` | Job |
|---|---|
| `address.ts` | Accepts only addresses inside a home network or Tailscale |
| `ollama.ts` | The only code that contacts it: which models there are, and asking one |
| `router.ts` | Decides who answers, and moves on when that computer stops |
| `tasks.ts`, `audit.ts`, `phrase.ts` | What is asked, and what is kept of the answer |
| `ground.ts` | Decides whether a value really is in the pasted text |

**Who answers.** The other computer (`pc`, 1500 ms to reply), then this one (`local`,
1000 ms), then nobody (`none`). With `none` every AI button is gone. If a computer stops
in the middle of an answer, this device is checked and asked once. If that fails too, the
pasted text stays on screen with a way to try again.

**First contact follows a tap.** Chrome asks for permission before a page may reach the
computer it runs on or the local network, and counts Tailscale addresses as local even over
HTTPS. An address is contacted without a tap only after it has answered once
(`settings.ai.known`). While the question is open, the app waits up to 30 seconds instead of
the usual limit, so that there is time to answer it.

**Phones skip `local`.** They cannot run Ollama, and looking for it would bring up a second,
pointless question. A computer that is not the chosen one is never contacted either.

**Nothing is believed.** The answer must match a JSON Schema, sent to Ollama and checked
again with Zod. Then each value is looked up in the pasted text:

- Names, codes, dates, times and numbers that are not there are left out and listed.
- 05/06 and dates without a year are settled by the trip's dates and pointed out.
- Countries and time zones come from the text, the trip's stops or existing bookings. They
  are never guessed from a city's name.
- The user sees a filled-in form. Only their Save writes to the database.

**The border check is narrow on purpose.** Asked openly what is wrong, a small model
always finds something. So the app picks pairs of facts, settles the clear ones itself, and
asks about the rest. Anything about rules, or with a number that is not on the sheet, is
thrown away. Document numbers, booking references and private notes are never sent.

**The driver line never replaces the built-in sentence.** In tests a Hungarian sentence was
wrong, and translating it back hid the mistake. So it is an extra line, shown with the
user's own words and the mark until someone has checked it.

**Other choices**

- Models that Ollama passes on to its cloud are filtered out by name and by `remote_host`.
- `num_ctx` is always set. Without it Ollama cuts off long texts without saying so.
- A restored backup keeps the device's own AI settings, because the other computer may not
  be reachable from there.

## Mac app

`mac/TravelHub.swift` is one window with a WebKit view. The build in `dist/` is copied
into the app and served under `travelhub://app/`, so it needs no service worker and
loads nothing from the internet. Links to other sites open in the default browser.

- Trips belong to that address and to the bundle id. Changing either leaves them behind.
- They are stored in `~/Library/WebKit/io.github.feimma-111.travel-hub`, apart from the
  app, so replacing the app keeps them.
- Mac web views ignore `window.print()`, so the app replaces it and opens the Mac print
  window itself. File > Print does the same.
- Ollama refuses pages it does not know, so the page asks `/ollama/…?at=<address>` and
  the app passes that on. It allows three paths, port 11434 or a private Tailscale address,
  and no redirects. `mac/fake-ollama.mjs` stands in for Ollama in the test.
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

- The production build ships a Content Security Policy that blocks requests to any other
  origin, except Ollama's port 11434 and `*.ts.net`. A policy cannot say "my own network",
  so `address.ts` refuses public addresses before anything is sent.
- Pasted text is kept in memory only. It is never written to the device.
- Text in an email can try to give the model orders. The worst it can do is suggest a value
  that is in that email, on a form the user still has to save.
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
- A page served over HTTPS can call `http://127.0.0.1` in Chrome, which asks for
  permission first. Safari probably blocks it, so use the Mac app there. Phones need an
  HTTPS address, for example from `tailscale serve`.
- Ollama answers a browser only if `OLLAMA_ORIGINS` names the app's address. While it
  listens on `127.0.0.1` alone it also refuses requests that arrive under a Tailscale
  name, so the phone setup needs `OLLAMA_HOST=0.0.0.0:11434`. That would open it to
  everyone on the same Wi-Fi, so the steps block it in the Mac's firewall first.
  `tailscale serve` connects from inside the computer, which the firewall does not filter.
- The steps use port 8444 for `tailscale serve`. Without a port it would replace whatever
  that computer already serves on its Tailscale address.
