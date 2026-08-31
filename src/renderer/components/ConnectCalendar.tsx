/**
 * src/renderer/components/ConnectCalendar.tsx
 *
 * The Google sign-in control, shared by the setup wizard and the dashboard. Shows a
 * waiting line while the browser flow runs and the error inline if it fails. The optional
 * second button (Skip, Disconnect) is disabled meanwhile, so a sign-in cannot complete
 * against a screen that has gone. No in-app cancel: the main process gives up after five
 * minutes and the button comes back.
 */

import { CalendarDays, LoaderCircle } from 'lucide-react';
import { useState } from 'react';

import type { IpcError } from '../../shared/result';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api';

interface ConnectCalendarProps {
  onConnected: () => void;
  secondary?: { label: string; onClick: () => void };
}

export default function ConnectCalendar({ onConnected, secondary }: ConnectCalendarProps) {
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<IpcError | null>(null);

  async function connect() {
    setWaiting(true);
    setError(null);
    const result = await api().connectCalendar();
    if (result.ok) {
      onConnected();
      return;
    }
    setError(result.error);
    setWaiting(false);
  }

  return (
    <div className="flex flex-col items-start gap-4">
      {waiting && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden="true" />
          Waiting for your browser, for up to five minutes. Finish signing in, then return to this
          window. If you closed the sign-in page, wait for the timeout and press Connect again.
        </p>
      )}
      {error !== null && <ErrorAlert error={error} />}
      <div className="flex gap-2">
        <Button onClick={() => void connect()} disabled={waiting}>
          <CalendarDays aria-hidden="true" />
          Connect Google Calendar
        </Button>
        {secondary !== undefined && (
          <Button variant="ghost" onClick={secondary.onClick} disabled={waiting}>
            {secondary.label}
          </Button>
        )}
      </div>
    </div>
  );
}
