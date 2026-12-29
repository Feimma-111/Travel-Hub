export const OLLAMA_PORT = '11434';
export const THIS_DEVICE = `http://127.0.0.1:${OLLAMA_PORT}`;

const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

export const isLoopback = (host: string): boolean => host === 'localhost' || host === '[::1]' || /^127\./.test(host);

/** Addresses that only work inside your own network, or your own Tailscale network. */
function isPrivate(host: string): boolean {
  if (isLoopback(host) || host.endsWith('.local') || host.endsWith('.ts.net')) return true;
  const v4 = V4.exec(host)?.slice(1).map(Number);
  if (v4) {
    const [a, b] = v4 as [number, number];
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (host.startsWith('[')) return /^\[(f[cd]|fe[89ab])/i.test(host);
  // A plain computer name, such as "studio".
  return !host.includes('.');
}

export type Address = { url: string; error?: undefined } | { url?: undefined; error: string };

/**
 * Turns what was typed into an address the app may contact, or says why not.
 * Trips must never reach a stranger's server, so public addresses are refused.
 * The page's security policy allows the same ports and nothing else.
 */
export function parseAddress(typed: string): Address {
  const text = typed.trim();
  if (!text) return { error: 'Enter the address of the computer' };
  const withScheme = /^[a-z]+:\/\//i.test(text) ? text : `${/\.ts\.net(?::\d+)?\/?$/i.test(text) ? 'https' : 'http'}://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { error: 'This is not an address. It looks like 192.168.1.20 or studio.example.ts.net' };
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    return { error: 'Use a plain address, such as http://192.168.1.20:11434' };
  }
  const host = url.hostname.toLowerCase();
  if (!isPrivate(host)) return { error: 'This address is on the public internet. Use one from your own network or Tailscale.' };
  const tailscaleHttps = url.protocol === 'https:' && host.endsWith('.ts.net');
  if (tailscaleHttps) return { url: url.origin };
  if (url.port && url.port !== OLLAMA_PORT) return { error: `Ollama uses port ${OLLAMA_PORT}. The app does not contact other ports.` };
  return { url: `${url.protocol}//${host}:${OLLAMA_PORT}` };
}
