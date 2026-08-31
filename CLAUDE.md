@AGENTS.md

# CLAUDE.md

Claude Code specifics only. Everything tool-neutral is in `AGENTS.md`, imported on the
first line. Both files load into context on every session, so keep them short.

## Skills

Read the matching skill before starting and follow it as a checklist. Each links to
`docs/` for the reasoning rather than repeating it. A new application starts with a brief
from `docs/BRIEF_TEMPLATE.md`, as `AGENTS.md` says.

| Skill | Read it when |
|---|---|
| `.claude/skills/add-integration/SKILL.md` | Connecting a third-party service: new hosts, secrets, OAuth, IPC methods |
| `.claude/skills/add-screen/SKILL.md` | Adding a route, a screen under `src/renderer/screens/`, or a sidebar entry |
| `.claude/skills/ship-release/SKILL.md` | Bumping the version, packaging, signing, tagging a release |
| `.claude/skills/remove-integration/SKILL.md` | Taking the example Google Calendar and Anthropic integrations out, or removing any integration |

## The PreToolUse hook

`.claude/settings.json` runs `.claude/hooks/protect-security-files.mjs` before every Edit,
Write or MultiEdit. When the target is `src/main/window.ts`, `src/main/net/guarded-fetch.ts`,
`src/main/security/csp.ts`, `src/preload/index.ts` or `tests/security-invariants.test.ts`,
it asks the user to confirm. Those files are the security posture. If a task seems to need
one changed, read `docs/security.md` first and say why when the prompt appears. Do not work
around the prompt by writing the file another way.
