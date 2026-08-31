# Adding an integration

This is the procedure for connecting a third-party service, described in terms of the two
integrations that ship with the template. Google Calendar
(`src/main/integrations/google-calendar/`) is the OAuth variant and the one to copy for
anything that signs a user in. Anthropic (`src/main/integrations/anthropic/`) is the
API-key variant and the one to copy for a service where the user pastes a key. The Claude
Code checklist for the same steps is `.claude/skills/add-integration/SKILL.md`.

The order matters: manifest first, then the integration module, then IPC, then the
renderer, then tests. Done in this order, the runtime boundary exists before the code that
needs it, and the manifest change is reviewable on its own.

## 1. Declare the capabilities, in their own commit

Everything the integration needs from the outside world goes into `app.config.ts` before
any code is written. For Google Calendar that is:

- `network.allowedHosts`: `oauth2.googleapis.com` (token exchange), `accounts.google.com`
  (the sign-in page) and `www.googleapis.com` (the Calendar API). One entry per host,
  each with a `reason` written for the end user and an `integration` name that groups
  them on the permissions screen. No wildcards; the schema and the tests both reject them.
- `secrets`: `google.oauthClientId` and `google.oauthClientSecret` with `required: true`,
  and `google.refreshToken` with `required: false` because it is obtained during sign-in
  rather than pasted. Each names its `setupDoc`, the `SETUP.md` the wizard links to.
- `oauth`: one provider, `google`, with the authorisation and token URLs (both of whose
  hosts must also be in `allowedHosts`), the read-only Calendar scope, and
  `redirect: 'loopback'`.
- `filesystem.writablePaths`: the `app-cache` directory under `userData` for the week summary
  (not `cache`, which the schema rejects because Chromium owns that name).
- `externalLinks`: `https://console.cloud.google.com/` so the wizard can open the console.

For Anthropic it is one host (`api.anthropic.com`), one required secret
(`anthropic.apiKey`) and one link (`https://console.anthropic.com/`).

Commit the manifest change alone, with a message saying what was added and why.
`npm run verify` checks the manifest against `src/main/config/schema.ts`; an OAuth
endpoint whose host is missing from the allowlist fails here rather than at the first
token exchange.

A secret with `required: true` is automatically a step in the setup wizard.
`src/main/ipc/setup.ts` builds the wizard's list from `capabilities.secrets`, and
`src/renderer/screens/SetupWizard.tsx` renders one step per required secret that is not
yet present, using the `label`, `reason` and `setupDoc` from the manifest. There is
nothing else to register.

## 2. Create the integration directory

One directory per service under `src/main/integrations/`. The Google Calendar one has:

| File | Role |
|---|---|
| `schemas.ts` | Zod schemas for every response body the service returns (`TokenResponseSchema`, `EventListSchema`). The API is a boundary; nothing from it is used until it has been parsed. |
| `client.ts` | The requests. `listPrimaryEvents` goes through `guardedFetch` from `src/main/net/guarded-fetch.ts`, attaches the access token, and parses the body with a schema. A non-2xx response becomes an `AppError` with code `auth` (the credential was rejected) or `upstream` (the service answered with an error). A transport failure (nothing reached, or a `RequestTimeoutError`) becomes `network` in `src/main/ipc/handle.ts`, so the client does not handle it. |
| `oauth.ts` | The installed-app flow: `generatePkcePair`, `buildAuthorisationUrl`, a one-shot HTTP server on an ephemeral `127.0.0.1` port for the redirect, the browser opened through `openOAuthAuthorisationUrl` (which checks the URL against the provider's declared `authorisationUrl`), the code exchanged at the token endpoint, and `getAccessToken` refreshing from the stored refresh token. The comment at the top explains why the client secret is not confidential. |
| `stats.ts` | Pure logic: `buildWeekSummary` turns a list of events into the `WeekSummary` (event count, booked hours, largest free block, meeting-free days). No I/O, so it is unit tested directly in `tests/unit/week-stats.test.ts`. |
| `index.ts` | The public surface other modules import: `isCalendarConnected`, `connectCalendar`, `disconnectCalendar`, `getWeekSummary`. Drives `oauth.ts` and `client.ts`, and reads and writes the cache. |
| `SETUP.md` | The console steps a person has to do: create the Google Cloud project, enable the Calendar API, configure the consent screen, create a Desktop client, add themselves as a test user. |

The Anthropic directory is smaller because there is no sign-in: `schemas.ts` (the
Messages API response, the error body, and the JSON the model is asked to produce),
`prompt.ts` (`SYSTEM_PROMPT` and `describeWeek`, which builds the user message from a
`WeekSummary`), `client.ts` (`generateSuggestions`: one `guardedFetch` call with the API
key from the secret store, the response parsed twice, first as a Messages API reply and
then the text content as JSON against the suggestions schema), and `SETUP.md` (how to
create a key in the Anthropic console).

Rules that apply to every file in the directory:

- Requests go through `guardedFetch`. Nothing else. Do not write `fetch(` anywhere under
  `src/main`, even in a comment, because `tests/security-invariants.test.ts` scans source
  text for it.
- Credentials come from `getSecret` in `src/main/secrets/store.ts`, go into the request,
  and go nowhere else. Not into a log, not into an error message, not into a return value.
- Every response body is parsed with Zod. A malformed reply, including a malformed LLM
  reply, is an `AppError('upstream', ...)`, which the renderer shows as a normal error
  state.
- Expected failures are thrown as `AppError` from `src/main/errors.ts` with the code that
  tells the renderer what to do: `not-configured` when a credential is missing, `auth`
  when the stored credential was rejected (the dashboard offers Connect again), `cancelled`
  when the user closed the browser without signing in.
- Anything written to disk goes through `readCache` and `writeCache` in
  `src/main/storage/cache.ts`, with a schema for reading it back. Data on disk is a
  boundary too.

## 3. Wire the IPC

Four files change, in this order, and the type checker complains until all four agree:

1. `src/shared/channels.ts`: add the channel name to `CHANNELS`, following the
   `domain:action` pattern (`calendar:week-summary`).
2. `src/shared/ipc.ts`: add a Zod schema for the request payload (or reuse
   `EmptyInputSchema` for a method with no arguments), a type or schema for the response,
   and a method on the `AppApi` interface.
3. A handler file under `src/main/ipc/`: a `register...Handlers` function that calls
   `handle(CHANNELS.x, Schema, async (input) => ...)` for each channel and imports the
   integration's public functions. `src/main/ipc/calendar.ts` and
   `src/main/ipc/suggestions.ts` are the examples. Add the function to
   `src/main/ipc/index.ts`.
4. `src/preload/index.ts`: one named method on the `api` object per channel. A named
   method, never a generic `invoke`. The `PreToolUse` hook asks for confirmation before
   this file is edited; that is expected for this step.

The handler layer validates the payload and converts thrown errors; the integration module
does not repeat either. `src/main/ipc/suggestions.ts` calls `getWeekSummary` itself and
passes the result to `generateSuggestions`, so no renderer-supplied text reaches the model.

## 4. Call it from the renderer

The renderer reaches the main process only through `window.app`, typed as `AppApi` and
declared for the renderer in `src/preload/index.d.ts`. `src/renderer/lib/api.ts` exposes
it as `api()` and provides `errorCopy`, which turns the failure half of an `IpcResult`
into a heading and a message. A screen handles `ok: false` as a state, not an exception,
rendered with `src/renderer/components/ErrorAlert.tsx` (heading by code, message verbatim,
Retry). `src/renderer/screens/Dashboard.tsx` goes further for the calendar: on `auth` it
offers Connect again and Disconnect, and on `not-configured` it shows the not-connected
empty state with Connect. Copy that shape, including the loading and empty states.

Renderer imports from `src/shared` are `import type` only (a convention checked in review),
never anything from `src/main`. No `style` props: the Content Security Policy blocks them.

## 5. Write the tests

- Pure logic gets a unit test under `tests/unit/`: the week statistics
  (`week-stats.test.ts`), the PKCE helpers (`google-oauth.test.ts`), the Anthropic reply
  parsing against a good reply and a broken one (`anthropic-client.test.ts`).
- Anything that touches `electron` is mocked with `vi.mock('electron', ...)` in the test
  file, as `tests/unit/secret-store.test.ts` does. Tests run in plain Node.
- The security tests need no additions. They already scan every new file under `src/main`
  and `src/renderer`.

## 6. Verify

`npm run verify` runs typecheck, lint, unit tests and security tests. Run it after the
manifest commit, after the integration module, and after the IPC wiring, not once at the
end. When it is green, run `npm run dev`, complete the wizard with real credentials, and
confirm the feature works end to end. A feature is not done until it has been used.

## Removing an integration

Delete the directory, its handler file and the line in `src/main/ipc/index.ts`, its
channels, its `AppApi` methods and its preload methods, and then, in a separate commit,
its manifest entries. The `integration` field on each host is what makes the orphaned
entries easy to find.
