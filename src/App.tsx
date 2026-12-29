import { Component, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Link, Redirect, Route, Router, Switch, useLocation, useRoute } from 'wouter';
import { useHashLocation } from 'wouter/use-hash-location';
import { ChevronDown, Clock, FolderOpen, House, ListOrdered, Plus, Settings2, Stamp, type LucideIcon } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db/db';
import { updateSettings } from './db/repo';
import { BOOKING_TYPES, DOCUMENT_KINDS, type BookingType, type DocumentKind, type Settings, type Transfer, type WatchOut } from './db/schema';
import { useCurrentTrip, useSettings, type TripData } from './lib/hooks';
import { zoneCity } from './lib/time';
import { isMacApp, type StorageStatus } from './lib/storage';
import { followSystemTheme } from './lib/theme';
import { AiPage } from './features/ai/AiPage';
import { PastePage } from './features/ai/PastePage';
import type { PasteKind } from './features/ai/PasteLink';
import { useAiDetection } from './features/ai/useAi';
import { BackupPage } from './features/backup/BackupPage';
import { RestorePage } from './features/backup/RestorePage';
import { confirmNewFiles } from './features/attachments/confirm';
import { VaultPage } from './features/attachments/VaultPage';
import { Viewer } from './features/attachments/Viewer';
import { BookingDetail } from './features/bookings/BookingDetail';
import { BookingForm, TypePicker } from './features/bookings/BookingForm';
import { Timeline } from './features/bookings/Timeline';
import { BorderPage, BorderSheetPage } from './features/border/BorderPage';
import { DocumentForm } from './features/border/DocumentForm';
import { EntryForm } from './features/border/EntryForm';
import { HandOver } from './features/border/HandOver';
import { ChecklistPage } from './features/checklist/ChecklistPage';
import { CountryEdit, CountryPage } from './features/countries/CountryPage';
import { WatchOutForm } from './features/countries/WatchOutForm';
import { Home } from './features/home/Home';
import { OfflinePage } from './features/settings/OfflinePage';
import { SettingsPage } from './features/settings/SettingsPage';
import { StorageBanner, useStorageStatus } from './features/settings/StoragePanel';
import { PacketPage } from './features/packet/PacketPage';
import { ShowDriver } from './features/transfers/ShowDriver';
import { TransferDetail } from './features/transfers/TransferDetail';
import { TransferForm } from './features/transfers/TransferForm';
import { EditTrip, TripForm, TripList, TripsPage, Welcome } from './features/trips/Trips';
import { Button, buttonClass } from './ui/controls';
import { ToastHost, toast } from './ui/toast';

const tabs: [string, string, LucideIcon][] = [
  ['/', 'Now', House],
  ['/bookings', 'Bookings', ListOrdered],
  ['/border', 'Border', Stamp],
  ['/files', 'Files', FolderOpen],
  ['/settings', 'Settings', Settings2],
];

const isOn = (path: string, tab: string) => (tab === '/' ? path === '/' : path.startsWith(tab));

function Tabs({ className, itemClass }: { className: string; itemClass: (on: boolean) => string }) {
  const [path] = useLocation();
  return (
    <ul className={className}>
      {tabs.map(([href, label, Icon]) => {
        const on = isOn(path, href);
        return <li key={href}><Link href={href} aria-current={on ? 'page' : undefined} className={itemClass(on)}><Icon size={24} aria-hidden />{label}</Link></li>;
      })}
    </ul>
  );
}

function UpdateNotice() {
  const { needRefresh: [ready, setReady], updateServiceWorker } = useRegisterSW({ immediate: true });
  if (!ready) return null;
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-2">
      <p className="flex-1 font-semibold">A new version is ready.</p>
      <Button variant="primary" onClick={() => updateServiceWorker(true)}>Update now</Button>
      <Button onClick={() => setReady(false)}>Later</Button>
    </div>
  );
}

/** The first save takes a few seconds. Leaving early would mean no offline app. */
function SavingNotice({ status }: { status: StorageStatus | null }) {
  const saving = import.meta.env.PROD && status !== null && status.secure && !status.shellCached;
  const wasSaving = useRef(false);
  useEffect(() => {
    if (wasSaving.current && !saving) toast('Saved. Travel Hub now opens with no signal.');
    wasSaving.current = saving;
  }, [saving]);
  if (!saving) return null;
  return (
    <p role="status" className="border-b border-line bg-surface px-4 py-3">
      <strong>Saving the app for offline use.</strong> Stay online and keep it open until this message goes.
    </p>
  );
}

function HomeTimeToggle({ settings }: { settings: Settings }) {
  return (
    <button type="button" aria-pressed={settings.showHomeTime} onClick={() => updateSettings({ showHomeTime: !settings.showHomeTime })}
      title={`Also show ${zoneCity(settings.homeTz)} time`}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-md border border-on-bar/50 px-3 text-sm font-semibold aria-pressed:bg-on-bar aria-pressed:text-bar">
      <Clock size={18} aria-hidden />Home time
    </button>
  );
}

function Bookings({ data, settings }: { data: TripData; settings: Settings }) {
  const [, params] = useRoute('/bookings/*?');
  const [first, second, third, fourth] = (params?.['*'] ?? '').split('/');
  const booking = data.bookings.find((b) => b.id === first);
  const newType = first === 'new' && BOOKING_TYPES.includes(second as BookingType) ? (second as BookingType) : null;

  const transfer = first === 'transfer' ? data.transfers.find((t) => t.id === second) : undefined;

  const pasting = ['booking', 'directions', 'tips'].includes(second ?? '') ? (second as PasteKind) : 'booking';
  let pane: ReactNode = null;
  if (first === 'paste') pane = <PastePage kind={pasting} data={data} />;
  else if (first === 'transfer' && second === 'new') {
    const anchor = { kind: third ?? 'none', id: fourth ?? '' } as Transfer['anchor'];
    pane = <TransferForm key={`${third}:${fourth}`} anchor={anchor} data={data} />;
  } else if (transfer) {
    pane = third === 'edit' ? <TransferForm key={transfer.id} transfer={transfer} data={data} /> : <TransferDetail key={transfer.id} transfer={transfer} data={data} />;
  } else if (newType) pane = <BookingForm key={newType} type={newType} data={data} />;
  else if (first === 'new') pane = <TypePicker />;
  else if (booking && second === 'edit') pane = <BookingForm key={booking.id} type={booking.type} booking={booking} data={data} />;
  else if (booking) pane = <BookingDetail key={booking.id} booking={booking} data={data} settings={settings} />;
  else if (first) return <Redirect to="/bookings" replace />;

  return (
    <div className="lg:grid lg:grid-cols-[minmax(22rem,1fr)_minmax(26rem,1.15fr)] lg:gap-8">
      <div className={pane ? 'hidden lg:block' : ''}>
        <div className="mb-4 flex items-center justify-between px-3">
          <h1 className="text-2xl font-bold">Bookings</h1>
          <span className="hidden lg:block"><Link href="/bookings/new" className={buttonClass('primary')}><Plus size={20} aria-hidden />Add booking</Link></span>
        </div>
        <Timeline data={data} settings={settings} selectedId={booking?.id ?? transfer?.id} />
        {!pane && data.bookings.length > 0 && (
          <Link href="/bookings/new" className={buttonClass('primary', 'fixed right-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-10 shadow-lg lg:hidden')}><Plus size={22} aria-hidden />Add booking</Link>
        )}
      </div>
      <div className={pane ? 'lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto lg:px-1' : 'hidden lg:block'}>
        {pane ?? (data.bookings.length > 0 && <p className="rounded-md border border-line p-8 text-center text-muted">Choose a booking to see its details.</p>)}
      </div>
    </div>
  );
}

/** New screens open at the top. The timeline returns to where you left it. */
function useScrollPosition(path: string) {
  const timelineY = useRef(0);
  const previous = useRef(path);
  useEffect(() => {
    const remember = () => {
      if (previous.current === '/bookings') timelineY.current = window.scrollY;
    };
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, []);
  useLayoutEffect(() => {
    if (previous.current === path) return;
    const listStaysVisible = matchMedia('(min-width: 1024px)').matches && [previous.current, path].every((p) => p.startsWith('/bookings'));
    previous.current = path;
    if (!listStaysVisible) window.scrollTo(0, path === '/bookings' ? timelineY.current : 0);
  }, [path]);
}

function Shell({ settings }: { settings: Settings }) {
  const data = useCurrentTrip();
  const { status, refresh } = useStorageStatus();
  const [viewing, view] = useRoute('/view/:id');
  const [showing, shown] = useRoute('/driver/:kind/:id');
  const [path] = useLocation();
  useScrollPosition(path);
  useAiDetection(settings.ai);
  const unchecked = useLiveQuery(() => db.attachments.filter((a) => !a.checked).count());
  useEffect(() => {
    if (!unchecked) return;
    // Let the first screen appear before opening files in the background.
    const timer = setTimeout(() => void confirmNewFiles(), 1500);
    return () => clearTimeout(timer);
  }, [unchecked]);

  if (viewing) return <Viewer key={view.id} attachmentId={view.id} />;
  if (showing) return <ShowDriver key={shown.id} kind={shown.kind} id={shown.id} />;

  const withTrip = (render: (data: TripData) => ReactNode) => (data ? render(data) : data === null ? <Welcome /> : null);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[17rem_1fr] print:block!">
      <aside className="hidden bg-bar text-on-bar lg:block print:hidden!">
        <div className="sticky top-0 flex h-dvh flex-col gap-6 overflow-y-auto p-4">
          <p className="px-3 pt-2 text-xl font-bold">Travel Hub</p>
          <nav aria-label="Main">
            <Tabs className="space-y-1" itemClass={(on) => `flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold ${on ? 'bg-on-bar text-bar' : 'hover:bg-on-bar/10'}`} />
          </nav>
          <div className="space-y-3 text-ink">
            <div className="[&_h2]:text-on-bar/80"><TripList currentId={data?.trip.id} /></div>
            <Link href="/trips/new" className="inline-flex min-h-12 items-center gap-2 px-3 font-semibold text-on-bar"><Plus size={20} aria-hidden />New trip</Link>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="pad-top sticky top-0 z-20 bg-bar text-on-bar lg:static print:hidden">
          <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-1.5">
            <Link href="/trips" aria-label={data ? `Trip: ${data.trip.title}. Switch trip` : 'Trips'} className="flex min-h-11 min-w-0 items-center gap-1.5 text-lg font-bold lg:pointer-events-none" >
              <span className="truncate">{data?.trip.title ?? 'Travel Hub'}</span>
              {data && <ChevronDown size={20} className="shrink-0 lg:hidden" aria-hidden />}
            </Link>
            {data && <HomeTimeToggle settings={settings} />}
          </div>
        </header>
        <div className="print:hidden">
          {!isMacApp() && <UpdateNotice />}
          <SavingNotice status={status} />
          {path === '/' && <StorageBanner status={status} />}
        </div>
        <main className="mx-auto max-w-6xl px-4 pt-5 pb-[calc(9rem+env(safe-area-inset-bottom))] lg:px-8 lg:pb-12 print:max-w-none print:p-0!">
          <Switch>
            <Route path="/">{withTrip((d) => <Home data={d} settings={settings} />)}</Route>
            <Route path="/trips"><TripsPage currentId={data?.trip.id} /></Route>
            <Route path="/trips/new"><TripForm settings={settings} /></Route>
            <Route path="/trips/:id/edit">{({ id }) => <EditTrip tripId={id} settings={settings} />}</Route>
            <Route path="/files/:id?">{({ id }) => withTrip((d) => <VaultPage key={d.trip.id} data={d} selectedId={id} />)}</Route>
            <Route path="/border">{withTrip((d) => <BorderPage data={d} />)}</Route>
            <Route path="/border/new/:legId?">{({ legId }) => withTrip((d) => <EntryForm key={legId ?? 'blank'} legId={legId} data={d} />)}</Route>
            <Route path="/border/:id/:edit?">{({ id, edit }) => withTrip((d) => {
              const entry = d.borderEntries.find((e) => e.id === id);
              if (!entry) return <Redirect to="/border" replace />;
              return edit ? <EntryForm key={id} entry={entry} data={d} /> : <BorderSheetPage key={id} entry={entry} data={d} />;
            })}</Route>
            <Route path="/documents/new/:kind">{({ kind }) => withTrip((d) => (DOCUMENT_KINDS.includes(kind as DocumentKind)
              ? <DocumentForm key={kind} kind={kind as DocumentKind} data={d} /> : <Redirect to="/border" replace />))}</Route>
            <Route path="/documents/:id">{({ id }) => withTrip((d) => {
              const doc = d.documents.find((x) => x.id === id);
              return doc ? <DocumentForm key={id} kind={doc.kind} document={doc} data={d} /> : <Redirect to="/border" replace />;
            })}</Route>
            <Route path="/countries/:code">{({ code }) => withTrip((d) => <CountryPage key={code} code={code} data={d} />)}</Route>
            <Route path="/countries/:code/edit">{({ code }) => <CountryEdit code={code} />}</Route>
            <Route path="/watch/new/:kind/:id">{({ kind, id }) => withTrip((d) => <WatchOutForm key={id} scope={{ kind: kind as WatchOut['scope']['kind'], id }} data={d} />)}</Route>
            <Route path="/watch/:id">{({ id }) => withTrip((d) => {
              const item = d.watchOuts.find((w) => w.id === id);
              return item ? <WatchOutForm key={id} watchOut={item} scope={item.scope} data={d} /> : <Redirect to="/" replace />;
            })}</Route>
            <Route path="/checklist">{withTrip((d) => <ChecklistPage key={d.trip.id} data={d} settings={settings} />)}</Route>
            <Route path="/settings"><SettingsPage settings={settings} status={status} refresh={refresh} /></Route>
            <Route path="/settings/offline"><OfflinePage settings={settings} status={status} refresh={refresh} /></Route>
            <Route path="/packet">{withTrip((d) => <PacketPage key={d.trip.id} data={d} />)}</Route>
            <Route path="/settings/ai"><AiPage settings={settings} /></Route>
            <Route path="/settings/backup"><BackupPage /></Route>
            <Route path="/settings/restore"><RestorePage /></Route>
            <Route path="/bookings/*?">{withTrip((d) => <Bookings data={d} settings={settings} />)}</Route>
            <Route><Redirect to="/" replace /></Route>
          </Switch>
        </main>
      </div>

      <nav aria-label="Main" className="pad-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface lg:hidden print:hidden">
        <Tabs className="grid grid-cols-5" itemClass={(on) => `flex min-h-16 flex-col items-center justify-center gap-0.5 border-t-4 text-sm font-semibold ${on ? 'border-ink text-ink' : 'border-transparent text-muted'}`} />
      </nav>
    </div>
  );
}

/** A crash must never look like lost tickets. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="mx-auto max-w-md space-y-4 p-6 pt-16">
        <h1 className="text-2xl font-bold">Something went wrong on this screen</h1>
        <p>Your trips and files are still on this device.</p>
        <Button variant="primary" onClick={() => { location.hash = '/'; location.reload(); }}>Reopen the app</Button>
      </div>
    );
  }
}

function Root() {
  const settings = useSettings();
  useEffect(() => (settings ? followSystemTheme(settings) : undefined), [settings]);
  if (!settings) return null;
  return settings.handOverEntryId ? <HandOver key={settings.handOverEntryId} entryId={settings.handOverEntryId} /> : <Shell settings={settings} />;
}

export function App() {
  return (
    <ErrorBoundary>
      <Router hook={useHashLocation}><Root /></Router>
      <ToastHost />
    </ErrorBoundary>
  );
}
