/**
 * src/main/config/load.ts
 *
 * Validates the capability manifest at startup. An invalid manifest is fatal: the app
 * shows the validation errors and exits, because running with a manifest that cannot be
 * trusted would mean running with no boundary at all.
 *
 * This module must never fall back to permissive defaults.
 */

import { app, dialog } from 'electron';

import capabilities, { type AppCapabilities } from '../../../app.config';
import { validateCapabilities } from './schema';

export function loadCapabilities(): AppCapabilities {
  const result = validateCapabilities(capabilities);

  if (result.ok) {
    return result.value;
  }

  const message =
    'app.config.ts failed validation and the application cannot start.\n\n' +
    result.message +
    '\n\nFix the manifest and run `npm run verify`.';

  console.error(message);
  // showErrorBox is one of the few dialogs that is safe before the `ready` event.
  dialog.showErrorBox('Invalid capability manifest', message);
  app.exit(1);

  // `app.exit` returns before the process actually stops. Throw so no caller can carry on
  // with an undefined manifest in the meantime.
  throw new Error(message);
}
