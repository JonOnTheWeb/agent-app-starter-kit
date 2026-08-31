/**
 * src/renderer/lib/api.ts
 *
 * The renderer's only route to the main process: a typed accessor for `window.app`,
 * which the preload installs before any renderer code runs, the copy shown when a call
 * fails, and `useLoad`, which runs one such call when a screen mounts. Every method
 * returns an `IpcResult`, so callers branch on `ok` rather than catching exceptions.
 *
 * This module must never import a value from `src/shared` or anything from `src/main`.
 * Type imports only: the renderer is sandboxed and receives nothing but data over the
 * bridge.
 */

import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

import type { AppApi } from '../../shared/ipc';
import type { IpcError, IpcErrorCode } from '../../shared/result';

/** The bridge object. Read it through this function so every call site is easy to find. */
export function api(): AppApi {
  return window.app;
}

/**
 * Runs `load` once when the component mounts and drops the result if it unmounted first,
 * so a slow reply never sets state on a dead component. A screen replaces the state
 * itself when it reloads.
 */
export function useLoad<T>(initial: T, load: () => Promise<T>): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(initial);
  useEffect(() => {
    let cancelled = false;
    void load().then((next) => {
      if (!cancelled) {
        setState(next);
      }
    });
    return () => {
      cancelled = true;
    };
    // Mount only, by design: `load` is a fresh closure each render, so listing it would
    // fetch again after every state change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return [state, setState];
}

export interface ErrorCopy {
  /** A short heading chosen by error code. */
  title: string;
  /** The message from the main process, which is written to be shown verbatim. */
  detail: string;
}

const HEADINGS: Record<IpcErrorCode, string> = {
  'invalid-input': 'The app sent a request the main process did not accept',
  'not-configured': 'Setup is incomplete',
  capability: 'Blocked by the capability manifest',
  auth: 'The stored credential was rejected',
  network: 'Could not reach the service',
  upstream: 'The service returned an unexpected response',
  cancelled: 'The step was cancelled',
  unexpected: 'Something went wrong',
};

/** Turn the error half of an `IpcResult` into copy for an alert. */
export function errorCopy(error: IpcError): ErrorCopy {
  return { title: HEADINGS[error.code], detail: error.message };
}
