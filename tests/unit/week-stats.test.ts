/**
 * tests/unit/week-stats.test.ts
 *
 * Tests for the pure week statistics. Every date is built with the local-time `Date`
 * constructor and `now` is injected, so the results are the same in any zone and on any
 * day the tests happen to run.
 */

import { describe, expect, it } from 'vitest';

import type { CalendarEvent } from '../../src/main/integrations/google-calendar/schemas';
import {
  buildWeekSummary,
  MIN_FREE_BLOCK_MINUTES,
  WEEK_LENGTH_DAYS,
  WORKING_DAY_END_HOUR,
  WORKING_DAY_START_HOUR,
} from '../../src/main/integrations/google-calendar/stats';

/** Monday 7 September 2026 at 10:30 local time. The range is Monday to Sunday 13th. */
const NOW = new Date(2026, 8, 7, 10, 30);
const TIME_ZONE = 'Europe/London';

/** Local time on a day of September 2026. `hour` may carry a fraction, so 10.5 is 10:30. */
function at(day: number, hour: number): Date {
  return new Date(2026, 8, day, Math.floor(hour), Math.round((hour % 1) * 60));
}

function isoDate(day: number): string {
  return `2026-09-${String(day).padStart(2, '0')}`;
}

let nextId = 1;

function timed(day: number, startHour: number, endHour: number, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: `event-${nextId++}`,
    summary: 'Meeting',
    start: { dateTime: at(day, startHour).toISOString() },
    end: { dateTime: at(day, endHour).toISOString() },
    ...extra,
  };
}

function allDay(day: number, extra: Partial<CalendarEvent> = {}): CalendarEvent {
  return {
    id: `event-${nextId++}`,
    summary: 'Away',
    start: { date: isoDate(day) },
    end: { date: isoDate(day + 1) },
    ...extra,
  };
}

/** Timed events filling working hours on every working day except those listed. */
function fillWorkingDays(except: number[] = []): CalendarEvent[] {
  return [7, 8, 9, 10, 11]
    .filter((day) => !except.includes(day))
    .map((day) => timed(day, WORKING_DAY_START_HOUR, WORKING_DAY_END_HOUR));
}

function summarise(events: CalendarEvent[]) {
  return buildWeekSummary(events, { now: NOW, timeZone: TIME_ZONE });
}

describe('buildWeekSummary', () => {
  it('covers seven days from local midnight today', () => {
    const summary = summarise([]);

    expect(summary.rangeStart).toBe(at(7, 0).toISOString());
    expect(summary.rangeEnd).toBe(at(7 + WEEK_LENGTH_DAYS, 0).toISOString());
    expect(summary.days).toHaveLength(WEEK_LENGTH_DAYS);
    expect(summary.days[0]).toMatchObject({ date: isoDate(7), label: 'Mon', eventCount: 0, bookedHours: 0 });
    expect(summary.days[6]).toMatchObject({ date: isoDate(13), label: 'Sun' });
    expect(summary.timeZone).toBe(TIME_ZONE);
    expect(summary.fetchedAt).toBe(NOW.toISOString());
    expect(summary.fromCache).toBe(false);
    expect(summary.eventCount).toBe(0);
    expect(summary.bookedHours).toBe(0);
  });

  it('counts all-day events without booking their hours', () => {
    const summary = summarise([timed(8, 9, 11), allDay(8)]);

    expect(summary.eventCount).toBe(2);
    expect(summary.bookedHours).toBe(2);
    expect(summary.days[1]).toMatchObject({ eventCount: 2, bookedHours: 2 });
    // The all-day event belongs to Tuesday only: its exclusive end is Wednesday midnight.
    expect(summary.days[2]?.eventCount).toBe(0);
  });

  it('ignores cancelled events, transparent events and events without times', () => {
    const summary = summarise([
      timed(8, 9, 10, { status: 'cancelled' }),
      timed(8, 9, 10, { transparency: 'transparent' }),
      { id: 'bare', status: 'cancelled' },
      { id: 'no-end', start: { dateTime: at(8, 9).toISOString() } },
    ]);

    expect(summary.eventCount).toBe(0);
    expect(summary.events).toEqual([]);
  });

  it('merges overlapping events so double-booked time is counted once', () => {
    const summary = summarise([timed(8, 9, 11), timed(8, 10, 12), timed(8, 14, 15)]);

    expect(summary.bookedHours).toBe(4);
    expect(summary.days[1]?.bookedHours).toBe(4);
    expect(summary.days[1]?.eventCount).toBe(3);
  });

  it('clips events to the range and drops those outside it', () => {
    const summary = summarise([
      timed(6, 22, 26), // Sunday 22:00 to Monday 02:00: two hours inside the range.
      timed(13, 22, 26), // Sunday 22:00 to Monday 02:00 a week on: two hours inside.
      timed(5, 9, 10), // Saturday before the range: not counted at all.
    ]);

    expect(summary.eventCount).toBe(2);
    expect(summary.bookedHours).toBe(4);
    expect(summary.days[0]?.bookedHours).toBe(2);
    expect(summary.days[6]?.bookedHours).toBe(2);
  });

  it('splits a multi-day event across the days it touches', () => {
    const summary = summarise([timed(8, 17, 34)]); // Tuesday 17:00 to Wednesday 10:00.

    expect(summary.days[1]).toMatchObject({ eventCount: 1, bookedHours: 7 });
    expect(summary.days[2]).toMatchObject({ eventCount: 1, bookedHours: 10 });
    expect(summary.bookedHours).toBe(17);
  });

  it('finds the largest free block after now on today', () => {
    const summary = summarise([...fillWorkingDays([7]), timed(7, 11, 12)]);

    // Before now is gone. 10:30 to 11:00 is half an hour; 12:00 to 18:00 is six hours.
    expect(summary.largestFreeBlock).toEqual({
      start: at(7, 12).toISOString(),
      end: at(7, WORKING_DAY_END_HOUR).toISOString(),
      hours: 6,
    });
  });

  it('treats an empty working day as one free block within working hours', () => {
    const summary = summarise([...fillWorkingDays([8]), timed(7, 10.5, 18)]);

    expect(summary.largestFreeBlock).toEqual({
      start: at(8, WORKING_DAY_START_HOUR).toISOString(),
      end: at(8, WORKING_DAY_END_HOUR).toISOString(),
      hours: WORKING_DAY_END_HOUR - WORKING_DAY_START_HOUR,
    });
  });

  it('returns no free block when working hours are full, ignoring the weekend', () => {
    const summary = summarise([...fillWorkingDays([7]), timed(7, 10, 18)]);

    expect(summary.largestFreeBlock).toBeNull();
  });

  it('ignores a gap shorter than the minimum free block but keeps one exactly that long', () => {
    const minimumHours = MIN_FREE_BLOCK_MINUTES / 60;
    const busyUntilNoon = [...fillWorkingDays([7]), timed(7, 10.5, 12)];

    const tooShort = summarise([...busyUntilNoon, timed(7, 12 + (MIN_FREE_BLOCK_MINUTES - 1) / 60, 18)]);
    expect(tooShort.largestFreeBlock).toBeNull();

    const justEnough = summarise([...busyUntilNoon, timed(7, 12 + minimumHours, 18)]);
    expect(justEnough.largestFreeBlock).toMatchObject({ start: at(7, 12).toISOString(), hours: minimumHours });
  });

  it('lists working days with no timed events as meeting free', () => {
    const summary = summarise([timed(8, 9, 10), allDay(10), timed(12, 9, 10)]);

    expect(summary.meetingFreeDays).toEqual([isoDate(7), isoDate(9), isoDate(10), isoDate(11)]);
    // Saturday has no meetings but is not a working day, so it is never meeting free.
    expect(summary.days[5]?.meetingFree).toBe(false);
    expect(summary.days[6]?.meetingFree).toBe(false);
  });

  it('lists events in start order with a fallback title', () => {
    const summary = summarise([timed(9, 14, 15, { summary: 'Later' }), allDay(8, { summary: '  ' })]);

    expect(summary.events).toEqual([
      { title: 'Untitled event', start: at(8, 0).toISOString(), end: at(9, 0).toISOString(), allDay: true },
      { title: 'Later', start: at(9, 14).toISOString(), end: at(9, 15).toISOString(), allDay: false },
    ]);
  });

  it('rounds hours to two decimal places', () => {
    const summary = summarise([timed(8, 9, 9 + 1 / 3)]); // Twenty minutes.

    expect(summary.bookedHours).toBe(0.33);
  });
});
