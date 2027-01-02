// Reusable furniture. Each function takes a parent matrix from frame() and adds
// instances to the kit; only screens and signs are meshes of their own.
import * as THREE from 'three';
import { PALETTE } from './config.js';
import { frame } from './kit.js';
import * as tex from './textures.js';

const MUGS = ['#3f4b63', '#8f9db3', '#6d3f5c', '#2f6f7d', '#a3713f'];
const _m = new THREE.Matrix4();

/** Frame nested inside another frame. */
export function within(parent, x, y, z, rotationY = 0) {
  return frame(x, y, z, rotationY).premultiply(parent);
}

function placeMesh(office, mesh, matrix) {
  mesh.matrixAutoUpdate = false;
  mesh.matrix.copy(matrix);
  office.scene.add(mesh);
  return mesh;
}

/**
 * An updatable screen. Draw on `ctx`, then call `update()`.
 * Every screen has its own canvas and CanvasTexture.
 */
export function addScreen(office, name, matrix, width, height, {
  pixels = 256, accent = PALETTE.cyan, label = 'STANDBY', brightness = 1.5, paint = null,
} = {}) {
  const [canvas, ctx] = tex.makeCanvas(pixels, Math.round((pixels * height) / width));
  (paint ?? tex.paintIdleScreen)(ctx, accent, label);
  const texture = tex.canvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({ map: texture });
  material.color.setScalar(brightness);
  const mesh = new THREE.Mesh(office.screenGeometry, material);
  mesh.name = name;
  placeMesh(office, mesh, matrix.clone().scale(new THREE.Vector3(width, height, 1)));
  return { name, mesh, canvas, ctx, texture, update: () => { texture.needsUpdate = true; } };
}

/** A lit or printed panel using a ready-made texture. */
export function addPanel(office, name, matrix, width, height, texture, {
  brightness = 1, lit = true, transparent = false,
} = {}) {
  const material = lit
    ? new THREE.MeshBasicMaterial({ map: texture, transparent, depthWrite: !transparent })
    : new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 });
  material.color.setScalar(brightness);
  const mesh = new THREE.Mesh(office.screenGeometry, material);
  mesh.name = name;
  return placeMesh(office, mesh, matrix.clone().scale(new THREE.Vector3(width, height, 1)));
}

/** Neon lettering with its glow on the wall behind. Faces local +z. */
export function neonSign(office, parent, text, color, x, y, z, size, vertical = false) {
  const map = tex.neonText(text, color, vertical);
  const h = vertical ? size * [...text].length : size;
  const w = h * map.userData.aspect;
  addPanel(office, `neon:${text}`, within(parent, x, y, z), w, h, map, { transparent: true, brightness: 1.1 });
  const tint = new THREE.Color(color).multiplyScalar(0.3);
  office.kit.add('plane', 'pool', parent, [x, y, z - 0.05], [w * 2.1 + 1, h * 1.5 + 1, 1], null, tint);
  office.kit.pool(parent, x, 0.05, z + 1.1, w * 1.4 + 1.5, 2.6, color, 0.16);
}

export function officeChair({ kit }, parent, accent, executive = false) {
  const s = executive ? 1.16 : 1;
  const m = within(parent, 0, 0, 0);
  const fabric = executive ? 'leather' : 'fabric';
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    kit.box('black', m, Math.sin(a) * 0.2 * s, 0.06, Math.cos(a) * 0.2 * s, 0.07, 0.05, 0.42 * s, [0, a, 0]);
  }
  kit.cyl('metal', m, 0, 0.1, 0, 0.05, 0.42);
  kit.round(fabric, m, 0, 0.5, 0, 0.72 * s, 0.13, 0.68 * s, 0.06);
  kit.round(fabric, m, 0, 0.72, 0.33 * s, 0.66 * s, executive ? 1.05 : 0.74, 0.11, 0.05, [0.12, 0, 0]);
  kit.box('led', m, 0, 0.9, 0.33 * s + 0.075, 0.3 * s, 0.03, 0.02, [0.12, 0, 0], new THREE.Color(accent).multiplyScalar(0.55));
  for (const side of [-1, 1]) {
    kit.box('black', m, side * 0.38 * s, 0.62, 0.05, 0.05, 0.2, 0.05);
    kit.box('black', m, side * 0.38 * s, 0.82, 0, 0.08, 0.04, 0.4);
  }
}

export function mug({ kit }, parent, x, y, z, index = 0) {
  const color = MUGS[index % MUGS.length];
  kit.cyl('ceramic', parent, x, y, z, 0.055, 0.13, null, color);
  kit.add('handle', 'ceramic', parent, [x + 0.065, y + 0.065, z], [0.035, 0.035, 0.035], null, color);
}

export function deskLamp({ kit }, parent, x, y, z) {
  kit.cyl('black', parent, x, y, z, 0.11, 0.03);
  kit.box('gold', parent, x, y, z, 0.03, 0.5, 0.03, [0, 0, 0]);
  kit.box('gold', parent, x, y + 0.49, z + 0.13, 0.03, 0.03, 0.3);
  kit.add('cone', 'black', parent, [x, y + 0.46, z + 0.27], [0.13, 0.13, 0.13]);
  kit.cyl('led', parent, x, y + 0.385, z + 0.27, 0.095, 0.02, null, '#ffc878');
  kit.pool(parent, x, y + 0.012, z + 0.24, 1.5, 1.05, PALETTE.amber, 0.5);
}

function monitorStand({ kit }, parent, width, height) {
  kit.cyl('black', parent, 0, 0, 0, 0.14, 0.02);
  kit.box('metal', parent, 0, 0, -0.05, 0.06, 0.34, 0.04);
  kit.round('black', parent, 0, 0.22, 0, width + 0.06, height + 0.06, 0.06, 0.02);
}

/**
 * A complete workstation from a layout record. Adds the runtime fields that later
 * features need: `anchor`, `seatAnchor` and `monitors`.
 */
export function workstation(office, desk, accent, index) {
  const { kit, scene } = office;
  const { width: w, depth: d, role } = desk;
  const senior = role === 'director' || role === 'lead' || role === 'owner';
  const m = frame(desk.position.x, desk.position.y, desk.position.z, desk.rotationY);
  const top = 0.95;
  const wood = role === 'director' ? 'walnutDark' : 'walnut';

  // Desk body
  kit.round(senior ? wood : 'charcoal', m, 0, top - 0.08, 0, w, 0.08, d, 0.03);
  kit.box('steel', m, 0, top - 0.14, 0, w - 0.1, 0.06, d - 0.12);
  if (role === 'director') {
    for (const side of [-1, 1]) kit.round(wood, m, side * (w / 2 - 0.35), 0.06, 0, 0.6, top - 0.2, d - 0.15, 0.03);
    kit.box(wood, m, 0, 0.3, -d / 2 + 0.1, w - 1.2, top - 0.44, 0.06);
    for (const side of [-1, 1]) for (const y of [0.3, 0.56]) kit.box('gold', m, side * (w / 2 - 0.35), y, d / 2 - 0.06, 0.24, 0.025, 0.03);
  } else {
    for (const side of [-1, 1]) {
      kit.box('steel', m, side * (w / 2 - 0.08), 0, 0, 0.06, 0.05, d - 0.1);
      for (const z of [-1, 1]) kit.box('steel', m, side * (w / 2 - 0.08), 0, z * (d / 2 - 0.1), 0.06, top - 0.1, 0.06);
    }
    kit.box('black', m, 0, 0.42, -d / 2 + 0.08, w - 0.3, 0.4, 0.03);
    kit.round('charcoal', m, w / 2 - 0.34, 0.08, 0.04, 0.38, 0.62, d - 0.3, 0.02); // drawers
    for (const y of [0.3, 0.5]) kit.box('metal', m, w / 2 - 0.34, y, d / 2 - 0.1, 0.18, 0.02, 0.02);
  }
  // Department colour: a thin strip under the back edge, and its light on the floor.
  kit.box('led', m, 0, top - 0.13, -d / 2 + 0.01, w - 0.3, 0.025, 0.02, null, new THREE.Color(accent).multiplyScalar(0.8));
  kit.pool(m, 0, 0.045, -d / 2, w * 1.15, 1.3, accent, 0.11);

  // Desktop items
  kit.round('black', m, 0, top, d * 0.2, 0.62, 0.03, 0.2, 0.012);
  kit.box('metal', m, 0, top + 0.03, d * 0.2, 0.56, 0.008, 0.15);
  kit.box('black', m, 0.5, top, d * 0.2, 0.26, 0.008, 0.26);
  kit.round('metal', m, 0.5, top + 0.008, d * 0.2, 0.07, 0.035, 0.12, 0.016);
  const mugParts = kit.record(() => mug(office, m, -0.56, top, d * 0.22, index));
  if (senior) deskLamp(office, m, -w / 2 + 0.24, top, -0.16);
  if (role === 'lead') kit.round('charcoal', m, w / 2 - 0.25, top, 0.18, 0.26, 0.05, 0.34, 0.01); // document tray

  // Monitors: screens face the sitter (+z)
  const monitors = [];
  const sw = desk.monitors === 2 ? 0.92 : 1.02;
  const sh = sw * 0.5625;
  for (let i = 0; i < desk.monitors; i++) {
    const side = desk.monitors === 2 ? i * 2 - 1 : 0;
    const mount = within(m, side * 0.5, top, -d * 0.2, -side * 0.2);
    monitorStand(office, mount, sw, sh);
    monitors.push(addScreen(
      office, `monitor:${desk.id}:${i}`, within(mount, 0, 0.25 + sh / 2, 0.034), sw, sh,
      { pixels: 512, accent: (index + i) % 3 === 0 ? PALETTE.violet : PALETTE.cyan },
    ));
  }

  const chair = kit.record(() => officeChair(office, frame(desk.seat.x, desk.seat.y, desk.seat.z, desk.rotationY), accent, role === 'director' || role === 'owner'));

  // Empty anchors for later features.
  const anchor = new THREE.Object3D();
  anchor.name = `desk:${desk.id}`;
  anchor.applyMatrix4(m);
  const seatAnchor = new THREE.Object3D();
  seatAnchor.name = `seat:${desk.id}`;
  seatAnchor.position.set(0, 0.63, anchor.worldToLocal(new THREE.Vector3(desk.seat.x, desk.seat.y, desk.seat.z)).z);
  anchor.add(seatAnchor);
  scene.add(anchor);

  return {
    ...desk,
    position: new THREE.Vector3(desk.position.x, desk.position.y, desk.position.z),
    facing: new THREE.Vector3(desk.facing.x, desk.facing.y, desk.facing.z),
    seat: new THREE.Vector3(desk.seat.x, desk.seat.y, desk.seat.z),
    anchor,
    seatAnchor,
    monitors,
    chair, // kit instances, so the chair can roll
    mug: { parts: mugParts, color: MUGS[index % MUGS.length] },
  };
}

/** Steel-framed smoked glass along local x, from x0 to x1. */
export function glassWall({ kit }, parent, x0, x1, height, edge, { baseY = 0 } = {}) {
  const w = x1 - x0;
  const mid = (x0 + x1) / 2;
  const panes = Math.max(1, Math.round(w / 2.1));
  kit.box('glass', parent, mid, baseY + 0.08, 0, w, height - 0.14, 0.05);
  kit.box('steel', parent, mid, baseY, 0, w, 0.1, 0.16);
  kit.box('steel', parent, mid, baseY + height - 0.1, 0, w, 0.1, 0.14);
  for (let i = 0; i <= panes; i++) kit.box('steel', parent, x0 + (w * i) / panes, baseY, 0, 0.08, height, 0.12);
  if (edge) {
    kit.box('led', parent, mid, baseY + height, 0, w, 0.025, 0.04, null, new THREE.Color(edge).multiplyScalar(0.75));
    kit.pool(parent, mid, baseY + 0.04, 0, w * 1.05, 1.8, edge, 0.16);
  }
}

export function plant({ kit }, x, z, scale = 1, seed = 1, y = 0) {
  const random = tex.makeRandom(seed);
  const m = frame(x, y, z, random() * 6);
  kit.cyl('charcoal', m, 0, 0, 0, 0.3 * scale, 0.5 * scale);
  kit.cyl('soil', m, 0, 0.5 * scale, 0, 0.26 * scale, 0.02);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const tilt = 0.25 + random() * 0.75;
    const len = (0.8 + random() * 0.8) * scale;
    _m.makeRotationY(a).setPosition(0, 0.5 * scale, 0).premultiply(m);
    kit.add('leaf', 'leaf', _m.clone(), [0, (Math.cos(tilt) * len) / 2, (Math.sin(tilt) * len) / 2],
      [0.13 * scale, len, 0.035 * scale], [tilt, 0, 0], ['#3f8a62', '#2f6b4b', '#4b9a70'][i % 3]);
  }
}

export function posterOn(office, parent, x, y, index, height = 1.9) {
  const w = height / 1.5;
  office.kit.box('black', parent, x, y - height / 2 - 0.05, 0.03, w + 0.1, height + 0.1, 0.05);
  addPanel(office, `poster:${index}`, within(parent, x, y, 0.062), w, height, tex.poster(index), { brightness: 0.62 });
}

export function vendingMachine(office, parent, x, z, accent) {
  const m = within(parent, x, 0, z);
  office.kit.round('black', m, 0, 0, 0, 1.25, 2.5, 0.95, 0.05);
  addPanel(office, 'vending-front', within(m, 0, 1.3, 0.48), 1.12, 2.1, tex.vendingFront(accent), { brightness: 0.95 });
  office.kit.pool(m, 0, 0.05, 1.25, 2.3, 2.3, accent, 0.3);
}

const TOKYO = { timeZone: 'Asia/Tokyo', label: '東京 TOKYO' };
export const KUALA_LUMPUR = { timeZone: 'Asia/Kuala_Lumpur', label: 'KUALA LUMPUR' };

/** Wall clock showing the real time in a city, repainted once a minute. */
export function wallClock(office, parent, x, y, color = PALETTE.cyan, { timeZone, label } = TOKYO) {
  office.kit.round('black', parent, x, y - 0.33, 0.07, 1.5, 0.66, 0.12, 0.04);
  const time = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit' });
  const paint = (ctx) => {
    const { width, height } = ctx.canvas;
    ctx.fillStyle = '#070a12';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${height * 0.6}px ui-monospace, Menlo, Consolas, monospace`;
    ctx.fillText(time.format(new Date()), width / 2, height * 0.42);
    ctx.font = `600 ${height * 0.2}px ${tex.JP_FONT}`;
    ctx.fillText(label, width / 2, height * 0.84);
  };
  const screen = addScreen(office, `clock:${timeZone}`, within(parent, x, y, 0.135), 1.38, 0.55, { paint, brightness: 1.1 });
  office.clocks.push(() => { paint(screen.ctx); screen.update(); });
}

/** Sign hung on two cables from a short steel rail, turned to face the default camera. */
export function hangingSign(office, name, x, z, texture, height, color, y = 4.3, rotationY = Math.PI / 4) {
  const { kit } = office;
  const width = height * texture.userData.aspect;
  const m = frame(x, y, z, rotationY);
  kit.box('steel', m, 0, 2.2, 0, width * 0.9, 0.12, 0.16);
  for (const side of [-1, 1]) kit.cyl('black', m, side * width * 0.38, height / 2, 0, 0.018, 2.25 - height / 2);
  kit.round('black', m, 0, -height / 2 - 0.05, 0, width + 0.12, height + 0.1, 0.14, 0.03);
  addPanel(office, name, within(m, 0, 0, 0.075), width, height, texture, { brightness: 1.05 });
  kit.box('led', m, 0, -height / 2 - 0.085, 0, width, 0.03, 0.06, null, new THREE.Color(color).multiplyScalar(0.9));
}
