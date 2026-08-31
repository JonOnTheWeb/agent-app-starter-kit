/**
 * src/main/secrets/store.ts
 *
 * The only place credentials are stored. Values are encrypted with Electron's `safeStorage`
 * (Keychain on macOS, DPAPI on Windows) and kept as base64 blobs, keyed by secret key, in a
 * readable JSON file under the `secrets` path declared in `app.config.ts`. Deleting it resets.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Store a key that is not declared in `capabilities.secrets`. The manifest is the
 *   complete list of what the app may hold.
 * - Log a value, include one in an error message, or return one to the renderer. The
 *   renderer only ever learns whether a value is present.
 * - Fall back to plaintext if encryption is unavailable. It refuses instead.
 */

import { readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { safeStorage } from 'electron';
import { z } from 'zod';

import capabilities from '../../../app.config';
import { AppError } from '../errors';
import { CapabilityError } from '../net/guarded-fetch';
import { ensureWritableDir } from '../storage/paths';

const FileSchema = z.object({ version: z.literal(1), entries: z.record(z.string(), z.string()) });

/** Serialises read-modify-write cycles so two concurrent saves cannot lose an entry. */
let queue: Promise<unknown> = Promise.resolve();
function serialised<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => undefined);
  return next;
}

function assertDeclared(key: string): void {
  if (capabilities.secrets.some((entry) => entry.key === key)) return;
  throw new CapabilityError(
    `Refused to store "${key}" because it is not declared in app.config.ts.\n` +
      `Add an entry to secrets with a label, a reason, and a setup document.`,
  );
}

function assertEncryptionAvailable(): void {
  if (safeStorage.isEncryptionAvailable()) return;
  // Refusing is deliberate: plaintext "just this once" ends up in backups and bug reports.
  throw new AppError(
    'unexpected',
    'The operating system keychain is not available, so credentials cannot be stored securely.',
  );
}

async function secretsFile(): Promise<string> {
  return join(await ensureWritableDir('userData', 'secrets'), 'secrets.json');
}

async function readEntries(): Promise<z.infer<typeof FileSchema>['entries']> {
  const file = await secretsFile();
  let raw: unknown = null;
  try {
    raw = JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return {};
    // Non-JSON stays null so the schema check reports it: V8's SyntaxError quotes the file.
    if (!(error instanceof SyntaxError)) throw error;
  }
  const parsed = FileSchema.safeParse(raw);
  if (parsed.success) return parsed.data.entries;
  // The path holds no secret material, and it is the only way a user can find the file.
  throw new AppError('unexpected', `The stored credentials file at ${file} is unreadable. Delete it to reset.`);
}

async function writeEntries(entries: z.infer<typeof FileSchema>['entries']): Promise<void> {
  const file = await secretsFile();
  const body = JSON.stringify({ version: 1, entries } satisfies z.infer<typeof FileSchema>);
  // Atomic replace, so a crash mid-write cannot leave a truncated file behind.
  await writeFile(`${file}.tmp`, body, { encoding: 'utf8', mode: 0o600 });
  await rename(`${file}.tmp`, file);
}

export async function getSecret(key: string): Promise<string | null> {
  assertDeclared(key);
  return serialised(async () => {
    const blob = (await readEntries())[key];
    if (blob === undefined) return null;
    assertEncryptionAvailable();
    try {
      return safeStorage.decryptString(Buffer.from(blob, 'base64'));
    } catch {
      // The keychain entry changed, or the file was copied from another machine or account.
      const label = capabilities.secrets.find((entry) => entry.key === key)?.label ?? key;
      throw new AppError(
        'unexpected',
        `The stored ${label} could not be decrypted. Clear it on the Permissions screen and enter it again.`,
      );
    }
  });
}

export async function setSecret(key: string, value: string): Promise<void> {
  assertDeclared(key);
  assertEncryptionAvailable();
  await serialised(async () => {
    const entries = await readEntries();
    entries[key] = safeStorage.encryptString(value).toString('base64');
    await writeEntries(entries);
  });
}

/** Removing a value that is not stored is not an error. */
export async function deleteSecret(key: string): Promise<void> {
  assertDeclared(key);
  await serialised(async () => {
    const entries = await readEntries();
    if (!(key in entries)) return;
    delete entries[key];
    await writeEntries(entries);
  });
}

export async function hasSecret(key: string): Promise<boolean> {
  assertDeclared(key);
  return serialised(async () => key in (await readEntries()));
}

/** Presence of every declared secret, keyed by secret key. Safe to send to the renderer. */
export async function listSecretPresence(): Promise<Record<string, boolean>> {
  return serialised(async () => {
    const entries = await readEntries();
    return Object.fromEntries(capabilities.secrets.map(({ key }) => [key, key in entries]));
  });
}
