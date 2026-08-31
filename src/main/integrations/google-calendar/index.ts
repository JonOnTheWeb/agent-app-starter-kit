/**
 * src/main/integrations/google-calendar/index.ts
 *
 * Public surface of the Google Calendar integration, and the reference shape for every
 * integration in this repository: sign-in in the main process (`oauth.ts`), requests
 * through `guardedFetch` with Zod-parsed replies (`client.ts`), pure statistics
 * (`stats.ts`), and a small on-disk cache so the dashboard opens quickly.
 *
 * The IPC handlers in `src/main/ipc/calendar.ts` call these four functions and nothing
 * else. This module must never return a token or a raw API reply.
 */

import { WeekSummarySchema, type WeekSummary, type WeekSummaryInput } from '../../../shared/ipc';
import { AppError } from '../../errors';
import { RequestTimeoutError } from '../../net/guarded-fetch';
import { deleteSecret, hasSecret } from '../../secrets/store';
import { clearCache, readCache, writeCache } from '../../storage/cache';
import { listPrimaryEvents } from './client';
import { forgetAccessToken, REFRESH_TOKEN_KEY, runSignInFlow } from './oauth';
import { buildWeekSummary, formatLocalDate, weekRange } from './stats';

const CACHE_NAME = 'week-summary';
/** A cached week is served without asking Google again until it is this old. */
const CACHE_MAX_AGE_MS = 15 * 60_000;

export async function isCalendarConnected(): Promise<boolean> {
  return hasSecret(REFRESH_TOKEN_KEY);
}

export async function connectCalendar(): Promise<void> {
  await runSignInFlow();
}

export async function disconnectCalendar(): Promise<void> {
  await deleteSecret(REFRESH_TOKEN_KEY);
  forgetAccessToken();
  await clearCache(CACHE_NAME);
}

/** A cached summary is only relevant while it starts today: at midnight the range moves on. */
function coversToday(summary: WeekSummary, now: Date): boolean {
  return formatLocalDate(new Date(summary.rangeStart)) === formatLocalDate(now);
}

function isFresh(summary: WeekSummary, now: Date): boolean {
  const age = now.getTime() - Date.parse(summary.fetchedAt);
  return age >= 0 && age < CACHE_MAX_AGE_MS;
}

/** Transport failures, as opposed to a reply Google chose to send. The cache may stand in for these. */
function isNetworkFailure(error: unknown): boolean {
  if (error instanceof AppError) {
    return error.code === 'network';
  }
  // A TypeError reading "fetch failed" is how Node reports an unreachable host.
  return error instanceof RequestTimeoutError || (error instanceof TypeError && error.message === 'fetch failed');
}

export async function getWeekSummary(input: WeekSummaryInput): Promise<WeekSummary> {
  if (!(await isCalendarConnected())) {
    throw new AppError('not-configured', 'Connect your Google Calendar first.');
  }

  const now = new Date();
  const cached = await readCache(CACHE_NAME, WeekSummarySchema);
  const fallback = cached !== null && coversToday(cached, now) ? { ...cached, fromCache: true } : null;
  if (fallback !== null && input.forceRefresh !== true && isFresh(fallback, now)) {
    return fallback;
  }

  const range = weekRange(now);
  try {
    const events = await listPrimaryEvents(range.start, range.end);
    const summary = buildWeekSummary(events, { now });
    await writeCache(CACHE_NAME, summary);
    return summary;
  } catch (error) {
    // Offline with today's week already on disk: stale data beats an error screen.
    if (fallback !== null && isNetworkFailure(error)) {
      return fallback;
    }
    throw error;
  }
}
