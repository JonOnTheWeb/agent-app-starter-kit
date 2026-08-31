/**
 * src/main/integrations/google-calendar/client.ts
 *
 * Reads events from the user's primary Google Calendar. One endpoint, read-only, with
 * every page of the reply parsed by Zod before it is used.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Reach the network except through `guardedFetch`.
 * - Put a response body in an error message. It can echo the request, token included.
 * - Return data that has not passed `EventListSchema`.
 */

import { AppError } from '../../errors';
import { guardedFetch } from '../../net/guarded-fetch';
import { forgetAccessToken, getAccessToken } from './oauth';
import { EventListSchema, type CalendarEvent } from './schemas';

const EVENTS_URL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
/** Google's maximum page size for this endpoint. */
const PAGE_SIZE = 250;
/** A week of even a busy calendar fits in one page. The cap bounds a pathological account. */
const MAX_PAGES = 4;

function eventsPageUrl(timeMin: Date, timeMax: Date, pageToken: string | undefined): string {
  const url = new URL(EVENTS_URL);
  const query = new URLSearchParams({
    // Expand recurring events into individual instances, which is the only form in which
    // the API will order them by start time.
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: String(PAGE_SIZE),
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
  });
  if (pageToken !== undefined) {
    query.set('pageToken', pageToken);
  }
  url.search = query.toString();
  return url.toString();
}

/** One authenticated request. A first 401 triggers a single token refresh and retry. */
async function requestPage(url: string, retryOnUnauthorised: boolean): Promise<Response> {
  const token = await getAccessToken();
  const response = await guardedFetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });

  if (response.status === 401) {
    if (retryOnUnauthorised) {
      // The token may have been revoked since it was issued. Refresh once and try again.
      forgetAccessToken();
      return requestPage(url, false);
    }
    throw new AppError('auth', 'Google rejected the calendar request. Connect your calendar again.');
  }
  if (!response.ok) {
    throw new AppError('upstream', `Google Calendar returned HTTP ${response.status}.`);
  }
  return response;
}

/** Every event on the primary calendar that overlaps the interval, in start order. */
export async function listPrimaryEvents(timeMin: Date, timeMax: Date): Promise<CalendarEvent[]> {
  const events: CalendarEvent[] = [];
  let pageToken: string | undefined;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const response = await requestPage(eventsPageUrl(timeMin, timeMax, pageToken), true);
    const payload: unknown = await response.json().catch(() => null);
    const parsed = EventListSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError('upstream', 'Google Calendar returned events in an unexpected shape.');
    }
    events.push(...parsed.data.items);
    pageToken = parsed.data.nextPageToken;
    if (pageToken === undefined) {
      break;
    }
  }

  return events;
}
