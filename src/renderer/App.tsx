/**
 * src/renderer/App.tsx
 *
 * The root of the renderer. On launch it asks the main process for the setup status, the
 * calendar status and the manifest, then shows a skeleton, an error with Retry, the setup
 * wizard while a required secret is missing, or the shell with the router. Screens ask for
 * the status to be re-read through `SetupContext`, so clearing a required secret on the
 * Permissions screen brings the wizard back at once. This module must never read
 * `window.app` directly: everything goes through `api()`.
 */

import type { AppCapabilities } from '../../app.config';
import type { IpcError, IpcResult } from '../shared/result';
import ErrorAlert from '@/components/ErrorAlert';
import Shell from '@/components/layout/Shell';
import { Skeleton } from '@/components/ui/skeleton';
import { api, useLoad } from '@/lib/api';
import { RouterProvider } from '@/lib/router';
import { SetupContext, type Setup } from '@/lib/setup';
import SetupWizard from '@/screens/SetupWizard';

type AppState =
  | { kind: 'loading' }
  | { kind: 'error'; error: IpcError }
  // `wizardDone` is false while the wizard is showing.
  | { kind: 'ready'; setup: Setup; capabilities: AppCapabilities; wizardDone: boolean };

async function loadSetup(): Promise<IpcResult<Setup>> {
  const [status, calendar] = await Promise.all([api().getSetupStatus(), api().getCalendarStatus()]);
  if (!status.ok) {
    return status;
  }
  if (!calendar.ok) {
    return calendar;
  }
  return { ok: true, value: { status: status.value, connected: calendar.value.connected } };
}

async function loadApp(): Promise<AppState> {
  const [setup, permissions] = await Promise.all([loadSetup(), api().listPermissions()]);
  if (!setup.ok) {
    return { kind: 'error', error: setup.error };
  }
  if (!permissions.ok) {
    return { kind: 'error', error: permissions.error };
  }
  return { kind: 'ready', setup: setup.value, capabilities: permissions.value, wizardDone: setup.value.status.ready };
}

export default function App() {
  const [state, setState] = useLoad<AppState>({ kind: 'loading' }, loadApp);

  async function retry() {
    setState({ kind: 'loading' });
    setState(await loadApp());
  }

  /** Re-reads the status. The wizard comes back if a required secret has gone missing. */
  async function recheck(): Promise<IpcError | null> {
    const result = await loadSetup();
    if (!result.ok) {
      return result.error;
    }
    setState((previous) =>
      previous.kind === 'ready'
        ? { ...previous, setup: result.value, wizardDone: previous.wizardDone && result.value.status.ready }
        : previous,
    );
    return null;
  }

  function finishWizard() {
    setState((previous) => (previous.kind === 'ready' ? { ...previous, wizardDone: true } : previous));
  }

  if (state.kind === 'loading') {
    return (
      <div className="flex flex-col gap-4 p-8" aria-busy="true" aria-label="Starting">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-32 max-w-xl" />
      </div>
    );
  }

  if (state.kind === 'error') {
    return (
      <div className="p-8">
        <ErrorAlert error={state.error} onRetry={() => void retry()} />
      </div>
    );
  }

  if (!state.wizardDone) {
    return (
      <SetupWizard capabilities={state.capabilities} setup={state.setup} onRefresh={recheck} onFinished={finishWizard} />
    );
  }

  return (
    <SetupContext.Provider value={recheck}>
      <RouterProvider>
        <Shell appName={state.capabilities.app.name} />
      </RouterProvider>
    </SetupContext.Provider>
  );
}
