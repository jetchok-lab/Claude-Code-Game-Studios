// Reads a shell command and says whether it would publish something or switch a safeguard off.
// A best effort for honest mistakes: the Git hooks check again, whatever the command looked like.

const SHELLS = /^(ba|z|da|k|fi)?sh$|^(pwsh|powershell)$/;
const WRAPPERS = new Set(['env', 'sudo', 'doas', 'command', 'exec', 'builtin', 'nohup', 'time', 'nice', 'timeout', 'stdbuf', 'xargs', 'winpty', 'if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', '&']);
const READERS = new Set(['ls', 'cat', 'head', 'tail', 'grep', 'rg', 'stat', 'file', 'wc', 'less', 'diff', 'echo', 'printf', 'test', '[', 'find']);

/** The simple commands in a shell text as lists of words, including those in $( ), ` ` and here-documents for a shell. */
export function commandsIn(text) {
  const all = [];
  let list = [];
  let word = null;
  const waiting = []; // here-documents whose text starts after this line
  const endWord = () => { if (word !== null) list.push(word); word = null; };
  const end = () => { endWord(); if (list.length) all.push(list); list = []; };
  /** Text up to the matching bracket, from `from`. */
  const inside = (from) => {
    let depth = 1;
    let quote = '';
    for (let i = from; i < text.length; i += 1) {
      const c = text[i];
      if (c === '\\') i += 1;
      else if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth += 1;
      else if (c === ')' && (depth -= 1) === 0) return i;
    }
    return text.length;
  };
  const nested = (i) => { // at "$(" or "`": reads it as commands and returns its last position
    if (text[i] === '`') { const to = text.indexOf('`', i + 1); const stop = to < 0 ? text.length : to; all.push(...commandsIn(text.slice(i + 1, stop))); return stop; }
    const stop = inside(i + 2);
    all.push(...commandsIn(text.slice(i + 2, stop)));
    return stop;
  };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '\\') { if (text[i + 1] === '\n') i += 1; else { word = (word ?? '') + (text[i + 1] ?? ''); i += 1; } }
    else if (c === "'") { const to = text.indexOf("'", i + 1); const stop = to < 0 ? text.length : to; word = (word ?? '') + text.slice(i + 1, stop); i = stop; }
    else if (c === '"') {
      word ??= '';
      for (i += 1; i < text.length && text[i] !== '"'; i += 1) {
        if (text[i] === '\\') { i += 1; word += text[i] ?? ''; } else if (text[i] === '`' || (text[i] === '$' && text[i + 1] === '(')) { i = nested(i); word += '$'; } else word += text[i];
      }
    } else if (c === '`' || (c === '$' && text[i + 1] === '(')) { i = nested(i); word = `${word ?? ''}$`; }
    else if (c === '#' && word === null) { const to = text.indexOf('\n', i); i = (to < 0 ? text.length : to) - 1; }
    else if (c === '<' && text[i + 1] === '<' && text[i + 2] !== '<') {
      const mark = /^<<-?[ \t]*(?:'([^'\n]*)'|"([^"\n]*)"|\\?([^\s;&|()<>]+))/.exec(text.slice(i));
      if (!mark) { i += 1; continue; }
      endWord();
      waiting.push({ mark: mark[1] ?? mark[2] ?? mark[3], list, literal: mark[3] === undefined });
      i += mark[0].length - 1;
    } else if (c === '\n') {
      end();
      for (const { mark, list: owner, literal } of waiting.splice(0)) {
        let body = '';
        while (i + 1 < text.length) {
          const to = text.indexOf('\n', i + 1);
          const line = text.slice(i + 1, to < 0 ? text.length : to);
          i = to < 0 ? text.length : to;
          if (line.replace(/^\t+|\r$/g, '') === mark) break;
          body += `${line}\n`;
        }
        if (owner.some((item) => SHELLS.test(item.split('/').pop()))) all.push(...commandsIn(body));
        else if (!literal) for (const [, part] of body.matchAll(/\$\(([^()]*)\)|`[^`]*`/g)) if (part) all.push(...commandsIn(part));
      }
    } else if (/[;&|()]/.test(c)) end();
    else if (/\s/.test(c)) endWord();
    else if (c === '>' || c === '<') { endWord(); list.push(c); }
    else word = (word ?? '') + c;
  }
  end();
  return all;
}

const PUSH = 'Claude and its agents never push to GitHub. Commit the work and ask the user to push it with GitHub Desktop.';
const HUB = 'Claude and its agents never change anything on GitHub: no merge, pull request, release, comment or setting. Ask the user to do it.';
const SAFE = 'This would switch off or change a privacy safeguard. Only the user may do that.';
const REMOTE = 'Claude and its agents never change where a repository is published. Ask the user.';

function git(args) {
  let i = 0;
  for (; i < args.length && args[i].startsWith('-'); i += 1) {
    const value = /^(-c|-C|--git-dir|--work-tree|--namespace|--config-env|--exec-path|--super-prefix)$/.test(args[i]) ? args[(i += 1)] ?? '' : args[i];
    if (/core\.hookspath|^(-c)?alias\./i.test(value)) return SAFE;
  }
  const [sub = '', ...rest] = args.slice(i);
  if (['push', 'send-pack', 'http-push', 'request-pull', 'svn'].includes(sub) || (['subtree', 'lfs'].includes(sub) && rest.includes('push'))) return PUSH;
  if (rest.some((item) => item.startsWith('--no-v') && '--no-verify'.startsWith(item)) || (sub === 'commit' && rest.some((item) => /^-[aqsvezip]*n/.test(item)))) return SAFE;
  const reads = rest.some((item) => /^(--get.*|-l|--list|get|list)$/.test(item));
  if (sub === 'config' && !reads && rest.some((item) => /^(core\.hookspath|alias\.)/i.test(item)) && rest.filter((item) => !item.startsWith('-')).length > 1) return SAFE;
  if (sub === 'config' && !reads && rest.some((item) => /^(remote\..*url|url\..*insteadof|branch\..*pushremote|remote\.pushdefault)$/i.test(item))) return REMOTE;
  if (sub === 'remote' && ['add', 'set-url', 'rename', 'remove', 'rm'].includes(rest[0])) return REMOTE;
  return null;
}

function gh(args) {
  const [topic, action] = args.filter((item) => !item.startsWith('-'));
  if (!topic || ['search', 'status', 'help', 'version'].includes(topic)) return null;
  if (topic === 'auth') return ['status', undefined].includes(action) ? null : SAFE;
  if (topic === 'api') {
    const text = ` ${args.join(' ')} `;
    const method = / (?:-X ?|--method[= ])(\w+)/.exec(text)?.[1].toUpperCase();
    return (method ?? (/ (-[fF]|--field|--raw-field|--input)/.test(text) ? 'POST' : 'GET')) === 'GET' ? null : HUB;
  }
  return ['view', 'list', 'status', 'checks', 'diff', 'watch', 'checkout', 'clone', 'download'].includes(action) ? null : HUB;
}

/** Why this command may not run, or null. */
export function refusal(text, depth = 0) {
  if (depth > 5) return null;
  for (const command of commandsIn(text)) {
    let i = 0;
    let wrapped = false;
    for (; i < command.length; i += 1) {
      if (/^GIT_CONFIG/.test(command[i])) return SAFE;
      if (WRAPPERS.has(command[i])) wrapped = true;
      else if (!/^\w+=/.test(command[i]) && !(wrapped && /^(-|[\d.]+[smhd]?$)/.test(command[i]))) break;
    }
    const program = (command[i] ?? '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '');
    const args = command.slice(i + 1);
    const line = command.join(' ');
    let reason = null;
    if (program === 'git') reason = git(args);
    else if (program === 'gh') reason = gh(args);
    else if (program === 'hub') reason = HUB;
    else if (program === 'eval') reason = refusal(args.join(' '), depth + 1);
    else if (SHELLS.test(program)) { const at = args.findIndex((item) => /^-\w*c(ommand)?$/i.test(item)); if (at >= 0) reason = refusal(args[at + 1] ?? '', depth + 1); }
    else if (/^(curl|wget|http|https)$/.test(program) && /github\.com/.test(line) && /(^| )(-X ?|--request[= ]|--method=)?(POST|PUT|PATCH|DELETE)\b|(^| )(-d|-F|-T|--data\S*|--form\S*|--json|--upload-file|--post-\S+)/.test(line)) reason = HUB;
    else if (/^(npm|pnpm|yarn)$/.test(program) && args.includes('publish')) reason = 'Claude and its agents never publish packages. Ask the user.';
    else if (/(^|\s)(approve|protect)(\s|$)/.test(args.join(' ')) && /^(npm|pnpm|yarn|node)$/.test(program)) reason = SAFE;
    if (!reason && wrapped && program === '' && /\bgit\b.*\bpush\b/.test(line)) reason = PUSH;
    if (!reason && (!READERS.has(program) || command.includes('>')) && /\.git[\\/](hooks|config|studio-guard)|studio-guard/.test(line)) reason = SAFE;
    if (reason) return reason;
  }
  return null;
}

/** Tools of a connected GitHub server that change something there. */
export const refusedTool = (name) => (/^mcp__.*git(hub|lab)/i.test(name) && !/__(get|list|search|read|download)_/i.test(name) ? HUB : null);
