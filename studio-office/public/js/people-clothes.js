// Tops, trousers, shoes and things carried on the body.
import {
  THREE, PI, at, band, block, card, loft, merge, pair, patch, shade, torus, tube, wrap,
} from './people-shapes.js';

/** Lets a top hang a little clear of the hips and the front of the thighs, so legs never poke through. */
const hem = (rings) => rings.map(([y, w, d, cz = 0, tone = 1]) => {
  const ease = Math.min(1, Math.max(0, (0.1 - y) / 0.18));
  return [y, w + 0.012 * ease, d + 0.022 * ease, cz - 0.016 * ease, tone];
});

// Torso outlines, from hem to neck. Torso space starts at the hips.
const FITTED = hem([[-0.1, 0.18, 0.136], [0.04, 0.16, 0.115], [0.2, 0.172, 0.12], [0.35, 0.205, 0.13], [0.44, 0.218, 0.125], [0.52, 0.17, 0.1], [0.575, 0.085, 0.08]]);
const LOOSE = hem([[-0.13, 0.175, 0.13], [-0.09, 0.2, 0.15], [0.1, 0.197, 0.146], [0.35, 0.226, 0.15], [0.44, 0.236, 0.142], [0.52, 0.185, 0.112], [0.575, 0.095, 0.09]]);
const JACKET = hem([[-0.16, 0.196, 0.142], [-0.02, 0.186, 0.136], [0.2, 0.198, 0.14], [0.36, 0.228, 0.146], [0.45, 0.24, 0.138], [0.525, 0.185, 0.112], [0.575, 0.1, 0.092]]);
const BLAZER = hem([[-0.24, 0.205, 0.148], [-0.1, 0.19, 0.138], [0.04, 0.17, 0.124], [0.2, 0.188, 0.13], [0.36, 0.224, 0.138], [0.455, 0.238, 0.13], [0.52, 0.18, 0.106], [0.575, 0.09, 0.085]]);

/** Stand-up collar, open at the front by `gap` radians on each side. */
const collar = (radius, height, gap, y, tone = 1, flare = 0.01) => at(shade(
  new THREE.CylinderGeometry(radius + flare, radius, height, 9, 1, true, PI + gap, 2 * PI - 2 * gap), tone,
), 0, y + height / 2, 0.005, 0.1);

const BOMBER = hem([[-0.085, 0.168, 0.125, 0, 0.66], [-0.035, 0.176, 0.13, 0, 0.66], [-0.01, 0.216, 0.16], [0.2, 0.22, 0.158], [0.37, 0.24, 0.158], [0.45, 0.246, 0.146], [0.525, 0.19, 0.116], [0.575, 0.105, 0.095]]);
const HAORI = hem([[-0.27, 0.235, 0.17], [0.0, 0.215, 0.156], [0.22, 0.212, 0.15], [0.37, 0.234, 0.15], [0.45, 0.243, 0.142], [0.525, 0.188, 0.114], [0.575, 0.1, 0.092]]);
const COAT = hem([[-0.2, 0.212, 0.155], [-0.02, 0.19, 0.14], [0.08, 0.18, 0.132], [0.22, 0.196, 0.138], [0.37, 0.236, 0.146], [0.455, 0.252, 0.138], [0.525, 0.19, 0.112], [0.575, 0.1, 0.092]]);
const CARDIGAN = hem([[-0.22, 0.205, 0.152, 0, 0.75], [-0.16, 0.208, 0.154], [0.05, 0.194, 0.144], [0.22, 0.198, 0.142], [0.37, 0.224, 0.142], [0.45, 0.232, 0.134], [0.525, 0.18, 0.108], [0.575, 0.095, 0.088]]);
const VEST = hem([[-0.1, 0.19, 0.142, 0, 0.8], [-0.02, 0.23, 0.174], [0.07, 0.2, 0.152, 0, 0.7], [0.16, 0.236, 0.178], [0.26, 0.204, 0.152, 0, 0.7], [0.37, 0.24, 0.172], [0.53, 0.16, 0.112], [0.575, 0.105, 0.095]]);
const PARKA = hem([[-0.25, 0.228, 0.17, 0, 0.8], [-0.1, 0.224, 0.166], [0.2, 0.224, 0.164], [0.37, 0.246, 0.164], [0.455, 0.252, 0.15], [0.525, 0.192, 0.118], [0.575, 0.105, 0.095]]);
const KNIT = hem([[-0.14, 0.172, 0.128, 0, 0.7], [-0.08, 0.182, 0.136, 0, 0.7], [-0.06, 0.212, 0.158], [0.12, 0.208, 0.154], [0.35, 0.232, 0.154], [0.44, 0.24, 0.144], [0.52, 0.185, 0.112], [0.575, 0.095, 0.09]]);
const SHIRT = hem([[-0.16, 0.184, 0.134], [0.04, 0.172, 0.124], [0.2, 0.18, 0.124], [0.36, 0.212, 0.132], [0.445, 0.222, 0.126], [0.52, 0.172, 0.102], [0.575, 0.086, 0.081]]);
const HAORI_GAP = 0.46;

/** What shows in the opening of a jacket. Never seen from behind, so only the front exists. */
const front = () => patch(FITTED, -0.1, 0.572, (t) => -0.33 - t * t * 0.72, (t) => 0.33 + t * t * 0.72, { rows: 5, cols: 5, lift: 0.004 });
const rollNeck = () => loft([[0.54, 0.084, 0.084], [0.64, 0.076, 0.076]], 8, 1);
/** Two pointed collar leaves. */
const shirtCollar = (spread) => merge(pair((s) => card(0.1, 0.062, s * 0.055, 0.545, -spread, { ry: s * 0.5, rz: s * 0.62, rx: -0.5, tone: 1.18 })), at(tube(0.084, 0.09, 0.055, 8, 1.1, true), 0, 0.575, 0));
const hood = (radius, thickness) => at(torus(radius, thickness, 5, 5, PI * 1.25, 0.92), 0, 0.575, 0.02, PI / 2 + 0.25, 0, PI * -0.125, 1.15, 1, 1);

/**
 * Tops. `base` takes the main cloth colour, `inner` the second colour (what shows underneath
 * or contrasts) and `accent` the department or engine colour.
 */
export const GARMENTS = {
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
      band(JACKET, -0.16, -0.115, 0.006, 11, 0.7),
      patch(JACKET, 0.24, 0.34, 0.42, 1.0, { lift: 0.016, rows: 2, cols: 3, tone: 0.8 }),
      patch(JACKET, -0.08, 0.06, 0.45, 1.15, { lift: 0.014, rows: 2, cols: 3, tone: 0.8 }),
      patch(JACKET, -0.08, 0.06, -1.15, -0.45, { lift: 0.014, rows: 2, cols: 3, tone: 0.8 })),
    inner: () => patch(JACKET, 0.15, 0.565, (t) => -0.04 - t * 0.46, (t) => 0.04 + t * 0.46, { rows: 4, cols: 3 }),
    accent: () => merge(
      [-1, 1].map((s) => patch(JACKET, 0.15, 0.565, (t) => s * (0.02 + t * 0.44), (t) => s * (0.1 + t * 0.46), { lift: 0.012, rows: 5, cols: 2 })),
      patch(JACKET, -0.14, 0.16, -0.035, 0.035, { lift: 0.01, rows: 4, cols: 2 }),
      patch(JACKET, 0.38, 0.4, 1.2, PI * 2 - 1.2, { rows: 2, cols: 8 }),
    ),
  },
  utility: {
    base: () => merge(loft(LOOSE), collar(0.11, 0.075, 0.4, 0.545),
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
    base: () => merge(loft(BLAZER), collar(0.098, 0.055, 0.75, 0.55, 0.9),
      [-1, 1].map((s) => patch(BLAZER, 0.06, 0.54, (t) => s * (0.03 + t * 0.44), (t) => s * (0.12 + t * (t < 0.7 ? 1.15 : 0.8)), { lift: 0.016, rows: 5, cols: 2, tone: 1.35 }))),
    inner: () => merge(collar(0.072, 0.07, 0.25, 0.55, 1, 0), patch(BLAZER, 0.05, 0.565, (t) => -0.02 - t * 0.52, (t) => 0.02 + t * 0.52, { rows: 4, cols: 4 })),
    accent: () => merge(
      patch(BLAZER, 0.12, 0.55, (t) => -0.075 - t * 0.02, (t) => 0.075 + t * 0.02, { lift: 0.014, rows: 5, cols: 2 }), // slim tie
      patch(BLAZER, 0.335, 0.35, 0.62, 0.95, { lift: 0.018, rows: 2, cols: 2 }), // pocket square
    ),
  },
  // Blazer over a roll-neck, without a tie.
  softBlazer: {
    base: () => GARMENTS.blazer.base(),
    inner: () => merge(patch(BLAZER, 0.05, 0.565, (t) => -0.02 - t * 0.52, (t) => 0.02 + t * 0.52, { rows: 4, cols: 4 }), rollNeck()),
    accent: () => patch(BLAZER, 0.33, 0.352, 0.62, 0.95, { lift: 0.018, rows: 2, cols: 2 }),
  },
  // Short, round jacket with a ribbed hem, open over a tee.
  bomber: {
    base: () => merge(wrap(BOMBER, 0.34), collar(0.104, 0.06, 0.5, 0.545, 0.7)),
    inner: front,
    accent: () => merge(patch(BOMBER, 0.2, 0.37, PI - 0.55, PI + 0.55, { rows: 2, cols: 4, lift: 0.008 }), patch(BOMBER, 0.02, 0.54, 0.3, 0.37, { rows: 4, cols: 2, lift: 0.006 })),
  },
  // Short kimono jacket with a contrasting neckband.
  haori: {
    base: () => wrap(HAORI, HAORI_GAP),
    inner: () => merge(front(), pair((s) => patch(HAORI, -0.26, 0.565, s * 0.44, s * 0.66, { rows: 6, cols: 2, lift: 0.01, tone: 1.1 }))),
    accent: () => merge(patch(HAORI, 0.32, 0.4, PI - 0.28, PI + 0.28, { rows: 2, cols: 3, lift: 0.008 }), card(0.13, 0.022, 0, 0.16, -0.172)),
  },
  // Long techwear coat. The lower half hangs from the thighs, so it sits down with them.
  coat: {
    base: () => merge(wrap(COAT, (y) => (y < 0.2 ? 0.16 : 0.16 + (y - 0.2) * 1.1)), collar(0.112, 0.13, 0.62, 0.53)),
    inner: front,
    accent: () => merge(pair((s) => patch(COAT, 0.44, 0.465, s * 1.15, s * 2.0, { rows: 2, cols: 4, lift: 0.01 })), patch(COAT, 0.03, 0.055, 0.2, 2 * PI - 0.2, { rows: 2, cols: 10, lift: 0.01 })),
  },
  cardigan: {
    base: () => merge(wrap(CARDIGAN, (y) => (y < 0.16 ? 0.1 : 0.1 + (y - 0.16) * 1.35)), pair((s) => patch(CARDIGAN, -0.14, 0, s * 0.45, s * 1.05, { rows: 2, cols: 3, lift: 0.01, tone: 0.75 }))),
    inner: front,
    accent: () => merge([0.1, 0, -0.1].map((y) => card(0.026, 0.026, 0.035, y, -0.166)), patch(CARDIGAN, 0.3, 0.325, 0.75, 2 * PI - 0.75, { rows: 2, cols: 9, lift: 0.007 })),
  },
  // Quilted vest over long sleeves.
  vest: {
    base: () => merge(wrap(VEST, 0.26), collar(0.118, 0.085, 0.4, 0.54, 0.9)),
    inner: front,
    accent: () => merge(patch(VEST, 0.37, 0.41, PI - 0.9, PI + 0.9, { rows: 2, cols: 5, lift: 0.014 }), card(0.06, 0.04, 0.115, 0.33, -0.175, { ry: PI - 0.3 })),
  },
  // Work shirt worn open as a jacket.
  overshirt: {
    base: () => merge(wrap(JACKET, 0.3), shirtCollar(0.115),
      pair((s) => patch(JACKET, 0.23, 0.34, s * 0.42, s * 0.95, { rows: 2, cols: 3, lift: 0.014, tone: 0.78 })),
      patch(JACKET, 0.4, 0.43, 0.9, 2 * PI - 0.9, { rows: 2, cols: 7, lift: 0.008, tone: 0.78 })),
    inner: front,
    accent: () => patch(JACKET, 0.345, 0.362, 0.45, 0.72, { rows: 2, cols: 2, lift: 0.02 }),
  },
  // Oversized hooded parka with flap pockets.
  parka: {
    base: () => merge(wrap(PARKA, 0.17), hood(0.12, 0.052),
      pair((s) => patch(PARKA, -0.13, 0.02, s * 0.35, s * 1.1, { rows: 2, cols: 3, lift: 0.018, tone: 0.78 }))),
    inner: front,
    accent: () => merge([0.34, 0.2, 0.06].map((y) => card(0.085, 0.02, 0, y, -0.178)), patch(PARKA, 0.39, 0.42, 0.8, 2 * PI - 0.8, { rows: 2, cols: 8, lift: 0.008 })),
  },
  // Cropped jacket over a longer top.
  crop: {
    base: () => merge(wrap(BOMBER.filter(([y]) => y >= 0.2).map(([y, w, d, cz, tone], i) => (i ? [y, w, d, cz, tone] : [0.17, w, d, 0, 0.75])), 0.42), collar(0.108, 0.085, 0.6, 0.54)),
    inner: () => loft(FITTED, 9),
    accent: () => merge(pair((s) => patch(BOMBER, 0.18, 0.54, s * 0.4, s * 0.5, { rows: 3, cols: 2, lift: 0.006 })), patch(BOMBER, 0.28, 0.33, PI - 0.7, PI + 0.7, { rows: 2, cols: 4, lift: 0.008 })),
  },
  // Chunky jumper with a broad contrasting stripe.
  knit: {
    base: () => merge(loft(KNIT, 9), at(torus(0.088, 0.034, 4, 7), 0, 0.575, 0, PI / 2)),
    inner: () => patch(KNIT, 0.14, 0.31, 0, 2 * PI, { rows: 2, cols: 10, lift: 0.007 }),
    accent: () => merge(band(KNIT, 0.335, 0.355, 0.007, 10)),
  },
  tee: {
    base: () => loft(FITTED, 9),
    inner: () => merge(patch(FITTED, 0.2, 0.38, -0.5, 0.5, { rows: 2, cols: 4, lift: 0.006 }), patch(FITTED, 0.1, 0.4, PI - 0.6, PI + 0.6, { rows: 2, cols: 4, lift: 0.006 })),
    accent: () => merge(patch(FITTED, 0.235, 0.26, -0.36, 0.36, { rows: 2, cols: 3, lift: 0.01 }), patch(FITTED, 0.16, 0.19, PI - 0.45, PI + 0.45, { rows: 2, cols: 3, lift: 0.01 })),
  },
  shirt: {
    base: () => merge(loft(SHIRT, 9), shirtCollar(0.095), patch(SHIRT, -0.14, 0.54, -0.05, 0.05, { rows: 4, cols: 2, lift: 0.006, tone: 0.82 })),
    inner: () => patch(SHIRT, 0.25, 0.34, 0.4, 0.8, { rows: 2, cols: 2, lift: 0.01 }),
    // Loose ribbon tie
    accent: () => merge(pair((s) => at(shade(new THREE.ConeGeometry(0.036, 0.085, 3, 1, true)), s * 0.045, 0.53, -0.112, 0, 0, -s * 1.5)), pair((s) => card(0.022, 0.15, s * 0.018, 0.44, -0.142, { rz: s * 0.12, rx: -0.14 }))),
  },
  // Work dungarees over a jumper: bib and straps match the trousers.
  dungarees: {
    base: () => merge(patch(FITTED, -0.1, 0.09, 0, 2 * PI, { rows: 3, cols: 10, lift: 0.014 }), patch(FITTED, 0.08, 0.34, -0.68, 0.68, { rows: 4, cols: 5, lift: 0.014 }),
      pair((s) => patch(FITTED, 0.32, 0.56, s * 0.42, s * 0.66, { rows: 3, cols: 2, lift: 0.014 })),
      pair((s) => patch(FITTED, 0.08, 0.56, PI - s * 0.1, PI - s * 0.6, { rows: 4, cols: 2, lift: 0.014 }))),
    inner: () => merge(loft(FITTED, 9), loft([[0.55, 0.086, 0.084], [0.615, 0.078, 0.078]], 8, 1)),
    accent: () => patch(FITTED, 0.18, 0.28, -0.3, 0.3, { rows: 2, cols: 3, lift: 0.022 }),
  },
};

// Limbs hang down -y from their joint.
const UPPER_ARM = [[-0.33, 0.055, 0.057], [-0.06, 0.074, 0.078], [0.03, 0.06, 0.066], [0.06, 0.01, 0.01]];
const FOREARM = [[-0.29, 0.046, 0.046], [-0.24, 0.058, 0.058], [0.02, 0.052, 0.054], [0.045, 0.01, 0.01]];
const THIGH = [[-0.48, 0.082, 0.086], [-0.12, 0.077, 0.088], [0.04, 0.07, 0.08], [0.07, 0.01, 0.01]];
const SHIN = [[-0.46, 0.066, 0.07], [-0.2, 0.076, 0.082, 0.008], [0.02, 0.08, 0.082], [0.05, 0.02, 0.02]];
const limb = (rings) => loft(rings, 6, 0.95);

export const LIMBS = {
  hips: () => loft([[-0.12, 0.12, 0.095], [-0.05, 0.142, 0.102], [0.08, 0.13, 0.095]], 8),
  upperArm: () => loft(UPPER_ARM, 6, 1),
  foreArm: () => merge(loft(FOREARM, 6, 1), band(FOREARM, -0.29, -0.255, 0.004, 7, 0.7)),
  foreArmBare: () => loft([[-0.3, 0.035, 0.035], [-0.05, 0.05, 0.05], [0.04, 0.03, 0.03]], 6, 1),
  foreArmWide: () => loft([[-0.25, 0.088, 0.112], [-0.06, 0.08, 0.09], [0.04, 0.05, 0.055]], 6, 1), // kimono sleeve
  sleeveEnd: () => at(tube(0.075, 0.068, 0.05, 6, 0.8, true), 0, -0.3, 0), // short sleeve, just above the elbow
  armBand: () => patch(UPPER_ARM, -0.2, -0.13, 0, PI * 2, { rows: 2, cols: 7, lift: 0.008, power: 1 }),
  cuff: () => patch(FOREARM, -0.25, -0.235, 0, PI * 2, { rows: 2, cols: 7, lift: 0.007, power: 1 }),
  thigh: () => limb(THIGH),
  shin: () => limb(SHIN),
  shinTucked: () => limb([[-0.36, 0.044, 0.046], [-0.24, 0.07, 0.076, 0.008], [0.02, 0.08, 0.082], [0.05, 0.02, 0.02]]), // into a boot
  thighWide: () => limb([[-0.48, 0.11, 0.116], [-0.13, 0.078, 0.09], [0.04, 0.07, 0.08], [0.07, 0.01, 0.01]]),
  shinWide: () => limb([[-0.44, 0.118, 0.126], [0.02, 0.106, 0.112], [0.05, 0.03, 0.03]]),
  culotte: () => limb([[-0.5, 0.15, 0.158, 0, 0.85], [-0.13, 0.078, 0.09], [0.05, 0.07, 0.08], [0.07, 0.01, 0.01]]), // reads as a skirt
  shinCropped: () => limb([[-0.27, 0.078, 0.084, 0, 0.8], [0.02, 0.08, 0.082], [0.05, 0.02, 0.02]]),
  shinBare: () => limb([[-0.46, 0.044, 0.046], [-0.16, 0.058, 0.064, 0.012], [0.03, 0.055, 0.058]]),
  cargoL: () => cargo(-1),
  cargoR: () => cargo(1),
  kneePad: () => block(0.11, 0.13, 0.03, 0, -0.02, -0.088, { rx: 0.06 }),
  coatTail: () => wrap([[-0.44, 0.135, 0.15, 0.012, 0.85], [-0.2, 0.118, 0.14, 0.008], [0.03, 0.106, 0.124]], 1.0, { cols: 6 }),
  // Shoes. Soles are separate, so they can have a colour of their own.
  sneaker: () => loft([[-0.06, 0.06, 0.126, -0.05], [-0.025, 0.056, 0.1, -0.03], [0.015, 0.05, 0.064], [0.07, 0.058, 0.064, 0.005, 0.8]], 6, 0.8),
  sole: () => loft([[-0.1, 0.064, 0.13, -0.05], [-0.06, 0.067, 0.136, -0.05]], 6, 0.8),
  boot: () => loft([[-0.055, 0.066, 0.13, -0.045], [-0.01, 0.063, 0.104, -0.025], [0.03, 0.07, 0.08], [0.13, 0.083, 0.096, -0.01], [0.14, 0.06, 0.06, -0.01, 0.6]], 6, 0.8),
  lugSole: () => loft([[-0.1, 0.074, 0.14, -0.045, 0.8], [-0.05, 0.072, 0.138, -0.045]], 6, 0.8),
  loafer: () => loft([[-0.085, 0.056, 0.122, -0.045], [-0.04, 0.052, 0.1, -0.035], [0.0, 0.046, 0.05]], 6, 0.85),
  ankle: () => loft([[-0.03, 0.04, 0.042], [0.08, 0.042, 0.044]], 5, 1),
};
const cargo = (side) => block(0.04, 0.17, 0.13, side * 0.088, -0.28, 0.005, { tone: 0.82 });

export const CARRIED = {
  neckphones: () => merge(
    at(shade(new THREE.TorusGeometry(0.13, 0.018, 3, 6, PI * 1.2)), 0, 0.57, -0.01, PI / 2 - 0.15, 0, -PI * 0.1),
    [-1, 1].map((s) => at(shade(new THREE.CylinderGeometry(0.044, 0.044, 0.035, 5), 1.5), s * 0.1, 0.535, -0.125, PI / 2, 0, s * 0.3)),
  ),
  lanyard: () => merge([-1, 1].map((s) => card(0.014, 0.25, s * 0.045, 0.415, -0.16, { rz: s * 0.28, rx: -0.1 }))),
  idCard: () => card(0.075, 0.1, 0, 0.25, -0.172),
  badge: () => block(0.066, 0.044, 0.012, -0.11, 0.36, -0.166, { ry: 0.3 }),
  pin: () => at(shade(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 6)), -0.118, 0.37, -0.15, PI / 2, 0, -0.25),
  strap: () => merge(card(0.036, 0.56, 0, 0.25, -0.168, { rz: 0.72 }), card(0.036, 0.56, 0, 0.25, 0.168, { rz: 0.72 }), block(0.09, 0.15, 0.2, -0.245, 0.02, 0.02, { tone: 1.2, rz: 0.06 })),
  toolPouch: () => merge(block(0.07, 0.13, 0.13, 0.215, -0.03, 0.0, { rz: 0.05 }), block(0.02, 0.1, 0.02, 0.215, 0.06, -0.03, { tone: 4 }), block(0.02, 0.08, 0.02, 0.215, 0.05, 0.03, { tone: 4 })),
  shoulderPatch: () => block(0.012, 0.055, 0.07, 0.074, -0.08, 0),
  watch: () => merge(at(shade(new THREE.CylinderGeometry(0.05, 0.05, 0.03, 8, 1, true)), 0, -0.3, 0), block(0.04, 0.04, 0.014, 0, -0.3, -0.05, { tone: 2 })),
  watchFace: () => card(0.03, 0.03, 0, -0.3, -0.06),
  backpack: () => merge(block(0.28, 0.34, 0.12, 0, 0.27, 0.215), block(0.2, 0.15, 0.045, 0, 0.2, 0.295, { tone: 0.82 }), block(0.24, 0.05, 0.13, 0, 0.455, 0.212, { tone: 1.2 }),
    pair((s) => patch(JACKET, 0.1, 0.565, s * 0.62, s * 0.86, { rows: 4, cols: 2, lift: 0.022, tone: 0.8 }))),
  backpackLight: () => card(0.13, 0.016, 0, 0.3, 0.3205),
  scarf: () => merge(at(torus(0.1, 0.046, 4, 7), 0, 0.575, 0, PI / 2, 0, 0, 1, 0.95, 1), block(0.085, 0.25, 0.026, 0.075, 0.42, -0.165, { rx: -0.08, rz: 0.08 })),
};
