/**
 * src/main/ipc/index.ts
 *
 * Registers every IPC handler. One file per domain under this directory; each exports a
 * `register...Handlers` function and is listed here. If a channel exists in
 * `src/shared/channels.ts` but no handler is registered, the renderer's call rejects
 * with "No handler registered", which is the signal that this list is incomplete.
 */

import { registerCalendarHandlers } from './calendar';
import { registerSetupHandlers } from './setup';
import { registerSuggestionHandlers } from './suggestions';

export function registerIpcHandlers(): void {
  registerSetupHandlers();
  registerCalendarHandlers();
  registerSuggestionHandlers();
}
