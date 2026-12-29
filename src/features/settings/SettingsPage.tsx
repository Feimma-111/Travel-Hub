import { updateSettings } from '../../db/repo';
import type { Limits, Settings } from '../../db/schema';
import type { StorageStatus } from '../../lib/storage';
import { Field, Segmented, Switch } from '../../ui/controls';
import { ZoneSelect } from '../../ui/place-fields';
import { AiPanel } from '../ai/AiPage';
import { BackupPanel } from '../backup/BackupPanel';
import { StoragePanel } from './StoragePanel';

const limitFields: [keyof Limits, string, string][] = [
  ['domestic', 'Domestic flight or ferry', 'Same country throughout'],
  ['border', 'Border crossing', 'Any flight or ferry that changes country'],
  ['ground', 'Train, bus or shuttle', 'Between two ground legs'],
];

export function SettingsPage({ settings, status, refresh }: { settings: Settings; status: StorageStatus | null; refresh: () => Promise<void> }) {
  return (
    <div className="max-w-2xl space-y-8">
      <h1 className="text-2xl font-bold">Settings</h1>

      <BackupPanel settings={settings} />

      <StoragePanel status={status} refresh={refresh} />

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Display</h2>
        <Segmented label="Theme" value={settings.theme} onChange={(theme) => updateSettings({ theme })}
          options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} />
        <Switch label="High contrast" hint="Easier to read in bright sun" checked={settings.highContrast} onChange={(highContrast) => updateSettings({ highContrast })} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Time</h2>
        <p className="text-muted">Times are always local to where they happen. Home time can show as a second line.</p>
        <ZoneSelect label="Home time zone" value={settings.homeTz} onChange={(homeTz) => updateSettings({ homeTz })} />
        <Switch label="Show home time" checked={settings.showHomeTime} onChange={(showHomeTime) => updateSettings({ showHomeTime })} />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">Tight connection limits</h2>
        <p className="text-muted">Any shorter gap is flagged.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {limitFields.map(([key, label, hint]) => (
            <Field key={key} label={label} hint={hint}>
              {(props) => (
                <span className="flex items-center gap-2">
                  <input {...props} type="number" inputMode="numeric" min={0} max={1440} step={5} defaultValue={settings.limits[key]} className="control font-mono"
                    onBlur={(e) => {
                      const value = Math.min(1440, Math.max(0, Math.round(e.target.valueAsNumber)));
                      if (Number.isNaN(value)) e.target.value = String(settings.limits[key]);
                      else void updateSettings({ limits: { ...settings.limits, [key]: value } });
                    }} />
                  min
                </span>
              )}
            </Field>
          ))}
        </div>
      </section>

      <AiPanel settings={settings} />
    </div>
  );
}
