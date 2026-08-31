/**
 * src/main/storage/cache.ts
 *
 * A small JSON cache under the `app-cache` directory declared in `app.config.ts`. Used so
 * the dashboard can show the last known week immediately while a fresh one loads.
 *
 * This module must never store a secret. Everything written here is plain JSON on disk.
 * Data read back is validated with the caller's schema, because a file on disk is a
 * boundary like any other: it may be stale, truncated, or from an older version.
 */

import { randomUUID } from 'node:crypto';
import { readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { z } from 'zod';

import { ensureWritableDir } from './paths';

const CACHE_SUBPATH = 'app-cache';

/** Cache names become file names, so keep them to a safe character set. */
const NAME_PATTERN = /^[a-z0-9-]+$/;

function fileFor(dir: string, name: string): string {
  if (!NAME_PATTERN.test(name)) {
    throw new Error(`Invalid cache name "${name}". Use lowercase letters, digits and hyphens.`);
  }
  return join(dir, `${name}.json`);
}

function isMissingFile(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

/** Remove a file. A file that is already gone is not an error. */
async function unlinkIfPresent(file: string): Promise<void> {
  await unlink(file).catch((error: unknown) => {
    if (!isMissingFile(error)) {
      throw error;
    }
  });
}

/** Read and validate a cached value. Returns null when absent, unreadable, or invalid. */
export async function readCache<T>(name: string, schema: z.ZodType<T>): Promise<T | null> {
  const dir = await ensureWritableDir('userData', CACHE_SUBPATH);
  const file = fileFor(dir, name);

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) {
      return null;
    }
    throw error;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    // A half-written or corrupted file is treated as absent, and removed so it does not
    // keep failing on every launch.
    await unlinkIfPresent(file);
    return null;
  }

  const result = schema.safeParse(parsed);
  return result.success ? result.data : null;
}

/** Write a value atomically: to a temporary file first, then renamed into place. */
export async function writeCache(name: string, value: unknown): Promise<void> {
  const dir = await ensureWritableDir('userData', CACHE_SUBPATH);
  const file = fileFor(dir, name);
  // Unique per call, so two concurrent writes of the same entry cannot rename each
  // other's temporary file out from under them.
  const temporary = `${file}.${randomUUID()}.tmp`;

  await writeFile(temporary, JSON.stringify(value), 'utf8');
  await rename(temporary, file);
}

/** Remove a cached value. Missing files are not an error. */
export async function clearCache(name: string): Promise<void> {
  const dir = await ensureWritableDir('userData', CACHE_SUBPATH);
  await unlinkIfPresent(fileFor(dir, name));
}

/** Remove every cached value. Called when a credential is cleared, since cached data may derive from it. */
export async function clearAllCache(): Promise<void> {
  const dir = await ensureWritableDir('userData', CACHE_SUBPATH);
  // Only the files this module writes. Anything else in the directory is not ours to delete.
  const names = (await readdir(dir)).filter((entry) => /\.json(\.[^.]+\.tmp)?$/.test(entry));
  await Promise.all(names.map((entry) => unlinkIfPresent(join(dir, entry))));
}
