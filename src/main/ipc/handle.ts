/**
 * src/main/ipc/handle.ts
 *
 * The one way to register an IPC handler. It validates the payload with a Zod schema
 * before the handler runs, checks the request came from the app's own top-level frame,
 * and converts any thrown error into the discriminated `IpcResult` the renderer expects.
 *
 * This module must never let an exception escape to Electron's IPC layer: a thrown error
 * would reach the renderer as a bare string with its type stripped. It must also never
 * pass a payload to a handler that has not been parsed by the schema.
 */

import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';

import { fail, ok, type IpcError, type IpcResult } from '../../shared/result';
import { AppError } from '../errors';
import { CapabilityError, RequestTimeoutError } from '../net/guarded-fetch';
import { isAppPage } from '../renderer-url';

/**
 * Only the app's own top-level frame may invoke handlers: no parent, and the URL the
 * window loaded, compared on origin and path so that another `file:` page or a dev server
 * on a neighbouring port is not trusted by accident.
 */
function isTrustedSender(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  if (frame === null || frame.parent !== null) {
    return false;
  }
  return isAppPage(frame.url);
}

function toIpcError(channel: string, error: unknown): IpcError {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message };
  }
  if (error instanceof CapabilityError) {
    return { code: 'capability', message: error.message };
  }
  if (error instanceof RequestTimeoutError) {
    return { code: 'network', message: 'The request timed out. Check your connection and try again.' };
  }
  // Node's fetch reports an unreachable host as a TypeError with this exact message.
  if (error instanceof TypeError && error.message === 'fetch failed') {
    return { code: 'network', message: 'Could not reach the service. Check your connection and try again.' };
  }

  const message = error instanceof Error ? error.message : 'Unknown error';
  console.error(`[ipc] ${channel} failed: ${message}`);
  return { code: 'unexpected', message };
}

/**
 * Register a handler for `channel`. The payload is validated against `schema`; the
 * handler receives the parsed value and returns the success value or throws.
 */
export function handle<Input, Output>(
  channel: string,
  schema: z.ZodType<Input>,
  run: (input: Input) => Promise<Output>,
): void {
  ipcMain.handle(channel, async (event, payload: unknown): Promise<IpcResult<Output>> => {
    if (!isTrustedSender(event)) {
      return fail('capability', 'Request refused: it did not come from the application window.');
    }

    // Methods that take no arguments send `undefined`; treat that as an empty object so
    // the schema still runs and still rejects a stray payload.
    const parsed = schema.safeParse(payload ?? {});
    if (!parsed.success) {
      return fail('invalid-input', `Invalid input for ${channel}: ${z.prettifyError(parsed.error)}`);
    }

    try {
      return ok(await run(parsed.data));
    } catch (error) {
      return { ok: false, error: toIpcError(channel, error) };
    }
  });
}
