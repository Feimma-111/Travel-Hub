import { useEffect, useState } from 'react';

let show: ((message: string) => void) | null = null;
/** An empty message clears the current one. */
export const toast = (message: string): void => show?.(message);

export function ToastHost() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    show = setMessage;
    return () => { show = null; };
  }, []);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 5000);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 print:hidden">
      {message && <p className="rounded-md bg-ink px-4 py-3 font-medium text-surface">{message}</p>}
    </div>
  );
}
