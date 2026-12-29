import { useEffect, useSyncExternalStore } from 'react';
import { rememberAddress } from '../../db/repo';
import type { AiSettings } from '../../db/schema';
import { AiError } from '../../lib/ai/ollama';
import { AiRouter } from '../../lib/ai/router';

export const ai = new AiRouter((url) => void rememberAddress(url));

export const useAi = () => useSyncExternalStore(ai.subscribe, ai.get);
/** False hides every AI button in the app. */
export const useAiReady = (): boolean => useAi().status.activeTier !== 'none';

/** Keeps the status current: after a change in Settings, on return to the app and when the network is back. */
export function useAiDetection(settings: AiSettings): void {
  useEffect(() => ai.follow(settings), [settings]);
  useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') ai.refresh(); };
    document.addEventListener('visibilitychange', look);
    window.addEventListener('online', look);
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('online', look);
    };
  }, []);
}

/** What to tell someone whose question got no answer. */
export function problemText(error: unknown): string {
  const problem = error instanceof AiError ? error.problem : 'unusable';
  switch (problem) {
    case 'too-long': return 'There is too much in this text for one go. Paste one booking at a time.';
    case 'no-model': return 'That model is no longer installed. Choose another one in Settings.';
    case 'unusable': return 'The answer was not usable. Try again, or paste only the part that matters.';
    case 'failed': return `Ollama reported a problem: ${(error as AiError).message}`;
    default: return 'The computer that runs the AI stopped answering.';
  }
}
