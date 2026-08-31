---
name: add-screen
description: Add a route and a screen under src/renderer/screens with its sidebar entry and loading, empty and error states.
---

# Add a screen

Use this for any new page in the app. Routing is a small table in one file, not a
library, and the shell renders whatever the table lists.

Reference: `src/renderer/screens/Example.tsx` is the minimal screen and
`src/renderer/screens/Dashboard.tsx` is the one with data, states and IPC.

## 1. Read before writing

1. `src/renderer/lib/router.tsx`: the `Route` union, the `RouteDefinition` shape, the
   `ROUTES` table, and the `useRoute` hook.
2. `src/renderer/components/layout/Shell.tsx`: sidebar, header, content area. The sidebar
   is drawn from `ROUTES`.
3. `src/renderer/screens/Dashboard.tsx`: loading, empty and error states, and how a
   result from `api()` becomes state.
4. `src/renderer/components/ui/`: the vendored shadcn components. Use these before
   writing new ones, and read one before styling anything.

## 2. Create the screen

1. Add `src/renderer/screens/<Name>.tsx` with a default-exported React component and the
   usual module comment (path, what it does, what it must never do).
2. Compose it from `src/renderer/components/ui/` (`card.tsx`, `button.tsx`, `alert.tsx`,
   `skeleton.tsx`, `badge.tsx`, `separator.tsx` and the rest) with Tailwind classes. `cn`
   from `src/renderer/lib/utils.ts` merges class names.
3. No `style` props and no inline `<style>`: the Content Security Policy blocks inline
   styles in production and they fail silently. Tailwind classes only.
4. Dark and light mode come from the tokens in `src/renderer/globals.css`. Use the
   semantic classes (`bg-background`, `text-muted-foreground`) rather than fixed colours.

## 3. Add the route

1. In `src/renderer/lib/router.tsx`, add the new id to the `Route` union and an entry to
   `ROUTES` with `id`, `title`, an `icon` from `lucide-react`, and the `component`. The
   sidebar in `Shell.tsx` reads the same table, so the entry appears without more changes.
2. Navigate from elsewhere with `useRoute().navigate('<id>')`.
3. One route per screen. Do not add a routing library.

## 4. If the screen needs data from the main process

Every new method crosses the IPC boundary and needs all four files, in this order:

1. `src/shared/channels.ts`: the channel name.
2. `src/shared/ipc.ts`: request schema, response type, and the `AppApi` method.
3. A handler in `src/main/ipc/<domain>.ts`, registered in `src/main/ipc/index.ts`,
   calling into `src/main/integrations/`.
4. `src/preload/index.ts`: a named method. The `PreToolUse` hook asks for confirmation.
   Never a generic `invoke`.

Then call it through `api()` from `src/renderer/lib/api.ts`. If the data comes from a
service the app does not yet talk to, that is an integration: follow
`.claude/skills/add-integration/SKILL.md` first.

## 5. States to include

Every screen that loads data has all four, and a reviewer will look for them:

1. Loading: `skeleton.tsx` placeholders in the layout the data will take, not a spinner
   in an empty page.
2. Empty: what the user sees when the request succeeded and there is nothing to show, and
   what to do next.
3. Error: the `ok: false` branch of the `IpcResult`, rendered with
   `src/renderer/components/ErrorAlert.tsx` (heading by code, message verbatim, Retry).
   The dashboard adds Connect again on `auth` and the not-connected state on
   `not-configured`; other screens show the error component with the code. Never a blank
   screen and never a raw stack.
4. Loaded.

## 6. Verify

1. `npm run verify`. The renderer isolation test fails if the screen imports `electron`,
   `node:` or `src/main`. Imports from `src/shared` must be `import type`, a convention
   checked in review rather than by a test.
2. `npm run dev` and look at every state, including error, by disconnecting the calendar.
