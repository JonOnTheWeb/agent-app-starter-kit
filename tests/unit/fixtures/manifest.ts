/**
 * tests/unit/fixtures/manifest.ts
 *
 * A self-contained capability manifest for the unit tests of the security core: the
 * outbound HTTP guard, the secret store, the external link guard, the writable path
 * resolver, the cache, and the manifest schema's rejection cases.
 *
 * Those modules read `app.config.ts` directly, so the tests replace it with this fixture
 * through `vi.mock`. That keeps them independent of whichever example integrations the
 * real manifest happens to declare: removing an example integration must not break a
 * test of `guardedFetch`.
 *
 * The fixture is shaped like the real manifest and must validate against
 * `src/main/config/schema.ts` (asserted in `manifest-schema.test.ts`). Its key values are
 * exported as constants so a test never repeats a string that has to match an entry here.
 *
 * This module must never be imported by application code, and no test may mutate the
 * exported object: `structuredClone` it first.
 */

import type { AppCapabilities } from '../../../app.config';

/** Owner of every host below, as shown on the permissions screen. */
export const INTEGRATION = 'example';

/** Two allowed hosts on different origins, so cross-origin redirects can be tested. */
export const API_HOST = 'api.example.com';
export const AUTH_HOST = 'auth.example.com';

/** A secret the wizard blocks on, and one it does not. */
export const REQUIRED_SECRET_KEY = 'example.apiKey';
export const OPTIONAL_SECRET_KEY = 'example.refreshToken';

/** The one OAuth provider. Both endpoints are on an allowed host, as the schema requires. */
export const OAUTH_PROVIDER_ID = 'example';
export const AUTHORISATION_URL = 'https://auth.example.com/oauth2/authorise';
export const TOKEN_URL = 'https://auth.example.com/oauth2/token';

/**
 * The two directories the main process itself names: `secrets/store.ts` writes under
 * `secrets` and `storage/cache.ts` under `app-cache`. Any manifest, real or fixture, has to
 * declare both for those modules to work.
 */
export const SECRETS_SUBPATH = 'secrets';
export const CACHE_SUBPATH = 'app-cache';

/** Two external link prefixes: one at a bare path, one deeper. */
export const CONSOLE_LINK_PREFIX = 'https://console.example.com/';
export const DOCS_LINK_PREFIX = 'https://docs.example.com/guide/';

export const REPOSITORY_URL = 'https://github.com/example/example-app';

export const manifest: AppCapabilities = {
  app: {
    name: 'Example App',
    appId: 'com.example.example-app',
    repositoryUrl: REPOSITORY_URL,
  },

  network: {
    allowedHosts: [
      {
        host: API_HOST,
        reason: 'Reads and writes example data on your behalf.',
        integration: INTEGRATION,
      },
      {
        host: AUTH_HOST,
        reason: 'Signs you in and refreshes your example tokens.',
        integration: INTEGRATION,
      },
    ],
  },

  secrets: [
    {
      key: REQUIRED_SECRET_KEY,
      label: 'Example API key',
      reason: 'Lets the app call the example service. Stored in your system keychain.',
      setupDoc: 'src/main/integrations/example/SETUP.md',
      required: true,
    },
    {
      key: OPTIONAL_SECRET_KEY,
      label: 'Example refresh token',
      reason: 'Keeps you signed in to the example service without asking every time.',
      setupDoc: 'src/main/integrations/example/SETUP.md',
      required: false,
    },
  ],

  oauth: [
    {
      id: OAUTH_PROVIDER_ID,
      authorisationUrl: AUTHORISATION_URL,
      tokenUrl: TOKEN_URL,
      scopes: ['https://api.example.com/auth/items.readonly'],
      redirect: 'loopback',
      reason: 'Read-only access to your example items. The app cannot change them.',
    },
  ],

  filesystem: {
    writablePaths: [
      {
        base: 'userData',
        subpath: SECRETS_SUBPATH,
        reason: 'Stores your encrypted credentials.',
      },
      {
        base: 'userData',
        subpath: CACHE_SUBPATH,
        reason: 'Caches example data so the app opens quickly.',
      },
    ],
  },

  externalLinks: [
    {
      prefix: CONSOLE_LINK_PREFIX,
      reason: 'Opens the example console so you can create an API key.',
    },
    {
      prefix: DOCS_LINK_PREFIX,
      reason: 'Opens the example setup guide during setup.',
    },
  ],
};
