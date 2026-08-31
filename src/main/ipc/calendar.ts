/**
 * src/main/ipc/calendar.ts
 *
 * IPC handlers for the Google Calendar integration. Each is a thin call into
 * `src/main/integrations/google-calendar/index.ts`; the logic lives there so it can be
 * exercised without the IPC layer.
 *
 * This module must never return a token or a raw API reply. Only the shapes declared in
 * `src/shared/ipc.ts` cross to the renderer.
 */

import { CHANNELS } from '../../shared/channels';
import { EmptyInputSchema, WeekSummaryInputSchema, type CalendarStatus } from '../../shared/ipc';
import {
  connectCalendar,
  disconnectCalendar,
  getWeekSummary,
  isCalendarConnected,
} from '../integrations/google-calendar';
import { handle } from './handle';

async function getCalendarStatus(): Promise<CalendarStatus> {
  return { connected: await isCalendarConnected() };
}

export function registerCalendarHandlers(): void {
  handle(CHANNELS.calendarStatus, EmptyInputSchema, getCalendarStatus);
  handle(CHANNELS.calendarConnect, EmptyInputSchema, connectCalendar);
  handle(CHANNELS.calendarDisconnect, EmptyInputSchema, disconnectCalendar);
  handle(CHANNELS.calendarWeekSummary, WeekSummaryInputSchema, getWeekSummary);
}
