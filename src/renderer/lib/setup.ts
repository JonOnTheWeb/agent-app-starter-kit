/**
 * src/renderer/lib/setup.ts
 *
 * Lets a screen ask `App` to re-read the setup status, so clearing a required secret on
 * the Permissions screen brings the setup wizard back at once. The context carries one
 * callback and must never carry a secret value.
 */

import { createContext, useContext } from 'react';

import type { SetupStatus } from '../../shared/ipc';
import type { IpcError } from '../../shared/result';

/** The two facts the wizard plans its steps from. */
export interface Setup {
  status: SetupStatus;
  /** True when a Google refresh token is stored, so the connect step can be omitted. */
  connected: boolean;
}

/** Re-reads the setup and calendar status. Resolves to the error if the read failed. */
export type RecheckSetup = () => Promise<IpcError | null>;

export const SetupContext = createContext<RecheckSetup | null>(null);

export function useRecheckSetup(): RecheckSetup {
  const recheck = useContext(SetupContext);
  if (recheck === null) {
    throw new Error('useRecheckSetup must be called inside App.');
  }
  return recheck;
}
