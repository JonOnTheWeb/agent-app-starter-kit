# Removing an integration

The Google Calendar and Anthropic integrations exist so that an agent has working code to
copy. Once you have your own integration, or if you want a plain shell, take them out.
This procedure has been run end to end on a copy of the kit; following it leaves
`npm run verify` and `npm run build` passing.

Three rules before you start:

1. **Add first, remove second.** Build your own integration by copying the example while
   it is still in the tree (`docs/adding-an-integration.md`). Patterns are easier to copy
   than to reconstruct from prose.
2. **Keep at least one allowed host.** `tests/security-invariants.test.ts` fails if
   `network.allowedHosts` is empty, on purpose. Your own integration's host satisfies
   this. (The foundation tests under `tests/unit` use their own fixture manifest in
   `tests/unit/fixtures/manifest.ts`, so they do not depend on what you declare.)
3. **Keep the `app-cache` writable path.** `src/main/ipc/setup.ts` clears the cache
   whenever a secret is cleared, and `src/main/storage/cache.ts` is part of the kit, not
   of an integration. Only its `reason` text is yours to change.

The Claude suggestions are built from the calendar week, so removing Google Calendar also
means removing Anthropic. Removing Anthropic alone keeps the calendar dashboard.

Two commits per integration: the manifest change on its own, then code, tests and docs.
The tree may be red between the two when the integration's own tests read the manifest
(Google Calendar's `google-oauth.test.ts` does; the Anthropic test does not). Run
`npm run verify` after the second commit. The `secrets` and `oauth` arrays in the manifest
stay, empty if nothing remains; the schema accepts that.

## Removing the Anthropic integration

1. `app.config.ts`: delete the `api.anthropic.com` entry from `network.allowedHosts`, the
   `anthropic.apiKey` entry from `secrets`, and the `https://console.anthropic.com/` entry
   from `externalLinks`. Commit.
2. Delete the directory `src/main/integrations/anthropic/`.
3. Delete `src/main/ipc/suggestions.ts`. In `src/main/ipc/index.ts` remove the import of
   `registerSuggestionHandlers` and its call.
4. `src/shared/channels.ts`: remove `suggestionsGenerate`.
   `src/shared/ipc.ts`: remove `SuggestionSchema`, `Suggestion`, `SuggestionsResultSchema`,
   `SuggestionsResult`, and the `generateSuggestions` method from `AppApi`.
   `src/preload/index.ts`: remove the `generateSuggestions` method. Claude Code's hook
   asks for confirmation before its Edit tool touches this file; say why.
5. `src/renderer/screens/Dashboard.tsx`: remove the `SuggestionsCard` component, the
   suggestions state, the `busy` flag that disabled Refresh and Disconnect during a
   request, the imports that become unused (`Sparkles`, `useState`, `SuggestionsResult`),
   and the header comment's mention of suggestions.
6. Tests: delete `tests/unit/anthropic-client.test.ts`.
7. Documentation: `README.md` (the box, Three ways to use it, the example prompt, Before
   you start, the running steps, the layout line for `integrations/`); `AGENTS.md` (the
   API-key sentence after the reference implementation, and the "Both are examples"
   sentence that follows it); `docs/adding-an-integration.md` (the Anthropic mentions in
   the introduction and steps 1, 2, 3 and 5); `docs/security.md` (the threat model names
   the Anthropic key and Claude; the IPC section names `suggestions.ts`);
   `.claude/skills/add-integration/SKILL.md` where it cites the Anthropic files;
   `.claude/skills/remove-integration/SKILL.md` and the skills table in `CLAUDE.md`, which
   name both examples (leave them for the Google step if that follows).
8. `npm run verify`, then `npm run dev`. The wizard no longer asks for an API key, the
   Permissions screen no longer lists it, and the dashboard has no suggestions card.

## Removing the Google Calendar integration

Remove Anthropic first.

1. `app.config.ts`: delete the `oauth2.googleapis.com`, `accounts.google.com` and
   `www.googleapis.com` hosts; the `google.oauthClientId`, `google.oauthClientSecret` and
   `google.refreshToken` secrets; the `google` provider in `oauth`; and the
   `https://console.cloud.google.com/` external link. Keep `app-cache`. Make sure at
   least one host remains. Commit.
2. Delete the directory `src/main/integrations/google-calendar/`.
3. Delete `src/main/ipc/calendar.ts`. In `src/main/ipc/index.ts` remove the import of
   `registerCalendarHandlers` and its call.
4. `src/shared/channels.ts`: remove `calendarStatus`, `calendarConnect`,
   `calendarDisconnect` and `calendarWeekSummary`.
   `src/shared/ipc.ts`: remove `WeekSummaryInputSchema`, `WeekSummaryInput` and the
   comment above them, `CalendarStatus`, `WeekEventSchema`, `WeekEvent`, `WeekDaySchema`, `WeekDay`,
   `FreeBlockSchema`, `FreeBlock`, `WeekSummarySchema`, `WeekSummary`, and the
   `getCalendarStatus`, `connectCalendar`, `disconnectCalendar` and `getWeekSummary`
   methods from `AppApi`.
   `src/preload/index.ts`: remove those four methods.
5. Renderer:
   - `src/renderer/lib/setup.ts`: remove the `connected` field from `Setup` and the
     comments that describe it.
   - `src/renderer/App.tsx`: `loadSetup` calls only `getSetupStatus` and no longer
     builds `connected`.
   - `src/renderer/screens/SetupWizard.tsx`: remove the `ConnectCalendar` import, the
     `connect: !setup.connected` entry in `planSteps`, and the render branch for the
     connect step (the `secret !== undefined` ternary becomes a plain guard, because
     `noUncheckedIndexedAccess` is on). Update the header comment.
   - Delete `src/renderer/components/ConnectCalendar.tsx`.
   - Replace `src/renderer/screens/Dashboard.tsx` wholesale with your own home screen
     (editing in place leaves dead imports: the week types, `ConnectCalendar`, the date
     formatters). Keep the `dashboard` route in `src/renderer/lib/router.tsx` so the app
     still opens on it; `src/renderer/screens/Example.tsx` is the minimal shape to start
     from.
   - `grep -rni "calendar" src/renderer` and fix every hit, comments included.
6. Tests: delete `tests/unit/google-oauth.test.ts` and `tests/unit/week-stats.test.ts`.
   Nothing else under `tests/` refers to Google.
7. Documentation: `README.md` (the box, Three ways to use it, the example prompt, Before
   you start, the running steps, the two Google troubleshooting entries, the layout line
   for `integrations/`); `AGENTS.md` (the reference-implementation paragraph: point it at
   your own integration); `docs/security.md` (the OAuth sections name
   `google-calendar/oauth.ts` and Google in several places, the allowlist example uses
   `googleapis.com`, and the reason example reads "Reads your calendar events"; edit
   each); `docs/adding-an-integration.md` (keep its structure and rules, replace the
   calendar file names and channel names with your integration's; if you have none yet,
   describe the shape generically); `docs/publishing.md` (the Google verification
   paragraph applies to any provider with sensitive scopes: generalise it rather than
   delete it); `.claude/skills/add-integration/SKILL.md` and
   `.claude/skills/add-screen/SKILL.md` (they cite the calendar files as the pattern;
   cite yours); `.claude/skills/remove-integration/SKILL.md` and the skills table in
   `CLAUDE.md` (they name both examples).
8. Run the grep below, fix every hit, and run it again. Then `npm run verify` and
   `npm run dev`. If no secrets remain in the manifest the wizard has nothing to ask and
   the app opens straight to the shell; the Permissions screen lists only your entries.

## Checking nothing is left

```
grep -rniE "calendar|anthropic|suggestion|googleapis|google\." --exclude-dir=node_modules --exclude-dir=out --exclude-dir=release --exclude-dir=.git --exclude=package-lock.json .
```

The only acceptable hits are in this file and in the interface comments at the top of
`app.config.ts`, which use the examples to explain the fields.
