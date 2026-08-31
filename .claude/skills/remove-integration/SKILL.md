---
name: remove-integration
description: Take the example Google Calendar and Anthropic integrations out of the kit, or remove any integration cleanly, leaving the shell, wizard, permissions screen and security rules intact.
---

# Remove an integration

Follow `docs/removing-an-integration.md`; this skill is the order of work and the checks.

## Before you start

1. Confirm with the user which integrations go: Anthropic only, or both. Removing Google
   Calendar also removes the Claude suggestions, which are built from the week summary.
2. If the user is replacing the examples with their own service, add that integration
   first (`.claude/skills/add-integration/SKILL.md`) while the example is still in the tree
   to copy from. Do not start removal until `npm run verify` passes with the new one.
3. `network.allowedHosts` must not end up empty; the security tests fail on an empty
   manifest. If nothing else is declared, stop and ask.

## Procedure

1. Manifest first, in its own commit: remove the hosts, secrets, OAuth provider, and
   external links that belong to the integration. Read the `integration` field on each
   host to find them. Leave `filesystem.writablePaths` alone: the kit itself uses
   `app-cache`. The tree may be red until the code commit lands if the integration's
   own tests read the manifest; that is expected.
2. Delete the integration directory under `src/main/integrations/`.
3. Delete its handler file under `src/main/ipc/` and its registration in
   `src/main/ipc/index.ts`.
4. Remove its channels from `src/shared/channels.ts`, its schemas, types and `AppApi`
   methods from `src/shared/ipc.ts`, and its methods from `src/preload/index.ts`. The
   preload is protected by the hook; confirm the prompt and say why.
5. Remove what the renderer used: screens, components, wizard steps, `lib/setup.ts`
   fields. Keep the `dashboard` route; replace the screen if it was the integration's.
6. Delete the integration's unit tests. The foundation tests use their own fixture
   manifest (`tests/unit/fixtures/manifest.ts`) and need no change.
7. Update the documentation. `docs/removing-an-integration.md` step 7 lists every spot,
   including `CLAUDE.md`, the other skills and this one.
8. Run the grep in the "Checking nothing is left" section of the doc. Fix every hit.
9. `npm run verify`. Then `npm run dev` and confirm: the wizard asks only for the secrets
   that remain, the Permissions screen matches the manifest, every screen still renders.

## Commit structure

- Commit 1: the manifest change, with a message saying which capability is withdrawn.
- Commit 2: code, tests and docs.
