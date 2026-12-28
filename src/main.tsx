import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { removeStrayBytes } from './db/backup';
import { db } from './db/db';
import { applySavedLook } from './lib/theme';
import './styles.css';

applySavedLook();
const root = createRoot(document.getElementById('root')!);

db.open().then(
  () => {
    root.render(<StrictMode><App /></StrictMode>);
    void removeStrayBytes().catch(() => {});
  },
  () => root.render(
    <div className="mx-auto max-w-md space-y-3 p-6 pt-16">
      <h1 className="text-2xl font-bold">This browser is blocking storage</h1>
      <p>Travel Hub keeps everything on your device, so it needs storage to work. Leave private browsing, or allow site data for this page, then reload.</p>
    </div>,
  ),
);
