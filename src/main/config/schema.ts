/**
 * src/main/config/schema.ts
 *
 * The Zod schema for `app.config.ts`. The TypeScript interfaces there catch mistakes at
 * compile time; this schema catches them at startup in the packaged binary, where there is
 * no compiler, and enforces the rules the types cannot express: a host is a bare hostname,
 * a writable subpath cannot climb out of its base, an OAuth endpoint is also an allowed host.
 *
 * This module must never import from `electron` so that it can be unit tested in plain
 * Node. The fatal-error behaviour lives in `load.ts`.
 */

import { z } from 'zod';
import type { AppCapabilities } from '../../../app.config';

// Bare hostname: no scheme, port, path or wildcard. A wildcard would authorise every future
// service on a domain rather than the one that was actually reviewed.
const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

/** Secret keys are used as file keys and in the wizard, so keep them to a safe character set. */
const SECRET_KEY_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

/** Reverse-DNS identifier such as "uk.example.my-app". */
const APP_ID_PATTERN = /^[a-zA-Z0-9]+(\.[a-zA-Z0-9-]+)+$/;

const reason = z.string().trim()
  .min(10, 'Every capability needs a reason of at least ten characters, written for the end user.');

const httpsUrl = z.url()
  .refine((value) => value.startsWith('https://'), 'Must be an https:// URL.');

// A link prefix must carry a path, never a bare host, so "https://example.com" cannot match
// "https://example.com.evil.net/". `external-links.ts` also compares origins exactly.
const linkPrefix = httpsUrl.refine(
  (value) => value.length > new URL(value).origin.length,
  'A link prefix must include a path, for example "https://example.com/".',
);

// Directory names Chromium and Electron create under userData. On the case-insensitive
// filesystems of macOS and Windows a manifest entry such as "cache" is Chromium's "Cache",
// and clearing it would damage browser data. Compared lower-cased against the first segment.
const RESERVED_SUBPATHS = new Set([
  'cache', 'code cache', 'gpucache', 'dawncache', 'dawngraphitecache', 'dawnwebgpucache',
  'blob_storage', 'cookies', 'databases', 'dictionaries', 'indexeddb', 'local storage',
  'session storage', 'network', 'preferences', 'service worker', 'shared dictionary',
  'webstorage', 'crashpad', 'logs',
]);

const writableSubpath = z.string().min(1)
  .refine((value) => !value.split(/[\\/]/).includes('..'),
    'A writable subpath must not contain ".." segments.')
  .refine((value) => !/^([\\/]|[a-zA-Z]:)/.test(value),
    'A writable subpath must be relative to its base.')
  .refine((value) => !RESERVED_SUBPATHS.has((value.split(/[\\/]/)[0] ?? '').toLowerCase()),
    'A writable subpath must not use a directory name Chromium reserves under userData, such as "cache".');

export const CapabilitiesSchema = z
  .object({
    app: z.object({
      name: z.string().trim().min(1),
      appId: z.string().regex(APP_ID_PATTERN, 'appId must be a reverse-DNS identifier.'),
      repositoryUrl: httpsUrl,
    }),
    network: z.object({
      allowedHosts: z.array(z.object({
        host: z.string().regex(HOSTNAME_PATTERN, 'Hosts are bare lowercase hostnames.'),
        reason,
        integration: z.string().trim().min(1),
      })),
    }),
    secrets: z.array(z.object({
      key: z.string().regex(SECRET_KEY_PATTERN),
      label: z.string().trim().min(1),
      reason,
      setupDoc: z.string().trim().min(1),
      required: z.boolean(),
    })),
    oauth: z.array(z.object({
      id: z.string().trim().min(1),
      authorisationUrl: httpsUrl,
      tokenUrl: httpsUrl,
      scopes: z.array(z.string().trim().min(1)).min(1),
      redirect: z.literal('loopback'),
      reason,
    })),
    filesystem: z.object({
      writablePaths: z.array(z.object({
        base: z.enum(['userData', 'temp', 'downloads']),
        subpath: writableSubpath,
        reason,
      })),
    }),
    externalLinks: z.array(z.object({ prefix: linkPrefix, reason })),
  })
  .superRefine((config, ctx) => {
    const hosts = new Set(config.network.allowedHosts.map((entry) => entry.host));
    if (hosts.size !== config.network.allowedHosts.length) {
      ctx.addIssue({ code: 'custom', path: ['network', 'allowedHosts'], message: 'Duplicate host.' });
    }
    if (new Set(config.secrets.map((entry) => entry.key)).size !== config.secrets.length) {
      ctx.addIssue({ code: 'custom', path: ['secrets'], message: 'Duplicate secret key.' });
    }
    // An OAuth provider whose endpoints are not allowed hosts would be refused by
    // guardedFetch at the first token exchange. Catch the half-finished integration here.
    config.oauth.forEach((provider, index) => {
      for (const field of ['authorisationUrl', 'tokenUrl'] as const) {
        const hostname = new URL(provider[field]).hostname;
        if (!hosts.has(hostname)) {
          ctx.addIssue({
            code: 'custom',
            path: ['oauth', index, field],
            message: `Host "${hostname}" must also appear in network.allowedHosts.`,
          });
        }
      }
    });
  }) satisfies z.ZodType<AppCapabilities>;

export type ValidationResult =
  | { ok: true; value: AppCapabilities }
  | { ok: false; message: string };

/** Returns a readable message rather than throwing, so callers decide how fatal it is. */
export function validateCapabilities(input: unknown): ValidationResult {
  const result = CapabilitiesSchema.safeParse(input);
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, message: z.prettifyError(result.error) };
}
