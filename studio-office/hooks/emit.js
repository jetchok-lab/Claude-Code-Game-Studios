// Claude Code hook: writes one line of metadata per event to data/events.jsonl.
// It reads the hook payload from stdin and keeps names, paths and outcomes. It never keeps prompts,
// answers, file contents, command arguments or error output. The words with which Claude asks you
// something are kept apart (words.js) and only until you have answered. It prints nothing and
// always exits 0, so it cannot block or change what Claude Code does.
import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { forgetWords, keepWords } from './words.js';
import { bracketed, checkCommand, commandSummary, exitCode, safePath, safeText, slashCommand } from './sanitise.js';

const CHECKOUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// An agent in its own worktree runs that copy of this file. Its events belong in the main checkout.
const MAIN = CHECKOUT.replace(/[\\/]\.claude[\\/]worktrees[\\/][^\\/]+$/, '');
const DATA = process.env.STUDIO_OFFICE_DATA || path.join(existsSync(path.join(MAIN, 'studio-office')) ? MAIN : CHECKOUT, 'studio-office', 'data');
const MAX_INPUT = 64 * 1024 * 1024;
const MAIN_SESSION = 'you+claude';
const FILE_TOOLS = new Set(['Read', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const SHELLS = new Set(['Bash', 'PowerShell']);

/** Identifiers only: letters, digits and a few separators. */
const id = (value, max = 80) => (typeof value === 'string' && /^[\w:.+-]+$/.test(value) ? value.slice(0, max) : null);

/** Who did it, if the payload says so. See "Who did what" in OFFICE-SPEC.md. */
function whoOf(input, hook) {
  const agent = id(input.agent_type);
  if (agent) return { agent, attributed: true };
  // Claude Code says which subagent an event belongs to. Without one, it is the main session.
  // A notification is the exception: its payload has no agent fields at all.
  return hook === 'Notification' ? { agent: 'unknown', attributed: false } : { agent: MAIN_SESSION, attributed: true };
}

/** True for a command of this project. Any other name is not recorded. */
const isSkill = (name) => existsSync(path.join(CHECKOUT, '.claude', 'skills', name));

function toolFields(input) {
  const tool = id(input.tool_name);
  const args = input.tool_input ?? {};
  return {
    tool,
    filePath: FILE_TOOLS.has(tool) ? safePath(args.file_path ?? args.notebook_path, CHECKOUT, homedir()) : null,
    command: SHELLS.has(tool) ? commandSummary(args.command) : tool === 'Skill' ? slashCommand(`/${args.skill}`, isSkill) : null,
    toolUseId: id(input.tool_use_id),
    // Starting a subagent: its type and the short label of its task, never the prompt.
    ...(tool === 'Agent' || tool === 'Task' ? { target: id(args.subagent_type), task: safeText(args.description, 100) } : {}),
  };
}

/** Claude Code reports a call that never ran only here, as the text that Claude receives. */
function blockedBy(response) {
  const text = typeof response === 'string' ? response : Array.isArray(response) ? response.find((part) => part?.type === 'text')?.text : null;
  if (typeof text !== 'string') return null;
  if (/^PreToolUse:\S+ hook error: /.test(text)) return 'Blocked by a hook';
  if (/^Permission to use \S+ .*has been denied/s.test(text.slice(0, 20_000))) return 'Blocked by a permission rule';
  if (text.startsWith("The user doesn't want to proceed with this tool use")) return 'You declined it';
  return null;
}

/** Questions to you: what Claude asks, never the choices or your answer. */
const QUESTIONS = new Set(['AskUserQuestion', 'ExitPlanMode']);
function question(input) {
  if (input.tool_name === 'ExitPlanMode') return 'Claude wants you to approve its plan';
  const asked = Array.isArray(input.tool_input?.questions) ? input.tool_input.questions : [];
  const first = safeText(asked[0]?.question, 200);
  return first && asked.length > 1 ? `${first} (and ${asked.length - 1} more)` : first;
}

/** Whether a test or build command passed: only if the outcome of the whole line settles it. */
function checked(input, ok) {
  const found = SHELLS.has(input.tool_name) ? checkCommand(input.tool_input?.command) : null;
  if (!found) return {};
  const code = exitCode(input.error);
  const unsure = input.tool_input.run_in_background === true || input.is_interrupt === true || input.tool_response?.interrupted === true || (!ok && (code === null || code >= 126)); // 126 and more: it did not run, or was stopped
  return { check: found.check, checkResult: !unsure && found.sure.includes(ok) ? (ok ? 'pass' : 'fail') : null };
}

/** What to record for each event. Returns a list, because one batch can hold several blocked calls. */
const RECORD = {
  SessionStart: (input) => [{ message: 'Session started', source: id(input.source), folder: safePath(input.cwd, CHECKOUT, homedir()) }],
  SessionEnd: (input) => [{ message: 'Session ended', reason: id(input.reason) }],
  UserPromptSubmit(input) {
    // Claude Code hands a background agent's result to Claude as a prompt. Nobody typed that one.
    if (/^\s*<task-notification>/.test(input.prompt)) {
      // Only the run's id and its status word are kept, never what the agent said.
      const report = input.prompt.slice(0, 2000);
      const status = /<status>([a-z_]{1,20})<\/status>/.exec(report)?.[1] ?? null;
      const reportedRun = id(/<task-id>([\w-]{1,80})<\/task-id>/.exec(report)?.[1]);
      return [{ message: status === 'failed' ? 'A background agent failed' : 'A background agent reported back', source: 'agent', status, reportedRun }];
    }
    const command = slashCommand(input.prompt, isSkill);
    return [{ command, message: command ? `Started ${command}` : 'Prompt submitted' }];
  },
  PreToolUse: (input) => [toolFields(input)],
  PostToolUse(input) {
    const startedRun = id(input.tool_response?.agentId);
    const background = input.tool_response?.status === 'async_launched';
    return [{ ...toolFields(input), ...checked(input, true), ok: true, ...(startedRun && { startedRun }), ...(background && { background, message: 'Agent works in the background' }) }];
  },
  PostToolUseFailure(input) {
    const code = exitCode(input.error);
    return [{ ...toolFields(input), ...checked(input, false), ok: false, message: code === null ? 'The tool reported an error' : `Exit code ${code}`, interrupted: input.is_interrupt === true }];
  },
  PostToolBatch: (input) => (Array.isArray(input.tool_calls) ? input.tool_calls : []).flatMap((call) => {
    const why = blockedBy(call?.tool_response);
    return why ? [{ ...toolFields(call), hook: 'ToolBlocked', ok: false, message: why }] : [];
  }),
  PermissionRequest: (input) => [QUESTIONS.has(input.tool_name)
    ? { ...toolFields(input), message: 'Asked you a question', question: question(input) }
    : { ...toolFields(input), message: 'Permission requested' }],
  PermissionDenied: (input) => [{ ...toolFields(input), hook: 'ToolBlocked', ok: false, message: safeText(`Blocked by auto mode ${bracketed(input.reason)}`.trim()) }],
  SubagentStart: () => [{ message: 'Agent started' }],
  SubagentStop: () => [{ message: 'Agent stopped' }],
  Notification: (input) => [{ message: id(input.notification_type), notification: id(input.notification_type), notice: safeText(input.message, 160) }],
  StopFailure: (input) => [{ message: safeText(`Claude stopped: API error ${id(input.error) ?? ''}`) }],
  Interrupt: (input) => [{ message: 'Claude was interrupted', source: id(input.source), reason: id(input.reason) }],
  Stop: (input) => [{
    message: 'Claude finished responding',
    // Subagents still at work. Any other open one was cut off without a SubagentStop.
    openRuns: Array.isArray(input.background_tasks) ? input.background_tasks.filter((task) => task?.type === 'subagent').map((task) => id(task.id)).filter(Boolean) : null,
  }],
};

async function readStdin() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

try {
  const ts = new Date().toISOString(); // before reading, so it is as close to the event as possible
  const input = await readStdin();
  const hook = input?.hook_event_name;
  // Claude Code's own helpers, such as prompt suggestions, stop with an empty agent type.
  const helper = /^Subagent/.test(hook) && input.agent_type === '';
  if (Object.hasOwn(RECORD, hook ?? '') && !helper) {
    const session = id(input.session_id);
    if (session) forgetWords(DATA, session, hook, input.tool_name);
    const lines = RECORD[hook](input).map(({ question: asked, notice, ...fields }) => {
      const event = randomUUID();
      if (session && (asked || notice)) keepWords(DATA, { session, run: id(input.agent_id), event, question: asked, notice });
      return { event, fields };
    }).map(({ event, fields }) => JSON.stringify({
      id: event, ts, sessionId: id(input.session_id), hook, ...whoOf(input, hook),
      tool: null, filePath: null, command: null, ok: null, message: null,
      run: id(input.agent_id), ...fields,
    }));
    if (lines.length) {
      mkdirSync(DATA, { recursive: true });
      // One append per process: lines from sessions running side by side never mix.
      appendFileSync(path.join(DATA, 'events.jsonl'), `${lines.join('\n')}\n`, { mode: 0o600 });
    }
  }
} catch { /* recording must never disturb Claude Code */ }
process.exitCode = 0;
