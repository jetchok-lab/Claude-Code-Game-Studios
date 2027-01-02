// What must not enter the public repository. Pure: text in, findings out. A finding never
// repeats what it found, only the rule and the line.
import { runs, words } from './private-text.js';

const PROHIBITED = [
  [/(^|\/)studio-office\/data\/(?!(\.gitignore|raw-sample\.jsonl)$)/, 'recorded activity of the office'],
  [/(^|\/)(events\.jsonl|team-status\.json|\.recorder\.lock)(\.\w+)?$/, 'recorded activity of the office'],
  [/(^|\/)data\/(asks|sessions)\//, 'recorded activity of the office'],
  [/(^|\/)(project\.local\.(json|yaml)|settings\.local\.json|CLAUDE\.local\.md)$/, 'settings of this computer'],
  [/(^|\/)\.claude\/(agent-memory|worktrees)\//, 'what agents noted while working'],
  [/(^|\/)production\/(session-state|session-logs)\/(?!\.gitkeep$)/, 'session notes and logs'],
  [/(^|\/)production\/qa\/evidence\/(?!\.gitkeep$)/, 'evidence pictures of the game'],
  [/(^|\/)\.env(\.(?!example$|sample$)[\w.]+)?$/, 'environment variables'],
  [/\.(pem|key|p12|pfx|jks|keystore)$|(^|\/)(id_(rsa|dsa|ecdsa|ed25519)|credentials\.json|secrets\.json|\.netrc|\.npmrc|export_presets\.cfg)$/i, 'keys or credentials'],
  [/\.log$/, 'a log file'],
];

const SECRETS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'a private key'],
  [/\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}|glpat-[\w-]{20,})/, 'a Git access token'],
  [/\bsk-[A-Za-z0-9_-]{20,}/, 'an API key'],
  [/\b(AKIA|ASIA)[A-Z0-9]{16}\b/, 'an AWS key'],
  [/\bAIza[\w-]{35}/, 'a Google API key'],
  [/\b(xox[abeprs]-[\w-]{10,}|hooks\.slack\.com\/services\/\w+\/\w+)/, 'a Slack token'],
  [/\b(npm_[A-Za-z0-9]{30,}|[sr]k_live_[A-Za-z0-9]{16,})/, 'an access token'],
  [/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]{10,}/, 'a sign-in token'],
  [/\b[a-z][a-z+.-]*:\/\/[^\s/:@"'<>$]+:(?!\/\/)[^\s/@"'<>${}]{6,}@/i, 'a password in an address'],
];
const ASSIGNED = /(password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)\w*["']?\s*[:=]\s*["']([^"'\s]{12,})["']/gi;
const looksRandom = (value) => /\d/.test(value) && /[a-z]/i.test(value) && new Set(value).size >= 9 && !/[${}<>()]|example|placeholder|your|xxx/i.test(value);

const HOME = /(?:\/Users\/|\/home\/|\b[A-Za-z]:[\\/]+Users[\\/]+)([A-Za-z0-9][\w.-]*)/g;
const NOBODY = new Set(['user', 'users', 'username', 'you', 'me', 'name', 'yourname', 'your-name', 'runner', 'shared', 'public', 'default', 'dev', 'example', 'someone', 'root', 'x']);

const RECORDED = [
  /"session_?[iI]d"\s*:\s*"[0-9a-f]{8}-[0-9a-f]{4}-/,
  /"transcript_path"\s*:\s*"[/~A-Za-z]/,
  /"eventsPerMinute"\s*:\s*(\d|null)/,
];
const MEDIA = /\.(png|jpe?g|gif|webp|bmp|tiff?|heic|psd|aseprite|mp4|mov|webm|mp3|wav|ogg|flac|pdf|docx?|xlsx?|pptx?|zip|7z|rar|gz|tar|glb|fbx|blend)$/i;

/** Reasons why this path must never be in the repository. */
export const checkPath = (file) => PROHIBITED.filter(([pattern]) => pattern.test(file)).slice(0, 1).map(([, what]) => ({ rule: 'private file', reason: `This kind of file holds ${what}. It belongs on this computer only.` }));
export const isMedia = (file) => MEDIA.test(file);

/** Secrets, local paths and recorded activity in a text. */
export function checkText(text) {
  const findings = [];
  const add = (rule, reason, line) => { if (!findings.some((item) => item.reason === reason)) findings.push({ rule, reason, line }); };
  text.split('\n').forEach((line, i) => {
    for (const [pattern, what] of SECRETS) if (pattern.test(line)) add('secret', `Looks like ${what}.`, i + 1);
    for (const [, name, value] of line.matchAll(ASSIGNED)) if (looksRandom(value)) add('secret', `Looks like a real value for "${name.toLowerCase()}".`, i + 1);
    for (const [, name] of line.matchAll(HOME)) if (!NOBODY.has(name.toLowerCase())) add('local path', 'Holds the path of a personal folder, with a user name.', i + 1);
    if (RECORDED.some((pattern) => pattern.test(line))) add('recorded activity', 'Looks like recorded activity of a Claude session.', i + 1);
  });
  return findings;
}

/** Text that is also in the private game. `known` returns the runs that are public already. */
export function checkCopied(text, secret, known = () => new Set()) {
  let copied = [...runs(text)].filter((run) => secret.runs.has(run));
  if (copied.length) { const open = known(); copied = copied.filter((run) => !open.has(run)); }
  if (copied.length) return [{ rule: 'game text', reason: `Holds text from the private game repository (${copied.length} matching passage${copied.length > 1 ? 's' : ''}).` }];
  const all = ` ${words(text).join(' ')} `;
  return [...secret.labels].some((label) => all.includes(` ${label} `)) ? [{ rule: 'task text', reason: 'Holds the text of a task or question recorded by the office.' }] : [];
}
