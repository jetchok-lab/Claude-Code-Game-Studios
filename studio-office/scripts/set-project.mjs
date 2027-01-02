// npm run project                 shows which game repository the office reads
// npm run project -- <folder>     chooses one; the choice stays on this computer
import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_FILE, expand, findProject } from '../status/project-path.js';

const office = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wanted = process.argv.slice(2).join(' ').trim();
if (wanted) {
  const folder = expand(wanted);
  if (!(await stat(folder).catch(() => null))?.isDirectory()) {
    console.error(`There is no folder at ${folder}`);
    process.exit(1);
  }
  await writeFile(path.join(office, LOCAL_FILE), `${JSON.stringify({ path: folder }, null, 2)}\n`);
}
const { root, others, looked } = await findProject(office);
console.log(root ? `The office reads: ${root}` : `No game repository found. Looked for:\n  ${looked.join('\n  ')}\nChoose one with: npm run project -- /path/to/the/game`);
for (const other of others) console.log(`Another copy: ${other}`);
if (root) console.log('A running office switches to it within a few seconds.');
