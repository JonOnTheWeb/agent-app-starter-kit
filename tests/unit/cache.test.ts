/**
 * tests/unit/cache.test.ts
 *
 * Unit tests for `src/main/storage/cache.ts`.
 *
 * A file on disk is a boundary like any other: it may be truncated, hand-edited, or left
 * behind by an older version. These tests pin down that a cache entry only comes back
 * when it parses and matches the caller's schema, that a corrupt file is cleaned up
 * rather than failing on every launch, and that a cache name cannot become a path.
 *
 * The cache resolves its directory through `storage/paths.ts`, which reads the manifest,
 * so `app.config.ts` is replaced with the fixture in `fixtures/manifest.ts`. `app.getPath`
 * is mocked to a temporary directory that is removed after each test.
 */

import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { clearAllCache, clearCache, readCache, writeCache } from '../../src/main/storage/cache';
import { CACHE_SUBPATH } from './fixtures/manifest';

/** Read by the hoisted electron mock; set to a fresh directory before each test. */
const state = vi.hoisted(() => ({ userData: '' }));

vi.mock('electron', () => ({
  app: {
    getPath: (name: string): string => {
      if (name !== 'userData') {
        throw new Error(`Unexpected app.getPath("${name}") in the cache tests.`);
      }
      return state.userData;
    },
  },
}));

// Hoisted above the imports, so the path resolver reads the fixture, never app.config.ts.
vi.mock('../../app.config', async () => {
  const fixture = await import('./fixtures/manifest');
  return { default: fixture.manifest, capabilities: fixture.manifest };
});

const SummarySchema = z.object({
  eventCount: z.number().int().nonnegative(),
  fetchedAt: z.string(),
});

/** The cache module names its own directory; the fixture declares it so the resolver allows it. */
function cacheDir(): string {
  return join(state.userData, CACHE_SUBPATH);
}

function cacheFile(name: string): string {
  return join(cacheDir(), `${name}.json`);
}

beforeEach(async () => {
  state.userData = await mkdtemp(join(tmpdir(), 'agent-app-cache-'));
});

afterEach(async () => {
  await rm(state.userData, { recursive: true, force: true });
});

describe('readCache and writeCache', () => {
  it('round-trips a value that matches the schema', async () => {
    const value = { eventCount: 12, fetchedAt: '2026-01-05T09:00:00.000Z' };

    await writeCache('week', value);

    await expect(readCache('week', SummarySchema)).resolves.toEqual(value);
    expect(existsSync(cacheFile('week'))).toBe(true);
  });

  it('returns null when nothing has been cached', async () => {
    await expect(readCache('absent', SummarySchema)).resolves.toBeNull();
  });

  it('returns null for a file that is not valid JSON and removes it', async () => {
    await mkdir(cacheDir(), { recursive: true });
    await writeFile(cacheFile('broken'), '{"eventCount": 12,', 'utf8');

    await expect(readCache('broken', SummarySchema)).resolves.toBeNull();
    // Left in place, a truncated file would fail again on every launch.
    expect(existsSync(cacheFile('broken'))).toBe(false);
  });

  it('lets two concurrent writes of the same name both succeed', async () => {
    // React StrictMode double-invokes effects in development, so this happens in practice.
    const first = { eventCount: 1, fetchedAt: '2026-01-05T09:00:00.000Z' };
    const second = { eventCount: 2, fetchedAt: '2026-01-05T09:00:01.000Z' };

    await expect(Promise.all([writeCache('week', first), writeCache('week', second)])).resolves.toBeDefined();

    const stored = await readCache('week', SummarySchema);
    expect([first, second]).toContainEqual(stored);
    // No temporary file is left behind by either write.
    expect(await readdir(cacheDir())).toEqual(['week.json']);
  });

  it('returns null for a file that parses but fails the schema', async () => {
    await writeCache('stale', { eventCount: 'many', fetchedAt: 42 });

    await expect(readCache('stale', SummarySchema)).resolves.toBeNull();
  });
});

describe('clearCache', () => {
  it('removes a cached value', async () => {
    await writeCache('week', { eventCount: 1, fetchedAt: '2026-01-05T09:00:00.000Z' });

    await clearCache('week');

    expect(existsSync(cacheFile('week'))).toBe(false);
    await expect(readCache('week', SummarySchema)).resolves.toBeNull();
  });

  it('does nothing when there is nothing to remove', async () => {
    await expect(clearCache('week')).resolves.toBeUndefined();
    await expect(clearCache('week')).resolves.toBeUndefined();
  });
});

describe('clearAllCache', () => {
  it('removes every cached value', async () => {
    await writeCache('week', { eventCount: 1, fetchedAt: '2026-01-05T09:00:00.000Z' });
    await writeCache('other', { eventCount: 2, fetchedAt: '2026-01-05T09:00:00.000Z' });

    await clearAllCache();

    expect(await readdir(cacheDir())).toEqual([]);
    await expect(clearAllCache()).resolves.toBeUndefined();
  });
});

describe('cache names', () => {
  it.each([
    ['a traversal segment', '../escape'],
    ['a path separator', 'nested/name'],
    ['upper case and spaces', 'Not Valid'],
  ])('rejects %s', async (_label, name) => {
    await expect(writeCache(name, {})).rejects.toThrow('Invalid cache name');
    await expect(readCache(name, SummarySchema)).rejects.toThrow('Invalid cache name');
    await expect(clearCache(name)).rejects.toThrow('Invalid cache name');
  });
});
