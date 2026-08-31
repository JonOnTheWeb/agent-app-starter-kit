/**
 * src/main/renderer-url.ts
 *
 * The URL the renderer is loaded from: Vite's dev server when unpackaged, otherwise the
 * built index.html as a `file:` URL. `window.ts` loads it and `ipc/handle.ts` refuses
 * any IPC sender whose frame is not at it, so both must read the same value from here.
 */

import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app } from 'electron';

/** Whether `candidate` is the app page itself: same origin and path, ignoring query and hash. */
export function isAppPage(candidate: string): boolean {
  try {
    const target = new URL(candidate);
    const own = new URL(rendererUrl());
    if (target.origin !== own.origin) return false;
    // Node and Chromium disagree on the case of a Windows drive letter in file: URLs.
    return process.platform === 'win32'
      ? target.pathname.toLowerCase() === own.pathname.toLowerCase()
      : target.pathname === own.pathname;
  } catch {
    return false;
  }
}

export function rendererUrl(): string {
  const devServer = process.env['ELECTRON_RENDERER_URL'];
  if (!app.isPackaged && devServer) {
    return devServer;
  }
  return pathToFileURL(join(__dirname, '../renderer/index.html')).href;
}
