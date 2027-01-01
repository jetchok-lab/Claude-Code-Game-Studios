// Turns hook payload values into short text that is safe to store. Pure functions.
import path from 'node:path';

const MAX = 120;
const HIDDEN = '[hidden]';

/** Text that looks like a credential. Hides too much rather than too little. */
const SECRETS = [
  /-----BEGIN[\s\S]*/g,
  /\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|glpat|xox[a-z]|AKIA|ASIA|AIza|ya29|npm|hf|shpat)[-_A-Za-z0-9.]{8,}/g,
  /\beyJ[\w-]+\.[\w-]+(?:\.[\w-]*)?/g,
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@\S*/gi, // a login inside a URL
  /\b[\w-]*(?:password|passwd|pwd|passphrase|secret|token|api[-_ ]?key|apikey|access[-_ ]?key|private[-_ ]?key|credential|bearer|authorization|cookie)s?\b\s*(?:[:=]|\bis\b|\s)\s*\S+/gi,
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, // email address
  /(?=[A-Za-z0-9+/_=-]*\d)(?=[A-Za-z0-9+/_=-]*[A-Za-z])[A-Za-z0-9+/_=-]{32,}/g, // long random-looking run
];
export const hideSecrets = (text) => SECRETS.reduce((out, pattern) => out.replace(pattern, HIDDEN), text);

/** One line of plain text with anything secret-looking removed. */
export function safeText(value, max = MAX) {
  if (typeof value !== 'string') return null;
  const text = hideSecrets(value.slice(0, 2000)).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Path inside the project as `a/b.md`; outside it the home folder becomes `~`. */
export function safePath(value, root, home) {
  if (typeof value !== 'string' || !value) return null;
  const inside = path.relative(root, path.resolve(root, value));
  let shown = inside && !inside.startsWith('..') && !path.isAbsolute(inside) ? inside : path.resolve(root, value);
  if (home && shown.startsWith(home + path.sep)) shown = `~${shown.slice(home.length)}`;
  shown = shown.replaceAll('\\', '/').split('/').map((part) => hideSecrets(part)).join('/').replace(/[\u0000-\u001f\u007f]/g, '');
  return shown.length > 400 ? null : shown; // a shortened path would name another file
}

const WITH_SUBCOMMAND = new Set(['git', 'npm', 'pnpm', 'yarn', 'gh', 'docker', 'cargo', 'go', 'dotnet', 'pip', 'brew', 'godot']);
const RUNNERS = new Set(['sudo', 'env', 'time', 'timeout', 'nohup', 'exec', 'command']);
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in', 'function', 'select', '{', '}', '!', '[', '[[']);

/** Names of the programs in a command line, such as `git commit, npm run`. Never an argument. */
export function commandSummary(value) {
  if (typeof value !== 'string') return null;
  const code = value.slice(0, 4000).split('<<')[0] // a here-document is file content
    .replace(/\\[\s\S]/g, '_')
    .replace(/'[^']*'|"[^"]*"/g, '_') // quoted text is an argument
    .replace(/['"][\s\S]*$/, ''); // an unclosed quote hides the rest
  const names = [];
  for (const part of code.split(/\|\||&&|[;|&\n()`]/)) {
    const words = part.trim().split(/\s+/).filter((word) => word && !/^\w+=/.test(word));
    while (words.length && (KEYWORDS.has(words[0]) || RUNNERS.has(words[0]) || /^(-|\d)/.test(words[0]))) {
      if (['for', 'case', 'select', 'function'].includes(words[0])) words.length = 0; // names a variable, not a program
      else words.shift();
    }
    const program = words[0]?.split('/').pop();
    if (!program || !/^[A-Za-z][\w.+-]{0,30}$/.test(program) || hideSecrets(program) !== program) continue;
    const sub = WITH_SUBCOMMAND.has(program) && /^[a-z][a-z-]{0,15}$/.test(words[1] ?? '') ? ` ${words[1]}` : '';
    if (!names.includes(program + sub)) names.push(program + sub);
  }
  return names.length ? safeText(names.join(', ')) : null;
}

/** `/sprint-plan` when the prompt starts with a real command of this project, else null. */
export function slashCommand(prompt, exists) {
  const name = typeof prompt === 'string' ? /^\/([a-z][a-z0-9-]{0,40})(?=\s|$)/.exec(prompt)?.[1] : null;
  return name && exists(name) ? `/${name}` : null;
}

export function exitCode(error) {
  const code = typeof error === 'string' ? /^Exit code (\d{1,3})\b/.exec(error)?.[1] : null;
  return code ? Number(code) : null;
}

/** The rule name that auto mode puts in square brackets. Other wording is free text, so it is left out. */
export const bracketed = (reason) => (typeof reason === 'string' ? /^\[[\w ,&/()-]{1,70}\]/.exec(reason)?.[0] ?? '' : '');
