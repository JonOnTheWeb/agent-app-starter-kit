/**
 * tests/unit/manifest-schema.test.ts
 *
 * Unit tests for the capability manifest schema in `src/main/config/schema.ts`.
 *
 * The manifest is the boundary for everything the application may do at runtime, so the
 * schema has to reject the mistakes that would quietly widen it: a wildcard host, a path
 * that climbs out of its base, an OAuth endpoint nobody declared as a host. Each failure
 * must also name the offending field, because the message is what a person sees when the
 * packaged application refuses to start.
 *
 * Two manifests appear here. The real `app.config.ts` is validated once, unchanged, so a
 * broken manifest fails in the unit tests before it fails at startup. Every rejection case
 * starts from a deep copy of the fixture in `fixtures/manifest.ts` with one field changed,
 * so the cases do not depend on which integrations the real manifest declares. The fixture
 * is itself validated first, so a test cannot pass because of an unrelated mistake in it.
 */

import { describe, expect, it } from 'vitest';

import capabilities, { type AppCapabilities } from '../../app.config';
import { CapabilitiesSchema, validateCapabilities } from '../../src/main/config/schema';
import { API_HOST, AUTH_HOST, manifest as fixture } from './fixtures/manifest';

/** First entry of a manifest array. Throws rather than returning undefined, so a test cannot pass vacuously. */
function first<T>(items: T[]): T {
  const item = items[0];
  if (item === undefined) {
    throw new Error('Expected the manifest to declare at least one entry.');
  }
  return item;
}

/** Apply one mutation to a deep copy of the fixture manifest and return the validation message. */
function messageAfter(mutate: (draft: AppCapabilities) => void): string {
  const draft = structuredClone(fixture);
  mutate(draft);

  const result = validateCapabilities(draft);
  if (result.ok) {
    throw new Error('Expected the mutated manifest to be rejected.');
  }
  return result.message;
}

interface Rejection {
  name: string;
  mutate: (draft: AppCapabilities) => void;
  /** The field path the message must name, as printed by z.prettifyError. */
  field: string;
  /** A fragment of the human-readable explanation. */
  explanation: string;
}

const rejections: Rejection[] = [
  {
    name: 'a wildcard host',
    mutate: (draft) => {
      first(draft.network.allowedHosts).host = '*.example.com';
    },
    field: 'network.allowedHosts[0].host',
    explanation: 'bare lowercase hostnames',
  },
  {
    name: 'a host with a scheme',
    mutate: (draft) => {
      first(draft.network.allowedHosts).host = `https://${API_HOST}`;
    },
    field: 'network.allowedHosts[0].host',
    explanation: 'bare lowercase hostnames',
  },
  {
    name: 'a writable subpath containing ".."',
    mutate: (draft) => {
      first(draft.filesystem.writablePaths).subpath = 'cache/../../elsewhere';
    },
    field: 'filesystem.writablePaths[0].subpath',
    explanation: 'must not contain ".."',
  },
  {
    name: 'an absolute writable subpath',
    mutate: (draft) => {
      first(draft.filesystem.writablePaths).subpath = '/var/tmp/cache';
    },
    field: 'filesystem.writablePaths[0].subpath',
    explanation: 'relative to its base',
  },
  {
    name: 'an OAuth token URL whose host is not an allowed host',
    mutate: (draft) => {
      first(draft.oauth).tokenUrl = 'https://undeclared.example.net/token';
    },
    field: 'oauth[0].tokenUrl',
    explanation: 'must also appear in network.allowedHosts',
  },
  {
    name: 'an http:// authorisation URL',
    mutate: (draft) => {
      first(draft.oauth).authorisationUrl = `http://${AUTH_HOST}/oauth2/authorise`;
    },
    field: 'oauth[0].authorisationUrl',
    explanation: 'https://',
  },
  {
    name: 'a reason shorter than ten characters',
    mutate: (draft) => {
      first(draft.network.allowedHosts).reason = 'Short.';
    },
    field: 'network.allowedHosts[0].reason',
    explanation: 'at least ten characters',
  },
  {
    name: 'a duplicate secret key',
    mutate: (draft) => {
      draft.secrets.push({ ...first(draft.secrets) });
    },
    field: 'secrets',
    explanation: 'Duplicate secret key',
  },
  {
    name: 'an external link prefix with no path',
    mutate: (draft) => {
      first(draft.externalLinks).prefix = 'https://example.com';
    },
    field: 'externalLinks[0].prefix',
    explanation: 'must include a path',
  },
  {
    name: 'an http:// repository URL',
    mutate: (draft) => {
      draft.app.repositoryUrl = 'http://github.com/example/example-app';
    },
    field: 'app.repositoryUrl',
    explanation: 'https://',
  },
  {
    name: 'a writable subpath that Chromium reserves under userData',
    mutate: (draft) => {
      // Case-insensitive filesystems make "Cache" and "cache" the same directory.
      first(draft.filesystem.writablePaths).subpath = 'Cache';
    },
    field: 'filesystem.writablePaths[0].subpath',
    explanation: 'Chromium reserves',
  },
  {
    name: 'an invalid appId',
    mutate: (draft) => {
      draft.app.appId = 'not-reverse-dns';
    },
    field: 'app.appId',
    explanation: 'reverse-DNS',
  },
];

describe('validateCapabilities', () => {
  it('accepts the real manifest unchanged', () => {
    const result = validateCapabilities(capabilities);

    expect(result.ok).toBe(true);
    if (result.ok) {
      // The schema must not transform the manifest: what is written is what runs.
      expect(result.value).toEqual(capabilities);
    }
  });

  it('accepts the fixture manifest unchanged', () => {
    // Every rejection below mutates one field of this fixture, so it has to be valid to
    // begin with; otherwise a rejection could come from the fixture rather than the mutation.
    const result = validateCapabilities(fixture);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value).toEqual(fixture);
    }
  });

  it.each(rejections)('rejects $name and names the field', ({ mutate, field, explanation }) => {
    const message = messageAfter(mutate);

    expect(message).toContain(field);
    expect(message).toContain(explanation);
  });

  it('rejects a value that is not an object', () => {
    const result = validateCapabilities('not a manifest');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toContain('expected object');
    }
  });
});

describe('CapabilitiesSchema', () => {
  it.each([
    ['a string', 'not a manifest'],
    ['null', null],
    ['an array', []],
    ['a number', 42],
  ])('rejects %s', (_label, input) => {
    expect(CapabilitiesSchema.safeParse(input).success).toBe(false);
  });
});
