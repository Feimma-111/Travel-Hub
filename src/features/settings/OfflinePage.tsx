import { useCallback, useEffect, useState } from 'react';
import { Link } from 'wouter';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react';
import { lastChange } from '../../db/backup';
import { db } from '../../db/db';
import type { Attachment, Settings } from '../../db/schema';
import { fileWarnings } from '../../lib/fileSearch';
import { formatBytes } from '../../lib/files';
import type { StorageStatus } from '../../lib/storage';
import { formatMoment } from '../../lib/time';
import { Button, buttonClass } from '../../ui/controls';
import { BackLink } from '../../ui/layout';
import { confirmFile } from '../attachments/confirm';
import { Row, StorageRows } from './StoragePanel';

const LOW_SPACE = 200 * 1024 * 1024;
const files = (n: number) => `${n} file${n === 1 ? '' : 's'}`;

type Run = { state: 'running'; done: number; total: number } | { state: 'done'; at: number; viewerFailed: boolean };

/** Opens every saved file for real. Nothing here is taken on trust from an earlier run. */
export function OfflinePage({ settings, status, refresh }: { settings: Settings; status: StorageStatus | null; refresh: () => Promise<void> }) {
  const [run, setRun] = useState<Run>({ state: 'running', done: 0, total: 0 });
  const all = useLiveQuery(() => db.attachments.toArray());
  const changed = useLiveQuery(lastChange);

  const start = useCallback(async () => {
    const list = await db.attachments.toArray();
    setRun({ state: 'running', done: 0, total: list.length });
    let viewerFailed = false;
    for (const [i, file] of list.entries()) {
      await confirmFile(file).catch(() => { viewerFailed = true; });
      setRun({ state: 'running', done: i + 1, total: list.length });
    }
    await refresh();
    setRun({ state: 'done', at: Date.now(), viewerFailed });
  }, [refresh]);
  useEffect(() => { void start(); }, [start]);

  if (!status || !all || changed === undefined) return null;
  const bad = all.filter((f) => f.checked && f.checked.result !== 'ok');
  const unchecked = all.filter((f) => !f.checked);
  const large = all.filter((f) => fileWarnings(f).some((w) => w.text.startsWith('Large')));
  const size = all.reduce((sum, f) => sum + f.size, 0);
  const free = status.usage !== null && status.quota !== null ? status.quota - status.usage : null;
  const backedUp = changed === 0 || (settings.lastBackupAt !== null && changed <= settings.lastBackupAt);
  const running = run.state === 'running';
  const viewerFailed = run.state === 'done' && run.viewerFailed;
  // Only what stops something from opening. The rest is advice.
  const blockers = [!status.shellCached, bad.length > 0, unchecked.length > 0 || viewerFailed].filter(Boolean).length;

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <BackLink href="/settings">Settings</BackLink>
        <h1 className="text-2xl font-bold">Offline check</h1>
      </div>
      <div role="status" className={`flex items-start gap-3 rounded-md border-2 p-4 ${running ? 'border-line bg-surface' : blockers ? 'border-warn bg-warn-bg' : 'border-ok bg-surface'}`}>
        {running ? <LoaderCircle size={28} className="shrink-0 animate-spin" aria-hidden /> : blockers ? <CircleAlert size={28} className="shrink-0 text-warn" aria-hidden /> : <CircleCheck size={28} className="shrink-0 text-ok" aria-hidden />}
        <div>
          <p className="text-xl leading-tight font-bold">
            {running ? (run.total ? `Opening file ${Math.min(run.done + 1, run.total)} of ${run.total}` : 'Checking') : blockers ? 'Not ready for no signal yet' : 'Ready for no signal'}
          </p>
          {!running && <p className="text-muted">Checked {formatMoment(run.at)}</p>}
        </div>
      </div>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        <FilesRow total={all.length} bad={bad} unchecked={unchecked} running={running} viewerFailed={viewerFailed} />
        <StorageRows status={status} />
        <Row ok={free === null || free > LOW_SPACE} title={`${files(all.length)}, ${formatBytes(size)}`}
          detail={[free === null ? '' : `About ${formatBytes(free)} is free for more.`, large.length ? `Slow to open because of their size: ${large.map((f) => f.name).join(', ')}.` : ''].filter(Boolean).join(' ')} />
        <Row ok={backedUp} title={backedUp ? 'Backup is up to date' : settings.lastBackupAt ? 'Changed since the last backup' : 'No backup yet'}
          detail={changed === 0 ? 'There is nothing to back up yet.' : settings.lastBackupAt ? `Last backup: ${formatMoment(settings.lastBackupAt)}.` : 'If this device is lost, your trips and files are lost with it.'} />
      </ul>
      <div className="flex flex-wrap gap-3">
        <Button variant="primary" disabled={running} onClick={start}>Check again</Button>
        {!backedUp && <Link href="/settings/backup" className={buttonClass('plain')}>Make a backup</Link>}
      </div>
      <p className="text-muted">To be completely sure, turn on airplane mode, close the app and open a ticket.</p>
    </div>
  );
}

function FilesRow({ total, bad, unchecked, running, viewerFailed }: { total: number; bad: Attachment[]; unchecked: Attachment[]; running: boolean; viewerFailed: boolean }) {
  if (total === 0) return <Row ok title="No files saved yet" detail="Attach your tickets, then check again." />;
  if (viewerFailed) return <Row ok={false} title="The PDF viewer did not load" detail="Go online, close the app, open it again and repeat this check." />;
  if (bad.length > 0) {
    return (
      <Row ok={false} title={`${files(bad.length)} will not open`}
        detail={<>Add {bad.length === 1 ? 'it' : 'them'} again from the original: {bad.map((f, i) => <span key={f.id}>{i > 0 && ', '}<Link href={`/files/${f.id}`} className="font-semibold text-accent underline underline-offset-4">{f.name}</Link></span>)}</>} />
    );
  }
  if (unchecked.length > 0) return <Row ok={false} title={running ? 'Opening every file' : `${files(unchecked.length)} not checked`} detail={running ? 'Keep the app open.' : 'Check again.'} />;
  return <Row ok title={total === 1 ? 'Your file opens offline' : `All ${total} files open offline`} detail="Each one was read from this device and opened." />;
}
