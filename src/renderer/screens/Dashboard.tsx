/**
 * src/renderer/screens/Dashboard.tsx
 *
 * The week ahead: skeleton, empty state with a Connect button, error, or the summary with
 * a suggestions card. Every state is here on purpose, so a screen copied from this one
 * inherits them. The main process fetches, caches and validates; this module only displays.
 */

import { RefreshCw, Sparkles, Unplug } from 'lucide-react';
import { useState } from 'react';

import type { SuggestionsResult, WeekSummary } from '../../shared/ipc';
import type { IpcError } from '../../shared/result';
import ConnectCalendar from '@/components/ConnectCalendar';
import ErrorAlert from '@/components/ErrorAlert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, useLoad } from '@/lib/api';

type DashboardState =
  | { kind: 'loading' }
  | { kind: 'disconnected' }
  | { kind: 'error'; error: IpcError }
  | { kind: 'ready'; summary: WeekSummary };

type SuggestionsState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'error'; error: IpcError }
  | { kind: 'ready'; result: SuggestionsResult };

async function loadDashboard(forceRefresh: boolean): Promise<DashboardState> {
  const status = await api().getCalendarStatus();
  if (!status.ok) return { kind: 'error', error: status.error };
  if (!status.value.connected) return { kind: 'disconnected' };
  const summary = await api().getWeekSummary({ forceRefresh });
  if (summary.ok) return { kind: 'ready', summary: summary.value };
  // A missing credential is the empty state, not a fault: the Connect button is the fix.
  if (summary.error.code === 'not-configured') return { kind: 'disconnected' };
  return { kind: 'error', error: summary.error };
}

// Formatters live at module level so render stays pure; an unparseable value is shown as-is.
const HOURS = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const DATE = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const DATE_TIME = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const DAY_TIME = new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
const TIME = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

function formatDate(date: Date, formatter: Intl.DateTimeFormat, fallback: string): string {
  return Number.isNaN(date.getTime()) ? fallback : formatter.format(date);
}

function formatIso(iso: string, formatter: Intl.DateTimeFormat): string {
  return formatDate(new Date(iso), formatter, iso);
}

/** Day dates are YYYY-MM-DD in the local zone, built by parts because `new Date(text)` reads them as UTC. */
function formatDay(date: string): string {
  const [year = NaN, month = NaN, day = NaN] = date.split('-').map(Number);
  return formatDate(new Date(year, month - 1, day), DAY, date);
}

/** `rangeEnd` is the exclusive midnight after the last day, so the instant before it falls on that day. */
function formatLastDay(rangeEnd: string): string {
  return formatDate(new Date(new Date(rangeEnd).getTime() - 1), DATE, rangeEnd);
}

function formatHours(hours: number): string {
  return `${HOURS.format(hours)} h`;
}

export default function Dashboard() {
  const [state, setState] = useLoad<DashboardState>({ kind: 'loading' }, () => loadDashboard(false));
  const [suggestions, setSuggestions] = useState<SuggestionsState>({ kind: 'idle' });

  async function reload(forceRefresh: boolean) {
    setState({ kind: 'loading' });
    setState(await loadDashboard(forceRefresh));
  }

  async function disconnect() {
    setState({ kind: 'loading' });
    setSuggestions({ kind: 'idle' });
    const result = await api().disconnectCalendar();
    setState(result.ok ? { kind: 'disconnected' } : { kind: 'error', error: result.error });
  }

  async function ask() {
    setSuggestions({ kind: 'loading' });
    const result = await api().generateSuggestions();
    setSuggestions(result.ok ? { kind: 'ready', result: result.value } : { kind: 'error', error: result.error });
  }

  if (state.kind === 'loading') {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading your week">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((slot) => <Skeleton key={slot} className="h-24" />)}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }
  if (state.kind === 'error') {
    // An expired sign-in needs a new browser flow or a disconnect; Retry would fail the same way.
    return state.error.code === 'auth' ? (
      <div className="flex flex-col gap-4">
        <ErrorAlert error={state.error} />
        <ConnectCalendar
          onConnected={() => void reload(false)}
          secondary={{ label: 'Disconnect', onClick: () => void disconnect() }}
        />
      </div>
    ) : (
      <ErrorAlert error={state.error} onRetry={() => void reload(false)} />
    );
  }
  if (state.kind === 'disconnected') {
    return (
      <Card>
        <CardHeader>
          <CardTitle>No calendar connected</CardTitle>
          <CardDescription>
            Once connected, this screen shows the coming seven days: events, booked hours, your
            largest free block and which days are meeting-free. The app only reads your calendar.
          </CardDescription>
        </CardHeader>
        <CardContent><ConnectCalendar onConnected={() => void reload(false)} /></CardContent>
      </Card>
    );
  }

  const { summary } = state;
  const block = summary.largestFreeBlock;
  const freeDays = summary.days.filter((day) => day.meetingFree).map((day) => day.label);
  // Refresh and Disconnect wait while Claude answers, so a paid-for reply is not thrown away.
  const busy = suggestions.kind === 'loading';
  const stats = [
    { label: 'Events this week', value: String(summary.eventCount), note: null },
    { label: 'Booked hours', value: formatHours(summary.bookedHours), note: null },
    {
      label: 'Largest free block',
      value: block === null ? 'None' : formatHours(block.hours),
      note: block === null
        ? 'No free working time found'
        : `${formatIso(block.start, DAY_TIME)} to ${formatIso(block.end, TIME)}`,
    },
    {
      label: 'Meeting-free days',
      value: String(summary.meetingFreeDays.length),
      note: freeDays.length === 0 ? 'None this week' : freeDays.join(', '),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <Card key={stat.label} className="gap-2 py-4">
            <CardHeader>
              <CardDescription>{stat.label}</CardDescription>
              <CardTitle className="text-2xl">{stat.value}</CardTitle>
            </CardHeader>
            {stat.note !== null && <CardContent className="text-sm text-muted-foreground">{stat.note}</CardContent>}
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <CardTitle>The week ahead</CardTitle>
          <CardDescription>
            {formatIso(summary.rangeStart, DATE)} to {formatLastDay(summary.rangeEnd)}, {summary.timeZone}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {summary.days.map((day) => (
              <li key={day.date} className="flex items-center justify-between gap-4 py-2 text-sm">
                <div className="flex items-baseline gap-3">
                  <span className="w-10 font-medium">{day.label}</span>
                  <span className="text-muted-foreground">{formatDay(day.date)}</span>
                </div>
                <div className="flex items-center gap-4">
                  <span>{day.eventCount} {day.eventCount === 1 ? 'event' : 'events'}</span>
                  <span className="w-14 text-right text-muted-foreground">{formatHours(day.bookedHours)}</span>
                  {day.meetingFree && <Badge variant="secondary">Meeting-free</Badge>}
                </div>
              </li>
            ))}
          </ul>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-2 text-sm text-muted-foreground">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-2">
              Fetched {formatIso(summary.fetchedAt, DATE_TIME)}
              {summary.fromCache && <Badge variant="outline">From cache</Badge>}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void reload(true)}
              >
                <RefreshCw aria-hidden="true" />
                Refresh
              </Button>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => void disconnect()}>
                <Unplug aria-hidden="true" />
                Disconnect
              </Button>
            </div>
          </div>
          <p>Disconnecting removes the stored Google sign-in and the cached week.</p>
        </CardFooter>
      </Card>
      <SuggestionsCard state={suggestions} onAsk={() => void ask()} />
    </div>
  );
}

function SuggestionsCard({ state, onAsk }: { state: SuggestionsState; onAsk: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Suggestions</CardTitle>
        <CardDescription>
          Sends the week summary above to Claude and asks for ways to improve it. Event titles
          are included; nothing else leaves this machine.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4">
        {state.kind === 'loading' && (
          <div className="flex w-full flex-col gap-2" aria-busy="true" aria-label="Waiting for Claude">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        )}
        {state.kind === 'error' && <ErrorAlert error={state.error} />}
        {state.kind === 'ready' && (
          <>
            <ul className="flex flex-col gap-3">
              {state.result.suggestions.map((suggestion, position) => (
                <li key={`${position}-${suggestion.title}`}>
                  <p className="font-medium">{suggestion.title}</p>
                  <p className="text-sm text-muted-foreground">{suggestion.detail}</p>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Generated by {state.result.model}</p>
          </>
        )}
        <Button onClick={onAsk} disabled={state.kind === 'loading'}>
          <Sparkles aria-hidden="true" />
          {state.kind === 'ready' ? 'Ask again' : 'Ask Claude for suggestions'}
        </Button>
      </CardContent>
    </Card>
  );
}
