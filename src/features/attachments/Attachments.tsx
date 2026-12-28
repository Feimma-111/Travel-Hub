import { useRef, useState } from 'react';
import { Link } from 'wouter';
import { FileText, Image, Maximize2, Plus } from 'lucide-react';
import type { Attachment, AttachmentCategory } from '../../db/schema';
import { addAttachment, deleteAttachment } from '../../db/repo';
import { fileWarnings } from '../../lib/fileSearch';
import { ACCEPTED_FILES, FileError, formatBytes } from '../../lib/files';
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

function FileRow({ file }: { file: Attachment }) {
  const Icon = file.mime === 'application/pdf' ? FileText : Image;
  return (
    <Link href={`/view/${file.id}`} aria-label={`Open ${file.name} full screen`} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 p-3">
      <Icon size={24} className="shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{file.name}</span>
        <span className="block text-sm text-muted">
          {formatBytes(file.size)}
          {fileWarnings(file).map((w) => <strong key={w.text} className={w.level === 'critical' ? 'text-danger' : 'text-warn'}> · {w.text}</strong>)}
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
