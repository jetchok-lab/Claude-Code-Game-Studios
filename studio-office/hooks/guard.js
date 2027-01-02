// Claude Code hook (PreToolUse): stops publishing, switching safeguards off, and writing text of
// the private game into this public repository. Applies to the main session and to every agent.
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { refusal, refusedTool } from '../privacy/command.js';
import { privateText, publicRuns } from '../privacy/private-text.js';
import { checkCopied, checkText } from '../privacy/rules.js';
import { findProject } from '../status/project-path.js';

const OFFICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPOSITORY = realpathSync(path.dirname(OFFICE));

/** The real place of a file that may not exist yet. */
function place(file) {
  const rest = [];
  for (let folder = file; ; folder = path.dirname(folder)) {
    try { return path.join(realpathSync(folder), ...rest); } catch { rest.unshift(path.basename(folder)); }
    if (folder === path.dirname(folder)) return file;
  }
}

async function check({ tool_name: tool, tool_input: input = {}, cwd = process.cwd() }) {
  if (['Bash', 'PowerShell'].includes(tool)) return refusal(String(input.command ?? ''));
  if (tool.startsWith('mcp__')) return refusedTool(tool);
  const file = place(path.resolve(cwd, String(input.file_path ?? input.notebook_path ?? '')));
  if (/[\\/]\.git[\\/]/.test(file)) return 'Files inside .git hold the privacy safeguards. Only the user may change them.';
  if (!file.startsWith(REPOSITORY + path.sep)) return null;
  const text = [input.content, input.new_string, input.new_source, ...(input.edits ?? []).map((edit) => edit.new_string)].filter((item) => typeof item === 'string').join('\n');
  // Ignored files stay on this computer. Everything else here can become public.
  if (!text || spawnSync('git', ['check-ignore', '-q', file], { cwd: REPOSITORY }).status === 0) return null;
  const { root } = await findProject(OFFICE);
  const found = [...checkText(text).filter((item) => item.rule === 'secret'), ...checkCopied(text, privateText(root, path.join(OFFICE, 'data')), () => publicRuns(REPOSITORY, 'HEAD'))];
  return found.length ? `${found[0].reason} This repository is public. ${found[0].rule === 'secret' ? 'Never store keys or passwords in it.' : 'Write it in the game\'s own folder instead.'}` : null;
}

let input = '';
try {
  for await (const chunk of process.stdin) input += chunk;
  const reason = await check(JSON.parse(input));
  if (reason) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Privacy policy: ${reason} Stop this operation and report it to the user. Do not look for another way.` } }));
} catch (error) {
  // A broken check must not stop ordinary work. What could publish something is refused.
  if (/push|\bgh\b|no-verify|hooks/i.test(input)) console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `Privacy policy: the check failed (${error.code ?? error.name}), so this is refused. Tell the user.` } }));
}
