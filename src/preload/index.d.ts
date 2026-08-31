/**
 * src/preload/index.d.ts
 *
 * Type declaration for `window.app`, the object the preload exposes. Included by
 * `tsconfig.web.json` so the renderer gets a typed API without importing the preload.
 */

import type { AppApi } from '../shared/ipc';

declare global {
  interface Window {
    app: AppApi;
  }
}

export {};
