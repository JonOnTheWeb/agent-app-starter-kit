/**
 * src/preload/index.ts
 *
 * The bridge between the sandboxed renderer and the main process. It exposes exactly one
 * object, `window.app`, with one named method per IPC channel.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Expose `ipcRenderer`, or a generic `invoke(channel, payload)` passthrough. Either one
 *   hands the renderer every channel the main process will ever register.
 * - Import runtime code from anything beyond `electron` and `src/shared/channels.ts`. It
 *   runs sandboxed and is bundled into a single file; a dependency here becomes part of
 *   the boundary. Type-only imports from `src/shared` are erased at build time and are fine.
 * - Hold or return a secret. It relays results; the main process decides what is in them.
 */

import { contextBridge, ipcRenderer } from 'electron';

import { CHANNELS } from '../shared/channels';
import type { AppApi } from '../shared/ipc';
import type { IpcResult } from '../shared/result';

/** Send a request over a fixed channel. Not exposed to the renderer. */
function request<T>(channel: string, payload?: unknown): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, payload) as Promise<IpcResult<T>>;
}

const api: AppApi = {
  getSetupStatus: () => request(CHANNELS.setupStatus),
  saveSecret: (input) => request(CHANNELS.setupSaveSecret, input),
  clearSecret: (input) => request(CHANNELS.setupClearSecret, input),
  listPermissions: () => request(CHANNELS.permissionsList),
  openExternal: (input) => request(CHANNELS.linksOpen, input),
  getCalendarStatus: () => request(CHANNELS.calendarStatus),
  connectCalendar: () => request(CHANNELS.calendarConnect),
  disconnectCalendar: () => request(CHANNELS.calendarDisconnect),
  getWeekSummary: (input) => request(CHANNELS.calendarWeekSummary, input),
  generateSuggestions: () => request(CHANNELS.suggestionsGenerate),
};

contextBridge.exposeInMainWorld('app', api);
