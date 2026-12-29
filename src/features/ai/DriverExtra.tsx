import { useEffect, useRef, useState } from 'react';
import type { Transfer } from '../../db/schema';
import { askForMeaning, askForPhrase, readMeaning, readPhrase } from '../../lib/ai/phrase';
import { languageName } from '../../lib/phrases';
import { Button, TextArea } from '../../ui/controls';
import { DraftMark, Working } from './parts';
import { ai, problemText, useAiReady } from './useAi';

type Driver = Transfer['driver'];

/**
 * One more line for the driver, such as "use the back entrance". It comes after
 * the app's own sentence and never replaces it, because a small model makes
 * mistakes, above all in smaller languages.
 */
export function DriverExtra({ driver, lang, onChange }: { driver: Driver; lang: string; onChange: (changes: Partial<Driver>) => void }) {
  const ready = useAiReady();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const [meaning, setMeaning] = useState('');
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const draft = async () => {
    const { signal } = (stop.current = new AbortController());
    setBusy(true);
    setFailed('');
    setMeaning('');
    try {
      const message = driver.extraMeaning.trim();
      const extra = readPhrase(await ai.ask({ ...askForPhrase(message, lang), signal }), message);
      const back = readMeaning(await ai.ask({ ...askForMeaning(extra, lang), signal }));
      if (signal.aborted) return;
      setMeaning(back);
      onChange({ extra, aiDraft: true });
    } catch (error) {
      if (!signal.aborted) setFailed(problemText(error));
    } finally {
      if (stop.current?.signal === signal) setBusy(false);
    }
  };

  const cancel = () => {
    stop.current?.abort();
    setBusy(false);
  };
  /** The driver must never read something other than what you wrote. */
  const reword = (extraMeaning: string) => {
    cancel();
    setMeaning('');
    onChange({ extraMeaning, ...(driver.aiDraft && { extra: '', aiDraft: false }) });
  };
  useEffect(cancel, [lang]);

  const language = languageName(lang);
  return (
    <div className="space-y-3 border-t border-line pt-3">
      <TextArea label="Something else to tell the driver" hint="In your own words, for example: please use the back entrance" value={driver.extraMeaning} onChange={reword} />
      {ready && !busy && lang && lang !== 'en' && driver.extraMeaning.trim() && <Button onClick={draft}>Draft it in {language}</Button>}
      {busy && <Working onCancel={cancel}>Writing it in {language}…</Working>}
      {failed && <p role="alert" className="font-semibold text-danger">{failed}</p>}
      <TextArea label={`The same in ${language || 'the driver’s language'}`} value={driver.extra} hint="Shown under the address, with your own words below it" onChange={(extra) => onChange({ extra, ...(extra.trim() ? {} : { aiDraft: false }) })} />
      {driver.aiDraft && (
        <div className="space-y-2 rounded-md border border-warn bg-warn-bg p-3">
          <DraftMark />
          {meaning && <p>Translated back it says: <strong>{meaning}</strong></p>}
          <p>The AI makes mistakes, more often in smaller languages, and translating back can hide them. Ask someone who speaks {language || 'the language'} if you can.</p>
          <Button onClick={() => onChange({ aiDraft: false })}>I checked it</Button>
        </div>
      )}
    </div>
  );
}
