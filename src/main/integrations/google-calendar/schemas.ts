/**
 * src/main/integrations/google-calendar/schemas.ts
 *
 * Zod schemas for everything Google sends back: replies from the OAuth token endpoint
 * and pages of events from the Calendar API. A response body is a boundary like any
 * other, so nothing from Google is used until it has passed one of these. Unknown
 * fields are dropped rather than carried along.
 *
 * This module must never import from `electron` or perform IO. It is shared with the
 * pure statistics module and the unit tests, which run in plain Node.
 */

import { z } from 'zod';

/** Successful reply from the token endpoint, for both the code exchange and a refresh. */
export const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  /** Seconds until the access token expires. Google issues one-hour tokens. */
  expires_in: z.number().int().positive(),
  /** Present on the initial exchange only, and only when access_type=offline was requested. */
  refresh_token: z.string().min(1).optional(),
  token_type: z.string().optional(),
  scope: z.string().optional(),
});
export type TokenResponse = z.infer<typeof TokenResponseSchema>;

/** Error reply from the token endpoint. `invalid_grant` means the refresh token is dead. */
export const TokenErrorSchema = z.object({
  error: z.string(),
  error_description: z.string().optional(),
});

/** Either `dateTime` (a timed event) or `date` (an all-day event) is present, never both. */
export const EventTimeSchema = z.object({
  dateTime: z.string().optional(),
  date: z.string().optional(),
  timeZone: z.string().optional(),
});

export const CalendarEventSchema = z.object({
  id: z.string(),
  /** "confirmed", "tentative" or "cancelled". */
  status: z.string().optional(),
  summary: z.string().optional(),
  // Google omits start and end on cancelled events. They are optional here so one such
  // item cannot fail the whole page; the statistics module ignores events without both.
  start: EventTimeSchema.optional(),
  end: EventTimeSchema.optional(),
  /** "transparent" means the event does not block time, for example a reminder. */
  transparency: z.string().optional(),
  eventType: z.string().optional(),
});
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;

/** One page of the events list. */
export const EventListSchema = z.object({
  items: z.array(CalendarEventSchema).default([]),
  nextPageToken: z.string().optional(),
});
export type EventList = z.infer<typeof EventListSchema>;
