import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { toast } from './toast';

const buttonStyles = {
  primary: 'bg-accent text-on-accent border-accent',
  plain: 'bg-surface text-ink border-muted',
  quiet: 'bg-transparent text-accent border-transparent',
  danger: 'bg-surface text-danger border-danger',
};

export const buttonClass = (variant: keyof typeof buttonStyles = 'plain', extra = '') =>
  `inline-flex min-h-12 items-center justify-center gap-2 rounded-md border px-4 text-base font-semibold disabled:opacity-50 ${buttonStyles[variant]} ${extra}`;

export function Button({ variant = 'plain', className = '', ...props }: ComponentProps<'button'> & { variant?: keyof typeof buttonStyles }) {
  return <button type="button" className={buttonClass(variant, className)} {...props} />;
}

type FieldProps = { label: string; hint?: ReactNode; error?: string; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode };

export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const noteId = `${id}-note`;
  const note = error || hint;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label>
      {children({ id, 'aria-describedby': note ? noteId : undefined, 'aria-invalid': error ? true : undefined })}
      {note && <p id={noteId} className={`mt-1 text-sm ${error ? 'font-semibold text-danger' : 'text-muted'}`}>{note}</p>}
    </div>
  );
}

type TextFieldProps = { label: string; value: string; onChange: (value: string) => void; hint?: ReactNode; error?: string; mono?: boolean } &
  Pick<ComponentProps<'input'>, 'type' | 'placeholder' | 'autoCapitalize' | 'inputMode' | 'min' | 'max'>;

export function TextField({ label, value, onChange, hint, error, mono, ...input }: TextFieldProps) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(props) => (
        <input {...props} {...input} value={value} onChange={(e) => onChange(e.target.value)}
          autoComplete="off" autoCorrect="off" spellCheck={false} className={`control ${mono ? 'font-mono' : ''}`} />
      )}
    </Field>
  );
}

export function TextArea({ label, value, onChange, hint }: { label: string; value: string; onChange: (value: string) => void; hint?: ReactNode }) {
  return (
    <Field label={label} hint={hint}>
      {(props) => <textarea {...props} value={value} rows={3} onChange={(e) => onChange(e.target.value)} className="control" />}
    </Field>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-sm font-semibold">{label}</legend>
      <div className="flex flex-wrap rounded-md border border-muted bg-surface p-1">
        {options.map(([key, text]) => (
          <label key={key} className="flex-1 cursor-pointer rounded px-2 py-2 text-center text-[0.9375rem] font-medium has-checked:bg-ink has-checked:text-surface has-focus-visible:outline-3 has-focus-visible:outline-accent">
            <input type="radio" name={name} className="sr-only" checked={value === key} onChange={() => onChange(key)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4">
      <span>
        <span className="block font-semibold">{label}</span>
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)}
        className="relative h-8 w-14 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-muted bg-sunken transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-6 before:rounded-full before:bg-muted before:transition-transform checked:border-accent checked:bg-accent checked:before:translate-x-6 checked:before:bg-on-accent" />
    </label>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // The clipboard API is missing on plain http pages.
    const area = Object.assign(document.createElement('textarea'), { value: text });
    document.body.append(area);
    area.select();
    const copied = document.execCommand('copy');
    area.remove();
    return copied;
  }
}

/** The whole code is the button, so there is nothing small to aim for. */
export function CopyCode({ label, value, large = false, tone = 'plain' }: { label: string; value: string; large?: boolean; tone?: 'plain' | 'sign' }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    if (await copyText(value)) setCopied(true);
    else toast('Could not copy. Press and hold the code instead.');
  };
  return (
    <button type="button" onClick={copy} aria-label={`Copy ${label} ${value}`}
      className={`flex min-h-12 max-w-full items-center gap-3 rounded-md border px-3 py-2 text-left ${tone === 'sign' ? 'border-on-sign/50 text-on-sign' : 'border-line bg-surface'}`}>
      <span className="min-w-0">
        <span className={`block text-xs font-semibold ${tone === 'sign' ? '' : 'text-muted'}`}>{label}</span>
        <span className={`block font-mono font-bold tracking-wider break-all select-text ${large ? 'text-2xl' : 'text-lg'}`}>{value}</span>
      </span>
      {copied ? <Check size={20} className="ml-auto shrink-0" aria-hidden /> : <Copy size={20} className="ml-auto shrink-0" aria-hidden />}
      <span className="sr-only" role="status">{copied ? 'Copied' : ''}</span>
    </button>
  );
}

export function ConfirmButton({ children, title, body, action, onConfirm }: { children: ReactNode; title: string; body: string; action: string; onConfirm: () => Promise<unknown> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
    } catch {
      toast('That did not work. Nothing was deleted.');
    } finally {
      ref.current?.close();
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="danger" onClick={() => ref.current?.showModal()}>{children}</Button>
      <dialog ref={ref} className="w-[min(26rem,calc(100vw-2rem))] rounded-lg border border-line bg-surface p-5">
        <h2 className="text-xl font-bold">{title}</h2>
        <p className="mt-2 text-muted">{body}</p>
        <div className="mt-5 flex justify-end gap-3">
          <Button onClick={() => ref.current?.close()}>Keep</Button>
          <Button variant="danger" disabled={busy} onClick={confirm}>{action}</Button>
        </div>
      </dialog>
    </>
  );
}
