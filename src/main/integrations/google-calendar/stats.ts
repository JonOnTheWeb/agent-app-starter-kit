/**
 * src/main/integrations/google-calendar/stats.ts
 *
 * Turns calendar events into the `WeekSummary` the dashboard shows. Pure: no Electron,
 * network, filesystem or clock. The caller injects `now`, so the tests are deterministic.
 *
 * - The range runs from local midnight today for WEEK_LENGTH_DAYS days.
 * - Cancelled events, and transparent events (they do not block time), are ignored.
 * - An all-day event counts towards `eventCount` but never towards `bookedHours`.
 * - `bookedHours` merges overlapping timed events first, so double-booked time counts once.
 * - `largestFreeBlock` is the longest gap of at least MIN_FREE_BLOCK_MINUTES with no timed
 *   event, inside working hours on a working day (Monday to Friday). For today, only time
 *   after `now` counts. Null when there is none.
 * - `meetingFreeDays` lists the working days with no timed events. Weekend days are never
 *   listed, and an all-day event does not make a day busy.
 * - `days` has one entry per day in the range, following the same rules per day.
 *
 * All arithmetic uses local time through the `Date` methods, so the range and working
 * hours follow the machine's clock and survive daylight-saving transitions.
 *
 * This module must never import from `electron` or `src/main` outside this directory.
 */

import type { FreeBlock, WeekDay, WeekSummary } from '../../../shared/ipc';
import type { CalendarEvent } from './schemas';

export const WEEK_LENGTH_DAYS = 7;
export const WORKING_DAY_START_HOUR = 9;
export const WORKING_DAY_END_HOUR = 18;
/** A shorter gap is not usable time, so it is never reported as the largest free block. */
export const MIN_FREE_BLOCK_MINUTES = 30;
/** Values of `Date.getDay()`, where Sunday is 0. Monday to Friday. */
const WORKING_DAYS = new Set([1, 2, 3, 4, 5]);

export interface WeekStatsOptions {
  now: Date;
  /** IANA zone name recorded in the summary. Defaults to the machine's zone. */
  timeZone?: string;
}

interface Interval { start: Date; end: Date }
interface NormalisedEvent extends Interval { title: string; allDay: boolean }

/** Local midnight at the start of the day `dayOffset` days after `reference`. */
export function startOfLocalDay(reference: Date, dayOffset = 0): Date {
  return new Date(reference.getFullYear(), reference.getMonth(), reference.getDate() + dayOffset);
}

/** Calendar date in local time, formatted YYYY-MM-DD. */
export function formatLocalDate(date: Date): string {
  const pad = (value: number): string => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function weekRange(now: Date): Interval {
  return { start: startOfLocalDay(now), end: startOfLocalDay(now, WEEK_LENGTH_DAYS) };
}

/** All-day dates (YYYY-MM-DD) are read as local midnight; `new Date(text)` would use UTC. */
function parseEventTime(time: CalendarEvent['start']): { date: Date; allDay: boolean } | null {
  if (time?.dateTime !== undefined) {
    const date = new Date(time.dateTime);
    return Number.isNaN(date.getTime()) ? null : { date, allDay: false };
  }
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(time?.date ?? '') ?? [];
  if (year === undefined) return null;
  return { date: new Date(Number(year), Number(month) - 1, Number(day)), allDay: true };
}

function normaliseEvent(event: CalendarEvent): NormalisedEvent | null {
  if (event.status === 'cancelled' || event.transparency === 'transparent') return null;
  const start = parseEventTime(event.start);
  const end = parseEventTime(event.end);
  if (start === null || end === null) return null;
  const title = event.summary?.trim() || 'Untitled event';
  return { title, start: start.date, end: end.date, allDay: start.allDay };
}

const byStart = (a: Interval, b: Interval): number => a.start.getTime() - b.start.getTime();

const overlaps = (a: Interval, b: Interval): boolean => a.start < b.end && a.end > b.start;

function clipTo(window: Interval, intervals: Interval[]): Interval[] {
  return intervals.flatMap((interval) => {
    const start = interval.start > window.start ? interval.start : window.start;
    const end = interval.end < window.end ? interval.end : window.end;
    return start < end ? [{ start, end }] : [];
  });
}

function durationHours(interval: Interval): number {
  return (interval.end.getTime() - interval.start.getTime()) / 3_600_000;
}

/** Two decimal places, so 20 minutes is 0.33 rather than a long float. */
function roundHours(hours: number): number {
  return Math.round(hours * 100) / 100;
}

/** Merge overlapping or touching intervals, sorted by start, so shared time is counted once. */
function mergeIntervals(intervals: Interval[]): Interval[] {
  const merged: Interval[] = [];
  for (const current of [...intervals].sort(byStart)) {
    const last = merged[merged.length - 1];
    if (last === undefined || current.start > last.end) {
      merged.push({ start: current.start, end: current.end });
    } else if (current.end > last.end) {
      last.end = current.end;
    }
  }
  return merged;
}

function bookedHoursWithin(timed: Interval[], window: Interval): number {
  const merged = mergeIntervals(clipTo(window, timed));
  return roundHours(merged.reduce((sum, part) => sum + durationHours(part), 0));
}

/** Gaps in `busy` (merged, sorted) inside the working hours of a day still ahead of `now`. */
function freeBlocksOn(dayStart: Date, now: Date, busy: Interval[]): Interval[] {
  if (!WORKING_DAYS.has(dayStart.getDay())) return [];
  const atHour = (hour: number): Date =>
    new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate(), hour);
  // Time that has already passed cannot be used, so today's window opens at `now`. Once
  // `now` is past closing the window is empty, which yields no gaps.
  const opens = atHour(WORKING_DAY_START_HOUR);
  const window = { start: now > opens ? now : opens, end: atHour(WORKING_DAY_END_HOUR) };
  const gaps: Interval[] = [];
  let cursor = window.start;
  for (const blocked of clipTo(window, busy)) {
    if (blocked.start > cursor) {
      gaps.push({ start: cursor, end: blocked.start });
    }
    cursor = blocked.end;
  }
  if (cursor < window.end) {
    gaps.push({ start: cursor, end: window.end });
  }
  return gaps;
}

export function buildWeekSummary(input: CalendarEvent[], options: WeekStatsOptions): WeekSummary {
  const { now } = options;
  const range = weekRange(now);
  const events = input
    .map(normaliseEvent)
    .filter((event): event is NormalisedEvent => event !== null && overlaps(event, range))
    .sort(byStart);
  const timed = events.filter((event) => !event.allDay);
  const busy = mergeIntervals(timed);
  const days: WeekDay[] = [];
  let largestFreeBlock: FreeBlock | null = null;
  let largestFreeHours = 0;

  for (let offset = 0; offset < WEEK_LENGTH_DAYS; offset += 1) {
    const day = { start: startOfLocalDay(now, offset), end: startOfLocalDay(now, offset + 1) };
    const hasMeetings = timed.some((event) => overlaps(event, day));
    days.push({
      date: formatLocalDate(day.start),
      label: day.start.toLocaleDateString('en-GB', { weekday: 'short' }),
      eventCount: events.filter((event) => overlaps(event, day)).length,
      bookedHours: bookedHoursWithin(timed, day),
      meetingFree: WORKING_DAYS.has(day.start.getDay()) && !hasMeetings,
    });
    for (const gap of freeBlocksOn(day.start, now, busy)) {
      const hours = durationHours(gap);
      if (hours >= MIN_FREE_BLOCK_MINUTES / 60 && hours > largestFreeHours) {
        largestFreeHours = hours;
        largestFreeBlock = {
          start: gap.start.toISOString(),
          end: gap.end.toISOString(),
          hours: roundHours(hours),
        };
      }
    }
  }

  return {
    rangeStart: range.start.toISOString(),
    rangeEnd: range.end.toISOString(),
    timeZone: options.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
    eventCount: events.length,
    bookedHours: bookedHoursWithin(timed, range),
    largestFreeBlock,
    meetingFreeDays: days.filter((day) => day.meetingFree).map((day) => day.date),
    days,
    events: events.map((event) => ({
      title: event.title,
      start: event.start.toISOString(),
      end: event.end.toISOString(),
      allDay: event.allDay,
    })),
    fetchedAt: now.toISOString(),
    fromCache: false,
  };
}
