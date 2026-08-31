/**
 * src/shared/channels.ts
 *
 * The complete list of IPC channels. The preload exposes one named method per channel
 * and nothing else, so this file is the whole surface the renderer can reach.
 *
 * Keep it free of imports: the preload runs sandboxed and is bundled to a single file,
 * and a dependency pulled in here would end up inside it.
 *
 * Adding a channel means: add it here, add a handler under `src/main/ipc/`, add a named
 * method to `src/preload/index.ts`, and add its types to `src/shared/ipc.ts`.
 */

export const CHANNELS = {
  setupStatus: 'setup:status',
  setupSaveSecret: 'setup:save-secret',
  setupClearSecret: 'setup:clear-secret',
  permissionsList: 'permissions:list',
  linksOpen: 'links:open',
  calendarStatus: 'calendar:status',
  calendarConnect: 'calendar:connect',
  calendarDisconnect: 'calendar:disconnect',
  calendarWeekSummary: 'calendar:week-summary',
  suggestionsGenerate: 'suggestions:generate',
} as const;

export type Channel = (typeof CHANNELS)[keyof typeof CHANNELS];
