import { useEffect } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useLocation } from 'wouter';
import { X } from 'lucide-react';
import { db } from '../../db/db';
import type { Place, Transfer } from '../../db/schema';
import { DraftMark } from '../ai/parts';
import { useWakeLock } from '../../lib/hooks';
import { languagesFor, phraseFor } from '../../lib/phrases';
import { toast } from '../../ui/toast';

/** Falls back to the plain destination, so there is always something to show. */
export function driverCard(to: Place, driver?: Transfer['driver']) {
  const lang = driver?.lang || languagesFor(to.country)[0] || '';
  return {
    lang,
    phrase: driver?.phrase || phraseFor(lang),
    name: driver?.name || to.name,
    address: driver?.address || to.address,
    extra: driver?.extra ?? '',
    extraMeaning: driver?.extraMeaning ?? '',
    aiDraft: Boolean(driver?.extra && driver.aiDraft),
    yours: [to.name, to.address].filter(Boolean).join(', '),
  };
}

export function ShowDriver({ kind, id }: { kind: string; id: string }) {
  const [, go] = useLocation();
  useWakeLock();
  useEffect(() => toast(''), []);
  const card = useLiveQuery(async () => {
    if (kind === 'booking') {
      const booking = await db.bookings.get(id);
      return booking ? driverCard(booking.from) : null;
    }
    const transfer = await db.transfers.get(id);
    return transfer ? driverCard(transfer.to, transfer.driver) : null;
  }, [kind, id]);
  const close = () => (history.length > 1 ? history.back() : go('/bookings'));

  // Always black on white, whatever the theme: it is read at arm's length, often in the sun.
  return (
    <div role="dialog" aria-modal="true" aria-label="Show the driver" className="fixed inset-0 z-40 flex flex-col overflow-y-auto bg-white text-black">
      <header className="pad-top"><div className="flex items-center justify-between gap-3 px-3 py-2">
        <button type="button" onClick={close} className="inline-flex min-h-12 items-center gap-2 rounded-md border border-black px-4 font-bold"><X size={20} aria-hidden />Close</button>
        <p className="font-semibold">Show the driver</p>
      </div></header>
      {card === null && <p className="p-8 text-center text-lg font-bold">This card is no longer on this device.</p>}
      {card && (
        <>
          <div lang={card.lang || undefined} className="flex flex-1 flex-col justify-center gap-6 px-5 py-6 break-words">
            {card.phrase && <p dir="auto" className="text-[clamp(1.5rem,7vw,3rem)] leading-tight font-semibold">{card.phrase}</p>}
            <div className="border-y-4 border-black py-5">
              {card.name && <p dir="auto" className="text-[clamp(2rem,10vw,5rem)] leading-[1.1] font-extrabold">{card.name}</p>}
              {card.address && <p dir="auto" className="mt-3 text-[clamp(1.75rem,8.5vw,4rem)] leading-tight font-bold whitespace-pre-line">{card.address}</p>}
            </div>
            {card.extra && (
              <div>
                <p dir="auto" className="text-[clamp(1.5rem,7vw,3rem)] leading-tight font-semibold">{card.extra}</p>
                {/* The original too, in case the translation is off. */}
                {card.extraMeaning && <p lang="en" className="mt-2 text-lg">{card.extraMeaning}</p>}
                {card.aiDraft && <DraftMark className="mt-2 border-black text-black" />}
              </div>
            )}
          </div>
          <footer className="pad-bottom"><p className="px-5 py-4 text-lg">For you: take me to {card.yours || 'this address'}</p></footer>
        </>
      )}
    </div>
  );
}
