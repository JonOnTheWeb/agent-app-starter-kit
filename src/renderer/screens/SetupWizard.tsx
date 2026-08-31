/**
 * src/renderer/screens/SetupWizard.tsx
 *
 * Shown by `App` while a required secret is missing: a step per missing secret in manifest
 * order, then a Google Calendar connect step unless already connected, fixed on mount so
 * "Step 2 of 4" never shrinks. This module must never display or retain a secret value
 * beyond the input it is typed into: the value goes straight to `saveSecret` and is discarded.
 */

import { ExternalLink, LoaderCircle } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import type { AppCapabilities } from '../../../app.config';
import type { SecretStatus } from '../../shared/ipc';
import type { IpcError } from '../../shared/result';
import ConnectCalendar from '@/components/ConnectCalendar';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { api } from '@/lib/api';
import type { RecheckSetup, Setup } from '@/lib/setup';

export default function SetupWizard({ capabilities, setup, onRefresh, onFinished }: {
  capabilities: AppCapabilities;
  setup: Setup;
  onRefresh: RecheckSetup;
  /** Called when the last step completes or the user skips it. */
  onFinished: () => void;
}) {
  const [plan] = useState(() => ({
    secrets: setup.status.secrets.filter((secret) => secret.required && !secret.present),
    connect: !setup.connected,
  }));
  const [index, setIndex] = useState(0);
  const total = plan.secrets.length + (plan.connect ? 1 : 0);
  // Undefined past the last secret is the connect step. `App` never mounts this with none.
  const secret = plan.secrets[index];

  async function saved(): Promise<IpcError | null> {
    const error = await onRefresh();
    if (error === null && index + 1 < total) {
      setIndex(index + 1);
    } else if (error === null) {
      onFinished();
    }
    return error;
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 p-8">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-muted-foreground">Step {index + 1} of {total}</p>
        <h1 className="text-2xl font-semibold">Set up {capabilities.app.name}</h1>
      </div>
      {secret !== undefined ? (
        <SecretStep key={secret.key} secret={secret} capabilities={capabilities} onSaved={saved} />
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Connect your Google Calendar</CardTitle>
            <CardDescription>
              Sign in with Google in your browser. The app asks for read-only access to your
              calendar and keeps the sign-in in your system keychain. You can do this later
              from the dashboard.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ConnectCalendar
              onConnected={onFinished}
              secondary={{ label: 'Skip for now', onClick: onFinished }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function SecretStep({ secret, capabilities: { app, externalLinks }, onSaved }: {
  secret: SecretStatus;
  capabilities: AppCapabilities;
  onSaved: () => Promise<IpcError | null>;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<IpcError | null>(null);
  const [linkError, setLinkError] = useState<IpcError | null>(null);
  const inputId = `secret-${secret.key}`;
  const errorId = `${inputId}-error`;
  // The setup document first, then every declared console: the manifest does not say which
  // console belongs to which secret. Prefixes are validated URLs, so `new URL` cannot throw.
  const links = [
    { label: 'Setup instructions', url: `${app.repositoryUrl}/blob/main/${secret.setupDoc}` },
    // The repository prefix is already the setup link above.
    ...externalLinks
      .filter((link) => !app.repositoryUrl.startsWith(link.prefix.replace(/\/$/, '')))
      .map((link) => ({ label: new URL(link.prefix).hostname, url: link.prefix })),
  ];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await api().saveSecret({ key: secret.key, value });
    const failure = result.ok ? await onSaved() : result.error;
    if (failure !== null) {
      setError(failure);
      setBusy(false);
    }
  }

  async function open(url: string) {
    const result = await api().openExternal({ url });
    setLinkError(result.ok ? null : result.error);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{secret.label}</CardTitle>
        <CardDescription>{secret.reason}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <p className="text-sm text-muted-foreground">
          Instructions: <code className="font-mono text-xs">{secret.setupDoc}</code> in the
          repository.
        </p>
        <form className="flex flex-col gap-3" onSubmit={(event) => void save(event)}>
          <Label htmlFor={inputId}>{secret.label}</Label>
          <Input
            id={inputId}
            type="password"
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            aria-invalid={error !== null}
            aria-describedby={error === null ? undefined : errorId}
            disabled={busy}
          />
          {error !== null && <ErrorAlert id={errorId} error={error} />}
          <Button type="submit" className="self-start" disabled={busy || value.trim() === ''}>
            {busy && <LoaderCircle className="animate-spin" aria-hidden="true" />}
            Save
          </Button>
        </form>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-medium">Useful links</p>
          <div className="flex flex-wrap gap-2">
            {links.map(({ label, url }) => (
              <Button key={url} variant="outline" size="sm" onClick={() => void open(url)}>
                <ExternalLink aria-hidden="true" />
                {label}
              </Button>
            ))}
          </div>
          {linkError !== null && <ErrorAlert error={linkError} />}
        </div>
      </CardContent>
    </Card>
  );
}
