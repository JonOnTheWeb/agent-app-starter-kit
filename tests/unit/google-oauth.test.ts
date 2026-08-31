/**
 * tests/unit/google-oauth.test.ts
 *
 * Tests for the pure parts of the Google sign-in: PKCE material, the authorisation URL,
 * and the token response schema. No server is started and no browser is opened.
 */

import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';

import capabilities from '../../app.config';
import {
  buildAuthorisationUrl,
  generatePkcePair,
  generateState,
} from '../../src/main/integrations/google-calendar/oauth';
import { TokenResponseSchema } from '../../src/main/integrations/google-calendar/schemas';

// oauth.ts imports the secret store and the external link opener, both of which import
// electron. Nothing under test touches them, so a bare mock keeps the import from failing.
vi.mock('electron', () => ({ app: {}, safeStorage: {}, shell: {} }));

const BASE64URL = /^[A-Za-z0-9_-]+$/;

function googleProvider() {
  const provider = capabilities.oauth.find((entry) => entry.id === 'google');
  if (provider === undefined) {
    throw new Error('The manifest no longer declares the google OAuth provider.');
  }
  return provider;
}

describe('generatePkcePair', () => {
  it('produces a base64url verifier of the length PKCE requires', () => {
    const { verifier } = generatePkcePair();

    expect(verifier).toMatch(BASE64URL);
    // 32 random bytes encode to 43 characters, inside the 43 to 128 allowed by RFC 7636.
    expect(verifier).toHaveLength(43);
  });

  it('derives the challenge as the S256 digest of the verifier', () => {
    const { verifier, challenge } = generatePkcePair();
    const expected = createHash('sha256').update(verifier).digest('base64url');

    expect(challenge).toBe(expected);
    expect(challenge).toMatch(BASE64URL);
    expect(challenge).not.toContain('=');
  });

  it('produces a different pair every time', () => {
    const first = generatePkcePair();
    const second = generatePkcePair();

    expect(first.verifier).not.toBe(second.verifier);
    expect(first.challenge).not.toBe(second.challenge);
  });
});

describe('generateState', () => {
  it('is unguessable base64url text', () => {
    const state = generateState();

    expect(state).toMatch(BASE64URL);
    expect(state.length).toBeGreaterThanOrEqual(16);
    expect(generateState()).not.toBe(state);
  });
});

describe('buildAuthorisationUrl', () => {
  const provider = googleProvider();
  const params = {
    provider,
    clientId: '1234567890-abc.apps.googleusercontent.com',
    redirectUri: 'http://127.0.0.1:51234/',
    state: 'state-value',
    codeChallenge: 'challenge-value',
  };
  const url = new URL(buildAuthorisationUrl(params));

  it('targets the declared authorisation endpoint', () => {
    expect(`${url.origin}${url.pathname}`).toBe(provider.authorisationUrl);
  });

  it('carries the installed-app parameters', () => {
    expect(url.searchParams.get('client_id')).toBe(params.clientId);
    expect(url.searchParams.get('redirect_uri')).toBe(params.redirectUri);
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('scope')).toBe(provider.scopes.join(' '));
    expect(url.searchParams.get('state')).toBe(params.state);
    expect(url.searchParams.get('code_challenge')).toBe(params.codeChallenge);
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
  });

  it('asks for a refresh token on every sign-in', () => {
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(url.searchParams.get('prompt')).toBe('consent');
  });

  it('never puts the client secret in the browser URL', () => {
    expect(url.searchParams.has('client_secret')).toBe(false);
  });
});

describe('TokenResponseSchema', () => {
  it('accepts a code exchange reply and drops unknown fields', () => {
    const result = TokenResponseSchema.safeParse({
      access_token: 'ya29.example',
      expires_in: 3599,
      refresh_token: '1//example',
      scope: 'https://www.googleapis.com/auth/calendar.readonly',
      token_type: 'Bearer',
      id_token: 'not-used',
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty('id_token');
      expect(result.data.refresh_token).toBe('1//example');
    }
  });

  it('accepts a refresh reply with no refresh token', () => {
    const result = TokenResponseSchema.safeParse({ access_token: 'ya29.example', expires_in: 3599 });

    expect(result.success).toBe(true);
  });

  it.each([
    ['a missing access token', { expires_in: 3599 }],
    ['an empty access token', { access_token: '', expires_in: 3599 }],
    ['a non-integer expiry', { access_token: 'ya29.example', expires_in: 'soon' }],
    ['a zero expiry', { access_token: 'ya29.example', expires_in: 0 }],
  ])('rejects %s', (_label, payload) => {
    expect(TokenResponseSchema.safeParse(payload).success).toBe(false);
  });
});
