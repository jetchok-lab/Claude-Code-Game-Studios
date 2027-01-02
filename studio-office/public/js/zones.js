// The six areas, plus the details spread between them.
import * as THREE from 'three';
import { COLUMNS, ROOM, PALETTE, ZONES } from './config.js';
import { DEPARTMENTS } from './roster.js';
import { computeDesks } from './layout.js';
import { frame } from './kit.js';
import { DOOR } from './shell.js';
import * as tex from './textures.js';
import {
  KUALA_LUMPUR, addPanel, addScreen, glassWall, hangingSign, mug, neonSign, officeChair, plant,
  posterOn, vendingMachine, wallClock, within, workstation,
} from './furniture.js';

const TURN = Math.PI / 2;
const BACK = frame(0, 0, -ROOM.depth / 2); // local +z faces into the room
const LEFT = frame(-ROOM.width / 2, 0, 0, TURN); // local x runs towards world -z
const dim = (color, k) => new THREE.Color(color).multiplyScalar(k);

/** Registers a screen that later features can draw on. */
function surface(office, name, ...args) {
  const screen = addScreen(office, name, ...args);
  office.surfaces.set(name, screen);
  return screen;
}

function buildDesks(office) {
  const accents = {
    directors: PALETTE.gold, entrance: PALETTE.cyan, engine: PALETTE.metal,
    ...Object.fromEntries(DEPARTMENTS.map((dept) => [dept.id, dept.color])),
  };
  computeDesks().forEach((desk, i) => {
    office.desks.set(desk.id, workstation(office, desk, accents[desk.department], i));
  });
}

function buildDirectors(office) {
  const { kit } = office;
  const [x0, x1, z0, z1] = ZONES.directors.bounds;
  const y = ROOM.platformHeight;
  const midX = (x0 + x1) / 2;
  const midZ = (z0 + z1) / 2;
  kit.box('steel', null, midX, 0, midZ, x1 - x0, y - 0.04, z1 - z0);
  kit.box('walnutDark', null, midX, y - 0.04, midZ, x1 - x0 - 0.1, 0.035, z1 - z0 - 0.1);
  for (let x = x0 + 1.2; x < x1; x += 1.2) kit.box('black', null, x, y - 0.002, midZ, 0.02, 0.004, z1 - z0 - 0.2);
  kit.round('fabric', null, midX, y, midZ - 1.2, 15.6, 0.03, 5.6, 0.014, null, '#8a7a9c');
  // Cyan light under the step edge.
  kit.box('led', null, midX, 0.16, z1 + 0.01, x1 - x0, 0.03, 0.02, null, dim(PALETTE.cyan, 0.8));
  kit.box('led', null, x1 + 0.01, 0.16, midZ, 0.02, 0.03, z1 - z0, null, dim(PALETTE.cyan, 0.8));
  kit.pool(null, midX, 0.05, z1 + 0.5, x1 - x0 + 1, 2.2, PALETTE.cyan, 0.3);
  kit.pool(null, x1 + 0.5, 0.05, midZ, 2.2, z1 - z0 + 1, PALETTE.cyan, 0.3);

  const front = frame(0, 0, z1 - 0.1);
  const side = frame(x1 - 0.1, 0, 0, TURN);
  glassWall(office, front, x0 + 0.1, -18.6, 3.3, PALETTE.cyan, { baseY: y });
  glassWall(office, front, -15.9, x1 - 0.1, 3.3, PALETTE.cyan, { baseY: y });
  glassWall(office, side, -z1 + 0.1, -z0 - 0.1, 3.3, PALETTE.cyan, { baseY: y });
  kit.box('steel', front, -17.25, y + 3.2, 0, 2.8, 0.1, 0.14); // door head
  kit.box('steel', front, -17.25, 0, 0.6, 2.6, 0.18, 0.7); // entry step
  kit.box('led', front, -17.25, 0.14, 0.955, 2.5, 0.025, 0.02, null, dim(PALETTE.cyan, 0.9));

  const sign = tex.plate([
    { text: 'DIRECTORS', y: 74, size: 92, color: '#f0c670', weight: 800 },
    { text: '役員室', y: 150, size: 40, color: '#b98f45', weight: 600 },
  ], { width: 640, height: 192, bg: '#14110e', border: '#c99a45' });
  kit.round('gold', front, -24.2, 3.02, 0.08, 4.9, 1.42, 0.1, 0.03);
  addPanel(office, 'sign:directors', within(front, -24.2, 3.73, 0.14), 4.7, 1.3, sign, { brightness: 1.05 });

  // Round meeting table
  const table = frame(-23.4, y, -12.5);
  kit.cyl('walnut', table, 0, 0.86, 0, 1.15, 0.08);
  kit.cyl('gold', table, 0, 0.83, 0, 1.08, 0.03);
  kit.cyl('steel', table, 0, 0, 0, 0.12, 0.85);
  kit.cyl('steel', table, 0, 0, 0, 0.6, 0.05);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    officeChair(office, within(table, Math.sin(a) * 1.75, 0, Math.cos(a) * 1.75, a), PALETTE.gold);
  }
  mug(office, table, 0.5, 0.94, 0.3, 1);
  mug(office, table, -0.55, 0.94, -0.2, 3);

  // Credenza, scroll and plants
  kit.round('walnutDark', null, -28.9, y, -12.6, 0.7, 0.85, 3, 0.03);
  kit.box('gold', null, -28.53, y + 0.5, -12.6, 0.02, 0.025, 2.7);
  const scroll = tex.plate([
    { text: '創', y: 110, size: 150, color: '#e7d9bd', weight: 700 },
    { text: '造', y: 290, size: 150, color: '#e7d9bd', weight: 700 },
  ], { width: 200, height: 400, bg: '#2a1b1d' });
  addPanel(office, 'scroll', within(LEFT, 10.45, 2.9, 0.08), 0.8, 1.9, scroll, { brightness: 0.7 });
  plant(office, -29, -18.9, 1.25, 4, y);
  plant(office, -14, -18.9, 1.25, 9, y);
  plant(office, -14, -11, 0.9, 12, y);
}

function buildPods(office) {
  const { kit } = office;
  for (const dept of DEPARTMENTS) {
    const [x, z] = dept.center;
    const r = dept.radius;
    // In the default view this hangs just above the back edge of the rug, so it hides no desks.
    const shift = 4.2 - 0.92 * r;
    hangingSign(office, `sign:${dept.id}`, x + shift, z + shift, tex.departmentSign(dept.name, dept.jp, dept.color), 1.3, dept.color);
    kit.pool(null, x, 0.06, z, r * 2.3, r * 2.3, dept.color, 0.07);
  }
}

function buildEngineRoom(office) {
  const { kit, engine } = office;
  // Divider behind the racks, carrying cooling pipes. It stops short of the War Room door.
  const wall = frame(25.6, 0, -9.4);
  kit.box('charcoal', wall, 0.9, 0, 0, 7, 1.3, 0.2);
  kit.box('steel', wall, 0.9, 1.3, 0, 7.1, 0.1, 0.3);
  for (const [y, tint] of [[1.1, '#3f8fa5'], [0.88, '#3f8fa5'], [0.6, '#9a5a42']]) {
    kit.add('cyl', 'aluminium', wall, [0.9, y, 0.2], [0.07, 6.9, 0.07], [0, 0, TURN], tint);
  }

  const racks = [['godot', 'GODOT'], ['unity', 'UNITY'], ['unreal', 'UNREAL']];
  const fronts = { on: tex.rackFront(true), off: tex.rackFront(false) };
  racks.forEach(([id, name], i) => {
    const active = engine.rack === id;
    const m = frame(22.9 + i * 2.75, 0, -7.2);
    kit.round('charcoal', m, 0, 0, 0, 2.1, 4, 1.5, 0.04);
    kit.box('steel', m, 0, 0, 0, 2.2, 0.16, 1.6);
    for (const side of [-1, 1]) kit.box('metal', m, side * 1.0, 0.16, 0.76, 0.07, 3.75, 0.05);
    const face = addPanel(office, `rack:${id}`, within(m, 0, 1.85, 0.765), 1.86, 3.3, active ? fronts.on : fronts.off, { brightness: active ? 1.3 : 0.7 });
    const plate = tex.plate([{ text: name, y: 64, size: 76, color: active ? PALETTE.cyan : '#a3afc4', weight: 800 }], { bg: '#0a0d15' });
    addPanel(office, `rack-label:${id}`, within(m, 0, 3.74, 0.77), 1.7, 0.42, plate, { brightness: active ? 1.3 : 0.8 });
    // Fans on top, status light, and cables up to the tray.
    for (const side of [-0.5, 0.5]) {
      kit.cyl('steel', m, side, 4, 0, 0.42, 0.14);
      for (let b = 0; b < 5; b++) kit.box('metal', m, side, 4.15, 0, 0.76, 0.02, 0.1, [0, (b * Math.PI) / 5, 0]);
    }
    kit.box('led', m, 0.85, 3.96, 0.72, 0.1, 0.1, 0.1, null, active ? PALETTE.cyan : '#3a2226');
    ['#1f6d80', '#6b2c57', '#39435a'].forEach((c, n) => kit.cyl('black', m, -0.35 + n * 0.14, 4, -0.5, 0.035, 1.25, null, c));
    if (active) {
      kit.box('led', m, 0, 0.17, 0.82, 2, 0.04, 0.03, null, PALETTE.cyan);
      kit.pool(m, 0, 0.05, 2, 4, 4, PALETTE.cyan, 0.6);
    }
    office.racks.set(id, { id, active, mesh: face, position: new THREE.Vector3(22.9 + i * 2.75, 0, -7.2) });
  });
  // Overhead tray above the racks
  for (const z of [-7.95, -7.45]) kit.box('metal', null, 25.6, 5.25, z, 8.6, 0.12, 0.04);
  for (let x = 21.5; x <= 29.8; x += 0.9) kit.box('metal', null, x, 5.25, -7.7, 0.05, 0.04, 0.5);
  kit.box('black', null, 25.6, 5.3, -7.7, 8.4, 0.1, 0.26);
  for (const x of [21.5, 29.7]) kit.box('steel', null, x, 0, -8.1, 0.14, 5.3, 0.14);

  // Two cooling units with floor fans
  for (const z of [-3.9, -1.9]) {
    const m = frame(28.9, 0, z, -TURN);
    kit.round('metal', m, 0, 0, 0, 1.7, 2, 1.2, 0.05);
    kit.cyl('black', m, 0, 2, 0, 0.5, 0.06);
    for (let b = 0; b < 6; b++) kit.box('aluminium', m, 0, 2.06, 0, 0.9, 0.02, 0.09, [0, (b * Math.PI) / 6, 0]);
    for (let g = 0; g < 7; g++) kit.box('black', m, 0, 0.35 + g * 0.2, 0.605, 1.4, 0.08, 0.02);
    kit.box('led', m, 0.65, 1.8, 0.61, 0.09, 0.06, 0.02, null, '#2bd9a0');
  }
  // Floor cable run from racks to workstation
  kit.box('black', null, 26.9, 0.012, -3.4, 0.5, 0.05, 8.4);
  for (const [dx, c] of [[-0.12, '#1f6d80'], [0.02, '#6b2c57'], [0.14, '#75612f']]) kit.box('charcoal', null, 26.9 + dx, 0.06, -3.4, 0.07, 0.04, 8.4, null, c);
  // Spare parts shelf and yellow hazard line at the entrance
  const shelf = frame(22.3, 0, 4.9);
  for (const y of [0.1, 0.85, 1.6]) kit.box('metal', shelf, 0, y, 0, 2, 0.05, 0.7);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.box('steel', shelf, sx * 0.97, 0, sz * 0.32, 0.06, 2, 0.06);
  for (const [x, y, c] of [[-0.6, 0.15, '#4b5a74'], [0.2, 0.15, '#6a4c3a'], [-0.3, 0.9, '#3a5a66'], [0.5, 0.9, '#4b5a74'], [0, 1.65, '#574468']]) kit.round('charcoal', shelf, x, y, 0, 0.6, 0.4, 0.5, 0.03, null, c);
  for (let z = -7.2; z < 5; z += 0.8) kit.box('ceramic', null, 21.1, 0.013, z, 0.12, 0.006, 0.45, null, '#b08a2c');

  hangingSign(office, 'sign:engine', 27.2, 2.4, tex.departmentSign('ENGINE ROOM', '機関室', '#9fb2c8'), 1.1, '#5f7288');
}

/** A War Room chair, described like a desk so that people can sit down on it the same way. */
function meetingSeat(office, table, x, side) {
  const rotationY = side === 1 ? 0 : Math.PI;
  const chair = office.kit.record(() => officeChair(office, within(table, x, 0, side * 1.75, rotationY), PALETTE.violet));
  const seat = new THREE.Vector3(x, 0, side * 1.75).applyMatrix4(table);
  const facing = new THREE.Vector3(0, 0, -side);
  const depth = 1;
  return { id: `war-seat-${office.meeting.length}`, seat, facing, rotationY, depth, position: seat.clone().addScaledVector(facing, depth / 2 + 0.5), monitors: [], chair, mug: null };
}

function buildWarRoom(office) {
  const { kit } = office;
  const [x0, x1, z0, z1] = ZONES.war.bounds;
  const front = frame(0, 0, z1);
  const side = frame(x0, 0, 0, TURN);
  kit.round('fabric', null, 22.7, 0.0, -15, 13.4, 0.035, 8.4, 0.015, null, '#8d8a94');
  glassWall(office, front, x0, 20.4, 3.4, PALETTE.violet);
  glassWall(office, front, 23, x1, 3.4, PALETTE.violet);
  glassWall(office, side, -z1, -z0, 3.4, PALETTE.violet);
  kit.box('steel', front, 21.7, 3.3, 0, 2.7, 0.1, 0.14);
  kit.box('steel', null, x1 + 0.05, 0, -15, 0.12, 0.5, 10); // cut-away wall base

  const table = frame(22.7, 0, -14.4);
  kit.round('walnutDark', table, 0, 0.87, 0, 8.6, 0.1, 2.2, 0.05);
  kit.box('steel', table, 0, 0.8, 0, 8, 0.07, 1.7);
  for (const x of [-3, 3]) { kit.box('steel', table, x, 0, 0, 0.5, 0.8, 1.2); kit.box('steel', table, x, 0, 0, 0.8, 0.06, 1.6); }
  kit.box('black', table, 0, 0.97, 0, 5.4, 0.01, 0.22);
  kit.box('led', table, 0, 0.978, 0, 5, 0.008, 0.025, null, dim(PALETTE.violet, 0.9));
  for (let i = 0; i < 4; i++) {
    const x = -3.15 + i * 2.1;
    for (const side of [1, -1]) office.meeting.push(meetingSeat(office, table, x, side));
    kit.box('black', table, x, 0.97, 0.65, 0.5, 0.02, 0.34);
    if (i % 2) mug(office, table, x + 0.5, 0.97, 0.6, i);
  }

  // Empty digital whiteboard, flanked by two displays
  kit.round('black', BACK, 22.7, 1.35, 0.1, 6.3, 2.75, 0.16, 0.04);
  const paintBlank = (ctx) => {
    const { width, height } = ctx.canvas;
    const g = ctx.createLinearGradient(0, 0, 0, height);
    g.addColorStop(0, '#a9b8cb');
    g.addColorStop(1, '#8796ab');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  };
  surface(office, 'war-whiteboard', within(BACK, 22.7, 2.72, 0.19), 6, 2.5, { pixels: 1024, paint: paintBlank, brightness: 0.85 });
  kit.box('metal', BACK, 22.7, 1.25, 0.25, 3, 0.05, 0.2);
  for (const [i, x] of [[1, 17.7], [2, 27.7]]) {
    kit.round('black', BACK, x, 1.85, 0.1, 2.7, 1.62, 0.14, 0.03);
    surface(office, `war-display-${i}`, within(BACK, x, 2.66, 0.18), 2.56, 1.44, { pixels: 512, accent: PALETTE.violet });
  }

  // Ceiling lighting: two linear pendants
  for (const z of [-15.1, -13.7]) {
    kit.box('black', null, 22.7, 4.7, z, 7.4, 0.12, 0.16);
    kit.box('led', null, 22.7, 4.68, z, 7.2, 0.025, 0.1, null, '#b9b4ea');
    for (const x of [19.6, 25.8]) kit.cyl('black', null, x, 4.8, z, 0.015, 1.5);
  }
  kit.pool(table, 0, 0.985, 0, 8.6, 2.6, '#b7b0ff', 0.3);

  const sign = tex.plate([
    { text: 'WAR ROOM', y: 66, size: 84, color: '#d7c6ff', weight: 800 },
    { text: '作戦会議室', y: 144, size: 42, color: '#8f7cc4', weight: 600 },
  ], { width: 640, height: 192 });
  kit.round('black', front, 17.95, 2.68, 0.1, 4.2, 1.34, 0.12, 0.03);
  addPanel(office, 'sign:war', within(front, 17.95, 3.35, 0.17), 4, 1.2, sign, { brightness: 1.05 });
  plant(office, 16.5, -18.8, 1.1, 21);
  plant(office, 29, -11, 0.9, 22);
}

function buildLounge(office) {
  const { kit, scene } = office;
  // Slatted media wall
  const wall = frame(22, 0, 7.1);
  kit.box('charcoal', wall, 0, 0, 0, 15.4, 4.3, 0.3);
  kit.box('steel', wall, 0, 4.3, 0, 15.6, 0.1, 0.44);
  for (let x = -7.5; x <= 7.5; x += 0.3) if (x < -2.6 || x > 5) kit.box('walnutDark', wall, x, 0.1, 0.18, 0.15, 4.15, 0.08);
  for (const [side, tint] of [[1, PALETTE.violet], [-1, PALETTE.cyan]]) {
    kit.box('led', wall, 0, 4.2, side * 0.24, 15.2, 0.04, 0.03, null, dim(tint, 0.85));
    kit.wash(side === 1 ? within(wall, 0, 0, 0) : within(wall, 0, 0, 0, Math.PI), 0, 4.2, 0.27, 15.2, 3, tint, 0.36);
  }

  // TV
  kit.round('black', wall, 1.2, 1.35, 0.22, 5.6, 2.9, 0.2, 0.04);
  surface(office, 'lounge-tv', within(wall, 1.2, 2.8, 0.33), 5.3, 2.65, { pixels: 1024, accent: PALETTE.violet, label: 'NEON TOKYO', brightness: 1.5 });
  kit.round('walnut', wall, 1.2, 0.3, 0.45, 6, 0.55, 0.55, 0.03);
  kit.round('black', wall, 0.2, 0.85, 0.5, 0.9, 0.16, 0.36, 0.03); // console
  kit.box('led', wall, 0.5, 0.92, 0.685, 0.12, 0.02, 0.01, null, PALETTE.cyan);
  for (const x of [1.9, 2.4]) kit.round('black', wall, x, 0.85, 0.5, 0.26, 0.07, 0.18, 0.03); // controllers

  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(10.4, 6.6).rotateX(-TURN),
    new THREE.MeshStandardMaterial({ map: tex.loungeRug(), roughness: 1 }),
  );
  rug.name = 'rug:lounge';
  rug.position.set(23.2, 0.03, 12.6);
  rug.receiveShadow = true;
  scene.add(rug);

  // Modular sofa (faces the TV)
  const seat = (m, w, arms) => {
    kit.round('black', m, 0, 0.05, 0, w - 0.1, 0.15, 1.3, 0.02);
    kit.round('sofa', m, 0, 0.18, 0, w, 0.4, 1.45, 0.1);
    kit.round('sofa', m, 0, 0.5, 0.58, w, 0.72, 0.34, 0.12);
    for (const a of arms) kit.round('sofa', m, a * (w / 2 - 0.15), 0.4, 0, 0.3, 0.46, 1.45, 0.1);
  };
  seat(frame(21.1, 0, 15), 2.05, [-1]);
  seat(frame(23.2, 0, 15), 2.05, []);
  seat(frame(25.3, 0, 15), 2.05, [1]);
  kit.round('sofa', null, 25.3, 0.18, 13.5, 2.05, 0.4, 1.5, 0.1); // chaise
  for (const [x, c, r] of [[20.9, '#b0447c', 0.3], [23.9, '#2f8fa3', -0.25], [25.6, '#7a55c4', 0.15]]) {
    kit.round('ceramic', null, x, 0.62, 15.15, 0.55, 0.5, 0.2, 0.09, [0.3, r, 0], c);
  }
  // Two armchairs, either side
  seat(frame(18.7, 0, 12.1, -TURN), 1.6, [-1, 1]);
  seat(frame(27.9, 0, 11.6, TURN), 1.6, [-1, 1]);

  // Coffee table
  const table = frame(22.6, 0, 12);
  kit.round('walnut', table, 0, 0.45, 0, 3, 0.09, 1.3, 0.03);
  kit.box('steel', table, 0, 0.16, 0, 2.5, 0.05, 0.95);
  for (const x of [-1.3, 1.3]) for (const z of [-0.5, 0.5]) kit.box('steel', table, x, 0, z, 0.06, 0.45, 0.06);
  mug(office, table, -0.9, 0.54, 0.2, 2);
  mug(office, table, 0.8, 0.54, -0.25, 4);
  kit.round('black', table, 0.1, 0.54, 0.1, 0.3, 0.07, 0.2, 0.03);
  kit.box('ceramic', table, -0.3, 0.54, -0.3, 0.45, 0.04, 0.32, [0, 0.3, 0], '#6f4b8c');

  // Coffee station
  const bar = frame(16.6, 0, 7.95);
  kit.round('charcoal', bar, 0, 0, 0, 3.6, 1.05, 0.95, 0.03);
  kit.round('walnut', bar, 0, 1.05, 0, 3.8, 0.08, 1.05, 0.03);
  for (const x of [-0.9, 0, 0.9]) kit.box('black', bar, x, 0.12, 0.48, 0.03, 0.85, 0.01);
  kit.round('aluminium', bar, -0.9, 1.13, -0.05, 1, 0.75, 0.6, 0.05); // espresso machine
  kit.box('black', bar, -0.9, 1.32, 0.27, 0.8, 0.3, 0.06);
  for (const x of [-1.15, -0.65]) kit.cyl('steel', bar, x, 1.5, 0.3, 0.06, 0.1);
  kit.box('led', bar, -0.55, 1.74, 0.26, 0.12, 0.04, 0.02, null, PALETTE.amber);
  kit.cyl('black', bar, 0, 1.13, -0.1, 0.16, 0.5); // grinder
  kit.add('cone', 'glass', bar, [0, 1.78, -0.1], [0.2, -0.3, 0.2]);
  for (let i = 0; i < 6; i++) mug(office, bar, 0.55 + (i % 3) * 0.3, 1.13, i < 3 ? -0.15 : 0.15, i);
  neonSign(office, within(wall, 0, 0, 0.24), '珈琲', PALETTE.amber, -5.4, 3, 0.1, 1.25);
  kit.pool(bar, 0, 1.14, 0.1, 3.4, 1.3, PALETTE.amber, 0.4);

  // Arcade cabinet
  const arcade = frame(28.6, 0, 8.1);
  for (const side of [-1, 1]) {
    kit.round('black', arcade, side * 0.62, 0, 0, 0.08, 2.9, 1.1, 0.03);
    kit.box('led', arcade, side * 0.67, 0.25, 0.5, 0.02, 2.4, 0.03, null, dim(side > 0 ? PALETTE.magenta : PALETTE.cyan, 0.8));
  }
  kit.box('charcoal', arcade, 0, 0, -0.05, 1.18, 1.1, 0.9);
  kit.box('black', arcade, 0, 1.1, -0.3, 1.18, 1.75, 0.45);
  kit.box('metal', arcade, 0, 1.08, 0.3, 1.18, 0.08, 0.5, [0.2, 0, 0]);
  kit.cyl('black', arcade, -0.3, 1.15, 0.3, 0.025, 0.2);
  kit.add('sphere', 'red', arcade, [-0.3, 1.38, 0.3], [0.06, 0.06, 0.06]);
  [PALETTE.cyan, PALETTE.magenta, PALETTE.amber].forEach((c, i) => kit.cyl('led', arcade, 0.08 + i * 0.16, 1.15, 0.32, 0.045, 0.03, null, dim(c, 0.8)));
  surface(office, 'arcade-screen', within(arcade, 0, 1.85, 0.06).multiply(new THREE.Matrix4().makeRotationX(-0.22)), 1.05, 0.85, { accent: PALETTE.magenta, label: 'INSERT COIN' });
  const marquee = tex.plate([{ text: '電脳アーケード', y: 64, size: 62, color: '#ffd6ea', weight: 800 }], { bg: '#4b1236' });
  addPanel(office, 'arcade-marquee', within(arcade, 0, 2.66, 0.1), 1.16, 0.34, marquee, { brightness: 1.4 });
  kit.pool(arcade, 0, 0.05, 1.5, 3, 2.8, PALETTE.magenta, 0.45);

  // Posters on both faces of the media wall, lamp and plants
  posterOn(office, within(wall, 0, 0, 0.2), 4.75, 2.9, 3, 1.7);
  posterOn(office, within(wall, 0, 0, 0.2), -2.55, 2.9, 1, 1.7);
  kit.cyl('black', null, 19.2, 0, 15.7, 0.28, 0.05);
  kit.cyl('metal', null, 19.2, 0.05, 15.7, 0.03, 2.5);
  kit.add('cone', 'fabric', null, [19.2, 2.65, 15.7], [0.42, 0.5, 0.42], null, '#b88a5a');
  kit.cyl('led', null, 19.2, 2.42, 15.7, 0.3, 0.02, null, '#ffc070');
  kit.pool(null, 19.2, 0.05, 15.7, 5, 5, PALETTE.amber, 0.5);
  plant(office, 14.9, 10.2, 1.1, 31);
  plant(office, 29, 15.4, 1.4, 32);
  plant(office, 28.9, 18.9, 1, 33);
  kit.pool(null, 23.2, 0.055, 12, 12, 8, PALETTE.violet, 0.12);

  // Low planter along the cut-away front edge
  kit.round('charcoal', null, 23, 0, 19.2, 7, 0.55, 0.8, 0.03);
  for (let i = 0; i < 6; i++) plant(office, 20.2 + i * 1.12, 19.2, 0.6, 40 + i, 0.15);
}

function buildEntrance(office) {
  const { kit } = office;
  // Industrial double door in the left wall
  const door = within(LEFT, -DOOR.z, 0, 0);
  const { width: w, height: h } = DOOR;
  for (const side of [-1, 1]) {
    kit.round('metal', door, side * w * 0.25, 0.03, -0.2, w / 2 - 0.05, h - 0.1, 0.16, 0.02);
    kit.box('black', door, side * w * 0.25, 2.3, -0.1, 0.7, 1.1, 0.03);
    kit.box('led', door, side * w * 0.25, 2.36, -0.085, 0.56, 0.98, 0.01, null, '#123a4a');
    kit.box('aluminium', door, side * 0.2, 1.4, -0.06, 0.06, 0.9, 0.08);
    for (let i = 0; i < 5; i++) kit.box('ceramic', door, side * (0.3 + i * 0.28), 0.35, -0.115, 0.13, 0.28, 0.01, [0, 0, 0.5], i % 2 ? '#15171d' : '#b8902e');
    kit.box('steel', door, side * (w / 2 + 0.12), 0, 0.02, 0.24, h + 0.1, 0.34);
  }
  kit.box('steel', door, 0, h, 0.02, w + 0.5, 0.26, 0.34);
  const exit = tex.plate([{ text: '非常口  EXIT', y: 64, size: 66, color: '#eafff4', weight: 800 }], { bg: '#0f7a4d' });
  addPanel(office, 'sign:exit', within(door, 0, h + 0.55, 0.16), 1.9, 0.48, exit, { brightness: 1.05 });
  kit.box('black', door, 0, h + 0.28, 0.07, 2, 0.56, 0.14);
  kit.box('black', door, 0, 0.013, 1.5, 3, 0.03, 1.9); // mat

  // Reception desk, facing the door
  const desk = frame(-24.6, 0, 11.4);
  kit.round('charcoal', desk, 0, 0, 0, 4.6, 1.2, 0.5, 0.04);
  kit.round('walnut', desk, 0, 1.2, -0.05, 4.8, 0.09, 0.75, 0.03);
  kit.round('charcoal', desk, 2.05, 0, -1, 0.5, 1.2, 1.6, 0.04);
  kit.round('walnut', desk, 2.05, 1.2, -1, 0.7, 0.09, 1.7, 0.03);
  for (let x = -2.1; x <= 2.1; x += 0.3) kit.box('walnutDark', desk, x, 0.1, 0.27, 0.14, 1, 0.06);
  kit.box('led', desk, 0, 1.15, 0.3, 4.4, 0.03, 0.03, null, dim(PALETTE.magenta, 0.8));
  kit.wash(desk, 0, 1.14, 0.31, 4.4, 1, PALETTE.magenta, 0.45);
  kit.pool(desk, 0, 0.05, 1, 5.4, 2.4, PALETTE.magenta, 0.3);
  officeChair(office, within(desk, -0.3, 0, -1.2, Math.PI), PALETTE.magenta);
  const reception = tex.plate([{ text: '受付 RECEPTION', y: 64, size: 62, color: '#ffc4de', weight: 800 }], { bg: '#150d16' });
  addPanel(office, 'sign:reception', within(desk, -0.9, 0.72, 0.325), 2, 0.5, reception);
  // Lucky cat and visitor tablet
  kit.add('sphere', 'ceramic', desk, [1.4, 1.42, 0], [0.13, 0.15, 0.12], null, '#d9c9a5');
  kit.add('sphere', 'ceramic', desk, [1.4, 1.62, 0], [0.1, 0.1, 0.1], null, '#d9c9a5');
  for (const ear of [-0.055, 0.055]) kit.add('leaf', 'ceramic', desk, [1.4 + ear, 1.72, 0], [0.035, 0.08, 0.03], null, '#d9c9a5');
  kit.cyl('red', desk, 1.4, 1.53, 0, 0.09, 0.025);
  kit.box('black', desk, -1.5, 1.29, 0, 0.5, 0.02, 0.34);

  // Owner desk extras: name plate, bell, lit front, and the YOU sign
  const owner = office.desks.get('owner');
  const m = frame(owner.position.x, 0, owner.position.z);
  kit.cyl('black', m, 0.95, 0.95, 0.25, 0.13, 0.03);
  const bell = kit.record(() => {
    kit.add('sphere', 'gold', m, [0.95, 1.0, 0.25], [0.11, 0.08, 0.11]);
    kit.cyl('gold', m, 0.95, 1.07, 0.25, 0.02, 0.04);
  });
  const you = tex.plate([{ text: 'YOU', y: 64, size: 108, color: '#bff7ff', weight: 800 }], { width: 320, height: 128, bg: '#08222b', border: PALETTE.cyan });
  kit.box('black', m, -0.98, 0.95, 0.36, 0.64, 0.27, 0.05);
  addPanel(office, 'plate:you', within(m, -0.98, 1.085, 0.39), 0.6, 0.24, you, { brightness: 1.1 });
  kit.disc('charcoal', null, -18.6, 0.012, 15, 3, 0.03);
  kit.disc('led', null, -18.6, 0.006, 15, 3.05, 0.02, dim(PALETTE.cyan, 0.55));
  kit.pool(null, -18.6, 0.05, 15, 7.5, 7.5, PALETTE.cyan, 0.17);
  hangingSign(office, 'sign:you', -17.2, 15.4, tex.departmentSign('YOU', 'スタジオ代表', PALETTE.cyan), 1, PALETTE.cyan);
  office.anchors.set('desk-bell', { object: owner.anchor, offset: new THREE.Vector3(0.95, 1.08, 0.25), parts: bell });

  // Directory on the left wall
  kit.round('black', LEFT, -10.9, 1.5, 0.08, 2.1, 2.9, 0.14, 0.03);
  const directory = (ctx) => {
    const { width, height } = ctx.canvas;
    ctx.fillStyle = '#0a0e18';
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'middle';
    ctx.fillStyle = PALETTE.white;
    ctx.font = `800 40px ${tex.JP_FONT}`;
    ctx.fillText('館内案内', 30, 50);
    ctx.font = `600 22px ${tex.JP_FONT}`;
    ctx.fillStyle = '#8d9db5';
    ctx.fillText('DIRECTORY', 210, 54);
    const rows = [
      ['1', '役員室', 'Directors', PALETTE.gold], ['2', '開発部門', 'Departments', '#268BFF'],
      ['3', '機関室', 'Engine Room', '#9fb2c8'], ['4', '作戦会議室', 'War Room', PALETTE.violet],
      ['5', 'ラウンジ', 'Lounge', PALETTE.magenta], ['6', '受付', 'Entrance', PALETTE.cyan],
    ];
    rows.forEach(([key, jp, en, color], i) => {
      const y = 130 + i * 84;
      ctx.fillStyle = color;
      ctx.fillRect(30, y - 26, 52, 52);
      ctx.fillStyle = '#080B14';
      ctx.font = `800 34px ${tex.JP_FONT}`;
      ctx.fillText(key, 45, y + 2);
      ctx.fillStyle = PALETTE.white;
      ctx.font = `700 32px ${tex.JP_FONT}`;
      ctx.fillText(jp, 104, y - 12);
      ctx.fillStyle = '#8d9db5';
      ctx.font = `500 20px ${tex.JP_FONT}`;
      ctx.fillText(en, 104, y + 22);
    });
  };
  surface(office, 'entrance-directory', within(LEFT, -10.9, 2.95, 0.16), 1.9, 2.7, { pixels: 440, paint: directory, brightness: 0.95 });
  neonSign(office, LEFT, 'ようこそ', PALETTE.magenta, -18.4, 2.9, 0.12, 0.85, true);

  plant(office, -29, 18.9, 1, 51);
  plant(office, -15.3, 18.7, 1.1, 52);
  // Waiting bench along the front edge
  kit.round('walnut', null, -24, 0.45, 18.7, 4, 0.1, 0.9, 0.03);
  for (const x of [-25.6, -22.4]) kit.box('steel', null, x, 0, 18.7, 0.1, 0.45, 0.8);
}

function buildDetails(office) {
  const { kit } = office;
  // Back wall, between Art and Audio
  vendingMachine(office, BACK, -2.4, 0.6, PALETTE.cyan);
  vendingMachine(office, BACK, -1.0, 0.6, PALETTE.magenta);
  wallClock(office, BACK, 0.42, 3);
  wallClock(office, BACK, 0.42, 2.26, PALETTE.amber, KUALA_LUMPUR);
  neonSign(office, BACK, '電脳工房', PALETTE.cyan, -1.45, 3.9, 0.1, 0.95);
  // Back wall, right of Audio: printer, cooler, poster
  const printer = within(BACK, 12.1, 0, 0.75);
  kit.round('charcoal', printer, 0, 0, 0, 1.2, 0.8, 0.9, 0.03);
  kit.round('ceramic', printer, 0, 0.8, 0, 1.15, 0.5, 0.85, 0.05, null, '#77839a');
  kit.box('black', printer, 0, 1.0, 0.44, 0.8, 0.07, 0.02);
  kit.box('ceramic', printer, 0, 0.98, 0.55, 0.6, 0.02, 0.35, [0.15, 0, 0], '#aebccd');
  kit.box('led', printer, 0.4, 1.31, 0.25, 0.22, 0.015, 0.14, null, dim(PALETTE.cyan, 0.6));
  const cooler = within(BACK, 13.7, 0, 0.7);
  kit.round('charcoal', cooler, 0, 0, 0, 0.62, 1.3, 0.62, 0.05, null, '#98a5ba');
  kit.cyl('glass', cooler, 0, 1.3, 0, 0.25, 0.62, null, '#7fd6ff');
  kit.cyl('glass', cooler, 0, 1.32, 0, 0.23, 0.42, null, '#3aa9ff');
  kit.box('black', cooler, 0, 0.85, 0.3, 0.36, 0.25, 0.06);
  posterOn(office, BACK, 13.7, 3.5, 2, 1.7);

  // Left wall: bookshelf, clock, posters, fire point, wall monitor
  const shelf = within(LEFT, -7.9, 0, 0.42);
  const random = tex.makeRandom(64);
  for (const y of [0, 0.85, 1.7, 2.5]) kit.box('walnut', shelf, 0, y, 0, 2.9, 0.07, 0.7);
  for (const x of [-1.45, 1.45]) kit.box('walnut', shelf, x, 0, 0, 0.07, 2.57, 0.7);
  kit.box('black', shelf, 0, 0, -0.33, 2.9, 2.5, 0.04);
  const spines = ['#6c3350', '#2d5d72', '#8b6a34', '#44506c', '#5a4689', '#355f4b', '#8a95a8'];
  for (const y of [0.07, 0.92, 1.77]) {
    for (let x = -1.34; x < 1.25;) {
      const w = 0.06 + random() * 0.08;
      if (random() > 0.12) kit.box('ceramic', shelf, x + w / 2, y, 0.02, w - 0.01, 0.42 + random() * 0.24, 0.42, null, spines[Math.floor(random() * spines.length)]);
      x += w;
    }
  }
  wallClock(office, LEFT, -7.9, 3.7, PALETTE.magenta);
  plant(office, -29, -8.9, 1, 61);
  kit.cyl('red', LEFT, -12.35, 0.55, 0.2, 0.13, 0.62);
  kit.cyl('black', LEFT, -12.35, 1.17, 0.2, 0.05, 0.14);
  const fire = tex.plate([{ text: '消火器', y: 64, size: 84, color: '#fff1ee', weight: 800 }], { width: 320, bg: '#b3242e' });
  addPanel(office, 'sign:fire', within(LEFT, -12.35, 1.85, 0.03), 0.62, 0.25, fire, { brightness: 0.9 });

  // District signs on the four columns
  const districts = [['渋谷', 'SHIBUYA', '#7b5cff'], ['新宿', 'SHINJUKU', PALETTE.magenta], ['秋葉原', 'AKIHABARA', PALETTE.cyan], ['六本木', 'ROPPONGI', PALETTE.amber]];
  districts.forEach(([jp, en, color], i) => {
    const [x, z] = COLUMNS[i];
    const sign = tex.plate([
      { text: jp, y: 88, size: 92, color: '#eaf2fb', weight: 800 },
      { text: en, y: 172, size: 34, color, weight: 700 },
    ], { width: 288, height: 224, bg: '#0d1526', border: color });
    kit.box('black', null, x, 2.3, z + 0.49, 1.08, 0.86, 0.06);
    addPanel(office, `district:${en}`, frame(x, 2.73, z + 0.53), 1, 0.78, sign, { brightness: 0.95 });
  });

  // Wall monitors on the lounge wall's rear face, seen from the walkway side when orbiting
  const rear = frame(20, 0, 6.93, Math.PI);
  kit.round('black', rear, 0, 1.9, 0.05, 2.5, 1.5, 0.12, 0.03);
  surface(office, 'corridor-monitor', within(rear, 0, 2.65, 0.12), 2.36, 1.33, { pixels: 512 });

  // Plants near the walkways
  plant(office, 17.3, 5.6, 1.1, 71);
  plant(office, -18.4, 7, 0.95, 72);
  plant(office, 10, -19, 1, 73);
  plant(office, -3.9, -18.9, 1, 74);
  plant(office, 8.3, 18.9, 1, 75);
  plant(office, -2, 18.9, 0.9, 76);

  // Neon on a free-standing blade sign by the front walkway
  const blade = frame(11.6, 0, 17.6);
  kit.box('steel', blade, 0, 0, 0, 1.4, 0.1, 0.9);
  kit.box('black', blade, 0, 0.1, 0, 1, 3.5, 0.24);
  addPanel(office, 'neon:東京', within(blade, 0, 1.9, 0.13), 0.95, 3.1, tex.plate([
    { text: '東', y: 100, size: 150, color: '#ffc2de', weight: 800 },
    { text: '京', y: 270, size: 150, color: '#ffc2de', weight: 800 },
    { text: '電脳', y: 430, size: 78, color: PALETTE.cyan, weight: 800 },
    { text: 'NEON TOKYO', y: 520, size: 28, color: '#aebccd', weight: 700 },
  ], { width: 184, height: 600, bg: '#1a0c1c', border: PALETTE.magenta }), { brightness: 1.15 });
  kit.pool(blade, 0, 0.05, 1.3, 4.4, 4, PALETTE.magenta, 0.4);
}

export function buildZones(office) {
  buildDesks(office);
  buildDirectors(office);
  buildPods(office);
  buildEngineRoom(office);
  buildWarRoom(office);
  buildLounge(office);
  buildEntrance(office);
  buildDetails(office);
}
