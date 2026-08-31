/**
 * app.config.ts
 *
 * The capability manifest. This is the single declaration of everything this application
 * is permitted to do at runtime: which hosts it may reach, which secrets it may store,
 * which OAuth providers it may talk to, where it may write, and which external URLs it
 * may hand to the operating system.
 *
 * WHY THIS FILE EXISTS
 * --------------------
 * Most of this codebase will eventually be written or modified by an AI agent. An agent
 * implementing a feature has no particular reason to notice that it has just widened the
 * application's attack surface, and a reviewer skimming a large diff has no particular
 * reason to spot it either.
 *
 * Putting every capability in one small file changes that. Widening the surface becomes a
 * one-line change in a file whose only purpose is to record such changes, it appears in
 * the diff on its own, and the `reason` field forces an explanation that is then shown to
 * the end user on the permissions screen.
 *
 * THIS FILE MUST NEVER
 * --------------------
 * - Contain computed values. Every entry is a literal, so that the manifest can be read
 *   and understood without executing it. The security tests enforce this.
 * - Contain secrets. It declares the NAMES of secrets the app stores, never their values.
 * - Contain window security settings. Those are hard coded in `src/main/window.ts` so
 *   that a feature change cannot weaken them by editing config.
 *
 * The manifest is validated with Zod at startup (see `src/main/config/load.ts`). An
 * invalid manifest is a fatal error, never a silent fallback to permissive defaults.
 */

/** A hostname the application is permitted to make HTTPS requests to. */
export interface AllowedHost {
  /**
   * Exact hostname. Wildcards are deliberately not supported: `*.googleapis.com` would
   * quietly authorise any future Google service. List each host you actually use.
   */
  host: string;

  /** Why this host is needed. Shown verbatim on the permissions screen, so write it for the user. */
  reason: string;

  /**
   * Which integration owns this entry. Shown beside the host on the permissions screen
   * and used to find orphaned entries when an integration is removed.
   */
  integration: string;
}

/** A named credential the application may store in the OS keychain. */
export interface SecretDeclaration {
  /** Stable key used by the secret store. Never change it once shipped. */
  key: string;

  /** Human label for the setup wizard, for example "Anthropic API key". */
  label: string;

  /** What it is for, shown under the label in the wizard. */
  reason: string;

  /**
   * Relative path to the setup instructions covering the steps an agent cannot perform,
   * such as creating a cloud project or generating a key. The wizard links to this.
   */
  setupDoc: string;

  /**
   * If true, the app shows the setup wizard on launch until this secret is present.
   * Optional integrations should set this to false.
   */
  required: boolean;
}

/** An OAuth 2.0 provider using the installed-app flow with PKCE. */
export interface OAuthProvider {
  /** Stable identifier, for example "google". */
  id: string;

  /** Authorisation endpoint. Must appear in `network.allowedHosts` as well. */
  authorisationUrl: string;

  /** Token endpoint. Must appear in `network.allowedHosts` as well. */
  tokenUrl: string;

  /**
   * Scopes requested. Keep these minimal and read-only wherever possible. Note that
   * Google treats calendar scopes as sensitive, which caps an unverified app at 100 test
   * users until it passes review. See docs/publishing.md.
   */
  scopes: string[];

  /**
   * Loopback only; the port is allocated at runtime on 127.0.0.1. The deprecated
   * out-of-band flow is not supported and must not be used.
   */
  redirect: 'loopback';

  /** Why the app needs this access, shown on the permissions screen. */
  reason: string;
}

/** A location the application may write to. */
export interface WritablePath {
  /**
   * Base directory, resolved through Electron's `app.getPath`. Restricted to these three
   * so that a path traversal bug cannot escape into arbitrary parts of the filesystem.
   */
  base: 'userData' | 'temp' | 'downloads';

  /** Subdirectory beneath the base. No `..` segments, enforced by the schema. */
  subpath: string;

  reason: string;
}

/** A URL prefix the application may hand to the OS via `shell.openExternal`. */
export interface ExternalLink {
  /**
   * Full prefix including scheme, for example "https://console.cloud.google.com/".
   * `shell.openExternal` with an unvalidated URL is a well known route to arbitrary
   * command execution on some platforms, which is why this list exists.
   */
  prefix: string;

  reason: string;
}

export interface AppCapabilities {
  app: {
    /** Display name, used in window titles and installer metadata. */
    name: string;
    /** Reverse-DNS application identifier. Must be unique to you before publishing. */
    appId: string;
    /**
     * Where the setup documents are read from: the wizard opens repositoryUrl/blob/main/
     * followed by each secret's setupDoc. Change it with the appId before publishing.
     */
    repositoryUrl: string;
  };
  network: {
    allowedHosts: AllowedHost[];
  };
  secrets: SecretDeclaration[];
  oauth: OAuthProvider[];
  filesystem: {
    writablePaths: WritablePath[];
  };
  externalLinks: ExternalLink[];
}

/**
 * Identity helper, so editors and agents get type inference on the literal below. It
 * performs no transformation: the exported value is exactly what is written here.
 */
function defineCapabilities(config: AppCapabilities): AppCapabilities {
  return config;
}

export const capabilities = defineCapabilities({
  app: {
    name: 'Agent App Starter Kit',
    appId: 'com.jonathonlucas.agent-app-starter-kit',
    repositoryUrl: 'https://github.com/JonOnTheWeb/agent-app-starter-kit',
  },

  network: {
    // Every host the app may reach. Adding one here is the ONLY way to permit a request.
    allowedHosts: [
      {
        host: 'oauth2.googleapis.com',
        reason: 'Exchanges and refreshes your Google sign-in tokens.',
        integration: 'google-calendar',
      },
      {
        host: 'accounts.google.com',
        reason: 'Shows the Google sign-in page when you connect your calendar.',
        integration: 'google-calendar',
      },
      {
        host: 'www.googleapis.com',
        reason: 'Reads your calendar events so the app can summarise your week.',
        integration: 'google-calendar',
      },
      {
        host: 'api.anthropic.com',
        reason: 'Sends a summary of your week to Claude and returns suggestions.',
        integration: 'anthropic',
      },
    ],
  },

  secrets: [
    {
      key: 'anthropic.apiKey',
      label: 'Anthropic API key',
      reason: 'Lets the app ask Claude for suggestions. Stored in your system keychain.',
      setupDoc: 'src/main/integrations/anthropic/SETUP.md',
      required: true,
    },
    {
      key: 'google.oauthClientId',
      label: 'Google OAuth client ID',
      reason: 'Identifies this copy of the app to Google when you sign in.',
      setupDoc: 'src/main/integrations/google-calendar/SETUP.md',
      required: true,
    },
    {
      // Stored alongside the client ID for convenience. Note that a client secret issued
      // to a desktop application is NOT confidential: it ships inside the binary and can
      // be extracted. PKCE is what actually secures this flow. Do not add code or copy
      // anywhere that implies otherwise.
      key: 'google.oauthClientSecret',
      label: 'Google OAuth client secret',
      reason: 'Paired with the client ID during Google sign-in.',
      setupDoc: 'src/main/integrations/google-calendar/SETUP.md',
      required: true,
    },
    {
      key: 'google.refreshToken',
      label: 'Google refresh token',
      reason: 'Keeps you signed in to Google without asking every time.',
      setupDoc: 'src/main/integrations/google-calendar/SETUP.md',
      // Obtained during the OAuth flow rather than pasted by the user, so the wizard does
      // not block on it.
      required: false,
    },
  ],

  oauth: [
    {
      id: 'google',
      authorisationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      scopes: ['https://www.googleapis.com/auth/calendar.readonly'],
      redirect: 'loopback',
      reason: 'Read-only access to your calendar. The app cannot create or change events.',
    },
  ],

  filesystem: {
    writablePaths: [
      {
        base: 'userData',
        subpath: 'secrets',
        reason: 'Stores your encrypted credentials.',
      },
      {
        // Not "cache": Chromium keeps its own "Cache" directory under userData, and macOS
        // and Windows filesystems are case-insensitive, so the two would be the same
        // directory. The manifest schema rejects the names Chromium reserves.
        base: 'userData',
        subpath: 'app-cache',
        reason: 'Caches data from the services you connect so the app opens quickly.',
      },
    ],
  },

  externalLinks: [
    {
      prefix: 'https://console.cloud.google.com/',
      reason: 'Opens the Google Cloud console during setup.',
    },
    {
      prefix: 'https://console.anthropic.com/',
      reason: 'Opens the Anthropic console so you can create an API key.',
    },
    {
      prefix: 'https://github.com/JonOnTheWeb/agent-app-starter-kit/',
      reason: 'Opens the setup instructions in the repository.',
    },
  ],
});

export default capabilities;
