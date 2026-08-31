/**
 * tests/unit/storage-paths.test.ts
 *
 * Unit tests for `src/main/storage/paths.ts`.
 *
 * Every file the main process writes is resolved through this module, so the manifest's
 * `filesystem.writablePaths` is only a boundary if an undeclared pair is refused here.
 * `app.config.ts` is replaced with the fixture in `fixtures/manifest.ts`, so the declared
 * pairs are the fixture's. `app.getPath` is mocked to a temporary directory that is
 * removed after each test.
 */

import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CapabilityError } from '../../src/main/net/guarded-fetch';
import { ensureWritableDir, resolveWritablePath } from '../../src/main/storage/paths';
import { CACHE_SUBPATH, SECRETS_SUBPATH } from './fixtures/manifest';

/** Read by the hoisted electron mock; set to a fresh directory before each test. */
const state = vi.hoisted(() => ({ userData: '' }));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string): string => {
      if (name !== 'userData') {
        throw new Error(`Unexpected app.getPath("${name}") in the storage path tests.`);
      }
      return state.userData;
    },
  },
}));

// Hoisted above the imports, so the resolver reads the fixture, never app.config.ts.
vi.mock('../../app.config', async () => {
  const fixture = await import('./fixtures/manifest');
  return { default: fixture.manifest, capabilities: fixture.manifest };
});

beforeEach(async () => {
  state.userData = await mkdtemp(join(tmpdir(), 'agent-app-paths-'));
});

afterEach(async () => {
  await rm(state.userData, { recursive: true, force: true });
});

describe('resolveWritablePath', () => {
  it.each([SECRETS_SUBPATH, CACHE_SUBPATH])('resolves userData/%s beneath the user data directory', (subpath) => {
    expect(resolveWritablePath('userData', subpath)).toBe(resolve(state.userData, subpath));
  });

  it('refuses an undeclared subpath under a declared base', () => {
    expect(() => resolveWritablePath('userData', 'logs')).toThrow(CapabilityError);
    expect(() => resolveWritablePath('userData', 'logs')).toThrow('filesystem.writablePaths');
  });

  it('refuses a declared subpath under an undeclared base', () => {
    expect(() => resolveWritablePath('temp', CACHE_SUBPATH)).toThrow(CapabilityError);
    expect(() => resolveWritablePath('temp', CACHE_SUBPATH)).toThrow('filesystem.writablePaths');
  });
});

describe('ensureWritableDir', () => {
  it('creates the directory and returns its path', async () => {
    const dir = await ensureWritableDir('userData', CACHE_SUBPATH);

    expect(dir).toBe(resolve(state.userData, CACHE_SUBPATH));
    expect((await stat(dir)).isDirectory()).toBe(true);
  });

  it('is safe to call when the directory already exists', async () => {
    await ensureWritableDir('userData', CACHE_SUBPATH);

    await expect(ensureWritableDir('userData', CACHE_SUBPATH)).resolves.toBe(resolve(state.userData, CACHE_SUBPATH));
  });
});
