/**
 * src/renderer/main.tsx
 *
 * Renderer entry point. Mounts the React tree. The renderer is untrusted: it must never
 * import `electron`, `node:*`, or anything under `src/main`. Everything it needs from the
 * main process is on `window.app`, typed in `src/preload/index.d.ts`.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import App from './App';
import './globals.css';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('index.html is missing the #root element.');
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
