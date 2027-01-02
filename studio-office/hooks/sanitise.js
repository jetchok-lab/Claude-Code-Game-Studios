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

// Design documents talk about tokens and secret doors, so there a value must follow `:` or `=`,
// and a long run of letters must be more than a file name with hyphens.
const IN_DOCUMENTS = [...SECRETS.slice(0, 4),
  /\b[\w-]*(?:password|passwd|passphrase|secret|token|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|credential|bearer|authorization|cookie)s?\b["']?\s*[:=]\s*(?:bearer\s+)?\S+/gi,
  SECRETS[5],
  /(?=[A-Za-z0-9+/_=]*\d)(?=[A-Za-z0-9+/_=]*[A-Za-z])[A-Za-z0-9+_=]{32,}/g];
/** For text from the project's own documents. */
export const safeDocument = (value, max = 300) => safeText(value, max, (text) => IN_DOCUMENTS.reduce((out, pattern) => out.replace(pattern, HIDDEN), text));

/** One line of plain text with anything secret-looking removed. */
export function safeText(value, max = MAX, hide = hideSecrets) {
  if (typeof value !== 'string') return null;
  const text = hide(value.slice(0, 2000)).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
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

const TESTS = /^(npm|pnpm|yarn|bun) (run )?test\b|^(npx |pnpm exec |yarn )?(vitest|jest|mocha|pytest|ctest)\b|^playwright test\b|^npx playwright test\b|^python3? -m pytest\b|^(cargo|go|dotnet|swift) test\b|^make (test|check)\b|^node --test\b|^godot\S* .*(-s|--script) \S*(tests?\/|_test\.gd|GdUnitCmdTool|gut_cmdln)|^unity\S* .*-runTests\b/i;
const BUILDS = /^(npm|pnpm|yarn|bun) (run )?build\b|^(npx )?(tsc|vite build|webpack|rollup)\b|^(cargo|go|dotnet|swift) build\b|^(make|ninja|scons|msbuild|xcodebuild|RunUAT\S*|UnrealBuildTool\S*)\b|^cmake --build\b|^godot\S* .*(--export-\w+|--build-solutions|--import)\b|^unity\S* .*(-build\w*|-executeMethod)\b/i;

/**
 * The last test or build command in a command line: { check, sure }. `sure` lists the outcomes of
 * the whole line that also settle the outcome of that command. Nothing of the command is kept.
 */
export function checkCommand(value) {
  if (typeof value !== 'string') return null;
  const code = value.slice(0, 4000).split('<<')[0].replace(/\\\n/g, ' ')
    .replace(/'([^']*)'|"([^"]*)"/g, (all, a, b) => (/^[^\s;|&()`$<>]+$/.test(a ?? b) ? a ?? b : '_'));
  const parts = code.split(/(\|\||&&|\|&?|;|\n|(?<![>&\d])&(?![>&]))/);
  let found = null;
  for (let i = 0; i < parts.length; i += 2) {
    const words = parts[i].trim().split(/\s+/).filter((word, n, all) => !(/^\w+=/.test(word) && all.slice(0, n).every((other) => /^\w+=/.test(other))));
    while (RUNNERS.has(words[0]) || /^\d+[smh]?$/.test(words[0] ?? '')) words.shift();
    if (!words[0]) continue;
    words[0] = words[0].split('/').pop();
    const line = words.join(' ');
    const check = TESTS.test(line) ? 'test' : BUILDS.test(line) ? 'build' : null;
    if (!check) continue;
    const after = parts.slice(i + 1).filter((part, n) => n % 2 === 0 || part.trim());
    const before = parts.slice(0, i).filter((part, n) => (n % 2 === 0 ? part.trim() : part.trim() || part === '\n'));
    // `a && test && b` succeeds only if the test did. A failure is certain only when nothing else could fail.
    const pass = after.every((part, n) => n % 2 === 1 || part === '&&') && !before.includes('||');
    const fail = !after.length && before.every((part, n) => n % 2 === 1 || /^(cd|export) /.test(part.trim()));
    found = { check, sure: [...(pass ? [true] : []), ...(fail ? [false] : [])] };
  }
  return found;
}

export function exitCode(error) {
  const code = typeof error === 'string' ? /^Exit code (\d{1,3})\b/.exec(error)?.[1] : null;
  return code ? Number(code) : null;
}

/** The rule name that auto mode puts in square brackets. Other wording is free text, so it is left out. */
export const bracketed = (reason) => (typeof reason === 'string' ? /^\[[\w ,&/()-]{1,70}\]/.exec(reason)?.[0] ?? '' : '');
