import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileText, Printer } from 'lucide-react';
import { db } from '../../db/db';
import type { Attachment, CountryInfo } from '../../db/schema';
import type { TripData } from '../../lib/hooks';
import { buildPacket, fileSlug, packetFiles, packetMarkdown, tripCountries, type Packet, type PacketItem } from '../../lib/packet';
import { countryName } from '../../lib/places';
import { saveFile } from '../../lib/saveFile';
import { deviceTz, formatDate, todayIn } from '../../lib/time';
import { Button, Segmented, Switch } from '../../ui/controls';
import { toast } from '../../ui/toast';
import { drawPictures, type Pictures } from '../attachments/pictures';
import './packet.css';
import styles from './packet.css?raw';

/** Sharp enough for a QR code across a whole sheet of paper. */
const WIDTH = 1400;
/** A long policy booklet would bury everything else. */
const MAX_PAGES = 6;

type Include = 'none' | 'documents' | 'all';
type Drawn = { file: Attachment; pictures: Pictures | null };

/** Draws the chosen files one after another. null while it is still working. */
function useDrawn(files: Attachment[]): { drawn: Drawn[]; ready: boolean } {
  const [result, setResult] = useState<{ key: string; drawn: Drawn[] }>({ key: '', drawn: [] });
  const key = files.map((f) => f.id).join();
  const latest = useRef(files);
  latest.current = files;
  useEffect(() => {
    let live = true;
    const run = async () => {
      const drawn: Drawn[] = [];
      for (const file of latest.current) {
        const pictures = await drawPictures(file, WIDTH, MAX_PAGES).catch(() => null);
        if (!live) return;
        drawn.push({ file, pictures });
      }
      setResult({ key, drawn });
    };
    void run();
    return () => { live = false; };
  }, [key]);
  return { drawn: result.key === key ? result.drawn : [], ready: result.key === key };
}

export function PacketPage({ data }: { data: TripData }) {
  const info = useLiveQuery(() => db.countryInfo.toArray());
  return info ? <PacketView data={data} info={info} /> : null;
}

function PacketView({ data, info }: { data: TripData; info: CountryInfo[] }) {
  const [documentNumbers, setDocumentNumbers] = useState(true);
  const [include, setInclude] = useState<Include>('none');
  const sheet = useRef<HTMLElement>(null);
  const packet = useMemo(() => buildPacket(data, info, { documentNumbers }), [data, info, documentNumbers]);
  const { drawn, ready } = useDrawn(include === 'none' ? [] : packetFiles(data, include));
  const today = todayIn(deviceTz());
  const made = formatDate(today);
  const title = `Emergency packet, ${packet.title}`;
  const fileName = `emergency-packet-${fileSlug(packet.title)}-${today}`;
  const hasFiles = packetFiles(data, 'all').length > 0;

  // Browsers use the page title as the file name of the PDF.
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => { document.title = before; };
  }, [title]);

  const save = async (name: string, type: string, content: string) => {
    if ((await saveFile(new File([content], name, { type }))) === 'sent') toast('Saved. Anyone who opens this file can read it.');
  };
  const saveWebPage = () => {
    const escaped = title.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
    return save(`${fileName}.html`, 'text/html', `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escaped}</title>
<style>
body { margin: 0; font-family: system-ui, sans-serif; }
${styles}</style>
</head>
<body>
${sheet.current!.outerHTML}
</body>
</html>
`);
  };

  return (
    <div className="space-y-6 print:space-y-0">
      <div className="max-w-3xl space-y-5 print:hidden">
        <div>
          <h1 className="text-2xl font-bold">Emergency packet</h1>
          <p className="text-muted">What you would need if your phone were lost or dead. Print it and keep it apart from your phone.</p>
        </div>
        <Missing data={data} info={info} />
        <div className="space-y-3">
          <Switch label="Show passport and visa numbers" hint="Helps an embassy replace a lost passport" checked={documentNumbers} onChange={setDocumentNumbers} />
          {hasFiles && <Segmented label="Add pictures of your files" value={include} onChange={setInclude} options={[['none', 'None'], ['documents', 'Documents'], ['all', 'All files']]} />}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button variant="primary" disabled={!ready} onClick={() => window.print()}><Printer size={20} aria-hidden />{ready ? 'Print or save as PDF' : 'Adding pictures…'}</Button>
          <Button disabled={!ready} onClick={saveWebPage}><FileText size={20} aria-hidden />Save as a web page</Button>
          <Button onClick={() => save(`${fileName}.md`, 'text/markdown', packetMarkdown(packet, made))}><FileText size={20} aria-hidden />Save as text</Button>
        </div>
        <p className="text-muted">Unlike a backup, none of these are locked. Anyone who finds one can read it. Your private notes are left out.</p>
      </div>
      <div className="w-fit max-w-full border border-line print:w-auto print:border-0">
        <Sheet packet={packet} made={made} drawn={drawn} sheet={sheet} />
      </div>
    </div>
  );
}

/** Gaps you can close now, while you still have signal. */
function Missing({ data, info }: { data: TripData; info: CountryInfo[] }) {
  const gaps: [string, string][] = [
    ...tripCountries(data).filter((code) => {
      const c = info.find((i) => i.id === code);
      return !c || !(c.emergency || c.police || c.ambulance) || !c.embassyPhone;
    }).map((code): [string, string] => [`Emergency and embassy numbers, ${countryName(code)}`, `/countries/${code}/edit`]),
    ...(data.documents.some((d) => d.kind === 'passport') ? [] : [['Your passport', '/documents/new/passport'] as [string, string]]),
    ...(data.documents.some((d) => d.kind === 'insurance') ? [] : [['Your travel insurance', '/documents/new/insurance'] as [string, string]]),
    ...data.documents.filter((d) => d.kind === 'insurance' && !d.emergencyPhone).map((d): [string, string] => ['Insurance help line', `/documents/${d.id}`]),
  ];
  if (gaps.length === 0) return null;
  return (
    <div className="rounded-md border border-warn bg-warn-bg p-4">
      <p className="font-bold text-warn">Not in the packet yet</p>
      <ul>
        {gaps.map(([label, href]) => <li key={href}><Link href={href} className="inline-flex min-h-11 items-center font-semibold text-accent underline underline-offset-4">{label}</Link></li>)}
      </ul>
    </div>
  );
}

function Sheet({ packet, made, drawn, sheet }: { packet: Packet; made: string; drawn: Drawn[]; sheet: React.RefObject<HTMLElement | null> }) {
  return (
    <article ref={sheet} className="packet" aria-label="The packet">
      <h1>{packet.title}</h1>
      <p>{packet.dates}</p>
      {packet.travelers && <p>{packet.travelers}</p>}
      <p>Made with Travel Hub on {made}. Check times and numbers again before you rely on them.</p>
      {packet.sections.map((section, i) => (
        <section key={section.title} className={i === 0 ? 'first' : undefined}>
          {/* Safari ignores "no page break after a heading", so the first item is held to it. */}
          <div className="together">
            <h2>{section.title}</h2>
            <Item item={section.items[0]!} />
          </div>
          {section.items.slice(1).map((item, n) => <Item key={n} item={item} />)}
        </section>
      ))}
      {drawn.length > 0 && (
        <section className="copies">
          <h2>Copies</h2>
          {drawn.map(({ file, pictures }) => (pictures
            ? pictures.urls.map((url, n) => (
              <figure key={`${file.id}:${n}`}>
                <figcaption>{file.name}{pictures.pages > 1 && `, page ${n + 1} of ${pictures.pages}`}{n === MAX_PAGES - 1 && pictures.pages > MAX_PAGES && '. The rest is not in this packet'}</figcaption>
                <img src={url} alt="" />
              </figure>
            ))
            : <p key={file.id} className="item"><strong>{file.name}</strong> could not be drawn. Print it from the original.</p>))}
        </section>
      )}
    </article>
  );
}

function Item({ item }: { item: PacketItem }) {
  return (
    <div className="item">
      <h3>{item.title}</h3>
      {item.sub && <p>{item.sub}</p>}
      {(item.facts.length > 0 || item.blanks?.length) && (
        <dl>
          {item.facts.map(([label, value]) => <Fact key={label} label={label} value={value} />)}
          {item.blanks?.map((label) => <Fact key={label} label={label} />)}
        </dl>
      )}
      {item.steps && item.steps.length > 0 && <ol>{item.steps.map((step, i) => <li key={i}>{step}</li>)}</ol>}
    </div>
  );
}

const Fact = ({ label, value }: { label: string; value?: string }) => (
  <>
    <dt>{label}</dt>
    <dd className={value === undefined ? 'blank' : undefined}>{value}</dd>
  </>
);
