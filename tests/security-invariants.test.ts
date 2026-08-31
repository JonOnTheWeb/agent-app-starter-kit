/**
 * tests/security-invariants.test.ts
 *
 * Tests that fail when the application's security posture is weakened.
 *
 * WHY THESE EXIST
 * ---------------
 * `CLAUDE.md` is context, not enforced configuration. An agent reads it, is generally
 * guided by it, and can still set `nodeIntegration: true` at three in the morning because
 * that was the shortest route to making a Node module work in the renderer.
 *
 * These tests are the part that actually holds. They convert the rules in `CLAUDE.md`
 * from a request into a failing build, which is a feedback signal an agent cannot talk
 * itself past.
 *
 * They are deliberately static: they read source text and parse the manifest rather than
 * launching Electron, so they run in a couple of hundred milliseconds and can sit in the
 * inner loop of `npm run verify`.
 *
 * WHEN ONE OF THESE FAILS
 * -----------------------
 * Fix the code, not the test. If you genuinely believe an invariant is wrong, that is a
 * conversation with a human, recorded in the session log, not a quiet edit here.
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import fg from 'fast-glob';

import capabilities from '../app.config';

const ROOT = join(__dirname, '..');

/** Read a file relative to the repository root. */
function read(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

/** All TypeScript and TSX sources under a directory, excluding tests. */
function sourcesUnder(dir: string): string[] {
  return fg.sync(`${dir}/**/*.{ts,tsx}`, {
    cwd: ROOT,
    ignore: ['**/*.test.ts', '**/*.test.tsx', '**/node_modules/**'],
  });
}

// ---------------------------------------------------------------------------
// Window and process isolation
// ---------------------------------------------------------------------------

describe('window security settings', () => {
  const windowSource = read('src/main/window.ts');

  // Whitespace-tolerant so that a formatter cannot accidentally break these tests, but
  // strict on the value itself, which is the part that matters.
  const settings: Array<[string, string]> = [
    ['contextIsolation', 'true'],
    ['nodeIntegration', 'false'],
    ['sandbox', 'true'],
    ['webSecurity', 'true'],
  ];

  it.each(settings)('sets %s to %s', (key, value) => {
    expect(windowSource).toMatch(new RegExp(`${key}\\s*:\\s*${value}\\b`));
  });

  it('does not enable the deprecated remote module', () => {
    expect(windowSource).not.toMatch(/enableRemoteModule\s*:\s*true/);
  });

  it('handles navigation attempts away from the app origin', () => {
    // Without this, a compromised or malicious page in the renderer can navigate the
    // window itself and inherit whatever the preload exposes.
    expect(windowSource).toMatch(/will-navigate/);
    expect(windowSource).toMatch(/setWindowOpenHandler/);
  });
});

describe('renderer isolation', () => {
  const rendererFiles = sourcesUnder('src/renderer');

  it('has renderer source to check', () => {
    // Guards against the suite silently passing because a path was renamed.
    expect(rendererFiles.length).toBeGreaterThan(0);
  });

  it.each([
    ['electron', /from\s+['"]electron['"]/],
    ['node builtins', /from\s+['"]node:/],
    ['the main process', /from\s+['"].*\/main\//],
  ])('does not import %s', (_label, pattern) => {
    const offenders = rendererFiles.filter((file) => pattern.test(read(file)));
    expect(offenders).toEqual([]);
  });

  it('does not write credentials to browser storage', () => {
    // Browser storage is readable by anything running in the renderer and survives on
    // disk unencrypted. Credentials belong in safeStorage, in the main process.
    const pattern = /(localStorage|sessionStorage)\.setItem\([^)]*(token|key|secret|password)/i;
    const offenders = rendererFiles.filter((file) => pattern.test(read(file)));
    expect(offenders).toEqual([]);
  });
});

describe('preload surface', () => {
  const preloadSource = read('src/preload/index.ts');

  it('does not expose ipcRenderer directly', () => {
    // Exposing the raw object, or a generic invoke passthrough, hands the renderer the
    // entire IPC surface and makes the isolation boundary decorative.
    expect(preloadSource).not.toMatch(/exposeInMainWorld\([^)]*,\s*ipcRenderer\s*\)/);
    expect(preloadSource).not.toMatch(/invoke\s*:\s*\(\s*channel/);
  });

  it('uses contextBridge rather than assigning to window', () => {
    expect(preloadSource).toMatch(/contextBridge\.exposeInMainWorld/);
    expect(preloadSource).not.toMatch(/^\s*window\.\w+\s*=/m);
  });
});

// ---------------------------------------------------------------------------
// Content Security Policy
// ---------------------------------------------------------------------------

describe('content security policy', () => {
  const cspSource = read('src/main/security/csp.ts');

  it('is applied to the default session', () => {
    expect(cspSource).toMatch(/Content-Security-Policy/i);
  });

  it.each(["'unsafe-inline'", "'unsafe-eval'"])('does not permit %s', (directive) => {
    expect(cspSource).not.toContain(directive);
  });

  it('sets a restrictive default-src', () => {
    expect(cspSource).toMatch(/default-src\s+'self'/);
  });
});

// ---------------------------------------------------------------------------
// Network boundary
// ---------------------------------------------------------------------------

describe('outbound network access', () => {
  const mainFiles = sourcesUnder('src/main').filter(
    (file) => !file.endsWith('src/main/net/guarded-fetch.ts'),
  );

  it('routes every request through guardedFetch', () => {
    // guarded-fetch.ts is the sole exception, excluded above. Anything else calling out
    // directly bypasses the manifest entirely.
    const pattern = /\b(fetch\s*\(|net\.request\s*\(|axios\.|got\s*\(|https?\.request\s*\()/;
    const offenders = mainFiles.filter((file) => pattern.test(read(file)));
    expect(offenders).toEqual([]);
  });

  it('rejects TLS verification being disabled', () => {
    const pattern = /(rejectUnauthorized\s*:\s*false|NODE_TLS_REJECT_UNAUTHORIZED)/;
    const offenders = sourcesUnder('src').filter((file) => pattern.test(read(file)));
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Capability manifest
// ---------------------------------------------------------------------------

describe('capability manifest', () => {
  const manifestSource = read('app.config.ts');

  it('declares at least one host', () => {
    expect(capabilities.network.allowedHosts.length).toBeGreaterThan(0);
  });

  it.each(capabilities.network.allowedHosts)(
    'host $host is a bare hostname with a reason',
    (entry) => {
      // No scheme, no path, no port, no wildcard. A wildcard would authorise every future
      // service on a domain rather than the one that was actually reviewed.
      expect(entry.host).toMatch(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/);
      expect(entry.host).not.toContain('*');
      expect(entry.reason.trim().length).toBeGreaterThan(10);
    },
  );

  it('uses HTTPS for every OAuth endpoint', () => {
    for (const provider of capabilities.oauth) {
      expect(provider.authorisationUrl.startsWith('https://')).toBe(true);
      expect(provider.tokenUrl.startsWith('https://')).toBe(true);
    }
  });

  it('uses loopback redirects only', () => {
    // The out-of-band flow is deprecated and copy-and-paste prone. Loopback with PKCE is
    // the supported route for a desktop application.
    for (const provider of capabilities.oauth) {
      expect(provider.redirect).toBe('loopback');
    }
  });

  it('declares every OAuth endpoint host in the network allowlist', () => {
    // Catches the half-finished integration where OAuth is configured but the request
    // would be refused at runtime.
    const hosts = new Set(capabilities.network.allowedHosts.map((entry) => entry.host));
    for (const provider of capabilities.oauth) {
      expect(hosts).toContain(new URL(provider.authorisationUrl).hostname);
      expect(hosts).toContain(new URL(provider.tokenUrl).hostname);
    }
  });

  it('contains no path traversal in writable paths', () => {
    for (const path of capabilities.filesystem.writablePaths) {
      expect(path.subpath).not.toContain('..');
      expect(path.subpath.startsWith('/')).toBe(false);
    }
  });

  it('uses HTTPS for every external link prefix', () => {
    // shell.openExternal with an unvalidated or non-HTTPS URL is a documented route to
    // arbitrary command execution on some platforms.
    for (const link of capabilities.externalLinks) {
      expect(link.prefix.startsWith('https://')).toBe(true);
    }
  });

  it('is written as literals rather than computed values', () => {
    // The manifest is meant to be readable without executing it. Template literals,
    // spreads, and environment lookups all defeat that.
    const body = manifestSource.slice(manifestSource.indexOf('defineCapabilities({'));
    expect(body).not.toMatch(/process\.env/);
    expect(body).not.toMatch(/`/);
    expect(body).not.toMatch(/\.\.\./);
  });
});

// ---------------------------------------------------------------------------
// Repository hygiene
// ---------------------------------------------------------------------------

describe('repository hygiene', () => {
  it('tracks no credential-shaped files', () => {
    const tracked = execSync('git ls-files', { cwd: ROOT, encoding: 'utf8' })
      .split('\n')
      .filter(Boolean);

    // `.env.example` is fine and expected. A real `.env` is not.
    const pattern = /(^|\/)(\.env(\.local|\.production)?|.*\.(pem|p12|pfx|key|keystore))$/;
    const offenders = tracked.filter((file) => pattern.test(file));
    expect(offenders).toEqual([]);
  });

  it('ignores build output and local secrets', () => {
    const gitignore = read('.gitignore');
    for (const entry of ['.env', 'dist', 'out', 'node_modules']) {
      expect(gitignore).toContain(entry);
    }
  });
});
