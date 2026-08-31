/**
 * src/renderer/screens/Example.tsx
 *
 * A deliberately small screen that exists to be copied: one component, one IPC call, a busy
 * state and the shared error alert. It must never read `window.app` directly; use `api()`.
 */

import { useState } from 'react';

import type { IpcError } from '../../shared/result';
import ErrorAlert from '@/components/ErrorAlert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { api } from '@/lib/api';

export default function Example() {
  const [message, setMessage] = useState('Nothing requested yet.');
  const [error, setError] = useState<IpcError | null>(null);
  const [busy, setBusy] = useState(false);
  async function checkSecrets() {
    setBusy(true);
    const result = await api().getSetupStatus();
    setError(result.ok ? null : result.error);
    if (result.ok) {
      const stored = result.value.secrets.filter((secret) => secret.present).length;
      setMessage(`${stored} of ${result.value.secrets.length} declared secrets are stored.`);
    }
    setBusy(false);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Example screen</CardTitle>
        <CardDescription>Copy this screen to add your own. The procedure is in .claude/skills/add-screen/SKILL.md.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        <Button variant="outline" onClick={() => void checkSecrets()} disabled={busy}>Check stored secrets</Button>
        {error === null ? <p className="text-sm text-muted-foreground">{message}</p> : <ErrorAlert error={error} />}
      </CardContent>
    </Card>
  );
}
