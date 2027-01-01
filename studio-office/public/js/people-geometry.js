// Low-poly body parts, clothing and hair. Every shape is built once and shared by all
// characters. Parts are modelled in the space of the bone that carries them, facing -z.
// Colour = vertex shade x per-character tint, so one material covers skin, cloth and hair.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, cos, sin, sign, abs, max, min } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Bone lengths and joint positions, in world units for a person of average height. */
export const BODY = {
  thigh: 0.47, shin: 0.47, ankle: 0.1, hipX: 0.08, hipY: -0.02,
  upperArm: 0.32, foreArm: 0.3, shoulderX: 0.215, shoulderY: 0.46,
  headY: 0.63, headHeight: 0.46,
};

/** Adds a flat or per-vertex shade and drops what the shared material does not use. */
function shade(geometry, tone = 1) {
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const rgb = Array.isArray(tone) ? tone : [tone, tone, tone];
  for (let i = 0; i < count; i++) colors.set(rgb, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.deleteAttribute('uv');
  return geometry;
}
const at = (geometry, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => geometry.applyMatrix4(
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)),
);
const ball = (r, x, y, z, { tone = 1, w = 7, h = 5, sx = 1, sy = 1, sz = 1 } = {}) => at(shade(new THREE.SphereGeometry(r, w, h), tone), x, y, z, 0, 0, 0, sx, sy, sz);
const block = (w, h, d, x, y, z, { tone = 1, rx = 0, ry = 0, rz = 0 } = {}) => at(shade(new THREE.BoxGeometry(w, h, d), tone), x, y, z, rx, ry, rz);
/** Flat card; the material is two-sided, so thin things need no thickness. */
const card = (w, h, x, y, z, { tone = 1, rx = 0, ry = 0, rz = 0 } = {}) => at(shade(new THREE.PlaneGeometry(w, h), tone), x, y, z, rx, ry, rz);
const merge = (...parts) => mergeGeometries(parts.flat());

function surface(points, rows, cols, closed, colors) {
  const index = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < (closed ? cols : cols - 1); c++) {
      const a = r * cols + c;
      const b = r * cols + ((c + 1) % cols);
      index.push(a, a + cols, b, b, a + cols, b + cols);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Smooth tube through horizontal outlines. Each ring is
 * [y, halfWidth, halfDepth, centreZ = 0, tone = 1]; `power` < 1 squares the outline off.
 */
function loft(rings, segments = 10, power = 0.85) {
  const points = [];
  const colors = [];
  for (const [y, w, d, cz = 0, tone = 1] of rings) {
    for (let i = 0; i < segments; i++) {
      const [x, z] = outline(i / segments * PI * 2, w, d, power);
      points.push(x, y, z + cz);
      colors.push(tone, tone, tone);
    }
  }
  return surface(points, rings.length, segments, true, colors);
}
/** Point on a ring. Angle 0 is the front (-z), PI/2 is the character's right (+x). */
function outline(a, w, d, power) {
  const s = sin(a);
  const c = cos(a);
  return [sign(s) * abs(s) ** power * w, -sign(c) * abs(c) ** power * d];
}
function ringAt(rings, y) {
  let i = 0;
  while (i < rings.length - 2 && rings[i + 1][0] < y) i++;
  const [a, b] = [rings[i], rings[i + 1]];
  const t = min(1, max(0, (y - a[0]) / (b[0] - a[0] || 1)));
  return { w: mix(a[1], b[1], t), d: mix(a[2], b[2], t), cz: mix(a[3] ?? 0, b[3] ?? 0, t) };
}
/** A piece of cloth lying on a loft, between two heights and two angles (which may vary with height). */
function patch(rings, y0, y1, a0, a1, { lift = 0.006, rows = 4, cols = 4, tone = 1, power = 0.85 } = {}) {
  const points = [];
  const colors = [];
  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const y = mix(y0, y1, t);
    const { w, d, cz } = ringAt(rings, y);
    const from = typeof a0 === 'function' ? a0(t) : a0;
    const to = typeof a1 === 'function' ? a1(t) : a1;
    for (let c = 0; c < cols; c++) {
      const [x, z] = outline(mix(from, to, c / (cols - 1)), w + lift, d + lift, power);
      points.push(x, y, z + cz);
      colors.push(tone, tone, tone);
    }
  }
  return surface(points, rows, cols, false, colors);
}
const band = (rings, y0, y1, lift = 0.006, cols = 11, tone = 1) => patch(rings, y0, y1, 0, PI * 2, { lift, rows: 2, cols, tone });

// ---- Head -----------------------------------------------------------------------------
const HEAD = [
  [0, 0.05, 0.05, -0.05], [0.025, 0.115, 0.115, -0.035], [0.09, 0.165, 0.17, -0.01], [0.18, 0.192, 0.198],
  [0.28, 0.2, 0.206, 0.003], [0.36, 0.182, 0.19, 0.006], [0.425, 0.125, 0.135, 0.01], [0.46, 0.01, 0.01, 0.01],
];
const faceZ = (x, y) => { const { w, d, cz } = ringAt(HEAD, y); return cz - d * (1 - min(1, abs(x) / w) ** 2.2) ** 0.45; };

function headGeometry() {
  return merge(
    // The crown is always under hair, so it is a little smaller and never pokes through.
    loft(HEAD.map(([y, w, d, cz]) => (y > 0.34 ? [y - 0.025, w * 0.9, d * 0.9, cz] : [y, w, d, cz])), 10, 0.9),
    ball(0.045, 0.195, 0.19, 0.01, { w: 4, h: 3, sx: 0.55, sz: 0.8, tone: 0.92 }),
    ball(0.045, -0.195, 0.19, 0.01, { w: 4, h: 3, sx: 0.55, sz: 0.8, tone: 0.92 }),
    ball(0.022, 0, 0.145, faceZ(0, 0.145) - 0.006, { w: 4, h: 3, tone: 0.95, sy: 0.9 }),
    card(0.07, 0.015, 0, 0.082, faceZ(0, 0.082) - 0.006, { tone: [0.5, 0.25, 0.25] }),
  );
}
const EYE = { x: 0.08, y: 0.2 };
function eyesGeometry() {
  const z = faceZ(EYE.x, EYE.y);
  return merge([-1, 1].flatMap((s) => [
    at(shade(new THREE.CircleGeometry(0.032, 8)), s * EYE.x, 0, z - 0.009, 0, PI - s * 0.3, 0, 1, 1.4, 1),
    card(0.018, 0.022, s * EYE.x + 0.01, 0.017, z - 0.014, { tone: 30, ry: -s * 0.3 }),
  ]));
}
const browsGeometry = () => merge([-1, 1].map((s) => card(0.08, 0.017, s * EYE.x, 0.272, faceZ(EYE.x, 0.272) - 0.01, { rz: -s * 0.1, ry: -s * 0.3 })));

// ---- Hair -----------------------------------------------------------------------------
/** Hair shell around the skull. `edge(a)` is its lower edge at angle a; see outline(). */
function shell(edge, { lift = 0.022, flare = 0.01, volume = 0, segments = 12, rows = 5, rough = 0, jag = 0.012, tone = 1 } = {}) {
  const points = [];
  const colors = [];
  const top = 0.468 + lift * 0.6 + volume;
  for (let r = 0; r <= rows; r++) {
    for (let i = 0; i < segments; i++) {
      const a = i / segments * PI * 2;
      const low = edge(a) + (i % 2 ? -jag : jag);
      const t = min(1, r / (rows - 1));
      const y = mix(top, low, t ** 1.35);
      const skull = ringAt(HEAD, max(y - volume * (1 - t), 0.24));
      const tuck = r === rows ? 0.05 : 0; // last ring folds inwards and hides the inside
      const bump = rough ? rough * (sin(i * 2.4 + r * 1.9) + sin(i * 4.1 - r * 2.7)) : 0;
      const grow = r === 0 ? -0.02 : lift + flare * t + bump - tuck + (i % 2 ? 0.006 : 0);
      const [x, z] = outline(a, max(0.004, skull.w + grow), max(0.004, skull.d + grow), 0.9);
      points.push(r === 0 ? 0 : x, y + (r === rows ? 0.02 : 0), (r === 0 ? 0 : z) + skull.cz);
      const k = tone * mix(1.15, 0.8, t) * (i % 2 ? 1.14 : 0.86); // light and dark strands
      colors.push(k, k, k);
    }
  }
  return surface(points, rows + 1, segments, true, colors);
}
/** Pointed lock of hair from the scalp at angle `a`, height `y`; `out` tips it away from the head. */
function lock(a, y, length, { width = 0.05, out = 0.9, sweep = 0, tone = 1.1 } = {}) {
  const skull = ringAt(HEAD, y);
  const [x, z] = outline(a, skull.w, skull.d, 0.9);
  const cone = at(shade(new THREE.ConeGeometry(width, length, 4, 1, true), tone), 0, length * 0.42, 0, 0, 0, 0, 1, 1, 0.55);
  return at(at(cone, 0, 0, 0, -out, 0, sweep), x, y, z + skull.cz, 0, -a, 0);
}
/** Lower edge from heights at the front, sides and back. `fringe` makes uneven locks. */
const edgeOf = (front, side, back, { fringe = 0, lean = 0 } = {}) => (a) => {
  const turn = abs(a > PI ? a - 2 * PI : a);
  const base = turn < PI / 2 ? mix(front, side, smooth(0.55, 1.35, turn)) : mix(side, back, smooth(PI / 2, PI * 0.85, turn));
  const locks = turn < 1.2 ? fringe * sin(a * 7 + 0.6) + lean * sin(a) : 0;
  return base + locks;
};

const HAIR = {
  short: () => merge(
    shell(edgeOf(0.34, 0.21, 0.11, { fringe: 0.016, lean: 0.03 }), { volume: 0.012, lift: 0.022, jag: 0.02 }),
    [[-0.45, 0.41, 0.15, 1.15], [0.55, 0.41, 0.15, 1.1], [2.2, 0.42, 0.13, 0.95], [-2.3, 0.42, 0.13, 0.95], [3.1, 0.37, 0.14, 1.15]]
      .map(([a, y, n, out]) => lock(a, y, n, { out, sweep: -0.4, width: 0.085 })),
  ),
  medium: () => shell(edgeOf(0.3, 0.03, 0.0, { fringe: 0.012, lean: -0.035 }), { lift: 0.03, flare: 0.022, volume: 0.01, rows: 6 }),
  long: () => shell(edgeOf(0.325, -0.14, -0.3, { lean: 0.04 }), { lift: 0.028, flare: 0.02, rows: 7 }),
  bun: () => merge(shell(edgeOf(0.345, 0.2, 0.09, { lean: 0.012 }), { lift: 0.016 }), ball(0.088, 0, 0.5, 0.11, { w: 7, h: 4, tone: 1.05 })),
  curly: () => shell(edgeOf(0.325, 0.12, 0.05, { fringe: 0.015 }), { lift: 0.05, volume: 0.035, rough: 0.02, segments: 14, rows: 5, jag: 0 }),
  undercut: () => merge(
    shell(edgeOf(0.35, 0.16, 0.08), { lift: 0.006, flare: 0, jag: 0, tone: 0.55, rows: 4, segments: 12 }),
    shell(edgeOf(0.35, 0.335, 0.29, { lean: -0.05, fringe: 0.012 }), { lift: 0.03, volume: 0.03, flare: 0.012, rows: 4, segments: 12, jag: 0.016 }),
    [[-0.55, 0.38, 0.2], [0, 0.39, 0.22], [0.55, 0.38, 0.19]].map(([a, y, n]) => lock(a, y, n, { out: -0.1, sweep: -0.35, width: 0.085 })),
  ),
  ponytail: () => merge(
    shell(edgeOf(0.335, 0.19, 0.1, { lean: 0.03 }), { lift: 0.018 }),
    at(loft([[-0.42, 0.006, 0.006, 0.03, 0.8], [-0.28, 0.054, 0.044, 0.02, 0.9], [-0.1, 0.066, 0.055, 0.01], [0.02, 0.035, 0.035, -0.02, 1.1]], 6, 1), 0, 0.36, 0.245, -0.16),
  ),
  cap: () => shell(edgeOf(0.3, 0.13, 0.05), { lift: 0.016, flare: 0.006, rows: 4, segments: 12 }),
};
const capGeometry = () => merge(
  shell(edgeOf(0.315, 0.3, 0.27), { lift: 0.034, volume: 0.02, flare: 0.002, jag: 0, rows: 4, segments: 12 }),
  at(shade(new THREE.CylinderGeometry(0.185, 0.185, 0.014, 8, 1, false, PI / 2, PI), 0.85), 0, 0.33, -0.15, -0.14, 0, 0, 1, 1, 0.98),
);

// ---- Clothing: torso space starts at the hips -----------------------------------------
const NECK = loft([[0.5, 0.066, 0.066], [0.69, 0.062, 0.062, -0.005]], 6, 1);
const FITTED = [[-0.1, 0.168, 0.122], [0.04, 0.16, 0.115], [0.2, 0.172, 0.12], [0.35, 0.205, 0.13], [0.44, 0.218, 0.125], [0.52, 0.17, 0.1], [0.575, 0.085, 0.08]];
const LOOSE = [[-0.13, 0.175, 0.13], [-0.09, 0.2, 0.15], [0.1, 0.197, 0.146], [0.35, 0.226, 0.15], [0.44, 0.236, 0.142], [0.52, 0.185, 0.112], [0.575, 0.095, 0.09]];
const JACKET = [[-0.16, 0.196, 0.142], [-0.02, 0.186, 0.136], [0.2, 0.198, 0.14], [0.36, 0.228, 0.146], [0.45, 0.24, 0.138], [0.525, 0.185, 0.112], [0.575, 0.1, 0.092]];
const BLAZER = [[-0.24, 0.205, 0.148], [-0.1, 0.19, 0.138], [0.04, 0.17, 0.124], [0.2, 0.188, 0.13], [0.36, 0.224, 0.138], [0.455, 0.238, 0.13], [0.52, 0.18, 0.106], [0.575, 0.09, 0.085]];

/** Stand-up collar, open at the front by `gap` radians on each side. */
const collar = (radius, height, gap, y, tone = 1, flare = 0.01) => at(shade(
  new THREE.CylinderGeometry(radius + flare, radius, height, 9, 1, true, PI + gap, 2 * PI - 2 * gap), tone,
), 0, y + height / 2, 0.005, 0.1);

/** Each outfit: `base` in the main cloth colour, `accent` in the department colour. */
const OUTFITS = {
  sweater: {
    base: () => merge(loft(FITTED), loft([[0.54, 0.085, 0.085], [0.6, 0.082, 0.082], [0.635, 0.078, 0.078]], 9, 1), band(FITTED, -0.1, -0.05, 0.008, 11, 0.75)),
    accent: () => merge(band(FITTED, 0.3, 0.325, 0.006), patch(FITTED, 0.34, 0.352, 0, PI * 2, { rows: 2, cols: 11 })),
  },
  hoodie: {
    base: () => merge(
      loft(LOOSE), band(LOOSE, -0.13, -0.085, 0.006, 11, 0.72),
      patch(LOOSE, -0.06, 0.12, (t) => -0.95 + t * 0.35, (t) => 0.95 - t * 0.35, { lift: 0.014, rows: 3, cols: 5, tone: 0.82 }),
      at(shade(new THREE.TorusGeometry(0.115, 0.046, 5, 5, PI * 1.25), 0.92), 0, 0.575, 0.02, PI / 2 + 0.25, 0, PI * -0.125, 1.15, 1, 1),
    ),
    accent: () => merge(
      at(shade(new THREE.TorusGeometry(0.1, 0.022, 3, 5, PI * 1.25), 0.9), 0, 0.605, 0.015, PI / 2 + 0.25, 0, PI * -0.125, 1.15, 1, 1),
      [-1, 1].map((s) => card(0.016, 0.13, s * 0.045, 0.43, -0.156, { rx: -0.12 })),
      patch(LOOSE, 0.27, 0.36, PI - 0.5, PI + 0.5, { rows: 2, cols: 4 }),
    ),
  },
  jacket: {
    base: () => merge(loft(JACKET), collar(0.108, 0.1, 0.55, 0.54),
      patch(JACKET, 0.15, 0.565, (t) => -0.04 - t * 0.46, (t) => 0.04 + t * 0.46, { lift: 0.006, rows: 4, cols: 3, tone: 3 }), band(JACKET, -0.16, -0.115, 0.006, 11, 0.7),
      patch(JACKET, 0.24, 0.34, 0.42, 1.0, { lift: 0.016, rows: 2, cols: 3, tone: 0.8 }),
      patch(JACKET, -0.08, 0.06, 0.45, 1.15, { lift: 0.014, rows: 2, cols: 3, tone: 0.8 }),
      patch(JACKET, -0.08, 0.06, -1.15, -0.45, { lift: 0.014, rows: 2, cols: 3, tone: 0.8 })),
    accent: () => merge(
      [-1, 1].map((s) => patch(JACKET, 0.15, 0.565, (t) => s * (0.02 + t * 0.44), (t) => s * (0.1 + t * 0.46), { lift: 0.012, rows: 5, cols: 2 })),
      patch(JACKET, -0.14, 0.16, -0.035, 0.035, { lift: 0.01, rows: 4, cols: 2 }),
      patch(JACKET, 0.38, 0.4, 1.2, PI * 2 - 1.2, { rows: 2, cols: 8 }),
    ),
  },
  utility: {
    base: () => merge(loft(LOOSE), collar(0.11, 0.075, 0.4, 0.545), band(LOOSE, -0.13, -0.085, 0.008, 11, 0.7),
      [-1, 1].flatMap((s) => [
        patch(LOOSE, 0.22, 0.35, s * 0.3, s * 0.95, { lift: 0.018, rows: 2, cols: 3, tone: 0.8 }),
        patch(LOOSE, -0.06, 0.09, s * 0.35, s * 1.15, { lift: 0.018, rows: 2, cols: 3, tone: 0.8 }),
      ])),
    accent: () => merge(
      patch(LOOSE, -0.11, 0.55, -0.045, 0.045, { lift: 0.009, rows: 6, cols: 2 }),
      patch(LOOSE, 0.42, 0.45, 0.9, PI * 2 - 0.9, { lift: 0.008, rows: 2, cols: 9 }),
    ),
  },
  blazer: {
    base: () => merge(loft(BLAZER), collar(0.098, 0.055, 0.75, 0.55, 0.9), collar(0.072, 0.07, 0.25, 0.55, 3.4, 0),
      patch(BLAZER, 0.05, 0.565, (t) => -0.02 - t * 0.52, (t) => 0.02 + t * 0.52, { lift: 0.006, rows: 4, cols: 4, tone: 3.4 }),
      [-1, 1].map((s) => patch(BLAZER, 0.06, 0.54, (t) => s * (0.03 + t * 0.44), (t) => s * (0.12 + t * (t < 0.7 ? 1.15 : 0.8)), { lift: 0.016, rows: 5, cols: 2, tone: 1.7 }))),
    accent: () => merge(
      patch(BLAZER, 0.12, 0.55, (t) => -0.075 - t * 0.02, (t) => 0.075 + t * 0.02, { lift: 0.014, rows: 5, cols: 2 }), // slim tie
      patch(BLAZER, 0.335, 0.35, 0.62, 0.95, { lift: 0.018, rows: 2, cols: 2 }), // pocket square
    ),
  },
};

// ---- Limbs: each hangs down -y from its joint ------------------------------------------
const UPPER_ARM = [[-0.33, 0.055, 0.057], [-0.06, 0.074, 0.078], [0.03, 0.06, 0.066], [0.06, 0.01, 0.01]];
const FOREARM = [[-0.29, 0.046, 0.046], [-0.24, 0.058, 0.058], [0.02, 0.052, 0.054], [0.045, 0.01, 0.01]];

const PARTS = {
  head: headGeometry,
  eyes: eyesGeometry,
  brows: browsGeometry,
  neck: () => NECK,
  hips: () => loft([[-0.12, 0.12, 0.1], [-0.05, 0.155, 0.11], [0.08, 0.14, 0.1]], 8),
  upperArm: () => loft(UPPER_ARM, 6, 1),
  foreArm: () => merge(loft(FOREARM, 6, 1), band(FOREARM, -0.29, -0.255, 0.004, 7, 0.7)),
  armBand: () => patch(UPPER_ARM, -0.2, -0.13, 0, PI * 2, { rows: 2, cols: 7, lift: 0.006, power: 1 }),
  cuff: () => patch(FOREARM, -0.25, -0.235, 0, PI * 2, { rows: 2, cols: 7, lift: 0.006, power: 1 }),
  handL: () => hand(1),
  handR: () => hand(-1),
  thigh: () => loft([[-0.48, 0.082, 0.086], [-0.07, 0.08, 0.102], [0.04, 0.078, 0.09], [0.07, 0.01, 0.01]], 6, 0.95),
  shin: () => loft([[-0.46, 0.066, 0.07], [-0.2, 0.076, 0.082, 0.008], [0.02, 0.08, 0.082], [0.05, 0.02, 0.02]], 6, 0.95),
  shoe: () => loft([
    [-0.1, 0.064, 0.13, -0.05, 3.2], [-0.065, 0.066, 0.135, -0.05, 3.2], [-0.06, 0.06, 0.126, -0.05], [-0.025, 0.056, 0.1, -0.03],
    [0.015, 0.05, 0.064, 0.0], [0.07, 0.058, 0.064, 0.005, 0.8],
  ], 6, 0.8),
  cap: capGeometry,
  capTrim: () => block(0.07, 0.03, 0.01, 0, 0.385, -0.212, { rx: 0.35 }),
  roundGlasses: () => glasses((x, z) => at(shade(new THREE.TorusGeometry(0.056, 0.008, 3, 7)), x, 0.2, z, 0, -sign(x) * 0.25)),
  squareGlasses: () => glasses((x, z) => at(shade(new THREE.TorusGeometry(0.066, 0.009, 4, 4)), x, 0.2, z, 0, 0, PI / 4).applyMatrix4(new THREE.Matrix4().makeScale(1, 0.95, 1))),
  // Leads wear these; they also work as a communication headset.
  headset: () => merge(
    at(shade(new THREE.TorusGeometry(0.236, 0.015, 3, 8, PI)), 0, 0.26, 0.015, 0, 0, 0, 1, 1.07, 1),
    [-1, 1].map((s) => at(shade(new THREE.CylinderGeometry(0.056, 0.056, 0.04, 6)), s * 0.232, 0.2, 0.015, 0, 0, PI / 2)),
    block(0.012, 0.012, 0.15, -0.222, 0.13, -0.09, { rx: 0.5, ry: -0.35 }), ball(0.016, -0.17, 0.09, -0.17, { w: 4, h: 3 }),
  ),
  headsetLight: () => merge([-1, 1].map((s) => at(shade(new THREE.CircleGeometry(0.03, 7).rotateX(PI / 2)), s * 0.256, 0.2, 0.015, 0, 0, PI / 2))),
  earpiece: () => merge(ball(0.022, 0.222, 0.185, 0.0, { w: 6, h: 4 }), block(0.01, 0.01, 0.07, 0.216, 0.16, -0.035, { rx: 0.35 })),
  neckphones: () => merge(
    at(shade(new THREE.TorusGeometry(0.13, 0.018, 3, 6, PI * 1.2)), 0, 0.57, -0.01, PI / 2 - 0.15, 0, -PI * 0.1),
    [-1, 1].map((s) => at(shade(new THREE.CylinderGeometry(0.044, 0.044, 0.035, 5), 1.5), s * 0.1, 0.535, -0.125, PI / 2, 0, s * 0.3)),
  ),
  lanyard: () => merge([-1, 1].map((s) => card(0.014, 0.25, s * 0.045, 0.415, -0.16, { rz: s * 0.28, rx: -0.1 }))),
  idCard: () => card(0.075, 0.1, 0, 0.25, -0.172),
  badge: () => block(0.066, 0.044, 0.012, -0.1, 0.36, -0.148, { ry: 0.3 }),
  pin: () => at(shade(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 6)), -0.115, 0.37, -0.14, PI / 2, 0, -0.25),
  watch: () => merge(at(shade(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8, 1, true)), 0, -0.3, 0), block(0.04, 0.04, 0.014, 0, -0.3, -0.05, { tone: 2 })),
  strap: () => merge(block(0.032, 0.56, 0.008, 0.0, 0.25, -0.157, { rz: 0.72 }), block(0.032, 0.56, 0.008, 0.0, 0.25, 0.157, { rz: 0.72 }), block(0.09, 0.15, 0.2, -0.245, 0.02, 0.02, { tone: 1.2, rz: 0.06 })),
  toolPouch: () => merge(block(0.07, 0.13, 0.13, 0.215, -0.03, 0.0, { rz: 0.05 }), block(0.02, 0.1, 0.02, 0.215, 0.06, -0.03, { tone: 4 }), block(0.02, 0.08, 0.02, 0.215, 0.05, 0.03, { tone: 4 })),
  shoulderPatch: () => block(0.012, 0.055, 0.07, 0.074, -0.08, 0),
  folder: () => merge(block(0.34, 0.25, 0.03, 0, 0, 0), block(0.1, 0.03, 0.028, 0.1, 0.135, 0, { tone: 0.8 }), card(0.31, 0.23, 0.008, 0.012, 0.02, { tone: 1.3 })),
  mug: () => merge(at(shade(new THREE.CylinderGeometry(0.055, 0.05, 0.13, 6)), 0, 0, 0), at(shade(new THREE.TorusGeometry(0.035, 0.009, 3, 5)), 0.065, 0, 0)),
  shadow: () => shade(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2)),
};
for (const [name, make] of Object.entries(HAIR)) PARTS[`hair-${name}`] = make;
for (const [name, { base, accent }] of Object.entries(OUTFITS)) {
  PARTS[`outfit-${name}`] = base;
  PARTS[`trim-${name}`] = accent;
}

function hand(thumbSide) {
  return merge(
    loft([[-0.145, 0.018, 0.014, -0.012], [-0.115, 0.042, 0.024, -0.01], [-0.05, 0.046, 0.028], [0.01, 0.034, 0.03]], 5, 0.9),
    ball(0.02, thumbSide * 0.046, -0.06, -0.012, { w: 3, h: 3, sy: 1.9 }),
  );
}
function glasses(ring) {
  const z = faceZ(EYE.x, EYE.y) - 0.028;
  return merge(ring(-EYE.x, z), ring(EYE.x, z), card(0.05, 0.012, 0, 0.215, faceZ(0, 0.215) - 0.012),
    [-1, 1].map((s) => card(0.17, 0.012, s * 0.18, 0.212, -0.085, { ry: PI / 2 + s * 0.27 })));
}

export const HAIR_STYLES = Object.keys(HAIR);
const cache = new Map();
export function part(name) {
  if (!cache.has(name)) {
    const geometry = PARTS[name]();
    geometry.name = name;
    cache.set(name, geometry);
  }
  return cache.get(name);
}
export const triangles = (name) => part(name).index.count / 3;
