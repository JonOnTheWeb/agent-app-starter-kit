/**
 * tests/unit/external-links.test.ts
 *
 * Unit tests for `src/main/security/external-links.ts`.
 *
 * `shell.openExternal` hands a URL to the operating system, which on some platforms is
 * enough to launch a program. These tests pin down that the renderer-facing check accepts
 * only https URLs under a declared `externalLinks` prefix, that a look-alike domain sharing
 * the prefix as a string does not pass, and that the OAuth sign-in page is opened only by
 * the main-process opener, for a declared provider, on the declared origin.
 *
 * `app.config.ts` is replaced with the fixture in `fixtures/manifest.ts`, so the prefixes
 * and the OAuth provider are the fixture's and the test does not depend on which
 * integrations the real manifest declares. `shell.openExternal` is mocked, so nothing is
 * opened while the tests run.
 */

import { shell } from 'electron';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CapabilityError } from '../../src/main/net/guarded-fetch';
import {
  isExternalUrlAllowed,
  openExternalLink,
  openOAuthAuthorisationUrl,
} from '../../src/main/security/external-links';
import { CONSOLE_LINK_PREFIX, DOCS_LINK_PREFIX, manifest } from './fixtures/manifest';

vi.mock('electron', () => ({
  shell: {
    openExternal: vi.fn(async (): Promise<void> => undefined),
  },
}));

// Hoisted above the imports, so the guard reads the fixture, never app.config.ts.
vi.mock('../../app.config', async () => {
  const fixture = await import('./fixtures/manifest');
  return { default: fixture.manifest, capabilities: fixture.manifest };
});

const openExternal = vi.mocked(shell.openExternal);

/** The declared console origin with no trailing slash, for building look-alikes. */
const CONSOLE_ORIGIN = new URL(CONSOLE_LINK_PREFIX).origin;

afterEach(() => {
  openExternal.mockClear();
});

describe('isExternalUrlAllowed', () => {
  it.each(manifest.externalLinks)('allows $prefix followed by a longer path', ({ prefix }) => {
    expect(isExternalUrlAllowed(`${prefix}projects/example/settings?tab=credentials`)).toBe(true);
  });

  it.each(manifest.oauth)('refuses the $id authorisation URL: sign-in is not a renderer link', ({ authorisationUrl }) => {
    // Reachable from the renderer, this would open a consent screen for any client_id.
    expect(isExternalUrlAllowed(authorisationUrl)).toBe(false);
    expect(isExternalUrlAllowed(`${authorisationUrl}?client_id=example&response_type=code`)).toBe(false);
  });

  it('refuses a look-alike host that shares the declared prefix as a string', () => {
    // A naive startsWith on "https://console.example.com" would accept this.
    expect(isExternalUrlAllowed(`${CONSOLE_ORIGIN}.evil.net/`)).toBe(false);
  });

  it('refuses a URL on a declared origin but outside the declared path', () => {
    // The prefix is a path, not an origin: declaring "/guide/" must not open the whole site.
    const origin = new URL(DOCS_LINK_PREFIX).origin;
    expect(isExternalUrlAllowed(`${origin}/other/page`)).toBe(false);
    expect(isExternalUrlAllowed(`${origin}/`)).toBe(false);
  });

  it.each([
    [CONSOLE_LINK_PREFIX.replace(/^https:/, 'http:')],
    ['javascript:alert(1)'],
    ['file:///etc/hosts'],
    ['not a url at all'],
  ])('refuses %s', (url) => {
    expect(isExternalUrlAllowed(url)).toBe(false);
  });
});

describe('openExternalLink', () => {
  it('opens an allowed URL in the system browser', async () => {
    const url = `${CONSOLE_LINK_PREFIX}settings/keys`;

    await openExternalLink(url);

    expect(openExternal).toHaveBeenCalledTimes(1);
    expect(openExternal).toHaveBeenCalledWith(url);
  });

  it('throws a CapabilityError naming the manifest and never calls the shell for a refused URL', async () => {
    const attempt = openExternalLink('https://undeclared.example.net/');

    await expect(attempt).rejects.toBeInstanceOf(CapabilityError);
    await expect(attempt).rejects.toThrow('app.config.ts');
    expect(openExternal).not.toHaveBeenCalled();
  });
});

describe('openOAuthAuthorisationUrl', () => {
  it.each(manifest.oauth)('opens the declared $id endpoint, with or without a query string', async ({ id, authorisationUrl }) => {
    const withQuery = `${authorisationUrl}?client_id=example&response_type=code&code_challenge_method=S256`;

    await openOAuthAuthorisationUrl(id, authorisationUrl);
    await openOAuthAuthorisationUrl(id, withQuery);

    expect(openExternal).toHaveBeenNthCalledWith(1, authorisationUrl);
    expect(openExternal).toHaveBeenNthCalledWith(2, withQuery);
  });

  it.each(manifest.oauth)('refuses the $id path on a different origin', async ({ id, authorisationUrl }) => {
    const declared = new URL(authorisationUrl);
    const lookAlike = `https://${declared.hostname}.evil.net${declared.pathname}`;

    await expect(openOAuthAuthorisationUrl(id, lookAlike)).rejects.toBeInstanceOf(CapabilityError);
    await expect(openOAuthAuthorisationUrl(id, `http://${declared.host}${declared.pathname}`)).rejects.toThrow(
      'app.config.ts',
    );
    expect(openExternal).not.toHaveBeenCalled();
  });

  it.each(manifest.oauth)('refuses the $id endpoint for an undeclared provider id', async ({ authorisationUrl }) => {
    await expect(openOAuthAuthorisationUrl('undeclared', authorisationUrl)).rejects.toBeInstanceOf(CapabilityError);
    expect(openExternal).not.toHaveBeenCalled();
  });
});
