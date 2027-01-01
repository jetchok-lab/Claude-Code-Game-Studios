// Modelling helpers for the low-poly people: tubes, cloth patches, small solids.
// Everything is in the space of the bone that carries it, facing -z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const { PI, cos, sin, sign, abs, max, min } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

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

/** Cloth following a loft ring by ring, open at the front by `gap(y)` radians on each side. */
function wrap(rings, gap, { cols = 9, lift = 0, power = 0.85 } = {}) {
  const points = [];
  const colors = [];
  for (const [y, w, d, cz = 0, tone = 1] of rings) {
    const open = typeof gap === 'function' ? gap(y) : gap;
    for (let c = 0; c < cols; c++) {
      const [x, z] = outline(mix(open, 2 * PI - open, c / (cols - 1)), w + lift, d + lift, power);
      points.push(x, y, z + cz);
      colors.push(tone, tone, tone);
    }
  }
  return surface(points, rings.length, cols, false, colors);
}
/** The same piece on the left and the right. */
const pair = (make) => [-1, 1].map(make);
const tube = (r0, r1, h, sides, tone = 1, open = false) => shade(new THREE.CylinderGeometry(r0, r1, h, sides, 1, open), tone);
const torus = (r, thickness, sides, segments, arc = 2 * PI, tone = 1) => shade(new THREE.TorusGeometry(r, thickness, sides, segments, arc), tone);

/** Skull outline. Hair, hats, glasses and masks are fitted to it. */
const HEAD = [
  [0, 0.05, 0.05, -0.05], [0.025, 0.115, 0.115, -0.035], [0.09, 0.165, 0.17, -0.01], [0.18, 0.192, 0.198],
  [0.28, 0.2, 0.206, 0.003], [0.36, 0.182, 0.19, 0.006], [0.425, 0.125, 0.135, 0.01], [0.46, 0.01, 0.01, 0.01],
];
const faceZ = (x, y) => { const { w, d, cz } = ringAt(HEAD, y); return cz - d * (1 - min(1, abs(x) / w) ** 2.2) ** 0.45; };

const EYE = { x: 0.08, y: 0.2 };

export {
  THREE, PI, cos, sin, sign, abs, max, min, mix, smooth, shade, at, ball, block, card, merge, surface, loft, outline,
  ringAt, patch, band, wrap, pair, tube, torus, HEAD, EYE, faceZ,
};
