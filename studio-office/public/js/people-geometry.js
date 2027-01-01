// Body parts, and the register of every shape the characters are made of. Each shape is
// built once, on first use, and shared by everybody.
// Colour = vertex shade x per-person tint, so one material covers skin, cloth and hair.
import { THREE, PI, HEAD, EYE, at, ball, block, card, faceZ, loft, merge, shade, torus, tube } from './people-shapes.js';
import { HAIR, HEADWEAR } from './people-hair.js';
import { CARRIED, GARMENTS, LIMBS } from './people-clothes.js';

/** Bone lengths and joint positions, in world units for a person of average height. */
export const BODY = {
  thigh: 0.47, shin: 0.47, ankle: 0.1, hipX: 0.08, hipY: -0.02,
  upperArm: 0.32, foreArm: 0.3, shoulderX: 0.215, shoulderY: 0.46,
  headY: 0.63, headHeight: 0.46,
};

function headGeometry(jaw) {
  return merge(
    // The crown is always under hair, so it is a little smaller and never pokes through.
    loft(HEAD.map(([y, w, d, cz]) => (y > 0.34 ? [y - 0.025, w * 0.9, d * 0.9, cz] : [y, y < 0.15 ? w * jaw : w, d, cz])), 10, 0.9),
    ball(0.045, 0.195, 0.19, 0.01, { w: 4, h: 3, sx: 0.55, sz: 0.8, tone: 0.92 }),
    ball(0.045, -0.195, 0.19, 0.01, { w: 4, h: 3, sx: 0.55, sz: 0.8, tone: 0.92 }),
    ball(0.022, 0, 0.145, faceZ(0, 0.145) - 0.006, { w: 4, h: 3, tone: 0.95, sy: 0.9 }),
    card(0.07, 0.015, 0, 0.082, faceZ(0, 0.082) - 0.006, { tone: [0.5, 0.25, 0.25] }),
  );
}
function eyesGeometry() {
  const z = faceZ(EYE.x, EYE.y);
  return merge([-1, 1].flatMap((s) => [
    at(shade(new THREE.CircleGeometry(0.032, 8)), s * EYE.x, 0, z - 0.009, 0, PI - s * 0.3, 0, 1, 1.4, 1),
    card(0.018, 0.022, s * EYE.x + 0.01, 0.017, z - 0.014, { tone: 30, ry: -s * 0.3 }),
  ]));
}
const browsGeometry = () => merge([-1, 1].map((s) => card(0.08, 0.017, s * EYE.x, 0.272, faceZ(EYE.x, 0.272) - 0.01, { rz: -s * 0.1, ry: -s * 0.3 })));

function hand(thumbSide) {
  return merge(
    loft([[-0.145, 0.018, 0.014, -0.012], [-0.115, 0.042, 0.024, -0.01], [-0.05, 0.046, 0.028], [0.01, 0.034, 0.03]], 5, 0.9),
    ball(0.02, thumbSide * 0.046, -0.06, -0.012, { w: 3, h: 2, sy: 1.9 }),
  );
}

const PARTS = {
  // The three heads differ in the jaw only, so every hat and hairstyle fits.
  head: () => headGeometry(1),
  headSoft: () => headGeometry(0.86),
  headSquare: () => headGeometry(1.16),
  eyes: eyesGeometry,
  brows: browsGeometry,
  neck: () => loft([[0.5, 0.066, 0.066], [0.69, 0.062, 0.062, -0.005]], 6, 1),
  handL: () => hand(1),
  handR: () => hand(-1),
  folder: () => merge(block(0.34, 0.25, 0.03, 0, 0, 0), block(0.1, 0.03, 0.028, 0.1, 0.135, 0, { tone: 0.8 }), card(0.31, 0.23, 0.008, 0.012, 0.02, { tone: 1.3 })),
  mug: () => merge(at(shade(new THREE.CylinderGeometry(0.055, 0.05, 0.13, 5)), 0, 0, 0), at(shade(new THREE.TorusGeometry(0.035, 0.009, 3, 4)), 0.065, 0, 0)),
  shadow: () => shade(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2)),
  ...LIMBS,
  ...HEADWEAR,
  ...CARRIED,
};
for (const [name, make] of Object.entries(HAIR)) PARTS[`hair-${name}`] = make;
for (const [name, { base, inner, accent }] of Object.entries(GARMENTS)) {
  PARTS[`top-${name}`] = base;
  if (inner) PARTS[`inner-${name}`] = inner;
  PARTS[`trim-${name}`] = accent;
}

/** False for a garment without a second colour. */
export const hasPart = (name) => name in PARTS;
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
