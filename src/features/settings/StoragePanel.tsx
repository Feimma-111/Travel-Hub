import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { formatBytes } from '../../lib/files';
import { readStorageStatus, requestPersistence, type StorageStatus } from '../../lib/storage';
import { Button, buttonClass } from '../../ui/controls';

export function useStorageStatus() {
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const refresh = useCallback(async () => setStatus(await readStorageStatus()), []);
  useEffect(() => {
    void requestPersistence().then(refresh);
    // The first install finishes in the background; look again when it does.
    const again = () => void refresh();
    void navigator.serviceWorker?.ready.then(again);
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, [refresh]);
  return { status, refresh };
}

const HIDE_KEY = 'travel-hub-storage-note-hidden';
const WEEK = 7 * 86_400_000;

/** One quiet reminder. Closing it hides it for a week; Settings always shows the facts. */
export function StorageBanner({ status }: { status: StorageStatus | null }) {
  const [hidden, setHidden] = useState(() => Date.now() - Number(localStorage.getItem(HIDE_KEY) ?? 0) < WEEK);
  if (!status || hidden || status.macApp) return null;
  const iosBrowser = status.ios && !status.installed;
  if (!iosBrowser && status.persisted !== false) return null;
  return (
    <div className="flex items-start gap-3 border-b border-line bg-surface px-4 py-2 text-sm">
      <p className="flex-1 py-1.5">
        {iosBrowser
          ? <><strong>Add this app to your Home Screen before you add trips.</strong> Tap Share, then Add to Home Screen. The installed app keeps its own data, and Safari can clear this copy.</>
          : <><strong>Your browser may clear this data if space runs low.</strong> Install the app to protect it, and <Link href="/settings/backup" className="font-semibold text-accent underline">make a backup</Link>.</>}
      </p>
      <button type="button" aria-label="Hide for a week" className="grid size-10 shrink-0 place-items-center"
        onClick={() => { localStorage.setItem(HIDE_KEY, String(Date.now())); setHidden(true); }}><X size={18} aria-hidden /></button>
    </div>
  );
}

export function Row({ ok, title, detail }: { ok: boolean; title: string; detail: ReactNode }) {
  const Icon = ok ? CircleCheck : CircleAlert;
  return (
    <li className="flex items-start gap-3 p-3">
      <Icon size={22} className={`mt-0.5 shrink-0 ${ok ? 'text-ok' : 'text-warn'}`} aria-label={ok ? 'OK' : 'Needs attention'} />
      <span><span className="block font-bold">{title}</span><span className="block text-muted">{detail}</span></span>
    </li>
  );
}

/** Whether the app itself opens offline and keeps its data. */
export function StorageRows({ status }: { status: StorageStatus }) {
  return (
    <>
      {!status.secure && <Row ok={false} title="Offline mode is off" detail="This page was not opened over HTTPS, so the browser will not save it for offline use." />}
      <Row ok={status.shellCached} title={status.shellCached ? 'App opens offline' : 'App is not saved for offline use yet'}
        detail={status.shellCached ? 'All app files are saved on this device.' : 'Stay online for a moment, then reopen the app.'} />
      {status.macApp ? <Row ok title="Stored on this Mac" detail="macOS leaves it alone unless the disk is almost full, so keep a backup too." /> : <Row ok={status.persisted === true} title={status.persisted ? 'Data is protected' : 'Data is not protected'}
        detail={status.persisted ? 'The browser will not clear it to free up space.' : 'The browser may clear it if space runs low. Installing the app usually fixes this.'} />}
      <Row ok={status.installed} title={status.installed ? 'Installed' : 'Not installed'}
        detail={status.installed ? 'Running as an app.' : status.ios ? 'In Safari, tap Share, then Add to Home Screen.' : 'Use Install in your browser’s menu.'} />
    </>
  );
}

export function StoragePanel({ status, refresh }: { status: StorageStatus | null; refresh: () => Promise<void> }) {
  const [asked, setAsked] = useState(false);
  if (!status) return null;
  const share = status.usage !== null && status.quota ? status.usage / status.quota : null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">Offline and storage</h2>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        <StorageRows status={status} />
        {status.usage !== null && status.quota !== null && (
          <li className="p-3">
            <p className="font-bold">{formatBytes(status.usage)} used of about {formatBytes(status.quota)}</p>
            <div className="mt-2 h-2 overflow-hidden rounded-full border border-line bg-sunken" aria-hidden>
              <div className="h-full bg-accent" style={{ width: `${Math.max(1, (share ?? 0) * 100)}%` }} />
            </div>
          </li>
        )}
      </ul>
      <Link href="/settings/offline" className={buttonClass('primary')}>Check that everything opens offline</Link>
      {status.persisted === false && !status.macApp && (
        <>
          <Button onClick={async () => { await requestPersistence(); await refresh(); setAsked(true); }}>Ask the browser to protect data</Button>
          {asked && <p role="status" className="text-muted">The browser said no for now. Install the app, open it a few times, then ask again.</p>}
        </>
      )}
    </section>
  );
}
