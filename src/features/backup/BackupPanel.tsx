import { Link } from 'wouter';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleAlert, CircleCheck } from 'lucide-react';
import { lastChange } from '../../db/backup';
import type { Settings } from '../../db/schema';
import { formatMoment } from '../../lib/time';
import { buttonClass } from '../../ui/controls';

export function BackupPanel({ settings }: { settings: Settings }) {
  const changed = useLiveQuery(lastChange);
  if (changed === undefined) return null;
  const at = settings.lastBackupAt;
  const current = at !== null && changed <= at;
  const Icon = current ? CircleCheck : CircleAlert;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">Backup</h2>
      {changed > 0 && (
        <p className="flex items-start gap-3 rounded-md border border-line bg-surface p-3">
          <Icon size={22} className={`mt-0.5 shrink-0 ${current ? 'text-ok' : 'text-warn'}`} aria-label={current ? 'OK' : 'Needs attention'} />
          <span>
            <span className="block font-bold">{at === null ? 'No backup yet' : `Last backup: ${formatMoment(at)}`}</span>
            <span className="block text-muted">
              {current ? 'Nothing has been added or changed since.' : at === null ? 'If this device is lost, your trips and files are lost with it.' : 'You have added or changed something since then.'}
            </span>
          </span>
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        {changed > 0 && <Link href="/settings/backup" className={buttonClass(current ? 'plain' : 'primary')}>Make a backup</Link>}
        <Link href="/settings/restore" className={buttonClass('plain')}>Restore from a backup</Link>
      </div>
    </section>
  );
}
