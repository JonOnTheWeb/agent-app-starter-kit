/**
 * src/main/window.ts
 *
 * Creates the single application window with its security settings fixed in code.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Read window security settings from configuration. They are literals here so that a
 *   feature change cannot weaken them, and `tests/security-invariants.test.ts` asserts
 *   the exact values.
 * - Allow the window to navigate away from the app, or open a second window. A page that
 *   navigates elsewhere would carry the preload's `window.app` with it.
 *
 * DO NOT MODIFY without reading `docs/security.md`. A `PreToolUse` hook in
 * `.claude/settings.json` blocks agent edits to this file without confirmation.
 */

import { join } from 'node:path';
import { BrowserWindow } from 'electron';

import { isAppPage, rendererUrl } from './renderer-url';
import { isExternalUrlAllowed, openExternalLink } from './security/external-links';

/** Whether a navigation target is the app itself (a hot reload, or a hash change). */
export function createMainWindow(title: string): BrowserWindow {
  const window = new BrowserWindow({
    title,
    width: 1100,
    height: 760,
    minWidth: 800,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      // The four settings below are the process isolation boundary. Do not change them.
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
    },
  });

  const appUrl = rendererUrl();

  // Threat: a compromised page navigates the window to a remote site, which then runs
  // with `window.app` available. Refuse every navigation that is not the app itself.
  window.webContents.on('will-navigate', (event, url) => {
    if (!isAppPage(url)) {
      event.preventDefault();
    }
  });

  // Threat: `window.open` or a target="_blank" link creates a second window with the
  // same preload. Never create one. Hand declared links to the system browser instead.
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (isExternalUrlAllowed(url)) {
      void openExternalLink(url);
    }
    return { action: 'deny' };
  });

  window.on('ready-to-show', () => {
    window.show();
  });

  void window.loadURL(appUrl);

  return window;
}
