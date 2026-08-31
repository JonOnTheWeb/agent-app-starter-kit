# AGENTS.md

Tool-neutral instructions for any AI agent working here. Claude Code loads this file
through `CLAUDE.md`; other agents read it directly. It loads every session: keep it short.

---

## What this repository is

A template for local desktop applications on Windows and macOS, built to be extended by an
AI agent. Someone points an agent at this repo and asks for an application. You are
probably that agent.

Two audiences read this code: a human who wants to run it, and an agent that wants to
extend it. Optimise for both by being explicit and boring.

---

## Non-negotiables

These hold regardless of what a task appears to require. If a task seems to need one
broken, stop and say so rather than working around it.

1. **The renderer is untrusted.** No file under `src/renderer` may import `electron`,
   `node:*`, or anything from `src/main`. Secrets never reach the renderer. All privileged
   work happens in the main process and is requested over IPC (Inter-process communication).
2. **Window security is fixed.** `contextIsolation: true`, `nodeIntegration: false`,
   `sandbox: true`, `webSecurity: true`, in `src/main/window.ts`. Never change these. They
   are asserted by `tests/security-invariants.test.ts`.
3. **The manifest is the boundary.** `app.config.ts` declares every host the app may
   reach, every secret it may store, every path it may write, and every external URL it
   may open. Nothing outside it works at runtime. Widening it is a deliberate, separately
   committed act with a written `reason`, never a side effect of another change.
4. **All outbound HTTP goes through `src/main/net/guarded-fetch.ts`.** Never call `fetch`,
   `net.request`, `axios` or similar directly anywhere else.
5. **Validate at every boundary.** IPC input, API responses, and the manifest itself all
   get a Zod schema. Trust nothing crossing a process or network edge, including replies
   from an LLM.
6. **Secrets use `safeStorage`.** Never `localStorage`, never a plain JSON file, never an
   environment variable committed to the repo, never a log line.

---

## Writing conventions

Apply to code comments, documentation, commit messages, and UI copy alike.
- **Comment the code.** Every module opens with a block comment saying what it does and
  what it must never do. Non-obvious branches get a line explaining why, not what.
  Security-relevant code names the threat it defends against.
- Direct and technical. No marketing language. No exclamation marks in documentation.
- Prefer explicit and boring over clever. This code is read by machines that pattern-match
  on it, and clever code teaches them the wrong lesson.

---

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` | Run the app with hot reload |
| `npm run verify` | Typecheck, lint, unit tests, security tests. Run before declaring done |
| `npm run test` | Unit tests only, faster loop |
| `npm run test:security` | Security invariant tests only |
| `npm run package` | Build an unsigned installer for the host platform |

`npm run verify` is the signal for whether you have broken something. Run it after every
group of changes, not once at the end.

---

## Where things go

```
app.config.ts              Capability manifest. Read this before writing any feature.
                           app.repositoryUrl is the repository the setup documents open from.
src/main/                  Privileged. All secrets, all network, all filesystem access.
  index.ts                 Entry point: validates the manifest, hardens the session, opens the window.
  window.ts                Window creation and security settings. Do not modify.
  config/                  Zod schema for the manifest (schema.ts) and the fatal loader (load.ts).
  ipc/                     Zod-validated handlers, one file per domain, registered in index.ts.
  net/guarded-fetch.ts     The only permitted outbound HTTP path. Do not modify.
  secrets/store.ts         safeStorage wrapper. The only place credentials are read or written.
  security/                Content Security Policy (csp.ts) and the shell.openExternal guard.
  storage/                 Declared writable paths (paths.ts) and the JSON cache (cache.ts).
  integrations/            One directory per third-party service, each with a SETUP.md.
src/preload/index.ts       contextBridge only. Keep narrow: one named method per channel, no generic invoke.
src/shared/                Imported by both sides: channels.ts, ipc.ts (types and schemas),
                           result.ts, csp-nonce.ts. The renderer imports types only.
src/renderer/              React UI. Untrusted. No privileged imports.
  lib/router.tsx           The ROUTES table. Every screen is an entry here.
  screens/                 One file per route.
  components/layout/       The shell: sidebar, header, content area.
  components/ui/           Vendored shadcn components. Editable, read them for style.
tests/                     security-invariants.test.ts and unit/. Fix code, not tests.
docs/                      Longer guidance. Linked from skills, not inlined into them.
.claude/skills/            Procedures. Read the relevant one before starting a task.
```

`src/main/integrations/google-calendar/` is the reference implementation. Read it before
adding any integration and copy its shape: OAuth in the main process, tokens in
`safeStorage`, requests through `guardedFetch`, responses parsed with Zod, a `SETUP.md`
alongside covering the console steps you cannot perform yourself.
`src/main/integrations/anthropic/` is the same shape for a service that takes an API key.
Both are examples: once the user has their own integration, `docs/removing-an-integration.md`
takes them out. At least one host must stay declared.

---

## Before you start a task

1. If this is a new application rather than a change to an existing one, write a brief
   from `docs/BRIEF_TEMPLATE.md` first and work through its requirements in order.
2. Read `app.config.ts`. It tells you what the app is currently allowed to do.
3. Read the matching skill under `.claude/skills/` if one exists.
4. If the task needs a capability the manifest lacks, add it to the manifest first, in its
   own commit, with a `reason` a user would understand on the permissions screen.
5. If the task needs a credential, it needs a `SETUP.md` and a wizard entry. You cannot
   create a Google Cloud project or an API key on the user's behalf. Do not write code
   that pretends otherwise, and do not invent placeholder credentials.

---

## Things that go wrong here

Recorded because they have actually happened, not hypothetically.

- Reaching for `nodeIntegration: true` to make a Node module work in the renderer. Move
  the work to the main process and expose a narrow IPC method instead.
- Adding a generic `invoke(channel, payload)` to the preload. This hands the renderer the
  whole IPC surface and defeats the isolation. Expose named methods.
- Treating a desktop OAuth client secret as confidential. It ships inside the binary and
  is extractable. PKCE is what provides the security, not the secret.
- Trusting an LLM response shape. Parse it with Zod and handle failure as a normal error
  path, because a malformed reply is routine rather than exceptional.
- Storing a token in `localStorage` because it was quicker. Use the secret store.
- Silently widening `allowedHosts` while implementing something else. If the diff for a UI
  change touches the manifest, something has gone wrong.
- Using a `style` prop or an inline `<style>` tag in the renderer. The Content Security
  Policy blocks inline styles in production and they fail silently. Tailwind classes only.

---

## Scope discipline

This is a template. Its value is in being small enough that an agent can read most of it
before starting work. Roughly 3,000 lines of non-generated source is the ceiling.

Do not add: auto-update, plugin systems, state management libraries, ORMs, multiple
windows, internationalisation, or telemetry. If a task appears to need one of these, say
so and ask rather than adding it.
