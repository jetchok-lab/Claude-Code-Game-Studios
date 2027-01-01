// Checks the desk allocation against .claude/agents/ and the layout against itself.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOM } from '../public/js/config.js';
import { DEPARTMENTS, PROVISIONAL } from '../public/js/roster.js';
import { computeDesks } from '../public/js/layout.js';
import { readEngine } from '../engine-config.js';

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

const count = (role) => desks.filter((desk) => desk.role === role).length;
console.log(`agents: ${agents.length}, agent desks: ${seated.size}, spare desks: ${count('spare')}, other desks: ${count('owner') + count('utility')}`);
for (const dept of DEPARTMENTS) {
  console.log(`  ${dept.name}: ${desks.filter((desk) => desk.department === dept.id).length} desks`);
}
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
