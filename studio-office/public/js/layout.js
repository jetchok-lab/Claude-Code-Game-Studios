// Pure desk layout maths: no Three.js, so scripts/verify-office.mjs checks the
// same numbers that the browser draws.
//
// Desk convention: at rotationY = 0 the sitter is on the +z side and faces -z.
//   facing = (-sin r, 0, -cos r)     monitor screens point the opposite way
import { ROOM } from './config.js';
import { DIRECTORS, DEPARTMENTS, PROVISIONAL } from './roster.js';

const RAD = Math.PI / 180;

/** Desk tops, in world units. */
export const DESK_SIZE = {
  director: { width: 3, depth: 1.25, monitors: 2 },
  lead: { width: 2.4, depth: 1.05, monitors: 2 },
  specialist: { width: 1.7, depth: 0.85, monitors: 1 },
  spare: { width: 1.7, depth: 0.85, monitors: 1 },
  owner: { width: 2.8, depth: 1.15, monitors: 1 },
  utility: { width: 2, depth: 0.9, monitors: 1 },
};

export const CHAIR_GAP = 0.5; // desk edge to chair centre

function makeDesk(id, role, department, x, y, z, rotationY) {
  const size = DESK_SIZE[role];
  const facing = { x: -Math.sin(rotationY), y: 0, z: -Math.cos(rotationY) };
  const reach = size.depth / 2 + CHAIR_GAP;
  return {
    id,
    role,
    department,
    agent: role === 'director' || role === 'lead' || role === 'specialist' ? id : null,
    provisional: id in PROVISIONAL,
    position: { x, y, z },
    rotationY,
    facing,
    seat: { x: x - facing.x * reach, y, z: z - facing.z * reach },
    ...size,
  };
}

/** Lead at the head of the rug (local +z), specialists in facing pairs toed towards the lead. */
function layoutPod(dept) {
  const toe = dept.toeDeg * RAD;
  const { width, depth } = DESK_SIZE.specialist;
  const rowPitch = width * Math.cos(toe) + depth * Math.sin(toe) + 0.08;
  const halfGap = (depth / 2) * Math.cos(toe) + (width / 2) * Math.sin(toe) + 0.05;
  const { aisle = 0, crossAisle = 0, leadGap = 0.45, offset = 0 } = dept;
  const benchPitch = 2 * (halfGap + depth / 2 + CHAIR_GAP + 0.42) + aisle; // chair back to chair back
  const perBench = Math.ceil(dept.specialists.length / dept.benches / 2) * 2;
  const rows = perBench / 2;

  // Centre bench + gap + lead desk + lead chair on the rug.
  const benchLength = rows * rowPitch + crossAisle;
  const total = benchLength + leadGap + DESK_SIZE.lead.depth + 0.95;
  const start = -total / 2 + offset;

  const spin = dept.rotationDeg * RAD;
  const toWorld = (lx, lz) => [
    dept.center[0] + lx * Math.cos(spin) + lz * Math.sin(spin),
    dept.center[1] - lx * Math.sin(spin) + lz * Math.cos(spin),
  ];

  const [leadX, leadZ] = toWorld(0, start + benchLength + leadGap + DESK_SIZE.lead.depth / 2);
  const desks = [makeDesk(dept.lead, 'lead', dept.id, leadX, 0, leadZ, spin)];

  dept.specialists.forEach((agent, index) => {
    const bench = Math.floor(index / perBench);
    const seat = index % perBench;
    const row = rows - 1 - Math.floor(seat / 2); // first ids sit nearest the lead
    const side = seat % 2 === 0 ? -1 : 1;
    const lx = (bench - (dept.benches - 1) / 2) * benchPitch + side * halfGap;
    const lz = start + (row + 0.5) * rowPitch + (row >= rows / 2 ? crossAisle : 0);
    const [x, z] = toWorld(lx, lz);
    desks.push(makeDesk(
      agent ?? `spare-${dept.id}`, agent ? 'specialist' : 'spare', dept.id,
      x, 0, z, spin + side * (Math.PI / 2 + toe),
    ));
  });
  return desks;
}

/** Every desk in the office, as plain data. */
export function computeDesks() {
  const directors = DIRECTORS.map((id, i) =>
    makeDesk(id, 'director', 'directors', -26.4 + i * 4.9, ROOM.platformHeight, -17.5, 0));
  return [
    ...directors,
    ...DEPARTMENTS.flatMap(layoutPod),
    makeDesk('owner', 'owner', 'entrance', -18.6, 0, 14.4, 0),
    makeDesk('engine-maintenance', 'utility', 'engine', 27.3, 0, 0.6, 90 * RAD),
  ];
}
