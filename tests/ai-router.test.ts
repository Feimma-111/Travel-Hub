import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aiSchema, type AiSettings } from '../src/db/schema';
import { AiError } from '../src/lib/ai/ollama';
import { AiRouter, type Ask } from '../src/lib/ai/router';

const PC = 'https://studio.example.ts.net';
const LOCAL = 'http://127.0.0.1:11434';

type Behavior = {
  models?: (string | object)[];
  /** Never answers, like a computer that is switched off. */
  silent?: boolean;
  /** Refuses the page, which a browser shows as a failed request. */
  blocks?: boolean;
  status?: number;
  chat?: () => Response | Promise<Response>;
};
let servers: Record<string, Behavior>;
let calls: { base: string; path: string; body?: Record<string, unknown> }[];

const say = (content: string) => `${JSON.stringify({ message: { content }, done: false })}\n`;
const END = `${JSON.stringify({ message: { content: '' }, done: true, done_reason: 'stop' })}\n`;
/** Sends the pieces one by one. `broken` cuts the connection at the end. */
const stream = (pieces: string[], broken = false) => () => new Response(new ReadableStream({
  async start(controller) {
    for (const piece of pieces) {
      controller.enqueue(new TextEncoder().encode(piece));
      await Promise.resolve();
    }
    if (broken) controller.error(new TypeError('network'));
    else controller.close();
  },
}));

beforeEach(() => {
  calls = [];
  servers = {};
  vi.stubGlobal('location', { protocol: 'http:' });
  vi.stubGlobal('fetch', async (input: URL | Request | string, init: RequestInit = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    // Browsers insist on this.
    if (init.mode === 'no-cors' && init.redirect && init.redirect !== 'follow') throw new TypeError('no-cors needs redirect: follow');
    calls.push({ base: url.origin, path: url.pathname, ...(init.body ? { body: JSON.parse(init.body as string) } : {}) });
    const s = servers[url.origin];
    if (!s) throw new TypeError('Failed to fetch');
    if (s.silent) return new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('', 'AbortError'))));
    if (s.blocks) {
      if (init.mode === 'no-cors') return new Response(null, { status: 200 });
      throw new TypeError('Failed to fetch');
    }
    if (url.pathname === '/api/tags') {
      return Response.json({ models: (s.models ?? ['qwen3:8b']).map((m) => (typeof m === 'string' ? { name: m } : m)) }, { status: s.status ?? 200 });
    }
    return s.chat ? s.chat() : stream([say('ok'), END])();
  });
});
afterEach(() => vi.unstubAllGlobals());

const settings = (extra: Partial<AiSettings> = {}): AiSettings => aiSchema.parse({ mode: 'auto', pcUrl: 'studio.example.ts.net', ...extra });
const ask = (extra: Partial<Ask> = {}): Ask => ({ system: 's', user: 'u', format: {}, signal: new AbortController().signal, ...extra });
const chats = () => calls.filter((c) => c.path === '/api/chat').map((c) => c.base);

describe('finding a model', () => {
  it('uses the other computer first', async () => {
    servers = { [PC]: { models: ['big:27b', 'qwen3:8b'] }, [LOCAL]: {} };
    const status = await new AiRouter().detect(settings(), true);
    expect(status).toEqual({
      activeTier: 'pc', endpointUrl: PC, activeModel: 'big:27b', availableModels: ['big:27b', 'qwen3:8b'], latencyMs: expect.any(Number), overrideMode: 'auto',
    });
  });

  it('uses this device when the other computer does not answer in time', async () => {
    servers = { [PC]: { silent: true }, [LOCAL]: {} };
    const started = Date.now();
    const router = new AiRouter();
    expect(await router.detect(settings({ pcTimeoutMs: 200 }), true)).toMatchObject({ activeTier: 'local', endpointUrl: LOCAL });
    expect(Date.now() - started).toBeLessThan(1500);
    expect(router.get().tiers.pc).toMatchObject({ state: 'failed', problem: 'unreachable' });
  });

  it('waits 1500 ms for the other computer and 1000 ms for this device unless told otherwise', () => {
    expect(aiSchema.parse({})).toMatchObject({ pcTimeoutMs: 1500, localTimeoutMs: 1000 });
  });

  it('has nothing when neither answers', async () => {
    const router = new AiRouter();
    expect(await router.detect(settings(), true)).toEqual({ activeTier: 'none', endpointUrl: null, activeModel: null, availableModels: [], latencyMs: null, overrideMode: 'auto' });
    expect(router.get().checking).toBe(false);
  });

  it('skips a computer without the chosen model', async () => {
    servers = { [PC]: { models: ['llama3:latest'] }, [LOCAL]: {} };
    const router = new AiRouter();
    expect(await router.detect(settings({ pcModel: 'qwen3:8b' }), true)).toMatchObject({ activeTier: 'local' });
    expect(router.get().tiers.pc).toMatchObject({ state: 'failed', problem: 'no-model', detail: 'qwen3:8b', models: ['llama3:latest'] });
  });

  it('follows the choice to use only one of them', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    expect(await new AiRouter().detect(settings({ mode: 'local' }), true)).toMatchObject({ activeTier: 'local', overrideMode: 'local' });
    delete servers[PC];
    expect(await new AiRouter().detect(settings({ mode: 'pc' }), true)).toMatchObject({ activeTier: 'none', overrideMode: 'pc' });
  });

  it('never offers a model that runs in someone’s cloud, or one that cannot write', async () => {
    servers = { [LOCAL]: { models: ['gpt-oss:120b-cloud', 'big:cloud', { name: 'renamed', remote_host: 'https://ollama.com:443' }, { name: 'bge', capabilities: ['embedding'] }, 'nomic-embed-text', 'qwen3:8b'] } };
    expect((await new AiRouter().detect(settings({ pcUrl: '' }), true)).availableModels).toEqual(['qwen3:8b']);
  });

  it('tells “does not accept this app” from “not there”', async () => {
    servers = { [LOCAL]: { blocks: true } };
    const router = new AiRouter();
    await router.detect(settings(), true);
    expect(router.get().tiers).toMatchObject({ pc: { problem: 'unreachable' }, local: { problem: 'refused' } });
  });
});

describe('when the browser asks for permission first', () => {
  /** Chrome on a published https page. `answer` is what the person taps, after a while. */
  const askingBrowser = (answer: 'granted' | 'denied', afterMs = 0) => {
    let state: PermissionState = 'prompt';
    const asked = vi.fn();
    vi.stubGlobal('location', { protocol: 'https:' });
    vi.stubGlobal('navigator', { userAgent: 'Chrome', permissions: { query: async ({ name }: { name: string }) => (asked(name), { state }) } });
    const plain = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: URL | Request, init: RequestInit = {}) => {
      if (state === 'prompt') await new Promise((r) => setTimeout(r, afterMs));
      init.signal?.throwIfAborted();
      state = answer;
      if (state === 'denied') throw new TypeError('Failed to fetch');
      return plain(input, init);
    });
    return asked;
  };
  const pcOnly = settings({ mode: 'pc', pcTimeoutMs: 200 });

  it('waits for the answer, and does not count that time', async () => {
    servers = { [PC]: {} };
    const asked = askingBrowser('granted', 600);
    const status = await new AiRouter().detect(pcOnly, true);
    expect(status).toMatchObject({ activeTier: 'pc' });
    expect(status.latencyMs).toBeLessThan(200);
    expect(asked).toHaveBeenCalledWith('local-network');
  });

  it('says so when the answer was no', async () => {
    servers = { [PC]: {} };
    askingBrowser('denied');
    const router = new AiRouter();
    await router.detect(pcOnly, true);
    expect(router.get().tiers.pc).toMatchObject({ state: 'failed', problem: 'blocked' });
    expect(calls).toEqual([]);
  });

  it('does not look for Ollama on a phone, which would ask a second question', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 16) Chrome/159 Mobile' });
    const router = new AiRouter();
    expect(await router.detect(settings(), true)).toMatchObject({ activeTier: 'pc' });
    expect(router.get().tiers.local).toEqual({ state: 'unset' });
    delete servers[PC];
    await expect(router.ask(ask())).rejects.toMatchObject({ problem: 'unreachable' });
    expect(calls.filter((c) => c.base === LOCAL)).toEqual([]);
  });
});

describe('leaving other computers alone', () => {
  it('contacts only the chosen one', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    await new AiRouter().detect(settings({ mode: 'pc' }), true);
    expect(new Set(calls.map((c) => c.base))).toEqual(new Set([PC]));
  });

  it('contacts nothing when AI is off', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    const router = new AiRouter();
    router.follow(settings({ mode: 'off' }));
    router.refresh();
    await router.detect(settings({ mode: 'off' }), true);
    await expect(router.ask(ask())).rejects.toMatchObject({ problem: 'unreachable' });
    expect(calls).toEqual([]);
  });

  it('contacts an address without a tap only if it has worked before', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    const remember = vi.fn();
    const router = new AiRouter(remember);
    expect(await router.detect(settings(), false)).toMatchObject({ activeTier: 'none' });
    expect(router.get().tiers.local).toEqual({ state: 'waiting' });
    expect(calls).toEqual([]);
    await router.detect(settings(), true);
    expect(remember.mock.calls.flat().sort()).toEqual([LOCAL, PC]);
    // The next start of the app, with the addresses it saved.
    expect(await new AiRouter().detect(settings({ known: [LOCAL] }), false)).toMatchObject({ activeTier: 'local' });
  });

  it('never contacts a public address', async () => {
    servers = { 'http://ollama.example.com:11434': {} };
    expect(await new AiRouter().detect(settings({ pcUrl: 'http://ollama.example.com:11434', localUrl: '203.0.113.9' }), true)).toMatchObject({ activeTier: 'none' });
    expect(calls).toEqual([]);
  });

  it('does not check again when only the saved addresses changed', async () => {
    servers = { [LOCAL]: {} };
    const router = new AiRouter();
    await router.detect(settings({ pcUrl: '' }), true);
    const before = calls.length;
    router.follow(settings({ pcUrl: '', known: [LOCAL] }));
    expect(calls).toHaveLength(before);
    router.follow(settings({ pcUrl: '', known: [LOCAL], localModel: 'qwen3:8b' }));
    expect(calls.length).toBeGreaterThan(before);
  });
});

describe('asking', () => {
  const ready = async (extra: Partial<AiSettings> = {}) => {
    const router = new AiRouter();
    await router.detect(settings(extra), true);
    return router;
  };

  it('puts an answer together, wherever the network cuts it', async () => {
    const whole = new TextEncoder().encode(say('{"a":"東') + say('京"}') + END);
    const bytes = () => new Response(new ReadableStream({
      start(controller) {
        for (const byte of whole) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    }));
    servers = { [PC]: { chat: bytes } };
    const seen: string[] = [];
    expect(await (await ready()).ask(ask({ onText: (t) => seen.push(t) }))).toBe('{"a":"東京"}');
    expect(seen).toEqual(['{"a":"東', '{"a":"東京"}']);
  });

  it('sends the form the answer must have, a fixed memory size and no guessing', async () => {
    servers = { [PC]: {} };
    await (await ready({ keepAlive: '30m' })).ask(ask({ format: { type: 'object' } }));
    expect(calls.at(-1)!.body).toMatchObject({
      model: 'qwen3:8b', stream: true, think: false, keep_alive: '30m', format: { type: 'object' }, options: { temperature: 0, num_ctx: 8192 },
    });
  });

  it.each<[string, Behavior]>([
    ['is gone', { chat: () => { throw new TypeError('Failed to fetch'); } }],
    ['breaks off in the middle', { chat: stream([say('{"half')], true) }],
    ['stops without finishing', { chat: stream([say('{"half')]) }],
    ['reports an error', { chat: () => Response.json({ error: 'out of memory' }, { status: 500 }) }],
    ['reports an error while writing', { chat: stream([say('{"half'), `${JSON.stringify({ error: 'crashed' })}\n`]) }],
  ])('asks this device once when the other computer %s', async (_, broken) => {
    servers = { [PC]: broken, [LOCAL]: { chat: stream([say('whole'), END]) } };
    const router = await ready();
    const onRestart = vi.fn();
    expect(await router.ask(ask({ onRestart }))).toBe('whole');
    expect(chats()).toEqual([PC, LOCAL]);
    expect(onRestart).toHaveBeenCalledOnce();
    expect(router.get().status).toMatchObject({ activeTier: 'local', endpointUrl: LOCAL });
  });

  it('gives up, and hides AI, when this device has stopped too', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    const router = await ready();
    const told = vi.fn();
    router.subscribe(told);
    servers = {};
    await expect(router.ask(ask())).rejects.toBeInstanceOf(AiError);
    expect(router.get().status).toMatchObject({ activeTier: 'none', endpointUrl: null });
    expect(told).toHaveBeenCalled();
    // Trying again looks again.
    servers = { [LOCAL]: {} };
    expect(await router.ask(ask())).toBe('ok');
  });

  it('stays with the chosen computer when told to use only that one', async () => {
    servers = { [PC]: {}, [LOCAL]: {} };
    const router = await ready({ mode: 'pc' });
    delete servers[PC];
    await expect(router.ask(ask())).rejects.toMatchObject({ problem: 'unreachable' });
    expect(chats()).toEqual([PC]);
    expect(router.get().status.activeTier).toBe('none');
  });

  it('does not ask elsewhere when the text was too long or the person stopped it', async () => {
    servers = { [PC]: { chat: stream([say('{"'), `${JSON.stringify({ done: true, done_reason: 'length' })}\n`]) }, [LOCAL]: {} };
    const router = await ready();
    await expect(router.ask(ask())).rejects.toMatchObject({ problem: 'too-long' });
    const stop = new AbortController();
    servers[PC] = { silent: true };
    const asking = router.ask(ask({ signal: stop.signal }));
    stop.abort();
    await expect(asking).rejects.toMatchObject({ problem: 'cancelled' });
    expect(chats()).toEqual([PC, PC]);
    expect(router.get().status.activeTier).toBe('pc');
  });
});
