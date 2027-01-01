// Architecture: slab, floors, walls, windows, ceiling structure, city and rain.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROOM, PALETTE } from './config.js';
import { DEPARTMENTS } from './roster.js';
import { frame } from './kit.js';
import * as tex from './textures.js';

const HALF_W = ROOM.width / 2;
const HALF_D = ROOM.depth / 2;
const H = ROOM.wallHeight;
const SILL = 1;
const HEAD = 4.7;

/** Box whose texture coordinates follow world size, so textures do not stretch. */
function tiledBox(x, y, z, w, h, d, tile, matrix) {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.attributes.uv;
  const sizes = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < uv.count; i++) {
    const [su, sv] = sizes[Math.floor(i / 4)];
    uv.setXY(i, (uv.getX(i) * su + x) / tile, (uv.getY(i) * sv + y) / tile);
  }
  geometry.translate(x, y + h / 2, z);
  if (matrix) geometry.applyMatrix4(matrix);
  return geometry;
}

function addMerged(scene, name, geometries, material, { cast = true, receive = true } = {}) {
  const mesh = new THREE.Mesh(mergeGeometries(geometries), material);
  mesh.name = name;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  mesh.matrixAutoUpdate = false;
  scene.add(mesh);
  return mesh;
}

/** Flat floor area from [minX, maxX, minZ, maxZ]. */
function floorArea([x0, x1, z0, z1], y, tile) {
  const geometry = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2);
  geometry.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / tile, -position.getZ(i) / tile);
  return geometry;
}

// Steel walkways joining the areas, then the two fully metal zones.
const METAL_FLOORS = [
  [-30, 21, -9.9, -8.45],
  [-30, 14, 7.65, 9.25],
  [18.3, 21, -8.45, 7],
  [21, 30, -9.9, 6.2],
  [-30, -14.5, 9.25, 20],
];

const RING_WIDTH = 1.5;

function buildFloor({ scene, kit, materials }) {
  addMerged(scene, 'floor-slab', [
    tiledBox(0, -ROOM.slabThickness, 0, ROOM.width + 1, ROOM.slabThickness - 0.02, ROOM.depth + 1, 6),
  ], materials.concrete);
  addMerged(scene, 'floor-walnut', [floorArea([-HALF_W, HALF_W, -HALF_D, HALF_D], 0, 8)], materials.floorWood, { cast: false });
  addMerged(scene, 'floor-metal', METAL_FLOORS.map((area) => floorArea(area, 0.012, 4)), materials.floorMetal, { cast: false });
  // Ring walkway around the largest pod, joining the straight ones.
  const hub = DEPARTMENTS[0];
  const ring = new THREE.RingGeometry(hub.radius, hub.radius + RING_WIDTH, 96).rotateX(-Math.PI / 2);
  ring.translate(hub.center[0], 0.016, hub.center[1]);
  const at = ring.attributes.position;
  for (let i = 0; i < at.count; i++) ring.attributes.uv.setXY(i, at.getX(i) / 4, -at.getZ(i) / 4);
  addMerged(scene, 'floor-ring', [ring], materials.floorMetal, { cast: false });

  // Steel trim on the two cut edges, with an underside glow so the slab reads as floating.
  kit.box('steel', null, 0, -0.5, HALF_D + 0.55, ROOM.width + 1.3, 0.55, 0.14);
  kit.box('steel', null, HALF_W + 0.55, -0.5, 0, 0.14, 0.55, ROOM.depth + 1.3);
  kit.box('led', null, 0, -1.3, HALF_D + 0.54, ROOM.width - 6, 0.05, 0.05, null, '#0a5f78');
  kit.box('led', null, HALF_W + 0.54, -1.3, 0, 0.05, 0.05, ROOM.depth - 6, null, '#5c1f58');

  DEPARTMENTS.forEach((dept, i) => {
    const material = new THREE.MeshStandardMaterial({ map: tex.rug(dept.color, 200 + i), roughness: 0.96 });
    const rug = new THREE.Mesh(new THREE.CircleGeometry(dept.radius, 64).rotateX(-Math.PI / 2), material);
    rug.name = `rug:${dept.id}`;
    rug.position.set(dept.center[0], 0.03, dept.center[1]);
    rug.receiveShadow = true;
    scene.add(rug);
    kit.disc('black', null, dept.center[0], 0, dept.center[1], dept.radius + 0.05, 0.025);
  });
}

// Along each wall, `x` is the wall's own axis: left to right as seen from inside.
const BACK_WINDOWS = [[-29, -21.9], [-20.9, -13.7], [-12, -3.4], [2.4, 11.2]];
const LEFT_WINDOWS = [[-3.6, 8.9], [11, 18.9]];
export const DOOR = { z: 14.8, width: 3.4, height: 4 };

/** Builds one wall in local space: x along the wall, +z into the room. */
function buildWall(office, name, length, windows, matrix, door = null) {
  const { scene, kit, materials } = office;
  const t = ROOM.wallThickness;
  const parts = [];
  const solid = (x0, x1, y0, y1) => {
    // Full-height piers catch light from a strip hidden behind the cable tray.
    if (y1 - y0 === H && x1 - x0 > 0.5) kit.wash(matrix, (x0 + x1) / 2, 5.3, 0.03, x1 - x0, 4.6, PALETTE.violet, 0.2);
    if (x1 - x0 > 0.01) parts.push(tiledBox((x0 + x1) / 2, y0, -t / 2, x1 - x0, y1 - y0, t, 6, matrix));
  };
  const openings = [...windows.map(([a, b]) => ({ a, b, y0: SILL, y1: HEAD }))];
  if (door) openings.push({ a: door[0], b: door[1], y0: 0, y1: DOOR.height });
  openings.sort((p, q) => p.a - q.a);

  let cursor = -length / 2;
  for (const { a, b, y0, y1 } of openings) {
    solid(cursor, a, 0, H);
    if (y0 > 0) solid(a, b, 0, y0);
    solid(a, b, y1, H);
    cursor = b;
  }
  solid(cursor, length / 2, 0, H);
  addMerged(scene, name, parts, materials.concrete);

  for (const [a, b] of windows) {
    const w = b - a;
    const mid = (a + b) / 2;
    kit.box('window', matrix, mid, SILL, -t / 2, w, HEAD - SILL, 0.06);
    kit.box('steel', matrix, mid, SILL - 0.06, 0.02, w + 0.24, 0.12, t + 0.22);
    kit.box('steel', matrix, mid, HEAD - 0.06, -t / 2, w + 0.24, 0.14, t + 0.12);
    const panes = Math.max(3, Math.round(w / 1.8));
    for (let i = 0; i <= panes; i++) {
      kit.box('steel', matrix, a + (w * i) / panes, SILL, -t / 2, 0.09, HEAD - SILL, 0.16);
    }
    kit.box('steel', matrix, mid, 3.55, -t / 2, w, 0.07, 0.14); // transom, like a shoji rail
    // City light spilling in: cool violet on the sill and floor.
    kit.pool(matrix, mid, 0.05, 1.9, w * 1.15, 4.6, PALETTE.violet, 0.13);
  }
  // Skirting and steel coping.
  for (const [a, b] of door ? [[-length / 2, door[0]], [door[1], length / 2]] : [[-length / 2, length / 2]]) {
    kit.box('black', matrix, (a + b) / 2, 0, 0.05, b - a, 0.28, 0.1);
  }
  kit.box('steel', matrix, 0, H, -t / 2, length + t, 0.14, t + 0.14);
}

/** Cooling pipes, cable tray, duct and electrical panels on the two standing walls. */
function buildServices({ kit }) {
  const back = frame(0, 0, -HALF_D);
  const left = frame(-HALF_W, 0, 0, Math.PI / 2);

  for (const [matrix, length] of [[back, ROOM.width], [left, ROOM.depth]]) {
    // Cable tray: two rails, rungs, and three cable bundles.
    const y = 5.35;
    for (const z of [0.3, 0.72]) kit.box('metal', matrix, 0, y, z, length - 1.2, 0.12, 0.04);
    for (let x = -length / 2 + 1; x < length / 2 - 0.6; x += 1.2) kit.box('metal', matrix, x, y, 0.51, 0.06, 0.04, 0.42);
    kit.box('black', matrix, 0, y + 0.05, 0.44, length - 1.4, 0.09, 0.1);
    kit.box('black', matrix, 0, y + 0.05, 0.6, length - 1.4, 0.07, 0.07);
    for (let x = -length / 2 + 2; x < length / 2; x += 6) kit.box('steel', matrix, x, y - 0.14, 0.36, 0.1, 0.14, 0.72);
  }

  // Ventilation duct along the back wall, with flanges and grilles.
  const turn = [0, 0, Math.PI / 2];
  kit.add('cyl', 'aluminium', back, [-6, 6.35, 1.35], [0.36, 41, 0.36], turn, '#6b7484');
  for (let x = -25; x <= 13; x += 3.8) {
    kit.add('cyl', 'metal', back, [x, 6.35, 1.35], [0.42, 0.1, 0.42], turn);
    kit.box('steel', back, x, 6.3, 0.66, 0.08, 0.1, 1.3);
  }
  for (const x of [-10, 2, 12]) {
    kit.box('metal', back, x, 5.72, 1.35, 1.3, 0.3, 0.7);
    for (let i = 0; i < 4; i++) kit.box('black', back, x, 5.77 + i * 0.06, 1.71, 1.1, 0.025, 0.02);
  }

  // Water and sprinkler pipes down the solid part of the left wall.
  for (const [x, tint] of [[-6, '#8d97a6'], [-5.7, '#8d97a6'], [-5.35, '#b05a3c']]) {
    kit.cyl('aluminium', left, x, 0, 0.16, 0.07, 5.3, null, tint);
    for (const y of [1.2, 3.1, 4.8]) kit.box('steel', left, x, y, 0.1, 0.24, 0.08, 0.2);
  }
  kit.add('handle', 'red', left, [-5.35, 2.1, 0.34], [0.14, 0.14, 0.14]);

  // Electrical panels.
  const panels = [[left, -4.55, 1.5], [left, 9.9, 1.6], [back, 11.9, 1.6]];
  for (const [matrix, x, y] of panels) {
    kit.round('metal', matrix, x, y, 0.13, 0.9, 1.2, 0.24, 0.03);
    kit.box('black', matrix, x, y + 0.8, 0.26, 0.5, 0.2, 0.02);
    kit.box('led', matrix, x - 0.28, y + 0.55, 0.26, 0.06, 0.06, 0.02, null, '#2bd9a0');
    kit.box('led', matrix, x - 0.14, y + 0.55, 0.26, 0.06, 0.06, 0.02, null, PALETTE.amber);
    kit.cyl('metal', matrix, x + 0.2, y + 1.2, 0.12, 0.04, 5.35 - y - 1.2 > 0 ? 5.35 - y - 1.2 : 0.05);
  }
}

// Placed so that, in the default view, no column or beam crosses a pod.
export const COLUMNS = [[-12.4, -8.6], [5.6, -9.8], [-17.6, 8.4], [13.2, 8.6]];

/** Columns and exposed beams. There is no ceiling, so the camera sees in. */
function buildFrame({ kit, scene, materials }) {
  addMerged(scene, 'columns', COLUMNS.map(([x, z]) => tiledBox(x, 0, z, 0.8, H, 0.8, 6)), materials.concrete);

  /** I-beam centred on x/z. */
  const beam = (x, z, length, alongX) => {
    const part = (y, thickness, h) => kit.box('steel', null, x, y, z, alongX ? length : thickness, h, alongX ? thickness : length);
    part(H, 0.3, 0.07);
    part(H + 0.07, 0.09, 0.24);
    part(H + 0.31, 0.3, 0.07);
  };

  for (const [x, z] of COLUMNS) {
    kit.box('steel', null, x, 0, z, 1, 0.5, 1);
    kit.box('steel', null, x, H - 0.4, z, 1.05, 0.4, 1.05);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) kit.box('steel', null, x + dx * 0.4, 0, z + dz * 0.4, 0.1, H, 0.1);
    beam(x, z, 2.6, true); // cut beam ends
    beam(x, z, 2.6, false);
  }
  for (const [x, z] of COLUMNS.slice(0, 2)) beam(x, (-HALF_D + z) / 2, HALF_D + z, false);
  beam((-HALF_W - 17.6) / 2, 8.4, HALF_W - 17.6, true);
  for (const x of [-26, -19, 12.4]) beam(x, -HALF_D + 1, 2, false); // stubs on the back wall
  for (const z of [-14, -3]) beam(-HALF_W + 1, z, 2, true);

  for (const [x, z, drop] of [[-12.2, -13, 1.2], [5.8, -12, 0.9], [-22, 8.5, 1], [13.4, 9.5, 1.3]]) { // loose cables
    kit.cyl('black', null, x, H - drop, z, 0.025, drop);
    kit.cyl('black', null, x + 0.16, H - drop * 0.6, z + 0.1, 0.02, drop * 0.6);
  }
}

/** Skyline outside the two standing walls: one merged mesh, unlit, fading into fog. */
function buildCity({ scene }) {
  const random = tex.makeRandom(2049);
  const facade = tex.cityFacade();
  const boxes = [];
  const top = new THREE.Color();
  const tint = ['#b9c6ff', '#ffc7e6', '#a9e6ff', '#ffe0bd', '#cdbcff'].map((c) => new THREE.Color(c));

  const tower = (x, z, w, d, topY, bright) => {
    const bottomY = -24;
    const h = topY - bottomY;
    const geometry = new THREE.BoxGeometry(w, h, d);
    const { uv, position } = geometry.attributes;
    const offset = Math.floor(random() * 16) / 16;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);
      const roof = face === 2 || face === 3;
      const across = face < 2 ? d : w;
      if (roof) uv.setXY(i, 0.001, 0.001);
      else uv.setXY(i, uv.getX(i) * (Math.round(across) / 7) + offset, uv.getY(i) * (h / 14));
    }
    const colors = new Float32Array(position.count * 3);
    top.copy(tint[Math.floor(random() * tint.length)]).multiplyScalar(bright);
    for (let i = 0; i < position.count; i++) {
      const k = position.getY(i) > 0 ? 1 : 0; // fades to nothing at street level
      colors.set([top.r * k, top.g * k, top.b * k], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.translate(x, bottomY + h / 2, z);
    boxes.push(geometry);
    return topY;
  };

  for (let row = 0; row < 5; row++) {
    const away = 9 + row * 9;
    for (let s = -44; s < 42; s += 5.5 + random() * 2) {
      const size = () => 3.4 + random() * 2.6;
      // Nearer rows stay below the window heads; further rows rise above the wall.
      const height = () => -3 + row * 1.9 + random() * (5 + row * 2.2);
      const bright = 0.72 - row * 0.05;
      tower(s + random() * 2, -HALF_D - away - random() * 3, size(), size(), height(), bright);
      if (s * 0.9 < 30) tower(-HALF_W - away - random() * 3, s * 0.9 + random() * 2, size(), size(), height(), bright);
    }
  }
  const material = new THREE.MeshBasicMaterial({ map: facade, vertexColors: true });
  addMerged(scene, 'city', boxes, material, { cast: false, receive: false });

  // Distant vertical shop signs.
  const signs = [['電脳街', PALETTE.magenta, -27, -33], ['ラーメン', PALETTE.amber, -9, -31], ['カラオケ', PALETTE.cyan, 7, -32], ['薬局', '#20D69A', 17, -35]];
  for (const [text, color, x, z] of signs) {
    const map = tex.neonText(text, color, true);
    const h = [...text].length * 1.5;
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(h * map.userData.aspect, h),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: '#b0b0b0' }),
    );
    sign.name = `city-sign:${text}`;
    sign.position.set(x, 0.6, z);
    sign.rotation.y = 0.35;
    scene.add(sign);
  }

  // Low blue-purple haze between the towers.
  const haze = new THREE.MeshBasicMaterial({
    map: tex.glowTexture(), color: '#2a2468', transparent: true, opacity: 0.5,
    depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  for (const [x, z, w, turn] of [[-5, -42, 110, 0], [-52, 2, 90, Math.PI / 2]]) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, 44), haze);
    plane.name = 'city-haze';
    plane.position.set(x, 0, z);
    plane.rotation.y = turn;
    scene.add(plane);
  }
}

/** Rain outside both walls. Falls in the vertex shader, so it costs one draw call. */
function buildRain({ scene, tickers }) {
  const random = tex.makeRandom(77);
  const COUNT = 2200;
  const positions = new Float32Array(COUNT * 6);
  const ends = new Float32Array(COUNT * 2);
  for (let i = 0; i < COUNT; i++) {
    const away = 1.2 + random() ** 1.5 * 20;
    const backWall = random() < 0.6;
    const x = backWall ? -44 + random() * 76 : -HALF_W - away;
    const z = backWall ? -HALF_D - away : -32 + random() * 54;
    const y = random() * 30;
    positions.set([x, y, z, x, y, z], i * 6);
    ends.set([0, 0.7 + random() * 0.9], i * 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, color: { value: new THREE.Color('#9cc4ff') } },
    vertexShader: `
      attribute float end;
      uniform float time;
      varying float fade;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - time * 17.0, 30.0) - 16.0 + end;
        p.x += end * 0.07;
        fade = end > 0.0 ? 0.11 : 0.01;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 color;
      varying float fade;
      void main() { gl_FragColor = vec4(color, fade); }`,
  });
  const rain = new THREE.LineSegments(geometry, material);
  rain.name = 'rain';
  rain.frustumCulled = false;
  scene.add(rain);
  tickers.add((time) => { material.uniforms.time.value = time; });
}

export function buildShell(office) {
  buildFloor(office);
  buildWall(office, 'wall-back', ROOM.width, BACK_WINDOWS, frame(0, 0, -HALF_D));
  // On the left wall the local axis runs towards -z.
  buildWall(office, 'wall-left', ROOM.depth, LEFT_WINDOWS, frame(-HALF_W, 0, 0, Math.PI / 2),
    [-DOOR.z - DOOR.width / 2, -DOOR.z + DOOR.width / 2]);
  buildServices(office);
  buildFrame(office);
  buildCity(office);
  buildRain(office);
}
