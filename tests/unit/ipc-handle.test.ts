/**
 * tests/unit/ipc-handle.test.ts
 *
 * Unit tests for `src/main/ipc/handle.ts`, the one way an IPC handler is registered.
 *
 * The renderer is untrusted, so what matters here is what happens before and after the
 * handler runs: input is validated against its schema, requests from anywhere other than
 * the application's own top-level frame are refused, and every thrown error is turned
 * into a typed result rather than escaping across the process boundary as a bare string.
 *
 * `ipcMain.handle` is mocked to capture the listener, which is then invoked directly with
 * a fake event. `app.isPackaged` is true, so `rendererUrl()` is the built file: URL.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { AppError } from '../../src/main/errors';
import { handle } from '../../src/main/ipc/handle';
import { CapabilityError, RequestTimeoutError } from '../../src/main/net/guarded-fetch';
import { rendererUrl } from '../../src/main/renderer-url';
import { EmptyInputSchema } from '../../src/shared/ipc';
import type { IpcErrorCode, IpcResult } from '../../src/shared/result';

/** The subset of Electron's frame and event objects that `handle()` inspects. */
interface FakeFrame {
  parent: FakeFrame | null;
  url: string;
}

interface FakeEvent {
  senderFrame: FakeFrame | null;
}

type Listener = (event: FakeEvent, payload: unknown) => Promise<IpcResult<unknown>>;

/** Listeners captured from the mocked `ipcMain.handle`, keyed by channel. */
const state = vi.hoisted(() => ({ listeners: new Map<string, Listener>() }));

vi.mock('electron', () => ({
  app: { isPackaged: true },
  ipcMain: {
    handle: (channel: string, listener: Listener): void => {
      state.listeners.set(channel, listener);
    },
  },
}));

const appFrame: FakeFrame = { parent: null, url: rendererUrl() };
const trustedEvent: FakeEvent = { senderFrame: appFrame };

const NameSchema = z.object({ name: z.string().min(1) });

/** Register a handler on a unique channel and return the listener Electron would call. */
function register<Input, Output>(
  schema: z.ZodType<Input>,
  run: (input: Input) => Promise<Output>,
): Listener {
  const channel = `test:${state.listeners.size + 1}`;
  handle(channel, schema, run);

  const listener = state.listeners.get(channel);
  if (listener === undefined) {
    throw new Error('handle() did not register a listener with ipcMain.');
  }
  return listener;
}

beforeEach(() => {
  // The unexpected-error path logs. Keep the test output quiet and make the call assertable.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('handle() with valid and invalid input', () => {
  it('returns the handler result for valid input', async () => {
    const listener = register(NameSchema, async ({ name }) => `hello ${name}`);

    await expect(listener(trustedEvent, { name: 'world' })).resolves.toEqual({
      ok: true,
      value: 'hello world',
    });
  });

  it('rejects invalid input before the handler runs', async () => {
    const run = vi.fn(async () => 'never');
    const listener = register(NameSchema, run);

    const result = await listener(trustedEvent, { name: 42 });

    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    expect(run).not.toHaveBeenCalled();
  });

  it('treats an undefined payload as an empty object for an empty schema', async () => {
    const listener = register(EmptyInputSchema, async () => 'ready');

    await expect(listener(trustedEvent, undefined)).resolves.toEqual({ ok: true, value: 'ready' });
  });

  it('still rejects a stray payload against an empty schema', async () => {
    const listener = register(EmptyInputSchema, async () => 'ready');

    const result = await listener(trustedEvent, { unexpected: true });

    expect(result).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
  });
});

describe('handle() error mapping', () => {
  interface Failure {
    name: string;
    error: Error;
    code: IpcErrorCode;
    /** When set, the thrown message must be passed through verbatim. */
    message?: string;
  }

  const failures: Failure[] = [
    {
      name: 'an AppError',
      error: new AppError('auth', 'The stored token was rejected.'),
      code: 'auth',
      message: 'The stored token was rejected.',
    },
    {
      name: 'a CapabilityError',
      error: new CapabilityError('Refused by the manifest.'),
      code: 'capability',
      message: 'Refused by the manifest.',
    },
    {
      name: 'the TypeError Node raises for an unreachable host',
      error: new TypeError('fetch failed'),
      code: 'network',
    },
    {
      name: 'a RequestTimeoutError',
      error: new RequestTimeoutError('api.example.com', 30_000),
      code: 'network',
      message: 'The request timed out. Check your connection and try again.',
    },
    {
      name: 'a generic Error',
      error: new Error('Something else went wrong.'),
      code: 'unexpected',
      message: 'Something else went wrong.',
    },
  ];

  it.each(failures)('maps $name to the code "$code"', async ({ error, code, message }) => {
    const listener = register(NameSchema, async () => {
      throw error;
    });

    const result = await listener(trustedEvent, { name: 'world' });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe(code);
      if (message !== undefined) {
        expect(result.error.message).toBe(message);
      }
    }
  });

  it('logs the unexpected path in the main process', async () => {
    const listener = register(NameSchema, async () => {
      throw new Error('Something else went wrong.');
    });

    await listener(trustedEvent, { name: 'world' });

    expect(console.error).toHaveBeenCalledTimes(1);
  });
});

describe('handle() sender checks', () => {
  it('accepts the app frame at a different hash route', async () => {
    const listener = register(NameSchema, async ({ name }) => name);
    const event = { senderFrame: { parent: null, url: `${rendererUrl()}#/permissions` } };

    await expect(listener(event, { name: 'world' })).resolves.toEqual({ ok: true, value: 'world' });
  });

  it.each([
    {
      name: 'a child frame',
      event: { senderFrame: { parent: appFrame, url: rendererUrl() } },
    },
    {
      name: 'a frame with a non-file URL',
      event: { senderFrame: { parent: null, url: 'https://example.com/index.html' } },
    },
    {
      name: 'a different file: page',
      event: { senderFrame: { parent: null, url: 'file:///elsewhere/index.html' } },
    },
    {
      name: 'a frame with an unparseable URL',
      event: { senderFrame: { parent: null, url: 'not a url' } },
    },
    {
      name: 'an event with no frame',
      event: { senderFrame: null },
    },
  ])('refuses a request from $name without running the handler', async ({ event }) => {
    const run = vi.fn(async () => 'never');
    const listener = register(NameSchema, run);

    const result = await listener(event, { name: 'world' });

    expect(result).toMatchObject({ ok: false, error: { code: 'capability' } });
    expect(run).not.toHaveBeenCalled();
  });
});
