/**
 * src/main/security/external-links.ts
 *
 * The only wrapper around `shell.openExternal`. Handing an unvalidated URL to the
 * operating system is a documented route to arbitrary command execution: a `file:` URL
 * opens a local program, and custom schemes launch whatever is registered for them.
 * So every URL is checked against the manifest first, and only `https:` is ever passed
 * through.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Call `shell.openExternal` with a URL that did not pass `isExternalUrlAllowed`, or the
 *   provider check in `openOAuthAuthorisationUrl`.
 * - Let the renderer reach `openOAuthAuthorisationUrl`. Only the main-process sign-in
 *   flow calls it, with a URL it built itself. Over IPC, a compromised page could send
 *   the user's real browser to a consent screen for an attacker's client ID.
 */

import { shell } from 'electron';

import capabilities from '../../../app.config';
import { CapabilityError } from '../net/guarded-fetch';

/** Parse an `https:` URL, or return null. Nothing else may reach the shell. */
function parseHttps(rawUrl: string): URL | null {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

function matchesPrefix(url: URL, prefix: string): boolean {
  // Origins are compared exactly rather than by string prefix, so a declared
  // "https://example.com/" can never match "https://example.com.evil.net/".
  const declared = new URL(prefix);
  return url.origin === declared.origin && url.href.startsWith(declared.href);
}

/** Whether a URL may be opened in the system browser: `https:` and a declared `externalLinks` prefix. */
export function isExternalUrlAllowed(rawUrl: string): boolean {
  const url = parseHttps(rawUrl);
  return url !== null && capabilities.externalLinks.some((link) => matchesPrefix(url, link.prefix));
}

/** Open a URL in the system browser, or throw a `CapabilityError` naming the manifest. */
export async function openExternalLink(rawUrl: string): Promise<void> {
  if (!isExternalUrlAllowed(rawUrl)) {
    throw new CapabilityError(
      `Refused to open a link because its prefix is not declared in app.config.ts.\n` +
        `Add an entry to externalLinks with a reason the end user would understand.`,
    );
  }

  await shell.openExternal(rawUrl);
}

/**
 * Open a declared OAuth provider's sign-in page in the user's real browser (identity
 * providers refuse to sign in inside an embedded window). Main process only, never over IPC: see the header.
 */
export async function openOAuthAuthorisationUrl(providerId: string, rawUrl: string): Promise<void> {
  const provider = capabilities.oauth.find((entry) => entry.id === providerId);
  const url = parseHttps(rawUrl);

  if (provider === undefined || url === null || !matchesPrefix(url, provider.authorisationUrl)) {
    throw new CapabilityError(
      `Refused to open the sign-in page: the URL does not match the authorisationUrl of ` +
        `OAuth provider "${providerId}" in app.config.ts.`,
    );
  }

  await shell.openExternal(rawUrl);
}
