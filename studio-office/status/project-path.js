// Finds the game repository on this computer. The office only ever reads it.
//   1. STUDIO_OFFICE_PROJECT
//   2. project.local.json  { "path": "~/Documents/GitHub/my_game" }   written by `npm run project`
//   3. project.json        { "folder": "my_game" }   looked for in the usual places
import { readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';

export const LOCAL_FILE = 'project.local.json';
const json = async (file) => { try { return JSON.parse(await readFile(file, 'utf8')); } catch { return {}; } };
export const expand = (value) => path.resolve(value.trim().replace(/^~(?=$|[\\/])/, homedir()));
const isFolder = async (folder) => Boolean((await stat(folder).catch(() => null))?.isDirectory());

/** When git last changed something here. Of two copies, the one in use is the newer one. */
async function lastUsed(folder) {
  const times = await Promise.all(['HEAD', 'index', 'FETCH_HEAD', 'logs/HEAD'].map((file) => stat(path.join(folder, '.git', file)).then((info) => info.mtimeMs, () => 0)));
  return Math.max(...times);
}

/** Returns { root, others, looked }. `root` is null when the game is not on this computer. */
export async function findProject(office, env = process.env, home = homedir()) {
  const chosen = env.STUDIO_OFFICE_PROJECT || (await json(path.join(office, LOCAL_FILE))).path;
  if (typeof chosen === 'string' && chosen.trim()) {
    const folder = expand(chosen);
    return { root: (await isFolder(folder)) ? folder : null, others: [], looked: [folder] }; // never another one instead
  }
  const { folder } = await json(path.join(office, 'project.json'));
  if (typeof folder !== 'string' || !/^[\w .-]+$/.test(folder) || /^\.+$/.test(folder)) return { root: null, others: [], looked: [] };
  const places = [path.resolve(office, '..', '..'), ...['Documents/GitHub', 'Projects', 'GitHub', 'Developer', 'Documents', 'Desktop', ''].map((place) => path.join(home, place))];
  const looked = [...new Set(places.map((place) => path.join(place, folder)))];
  const found = new Map();
  for (const candidate of looked) if (await isFolder(candidate)) found.set(await realpath(candidate), await lastUsed(candidate));
  const [root = null, ...others] = [...found].sort((a, b) => b[1] - a[1]).map(([file]) => file);
  return { root, others, looked };
}
