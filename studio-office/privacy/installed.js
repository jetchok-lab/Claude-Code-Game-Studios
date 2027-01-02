// Is the Git check installed, and is it the version in this folder?
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { git } from './private-text.js';

export const HOOKS = ['pre-commit', 'commit-msg', 'pre-push'];
export const PARTS = ['privacy/check.js', 'privacy/rules.js', 'privacy/private-text.js', 'status/project-path.js', 'project.json'];
export const MARK = '# studio-guard';

export function gitFolders(office) {
  const ask = (...args) => path.resolve(office, git(office, ['rev-parse', ...args]).toString().trim());
  return { common: ask('--git-common-dir'), hooks: ask('--git-path', 'hooks') };
}
const same = (a, b) => existsSync(a) && existsSync(b) && readFileSync(a).equals(readFileSync(b));

/** 'installed', 'out of date' or 'not installed' */
export function guardState(office) {
  let folders;
  try { folders = gitFolders(office); } catch { return 'not installed'; } // no Git here
  const { common, hooks } = folders;
  const read = (name) => { try { return readFileSync(path.join(hooks, name), 'utf8'); } catch { return ''; } };
  if (!HOOKS.every((name) => read(name).includes(MARK))) return 'not installed';
  return PARTS.every((file) => same(path.join(office, file), path.join(common, 'studio-guard', file))) ? 'installed' : 'out of date';
}
