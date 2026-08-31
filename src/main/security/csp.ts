/**
 * src/main/security/csp.ts
 *
 * Applies a Content Security Policy to every response the renderer receives. The policy
 * is the second line of defence after `contextIsolation`: if something manages to inject
 * markup into the page, the CSP stops it from loading a remote script, calling out to a
 * server, or embedding the app in a frame.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Permit inline or eval sources (the unsafe-inline and unsafe-eval keywords).
 *   `tests/security-invariants.test.ts` fails the build if either appears in this file.
 * - Include the development nonce in a packaged build. A fixed nonce is only acceptable
 *   because hot reload runs on the developer's own machine against local files.
 * - Add a remote origin. The renderer never talks to the network. It asks the main
 *   process over IPC, and the main process uses `guardedFetch`.
 */

import type { Session } from 'electron';

import { DEV_CSP_NONCE } from '../../shared/csp-nonce';

export interface PolicyOptions {
  /**
   * True when running under `npm run dev`. Vite's hot reload client injects inline
   * script and style tags carrying `DEV_CSP_NONCE`, and connects back over a WebSocket.
   */
  development: boolean;
}

export function buildContentSecurityPolicy(options: PolicyOptions): string {
  const nonce = `'nonce-${DEV_CSP_NONCE}'`;
  const scriptSources = options.development ? `'self' ${nonce}` : `'self'`;
  const styleSources = options.development ? `'self' ${nonce}` : `'self'`;
  const connectSources = options.development ? `'self' ws://localhost:* ws://127.0.0.1:*` : `'self'`;
  // Vite's client spawns a blob worker to poll for the dev server after a restart.
  const workerSources = options.development ? `'self' blob:` : `'none'`;

  return [
    "default-src 'self'",
    `script-src ${scriptSources}`,
    `style-src ${styleSources}`,
    "img-src 'self' data:",
    "font-src 'self'",
    `connect-src ${connectSources}`,
    `worker-src ${workerSources}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Attach the policy to every response on the given session. Call once, before any window loads. */
export function installContentSecurityPolicy(session: Session, options: PolicyOptions): void {
  const policy = buildContentSecurityPolicy(options);

  session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [policy],
      },
    });
  });
}
