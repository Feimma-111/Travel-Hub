import { z } from 'zod';
import { isMacApp } from '../storage';
import { isLoopback } from './address';

export type AiProblem =
  /** Nothing answered. */
  | 'unreachable'
  /** Something answered, but it does not accept this app's address. */
  | 'refused'
  /** The person, or their browser, does not let this site reach other devices. */
  | 'blocked'
  /** Ollama is there, without a model the app can use. */
  | 'no-model'
  /** The connection was lost in the middle of an answer. */
  | 'interrupted'
  /** Ollama reported an error of its own. */
  | 'failed'
  /** The answer did not fit. */
  | 'too-long'
  /** The answer was not in the form that was asked for. */
  | 'unusable'
  | 'cancelled';

export class AiError extends Error {
  constructor(readonly problem: AiProblem, message: string = problem) {
    super(message);
  }
}

/** Worth trying somewhere else. The others would fail the same way again. */
export const isConnectionProblem = (error: unknown): boolean =>
  error instanceof AiError && ['unreachable', 'interrupted', 'failed', 'refused'].includes(error.problem);

type Init = { method?: 'GET' | 'POST'; body?: string; signal?: AbortSignal; mode?: 'cors' | 'no-cors' };

/**
 * The only place that contacts another program. The Mac app does it from its
 * native side, because Ollama refuses pages it does not know.
 */
function send(base: string, path: string, init: Init): Promise<Response> {
  if (isMacApp()) return fetch(`/ollama${path}?at=${encodeURIComponent(base)}`, init);
  const options: RequestInit & { targetAddressSpace?: string } = {
    ...init, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer',
    // Your text must not be passed on. Browsers do not allow this together with no-cors, which sends no text.
    ...(init.mode !== 'no-cors' && { redirect: 'error' }),
  };
  const url = new URL(path, base);
  if (location.protocol === 'https:' && url.protocol === 'http:') {
    // Chrome lets a secure page contact a plain address nearby only when it is announced.
    try {
      return fetch(new Request(url, { ...options, targetAddressSpace: isLoopback(url.hostname) ? 'loopback' : 'local' } as RequestInit));
    } catch { /* an older browser that does not know the option */ }
  }
  return fetch(url, options);
}

const tagsSchema = z.object({
  models: z.array(z.object({
    name: z.string().min(1),
    remote_host: z.string().optional(),
    remote_model: z.string().optional(),
    capabilities: z.array(z.string()).optional(),
  })),
});

/** Ollama can pass a request on to its own cloud. Those models would send your text away, so they never show up. */
const isUsable = (m: z.infer<typeof tagsSchema>['models'][number]): boolean =>
  !m.remote_host && !m.remote_model && !/[:-]cloud$/i.test(m.name)
  && (m.capabilities ? m.capabilities.includes('completion') : !/embed/i.test(m.name));

export type Found = { models: string[]; latencyMs: number };

/** Asks which models are installed. Gives up after `timeoutMs`. */
export async function findModels(base: string, timeoutMs: number): Promise<Found> {
  const started = performance.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), timeoutMs);
  try {
    const response = await send(base, '/api/tags', { signal: stop.signal });
    if (response.status === 403) throw new AiError('refused');
    if (!response.ok) throw new AiError('unreachable');
    const { models } = tagsSchema.parse(await response.json());
    return { models: models.filter(isUsable).map((m) => m.name), latencyMs: Math.round(performance.now() - started) };
  } catch (error) {
    throw error instanceof AiError ? error : new AiError('unreachable');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Chrome asks before a website may reach your own devices, and that includes
 * private Tailscale addresses. 'unknown' where no such question exists.
 */
export async function permissionFor(base: string): Promise<PermissionState | 'unknown'> {
  if (isMacApp() || location.protocol !== 'https:') return 'unknown';
  const name = isLoopback(new URL(base).hostname) ? 'loopback-network' : 'local-network';
  try {
    return (await navigator.permissions.query({ name: name as PermissionName })).state;
  } catch {
    return 'unknown';
  }
}

/**
 * Browsers hide why a request failed. A request without a readable answer
 * still gets through when Ollama is there but does not accept this page.
 */
export async function isThere(base: string, timeoutMs: number): Promise<boolean> {
  try {
    await send(base, '/api/version', { mode: 'no-cors', signal: AbortSignal.timeout(timeoutMs) });
    return true;
  } catch {
    return false;
  }
}

const chunkSchema = z.object({
  message: z.object({ content: z.string().default('') }).optional(),
  done: z.boolean().optional(),
  done_reason: z.string().optional(),
  error: z.string().optional(),
});

export type ChatRequest = {
  model: string;
  system: string;
  user: string;
  /** JSON Schema the answer must follow. */
  format: unknown;
  keepAlive: string;
  signal: AbortSignal;
  /** Everything received so far. */
  onText?: (text: string) => void;
};

/** Loading a model from disk can take a minute or more. Once it writes, it should keep going. */
const FIRST_WORD_MS = 180_000;
const NEXT_WORD_MS = 60_000;

/** Rough, and on the high side. Too small a window makes Ollama drop the start of the text without saying so. */
const tokens = (text: string) => Math.ceil(text.length / 3) + (text.match(/[^\u0000-\u024f]/g)?.length ?? 0);
const ANSWER_TOKENS = 3000;
/** Few sizes, because each change makes Ollama load the model again. */
const windowFor = (text: string) => [8192, 16384].find((size) => size >= tokens(text) + ANSWER_TOKENS) ?? 32768;

export async function chat(base: string, request: ChatRequest): Promise<string> {
  const { model, system, user, format, keepAlive, signal, onText } = request;
  const stop = new AbortController();
  const cancel = () => stop.abort();
  signal.addEventListener('abort', cancel);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitAtMost = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(cancel, ms);
  };
  let text = '';
  try {
    if (signal.aborted) throw new AiError('cancelled');
    waitAtMost(FIRST_WORD_MS);
    let response: Response;
    try {
      response = await send(base, '/api/chat', {
        method: 'POST', signal: stop.signal,
        body: JSON.stringify({
          model, stream: true, think: false, format, keep_alive: keepAlive,
          messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
          options: { temperature: 0, num_ctx: windowFor(system + user), num_predict: ANSWER_TOKENS },
        }),
      });
    } catch {
      throw new AiError('unreachable');
    }
    if (response.status === 403) throw new AiError('refused');
    if (response.status === 404) throw new AiError('no-model');
    if (!response.ok || !response.body) throw new AiError('failed', await reason(response));

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    for (;;) {
      const { value, done } = await reader.read().catch(() => { throw new AiError('interrupted'); });
      waitAtMost(NEXT_WORD_MS);
      const lines = (rest + (value ?? '')).split('\n');
      // The last piece may be half a line.
      rest = done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const chunk = parseLine(line);
        if (chunk.error) throw new AiError('failed', chunk.error);
        if (chunk.message?.content) {
          text += chunk.message.content;
          onText?.(text);
        }
        if (chunk.done) {
          if (chunk.done_reason === 'length') throw new AiError('too-long');
          return text;
        }
      }
      // Ollama always says when it has finished.
      if (done) throw new AiError('interrupted');
    }
  } catch (error) {
    if (signal.aborted) throw new AiError('cancelled');
    throw error instanceof AiError ? error : new AiError('interrupted');
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', cancel);
    // Also tells Ollama to stop writing if the answer was given up on.
    stop.abort();
  }
}

function parseLine(line: string): z.infer<typeof chunkSchema> {
  try {
    return chunkSchema.parse(JSON.parse(line));
  } catch {
    throw new AiError('interrupted');
  }
}

async function reason(response: Response): Promise<string> {
  try {
    return z.object({ error: z.string() }).parse(await response.json()).error;
  } catch {
    return `Ollama answered with error ${response.status}`;
  }
}
