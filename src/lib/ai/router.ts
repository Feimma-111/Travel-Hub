import type { AiSettings } from '../../db/schema';
import { THIS_DEVICE, parseAddress } from './address';
import { isPhone } from '../storage';
import { AiError, chat, findModels, isConnectionProblem, isThere, permissionFor, type AiProblem, type ChatRequest } from './ollama';

/** `pc` is another computer you own. `local` is the device the app runs on. */
export type Tier = 'pc' | 'local';

export type AiStatus = {
  activeTier: Tier | 'none';
  endpointUrl: string | null;
  activeModel: string | null;
  availableModels: string[];
  latencyMs: number | null;
  overrideMode: AiSettings['mode'];
};

export type TierResult =
  | { state: 'unset' }
  /** Not contacted: it is not the chosen one, or it never worked here and nobody asked. */
  | { state: 'waiting' }
  | { state: 'ready'; url: string; model: string; models: string[]; latencyMs: number }
  | { state: 'failed'; url: string; problem: AiProblem; detail: string; models: string[] };

export type Snapshot = { status: AiStatus; tiers: Record<Tier, TierResult>; checking: boolean };

const none = (overrideMode: AiSettings['mode']): AiStatus =>
  ({ activeTier: 'none', endpointUrl: null, activeModel: null, availableModels: [], latencyMs: null, overrideMode });

type Target = { url: string; model: string; timeoutMs: number };
export function targetOf(tier: Tier, ai: AiSettings): Target | null {
  if (tier === 'local' && isPhone()) return null;
  const typed = tier === 'pc' ? ai.pcUrl : ai.localUrl || THIS_DEVICE;
  const { url } = parseAddress(typed);
  if (!typed || !url) return null;
  return tier === 'pc' ? { url, model: ai.pcModel, timeoutMs: ai.pcTimeoutMs } : { url, model: ai.localModel, timeoutMs: ai.localTimeoutMs };
}

/** Another computer comes first, because it is usually the faster one. */
const tiersFor = (mode: AiSettings['mode']): Tier[] => (mode === 'auto' ? ['pc', 'local'] : mode === 'off' ? [] : [mode]);

const PERMISSION_MS = 30_000;

/** `asked` is true after a tap, `known` holds the addresses that have answered before. */
async function checkTier(tier: Tier, ai: AiSettings, asked: boolean, known: Set<string>): Promise<TierResult> {
  const target = targetOf(tier, ai);
  if (!target) return { state: 'unset' };
  const { url, model } = target;
  let { timeoutMs } = target;
  // Browsers ask for permission on the first contact, so that must follow a tap.
  if (!tiersFor(ai.mode).includes(tier) || (!asked && !known.has(url))) return { state: 'waiting' };
  try {
    if (asked && (await permissionFor(url)) === 'prompt') {
      // Someone has to read the browser's question first. Their time does not count as the computer's.
      timeoutMs = Math.max(timeoutMs, PERMISSION_MS);
      await findModels(url, timeoutMs);
    }
    const { models, latencyMs } = await findModels(url, timeoutMs);
    const chosen = model || models[0];
    if (!chosen) return { state: 'failed', url, problem: 'no-model', detail: '', models };
    if (!models.includes(chosen)) return { state: 'failed', url, problem: 'no-model', detail: chosen, models };
    return { state: 'ready', url, model: chosen, models, latencyMs };
  } catch (error) {
    let problem = error instanceof AiError ? error.problem : 'unreachable';
    // Only worth a closer look when someone is waiting for the reason.
    if (asked && problem === 'unreachable') {
      const permission = await permissionFor(url);
      if (permission === 'denied') problem = 'blocked';
      // While the question is still open, another request would only ask it again.
      else if (permission !== 'prompt' && (await isThere(url, target.timeoutMs))) problem = 'refused';
    }
    return { state: 'failed', url, problem, detail: '', models: [] };
  }
}

export function pick(mode: AiSettings['mode'], tiers: Record<Tier, TierResult>): AiStatus {
  for (const tier of tiersFor(mode)) {
    const r = tiers[tier];
    if (r.state === 'ready') {
      return { activeTier: tier, endpointUrl: r.url, activeModel: r.model, availableModels: r.models, latencyMs: r.latencyMs, overrideMode: mode };
    }
  }
  return none(mode);
}

export type Ask = Pick<ChatRequest, 'system' | 'user' | 'format' | 'signal' | 'onText'> & {
  /** The connection was lost and the question is asked again on this device. */
  onRestart?: () => void;
};

/** Finds a model, keeps track of whether it still answers, and moves to the next one if it does not. */
export class AiRouter {
  private settings: AiSettings | null = null;
  private run = 0;
  private known = new Set<string>();
  private listeners = new Set<() => void>();
  private snapshot: Snapshot = {
    status: none('off'), tiers: { pc: { state: 'unset' }, local: { state: 'unset' } }, checking: false,
  };

  /** `remember` stores an address that has worked, so later checks may contact it without a tap. */
  constructor(private readonly remember: (url: string) => void = () => {}) {}

  get = (): Snapshot => this.snapshot;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private set(changes: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...changes };
    for (const listener of this.listeners) listener();
  }

  /** Checks again only if something about the connection was changed. */
  follow(settings: AiSettings): void {
    const key = (s: AiSettings | null) => JSON.stringify({ ...s, known: null });
    if (key(settings) !== key(this.settings)) void this.detect(settings, false);
  }
  /** Looks again without a tap, for example when the phone is unlocked. */
  refresh = (): void => {
    if (this.settings && this.settings.mode !== 'off' && !this.snapshot.checking) void this.detect(this.settings, false);
  };

  /** Looks for a model. `asked` is true when it follows a tap. */
  async detect(settings: AiSettings, asked: boolean): Promise<AiStatus> {
    this.settings = settings;
    for (const url of settings.known) this.known.add(url);
    const run = ++this.run;
    if (settings.mode === 'off') {
      const unset = { state: 'unset' } as const;
      this.set({ status: none('off'), tiers: { pc: unset, local: unset }, checking: false });
      return this.snapshot.status;
    }
    this.set({ checking: true });
    const [pc, local] = await Promise.all([checkTier('pc', settings, asked, this.known), checkTier('local', settings, asked, this.known)]);
    // A newer check has started, so this answer is out of date.
    if (run !== this.run) return this.snapshot.status;
    for (const r of [pc, local]) {
      if (r.state !== 'ready' || this.known.has(r.url)) continue;
      this.known.add(r.url);
      this.remember(r.url);
    }
    const tiers = { pc, local };
    this.set({ status: pick(settings.mode, tiers), tiers, checking: false });
    return this.snapshot.status;
  }

  /** Records that a tier stopped answering, and moves to whatever is left. */
  private lost(tier: Tier, url: string, error: unknown, local: TierResult | null = null): AiStatus {
    const problem = error instanceof AiError ? error.problem : 'unreachable';
    const tiers = { ...this.snapshot.tiers, ...(local && { local }), [tier]: { state: 'failed', url, problem, detail: '', models: [] } } as Snapshot['tiers'];
    this.set({ tiers, status: pick(this.snapshot.status.overrideMode, tiers) });
    return this.snapshot.status;
  }

  /**
   * Asks the active model. If the other computer stops answering, this device
   * is checked and asked once. If that fails too, all AI screens go away.
   */
  async ask({ onRestart, ...question }: Ask): Promise<string> {
    const { settings } = this;
    // After a failure, asking again is the moment to look again.
    if (settings && this.snapshot.status.activeTier === 'none') await this.detect(settings, true);
    const { activeTier: tier, endpointUrl: url, activeModel: model } = this.snapshot.status;
    if (!settings || tier === 'none' || !url || !model) throw new AiError('unreachable');
    const keepAlive = settings.keepAlive;
    try {
      return await chat(url, { ...question, model, keepAlive });
    } catch (error) {
      if (!isConnectionProblem(error)) throw error;
      const local = tier === 'pc' && settings.mode === 'auto' ? await checkTier('local', settings, false, this.known) : null;
      if (question.signal.aborted) throw new AiError('cancelled');
      const next = this.lost(tier, url, error, local);
      if (next.activeTier === 'none') throw error;
      onRestart?.();
      try {
        return await chat(next.endpointUrl!, { ...question, model: next.activeModel!, keepAlive });
      } catch (second) {
        if (isConnectionProblem(second)) this.lost('local', next.endpointUrl!, second);
        throw second;
      }
    }
  }
}
