// The words with which Claude asks you something: one small file each in data/asks/, outside the
// event log. They go as soon as the question is settled, and after a day at the latest.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const KEEP_MS = 24 * 60 * 60_000;
const folder = (data) => path.join(data, 'asks');
const SAFE = /^[\w:.+-]+$/;

/** Every stored file as { file, session, run, event }. Names are `<session>~<run or main>~<event>.json`. */
function stored(data) {
  let names;
  try { names = readdirSync(folder(data)); } catch { return []; }
  return names.filter((name) => name.endsWith('.json')).map((name) => {
    const [session, run, event] = name.slice(0, -5).split('~');
    return { file: path.join(folder(data), name), session, run, event };
  });
}
const remove = ({ file }) => rmSync(file, { force: true });
const isOld = ({ file }) => { try { return Date.now() - statSync(file).mtimeMs > KEEP_MS; } catch { return false; } };

export function keepWords(data, { session, run, event, question, notice }) {
  mkdirSync(folder(data), { recursive: true, mode: 0o700 });
  writeFileSync(path.join(folder(data), `${session}~${run ?? 'main'}~${event}.json`), JSON.stringify({ question, notice }), { mode: 0o600 });
}

/** Called by the recorder for each event, so that words also go when no office is running. */
export function forgetWords(data, session, hook, tool) {
  const ends = hook === 'SessionEnd';
  const settles = ['Stop', 'StopFailure', 'Interrupt', 'UserPromptSubmit'].includes(hook) || (/^PostToolUse/.test(hook) && ['AskUserQuestion', 'ExitPlanMode'].includes(tool));
  if (!ends && !settles && hook !== 'SessionStart') return;
  for (const item of stored(data)) {
    if (item.session === session ? ends || (settles && item.run === 'main') : hook === 'SessionStart' && isOld(item)) remove(item);
  }
}

/** { question, notice } of one event, or {}. */
export function readWords(data, { id, sessionId, run, hook }) {
  if (!['PermissionRequest', 'Notification'].includes(hook) || ![id, sessionId, run ?? 'main'].every((part) => SAFE.test(part))) return {};
  try {
    const { question, notice } = JSON.parse(readFileSync(path.join(folder(data), `${sessionId}~${run ?? 'main'}~${id}.json`), 'utf8'));
    return { ...(typeof question === 'string' && { question: question.slice(0, 220) }), ...(typeof notice === 'string' && { notice: notice.slice(0, 160) }) };
  } catch { return {}; }
}

/** Called by the office: removes words of every known event that no longer waits. */
export function dropWords(data, open, seen) {
  for (const item of stored(data)) if ((seen.has(item.event) && !open.has(item.event)) || isOld(item)) remove(item);
}
