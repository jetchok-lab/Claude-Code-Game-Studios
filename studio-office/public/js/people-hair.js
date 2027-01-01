// Hairstyles and everything worn on the head.
import {
  THREE, PI, abs, max, min, mix, sin, smooth, HEAD, EYE, at, ball, block, card, faceZ, loft, merge, outline, pair,
  patch, ringAt, shade, sign, surface, torus, tube,
} from './people-shapes.js';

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

export const HAIR = {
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
    shell(edgeOf(0.35, 0.16, 0.08), { lift: 0.015, flare: 0, jag: 0, tone: 0.55, rows: 4, segments: 12 }),
    shell(edgeOf(0.35, 0.335, 0.29, { lean: -0.05, fringe: 0.012 }), { lift: 0.03, volume: 0.03, flare: 0.012, rows: 4, segments: 12, jag: 0.016 }),
    [[-0.55, 0.38, 0.2], [0, 0.39, 0.22], [0.55, 0.38, 0.19]].map(([a, y, n]) => lock(a, y, n, { out: -0.1, sweep: -0.35, width: 0.085 })),
  ),
  ponytail: () => merge(
    shell(edgeOf(0.335, 0.19, 0.1, { lean: 0.03 }), { lift: 0.018 }),
    at(loft([[-0.42, 0.006, 0.006, 0.03, 0.8], [-0.28, 0.054, 0.044, 0.02, 0.9], [-0.1, 0.066, 0.055, 0.01], [0.02, 0.035, 0.035, -0.02, 1.1]], 6, 1), 0, 0.36, 0.245, -0.16),
  ),
  flat: () => shell(edgeOf(0.3, 0.13, 0.05), { lift: 0.014, flare: 0.008, volume: -0.04, rows: 4 }), // short hair under a hat
  pixie: () => merge(
    shell(edgeOf(0.33, 0.17, 0.12, { lean: 0.055, fringe: 0.008 }), { lift: 0.024, volume: 0.008, jag: 0.016 }),
    [[1.0, 0.36, 0.17, 2.5], [-1.5, 0.3, 0.13, 2.75], [1.6, 0.3, 0.13, 2.75]].map(([a, y, n, out]) => lock(a, y, n, { out, width: 0.045 })),
  ),
  twintails: () => merge(
    shell(edgeOf(0.315, 0.16, 0.12, { fringe: 0.008 }), { lift: 0.02 }),
    pair((s) => at(loft([[-0.42, 0.008, 0.008, 0.02, 0.8], [-0.2, 0.062, 0.052, 0.01, 0.95], [0, 0.046, 0.046], [0.04, 0.02, 0.02, 0, 1.1]], 5, 1), s * 0.25, 0.33, 0.07, 0, 0, s * 0.24)),
  ),
  wolf: () => shell(edgeOf(0.3, 0.1, -0.09, { fringe: 0.02, lean: 0.02 }), { lift: 0.034, flare: 0.012, volume: 0.035, jag: 0.036, rows: 6, segments: 14 }),
  afro: () => shell(edgeOf(0.335, 0.08, 0.03), { lift: 0.1, volume: 0.085, rough: 0.01, jag: 0, rows: 6, segments: 13 }),
  braid: () => merge(
    shell(edgeOf(0.34, 0.14, 0.07, { lean: 0.04 }), { lift: 0.02 }),
    [[0.19, 0.08, -0.02, 0.052], [0.2, 0.0, -0.06, 0.05], [0.185, -0.08, -0.095, 0.045], [0.165, -0.16, -0.12, 0.036]]
      .map(([x, y, z, r], i) => ball(r, x, y, z, { w: 4, h: 3, sy: 1.15, tone: i % 2 ? 1.1 : 0.9 })),
  ),
  slick: () => shell(edgeOf(0.37, 0.2, 0.05), { lift: 0.02, flare: 0, volume: 0.012, jag: 0.003, segments: 14 }),
  hime: () => merge(
    shell(edgeOf(0.283, -0.02, -0.3), { lift: 0.028, flare: 0.016, jag: 0.003, rows: 7 }),
    pair((s) => block(0.03, 0.2, 0.075, s * 0.205, 0.13, -0.105, { tone: 0.95 })),
  ),
  buzz: () => shell(edgeOf(0.35, 0.21, 0.1), { lift: 0.015, flare: 0, jag: 0, tone: 0.8, rows: 4 }),
  topknot: () => merge(
    shell(edgeOf(0.35, 0.18, 0.09), { lift: 0.015, flare: 0, jag: 0, tone: 0.55, rows: 4, segments: 10 }),
    shell(edgeOf(0.365, 0.33, 0.3), { lift: 0.04, flare: 0.004, jag: 0.004, rows: 3 }),
    ball(0.07, 0, 0.53, 0.05, { w: 6, h: 4, tone: 1.1 }),
  ),
  halfup: () => merge(shell(edgeOf(0.33, -0.1, -0.24, { lean: -0.045 }), { lift: 0.028, flare: 0.026, rows: 6 }), ball(0.068, 0, 0.5, 0.1, { w: 6, h: 4, tone: 1.1 })),
};

/** Worn on the head. `hat` pieces sit over flat hair; see HATS in appearance.js. */
export const HEADWEAR = {
  cap: () => merge(
    shell(edgeOf(0.315, 0.3, 0.27), { lift: 0.058, volume: 0.04, flare: 0.002, jag: 0, rows: 4 }),
    at(shade(new THREE.CylinderGeometry(0.185, 0.185, 0.014, 6, 1, false, PI / 2, PI), 0.85), 0, 0.33, -0.17, -0.14, 0, 0, 1, 1, 0.98),
  ),
  capTrim: () => block(0.07, 0.03, 0.01, 0, 0.385, -0.24, { rx: 0.3 }),
  beanie: () => merge(
    shell(edgeOf(0.35, 0.28, 0.22), { lift: 0.058, volume: 0.06, flare: 0, jag: 0, rows: 4 }),
    patch(HEAD, 0.285, 0.365, 0, PI * 2, { lift: 0.072, rows: 2, cols: 12, tone: 0.72 }),
  ),
  beanieTrim: () => block(0.05, 0.035, 0.01, 0.085, 0.325, -0.266, { ry: 0.3 }),
  bucket: () => merge(
    shell(edgeOf(0.34, 0.33, 0.32), { lift: 0.058, volume: 0.045, flare: 0.006, jag: 0, rows: 4 }),
    at(tube(0.258, 0.345, 0.075, 12, 0.88, true), 0, 0.325, 0.01),
  ),
  beret: () => merge(
    at(ball(0.235, 0, 0, 0, { w: 11, h: 5, sy: 0.42 }), 0.045, 0.43, 0.035, 0.12, 0, -0.22),
    ball(0.016, 0.07, 0.535, 0.02, { w: 4, h: 3 }),
  ),
  headband: () => patch(HEAD, 0.3, 0.35, 0, PI * 2, { lift: 0.057, rows: 2, cols: 13 }),
  // Hood pulled up: a distinct outline from every side.
  hoodUp: () => shell(edgeOf(0.37, -0.06, -0.1), { lift: 0.06, volume: 0.035, flare: 0.012, jag: 0, rows: 6 }),
  streak: () => patch(HEAD, 0.31, 0.44, 0.25, 0.85, { lift: 0.05, rows: 3, cols: 3, power: 0.9 }),
  lashes: () => merge(pair((s) => card(0.062, 0.014, s * (EYE.x + 0.012), EYE.y + 0.046, faceZ(EYE.x, EYE.y) - 0.012, { ry: -s * 0.35, rz: s * 0.16 }))),
  beard: () => patch(HEAD, 0.008, 0.066, -1.35, 1.35, { lift: 0.007, rows: 3, cols: 6, power: 0.9 }),
  mask: () => patch(HEAD, 0.022, 0.155, -1.3, 1.3, { lift: 0.024, rows: 3, cols: 7, power: 0.9 }),
  roundGlasses: () => glasses((x, z) => at(torus(0.056, 0.008, 3, 6), x, 0.2, z, 0, -sign(x) * 0.25)),
  squareGlasses: () => glasses((x, z) => at(torus(0.066, 0.009, 4, 4), x, 0.2, z, 0, 0, PI / 4).applyMatrix4(new THREE.Matrix4().makeScale(1, 0.95, 1))),
  // Slim tinted visor: the one openly futuristic item, used sparingly.
  visor: () => merge(patch(HEAD, 0.165, 0.235, -1.25, 1.25, { lift: 0.028, rows: 2, cols: 8, power: 0.9 }), pair((s) => card(0.12, 0.02, s * 0.21, 0.205, -0.02, { ry: PI / 2 }))),
  visorLight: () => patch(HEAD, 0.238, 0.247, -1.25, 1.25, { lift: 0.03, rows: 2, cols: 8, power: 0.9 }),
  // Over-ear headphones; the headset adds a microphone.
  headphones: () => merge(at(torus(0.24, 0.018, 3, 6, PI), 0, 0.26, 0.015, 0, 0, 0, 1, 1.09, 1), pair((s) => at(tube(0.062, 0.062, 0.046, 6), s * 0.236, 0.195, 0.015, 0, 0, PI / 2))),
  microphone: () => merge(block(0.012, 0.012, 0.15, -0.222, 0.13, -0.09, { rx: 0.5, ry: -0.35 }), ball(0.016, -0.17, 0.09, -0.17, { w: 4, h: 3 })),
  headphoneLight: () => merge(pair((s) => at(shade(new THREE.CircleGeometry(0.032, 6).rotateX(PI / 2)), s * 0.262, 0.195, 0.015, 0, 0, PI / 2))),
  catEars: () => merge(pair((s) => at(shade(new THREE.ConeGeometry(0.05, 0.1, 4)), s * 0.13, 0.545, 0.015, 0, 0, -s * 0.35, 1, 1, 0.5))),
  earpiece: () => merge(ball(0.024, 0.222, 0.185, 0.0, { w: 4, h: 3 }), block(0.01, 0.01, 0.07, 0.216, 0.16, -0.035, { rx: 0.35 })),
  earrings: () => merge(pair((s) => block(0.014, 0.05, 0.014, s * 0.222, 0.115, 0.01))),
};
function glasses(ring) {
  const z = faceZ(EYE.x, EYE.y) - 0.028;
  return merge(ring(-EYE.x, z), ring(EYE.x, z), card(0.05, 0.012, 0, 0.215, faceZ(0, 0.215) - 0.012),
    [-1, 1].map((s) => card(0.17, 0.012, s * 0.18, 0.212, -0.085, { ry: PI / 2 + s * 0.27 })));
}

