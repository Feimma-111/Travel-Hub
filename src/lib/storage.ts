export type StorageStatus = {
  /** null when the browser cannot say. */
  persisted: boolean | null;
  usage: number | null;
  quota: number | null;
  /** Opened from the Home Screen or as an installed app. */
  installed: boolean;
  ios: boolean;
  macApp: boolean;
  /** The app's own files are saved for offline use. */
  shellCached: boolean;
  /** False on plain http pages, where offline mode cannot work. */
  secure: boolean;
};

export const isIos = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  // iPadOS reports itself as a Mac.
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

/** Phones and tablets cannot run Ollama themselves. */
export const isPhone = (): boolean => isIos() || /Android/i.test(navigator.userAgent);

/** Running inside the Mac app, which carries its own copy of every app file. */
export const isMacApp = (): boolean => location.protocol === 'travelhub:';

export const isInstalled = (): boolean =>
  isMacApp() ||
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export async function requestPersistence(): Promise<boolean | null> {
  if (!navigator.storage?.persist) return null;
  try {
    return (await navigator.storage.persisted()) || (await navigator.storage.persist());
  } catch {
    return null;
  }
}

async function isShellCached(): Promise<boolean> {
  if (isMacApp()) return true;
  if (!('caches' in window) || !('serviceWorker' in navigator)) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    if (!registration?.active) return false;
    return Boolean(await caches.match(new URL('index.html', document.baseURI).href, { ignoreSearch: true }));
  } catch {
    return false;
  }
}

export async function readStorageStatus(): Promise<StorageStatus> {
  const [persisted, estimate, shellCached] = await Promise.all([
    navigator.storage?.persisted?.().catch(() => null) ?? null,
    navigator.storage?.estimate?.().catch(() => null) ?? null,
    isShellCached(),
  ]);
  return {
    persisted,
    usage: estimate?.usage ?? null,
    quota: estimate?.quota ?? null,
    installed: isInstalled(),
    ios: isIos(),
    macApp: isMacApp(),
    shellCached,
    secure: window.isSecureContext,
  };
}
