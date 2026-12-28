import { useState } from 'react';
import { Link, useLocation } from 'wouter';
import { useLiveQuery } from 'dexie-react-hooks';
import { CircleAlert, Info, Maximize2, Search, ShieldCheck } from 'lucide-react';
import { db } from '../../db/db';
import { deleteAttachment, parseTags, saveFileDetails } from '../../db/repo';
import type { Attachment, AttachmentCategory } from '../../db/schema';
import { documentLabel } from '../../lib/border';
import { categoryLabel, fileWarnings, matches, searchText, type Warning } from '../../lib/fileSearch';
import { formatBytes } from '../../lib/files';
import type { TripData } from '../../lib/hooks';
import { countryName } from '../../lib/places';
import { formatMoment } from '../../lib/time';
import { useDraft, type Errors } from '../../lib/useDraft';
import { Button, ConfirmButton, Segmented, TextField, buttonClass } from '../../ui/controls';
import { BackLink, Facts, FormEnd } from '../../ui/layout';
import { toast } from '../../ui/toast';
import { AddFiles } from './Attachments';
import { confirmFile } from './confirm';
import { Preview } from './Preview';

const categories = Object.keys(categoryLabel) as AttachmentCategory[];

type Owner = { name: string; href: string; more?: string[] };
type VaultFile = { file: Attachment; owner: string; href: string; trip: string; text: string };

/** Every file on this device, with the name of whatever it belongs to. */
function useVault(tripId: string): VaultFile[] | undefined {
  return useLiveQuery(async () => {
    const [files, trips, bookings, transfers, entries, documents] = await Promise.all([
      db.attachments.toArray(), db.trips.toArray(), db.bookings.toArray(), db.transfers.toArray(), db.borderEntries.toArray(), db.documents.toArray(),
    ]);
    const owners = new Map<string, Owner>([
      ...trips.map((t): [string, Owner] => [t.id, { name: 'Whole trip', href: '' }]),
      ...bookings.map((b): [string, Owner] => [b.id, { name: b.title, href: `/bookings/${b.id}`, more: [b.reference, b.operator, b.ticketNumber] }]),
      ...transfers.map((t): [string, Owner] => [t.id, { name: t.title, href: `/bookings/transfer/${t.id}` }]),
      ...entries.map((e): [string, Owner] => [e.id, { name: `Border sheet, ${countryName(e.country)}`, href: `/border/${e.id}` }]),
      ...documents.map((d): [string, Owner] => [d.id, { name: d.title || documentLabel[d.kind], href: `/documents/${d.id}`, more: [documentLabel[d.kind], d.issuer, d.holder] }]),
    ]);
    const titles = new Map(trips.map((t) => [t.id, t.title]));
    return files.sort((a, b) => b.createdAt - a.createdAt).map((file) => {
      const owner = owners.get(file.ownerId) ?? { name: 'Whole trip', href: '' };
      const trip = file.tripId ? (titles.get(file.tripId) ?? '') : '';
      return {
        file, owner: owner.name, trip,
        // Pages of another trip only open while that trip is the current one.
        href: file.tripId === null || file.tripId === tripId ? owner.href : '',
        text: searchText(file, [owner.name, trip, ...(owner.more ?? [])]),
      };
    });
  }, [tripId]);
}

const Warnings = ({ list }: { list: Warning[] }) => list.map((w) => (
  <span key={w.text} className={`flex items-center gap-1 text-sm font-semibold ${w.level === 'critical' ? 'text-danger' : 'text-warn'}`}>
    <CircleAlert size={16} className="shrink-0" aria-hidden />{w.text}
  </span>
));

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-muted bg-surface px-4 text-[0.9375rem] font-semibold aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-surface">{children}</button>
  );
}

type Filter = { category: AttachmentCategory | null; tag: string | null; problems: boolean };
const everything: Filter = { category: null, tag: null, problems: false };

export function VaultPage({ data, selectedId }: { data: TripData; selectedId?: string }) {
  const vault = useVault(data.trip.id);
  const selected = vault?.find((v) => v.file.id === selectedId);
  return (
    <div className="lg:grid lg:grid-cols-[minmax(24rem,1.2fr)_minmax(22rem,1fr)] lg:gap-8">
      <div className={selectedId ? 'hidden lg:block' : ''}>{vault && <VaultList vault={vault} data={data} selectedId={selectedId} />}</div>
      {selectedId && vault && (
        <div className="lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto lg:px-1">
          {selected ? <FileDetails key={selectedId} item={selected} /> : <div className="space-y-3"><BackLink href="/files" className="lg:hidden">Files</BackLink><p>This file is no longer on this device.</p></div>}
        </div>
      )}
    </div>
  );
}

function VaultList({ vault, data, selectedId }: { vault: VaultFile[]; data: TripData; selectedId?: string }) {
  const { trip } = data;
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'trip' | 'all'>('trip');
  const [filter, setFilter] = useState<Filter>(everything);
  const [category, setCategory] = useState<AttachmentCategory>('misc');

  const here = scope === 'all' ? vault : vault.filter((v) => v.file.tripId === trip.id || v.file.tripId === null);
  const elsewhere = vault.length > vault.filter((v) => v.file.tripId === trip.id || v.file.tripId === null).length;
  const problems = here.filter((v) => fileWarnings(v.file).length > 0).length;
  const tags = [...new Set(here.flatMap((v) => v.file.tags))].sort((a, b) => a.localeCompare(b));
  const shown = here.filter((v) => matches(v.text, query)
    && (!filter.category || v.file.category === filter.category) && (!filter.tag || v.file.tags.includes(filter.tag))
    && (!filter.problems || fileWarnings(v.file).length > 0));
  const filtered = query.trim() !== '' || filter !== everything;
  const toggle = (next: Filter, on: boolean) => setFilter(on ? everything : next);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Files</h1>
        <p className="text-muted">{here.length === 0
          ? 'Nothing here yet. Files you attach to bookings and documents also show up here.'
          : `${here.length} saved on this device, ${formatBytes(here.reduce((sum, v) => sum + v.file.size, 0))} in total.`}</p>
      </div>
      {elsewhere && <div className="max-w-sm"><Segmented label="Show files from" value={scope} onChange={(next) => { setScope(next); setFilter(everything); }} options={[['trip', 'This trip'], ['all', 'Every trip']]} /></div>}
      {here.length > 0 && (
        <div className="space-y-3">
          <label className="relative block">
            <span className="mb-1 block text-sm font-semibold">Search</span>
            <Search size={20} className="pointer-events-none absolute bottom-3.5 left-3 text-muted" aria-hidden />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, booking, reference or tag" autoComplete="off" spellCheck={false} className="control pl-10!" />
          </label>
          <div role="group" aria-label="Filter" className="flex flex-wrap gap-2">
            {problems > 0 && <Chip on={filter.problems} onClick={() => toggle({ ...everything, problems: true }, filter.problems)}><CircleAlert size={16} aria-hidden />Needs a look ({problems})</Chip>}
            {categories.map((key) => {
              const count = here.filter((v) => v.file.category === key).length;
              return count > 0 && <Chip key={key} on={filter.category === key} onClick={() => toggle({ ...everything, category: key }, filter.category === key)}>{categoryLabel[key]} ({count})</Chip>;
            })}
            {tags.map((tag) => <Chip key={`#${tag}`} on={filter.tag === tag} onClick={() => toggle({ ...everything, tag }, filter.tag === tag)}>#{tag}</Chip>)}
          </div>
          {filtered && (
            <p role="status" className="flex flex-wrap items-center gap-x-3 font-semibold">
              {shown.length === 0 ? 'No file matches.' : `${shown.length} of ${here.length} shown`}
              <Button variant="quiet" onClick={() => { setQuery(''); setFilter(everything); }}>Show all</Button>
            </p>
          )}
        </div>
      )}
      {shown.length > 0 && (
        <ul aria-label="Files" className="divide-y divide-line rounded-md border border-line bg-surface">
          {shown.map(({ file, owner, trip: from }) => (
            <li key={file.id} className={`flex items-center ${file.id === selectedId ? 'outline-2 -outline-offset-2 outline-accent' : ''}`}>
              <Link href={`/view/${file.id}`} aria-label={`Open ${file.name} full screen`} className="flex min-w-0 flex-1 items-center gap-3 p-3">
                <Preview file={file} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-bold break-words">{file.name}</span>
                  <span className="block text-sm text-muted">{owner} · {formatBytes(file.size)}{scope === 'all' && from && ` · ${from}`}</span>
                  <Warnings list={fileWarnings(file)} />
                  {file.tags.length > 0 && <span className="block text-sm font-semibold">{file.tags.map((t) => `#${t}`).join(' ')}</span>}
                </span>
                <Maximize2 size={20} className="shrink-0 text-accent" aria-hidden />
              </Link>
              <Link href={`/files/${file.id}`} aria-label={`Details of ${file.name}`} className="grid size-14 shrink-0 place-items-center text-accent"><Info size={22} aria-hidden /></Link>
            </li>
          ))}
        </ul>
      )}
      <Link href="/settings/offline" className={buttonClass('plain')}><ShieldCheck size={20} aria-hidden />Check that files open offline</Link>
      <section className="space-y-3 border-t border-line pt-5">
        <h2 className="text-lg font-bold">Add a file for the whole trip</h2>
        <CategorySelect value={category} onChange={setCategory} />
        <AddFiles owner={{ tripId: trip.id, ownerType: 'trip', ownerId: trip.id }} category={category} label="Add file" />
      </section>
    </div>
  );
}

function CategorySelect({ value, onChange }: { value: AttachmentCategory; onChange: (value: AttachmentCategory) => void }) {
  return (
    <label className="block max-w-sm">
      <span className="mb-1 block text-sm font-semibold">Type</span>
      <select className="control" value={value} onChange={(e) => onChange(e.target.value as AttachmentCategory)}>
        {categories.map((key) => <option key={key} value={key}>{categoryLabel[key]}</option>)}
      </select>
    </label>
  );
}

type Draft = { name: string; category: AttachmentCategory; tags: string };
const check = (d: Draft): Errors => (d.name.trim() ? {} : { name: 'Give the file a name' });

function FileDetails({ item: { file, owner, href, trip } }: { item: VaultFile }) {
  const [, go] = useLocation();
  const [checking, setChecking] = useState(false);
  const { draft, patch, errors, failed, onSubmit } = useDraft<Draft>(() => ({ name: file.name, category: file.category, tags: file.tags.join(', ') }), check);
  const back = () => go('/files', { replace: true });

  const recheck = async () => {
    setChecking(true);
    try {
      toast((await confirmFile(file)) === 'ok' ? 'It opens from this device.' : 'It does not open. Add it again from the original.');
    } catch {
      toast('The PDF viewer did not load. Go online, reopen the app and try again.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <article className="space-y-6 pb-8">
      <div>
        <BackLink href="/files" className="lg:hidden">Files</BackLink>
        <h1 className="text-2xl font-bold break-words">{file.name}</h1>
      </div>
      <Link href={`/view/${file.id}`} aria-label={`Open ${file.name} full screen`} className="block"><Preview file={file} large /></Link>
      <Warnings list={fileWarnings(file)} />
      <Facts items={[
        ['Belongs to', href ? <Link href={href} className="text-accent underline underline-offset-4">{owner}</Link> : owner], ['Trip', trip || 'All trips'],
        ['Size', formatBytes(file.size)], ['Added', formatMoment(file.createdAt)],
        ['Last checked', file.checked ? formatMoment(file.checked.at) : 'Not yet'],
      ]} />
      <Button onClick={recheck} disabled={checking}><ShieldCheck size={20} aria-hidden />{checking ? 'Opening…' : 'Check it now'}</Button>
      <form noValidate className="space-y-4 border-t border-line pt-5"
        onSubmit={onSubmit(async (d) => { await saveFileDetails(file.id, { name: d.name, category: d.category, tags: parseTags(d.tags) }); toast('Saved.'); back(); })}>
        <TextField label="Name" value={draft.name} onChange={(name) => patch({ name })} error={errors.name} />
        <CategorySelect value={draft.category} onChange={(category) => patch({ category })} />
        <TextField label="Tags" value={draft.tags} onChange={(tags) => patch({ tags })} hint="Separate them with commas, such as: visa, printed" autoCapitalize="none" />
        <FormEnd save="Save" failed={failed} cancel={back} />
      </form>
      <div className="border-t border-line pt-5">
        <ConfirmButton title="Delete this file?" action="Delete" body={`${file.name} will be deleted from this device${href ? `, and from ${owner}` : ''}. It cannot be undone.`}
          onConfirm={async () => { await deleteAttachment(file.id); back(); }}>Delete file</ConfirmButton>
      </div>
    </article>
  );
}
