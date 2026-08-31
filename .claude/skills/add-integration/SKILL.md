---
name: add-integration
description: Add a third-party service to the app, manifest first, by copying the shape of the Google Calendar or Anthropic integration.
---

# Add an integration

Use this when a task needs the app to talk to a service it does not talk to today: a new
API, a new sign-in, a new credential. The reasoning behind each step is in
`docs/adding-an-integration.md`; this file is the checklist.

Reference implementations:

- OAuth sign-in: `src/main/integrations/google-calendar/`
- API key: `src/main/integrations/anthropic/`

## 1. Read before writing

1. `app.config.ts`, to see what the app may do today.
2. Every file in the reference integration closest to the new service.
3. `src/main/ipc/calendar.ts` and `src/preload/index.ts`, to see how a method reaches the
   renderer.
4. `docs/security.md` if the service needs anything unusual (a non-HTTPS endpoint, a
   cross-origin redirect, a download to an arbitrary location). If so, stop and ask first.

## 2. Manifest first, in its own commit

1. Add every host the service uses to `network.allowedHosts` in `app.config.ts`: exact
   hostnames, one entry each, a `reason` written for the end user, and an `integration`
   name.
2. Add each credential to `secrets`: a stable `key` (never change it once shipped), a
   `label`, a `reason`, a `setupDoc` pointing at the `SETUP.md` you will write in step 3,
   and `required: true` if the user pastes it or `required: false` if the app obtains it
   (a refresh token).
3. For OAuth, add a provider to `oauth` with `authorisationUrl`, `tokenUrl`, minimal
   read-only `scopes` and `redirect: 'loopback'`. Both URL hosts must also be in
   `allowedHosts`.
4. Add a writable path only if the integration stores files. Add an `externalLinks` prefix
   only for a console the wizard should open.
5. `npm run verify`. The schema in `src/main/config/schema.ts` catches most mistakes here.
6. Commit the manifest change on its own, with a message saying what capability was added
   and why.

A required secret is automatically a wizard step: `src/renderer/screens/SetupWizard.tsx`
renders one per required secret not yet present, from its `label`, `reason` and `setupDoc`.

## 3. Create the integration directory

Under `src/main/integrations/<service>/`, copy the shape of the reference:

1. `schemas.ts`: a Zod schema for every response body, including error bodies. Nothing
   from the service is used unparsed.
2. `client.ts`: the requests, each through `guardedFetch` from
   `src/main/net/guarded-fetch.ts`, each parsed with a schema. A non-2xx status becomes an
   `AppError` (`src/main/errors.ts`) with code `auth` or `upstream`; transport failures
   become `network` in `src/main/ipc/handle.ts`, so the client does not handle them.
3. `oauth.ts` (OAuth only): copy `src/main/integrations/google-calendar/oauth.ts`. PKCE,
   a loopback server on an ephemeral `127.0.0.1` port, the browser opened through
   `openOAuthAuthorisationUrl`, the refresh token stored with `setSecret`. The client
   secret is not confidential; the comment at the top of that file explains why.
4. Pure logic in its own file (`stats.ts` in the reference) with no I/O, so it can be
   unit tested.
5. `index.ts`: the public functions other modules import. Reads credentials with
   `getSecret` and throws `AppError('not-configured', ...)` when one is missing.
6. `SETUP.md`: every console step a person has to do that you cannot: creating a project,
   enabling an API, configuring consent, generating a key, adding themselves as a test
   user. Numbered, with exact button and field names. Never invent realistic-looking values.

Rules: never write `fetch(` under `src/main`, even in a comment, because the security
test scans source text for it; never log or return a credential; never write to disk
except through `src/main/storage/cache.ts` or the secret store.

## 4. Wire the IPC

In this order:

1. `src/shared/channels.ts`: add `domain:action` channel names to `CHANNELS`.
2. `src/shared/ipc.ts`: a request schema (or `EmptyInputSchema`), a response type or
   schema, and a method on `AppApi`.
3. `src/main/ipc/<domain>.ts`: a `register...Handlers()` function calling `handle(...)`
   per channel. Register it in `src/main/ipc/index.ts`.
4. `src/preload/index.ts`: one named method per channel on `api`. The `PreToolUse` hook
   asks for confirmation; that is expected. Never add a generic `invoke`.

Nothing the renderer sends is forwarded to an LLM. Build prompts from data the main
process fetched itself, as `src/main/ipc/suggestions.ts` does.

## 5. Renderer

1. Call the method through `api()` from `src/renderer/lib/api.ts` and handle the
   `IpcResult` as state: loading, empty, `ok: false` with `ErrorAlert`, and success. The
   dashboard offers Connect again on `auth` and the not-connected state on
   `not-configured`; other screens show the error component with the code.
2. If the integration needs a new screen, follow `.claude/skills/add-screen/SKILL.md`.
3. `import type` only from `src/shared` (checked in review), nothing from `src/main`, no
   `style` props.

## 6. Tests

1. A unit test under `tests/unit/` for the pure logic and for the schemas: one captured
   good response, one deliberately broken one.
2. Mock `electron` with `vi.mock` if a test touches the secret store or the writable
   paths, as `tests/unit/secret-store.test.ts` does.

## 7. Verify and use it

1. `npm run verify` until green. Do not edit `tests/security-invariants.test.ts` to get there.
2. `npm run dev`, complete the wizard with real credentials, and use the feature end to end.
3. Report anything you could not do (console steps, credentials) in the session log
   rather than working around it.
