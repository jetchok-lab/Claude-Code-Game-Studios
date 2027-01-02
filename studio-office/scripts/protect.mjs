// npm run protect: installs the privacy check into this computer's copy of the repository.
// npm run approve -- <file or id>: you looked at a blocked file and it is safe to publish.
// For you, not for Claude. Only files inside .git change.
import { chmodSync, existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { git } from '../privacy/private-text.js';
import { gitFolders, HOOKS, MARK, PARTS } from '../privacy/installed.js';

const office = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { common, hooks } = gitFolders(office);
const guard = path.join(common, 'studio-guard');
const [mode, ...wanted] = process.argv.slice(2);
const stop = (text) => { console.error(text); process.exit(1); };
if (process.env.CLAUDECODE) stop('Only you can run this, in your own Terminal window. Claude cannot.');

if (mode === 'approve') {
  if (!wanted.length) stop('Name the file, or the id from the message: npm run approve -- <file or id>');
  if (!process.stdin.isTTY) stop('Run this in a Terminal window.');
  const list = path.join(guard, 'approved.json');
  const known = existsSync(list) ? JSON.parse(readFileSync(list, 'utf8')) : [];
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  for (const item of wanted) {
    let id = null;
    for (const args of [['hash-object', path.resolve(process.env.INIT_CWD ?? '.', item)], ['rev-parse', '--verify', '-q', `${item}^{blob}`]]) { try { id ??= git(office, args).toString().trim(); } catch { /* try the next */ } }
    if (!id) { console.error(`${item}: no such file or id`); process.exitCode = 1; continue; }
    const answer = await ask.question(`${item}\nThis exact version will be allowed into the PUBLIC repository. Type yes to approve: `);
    if (answer.trim().toLowerCase() !== 'yes') { console.log('Not approved.'); continue; }
    known.push({ id, name: item, at: new Date().toISOString() });
    mkdirSync(guard, { recursive: true });
    writeFileSync(list, JSON.stringify(known, null, 1), { mode: 0o600 });
    console.log('Approved. Commit again.');
  }
  ask.close();
} else {
  // Check everything before changing anything. Hooks of somebody else are never overwritten.
  for (const name of HOOKS) {
    const file = path.join(hooks, name);
    if (existsSync(file) && !readFileSync(file, 'utf8').includes(MARK)) stop(`There already is another ${name} hook at ${file}. Nothing was changed. Ask Claude to combine the two.`);
  }
  for (const file of PARTS) { mkdirSync(path.join(guard, path.dirname(file)), { recursive: true }); copyFileSync(path.join(office, file), path.join(guard, file)); }
  writeFileSync(path.join(guard, 'package.json'), '{"type":"module"}\n');
  mkdirSync(hooks, { recursive: true });
  const quoted = `'${path.dirname(process.execPath).replaceAll("'", "'\\''")}'`;
  for (const name of HOOKS) {
    writeFileSync(path.join(hooks, name), `#!/bin/sh
${MARK}: keeps private files and text out of this public repository. Installed by "npm run protect".
PATH="$PATH:"${quoted}":/opt/homebrew/bin:/usr/local/bin"
check="$(git rev-parse --git-common-dir)/studio-guard/privacy/check.js"
if ! command -v node >/dev/null 2>&1 || [ ! -f "$check" ]; then
  echo "BLOCKED: the privacy check cannot run (Node.js or the check is missing). In studio-office, run: npm run protect" >&2
  exit 1
fi
exec node "$check" ${name} "$@"
`);
    chmodSync(path.join(hooks, name), 0o755);
  }
  console.log(`The privacy check is installed. Git now checks every commit and every push in ${path.dirname(office)}.`);
}
