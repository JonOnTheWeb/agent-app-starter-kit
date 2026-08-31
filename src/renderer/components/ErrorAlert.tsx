/**
 * src/renderer/components/ErrorAlert.tsx
 *
 * The one way a failed IPC call is shown: the error code becomes a heading through
 * `errorCopy`, the message from the main process is shown verbatim, and a Retry button
 * appears when the caller can repeat the call.
 */

import { CircleAlert } from 'lucide-react';

import type { IpcError } from '../../shared/result';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorCopy } from '@/lib/api';

interface ErrorAlertProps {
  error: IpcError;
  /** Set when an input names this alert through `aria-describedby`. */
  id?: string;
  onRetry?: () => void;
}

export default function ErrorAlert({ error, id, onRetry }: ErrorAlertProps) {
  const copy = errorCopy(error);
  return (
    <Alert id={id} variant="destructive">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>{copy.title}</AlertTitle>
      <AlertDescription>
        <p>{copy.detail}</p>
        {onRetry !== undefined && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            Retry
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
