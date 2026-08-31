# Application brief

Copy this file to `BRIEF.md` at the repository root and fill it in before writing any
code. If you are an agent, this is your first act on a new build: turn the user's request
into the numbered requirements below, ask about anything you cannot decide, and then work
through the requirements in order. The structure mirrors the brief this template was built
from. Keep the headings; replace the guidance under each with content.

**Project:** (the name, and whether it is final or a placeholder to rename before publishing)
**Version:** v1
**Status:** Not started

---

## 1. Purpose

One paragraph: what the application does and for whom. Then the success criterion as a
single sentence that a person could check.

---

## 2. Target journey

Numbered steps from the user's first action to the outcome, as they would experience
them. Include the setup wizard steps for every credential the application needs.

1.

---

## 3. Non-goals

What this version deliberately does not do. The template's scope discipline stays here
(auto-update, plugin systems, multiple windows or a tray application, internationalisation,
state management libraries, databases and ORMs, telemetry), plus anything specific to this
application that would tempt scope creep.

-

---

## 4. Fixed technical decisions

Pre-filled from the template. Do not revisit these during the build.

| Area | Decision |
|---|---|
| Shell | Electron, packaged with electron-builder |
| Build | electron-vite |
| Language | TypeScript, `strict: true`, no `any` |
| UI | React 19, Tailwind 4, shadcn/ui components vendored under `src/renderer/components/ui` |
| Validation | Zod at every process and network boundary |
| Tests | Vitest |
| Package manager | npm, committed lockfile |
| Node | 22, pinned in `.nvmrc` and in `engines` in `package.json` |
| Security | Fixed window settings, Content Security Policy, capability manifest, secrets in `safeStorage`. See `docs/security.md` |

Add rows for decisions specific to this application (a particular API version, a data
format) if there are any.

---

## 5. Requirements

Number every requirement so that commits, tests and the session log can refer to it.
Keep the groups below; add requirements under each.

### 5.1 Capability manifest (REQ-1xx)

Each host, secret, OAuth provider, writable path and external link the application needs,
with the reason the user will see on the permissions screen. One requirement per manifest
change, because each is its own commit.

- **REQ-100**

### 5.2 Integrations (REQ-2xx)

One requirement per third-party service: what is read or written, which scopes, how the
user authenticates, and what its `SETUP.md` must cover. See
`docs/adding-an-integration.md`.

- **REQ-200**

### 5.3 User interface (REQ-3xx)

One requirement per screen or significant state. Every screen that loads data lists its
loading, empty and error states. Name the route.

- **REQ-300**

### 5.4 Tests (REQ-5xx)

Unit tests for pure logic, and anything beyond what `npm run verify` already enforces.

- **REQ-500**

### 5.5 Publishing (REQ-6xx)

Whether this build will be signed, for which platforms, and what the placeholders
(`appId`, `productName`, `repositoryUrl`, the icon) become. See `docs/publishing.md`.

- **REQ-600**

---

## 6. Definition of done

Checkboxes, each of which a person can verify. The template's own baseline is pre-filled.

- [ ] A fresh clone on a machine with only Node installed runs `npm install && npm run dev`
      and shows the setup wizard.
- [ ] Completing the wizard with real credentials produces a working application.
- [ ] `npm run verify` passes.
- [ ] `npm run package` produces an installer that launches on the host platform.
- [ ]

---

## 7. Agent instructions

1. Work in requirement order: manifest, then integrations, then user interface, then
   tests, then publishing. Do not start the UI before the integration it depends on
   exists, or the states will be retrofitted badly.
2. Run `npm run verify` after each numbered group and fix everything before moving on.
3. Add no dependencies without a one-line justification in the session log.
4. If a requirement is ambiguous or conflicts with another, stop and ask rather than
   guessing. Record the question in the session log.
5. A manifest change is its own commit with its own reason. Never widen `app.config.ts`
   as a side effect of another change.
6. Do not mark a requirement complete until it is verified. Partial work is recorded as
   partial, with a note on what remains.
7. Append to the session log at the end of every working session, in the format below.

---

## 8. Session log

Append entries. Do not edit or delete earlier ones.

```
### YYYY-MM-DD, session N
Requirements attempted:
Requirements completed:
Requirements partial (and what remains):
Decisions taken:
Dependencies added (and why):
Open questions for the owner:
```
