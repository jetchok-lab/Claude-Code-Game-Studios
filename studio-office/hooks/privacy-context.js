// Claude Code hook (SessionStart, SubagentStart): gives the privacy rules to whoever starts. Agents
// that do not read CLAUDE.md get them here too, and so does a session in the game's own folder.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardState } from '../privacy/installed.js';

const office = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try {
  let input = '';
  for await (const chunk of process.stdin) input += chunk;
  const { hook_event_name: hook } = JSON.parse(input);
  const policy = readFileSync(path.join(office, 'PRIVACY-POLICY.md'), 'utf8').trim();
  const state = hook === 'SessionStart' ? guardState(office) : 'installed';
  const missing = state === 'installed' ? undefined : `The Git privacy check is ${state} on this computer. In your own Terminal, in studio-office, run: npm run protect`;
  console.log(JSON.stringify({
    systemMessage: missing,
    hookSpecificOutput: { hookEventName: hook, additionalContext: `The public repository is ${path.dirname(office)}.\n\n${policy}${missing ? `\n\n${missing}` : ''}` },
  }));
} catch { /* the policy is also imported by CLAUDE.md */ }
