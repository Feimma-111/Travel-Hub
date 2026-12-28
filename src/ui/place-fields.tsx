import { useMemo } from 'react';
import { Field } from './controls';
import { allZones, countries, zonesFor } from '../lib/places';
import { zoneCity } from '../lib/time';

export function CountrySelect({ value, onChange, error, label = 'Country', suggested = [] }: { value: string; onChange: (code: string) => void; error?: string; label?: string; suggested?: string[] }) {
  const first = countries.filter((c) => suggested.includes(c.code));
  return (
    <Field label={label} error={error}>
      {(props) => (
        <select {...props} value={value} onChange={(e) => onChange(e.target.value)} className="control">
          <option value="">Not set</option>
          {first.length > 0 && <optgroup label="This trip">{first.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>}
          <optgroup label="All countries">{countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}</optgroup>
        </select>
      )}
    </Field>
  );
}

/** Zones for the chosen country come first. A native list works one-handed. */
export function ZoneSelect({ value, onChange, country = '', error, hint, label = 'Time zone' }: { value: string; onChange: (tz: string) => void; country?: string; error?: string; hint?: string; label?: string }) {
  const local = useMemo(() => zonesFor(country), [country]);
  const known = allZones.includes(value) || local.includes(value);
  return (
    <Field label={label} error={error} hint={hint}>
      {(props) => (
        <select {...props} value={value} onChange={(e) => onChange(e.target.value)} className="control">
          <option value="" disabled>Choose…</option>
          {!known && value && <option value={value}>{value}</option>}
          {local.length > 0 && <optgroup label="In this country">{local.map((z) => <option key={z} value={z}>{zoneCity(z)}</option>)}</optgroup>}
          <optgroup label="All time zones">{allZones.map((z) => <option key={z} value={z}>{z.replaceAll('_', ' ')}</option>)}</optgroup>
        </select>
      )}
    </Field>
  );
}
