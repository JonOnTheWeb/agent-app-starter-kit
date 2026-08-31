/**
 * electron.vite.config.ts
 *
 * Build configuration for the three processes. electron-vite compiles `src/main` and
 * `src/preload` for Node and `src/renderer` for Chromium, and wires up hot reload in
 * development.
 *
 * This file must never change what the renderer is allowed to do. Window security lives
 * in `src/main/window.ts` and the Content Security Policy in `src/main/security/csp.ts`.
 */

import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

import { DEV_CSP_NONCE } from './src/shared/csp-nonce';

export default defineConfig(({ command }) => ({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        // Matches the `@/*` path in tsconfig.web.json. shadcn components import
        // `@/lib/utils`, so keep the alias if you add more of them.
        '@': resolve('src/renderer'),
      },
    },
    plugins: [react(), tailwindcss()],
    html: {
      // Under `npm run dev` Vite injects styles and the React refresh preamble as inline
      // tags. Tagging them with a nonce lets the CSP in src/main/security/csp.ts allow
      // exactly those tags without resorting to unsafe-inline. Production builds emit
      // plain files and get no nonce at all.
      cspNonce: command === 'serve' ? DEV_CSP_NONCE : undefined,
    },
  },
}));
