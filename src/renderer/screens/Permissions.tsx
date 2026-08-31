/**
 * src/renderer/screens/Permissions.tsx
 *
 * Lists every entry in the capability manifest with its reason. `listPermissions` returns
 * `app.config.ts` verbatim and `getSetupStatus` adds whether each secret is stored. Only
 * presence is ever shown: the renderer never receives a secret value. Clearing a secret
 * asks `App` to re-read the setup status, so the wizard reappears if it was required.
 */

import { ExternalLink, LoaderCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { AppCapabilities } from '../../../app.config';
import type { SecretStatus } from '../../shared/ipc';
import type { IpcError } from '../../shared/result';
import ErrorAlert from '@/components/ErrorAlert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { api, useLoad } from '@/lib/api';
import { useRecheckSetup } from '@/lib/setup';

type PermissionsState =
  | { kind: 'loading' }
  | { kind: 'error'; error: IpcError }
  | { kind: 'ready'; capabilities: AppCapabilities; secrets: SecretStatus[] };

async function loadPermissions(): Promise<PermissionsState> {
  const [permissions, setup] = await Promise.all([api().listPermissions(), api().getSetupStatus()]);
  if (!permissions.ok) return { kind: 'error', error: permissions.error };
  if (!setup.ok) return { kind: 'error', error: setup.error };
  return { kind: 'ready', capabilities: permissions.value, secrets: setup.value.secrets };
}

export default function Permissions() {
  const [state, setState] = useLoad<PermissionsState>({ kind: 'loading' }, loadPermissions);
  const [actionError, setActionError] = useState<IpcError | null>(null);
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const recheckSetup = useRecheckSetup();

  async function reload() {
    setState(await loadPermissions());
  }

  async function clear(key: string) {
    setPendingKey(key);
    const result = await api().clearSecret({ key });
    if (result.ok) await reload();
    // App re-reads the status too, so the wizard returns at once if the secret was required.
    setActionError(result.ok ? await recheckSetup() : result.error);
    setPendingKey(null);
  }

  async function open(url: string) {
    const result = await api().openExternal({ url });
    setActionError(result.ok ? null : result.error);
  }

  if (state.kind === 'loading') {
    return (
      <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading permissions">
        <Skeleton className="h-10" />
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (state.kind === 'error') {
    return <ErrorAlert error={state.error} onRetry={() => void reload()} />;
  }

  const { capabilities, secrets } = state;
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-sm text-muted-foreground">
        This is everything the app may reach: every host, secret, sign-in, folder and link.
        It is read from app.config.ts in the repository, and nothing outside that file works
        at runtime. Each entry carries the reason its author gave.
      </p>
      {actionError !== null && <ErrorAlert error={actionError} />}
      <Section title="Allowed hosts" description="HTTPS requests to any other host are refused.">
        {capabilities.network.allowedHosts.map((entry) => (
          <Entry key={entry.host} name={entry.host} meta={entry.integration} reason={entry.reason} />
        ))}
      </Section>
      <Section
        title="Secrets"
        description="Stored encrypted in your system keychain. Clear a required secret here and the setup wizard reappears. Clearing any secret also removes the cached data."
      >
        {secrets.map((secret) => (
          <Entry
            key={secret.key}
            name={secret.label}
            meta={secret.key}
            reason={secret.reason}
            badges={
              <>
                <Badge variant={secret.present ? 'default' : 'outline'}>{secret.present ? 'Stored' : 'Not stored'}</Badge>
                {secret.required && <Badge variant="secondary">Required</Badge>}
              </>
            }
            action={
              <>
                <Button variant="outline" size="sm" onClick={() => void open(`${capabilities.app.repositoryUrl}/blob/main/${secret.setupDoc}`)}>
                  <ExternalLink aria-hidden="true" />
                  Setup
                </Button>
                {secret.present && (
                  <Button variant="outline" size="sm" onClick={() => void clear(secret.key)} disabled={pendingKey === secret.key}>
                    {pendingKey === secret.key && <LoaderCircle className="animate-spin" aria-hidden="true" />}
                    Clear
                  </Button>
                )}
              </>
            }
          />
        ))}
      </Section>
      <Section title="OAuth providers" description="Sign-ins that open in your browser, with the exact scopes requested.">
        {capabilities.oauth.map((provider) => (
          <Entry key={provider.id} name={provider.id} meta={provider.scopes.join(', ')} reason={provider.reason} />
        ))}
      </Section>
      <Section title="Writable folders" description="Where the app may write, relative to the operating system's standard locations.">
        {capabilities.filesystem.writablePaths.map((path) => (
          <Entry key={`${path.base}/${path.subpath}`} name={`${path.base}/${path.subpath}`} reason={path.reason} />
        ))}
      </Section>
      <Section title="External links" description="Web addresses the app may open in your browser. Anything else is refused.">
        {capabilities.externalLinks.map((link) => (
          <Entry
            key={link.prefix}
            name={link.prefix}
            reason={link.reason}
            action={
              <Button variant="outline" size="sm" onClick={() => void open(link.prefix)}>
                <ExternalLink aria-hidden="true" />
                Open
              </Button>
            }
          />
        ))}
      </Section>
    </div>
  );
}

function Section({ title, description, children }: { title: string; description: string; children: readonly ReactNode[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        {children.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing declared.</p>
        ) : (
          <ul className="divide-y">{children}</ul>
        )}
      </CardContent>
    </Card>
  );
}

function Entry({ name, reason, meta, badges, action }: {
  name: string;
  reason: string;
  /** Secondary identifier shown in monospace, such as an integration name or a scope. */
  meta?: string;
  badges?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <li className="flex items-start justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">{name}{badges}</p>
        {meta !== undefined && <p className="font-mono text-xs break-all text-muted-foreground">{meta}</p>}
        <p className="text-sm text-muted-foreground">{reason}</p>
      </div>
      {action !== undefined && <div className="flex shrink-0 gap-2">{action}</div>}
    </li>
  );
}
