import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Progress } from '../../db/backup';
import { VaultError } from '../../lib/vault';
import { Field } from '../../ui/controls';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

/** Ready to show. Backup errors are already written for the user. */
export const problemText = (error: unknown): string =>
  error instanceof VaultError ? error.message : `That did not work: ${error instanceof Error ? error.message : 'unknown error'} Nothing was changed.`;

type Props = {
  label: string; value: string; onChange: (value: string) => void; shown: boolean; onShow?: (shown: boolean) => void;
  isNew: boolean; hint?: string; error?: string;
};

export function PassphraseField({ label, value, onChange, shown, onShow, isNew, hint, error }: Props) {
  const Icon = shown ? EyeOff : Eye;
  return (
    <Field label={label} hint={hint} error={error}>
      {(props) => (
        <span className="flex gap-2">
          <input {...props} type={shown ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)}
            autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="control min-w-0 flex-1 font-mono" />
          {onShow && (
            <button type="button" aria-label={shown ? 'Hide passphrase' : 'Show passphrase'} onClick={() => onShow(!shown)}
              className="grid size-12 shrink-0 place-items-center rounded-md border border-muted bg-surface"><Icon size={22} aria-hidden /></button>
          )}
        </span>
      )}
    </Field>
  );
}

const steps = { reading: 'Reading your files', encrypting: 'Locking the backup', checking: 'Checking that it opens', restoring: 'Restoring your files' };

export function useProgress() {
  const [now, setNow] = useState<{ step: keyof typeof steps; done: number; total: number } | null>(null);
  const report: Progress = (step, done, total) => setNow({ step, done, total });
  return { now, report, clear: () => setNow(null) };
}

export function ProgressNote({ now, first }: { now: ReturnType<typeof useProgress>['now']; first: string }) {
  return (
    <div className="space-y-2">
      <p role="status" className="font-semibold">{now ? steps[now.step] : first}. Keep the app open.</p>
      <progress className="h-3 w-full accent-(--accent)" aria-label={now ? steps[now.step] : first} value={now?.done} max={now ? Math.max(1, now.total) : undefined} />
    </div>
  );
}
