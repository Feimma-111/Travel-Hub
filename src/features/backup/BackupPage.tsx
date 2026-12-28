import { useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { CircleAlert, CircleCheck, Download } from 'lucide-react';
import { createBackup, markBackedUp, type Backup } from '../../db/backup';
import { formatBytes } from '../../lib/files';
import { saveFile } from '../../lib/saveFile';
import { GOOD_PASSPHRASE, MIN_PASSPHRASE, canEncrypt, suggestPassphrase } from '../../lib/vault';
import { Button, CopyCode, buttonClass } from '../../ui/controls';
import { BackLink } from '../../ui/layout';
import { PassphraseField, ProgressNote, plural, problemText, useProgress } from './parts';

export function BackupPage() {
  const [backup, setBackup] = useState<Backup | null>(null);
  return (
    <div className="max-w-xl space-y-5">
      <BackLink href="/settings">Settings</BackLink>
      <h1 className="text-2xl font-bold">Make a backup</h1>
      {!canEncrypt() ? <p>This page was not opened over HTTPS, so the browser cannot lock a backup. Open the app from its https address.</p>
        : backup ? <SaveBackup backup={backup} /> : <MakeBackup onMade={setBackup} />}
    </div>
  );
}

function MakeBackup({ onMade }: { onMade: (backup: Backup) => void }) {
  const [passphrase, setPassphrase] = useState('');
  const [again, setAgain] = useState('');
  const [shown, setShown] = useState(false);
  const [suggested, setSuggested] = useState('');
  const [stored, setStored] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const progress = useProgress();

  const length = [...passphrase].length;
  const errors = {
    passphrase: length < MIN_PASSPHRASE ? `Use at least ${MIN_PASSPHRASE} characters.` : '',
    // What you can read on screen does not need typing twice.
    again: !shown && again !== passphrase ? 'The two do not match.' : '',
    stored: stored ? '' : 'Save the passphrase first, then tick this.',
  };

  const suggest = () => {
    const next = suggestPassphrase();
    setPassphrase(next);
    setSuggested(next);
    setShown(true);
    setStored(false);
  };

  const make = async (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    if (Object.values(errors).some(Boolean)) {
      requestAnimationFrame(() => document.querySelector<HTMLElement>('form [aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    setProblem('');
    try {
      onMade(await createBackup(passphrase, progress.report));
    } catch (error) {
      setProblem(problemText(error));
      progress.clear();
      setBusy(false);
    }
  };

  if (busy) return <ProgressNote now={progress.now} first="Locking the backup" />;
  return (
    <form onSubmit={make} noValidate className="space-y-5">
      <p>One locked file with every trip, document, ticket and setting. Use it to recover from a lost phone, or to move to another device.</p>
      <div className="space-y-3">
        <PassphraseField label="Passphrase" value={passphrase} onChange={(v) => { setPassphrase(v); setStored(false); }} shown={shown} onShow={setShown} isNew
          error={tried ? errors.passphrase : ''}
          hint={length >= MIN_PASSPHRASE && length < GOOD_PASSPHRASE ? `This one can be guessed by a computer. ${GOOD_PASSPHRASE} characters or more is much safer.` : `Best with ${GOOD_PASSPHRASE} characters or more. A few unrelated words work well.`} />
        {!shown && <PassphraseField label="Type it again" value={again} onChange={setAgain} shown={false} isNew error={tried ? errors.again : ''} />}
        <Button onClick={suggest}>Suggest one for me</Button>
        {suggested !== '' && suggested === passphrase && <CopyCode label="Passphrase" value={suggested} />}
      </div>
      <div className="space-y-2 rounded-md border border-warn bg-warn-bg p-4">
        <p className="font-bold text-warn">There is no password reset</p>
        <p>Without the passphrase, nobody can open this backup. Keep it in a password manager or on paper, not only in this app.</p>
        <label className="flex min-h-12 cursor-pointer items-center gap-3">
          <input type="checkbox" checked={stored} onChange={(e) => setStored(e.target.checked)} aria-invalid={tried && errors.stored ? true : undefined}
            aria-describedby={tried && errors.stored ? 'stored-note' : undefined} className="size-7 shrink-0 accent-(--accent)" />
          <span className="font-semibold">I have saved the passphrase</span>
        </label>
        {tried && errors.stored && <p id="stored-note" className="text-sm font-semibold text-danger">{errors.stored}</p>}
      </div>
      {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
      <Button type="submit" variant="primary">Make backup</Button>
    </form>
  );
}

function SaveBackup({ backup }: { backup: Backup }) {
  const [stage, setStage] = useState<'ready' | 'sent' | 'done'>('ready');
  const save = async () => {
    if ((await saveFile(backup.file)) === 'sent') setStage('sent');
  };
  const confirm = async () => {
    await markBackedUp(backup.createdAt);
    setStage('done');
  };
  const saveButton = (variant: 'primary' | 'plain', label: string) => <Button variant={variant} onClick={save}><Download size={20} aria-hidden />{label}</Button>;
  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-md border border-line bg-surface p-4">
        <CircleCheck size={24} className="mt-0.5 shrink-0 text-ok" aria-hidden />
        <div className="min-w-0">
          <p role="status" className="font-bold">The backup is ready and opens correctly</p>
          <p className="font-mono text-sm break-all">{backup.file.name}</p>
          <p className="text-muted">{formatBytes(backup.file.size)}, {plural(backup.files, 'attached file')}</p>
        </div>
      </div>
      {backup.unreadable.length > 0 && (
        <div className="flex items-start gap-3 rounded-md border border-warn bg-warn-bg p-4">
          <CircleAlert size={24} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          <p><strong className="text-warn">Not in the backup, because this device can no longer read {backup.unreadable.length === 1 ? 'it' : 'them'}:</strong> {backup.unreadable.join(', ')}. Add {backup.unreadable.length === 1 ? 'it' : 'them'} again from the original, then make a new backup.</p>
        </div>
      )}
      {stage === 'ready' && <>
        <p>Keep it somewhere other than this device, such as a cloud drive or your computer.</p>
        {saveButton('primary', 'Save the file')}
      </>}
      {stage === 'sent' && <>
        <p className="text-lg font-bold">Look for the file where you saved it. Is it there?</p>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" onClick={confirm}>Yes, it is saved</Button>
          {saveButton('plain', 'Save it again')}
        </div>
      </>}
      {stage === 'done' && <>
        <p>To open it on another device, open Travel Hub there and choose <strong>Restore from a backup</strong>.</p>
        <Link href="/settings" className={buttonClass('primary')}>Done</Link>
      </>}
    </div>
  );
}
