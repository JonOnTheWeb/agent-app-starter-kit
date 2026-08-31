/**
 * tests/unit/guarded-fetch.test.ts
 *
 * Unit tests for `src/main/net/guarded-fetch.ts`, the only outbound HTTP path.
 *
 * These cover the allowlist itself and, more importantly, the redirect handling: a 302
 * from an allowed host to an undeclared one is the standard way past a naive allowlist,
 * and a 302 to another allowed host would carry the first host's credential with it, so
 * every hop is checked here. Global `fetch` is replaced with a mock for the duration of
 * each test and restored afterwards, so nothing reaches the network.
 *
 * `app.config.ts` is replaced with the fixture in `fixtures/manifest.ts`, so the hosts
 * used are the fixture's and the test does not depend on which integrations the real
 * manifest declares. If the fixture changes, update the constants there rather than
 * loosening the assertions.
 */

import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

import {
  CapabilityError,
  guardedFetch,
  listAllowedHosts,
  RequestTimeoutError,
} from '../../src/main/net/guarded-fetch';
import { API_HOST, AUTH_HOST, manifest, TOKEN_URL } from './fixtures/manifest';

// Hoisted above the imports, so the module under test reads the fixture, never app.config.ts.
vi.mock('../../app.config', async () => {
  const fixture = await import('./fixtures/manifest');
  return { default: fixture.manifest, capabilities: fixture.manifest };
});

const ALLOWED_URL = `https://${API_HOST}/v1/items`;
/** On a declared host, but a different origin from ALLOWED_URL. */
const OTHER_ALLOWED_URL = TOKEN_URL;
const UNDECLARED_HOST = 'undeclared.example.net';
const UNDECLARED_URL = `https://${UNDECLARED_HOST}/anything`;
/** Request options carrying everything a redirect must never forward to another origin. */
const CREDENTIALLED_REQUEST = {
  method: 'POST',
  headers: { Authorization: 'Bearer not-for-other-hosts' },
  body: 'client_secret=not-for-other-hosts',
};

let fetchMock: Mock<typeof fetch>;

beforeEach(() => {
  fetchMock = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

/** A 302 response, with or without a Location header. */
function redirectTo(location?: string): Response {
  const headers = location === undefined ? undefined : { location };
  return new Response(null, { status: 302, headers });
}

/** Await a promise that is expected to reject and hand back the error for inspection. */
async function rejectionOf(promise: Promise<unknown>): Promise<Error> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof Error) {
      return error;
    }
    throw new Error('Rejected with something that is not an Error.', { cause: error });
  }
  throw new Error('Expected the promise to reject.');
}

describe('guardedFetch on the first request', () => {
  it('requests an allowed host with manual redirects and an abort signal', async () => {
    fetchMock.mockResolvedValue(new Response('ok'));

    const response = await guardedFetch(ALLOWED_URL);

    expect(await response.text()).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      ALLOWED_URL,
      expect.objectContaining({ redirect: 'manual', signal: expect.any(AbortSignal) }),
    );
  });

  it('refuses an undeclared host without making the request', async () => {
    const error = await rejectionOf(guardedFetch(UNDECLARED_URL));

    expect(error).toBeInstanceOf(CapabilityError);
    expect(error.message).toContain('app.config.ts');
    expect(error.message).toContain('network.allowedHosts');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a plain http:// request even to an allowed host', async () => {
    const error = await rejectionOf(guardedFetch(`http://${API_HOST}/v1/items`));

    expect(error).toBeInstanceOf(CapabilityError);
    expect(error.message).toContain('HTTPS');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('refuses a malformed URL without echoing it', async () => {
    const error = await rejectionOf(guardedFetch(`${API_HOST}/v1/items?access_token=not-for-logs`));

    expect(error).toBeInstanceOf(CapabilityError);
    expect(error.message).toContain('malformed');
    expect(error.message).not.toContain('not-for-logs');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('guardedFetch on redirects', () => {
  it('refuses a redirect to an undeclared host and does not follow it', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo(UNDECLARED_URL));

    const error = await rejectionOf(guardedFetch(ALLOWED_URL));

    expect(error).toBeInstanceOf(CapabilityError);
    expect(error.message).toContain(UNDECLARED_HOST);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses a redirect to another allowed host on a different origin', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo(OTHER_ALLOWED_URL));

    const error = await rejectionOf(guardedFetch(ALLOWED_URL, CREDENTIALLED_REQUEST));

    expect(error).toBeInstanceOf(CapabilityError);
    expect(error.message).toContain('Cross-origin');
    expect(error.message).toContain(AUTH_HOST);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('never carries the Authorization header or the body across origins', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo(OTHER_ALLOWED_URL));

    await rejectionOf(guardedFetch(ALLOWED_URL, CREDENTIALLED_REQUEST));

    // The first request carried the credential, which is what makes the hop dangerous.
    expect(fetchMock).toHaveBeenNthCalledWith(1, ALLOWED_URL, expect.objectContaining(CREDENTIALLED_REQUEST));
    // Nothing was sent anywhere else.
    expect(fetchMock.mock.calls.slice(1)).toEqual([]);
  });

  it('follows a same-origin redirect, revalidated, with the request options intact', async () => {
    const target = `https://${API_HOST}/v1/items/recent`;
    fetchMock
      .mockResolvedValueOnce(redirectTo(target))
      .mockResolvedValueOnce(new Response('final', { status: 200 }));

    const response = await guardedFetch(ALLOWED_URL, CREDENTIALLED_REQUEST);

    expect(response.status).toBe(200);
    expect(await response.text()).toBe('final');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(2, target, expect.objectContaining(CREDENTIALLED_REQUEST));
  });

  it('resolves a relative Location header against the current URL', async () => {
    fetchMock
      .mockResolvedValueOnce(redirectTo('/v1/items/recent'))
      .mockResolvedValueOnce(new Response('moved'));

    await guardedFetch(ALLOWED_URL);

    expect(fetchMock).toHaveBeenNthCalledWith(2, `https://${API_HOST}/v1/items/recent`, expect.anything());
  });

  it('returns a redirect with no Location header as-is', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo());

    const response = await guardedFetch(ALLOWED_URL);

    expect(response.status).toBe(302);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses to follow more than three redirects', async () => {
    // Every hop is same-origin and allowed, so the only thing stopping this is the budget.
    fetchMock.mockImplementation(async () => redirectTo(ALLOWED_URL));

    const error = await rejectionOf(guardedFetch(ALLOWED_URL));

    expect(error).toBeInstanceOf(CapabilityError);
    expect(error.message).toContain('redirects');
    // The first request plus three followed hops. The fourth redirect is refused.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('guardedFetch timeouts', () => {
  it('aborts a request that never resolves with a RequestTimeoutError naming only the host', async () => {
    fetchMock.mockImplementation((_input, init) => {
      const signal = init?.signal;
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    });

    const error = await rejectionOf(
      guardedFetch(`https://${API_HOST}/v1/items?access_token=not-for-logs`, {
        timeoutMs: 20,
      }),
    );

    expect(error).toBeInstanceOf(RequestTimeoutError);
    expect(error.message).toContain(API_HOST);
    expect(error.message).toContain('20ms');
    // Query strings routinely carry tokens, so the message must never include one.
    expect(error.message).not.toContain('access_token');
    expect(error.message).not.toContain('not-for-logs');
  });
});

describe('listAllowedHosts', () => {
  it('returns the manifest entries with their reasons', () => {
    expect(listAllowedHosts()).toEqual(manifest.network.allowedHosts);
  });
});
