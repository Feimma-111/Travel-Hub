# Travel Hub

**Every booking, ticket and QR code in one place, ready when you have no signal.**

Travel Hub is a travel app for the moments when your phone has no connection: at
the gate, on the platform, or in the border queue. You add your bookings and
tickets while you are online. After that everything opens offline, because it is
all stored on your own device. There is no account, no server and no tracking.

**[Open Travel Hub](https://feimma-111.github.io/Travel-Hub/)**

<p>
  <img src="docs/screenshots/now.png" width="250" alt="The Now screen: a yellow sign shows the next train, its time, platform, seat and a Show ticket button">
  <img src="docs/screenshots/bookings.png" width="250" alt="The bookings timeline, grouped by day with a country for each day">
  <img src="docs/screenshots/ticket.png" width="250" alt="A QR code shown full screen on white, with the booking reference above it">
</p>

<p>
  <img src="docs/screenshots/transfer.png" width="250" alt="A transfer card: three numbered steps from the station to the hotel, with minutes, stops and a reminder to stamp the ticket">
  <img src="docs/screenshots/driver.png" width="250" alt="Show the driver: a Hungarian sentence and the hotel address in very large black letters on white">
  <img src="docs/screenshots/border.png" width="250" alt="A handed-over phone: only the entry details and passport for one country, with an Unlock button">
</p>

<p>
  <img src="docs/screenshots/files.png" width="250" alt="The Files screen: search, filters by type and tag, and a small picture of each file">
  <img src="docs/screenshots/offline.png" width="250" alt="The offline check: Ready for no signal, with a line for the files, the app, storage and the backup">
  <img src="docs/screenshots/packet.png" width="250" alt="The emergency packet: emergency and embassy numbers for each country in large print">
</p>

*Screenshots show the built-in sample trip. All bookings in it are made up.*

## What it does

**Shows what is next.** The Now screen has one yellow sign, like the ones in an
airport. It shows your next departure or check-in, a countdown, the platform and
seat, your booking reference, and a button that opens the ticket.

**Keeps the whole trip on one timeline.** Flights, trains, buses, ferries,
shuttles, stays, car rentals and tickets sit in the order they happen, across as
many countries as you like.

**Warns you about tight connections.** It flags transfers that are too short and
bookings that overlap. You choose the limits.

| Connection | Flagged when shorter than |
|---|---|
| Domestic flight or ferry | 60 minutes |
| Border crossing | 120 minutes |
| Train, bus or shuttle | 20 minutes |

**Walks you from door to door.** A transfer card holds the steps between two
places: which exit, which line and direction, how many stops, how long. It works
out when to leave, warns you if you would miss the last service, and keeps a Plan
B. **Show the driver** puts the address on screen in huge letters, with a polite
sentence in the local language.

**Has your border papers ready.** Border Mode makes one sheet for each country:
passport, visas, onward ticket, where you stay, insurance and funds. It counts
how long your passport lasts after you leave and lists what is still missing.
**Hand over phone** then hides everything except that sheet.

**Reminds you at the right moment.** Save a watch-out for a country, city, booking
or transfer, such as "stamp your ticket before you board". Important ones appear
on the screens where they matter. Each country also has a page for emergency
numbers, your embassy, currency and plugs.

**Checks you are ready.** A list before you go shows which bookings have no file,
which border sheets are incomplete and which rules you have not looked up yet.

**Finds any file in seconds.** Files shows every ticket, scan and policy with a small
picture. Search by name, booking, reference or your own tags. A badge marks files
that are large, or that have not been opened on this device yet.

**Proves it works offline.** The offline check opens every saved file for real and
names any that fail, while you still have time to add them again.

**Puts the essentials on paper.** The emergency packet holds emergency and embassy
numbers, insurance, documents, stays, bookings and directions. Print it, or save it
as a PDF, a web page or plain text, with or without pictures of your files. Missing
numbers get a line to write on. Private notes are left out.

**Makes locked backups.** One file holds every trip, document and ticket, encrypted
with a passphrase only you know. Use it to recover from a lost phone, or to move
your trips to another device.

**Gets time zones right.** Each time is shown as printed on the ticket, in local
time. You can add your home time as a second line. Clock changes and the date
line are handled.

**Opens your real tickets.** Attach the PDF, screenshot or QR code to its
booking. The app opens each file when you add it, so a broken one is caught at
home. The viewer is always white, zooms, and never closes by itself.

**Reads messy booking emails, if you want.** Paste a confirmation, and AI on a
computer you own fills in the form. Every value is checked against your text: what
the email does not say is left out and listed, and nothing is saved until you press
Save. It also turns pasted directions into a transfer card and tips into watch-outs,
drafts a line for a driver, and points out facts on a border sheet that do not match.
It is off until you [set it up](#add-ai-from-your-own-computer), and everything else
works without it.

<img src="docs/screenshots/review.png" width="250" alt="Checking a booking read from an email: a note to choose the country for Munich, a gate that was left out because the email does not mention it, and the email with the used parts highlighted">

**Stays readable.** Light, dark and high-contrast modes, large tap targets, and a
typeface that keeps 0 and O apart in booking codes. On a laptop it widens to
several columns for planning.

<img src="docs/screenshots/desktop.png" width="760" alt="The laptop layout: trips on the left, the timeline in the middle and booking details on the right">

## Try it

Open **<https://feimma-111.github.io/Travel-Hub/>** and choose **Try a sample trip**.

### Put it on your phone

1. Open the link. On iPhone, use Safari and choose **Share > Add to Home Screen**.
   On Android, use Chrome and choose **Install app** from the menu.
2. Open it from the Home Screen, **then** add your trips. On iPhone the installed
   app does not share data with Safari.
3. Stay online until the "Saving the app for offline use" message goes.
4. In **Settings**, tap **Check that everything opens offline**.
5. Turn on airplane mode, close the app, and open it again to be sure.

### Put it on your Mac

You can install it from Chrome or Safari like any web app. Or build the Mac app,
which has its own window and carries every file it needs:

```bash
npm install
npm run mac
```

This puts **Travel Hub** in Applications. It needs [Node.js](https://nodejs.org)
22.12 or newer and Apple's command line tools (`xcode-select --install`). It does
not update itself, so run `npm run mac` again for a new version. Your trips stay.

### Add AI from your own computer

This is optional. It uses [Ollama](https://ollama.com), a free program that runs AI
models on your own computer. There is no cloud service, no account and no key, and
your text goes nowhere else. Models that Ollama would run in its cloud are never
offered.

1. Install Ollama and get a model. `qwen3:8b` is the one Travel Hub is tested with. It
   is a 5 GB download, and needs a computer with about 16 GB of memory:
   ```bash
   ollama pull qwen3:8b
   ```
2. In Travel Hub, open **Settings > Set up AI** and turn on **Use AI**.

| Where you use Travel Hub | What else it needs |
|---|---|
| Mac app | Nothing |
| Browser on the same computer | Ollama has to be told to accept the app |
| Phone | The same, plus [Tailscale](https://tailscale.com) on the phone and the computer |

The settings page shows the commands for each, ready to copy, and says what is wrong
if it cannot connect.

**Keep Ollama to yourself.** It has no password. For a phone it has to listen to more than
its own computer, so the steps start by blocking it in the firewall. Tailscale still gets
through. Never open port 11434 on your router.

Chrome asks if Travel Hub may connect to devices on your network. Choose **Allow**.

### Move your trips to another device

Devices do not sync. To copy everything across:

1. On the first device, open **Settings > Make a backup** and save the file.
2. Send the file to the second device, for example with AirDrop or a cloud drive.
3. There, open **Settings > Restore from a backup**. This replaces what is on that
   device. It does not combine the two.

### Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run build
npm run preview
```

Open <http://localhost:4173>. The `dist/` folder also works on any static host.
Use HTTPS, or offline mode stays off.

## Good to know

- **Backups are not automatic.** Settings and the checklist tell you when something
  has changed since the last one. Keep the file somewhere other than your phone.
- **The emergency packet is not locked.** Anyone who finds the paper or the file can read
  it. You can leave passport and visa numbers out.
- **There is no passphrase reset.** Without it, nobody can open the backup.
- **It has not been tested on an iPhone yet.** Testing so far has been in Chrome and
  in the Mac app, which uses the same engine as Safari. If Print does nothing on your
  phone, choose **Save as a web page** and print that file instead.
- **It does not know any country's rules.** It stores the official link and the date
  you checked. It never fills in entry rules or emergency numbers for you.
- **Anyone who can unlock your device can open the app.** Your data relies on the
  device's own lock.
- **Hand over phone hides things, it does not secure them.** Anyone holding the
  phone can tap Unlock. For a real lock, add Guided Access on iPhone or app
  pinning on Android.
- **AI makes mistakes.** Compare what it fills in with your email. Its translations are
  the weakest part, so they are only added under the app's own sentence, and marked
  **AI Draft — Verify** until you say you checked them.
- **AI takes time and memory.** An email took 10 to 25 seconds on a Mac with 16 GB, and
  over a minute when the memory was full or the model had to load first.
- **AI from a phone has not been tested yet.** It has been tested in Chrome and in the
  Mac app, on the computer that runs Ollama.
- **Map links leave the app.** Tapping one sends that address to the map service.

## Roadmap

- [x] **Phase 1:** trips, timeline, alerts, tickets, offline install
- [x] **Phase 2:** transfer cards, Show the driver, Border Mode, watch-outs and the
      checklist before you go
- [x] **Phase 3:** encrypted backup, searchable files, a printable emergency packet and
      the offline check
- [x] **Phase 4:** optional AI that runs on your own computer and reads messy booking emails

It will not have live flight tracking, built-in maps, logins or social features.

## For developers

Built with React, TypeScript, Vite and Tailwind CSS. Data is in IndexedDB through
Dexie, PDFs are drawn by PDF.js, and a service worker saves the app for offline use.

```bash
npm run dev            # development server, no offline mode
npm test               # times, alerts, transfers, border checks, storage, upgrades, backups and AI
npm run test:offline   # opens the app with no network and no server (needs Chrome)
npm run test:mac       # builds a separate test copy of the Mac app and drives it (needs a Mac)
npm run test:ai        # reads the sample emails with a real model (needs Ollama, takes minutes)
```

`test:offline` adds a trip, a booking and three files, closes the browser, stops
the server and starts again offline. It then checks that the booking, both PDFs
and the QR image really appear. A second test hands the phone over and makes sure
that nothing private shows, even after a restart. A third makes a backup in one
browser and restores it in another, both offline. A fourth searches the files, damages
one to see that the offline check finds it, and reads the printed packet. A fifth
reads an email with two pretend Ollama computers, switches them off one after the other,
and makes sure the pasted text stays and nothing of the AI is left on screen.

Every push to `main` runs these tests and publishes the app if they pass.

The design, storage layout and security model are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
