/**
 * src/shared/ipc.ts
 *
 * The typed contract between the renderer and the main process. Every request payload
 * has a Zod schema because the renderer is untrusted: `src/main/ipc/handle.ts` validates
 * it before a handler runs. Responses are typed so both sides agree on the shape. The
 * renderer imports only types from here. This file must never import from `src/main`.
 */

import { z } from 'zod';

import type { AppCapabilities } from '../../app.config';
import type { IpcResult } from './result';

/** Channels that take no arguments still validate against this, so a stray payload fails loudly. */
export const EmptyInputSchema = z.object({}).strict();

export const SecretKeyInputSchema = z.object({ key: z.string().min(1).max(100) });
export type SecretKeyInput = z.infer<typeof SecretKeyInputSchema>;

export const SaveSecretInputSchema = SecretKeyInputSchema.extend({
  // A pasted OAuth client secret or API key is well under this; anything larger is a mistake.
  value: z.string().min(1).max(8192),
});
export type SaveSecretInput = z.infer<typeof SaveSecretInputSchema>;

export const OpenExternalInputSchema = z.object({ url: z.url().max(2048) });
export type OpenExternalInput = z.infer<typeof OpenExternalInputSchema>;

/** `forceRefresh` skips the on-disk cache and asks Google again. */
export const WeekSummaryInputSchema = z.object({ forceRefresh: z.boolean().optional() });
export type WeekSummaryInput = z.infer<typeof WeekSummaryInputSchema>;

/** One declared secret and whether a value is currently stored for it. */
export interface SecretStatus {
  key: string;
  label: string;
  reason: string;
  setupDoc: string;
  required: boolean;
  present: boolean;
}

export interface SetupStatus {
  secrets: SecretStatus[];
  /** True when every secret marked `required` in the manifest has a stored value. */
  ready: boolean;
}

export interface CalendarStatus {
  /** True when a Google refresh token is stored, meaning sign-in has completed once. */
  connected: boolean;
}

// Schemas rather than interfaces: the summary is read back from the disk cache, a boundary too.
export const WeekEventSchema = z.object({
  title: z.string(),
  /** ISO 8601 timestamps. All-day events use the start of the day in the local zone. */
  start: z.string(),
  end: z.string(),
  allDay: z.boolean(),
});
export type WeekEvent = z.infer<typeof WeekEventSchema>;

export const WeekDaySchema = z.object({
  /** Local calendar date as YYYY-MM-DD, and a short weekday label for display, e.g. "Mon". */
  date: z.string(),
  label: z.string(),
  eventCount: z.number().int().nonnegative(),
  bookedHours: z.number().nonnegative(),
  meetingFree: z.boolean(),
});
export type WeekDay = z.infer<typeof WeekDaySchema>;

export const FreeBlockSchema = z.object({
  start: z.string(),
  end: z.string(),
  hours: z.number().nonnegative(),
});
export type FreeBlock = z.infer<typeof FreeBlockSchema>;

export const WeekSummarySchema = z.object({
  rangeStart: z.string(),
  rangeEnd: z.string(),
  timeZone: z.string(),
  eventCount: z.number().int().nonnegative(),
  bookedHours: z.number().nonnegative(),
  largestFreeBlock: FreeBlockSchema.nullable(),
  /** Dates (YYYY-MM-DD) in the range with no timed events. */
  meetingFreeDays: z.array(z.string()),
  days: z.array(WeekDaySchema),
  events: z.array(WeekEventSchema),
  /** When Google was asked, as an ISO 8601 timestamp, and whether this copy came from the cache. */
  fetchedAt: z.string(),
  fromCache: z.boolean(),
});
export type WeekSummary = z.infer<typeof WeekSummarySchema>;

export const SuggestionSchema = z.object({
  title: z.string().min(1).max(200),
  detail: z.string().min(1).max(2000),
});
export type Suggestion = z.infer<typeof SuggestionSchema>;

export const SuggestionsResultSchema = z.object({
  suggestions: z.array(SuggestionSchema).min(1).max(10),
  /** The model that produced the suggestions, for display. */
  model: z.string(),
});
export type SuggestionsResult = z.infer<typeof SuggestionsResultSchema>;

/**
 * Exactly what `window.app` exposes: one named method per channel in `channels.ts`. No
 * generic `invoke`, which would hand the renderer every channel main ever registers.
 */
export interface AppApi {
  getSetupStatus(): Promise<IpcResult<SetupStatus>>;
  saveSecret(input: SaveSecretInput): Promise<IpcResult<void>>;
  clearSecret(input: SecretKeyInput): Promise<IpcResult<void>>;
  listPermissions(): Promise<IpcResult<AppCapabilities>>;
  openExternal(input: OpenExternalInput): Promise<IpcResult<void>>;
  getCalendarStatus(): Promise<IpcResult<CalendarStatus>>;
  connectCalendar(): Promise<IpcResult<void>>;
  disconnectCalendar(): Promise<IpcResult<void>>;
  getWeekSummary(input: WeekSummaryInput): Promise<IpcResult<WeekSummary>>;
  generateSuggestions(): Promise<IpcResult<SuggestionsResult>>;
}
