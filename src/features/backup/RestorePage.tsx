import { useRef, useState, type FormEvent } from 'react';
import { useLocation } from 'wouter';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileLock2 } from 'lucide-react';
import { openBackup, type OpenBackup } from '../../db/backup';
import { db } from '../../db/db';
import { formatBytes } from '../../lib/files';
import { formatMoment } from '../../lib/time';
import { canEncrypt } from '../../lib/vault';
import { Button, ConfirmButton } from '../../ui/controls';
import { BackLink } from '../../ui/layout';
import { toast } from '../../ui/toast';
import { PassphraseField, ProgressNote, plural, problemText, useProgress } from './parts';

export function RestorePage() {
  const [, go] = useLocation();
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [passphrase, setPassphrase] = useState('');
  const [shown, setShown] = useState(false);
  const [opened, setOpened] = useState<OpenBackup | null>(null);
  const [busy, setBusy] = useState<'' | 'opening' | 'restoring'>('');
  const [problem, setProblem] = useState('');
  const progress = useProgress();
  const here = useLiveQuery(async () => ({ trips: await db.trips.toArray(), documents: await db.documents.count(), files: await db.attachments.count() }));

  const choose = (next: File | undefined) => {
    if (!next) return;
    setFile(next);
    setOpened(null);
    setProblem('');
  };

  const open = async (event: FormEvent) => {
    event.preventDefault();
    if (!file) return setProblem('Choose a backup file first.');
    if (!passphrase) return setProblem('Enter the passphrase for this backup.');
    setProblem('');
    setBusy('opening');
    try {
      setOpened(await openBackup(file, passphrase));
    } catch (error) {
      setProblem(problemText(error));
    } finally {
      setBusy('');
    }
  };

  const restore = async () => {
    if (!opened) return;
    setProblem('');
    setBusy('restoring');
    try {
      await opened.restore(progress.report);
      toast(`Restored ${plural(opened.tables.trips.length, 'trip')}, ${plural(opened.tables.attachments.length, 'attached file')}.`);
      go('/');
    } catch (error) {
      setProblem(problemText(error));
      progress.clear();
      setBusy('');
    }
  };

  const empty = here && here.trips.length === 0 && here.documents === 0;
  return (
    <div className="max-w-xl space-y-5">
      <BackLink href="/settings">Settings</BackLink>
      <h1 className="text-2xl font-bold">Restore from a backup</h1>
      {!canEncrypt() ? <p>This page was not opened over HTTPS, so the browser cannot open a backup. Open the app from its https address.</p> : <>
        {!opened && (
          <form onSubmit={open} noValidate className="space-y-5">
            <p>Choose a <span className="font-mono">.travelvault</span> file. You see what is in it before anything changes.</p>
            {/* No file type filter: phones do not know this one and would grey it out. */}
            <input ref={picker} type="file" hidden data-testid="backup-input" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ''; }} />
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={() => picker.current?.click()}><FileLock2 size={20} aria-hidden />{file ? 'Choose another file' : 'Choose backup file'}</Button>
              {file && <span className="min-w-0"><span className="block font-mono break-all">{file.name}</span><span className="block text-sm text-muted">{formatBytes(file.size)}</span></span>}
            </div>
            <PassphraseField label="Passphrase" value={passphrase} onChange={setPassphrase} shown={shown} onShow={setShown} isNew={false} hint="The one you chose when you made this backup." />
            {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
            <Button type="submit" variant="primary" disabled={busy !== ''}>{busy ? 'Opening…' : 'Open backup'}</Button>
          </form>
        )}
        {opened && busy !== 'restoring' && here && (
          <div className="space-y-5">
            <Contents title={`Backup from ${formatMoment(opened.createdAt)}`} trips={opened.tables.trips.map((t) => t.title)} documents={opened.tables.documents.length} files={opened.tables.attachments.length} />
            {!empty && <Contents title="On this device now" trips={here.trips.map((t) => t.title)} documents={here.documents} files={here.files} />}
            {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
            <div className="flex flex-wrap gap-3">
              {empty ? <Button variant="primary" onClick={restore}>Restore</Button> : (
                <ConfirmButton title="Replace everything on this device?" action="Replace" onConfirm={async () => void restore()}
                  body="All trips, documents, files and settings here are deleted and the backup takes their place. The two are not combined. This cannot be undone.">Replace with this backup</ConfirmButton>
              )}
              <Button onClick={() => { setOpened(null); setPassphrase(''); }}>Cancel</Button>
            </div>
          </div>
        )}
        {busy === 'restoring' && <ProgressNote now={progress.now} first="Restoring your trips" />}
      </>}
    </div>
  );
}

function Contents({ title, trips, documents, files }: { title: string; trips: string[]; documents: number; files: number }) {
  return (
    <section className="rounded-md border border-line bg-surface p-4">
      <h2 className="text-lg font-bold">{title}</h2>
      <p className="text-muted">{plural(trips.length, 'trip')}, {plural(documents, 'document')}, {plural(files, 'attached file')}</p>
      {trips.length > 0 && <ul className="mt-2 list-disc pl-5">{trips.map((t, i) => <li key={i} className="break-words">{t}</li>)}</ul>}
    </section>
  );
}
