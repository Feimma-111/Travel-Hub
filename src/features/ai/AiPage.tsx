import { useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { Copy } from 'lucide-react';
import { updateAi } from '../../db/repo';
import type { AiSettings, Settings } from '../../db/schema';
import { THIS_DEVICE, parseAddress } from '../../lib/ai/address';
import type { Tier, TierResult } from '../../lib/ai/router';
import { isMacApp, isPhone } from '../../lib/storage';
import { Button, Field, Switch, buttonClass, copyText } from '../../ui/controls';
import { BackLink, FormPart } from '../../ui/layout';
import { toast } from '../../ui/toast';
import { Row } from '../settings/StoragePanel';
import { ai as router, useAi } from './useAi';

const tierName: Record<Tier, string> = { pc: 'Another computer', local: 'This computer' };

function explain(tier: Tier, r: Extract<TierResult, { state: 'failed' }>): { title: string; detail: string } {
  const name = tierName[tier];
  switch (r.problem) {
    case 'refused':
      return { title: `${name}: does not accept this app`, detail: `Ollama is running at ${r.url}, but it has not been told to answer this app. See “Let Ollama answer this app” below.` };
    case 'blocked':
      return { title: `${name}: your browser blocks it`, detail: 'This app may not reach devices on your network. In Chrome, open Settings > Site settings, find this site and allow local network access. Then test again.' };
    case 'no-model':
      return r.detail
        ? { title: `${name}: model not found`, detail: `${r.detail} is not installed there. Choose another model.` }
        : { title: `${name}: no model installed`, detail: 'Ollama is running. Install a model that runs on that computer, for example with: ollama pull qwen3:8b' };
    default:
      return { title: `${name}: no answer`, detail: tier === 'pc'
        ? `Nothing answered at ${r.url}. Is that computer awake, with Ollama open? If the address ends in .ts.net, is Tailscale switched on here too? On a slow connection, wait longer for an answer.`
        : `Nothing answered at ${r.url}. Is Ollama open?` };
  }
}

function TierRow({ tier, result, active }: { tier: Tier; result: TierResult; active: boolean }) {
  if (result.state === 'ready') {
    return <Row ok title={`${tierName[tier]}: ${active ? 'in use' : 'ready'}`} detail={`${result.model}, answered in ${result.latencyMs} ms`} />;
  }
  if (result.state === 'failed') return <Row ok={false} {...explain(tier, result)} />;
  return <Row ok={false} title={`${tierName[tier]}: ${result.state === 'unset' ? 'not set up' : 'not checked yet'}`}
    detail={result.state === 'unset' ? 'Enter its address below.' : 'Tap “Test and look again”.'} />;
}

export function AiPanel({ settings }: { settings: Settings }) {
  const { status, checking } = useAi();
  const on = settings.ai.mode !== 'off';
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">AI on your own computer</h2>
      <p className="text-muted">Optional. It reads pasted booking emails and fills in the form for you to check. The text goes only to a computer you own.</p>
      {on && !checking && (
        <ul className="rounded-md border border-line bg-surface">
          {status.activeTier === 'none'
            ? <Row ok={false} title="Not available right now" detail="AI buttons are hidden until it answers. Everything else works as usual." />
            : <Row ok title="Ready" detail={`${status.activeModel} on ${status.activeTier === 'pc' ? 'another computer' : 'this computer'}`} />}
        </ul>
      )}
      <Link href="/settings/ai" className={buttonClass('plain')}>{on ? 'AI settings' : 'Set up AI'}</Link>
    </section>
  );
}

const Command = ({ children }: { children: string }) => (
  <button type="button" aria-label={`Copy command ${children}`} onClick={async () => toast((await copyText(children)) ? 'Copied' : 'Could not copy. Press and hold the command instead.')}
    className="mt-1 flex min-h-12 w-full items-center gap-3 rounded-md border border-line bg-surface px-3 py-2 text-left">
    <code className="min-w-0 flex-1 font-mono text-sm font-semibold break-words select-text">{children}</code>
    <Copy size={18} className="shrink-0" aria-hidden />
  </button>
);
const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-3 pl-5">{children}</ol>;

export function AiPage({ settings }: { settings: Settings }) {
  const { status, tiers, checking } = useAi();
  const { ai } = settings;
  const phone = isPhone();
  const on = ai.mode !== 'off';
  const order: Tier[] = phone ? ['pc'] : ['local', 'pc'];

  const [typed, setTyped] = useState({ pcUrl: ai.pcUrl, localUrl: ai.localUrl });
  const addresses = { pcUrl: typed.pcUrl.trim(), localUrl: typed.localUrl.trim() };

  /** A tap is the moment to look, because the browser may ask for permission. */
  const change = async (patch: Partial<AiSettings> = {}) => {
    const next = { ...ai, ...addresses, ...patch };
    void router.detect(next, true);
    await updateAi({ ...addresses, ...patch });
  };

  const fields = (tier: Tier) => {
    const [urlKey, modelKey, timeoutKey] = tier === 'pc' ? (['pcUrl', 'pcModel', 'pcTimeoutMs'] as const) : (['localUrl', 'localModel', 'localTimeoutMs'] as const);
    const result = tiers[tier];
    const models = result.state === 'ready' || result.state === 'failed' ? result.models : [];
    const error = typed[urlKey].trim() ? parseAddress(typed[urlKey]).error : undefined;
    return (
      <fieldset key={tier} className="space-y-3">
        {/* The other computer has this as the title of its box already. */}
        <legend className={tier === 'pc' && !phone ? 'sr-only' : 'mb-2 text-lg font-bold'}>{tierName[tier]}</legend>
        <Field label="Address" error={error} hint={tier === 'pc' ? 'A home network address or a Tailscale address. Public addresses are refused.' : 'Leave it as it is unless you changed Ollama.'}>
          {(props) => (
            <input {...props} value={typed[urlKey]} inputMode="url" autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} className="control font-mono"
              placeholder={tier === 'pc' ? 'my-computer.example.ts.net' : THIS_DEVICE}
              onChange={(e) => setTyped({ ...typed, [urlKey]: e.target.value })} onBlur={() => void updateAi(addresses)} />
          )}
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Model" hint={models.length ? undefined : 'The list fills in once the computer answers.'}>
            {(props) => (
              <select {...props} value={ai[modelKey]} onChange={(e) => void change({ [modelKey]: e.target.value })} className="control">
                <option value="">Automatic{result.state === 'ready' && !ai[modelKey] ? ` (${result.model})` : ''}</option>
                {[...new Set([...models, ...(ai[modelKey] ? [ai[modelKey]] : [])])].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            )}
          </Field>
          <Field label="Wait for an answer" hint="Milliseconds before it counts as switched off">
            {(props) => (
              <input {...props} key={ai[timeoutKey]} type="number" inputMode="numeric" min={200} max={10000} step={100} defaultValue={ai[timeoutKey]} className="control font-mono"
                onBlur={(e) => {
                  const value = Math.min(10_000, Math.max(200, Math.round(e.target.valueAsNumber)));
                  if (Number.isNaN(value)) e.target.value = String(ai[timeoutKey]);
                  else if (value !== ai[timeoutKey]) void updateAi({ [timeoutKey]: value });
                }} />
            )}
          </Field>
        </div>
      </fieldset>
    );
  };

  return (
    <div className="max-w-2xl space-y-7 pb-8">
      <div>
        <BackLink href="/settings">Settings</BackLink>
        <h1 className="text-2xl font-bold">AI on your own computer</h1>
        <p className="mt-1 text-muted">
          Travel Hub can use <strong>Ollama</strong>, a free program that runs AI on a computer you own. It reads pasted emails, directions and tips, compares the facts on a border sheet, and drafts a line for a driver.
        </p>
      </div>

      <Switch label="Use AI" hint={on ? 'You check everything before it is saved' : 'Off. Nothing is contacted.'} checked={on}
        onChange={(use) => void change({ mode: use ? 'auto' : 'off' })} />

      {on && (
        <>
          <section aria-label="Status" className="space-y-3">
            <ul className="divide-y divide-line rounded-md border border-line bg-surface" aria-busy={checking}>
              {order.filter((t) => (ai.mode === 'auto' ? t === 'local' || tiers.pc.state !== 'unset' || phone : t === ai.mode || phone)).map((t) => <TierRow key={t} tier={t} result={tiers[t]} active={status.activeTier === t} />)}
            </ul>
            <Button variant="primary" disabled={checking} onClick={() => void change()}>{checking ? 'Looking…' : 'Test and look again'}</Button>
            {status.activeTier === 'none' && !isMacApp() && !order.some((t) => { const r = tiers[t]; return r.state === 'failed' && r.problem === 'blocked'; }) && <p className="text-muted">Your browser may ask if this app can connect to devices on your network. Choose <strong>Allow</strong>.</p>}
            <p role="status" className="sr-only">{checking ? 'Looking' : status.activeTier === 'none' ? 'No AI found' : `Ready: ${status.activeModel}`}</p>
          </section>

          {fields(order[0]!)}
          {order[1] && <FormPart title="Another computer" hint="A faster one at home, or for use from your phone" open={Boolean(ai.pcUrl)}>{fields('pc')}</FormPart>}

          <fieldset className="grid gap-3 sm:grid-cols-2">
            {!phone && (
              <Field label="Which one to use" hint={ai.mode === 'auto' ? 'The other computer first, then this one' : 'It does not switch by itself'}>
                {(props) => (
                  <select {...props} value={ai.mode} onChange={(e) => void change({ mode: e.target.value as AiSettings['mode'] })} className="control">
                    <option value="auto">Automatic</option><option value="pc">Only the other computer</option><option value="local">Only this computer</option>
                  </select>
                )}
              </Field>
            )}
            <Field label="Keep the model ready for" hint="Longer answers faster, but uses that computer’s memory">
              {(props) => (
                <select {...props} value={ai.keepAlive} onChange={(e) => void updateAi({ keepAlive: e.target.value as AiSettings['keepAlive'] })} className="control">
                  <option value="0s">Not at all</option><option value="5m">5 minutes</option><option value="30m">30 minutes</option><option value="2h">2 hours</option>
                </select>
              )}
            </Field>
          </fieldset>
        </>
      )}

      <Help phone={phone} />
    </div>
  );
}

const RESTART = 'killall Ollama ollama; sleep 3; open -a Ollama';
const FIREWALL = '/usr/libexec/ApplicationFirewall/socketfilterfw';
const OLLAMA = '/Applications/Ollama.app/Contents/Resources/ollama';

function Help({ phone }: { phone: boolean }) {
  const origin = location.origin;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-bold">Setting it up</h2>
      <FormPart title="Get Ollama" hint="On the computer that will run the AI">
        <Steps>
          <li>Install it from <strong>ollama.com</strong> and open it.</li>
          <li>Get a model. This one is about 5 GB and works well on a computer with 16 GB of memory.<Command>ollama pull qwen3:8b</Command></li>
          <li>Come back here and tap <strong>Test and look again</strong>.</li>
        </Steps>
      </FormPart>
      {!isMacApp() && (
        <FormPart title="Let Ollama answer this app" hint="Needed in a browser, because Ollama refuses websites it does not know">
          <Steps>
            <li>On the Mac that runs Ollama, open Terminal and enter:<Command>{`launchctl setenv OLLAMA_ORIGINS "${origin}"`}</Command></li>
            <li>Restart Ollama. Closing its window is not enough.<Command>{RESTART}</Command></li>
          </Steps>
          <p className="text-muted">macOS forgets this when it restarts, so repeat it then. On Windows and Linux, set the environment variable OLLAMA_ORIGINS to the same address. The Travel Hub Mac app does not need this step.</p>
        </FormPart>
      )}
      <FormPart title={phone ? 'Use your computer from this phone' : 'Use this computer from your phone'} hint="Through Tailscale, a private network between your own devices">
        <p>The commands are for a Mac. Enter them in Terminal, one at a time.</p>
        <Steps>
          <li>Install <strong>Tailscale</strong> on the computer and the phone, and sign in to the same account on both.</li>
          <li>Block Ollama from the Wi-Fi. This also turns on the Mac’s firewall, and asks for your Mac password.<Command>{`sudo ${FIREWALL} --add ${OLLAMA} --blockapp ${OLLAMA} --setglobalstate on`}</Command></li>
          <li>Let Ollama answer this app through Tailscale.<Command>{`launchctl setenv OLLAMA_ORIGINS "${origin}" && launchctl setenv OLLAMA_HOST "0.0.0.0:11434"`}</Command></li>
          <li>Restart Ollama. Closing its window is not enough.<Command>{RESTART}</Command></li>
          <li>Give it a private address.<Command>tailscale serve --bg --https=8444 11434</Command></li>
          <li>That shows an address like <strong>my-computer.example.ts.net:8444</strong>. {phone ? 'Turn on “Use AI” above and enter it' : 'On the phone, switch Tailscale on, turn on “Use AI” here and enter it'} under “Another computer”.</li>
        </Steps>
        <p className="text-muted">After the computer restarts, repeat steps 3 and 4. The rest stays.</p>
        <div className="rounded-md border border-warn bg-warn-bg p-3">
          <p className="font-bold text-warn">Do not skip the firewall</p>
          <p>Ollama has no password. Without step 2, anyone on the same Wi-Fi could use it. On Windows and Linux, block port 11434 in the firewall instead. Never open that port on your router.</p>
        </div>
      </FormPart>
    </section>
  );
}
