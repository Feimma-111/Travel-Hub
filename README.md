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

**Gets time zones right.** Each time is shown as printed on the ticket, in local
time. You can add your home time as a second line. Clock changes and the date
line are handled.

**Opens your real tickets.** Attach the PDF, screenshot or QR code to its
booking. The app opens each file when you add it, so a broken one is caught at
home. The viewer is always white, zooms, and never closes by itself.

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
4. In **Settings**, check that it says "App opens offline".
5. Turn on airplane mode, close the app, and open it again to be sure.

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

- **There is no backup yet.** It is planned for Phase 3. Until then, keep your
  original tickets somewhere else too.
- **It has not been tested on an iPhone or in Safari yet.** Testing so far has
  been in Chrome.
- **Anyone who can unlock your device can open the app.** Your data relies on the
  device's own lock.

## Roadmap

- [x] **Phase 1:** trips, timeline, alerts, tickets, offline install
- [ ] **Phase 2:** step-by-step transfer cards, a "Show the Driver" card in the
      local language, a border control summary, and warnings that appear where they matter
- [ ] **Phase 3:** encrypted backup, a printable emergency packet, and an offline readiness check
- [ ] **Phase 4:** optional AI that runs on your own computer and reads messy booking emails

It will not have live flight tracking, built-in maps, logins or social features.

## For developers

Built with React, TypeScript, Vite and Tailwind CSS. Data is in IndexedDB through
Dexie, PDFs are drawn by PDF.js, and a service worker saves the app for offline use.

```bash
npm run dev            # development server, no offline mode
npm test               # time zones, alerts, timeline and storage
npm run test:offline   # opens the app with no network and no server (needs Chrome)
```

`test:offline` adds a trip, a booking and three files, closes the browser, stops
the server and starts again offline. It then checks that the booking, both PDFs
and the QR image really appear.

Every push to `main` runs these tests and publishes the app if they pass.

The design, storage layout and security model are in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
