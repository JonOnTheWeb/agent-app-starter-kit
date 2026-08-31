/**
 * .claude/hooks/protect-security-files.mjs
 *
 * PreToolUse hook for Claude Code. Asks the user for explicit confirmation before an
 * Edit, Write or MultiEdit touches one of the files that carry the security posture of
 * this application. Registered in `.claude/settings.json`.
 *
 * Why a hook rather than a paragraph in CLAUDE.md: CLAUDE.md is context, not
 * enforcement. An agent under pressure to make something work can talk itself past a
 * paragraph. It cannot talk itself past a permission prompt that a person has to answer.
 * The reasoning behind each protected file is in docs/security.md.
 *
 * THIS SCRIPT MUST NEVER
 * ----------------------
 * - Depend on anything outside Node itself, so it runs on Windows and macOS with no
 *   install step and no build.
 * - Block on an unexpected payload. If stdin cannot be parsed it prints nothing and
 *   exits 0, which means "no opinion", and Claude Code's normal permission rules apply.
 *
 * Claude Code runs it with the hook payload as JSON on stdin:
 *   { "hook_event_name": "PreToolUse", "tool_name": "Edit",
 *     "tool_input": { "file_path": "/abs/path", ... }, "cwd": "..." }
 * and reads a JSON decision from stdout.
 */

import { stdin, stdout } from 'node:process';

/**
 * Repository-relative paths with forward slashes. Matched on the path suffix, so a
 * checkout at any location and either separator style is recognised.
 */
const PROTECTED_FILES = [
  'src/main/window.ts',
  'src/main/net/guarded-fetch.ts',
  'src/main/security/csp.ts',
  'src/preload/index.ts',
  'tests/security-invariants.test.ts',
];

const GUARDED_TOOLS = new Set(['Edit', 'Write', 'MultiEdit']);

function readStdin() {
  return new Promise((resolve) => {
    let data = '';
    stdin.setEncoding('utf8');
    stdin.on('data', (chunk) => {
      data += chunk;
    });
    stdin.on('end', () => resolve(data));
    stdin.on('error', () => resolve(''));
  });
}

/** Windows paths arrive with backslashes; compare everything with forward slashes. */
function normalise(filePath) {
  return filePath.replace(/\\/g, '/');
}

function protectedFileFor(filePath) {
  const normalised = normalise(filePath);
  return PROTECTED_FILES.find(
    (candidate) => normalised === candidate || normalised.endsWith('/' + candidate),
  );
}

async function main() {
  let payload;
  try {
    payload = JSON.parse(await readStdin());
  } catch {
    return;
  }

  if (payload === null || typeof payload !== 'object') {
    return;
  }
  if (!GUARDED_TOOLS.has(payload.tool_name)) {
    return;
  }

  const filePath = payload.tool_input?.file_path;
  if (typeof filePath !== 'string') {
    return;
  }

  const match = protectedFileFor(filePath);
  if (match === undefined) {
    return;
  }

  const decision = {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'ask',
      permissionDecisionReason:
        `${match} is part of the security posture of this application. ` +
        'Read docs/security.md before changing it and confirm that this edit is deliberate. ' +
        'The security tests in tests/security-invariants.test.ts must stay green.',
    },
  };

  stdout.write(JSON.stringify(decision) + '\n');
}

await main();
