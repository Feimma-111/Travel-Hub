import type { Settings } from '../db/schema';

type Look = Pick<Settings, 'theme' | 'highContrast'>;
const KEY = 'travel-hub-look';
const prefersDark = () => matchMedia('(prefers-color-scheme: dark)');

export function applyLook({ theme, highContrast }: Look): void {
  const root = document.documentElement;
  root.dataset.theme = theme === 'system' ? (prefersDark().matches ? 'dark' : 'light') : theme;
  root.dataset.contrast = highContrast ? 'high' : 'normal';
  localStorage.setItem(KEY, JSON.stringify({ theme, highContrast }));
}

/** Runs before the database opens, so a dark-mode user never sees a white flash. */
export function applySavedLook(): void {
  let look: Look = { theme: 'system', highContrast: false };
  try {
    look = { ...look, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch { /* fall back to the system theme */ }
  applyLook(look);
}

export function followSystemTheme(look: Look): () => void {
  applyLook(look);
  const query = prefersDark();
  const update = () => applyLook(look);
  query.addEventListener('change', update);
  return () => query.removeEventListener('change', update);
}
