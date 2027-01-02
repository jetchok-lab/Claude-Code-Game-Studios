// Checks the desk allocation against .claude/agents/ and the layout against itself.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOM } from '../public/js/config.js';
import { DEPARTMENTS, PROVISIONAL } from '../public/js/roster.js';
import { computeDesks } from '../public/js/layout.js';
import { NavMap, isNavMap, standingSpots } from '../public/js/navigation.js';
import { difference, dressStudio } from '../public/js/appearance.js';
import { readEngine } from '../engine-config.js';
import { ORG_FILE, buildOrg, serialise } from './build-org.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const agents = (await readdir(path.join(root, '.claude', 'agents')))
  .filter((file) => file.endsWith('.md')).map((file) => file.slice(0, -3)).sort();
const desks = computeDesks();
const problems = [];

const ids = desks.map((desk) => desk.id);
for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) problems.push(`duplicate desk id: ${id}`);
const seated = new Set(desks.filter((desk) => desk.agent).map((desk) => desk.agent));
for (const agent of agents) if (!seated.has(agent)) problems.push(`agent has no desk: ${agent}`);
for (const agent of seated) if (!agents.includes(agent)) problems.push(`desk for an unknown agent: ${agent}`);
for (const agent of Object.keys(PROVISIONAL)) if (!seated.has(agent)) problems.push(`provisional note for an unknown agent: ${agent}`);

/** Corners of the desk top plus chair, as a rectangle on the floor. */
function footprint(desk) {
  const c = Math.cos(desk.rotationY);
  const s = Math.sin(desk.rotationY);
  const w = desk.width / 2;
  const back = -desk.depth / 2;
  const front = desk.depth / 2 + 0.85; // desk edge to the back of the chair
  return [[-w, back], [w, back], [w, front], [-w, front]]
    .map(([x, z]) => [desk.position.x + x * c + z * s, desk.position.z - x * s + z * c]);
}

/** Separating-axis test for two convex quads. */
function overlaps(a, b) {
  for (const quad of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const [x1, z1] = quad[i];
      const [x2, z2] = quad[(i + 1) % 4];
      const project = (points) => points.map(([x, z]) => x * (z2 - z1) - z * (x2 - x1));
      const pa = project(a);
      const pb = project(b);
      if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
    }
  }
  return true;
}

const shapes = desks.map(footprint);
desks.forEach((desk, i) => {
  for (let j = i + 1; j < desks.length; j++) {
    if (overlaps(shapes[i], shapes[j])) problems.push(`desks overlap: ${desk.id} / ${desks[j].id}`);
  }
  const dept = DEPARTMENTS.find((d) => d.id === desk.department);
  for (const [x, z] of shapes[i]) {
    if (Math.abs(x) > ROOM.width / 2 || Math.abs(z) > ROOM.depth / 2) problems.push(`outside the room: ${desk.id}`);
    if (dept && Math.hypot(x - dept.center[0], z - dept.center[1]) > dept.radius) problems.push(`off its rug: ${desk.id}`);
  }
});
DEPARTMENTS.forEach((a, i) => DEPARTMENTS.slice(i + 1).forEach((b) => {
  const gap = Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]) - a.radius - b.radius;
  if (gap < 0) problems.push(`rugs overlap: ${a.id} / ${b.id}`);
}));

// Walk test: flood-fill the floor with a 0.9-wide walker and check that it gets behind every chair.
const WALKER = 0.45;
const STEP = 0.15;
const cols = Math.round(ROOM.width / STEP);
const rowsZ = Math.round(ROOM.depth / STEP);
const distanceTo = (quad, x, z) => {
  let inside = true;
  let best = Infinity;
  for (let i = 0; i < 4; i++) {
    const [ax, az] = quad[i];
    const [bx, bz] = quad[(i + 1) % 4];
    const [dx, dz] = [bx - ax, bz - az];
    if (dx * (z - az) - dz * (x - ax) > 0) inside = false;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return inside ? 0 : best;
};
const cell = (x, z) => Math.floor((z + ROOM.depth / 2) / STEP) * cols + Math.floor((x + ROOM.width / 2) / STEP);
const open = new Uint8Array(cols * rowsZ).fill(1);
const solids = desks.flatMap((desk) => {
  // Desk top and chair separately: the space beside a chair is walkable.
  const c = Math.cos(desk.rotationY);
  const s = Math.sin(desk.rotationY);
  const quad = (w, z0, z1) => [[-w, z0], [-w, z1], [w, z1], [w, z0]]
    .map(([x, z]) => [desk.position.x + x * c + z * s, desk.position.z - x * s + z * c]).reverse();
  return [quad(desk.width / 2, -desk.depth / 2, desk.depth / 2), quad(0.4, desk.depth / 2, desk.depth / 2 + 0.9)];
});
for (let r = 0; r < rowsZ; r++) {
  for (let c = 0; c < cols; c++) {
    const x = (c + 0.5) * STEP - ROOM.width / 2;
    const z = (r + 0.5) * STEP - ROOM.depth / 2;
    if (Math.abs(x) > ROOM.width / 2 - WALKER || Math.abs(z) > ROOM.depth / 2 - WALKER
      || solids.some((quad) => distanceTo(quad, x, z) < WALKER)) open[r * cols + c] = 0;
  }
}
const queue = [cell(-20, 8.4)]; // the front walkway
open[queue[0]] = 2;
while (queue.length) {
  const i = queue.pop();
  for (const n of [i - 1, i + 1, i - cols, i + cols]) if (open[n] === 1) { open[n] = 2; queue.push(n); }
}
for (const desk of desks) {
  const back = desk.depth / 2 + 0.9 + WALKER + STEP;
  if (open[cell(desk.position.x - desk.facing.x * back, desk.position.z - desk.facing.z * back)] !== 2) {
    problems.push(`no walking room behind the chair: ${desk.id}`);
  }
}

// org.json must match the agent files and docs, with one desk per agent.
const org = await buildOrg();
if ((await readFile(ORG_FILE, 'utf8').catch(() => '')) !== serialise(org)) problems.push('org.json is out of date; run: npm run org');
problems.push(...org.issues);
for (const agent of org.agents) {
  if (agent.reportsTo && !agents.includes(agent.reportsTo)) problems.push(`${agent.id} reports to an unknown agent: ${agent.reportsTo}`);
}

// Nobody may look like anybody else, and a second run must dress everybody the same.
const DIFFERENT_ENOUGH = 12; // see WEIGHTS in appearance.js: three big differences, such as top, colour and hair
const dress = () => dressStudio(org.agents.filter((agent) => ids.includes(agent.deskId)).sort((a, b) => ids.indexOf(a.deskId) - ids.indexOf(b.deskId)), () => '#ffffff');
const people = dress();
if (JSON.stringify(dress()) !== JSON.stringify(people)) problems.push('clothes change from one run to the next');
let closest = Infinity;
people.forEach((a, i) => people.slice(0, i).forEach((b) => {
  const gap = difference(a.look, b.look);
  closest = Math.min(closest, gap);
  if (gap < DIFFERENT_ENOUGH) problems.push(`${a.id} and ${b.id} look too much alike`);
}));

// nav.json: from every agent's desk, a person must be able to walk to every other desk and room.
const nav = JSON.parse(await readFile(path.join(root, 'studio-office', 'nav.json'), 'utf8').catch(() => 'null'));
if (!isNavMap(nav)) problems.push('nav.json is missing or damaged; open the office once to rebuild it');
else {
  const map = new NavMap(nav);
  const rooms = { 'Director Suite': [-21, -12], 'War Room': [18, -12], 'Engine Room': [24, -4], 'Playtest Lounge': [17, 9], Entrance: [-27, 14] };
  const goals = Object.entries(rooms).map(([name, [x, z]]) => [name, map.nearestOpen(x, z)]);
  for (const desk of desks) goals.push([desk.id, standingSpots(map, desk)[0]]);
  for (const [name, goal] of goals) if (!goal) problems.push(`nowhere to stand at: ${name}`);
  const from = goals.find(([name]) => name === 'Entrance')[1];
  for (const [name, goal] of goals) {
    const route = goal && map.findPath(from, goal);
    if (goal && !route) problems.push(`no walking route to: ${name}`);
    for (let i = 1; i < (route?.length ?? 0); i++) if (!map.clearLine(route[i - 1], route[i])) problems.push(`route crosses furniture on the way to: ${name}`);
  }
}

const count = (role) => desks.filter((desk) => desk.role === role).length;
console.log(`agents: ${agents.length}, agent desks: ${seated.size}, spare desks: ${count('spare')}, other desks: ${count('owner') + count('utility')}`);
for (const dept of DEPARTMENTS) {
  console.log(`  ${dept.name}: ${desks.filter((desk) => desk.department === dept.id).length} desks`);
}
console.log(`people: ${people.length}, closest pair differs by ${closest.toFixed(1)} (at least ${DIFFERENT_ENOUGH} needed)`);
console.log('engine:', JSON.stringify(await readEngine(root)));
if (process.argv.includes('--table')) {
  const n = (value) => value.toFixed(2);
  for (const d of desks) {
    console.log(`| \`${d.id}\` | ${d.role} | ${d.department} | ${n(d.position.x)}, ${n(d.position.y)}, ${n(d.position.z)} | ${Math.round(d.rotationY * 180 / Math.PI)} | ${n(d.facing.x)}, ${n(d.facing.z)} | ${d.monitors} |`);
  }
}
if (problems.length) {
  console.error([...new Set(problems)].map((p) => `PROBLEM ${p}`).join('\n'));
  process.exit(1);
}
console.log('OK');
