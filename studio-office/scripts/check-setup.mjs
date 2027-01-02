// npm run check-setup: checks this computer, and what the running office has seen. Changes nothing.
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { guardState } from '../privacy/installed.js';
import { findProject } from '../status/project-path.js';
import { recorderSettings } from '../status/recorder-hooks.js';

const office = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.PORT) || 4000;
let open = 0;
const say = (ok, text, help = '') => { if (!ok) open += 1; console.log(`${ok ? 'ok   ' : 'TO DO'} ${text}${ok || !help ? '' : `\n      ${help}`}`); };

say(Number(process.versions.node.split('.')[0]) >= 18, `Node.js ${process.versions.node}`, 'The office needs version 18 or newer.');
const env = { ...process.env, PATH: `${process.env.PATH}${path.delimiter}${path.join(homedir(), '.local/bin')}` };
const claude = spawnSync('claude', ['--version'], { env, encoding: 'utf8', timeout: 20_000 });
say(claude.status === 0, `Claude Code ${claude.status === 0 ? claude.stdout.trim() : 'not found'}`);
const { root } = await findProject(office);
say(Boolean(root), root ? `Game folder ${root}` : 'Game folder not found', 'Choose it with: npm run project -- /path/to/the/game');
const hooks = await recorderSettings(path.dirname(office)).then((settings) => Object.keys(settings.hooks).length, (error) => error.message);
say(typeof hooks === 'number', typeof hooks === 'number' ? `Recorder and privacy guard listen to ${hooks} kinds of events` : hooks);
const guard = guardState(office);
say(guard === 'installed', `Git privacy check ${guard}`, 'Run: npm run protect');
const status = await fetch(`http://localhost:${port}/status.json`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json(), () => null);
say(Boolean(status?.requests), status ? (status.requests ? `The office is running on port ${port}` : 'An older office is running') : `No office is running on port ${port}`, 'Run "npm start" in another Terminal window, and keep that window open.');
if (status?.requests) {
  say(status.project.found, `The office reads the game: ${status.project.name ?? '—'}`);
  const seen = (place) => status.sessions.filter((session) => session.place === place).map((session) => session.lastEventAt).sort().at(-1);
  for (const [place, command] of [['game', 'npm run game'], ['studio', 'npm run studio']]) {
    const time = seen(place);
    say(Boolean(time), time ? `Saw a session in the ${place} folder, last event ${new Date(time).toLocaleString()}` : `No session seen in the ${place} folder yet`, `Run "${command}" and ask Claude something.`);
  }
}
console.log(open ? `${open} to do` : 'Everything works');
