/**
 * tests/unit/secret-store.test.ts
 *
 * Unit tests for `src/main/secrets/store.ts`.
 *
 * Electron is mocked: `app.getPath('userData')` points at a fresh temporary directory
 * for every test, and `safeStorage` is a fake that is reversible but visibly not
 * plaintext. What is under test is the boundary logic a real keychain would hide:
 * undeclared keys are refused, encryption being unavailable is a hard failure rather
 * than a plaintext fallback, and the file on disk never contains a value as typed.
 *
 * `app.config.ts` is replaced with the fixture in `fixtures/manifest.ts`, so the keys
 * used are the fixture's and the test does not depend on which integrations the real
 * manifest declares.
 *
 * Nothing here touches the real keychain or the real user data directory.
 */

import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppError } from '../../src/main/errors';
import { CapabilityError } from '../../src/main/net/guarded-fetch';
import {
  deleteSecret,
  getSecret,
  hasSecret,
  listSecretPresence,
  setSecret,
} from '../../src/main/secrets/store';
import { OPTIONAL_SECRET_KEY, REQUIRED_SECRET_KEY, SECRETS_SUBPATH } from './fixtures/manifest';

/**
 * Mutable state read by the electron mock below. `vi.mock` is hoisted above the imports,
 * so anything its factory reads has to be hoisted too. `beforeEach` updates it per test.
 */
const state = vi.hoisted(() => ({
  userData: '',
  encryptionAvailable: true,
}));

vi.mock('electron', () => {
  // Visibly fake: a fixed prefix followed by the reversed bytes. Reversible, so the round
  // trip can be asserted, and never equal to the plaintext, so leakage can be detected.
  const PREFIX = Buffer.from('fake-safe-storage:', 'utf8');

  return {
    app: {
      getPath: (name: string): string => {
        if (name !== 'userData') {
          throw new Error(`Unexpected app.getPath("${name}") in the secret store tests.`);
        }
        return state.userData;
      },
    },
    safeStorage: {
      isEncryptionAvailable: (): boolean => state.encryptionAvailable,
      encryptString: (value: string): Buffer =>
        Buffer.concat([PREFIX, Buffer.from(value, 'utf8').reverse()]),
      decryptString: (blob: Buffer): string => {
        // A real keychain refuses a blob it did not produce; so does the fake.
        if (!blob.subarray(0, PREFIX.length).equals(PREFIX)) {
          throw new Error('Decryption failed');
        }
        return Buffer.from(blob.subarray(PREFIX.length)).reverse().toString('utf8');
      },
    },
  };
});

// Hoisted above the imports, so the store reads the fixture, never app.config.ts.
vi.mock('../../app.config', async () => {
  const fixture = await import('./fixtures/manifest');
  return { default: fixture.manifest, capabilities: fixture.manifest };
});

/** A declared secret key from the fixture manifest. */
const KEY = REQUIRED_SECRET_KEY;
/** A second declared key, for the concurrency and presence cases. */
const OTHER_KEY = OPTIONAL_SECRET_KEY;
/** An obviously fake value with a fragment distinctive enough to search the file for. */
const VALUE = 'key-...example-value-for-tests';

function secretsFile(): string {
  return join(state.userData, SECRETS_SUBPATH, 'secrets.json');
}

/** Put arbitrary text where the store expects its file, bypassing the store. */
async function writeSecretsFile(text: string): Promise<void> {
  await mkdir(join(state.userData, SECRETS_SUBPATH), { recursive: true });
  await writeFile(secretsFile(), text, 'utf8');
}

beforeEach(async () => {
  state.userData = await mkdtemp(join(tmpdir(), 'agent-app-secrets-'));
  state.encryptionAvailable = true;
});

afterEach(async () => {
  await rm(state.userData, { recursive: true, force: true });
});

describe('secret store round trip', () => {
  it('returns null when nothing is stored', async () => {
    await expect(getSecret(KEY)).resolves.toBeNull();
    await expect(hasSecret(KEY)).resolves.toBe(false);
  });

  it('stores and retrieves a value', async () => {
    await setSecret(KEY, VALUE);

    await expect(getSecret(KEY)).resolves.toBe(VALUE);
  });

  it('reports presence without decrypting', async () => {
    await setSecret(KEY, VALUE);

    await expect(hasSecret(KEY)).resolves.toBe(true);
    const presence = await listSecretPresence();
    expect(presence[KEY]).toBe(true);
    expect(presence[OTHER_KEY]).toBe(false);
  });

  it('replaces a previous value on overwrite', async () => {
    await setSecret(KEY, 'first');
    await setSecret(KEY, 'second');

    await expect(getSecret(KEY)).resolves.toBe('second');
  });

  it('deletes a value and tolerates deleting it again', async () => {
    await setSecret(KEY, VALUE);

    await deleteSecret(KEY);
    await expect(hasSecret(KEY)).resolves.toBe(false);
    await expect(getSecret(KEY)).resolves.toBeNull();

    await expect(deleteSecret(KEY)).resolves.toBeUndefined();
  });

  it('keeps both values when two different keys are written concurrently', async () => {
    // Two read-modify-write cycles racing on the same file would lose one entry unless
    // the store serialises them.
    await Promise.all([setSecret(KEY, 'one'), setSecret(OTHER_KEY, 'two')]);

    await expect(getSecret(KEY)).resolves.toBe('one');
    await expect(getSecret(OTHER_KEY)).resolves.toBe('two');
  });
});

describe('secret store boundaries', () => {
  const UNDECLARED = 'undeclared.key';

  it('refuses to read an undeclared key', async () => {
    await expect(getSecret(UNDECLARED)).rejects.toBeInstanceOf(CapabilityError);
  });

  it('refuses to write an undeclared key', async () => {
    await expect(setSecret(UNDECLARED, 'value')).rejects.toBeInstanceOf(CapabilityError);
    expect(existsSync(secretsFile())).toBe(false);
  });

  it('refuses to delete an undeclared key', async () => {
    await expect(deleteSecret(UNDECLARED)).rejects.toBeInstanceOf(CapabilityError);
  });

  it('refuses to store anything when encryption is unavailable', async () => {
    state.encryptionAvailable = false;

    await expect(setSecret(KEY, VALUE)).rejects.toBeInstanceOf(AppError);
    // The alternative, writing plaintext, is exactly what the store must never do.
    expect(existsSync(secretsFile())).toBe(false);
  });

  it('reports a corrupt file as unreadable without echoing it', async () => {
    await writeSecretsFile('not json: key-...not-for-messages');

    const error = await hasSecret(KEY).catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'unexpected', message: expect.stringContaining('Delete it to reset') });
    // V8's SyntaxError quotes the file; that message must never be the one shown.
    expect((error as Error).message).not.toContain('not-for-messages');
  });

  it('reports a blob it cannot decrypt and points at the Permissions screen', async () => {
    const foreign = Buffer.from('encrypted-by-another-keychain', 'utf8').toString('base64');
    await writeSecretsFile(JSON.stringify({ version: 1, entries: { [KEY]: foreign } }));

    // Presence is reported without decrypting, so the entry still shows as stored.
    await expect(hasSecret(KEY)).resolves.toBe(true);
    const error = await getSecret(KEY).catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(AppError);
    expect(error).toMatchObject({ code: 'unexpected', message: expect.stringContaining('Permissions screen') });
  });

  it('never writes the plaintext value to disk', async () => {
    await setSecret(KEY, VALUE);

    const text = await readFile(secretsFile(), 'utf8');
    expect(text).not.toContain(VALUE);
    expect(text).not.toContain('example-value');

    const parsed: unknown = JSON.parse(text);
    expect(parsed).toMatchObject({ version: 1, entries: { [KEY]: expect.any(String) } });
  });
});
