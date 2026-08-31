# Security model

This document explains why the security-relevant parts of this application are shaped the
way they are. Read it before changing `src/main/window.ts`, `src/main/net/guarded-fetch.ts`,
`src/main/security/csp.ts`, `src/preload/index.ts` or `tests/security-invariants.test.ts`.
A hook (described at the end) asks for confirmation before an agent edits any of them.

The short version: the renderer is untrusted, the main process is trusted but confined by
the manifest, and every rule that matters is enforced by code or by a test rather than by
a request in a document.

## Threat model

### What the app handles

- Credentials: an Anthropic API key, a Google OAuth client ID and client secret, and a
  Google refresh token that grants read access to the user's calendar for as long as it
  is valid.
- Personal data: the titles and times of the user's calendar events, and the summary of
  them that is sent to Claude.

### Where hostile input comes from

Two sources reach the renderer without the user doing anything unusual:

1. Calendar data. Anyone who can send the user an invitation controls the title of an
   event that this app renders. A crafted title is the classic route to script injection
   in a calendar client.
2. The LLM reply. The suggestions come from a model that has been shown the calendar
   data, and a model can be steered by its input. Its output is text from a third party
   and is treated as such.

Beyond that, the usual threats to a desktop application: a redirect from an allowed host
to a disallowed one, a link the app opens that turns out to be `file:` or a custom scheme,
a compromised dependency, and the developer's own mistakes.

### What is out of scope

An attacker with the user's operating system account can read anything `safeStorage` can
decrypt, because `safeStorage` is keyed to that account. Physical access, a compromised
operating system, and malicious code inside `node_modules` are not defended against here
beyond pinned versions and a committed lockfile.

## Invariant 1: the renderer is untrusted

Everything under `src/renderer` runs in a Chromium sandbox with no Node access and no
Electron access. It cannot read a file, open a socket, or see a secret. It renders what it
is given and asks the main process, over a fixed set of IPC methods, for anything else.

The consequence for anyone writing code: a feature that seems to need Node in the renderer
belongs in `src/main` with a narrow IPC method in front of it.
`tests/security-invariants.test.ts` fails if a renderer file imports `electron`, a `node:`
builtin or anything from `src/main`, or writes a credential-shaped value to `localStorage`
or `sessionStorage`. The renderer imports from `src/shared` only with `import type` (a
review convention, not a test), so no main-side runtime code ends up in its bundle.

## Invariant 2: the window settings

`src/main/window.ts` creates the one `BrowserWindow` with these literals in
`webPreferences`:

| Setting | Value | What it prevents |
|---|---|---|
| `contextIsolation` | `true` | The page sharing a JavaScript world with the preload. Without it, page code can reach `ipcRenderer` through the preload's scope. |
| `nodeIntegration` | `false` | `require('fs')` from page code. With it on, any script injection is a full compromise of the user's account. |
| `sandbox` | `true` | The renderer process holding operating system privileges. Chromium's sandbox limits a compromised renderer before Electron's own isolation comes into play. |
| `webSecurity` | `true` | The same-origin policy being switched off, which would let page code read local files over `file:`. |

They are literals, not values read from configuration, so no feature can weaken them by
editing config. The tests match on the exact text `contextIsolation: true` and so on.

The same file sets `allowRunningInsecureContent: false` and `webviewTag: false`, handles
`will-navigate` so the window cannot be navigated to another origin (a page that navigates
elsewhere would carry `window.app` with it), and installs a `setWindowOpenHandler` that
denies every new window and hands declared HTTPS links to the system browser instead.
`src/main/index.ts` also refuses `will-attach-webview` and denies every permission request
(camera, microphone, location, notifications); the renderer has no legitimate use for them.

## Invariant 3: the Content Security Policy

`src/main/security/csp.ts` attaches a Content Security Policy header to every response the
renderer receives, through `session.defaultSession.webRequest.onHeadersReceived`. The
policy is the second line of defence: if hostile markup does get into the page, the CSP
stops it loading a remote script, sending data to a server, or framing the app.

The production policy is `default-src 'self'`, `script-src 'self'`, `style-src 'self'`,
`font-src 'self'`, `connect-src 'self'`, `worker-src 'none'`, `object-src 'none'`,
`base-uri 'none'`, `form-action 'none'` and `frame-ancestors 'none'`, with
`img-src 'self' data:` for inline icons. There is no `unsafe-inline` and no `unsafe-eval`
anywhere, and the tests fail if either keyword appears in the file.

Two consequences for anyone writing UI code:

- No `style` props and no inline `<style>` elements. Use Tailwind classes. An inline style
  is blocked by `style-src 'self'` in production and fails silently.
- No inline event handler attributes in `src/renderer/index.html`. React attaches handlers
  through JavaScript, which is fine.

### The development nonce

Under `npm run dev`, Vite injects its hot-reload client and the styles it serves as inline
tags, and connects back over a WebSocket. To allow exactly those tags without
`unsafe-inline`, `electron.vite.config.ts` stamps them with the fixed nonce in
`src/shared/csp-nonce.ts`, and `csp.ts` adds that nonce to `script-src` and `style-src`
only when `app.isPackaged` is false. It also allows `ws://localhost:*` and
`ws://127.0.0.1:*` in `connect-src` and `blob:` workers for Vite's reconnect poller.

A fixed nonce would be equivalent to `unsafe-inline` in production, because anyone can
read it from the bundle. It is acceptable in development only because hot reload runs on
the developer's own machine against local files, and packaged builds emit plain files that
need no nonce and never include one. `csp.ts` must never add the nonce when packaged.

## Invariant 4: the manifest is an enforced boundary

`app.config.ts` declares everything the app may do. A manifest that is only read by
humans is documentation, and documentation does not stop a mistake, so four modules turn
it into a runtime boundary. Each throws a `CapabilityError` (defined in
`src/main/net/guarded-fetch.ts`) whose message names the manifest and the entry to add:
"Refused ... because it is not declared in app.config.ts" is the boundary doing its job.

### Network: `src/main/net/guarded-fetch.ts`

`guardedFetch` is the only function in the code base permitted to make an HTTP request.
It:

- refuses anything but `https:`;
- compares the URL's hostname, lowercased, against an exact `Set` built from
  `network.allowedHosts`. Exact, not suffix: a suffix check for `.googleapis.com` is
  satisfied by `evil-googleapis.com`, and a wildcard entry would authorise every future
  service on a domain rather than the one that was reviewed;
- makes the request with `redirect: 'manual'` and refuses any redirect whose target
  origin differs from the current URL's, so credentials in the request are never
  forwarded to another host (an integration that genuinely needs a cross-origin hop
  follows it explicitly). Same-origin redirects are revalidated against the allowlist
  and followed, up to three hops. The default `follow` behaviour would chase a 302 to
  any host without this module ever seeing it;
- applies a timeout and throws `RequestTimeoutError` when it fires, naming only the
  hostname and the timeout, never the full URL, because query strings routinely carry
  tokens. `src/main/ipc/handle.ts` maps it to a `network` error. A malformed URL is
  refused without being echoed, for the same reason.

The test scans every file under `src/main` except this one for the text `fetch(`,
`net.request(`, `axios.`, `got(` and `http.request(`, and fails if any appear. It reads
source text, so the token must not appear even in a comment.

### Filesystem: `src/main/storage/paths.ts`

`resolveWritablePath(base, subpath)` returns an absolute path only for a `(base, subpath)`
pair literally present in `filesystem.writablePaths`, and only under `userData`, `temp`
or `downloads`. It then checks the resolved path is still inside the base directory, as
defence in depth against a traversal segment that the manifest schema in
`src/main/config/schema.ts` should already have rejected. `src/main/secrets/store.ts`
and `src/main/storage/cache.ts` both write through it, and nothing else writes at all.

### External links: `src/main/security/external-links.ts`

`openExternalLink`, behind the `links:open` channel, opens a declared link through
`shell.openExternal`. Handing an unvalidated URL to the operating system is a documented
route to arbitrary command execution: a `file:` URL opens a local program, and a custom
scheme launches whatever is registered for it. So a URL is opened only if it is `https:`
and matches a prefix in `externalLinks`, exact on origin and then prefix on the full URL,
so a declared `https://example.com/` cannot match `https://example.com.evil.net/`, and the
manifest schema requires every prefix to include a path for the same reason.

The OAuth sign-in page has to open in the user's real browser, because Google refuses to
sign in inside an embedded window. `openOAuthAuthorisationUrl(providerId, url)` in the same
module opens it only if it is `https:` on the exact origin of, and prefixed by, that
provider's declared `authorisationUrl`. Only `src/main/integrations/google-calendar/oauth.ts`
calls it; `links:open` checks `externalLinks` alone, so the renderer cannot reach it.

### What the renderer sees of the manifest

`permissions:list` returns the whole manifest to the renderer so the permissions screen
(`src/renderer/screens/Permissions.tsx`) can show every entry with its `reason`. The
manifest contains the names of secrets, never their values, so this is safe.

## Invariant 5: IPC

The preload (`src/preload/index.ts`) exposes exactly one object, `window.app`, with one
named method per channel in `src/shared/channels.ts`, typed as `AppApi` in
`src/shared/ipc.ts`. It does not expose `ipcRenderer` and has no generic
`invoke(channel, payload)`. A passthrough would hand the renderer every channel the main
process ever registers, including ones added later by someone who assumed the renderer
could not reach them.

On the main side, `src/main/ipc/handle.ts` is the one way to register a handler, and it
does three things before a handler runs:

1. Trusted sender check. Only the app's own top-level frame may invoke a handler: the
   sender frame must have no parent, and its origin and pathname must match the app's own
   renderer URL (`rendererUrl()` in `src/main/renderer-url.ts`, the value `window.ts`
   loads). There are no iframes or webviews in this app, so any other sender is refused
   with a `capability` error.
2. Zod validation. The payload is parsed against the channel's schema from
   `src/shared/ipc.ts`. Channels that take no arguments validate against
   `EmptyInputSchema`, which is strict, so a stray payload fails rather than being ignored.
3. Error conversion. Anything the handler throws becomes the `IpcResult` failure shape
   `{ ok: false, error: { code, message } }` from `src/shared/result.ts`. Errors cross the
   boundary as data because Electron serialises a thrown error into a bare message with
   its type stripped, leaving the renderer unable to tell "not signed in" from "the network
   is down". Expected failures are `AppError` (`src/main/errors.ts`) with a code to act on.

Error messages are shown to the user verbatim. They must never contain a token, a key, a
request body, or a URL with a query string.

One further rule, visible in `src/main/ipc/suggestions.ts`: nothing the renderer sends is
forwarded to the LLM. The handler builds the prompt from the week summary it fetched itself;
a renderer that could choose what the model sees could also choose what it is told to do.

## Invariant 6: secrets

`src/main/secrets/store.ts` is the only module that reads or writes a credential. It:

- stores only keys declared in `capabilities.secrets`, refusing anything else with a
  `CapabilityError`;
- encrypts each value separately with `safeStorage.encryptString` (the Keychain on macOS,
  DPAPI on Windows) and writes the base64 ciphertexts as JSON under the `secrets`
  directory declared in the manifest, resolved to `userData/secrets/secrets.json` through
  `resolveWritablePath`. The file is JSON so a user can inspect and delete it, and every
  value in it is opaque;
- refuses to store anything if `safeStorage.isEncryptionAvailable()` is false, rather
  than falling back to plaintext. Writing plaintext "just this once" is how credentials
  end up in a backup, a sync folder, or a bug report;
- writes atomically (temporary file, then rename) with mode `0o600`, and serialises
  read-modify-write cycles so two concurrent saves cannot lose an entry;
- never logs a value and never includes one in an error message.

The renderer only ever learns whether a value is present. `setup:status` returns
`present: true` or `false` per declared secret, `setup:save-secret` takes a value and
returns nothing, and no channel returns a secret. `setup:clear-secret` deletes one and then
calls `clearAllCache` (`src/main/storage/cache.ts`), because cached data may derive from a
credential that no longer exists; if it was required, the setup wizard reappears. The
Google refresh token is obtained during the OAuth flow in
`src/main/integrations/google-calendar/oauth.ts`, stored, and used from there; the
renderer's `calendar:status` sees only `connected: true`.

Never `localStorage`, never a plain JSON config, never an environment variable committed
to the repository, never a log line.

## The desktop OAuth client secret is not confidential

The Google OAuth client for this app is a Desktop application client. Google issues it a
client secret and requires it on the token request, so the app asks the user to paste it
and stores it in the secret store. But a secret that ships inside a distributed binary is
extractable by anyone who installs the app. It is stored for tidiness, not because it
protects anything.

What secures the sign-in flow is PKCE, implemented in
`src/main/integrations/google-calendar/oauth.ts`: a random verifier generated per
sign-in, whose hash is sent with the authorisation request and whose value is sent with
the token request, so an authorisation code intercepted on the loopback redirect is
useless without the verifier, which never leaves the main process. A random `state`
value defends against a forged callback, and the loopback server binds to `127.0.0.1` on
an ephemeral port so the code is delivered only to the process that started the flow.

Do not write code or copy that treats the client secret as a credential worth protecting,
and do not weaken PKCE on the grounds that the secret is present.

## Widening the manifest properly

If a change needs a host, a secret, a writable path or a link that the manifest does not
declare, the runtime error says so and names the section to edit. The procedure:

1. Add the entry to `app.config.ts` with a `reason` written for the end user. It is shown
   verbatim on the permissions screen, so "Reads your calendar events so the app can
   summarise your week" is right and "calendar API" is not.
2. Commit that change on its own, with a message saying what capability was added and
   why, so a reviewer sees one small change in the manifest without reading the feature.
3. Implement the feature in a separate commit.

Never widen the manifest inside a feature commit, never add a wildcard host, and never add
a host you are not using yet. If a diff for a UI change touches `app.config.ts`, something
has gone wrong.

## What the security tests check

`tests/security-invariants.test.ts` runs in a few hundred milliseconds as part of
`npm run verify` (or on its own with `npm run test:security`). It reads source text and
parses the manifest rather than launching Electron. It checks that:

- `src/main/window.ts` contains the four settings with the required values, does not
  enable the remote module, and handles `will-navigate` and `setWindowOpenHandler`;
- no file under `src/renderer` imports `electron`, `node:` or `src/main`, or writes a
  credential-shaped value to browser storage;
- `src/preload/index.ts` uses `contextBridge.exposeInMainWorld`, does not expose
  `ipcRenderer`, and has no generic `invoke`;
- `src/main/security/csp.ts` sets the header, contains neither `'unsafe-inline'` nor
  `'unsafe-eval'`, and has a restrictive `default-src`;
- no file under `src/main` other than `guarded-fetch.ts` calls `fetch`, `net.request`,
  `axios`, `got` or `http.request`, and no file under `src` disables TLS verification;
- the manifest declares at least one host; every host is a bare lowercase hostname with a
  reason; every OAuth endpoint is HTTPS and also an allowed host; every redirect is
  `loopback`; no writable subpath contains `..`; every link prefix is HTTPS; and the
  manifest body is literals only (no `process.env`, no template literals, no spreads);
- `git ls-files` tracks no `.env`, `.pem`, `.p12`, `.pfx`, `.key` or `.keystore` file,
  and `.gitignore` covers `.env`, `dist`, `out` and `node_modules`.

The unit tests under `tests/unit/` cover the rest of the boundary in behaviour rather than
text: the manifest schema, the `guardedFetch` allowlist including the redirect cases, the
secret store round trip with `safeStorage` mocked, the writable path resolver, the external
link matcher, the IPC handler's validation and error conversion, and the PKCE helpers.

### When one fails

Fix the code, not the test. A failing invariant means a change has weakened the posture
described in this document, and the shortest route to green (loosening a regular
expression, adding an exclusion) is exactly the outcome the test exists to prevent. If you
believe an invariant is genuinely wrong for a feature the user has asked for, stop,
explain the trade-off to the user, and record the decision in the session log. Changing a
test is a human decision, made in its own commit, with this document updated to match.

## The PreToolUse hook

`CLAUDE.md` and this document are context, not enforcement. An agent reads them and can
still edit `window.ts` because that was the shortest route to making something work. So
`.claude/settings.json` registers `.claude/hooks/protect-security-files.mjs` as a
`PreToolUse` hook, run before every Edit, Write or MultiEdit. If the path ends with one of

- `src/main/window.ts`
- `src/main/net/guarded-fetch.ts`
- `src/main/security/csp.ts`
- `src/preload/index.ts`
- `tests/security-invariants.test.ts`

the hook returns a `permissionDecision` of `ask` with a reason pointing here, and Claude
Code prompts the user before the edit is applied. For every other file it prints nothing
and the normal permission rules apply. The script uses only Node built-ins, normalises path
separators and matches on the path suffix, so it works from any checkout on Windows or macOS.

The hook is a speed bump, not a wall: a user can approve the edit, and other tools do not
run it. The tests are what hold in CI. Both exist because a rule that is only written down
is a rule that will eventually be broken by accident.

## Reporting a vulnerability

See `SECURITY.md` at the repository root.
