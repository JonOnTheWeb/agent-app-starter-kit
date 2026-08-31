/**
 * src/main/integrations/google-calendar/oauth.ts
 *
 * Google sign-in for a desktop application: the OAuth 2.0 installed-app flow with PKCE
 * and a loopback redirect. The system browser is sent to Google's authorisation page,
 * Google redirects back to a one-off HTTP server on 127.0.0.1, and the code it carries
 * is exchanged for tokens here in the main process.
 *
 * The client secret is not confidential: it ships inside the binary and anyone with the
 * installer can extract it. Google requires it on the token request, so it is sent, but
 * PKCE is what secures the flow. The verifier never leaves this process, so a code
 * intercepted on the loopback redirect is useless without it, and the random `state`
 * value defends against a forged callback reaching the server.
 *
 * THIS MODULE MUST NEVER
 * ----------------------
 * - Log a token, an authorisation code, or a URL with a query string.
 * - Hand a token to the renderer. The access token goes to `client.ts` and nowhere else.
 * - Write the access token to disk. Only the refresh token is persisted, and only through
 *   the secret store: with it and the extractable client credentials anyone can mint
 *   access tokens, so it must never be written anywhere else.
 * - Bind the loopback server to anything other than 127.0.0.1.
 */

import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';

import capabilities, { type OAuthProvider } from '../../../../app.config';
import { AppError } from '../../errors';
import { guardedFetch } from '../../net/guarded-fetch';
import { deleteSecret, getSecret, setSecret } from '../../secrets/store';
import { openOAuthAuthorisationUrl } from '../../security/external-links';
import { TokenErrorSchema, TokenResponseSchema, type TokenResponse } from './schemas';

const PROVIDER_ID = 'google';
export const CLIENT_ID_KEY = 'google.oauthClientId';
export const CLIENT_SECRET_KEY = 'google.oauthClientSecret';
export const REFRESH_TOKEN_KEY = 'google.refreshToken';

const LOOPBACK_HOST = '127.0.0.1';
const FLOW_TIMEOUT_MS = 5 * 60_000;
/** Refresh this long before expiry so a token cannot die in the middle of a request. */
const REFRESH_MARGIN_MS = 60_000;

export interface PkcePair {
  verifier: string;
  challenge: string;
}

export function generatePkcePair(): PkcePair {
  // 32 random bytes is 43 base64url characters, within the 43 to 128 that PKCE requires.
  const verifier = randomBytes(32).toString('base64url');
  return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') };
}

export function generateState(): string {
  return randomBytes(16).toString('base64url');
}

export interface AuthorisationUrlParams {
  provider: OAuthProvider;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
}

export function buildAuthorisationUrl(params: AuthorisationUrlParams): string {
  const url = new URL(params.provider.authorisationUrl);
  url.search = new URLSearchParams({
    client_id: params.clientId,
    redirect_uri: params.redirectUri,
    response_type: 'code',
    scope: params.provider.scopes.join(' '),
    state: params.state,
    code_challenge: params.codeChallenge,
    code_challenge_method: 'S256',
    // Both are needed for Google to issue a refresh token on every sign-in, not only the first.
    access_type: 'offline',
    prompt: 'consent',
  }).toString();
  return url.toString();
}

function provider(): OAuthProvider {
  const found = capabilities.oauth.find((entry) => entry.id === PROVIDER_ID);
  if (found === undefined) {
    throw new AppError('capability', `OAuth provider "${PROVIDER_ID}" is not declared in app.config.ts.`);
  }
  return found;
}

async function clientCredentials(): Promise<{ clientId: string; clientSecret: string }> {
  const [clientId, clientSecret] = await Promise.all([getSecret(CLIENT_ID_KEY), getSecret(CLIENT_SECRET_KEY)]);
  if (clientId === null || clientSecret === null) {
    throw new AppError('not-configured', 'The Google OAuth client ID or client secret is missing. Clear the other on the Permissions screen; the setup wizard reappears and asks for both.');
  }
  return { clientId, clientSecret };
}

type TokenGrant =
  | { grant_type: 'authorization_code'; code: string; redirect_uri: string; code_verifier: string }
  | { grant_type: 'refresh_token'; refresh_token: string };

async function requestToken(grant: TokenGrant): Promise<TokenResponse> {
  const { clientId, clientSecret } = await clientCredentials();
  const body = new URLSearchParams({ ...grant, client_id: clientId, client_secret: clientSecret });
  const response = await guardedFetch(provider().tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: body.toString(),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = TokenErrorSchema.safeParse(payload);
    if (failure.success && failure.data.error === 'invalid_grant') {
      if (grant.grant_type === 'refresh_token') {
        // The refresh token was revoked or has expired. Forget it so the app asks the user
        // to connect again instead of failing on every launch.
        await deleteSecret(REFRESH_TOKEN_KEY);
        forgetAccessToken();
        throw new AppError('auth', 'Google sign-in has expired. Connect your calendar again.');
      }
      throw new AppError('auth', 'Google rejected the sign-in. Try connecting again.');
    }
    // The status code is safe to show. The body is not: it can echo the request.
    throw new AppError('upstream', `Google's token endpoint returned HTTP ${response.status}.`);
  }
  const parsed = TokenResponseSchema.safeParse(payload);
  if (!parsed.success) {
    throw new AppError('upstream', 'Google returned a token response in an unexpected shape.');
  }
  return parsed.data;
}

let accessToken: { value: string; expiresAt: number } | null = null;
let pendingRefresh: Promise<string> | null = null;

function remember(token: TokenResponse): string {
  accessToken = { value: token.access_token, expiresAt: Date.now() + token.expires_in * 1000 };
  return accessToken.value;
}

export function forgetAccessToken(): void {
  accessToken = null;
}

async function refreshAccessToken(): Promise<string> {
  const refreshToken = await getSecret(REFRESH_TOKEN_KEY);
  if (refreshToken === null) {
    throw new AppError('not-configured', 'Connect your Google Calendar first.');
  }
  return remember(await requestToken({ grant_type: 'refresh_token', refresh_token: refreshToken }));
}

export async function getAccessToken(): Promise<string> {
  if (accessToken !== null && Date.now() < accessToken.expiresAt - REFRESH_MARGIN_MS) {
    return accessToken.value;
  }
  // Several requests can notice expiry at the same moment. Share one refresh between them.
  if (pendingRefresh === null) {
    pendingRefresh = refreshAccessToken().finally(() => {
      pendingRefresh = null;
    });
  }
  return pendingRefresh;
}

const CLOSE_TAB = 'You can close this tab and return to the app.';
const MISMATCH =
  'This response does not belong to the current sign-in. Return to the app and try again.';

/** The page the browser shows after the redirect. Self-contained: no scripts, no remote resources. */
function callbackPage(heading: string, body: string): string {
  return (
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${heading}</title></head>` +
    `<body><h1>${heading}</h1><p>${body}</p></body></html>`
  );
}

function sendPage(response: ServerResponse, status: number, html: string, done?: () => void): void {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close',
  });
  response.end(html, done);
}

function awaitAuthorisationCode(server: Server, expectedState: string): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new AppError('cancelled', 'Google sign-in timed out. Try connecting again.'));
    }, FLOW_TIMEOUT_MS);
    // Closing the server settles the promise however the flow ended, so no timer outlives it.
    server.once('close', () => {
      clearTimeout(timer);
      reject(new AppError('cancelled', 'Google sign-in was abandoned.'));
    });
    server.on('request', (request, response) => {
      const url = new URL(request.url ?? '/', `http://${LOOPBACK_HOST}`);
      // Browsers also ask for /favicon.ico. Only the redirect path matters.
      if (url.pathname !== '/') {
        sendPage(response, 404, callbackPage('Not found', ''));
        return;
      }
      // Threat: a forged request to this port from another page or process. Only Google's
      // redirect carries the state minted for this flow, so anything else is refused.
      if (url.searchParams.get('state') !== expectedState) {
        sendPage(response, 400, callbackPage('Sign-in mismatch', MISMATCH));
        return;
      }
      clearTimeout(timer);
      const code = url.searchParams.get('code');
      if (url.searchParams.has('error') || code === null) {
        sendPage(response, 200, callbackPage('Sign-in not completed', CLOSE_TAB), () => {
          reject(new AppError('cancelled', 'Google sign-in was not completed.'));
        });
        return;
      }
      // Settle once the page has been flushed, so closing the server cannot cut it off.
      sendPage(response, 200, callbackPage('Sign-in complete', CLOSE_TAB), () => resolve(code));
    });
  });
}

let activeFlow: Promise<void> | null = null;

async function signIn(): Promise<void> {
  const { clientId } = await clientCredentials();
  const { verifier, challenge } = generatePkcePair();
  const state = generateState();
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    // Port 0 takes a free ephemeral port. Google's desktop-app clients accept any loopback port.
    server.listen(0, LOOPBACK_HOST, resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    throw new AppError('unexpected', 'The sign-in server did not bind to a TCP port.');
  }
  const redirectUri = `http://${LOOPBACK_HOST}:${address.port}/`;
  let code: string;
  try {
    const authorisationUrl = buildAuthorisationUrl({
      provider: provider(), clientId, redirectUri, state, codeChallenge: challenge,
    });
    // The listener is attached before the browser opens, and both promises are awaited
    // together so a failure to open the browser does not leave the callback unobserved.
    [code] = await Promise.all([
      awaitAuthorisationCode(server, state),
      openOAuthAuthorisationUrl(PROVIDER_ID, authorisationUrl),
    ]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
  const token = await requestToken({
    grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier,
  });
  if (token.refresh_token === undefined) {
    throw new AppError(
      'upstream',
      'Google did not return a refresh token. Remove this app from your Google account permissions and connect again.',
    );
  }
  await setSecret(REFRESH_TOKEN_KEY, token.refresh_token);
  remember(token);
}

/**
 * Only one flow runs at a time: a second call while the browser is open joins the flow
 * in progress rather than opening another tab and a second server.
 */
export function runSignInFlow(): Promise<void> {
  if (activeFlow === null) {
    activeFlow = signIn().finally(() => {
      activeFlow = null;
    });
  }
  return activeFlow;
}
