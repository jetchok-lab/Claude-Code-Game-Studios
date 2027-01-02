// Starts Claude Code so that the office can see it.
//   npm run game     in the game's folder. Records this session only; no settings file changes
//   npm run studio   in this repository, with the game's folder added, so the 49 agents can work on it
// Anything after `--` goes to Claude Code.
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findProject } from '../status/project-path.js';
import { recorderSettings } from '../status/recorder-hooks.js';

const office = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repository = path.dirname(office);
const [mode, ...rest] = process.argv.slice(2);
const { root } = await findProject(office);
if (!root) {
  console.error('No game repository found. Choose it with: npm run project -- /path/to/the/game');
  process.exit(1);
}
// Ours come first, and the list uses `=`, so that neither can swallow what the user adds.
const args = mode === 'game'
  ? ['--settings', JSON.stringify(await recorderSettings(repository)), ...rest]
  : [`--add-dir=${root}`, ...rest];
const cwd = mode === 'game' ? root : repository;
console.log(`Claude Code starts in ${cwd}`);
const child = spawn('claude', args, { cwd, stdio: 'inherit', env: { ...process.env, PATH: `${process.env.PATH}${path.delimiter}${path.join(homedir(), '.local/bin')}` } });
process.on('SIGINT', () => {}); // Ctrl+C belongs to Claude Code
child.on('error', (error) => {
  console.error(error.code === 'ENOENT' ? 'Claude Code is not installed on this computer, or Terminal cannot find it.' : error.message);
  process.exitCode = 1;
});
child.on('exit', (code) => { process.exitCode = code ?? 1; });
