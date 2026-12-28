import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowLeft, ChevronDown, ExternalLink } from 'lucide-react';
import type { Place } from '../db/schema';
import { mapLinks } from '../lib/transfers';
import { Button, buttonClass } from './controls';

export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="border-t border-line pt-4">
      <h2 className="mb-2 text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function BackLink({ href, children, className = '' }: { href: string; children: ReactNode; className?: string }) {
  return <Link href={href} className={buttonClass('quiet', `-ml-4 ${className}`)}><ArrowLeft size={20} aria-hidden />{children}</Link>;
}

export function OutLink({ href, children, label, icon = true }: { href: string; children: ReactNode; label?: string; icon?: boolean }) {
  // geo: links open an app, so a new tab would stay behind empty.
  const newTab = href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {};
  return (
    <a href={href} {...newTab} aria-label={label} className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-accent underline underline-offset-4">
      {children}{icon && <ExternalLink size={16} aria-hidden />}
    </a>
  );
}

export function MapLinks({ place }: { place: Place }) {
  const links = mapLinks(place);
  if (links.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4">
      <span className="text-sm text-muted">Open in</span>
      {links.map((l) => <OutLink key={l.label} href={l.href} icon={false} label={`Open ${place.name || 'this place'} in ${l.label === 'Other' ? 'another map app' : l.label}`}>{l.label}</OutLink>)}
    </div>
  );
}

/** Label and value pairs. Empty values are left out. */
export function Facts({ items, className = 'grid-cols-2' }: { items: [string, ReactNode][]; className?: string }) {
  const shown = items.filter(([, value]) => value !== '' && value !== null && value !== undefined);
  if (shown.length === 0) return null;
  return (
    <dl className={`grid gap-x-4 gap-y-3 ${className}`}>
      {shown.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-sm font-semibold text-muted">{label}</dt>
          <dd className="text-lg leading-snug font-bold break-words whitespace-pre-line select-text">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** An optional part of a long form. Starts open when it already has something in it. */
export function FormPart({ title, hint, open = false, children }: { title: string; hint?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group rounded-md border border-line bg-surface">
      <summary className="flex min-h-14 list-none items-center justify-between gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden">
        <span><span className="block text-lg font-bold">{title}</span>{hint && <span className="block text-sm text-muted">{hint}</span>}</span>
        <ChevronDown size={22} className="shrink-0 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="space-y-3 border-t border-line p-4">{children}</div>
    </details>
  );
}

export function FormEnd({ save, failed, cancel }: { save: string; failed: string; cancel: () => void }) {
  return (
    <>
      {failed && <p role="alert" className="font-semibold text-danger">{failed}</p>}
      <div className="flex gap-3">
        <Button type="submit" variant="primary" className="flex-1 sm:flex-none">{save}</Button>
        <Button onClick={cancel}>Cancel</Button>
      </div>
    </>
  );
}
