import type { ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Link, useLocation } from 'wouter';
import { Pencil, Phone, Plus } from 'lucide-react';
import { db } from '../../db/db';
import { saveCountryInfo } from '../../db/repo';
import { countryInfoSchema, type CountryInfo } from '../../db/schema';
import { insuranceDocs } from '../../lib/border';
import type { TripData } from '../../lib/hooks';
import { countryName } from '../../lib/places';
import { formatRange } from '../../lib/time';
import { useDraft } from '../../lib/useDraft';
import { forCountry } from '../../lib/watchouts';
import { TextArea, TextField, buttonClass } from '../../ui/controls';
import { BackLink, Facts, FormEnd, Section } from '../../ui/layout';
import { WatchOutList } from '../../ui/WatchOuts';
import { PasteLink } from '../ai/PasteLink';

const NUMBERS: [keyof CountryInfo, string][] = [['emergency', 'Emergency'], ['police', 'Police'], ['ambulance', 'Ambulance'], ['fire', 'Fire']];

export const telHref = (phone: string) => `tel:${phone.replace(/[^+\d]/g, '')}`;

function CallButton({ label, number, urgent = false }: { label: string; number: string; urgent?: boolean }) {
  return (
    <a href={telHref(number)} aria-label={`Call ${label}, ${number}`} className={`flex min-h-16 items-center gap-3 rounded-md border-2 px-4 py-2 ${urgent ? 'border-danger bg-danger-bg text-danger' : 'border-line bg-surface'}`}>
      <Phone size={22} className="shrink-0" aria-hidden />
      <span className="min-w-0"><span className="block text-sm font-semibold">{label}</span><span className="block font-mono text-xl leading-tight font-bold break-words">{number}</span></span>
    </a>
  );
}

/** Numbers first. The app never fills these in, because a wrong one costs time. */
export function EmergencyStrip({ code, data, children }: { code: string; data: TripData; children?: ReactNode }) {
  const info = useLiveQuery(async () => (await db.countryInfo.get(code)) ?? null, [code]);
  if (info === undefined) return null;
  const numbers = info ? NUMBERS.filter(([key]) => info[key]) : [];
  const help = insuranceDocs(code, data.documents).filter((d) => d.emergencyPhone);
  return (
    <section aria-label="Emergency numbers" className="space-y-4">
      {numbers.length === 0 && (
        <div className="rounded-md border border-warn bg-warn-bg p-4">
          <p className="font-bold text-warn">No emergency numbers saved</p>
          <p className="mb-3">Look them up on an official site and save them while you have signal.</p>
          <Link href={`/countries/${code}/edit`} className={buttonClass('plain')}><Plus size={20} aria-hidden />Add numbers</Link>
        </div>
      )}
      {(numbers.length > 0 || info?.embassyPhone || help.length > 0) && (
        <div className="grid grid-cols-2 gap-3">
          {numbers.map(([key, label]) => <CallButton key={key} label={label} number={String(info![key])} urgent />)}
          {info?.embassyPhone && <CallButton label={info.embassyName || 'Embassy or consulate'} number={info.embassyPhone} />}
          {help.map((d) => <CallButton key={d.id} label={`${d.issuer || 'Insurance'} help line`} number={d.emergencyPhone} />)}
        </div>
      )}
      {info && <Facts items={[['Embassy address', info.embassyAddress], ['Currency', info.currency], ['Tipping', info.tipping], ['Plugs', info.plugs]]} />}
      {children}
    </section>
  );
}

export function CountryPage({ code, data }: { code: string; data: TripData }) {
  const stops = data.legs.filter((l) => l.country === code);
  const items = forCountry(code, data.watchOuts, data.legs);
  const sheets = data.borderEntries.filter((e) => e.country === code);
  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{countryName(code)}</h1>
          {stops.map((l) => <p key={l.id} className="text-muted">{[l.city, formatRange(l.arriveDate, l.departDate)].filter(Boolean).join(', ')}</p>)}
        </div>
        <Link href={`/countries/${code}/edit`} className={buttonClass('plain')}><Pencil size={18} aria-hidden />Edit</Link>
      </div>
      <EmergencyStrip code={code} data={data} />
      <Section title="Watch out for">
        {items.length ? <WatchOutList items={items} /> : <p className="text-muted">Nothing noted yet. Add ticket validation rules, common scams, or closing days.</p>}
        <div className="mt-3 flex flex-wrap gap-3">
          <Link href={`/watch/new/country/${code}`} className={buttonClass('plain')}><Plus size={20} aria-hidden />For the whole country</Link>
          {stops.filter((l) => l.city).map((l) => <Link key={l.id} href={`/watch/new/city/${l.id}`} className={buttonClass('plain')}><Plus size={20} aria-hidden />For {l.city}</Link>)}
        </div>
        <PasteLink kind="tips" title="Paste tips" className="mt-3">The AI on your computer turns them into watch-outs, and you choose which ones to keep.</PasteLink>
      </Section>
      {sheets.map((e) => <Link key={e.id} href={`/border/${e.id}`} className={buttonClass('plain')}>Border sheet, {formatRange(e.arriveDate, e.departDate)}</Link>)}
    </div>
  );
}

export function CountryEdit({ code }: { code: string }) {
  const info = useLiveQuery(async () => (await db.countryInfo.get(code)) ?? null, [code]);
  return info === undefined ? null : <CountryForm key={code} info={info ?? countryInfoSchema.parse({ id: code, updatedAt: Date.now() })} />;
}

function CountryForm({ info }: { info: CountryInfo }) {
  const [, go] = useLocation();
  const { draft, patch, failed, onSubmit } = useDraft(() => info, () => ({}));
  const back = () => go(`/countries/${info.id}`, { replace: true });
  const field = (key: Exclude<keyof CountryInfo, 'id' | 'updatedAt'>, label: string, type = 'text', placeholder = '') =>
    <TextField label={label} type={type} placeholder={placeholder} value={draft[key]} onChange={(value) => patch({ [key]: value })} />;
  return (
    <form onSubmit={onSubmit(async (d) => { await saveCountryInfo(d); back(); })} noValidate className="max-w-2xl space-y-7 pb-8">
      <div>
        <BackLink href={`/countries/${info.id}`}>{countryName(info.id)}</BackLink>
        <h1 className="text-2xl font-bold">Emergency and basics</h1>
        <p className="text-muted">Copy numbers from an official site. Travel Hub does not fill them in for you. They are kept for your next trip too.</p>
      </div>
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-lg font-bold">Emergency numbers</legend>
        {NUMBERS.map(([key, label]) => <div key={key}>{field(key as 'emergency', label === 'Emergency' ? 'General emergency' : label, 'tel')}</div>)}
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">Your embassy or consulate</legend>
        {field('embassyName', 'Name')}
        {field('embassyPhone', 'Phone', 'tel')}
        <TextArea label="Address" value={draft.embassyAddress} onChange={(embassyAddress) => patch({ embassyAddress })} />
      </fieldset>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-lg font-bold">Basics</legend>
        {field('currency', 'Currency', 'text', 'What it is, and roughly what 10 of yours buys')}
        {field('tipping', 'Tipping')}
        {field('plugs', 'Plugs', 'text', 'Type and voltage')}
      </fieldset>
      <FormEnd save="Save" failed={failed} cancel={back} />
    </form>
  );
}
