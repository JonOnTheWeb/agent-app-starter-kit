/**
 * src/main/net/guarded-fetch.ts
 *
 * The only permitted outbound HTTP path in this application.
 *
 * A manifest that is not enforced is documentation, and documentation does not stop a
 * mistake. This module is what turns `app.config.ts` into an actual runtime boundary: a
 * request to a host that nobody declared fails loudly, with a message naming the manifest,
 * rather than quietly succeeding and going unnoticed until someone reads the diff.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Accept a host that is not literally present in `capabilities.network.allowedHosts`.
 * - Follow a redirect automatically. Redirects are the standard way an allowed host is
 *   used to reach a disallowed one, so each hop is revalidated by hand below.
 * - Follow a redirect to a different origin, even another allowed one. Every hop re-sends
 *   the caller's headers and body, so a cross-origin hop would hand one host's credential
 *   to another.
 * - Be bypassed. No other module may call `fetch`, `net.request`, or an HTTP client
 *   library. `tests/security-invariants.test.ts` scans the source tree and fails if one
 *   does.
 * - Put a request body, a header, or a URL into an error or a log. Query strings
 *   routinely carry tokens, so messages name the hostname only.
 *
 * DO NOT MODIFY without reading `docs/security.md`. A `PreToolUse` hook in
 * `.claude/settings.json` blocks agent edits to this file without confirmation.
 */

import capabilities from '../../../app.config';

/** Requests that hang forever look identical to requests that failed. Cap them. */
const DEFAULT_TIMEOUT_MS = 30_000;

/** Redirect chains beyond a few hops indicate a loop or something adversarial. */
const MAX_REDIRECTS = 3;

/**
 * Thrown when a request is refused by policy rather than by the network, so that callers
 * and log readers can tell "you forgot to declare this" apart from "the network is down".
 */
export class CapabilityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CapabilityError';
  }
}

/** Thrown when a request exceeds its timeout. `ipc/handle.ts` reports it as a network error. */
export class RequestTimeoutError extends Error {
  constructor(hostname: string, timeoutMs: number, cause?: unknown) {
    super(`Request to ${hostname} timed out after ${timeoutMs}ms`, { cause });
    this.name = 'RequestTimeoutError';
  }
}

/**
 * Exact hostnames, deliberately not patterns. A naive `endsWith('.example.com')` is
 * satisfied by `evil-example.com`, and a wildcard entry authorises every future service
 * on a domain rather than the one that was actually reviewed.
 */
const ALLOWED_HOSTS = new Set(
  capabilities.network.allowedHosts.map((entry) => entry.host.toLowerCase()),
);

/** Validate a URL against the manifest. Called for the first request and for every redirect hop. */
function assertAllowed(rawUrl: string): URL {
  let url: URL;

  try {
    url = new URL(rawUrl);
  } catch {
    // The URL is not echoed: a caller that concatenated a token into it would leak it here.
    throw new CapabilityError('Refused to request a malformed URL. Pass an absolute https:// URL.');
  }

  // HTTPS only. The OAuth loopback server is not a request, so there is no exemption.
  if (url.protocol !== 'https:') {
    throw new CapabilityError(
      `Refused a non-HTTPS request to ${url.protocol}//${url.host}. Only HTTPS is permitted.`,
    );
  }

  // Compare against `hostname`, not `host`: `host` includes the port, so a declared
  // "api.example.com" would fail to match "api.example.com:443" for no good reason.
  const hostname = url.hostname.toLowerCase();

  if (!ALLOWED_HOSTS.has(hostname)) {
    throw new CapabilityError(
      `Refused a request to "${hostname}" because it is not declared in app.config.ts.\n` +
        `If this application genuinely needs it, add an entry to network.allowedHosts ` +
        `with a reason the end user would understand, as its own commit. Do not add it ` +
        `as part of another change.`,
    );
  }

  return url;
}

export interface GuardedFetchOptions extends Omit<RequestInit, 'redirect' | 'signal'> {
  /** Overrides the default timeout. Keep it short for anything on a user-facing path. */
  timeoutMs?: number;
}

/**
 * Perform an outbound HTTPS request, enforcing the capability manifest.
 *
 * Behaves like `fetch` with three differences: the host must be declared, redirects are
 * validated hop by hop and never leave the origin, and a timeout always applies.
 *
 * @throws CapabilityError if the URL, or any redirect target, is not permitted.
 * @throws RequestTimeoutError if a hop takes longer than `timeoutMs`.
 */
export async function guardedFetch(
  input: string,
  options: GuardedFetchOptions = {},
): Promise<Response> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, ...init } = options;

  let currentUrl = assertAllowed(input);
  let redirectsFollowed = 0;

  // A loop rather than recursion, so the redirect budget is obvious and cannot be exceeded.
  for (;;) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;

    try {
      response = await fetch(currentUrl.href, {
        ...init,
        // With the default "follow", the runtime would chase a 302 to any host it liked
        // and this module would never see it.
        redirect: 'manual',
        signal: controller.signal,
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new RequestTimeoutError(currentUrl.hostname, timeoutMs, error);
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }

    const isRedirect = response.status >= 300 && response.status < 400;

    if (!isRedirect) {
      return response;
    }

    const location = response.headers.get('location');

    if (!location) {
      // A redirect with no target is malformed. Return it and let the caller decide.
      return response;
    }

    if (redirectsFollowed >= MAX_REDIRECTS) {
      throw new CapabilityError(
        `Refused to follow more than ${MAX_REDIRECTS} redirects starting from ` +
          `${new URL(input).hostname}.`,
      );
    }

    // Resolve relative Location headers against the current URL, then revalidate. This is
    // the check that a redirect-based escape has to get past.
    const target = assertAllowed(new URL(location, currentUrl).href);

    // Threat: the next hop re-sends the caller's headers and body, so a 302 from one
    // allowed host to another would hand the first host's credential to the second.
    if (target.origin !== currentUrl.origin) {
      throw new CapabilityError(
        `Refused a redirect from ${currentUrl.hostname} to ${target.hostname}. Cross-origin ` +
          `redirects are refused so credentials are never forwarded to another host. If a ` +
          `host genuinely needs it, follow the redirect explicitly in the integration.`,
      );
    }

    currentUrl = target;
    redirectsFollowed += 1;
  }
}

/** The manifest entries rather than the internal Set, so callers get each host's `reason`. */
export function listAllowedHosts(): ReadonlyArray<(typeof capabilities.network.allowedHosts)[number]> {
  return capabilities.network.allowedHosts;
}
