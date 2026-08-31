/**
 * src/shared/result.ts
 *
 * The result type every IPC handler returns. Errors cross the process boundary as data,
 * never as thrown exceptions: a thrown error is serialised by Electron into a bare
 * message with its type stripped, which leaves the renderer unable to tell "you have not
 * signed in" apart from "the network is down". A discriminated union keeps that
 * distinction and forces the renderer to handle the failure branch.
 *
 * Nothing in here may carry a secret. Error messages are shown to the user verbatim.
 */

export type IpcErrorCode =
  /** The renderer sent a payload that failed schema validation. A bug, not a user error. */
  | 'invalid-input'
  /** A required secret or connection is missing. The setup wizard fixes this. */
  | 'not-configured'
  /** Refused by the capability manifest. Declare the host, path, or link in app.config.ts. */
  | 'capability'
  /** The stored credential was rejected. Re-run the relevant setup step. */
  | 'auth'
  /** Could not reach the service at all. */
  | 'network'
  /** The service answered, but with an error or an unparseable body. */
  | 'upstream'
  /** The user abandoned an interactive step, such as the browser sign-in. */
  | 'cancelled'
  /** Anything else. Logged in the main process with the same message. */
  | 'unexpected';

export interface IpcError {
  code: IpcErrorCode;
  message: string;
}

export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: IpcError };

export function ok<T>(value: T): IpcResult<T> {
  return { ok: true, value };
}

export function fail<T = never>(code: IpcErrorCode, message: string): IpcResult<T> {
  return { ok: false, error: { code, message } };
}
