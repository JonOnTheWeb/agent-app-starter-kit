/**
 * src/main/index.ts
 *
 * Main process entry point. Validates the manifest, hardens the session, registers the
 * IPC handlers, and opens the window. Nothing else: features live in their own modules.
 *
 * This module must never create a second window or relax a session setting.
 */

import { app, BrowserWindow, session } from 'electron';

import { loadCapabilities } from './config/load';
import { registerIpcHandlers } from './ipc';
import { installContentSecurityPolicy } from './security/csp';
import { createMainWindow } from './window';

// Validated before anything else runs. Exits the process if the manifest is invalid.
const capabilities = loadCapabilities();

app.setAppUserModelId(capabilities.app.appId);

app.on('web-contents-created', (_event, contents) => {
  // Belt and braces alongside `webviewTag: false`: refuse any attempt to attach a webview.
  contents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });
});

app.whenReady().then(() => {
  installContentSecurityPolicy(session.defaultSession, { development: !app.isPackaged });

  // The renderer has no legitimate need for the camera, microphone, location, or
  // notifications. Deny every permission request rather than prompting the user.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false);
  });

  registerIpcHandlers();
  createMainWindow(capabilities.app.name);

  app.on('activate', () => {
    // macOS re-activates a running app with no windows when its dock icon is clicked.
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow(capabilities.app.name);
    }
  });
});

app.on('window-all-closed', () => {
  // macOS convention is to stay running until the user quits explicitly.
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
