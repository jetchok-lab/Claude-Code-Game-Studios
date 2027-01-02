// The check behind the Git hooks. `npm run protect` copies it into .git/studio-guard/, so that
// switching branches or editing this file does not change the installed safeguard.
//   node check.js pre-commit | commit-msg <file> | pre-push <remote> <url> | all
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { findProject } from '../status/project-path.js';
import { git, isBinary, objects, privateText, publicRuns } from './private-text.js';
import { checkCopied, checkPath, checkText, isMedia } from './rules.js';

const NONE = /^0+$/;
const [mode, first, second] = process.argv.slice(2);
const top = git(process.cwd(), ['rev-parse', '--show-toplevel']).toString().trim();
const common = path.resolve(process.cwd(), git(process.cwd(), ['rev-parse', '--git-common-dir']).toString().trim());
const read = (...args) => { try { return git(top, args).toString(); } catch { return ''; } };
const approved = (() => { try { return new Set(JSON.parse(readFileSync(path.join(common, 'studio-guard/approved.json'), 'utf8')).map((item) => item.id)); } catch { return new Set(); } })();
const notes = new Set();

const office = path.join(top, 'studio-office');
const data = process.env.STUDIO_OFFICE_DATA || path.join(path.dirname(common), 'studio-office', 'data');
const { root } = await findProject(existsSync(office) ? office : path.join(common, 'studio-guard'));
if (!root) notes.add('The game folder was not found on this computer, so nothing was compared with the game. All other checks ran.');
const secret = privateText(root, data);

/** items: { file, sha }. `base` is the public commit to compare with, or ''. */
function checkFiles(items, base) {
  const held = objects(top, [...new Set(items.map((item) => item.sha))]);
  const olds = new Map(items.map(({ file }) => [file, base && read('rev-parse', '--verify', '-q', `${base}:${file}`).trim()]));
  const old = objects(top, [...new Set([...olds.values()].filter(Boolean))]);
  const copies = secret.copies([...new Set(items.map((item) => item.sha))]);
  let known;
  const open = () => (known ??= base ? publicRuns(top, base) : new Set());
  const published = base ? read('ls-tree', '-r', '-z', base).split('\0').filter(Boolean) : [];
  const publicNames = new Set(published.map((line) => path.basename(line.split('\t')[1])));
  const publicFiles = new Set(published.map((line) => line.split(/[ \t]/)[2]));
  const problems = [];
  for (const { file, sha } of items) {
    const entry = held.get(sha);
    if (entry?.type !== 'blob' || approved.has(sha) || olds.get(file) === sha) continue;
    const isPublic = publicFiles.has(sha);
    const found = checkPath(file);
    if (!isPublic && copies.has(sha) && entry.body.length > 60) found.push({ rule: 'game file', reason: 'This exact file is in the private game repository.' });
    if (isMedia(file) || isBinary(entry.body)) {
      if (!found.length && !isPublic) found.push({ rule: 'picture or binary', reason: 'A program cannot tell whether this shows something private. Look at it yourself, then approve it.' });
    } else {
      const before = new Set(old.get(olds.get(file))?.body.toString().split('\n') ?? []);
      const text = entry.body.toString().split('\n').map((line) => (before.has(line) ? '' : line)).join('\n'); // keeps line numbers
      found.push(...checkText(text), ...checkCopied(text, secret, open));
      if (/^(?!README|LICENSE)\w/i.test(path.basename(file)) && secret.names.has(path.basename(file)) && !publicNames.has(path.basename(file)) && !found.length) notes.add(`${file} has the same name as a file of the game. Its text was not found there.`);
    }
    for (const item of found) problems.push({ file, sha, ...item });
  }
  return problems;
}

function checkMessage(text, where) {
  const clean = text.split('\n').filter((line) => !line.startsWith('#')).join('\n').trim();
  const sha = createHash('sha1').update(clean).digest('hex');
  return approved.has(sha) ? [] : [...checkText(clean), ...checkCopied(clean, secret)].map((item) => ({ file: where, sha, message: true, ...item }));
}

/** The public state to compare with: the main branch on that remote. */
const publicMain = (remote) => ['main', 'master', 'HEAD'].map((name) => read('rev-parse', '--verify', '-q', `refs/remotes/${remote}/${name}^{commit}`).trim()).find(Boolean) ?? '';

const problems = [];
if (mode === 'pre-commit') {
  const base = read('rev-parse', '--verify', '-q', 'HEAD').trim();
  const staged = read('diff-index', '--cached', '--raw', '-z', '--no-renames', '--no-abbrev', base || '4b825dc642cb6eb9a060e54bf8d69288fbee4904').split('\0');
  const items = [];
  for (let i = 0; i + 1 < staged.length; i += 2) { const [, , , sha, status] = staged[i].split(' '); if (status !== 'D') items.push({ sha, file: staged[i + 1] }); }
  problems.push(...checkFiles(items, base));
} else if (mode === 'commit-msg') {
  problems.push(...checkMessage(readFileSync(first, 'utf8'), 'commit message'));
} else if (mode === 'pre-push') {
  const refs = readFileSync(0, 'utf8').split('\n').filter(Boolean).map((line) => line.split(' '));
  if (process.env.CLAUDECODE) problems.push({ file: `push to ${second ?? first}`.replace(/\/\/[^/@]*@/, '//'), rule: 'push by Claude', reason: 'Claude and its agents never push. Push it yourself with GitHub Desktop or in your own Terminal window.' });
  const tips = refs.map(([, sha]) => sha).filter((sha) => !NONE.test(sha));
  if (tips.length) {
    const range = [...tips, '--not', `--remotes=${first}`];
    const items = git(top, ['rev-list', '--objects', ...range]).toString().split('\n').filter((line) => line.includes(' ')).map((line) => ({ sha: line.slice(0, line.indexOf(' ')), file: line.slice(line.indexOf(' ') + 1) })).filter(({ file }) => file);
    problems.push(...checkFiles(items, publicMain(first)));
    for (const entry of git(top, ['log', '--format=%h%x00%B%x01', ...range]).toString().split('\x01')) {
      const [hash, body] = entry.trim().split('\0');
      if (body) problems.push(...checkMessage(body, `message of commit ${hash}`));
    }
    for (const [name, sha] of refs) if (!NONE.test(sha) && name.startsWith('refs/tags/')) problems.push(...checkMessage(read('tag', '-l', '--format=%(contents)', name.slice(10)), `message of tag ${name.slice(10)}`));
  }
} else if (mode === 'all') {
  const items = read('ls-tree', '-r', '-z', 'HEAD').split('\0').filter(Boolean).map((line) => ({ sha: line.split(/[ \t]/)[2], file: line.slice(line.indexOf('\t') + 1) }));
  problems.push(...checkFiles(items, ''));
} else {
  console.error('Use: pre-commit, commit-msg <file>, pre-push <remote> <url> or all');
  process.exit(2);
}

for (const note of notes) console.error(`Privacy check: ${note}`);
if (problems.length) {
  const what = { 'pre-commit': 'COMMIT', 'commit-msg': 'COMMIT', 'pre-push': 'PUSH' }[mode];
  console.error(`\n${what ? `${what} BLOCKED to protect private information.` : 'Found:'} This repository is public.\n`);
  for (const { file, rule, reason, line } of problems.slice(0, 40)) console.error(`  ${file}${line ? `, line ${line}` : ''}\n    ${rule}: ${reason}`);
  if (problems.length > 40) console.error(`  and ${problems.length - 40} more`);
  const ids = [...new Set(problems.filter((item) => item.sha).map((item) => item.sha.slice(0, 12)))];
  if (what) console.error(`\nNothing was deleted. Take the file out of the commit, or remove the private part.${ids.length ? `\nIf you have looked at it and it is safe to publish, approve it yourself in Terminal, in studio-office:\n  npm run approve -- ${ids.slice(0, 5).join(' ')}` : ''}`);
  process.exitCode = 1;
}
