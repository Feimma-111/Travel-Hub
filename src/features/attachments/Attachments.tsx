import { useRef, useState } from 'react';
import { Link } from 'wouter';
import { FileText, Image, Maximize2, Plus } from 'lucide-react';
import type { Attachment, AttachmentCategory } from '../../db/schema';
import type { TripData } from '../../lib/hooks';
import { addAttachment, deleteAttachment } from '../../db/repo';
import { documentLabel } from '../../lib/border';
import { countryName } from '../../lib/places';
import { ACCEPTED_FILES, FileError, LARGE_FILE_BYTES, formatBytes } from '../../lib/files';
import { Button, ConfirmButton } from '../../ui/controls';
import { canDisplay } from './canDisplay';

type Owner = Pick<Attachment, 'tripId' | 'ownerType' | 'ownerId'>;

export function AddFiles({ owner, category, label = 'Attach PDF or QR code' }: { owner: Owner; category: AttachmentCategory; label?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const add = async (files: File[]) => {
    setBusy(true);
    const found: string[] = [];
    for (const file of files) {
      try {
        await addAttachment({ ...owner, category, name: file.name || 'Untitled', data: await file.arrayBuffer() }, canDisplay);
      } catch (error) {
        found.push(`${file.name}: ${error instanceof FileError ? error.message : 'It could not be saved. Try again.'}`);
      }
    }
    setProblems(found);
    setBusy(false);
  };

  return (
    <div>
      <input ref={input} type="file" accept={ACCEPTED_FILES} multiple hidden data-testid="file-input"
        onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; void add(files); }} />
      <Button disabled={busy} onClick={() => input.current?.click()}><Plus size={20} aria-hidden />{busy ? 'Saving and checking…' : label}</Button>
      {problems.length > 0 && <ul role="alert" className="mt-2 space-y-1 font-semibold text-danger">{problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </div>
  );
}

export function FileRow({ file, note }: { file: Attachment; note?: string }) {
  const Icon = file.mime === 'application/pdf' ? FileText : Image;
  return (
    <Link href={`/view/${file.id}`} aria-label={`Open ${file.name} full screen`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 p-3">
      <Icon size={24} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{file.name}</span>
        <span className="block text-sm text-muted">
          {note && `${note} · `}{formatBytes(file.size)}
          {file.size > LARGE_FILE_BYTES && <strong className="text-warn"> · Large file, slow to open</strong>}
        </span>
      </span>
      <Maximize2 size={20} className="shrink-0 text-accent" aria-hidden />
    </Link>
  );
}

export function Attachments({ files, owner, category }: { files: Attachment[]; owner: Owner; category: AttachmentCategory }) {
  const [editing, setEditing] = useState(false);
  return (
    <section aria-label="Attached files" className="space-y-3">
      {files.length > 0 && (
        <ul className="divide-y divide-line rounded-md border-2 border-accent bg-surface">
          {files.map((file) => (
            <li key={file.id} className="flex items-center">
              <FileRow file={file} />
              {editing && (
                <span className="pr-3">
                  <ConfirmButton title="Remove this file?" action="Remove" body={`${file.name} will be deleted from this device.`}
                    onConfirm={() => deleteAttachment(file.id)}>Remove</ConfirmButton>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-3">
        <AddFiles owner={owner} category={category} label={files.length ? 'Add another file' : undefined} />
        {files.length > 0 && <Button variant="quiet" onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Remove files'}</Button>}
      </div>
    </section>
  );
}

const categoryLabel: Record<AttachmentCategory, string> = {
  ticket: 'Tickets and QR codes', stay: 'Accommodation', insurance: 'Insurance',
  visa: 'Passports, visas and permits', emergency: 'Emergency scans', misc: 'Other',
};

export function FilesPage({ data }: { data: TripData }) {
  const { trip } = data;
  const attachments = [...data.attachments, ...data.documentFiles];
  const [category, setCategory] = useState<AttachmentCategory>('misc');
  const titles = new Map([
    ...[...data.bookings, ...data.transfers].map((x) => [x.id, x.title] as const),
    ...data.borderEntries.map((e) => [e.id, `Border sheet, ${countryName(e.country)}`] as const),
    ...data.documents.map((d) => [d.id, d.title || documentLabel[d.kind]] as const),
  ]);
  const owner: Owner = { tripId: trip.id, ownerType: 'trip', ownerId: trip.id };
  const tripFiles = attachments.filter((a) => a.ownerType === 'trip');

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Files</h1>
        <p className="text-muted">{attachments.length === 0
          ? 'Nothing here yet. Files you attach to bookings also show up here.'
          : `${attachments.length} saved on this device, ${formatBytes(attachments.reduce((sum, a) => sum + a.size, 0))} in total.`}</p>
      </div>
      {(Object.keys(categoryLabel) as AttachmentCategory[]).map((key) => {
        const list = attachments.filter((a) => a.category === key);
        if (list.length === 0) return null;
        return (
          <section key={key}>
            <h2 className="mb-2 text-lg font-bold">{categoryLabel[key]}</h2>
            <ul className="divide-y divide-line rounded-md border border-line bg-surface">
              {list.map((file) => (
                <li key={file.id} className="flex items-center">
                  <FileRow file={file} note={titles.get(file.ownerId) ?? 'Whole trip'} />
                  {tripFiles.includes(file) && (
                    <span className="pr-3"><ConfirmButton title="Remove this file?" action="Remove" body={`${file.name} will be deleted from this device.`} onConfirm={() => deleteAttachment(file.id)}>Remove</ConfirmButton></span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <section className="space-y-3 border-t border-line pt-5">
        <h2 className="text-lg font-bold">Add a file for the whole trip</h2>
        <label className="block max-w-sm">
          <span className="mb-1 block text-sm font-semibold">Type</span>
          <select className="control" value={category} onChange={(e) => setCategory(e.target.value as AttachmentCategory)}>
            {Object.entries(categoryLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <AddFiles owner={owner} category={category} label="Add file" />
      </section>
    </div>
  );
}
