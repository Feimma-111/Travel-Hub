import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Hand, Lock, LockOpen } from 'lucide-react';
import { db } from '../../db/db';
import { updateSettings } from '../../db/repo';
import { sheetFileIds } from '../../lib/border';
import { useTripData, useWakeLock } from '../../lib/hooks';
import { countryName } from '../../lib/places';
import { Button } from '../../ui/controls';
import { toast } from '../../ui/toast';
import { Viewer } from '../attachments/Viewer';
import { Sheet } from './Sheet';

const LIMITS = 'This hides the rest of the app. It is not a security lock: anyone holding the phone can unlock it. To keep someone in this app, use Guided Access on iPhone or app pinning on Android.';

function AskFirst({ label, title, body, action, onYes, variant = 'primary' }: { label: React.ReactNode; title: string; body: string; action: string; onYes: () => Promise<unknown>; variant?: 'primary' | 'plain' }) {
  const ref = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button variant={variant} onClick={() => ref.current?.showModal()}>{label}</Button>
      <dialog ref={ref} className="w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-5">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-2 text-muted">{body}</p>
        <div className="mt-5 flex justify-end gap-3">
          <Button onClick={() => ref.current?.close()}>Cancel</Button>
          <Button variant="primary" onClick={() => { ref.current?.close(); void onYes(); }}>{action}</Button>
        </div>
      </dialog>
    </>
  );
}

export function HandOverButton({ entryId }: { entryId: string }) {
  return (
    <AskFirst label={<><Hand size={20} aria-hidden />Hand over phone</>} title="Show only this sheet?" body={LIMITS} action="Hand over"
      onYes={() => updateSettings({ handOverEntryId: entryId })} />
  );
}

/**
 * Replaces the whole app until unlocked. The choice is saved, so a restart,
 * the back button or a typed address all lead back here.
 */
export function HandOver({ entryId }: { entryId: string }) {
  const entry = useLiveQuery(async () => (await db.borderEntries.get(entryId)) ?? null, [entryId]);
  const data = useTripData(entry === undefined ? undefined : (entry?.tripId ?? null));
  const [fileId, setFileId] = useState<string | null>(null);
  useWakeLock();
  // A message about another trip must not stay on screen.
  useEffect(() => toast(''), []);
  const unlock = () => updateSettings({ handOverEntryId: null });

  if (entry === undefined || data === undefined) return null;
  if (!entry || !data) {
    return <div className="mx-auto max-w-md space-y-4 p-6 pt-16"><h1 className="text-2xl font-bold">This border sheet was deleted</h1><Button variant="primary" onClick={unlock}>Open the app</Button></div>;
  }
  if (fileId && sheetFileIds(entry, data).has(fileId)) return <Viewer key={fileId} attachmentId={fileId} onClose={() => setFileId(null)} />;

  return (
    <div className="min-h-dvh">
      <header className="pad-top sticky top-0 z-20 bg-bar text-on-bar">
        <h1 className="flex min-h-14 items-center gap-2 px-4 text-lg font-bold"><Lock size={20} aria-hidden />Border papers: {countryName(entry.country)}</h1>
      </header>
      <main className="mx-auto max-w-6xl space-y-6 px-4 pt-5 pb-10">
        <Sheet entry={entry} data={data} open={setFileId} />
        <div className="flex justify-center pt-4">
          <AskFirst variant="plain" label={<><LockOpen size={18} aria-hidden />Unlock</>} title="Open the whole app?" body="Take your phone back first. Your trips, notes and settings become visible again." action="Unlock" onYes={unlock} />
        </div>
      </main>
    </div>
  );
}
