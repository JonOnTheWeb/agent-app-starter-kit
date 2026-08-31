/**
 * src/main/storage/paths.ts
 *
 * Resolves the writable locations declared in `app.config.ts`. Every file the main
 * process writes goes through here, so the manifest's `filesystem.writablePaths` is an
 * enforced boundary rather than a description.
 *
 * This module must never return a path outside the declared base directory, even if a
 * caller passes a subpath containing traversal segments. The manifest schema rejects
 * those at startup and the check below rejects them again at runtime.
 */

import { mkdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { app } from 'electron';

import capabilities, { type WritablePath } from '../../../app.config';
import { CapabilityError } from '../net/guarded-fetch';

export type WritableBase = WritablePath['base'];

/** Absolute path for a declared `(base, subpath)` pair. Throws if it is not declared. */
export function resolveWritablePath(base: WritableBase, subpath: string): string {
  const declared = capabilities.filesystem.writablePaths.some(
    (entry) => entry.base === base && entry.subpath === subpath,
  );

  if (!declared) {
    throw new CapabilityError(
      `Refused to write under ${base}/${subpath} because it is not declared in app.config.ts.\n` +
        `If this application genuinely needs it, add an entry to filesystem.writablePaths ` +
        `with a reason the end user would understand, as its own commit.`,
    );
  }

  const root = resolve(app.getPath(base));
  const target = resolve(root, subpath);

  // Defence in depth. The schema already forbids "..", but a future manifest edit or an
  // unusual base path must still not let a write escape the base directory.
  if (target !== root && !target.startsWith(root + sep)) {
    throw new CapabilityError(`Refused to write to ${target}: it is outside ${root}.`);
  }

  return target;
}

/** Resolve a declared path and make sure the directory exists. */
export async function ensureWritableDir(base: WritableBase, subpath: string): Promise<string> {
  const dir = resolveWritablePath(base, subpath);
  await mkdir(dir, { recursive: true });
  return dir;
}
