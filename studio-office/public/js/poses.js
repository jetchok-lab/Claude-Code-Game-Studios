// Every pose and movement, as plain numbers. A pose says where the hips, chest, head,
// hands and feet are; people.js bends the arms and legs to match. No Three.js here.
//
// Space: metres-like office units relative to the person, +x their right, -z forward.
// Angles: lean and nod are positive forwards, turn and yaw are positive to the left.

/** Index of each value inside a pose array. Left comes first where there are two. */
export const P = {
  x: 0, y: 1, z: 2, lean: 3, yaw: 4, roll: 5,
  chestLean: 6, chestYaw: 7, chestRoll: 8, breath: 9,
  nod: 10, turn: 11, tilt: 12, eyes: 13, brows: 14,
  shrug: 15, hand: 17, elbow: 23, wrist: 25, twist: 27,
  foot: 29, toe: 35, knee: 37, folder: 38, mug: 39, sip: 40, hop: 41,
};
export const POSE_SIZE = 42;

const { sin, cos, PI, max, min, abs } = Math;
const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => { const k = min(1, max(0, t)); return k * k * (3 - 2 * k); };
/** 0 outside [a, d], 1 inside [b, c], smooth in between. */
const hold = (t, a, b, c, d) => ease((t - a) / (b - a)) * (1 - ease((t - c) / (d - c)));

function hands(p, lx, ly, lz, rx, ry, rz) {
  p[P.hand] = lx; p[P.hand + 1] = ly; p[P.hand + 2] = lz;
  p[P.hand + 3] = rx; p[P.hand + 4] = ry; p[P.hand + 5] = rz;
}
function pull(p, side, x, y, z, k) {
  const i = P.hand + side * 3;
  p[i] = mix(p[i], x, k); p[i + 1] = mix(p[i + 1], y, k); p[i + 2] = mix(p[i + 2], z, k);
}
function feet(p, lx, lz, rx, rz) {
  p[P.foot] = lx; p[P.foot + 1] = 0; p[P.foot + 2] = lz;
  p[P.foot + 3] = rx; p[P.foot + 4] = 0; p[P.foot + 5] = rz;
}
const both = (p, at, a, b = a) => { p[at] = a; p[at + 1] = b; };

/** Breathing, blinking and the small drift that keeps a still person alive. */
function alive(p, c) {
  const { time: t, phase } = c;
  const breath = sin(t * 1.5 + phase * 9);
  p[P.breath] = 0.018 + breath * 0.018;
  both(p, P.shrug, breath * 0.004);
  const blink = (t * 0.27 + phase * 7) % 1;
  p[P.eyes] = blink < 0.03 ? 0.12 : 1;
  p[P.turn] += sin(t * 0.37 + phase * 20) * 0.1 + sin(t * 0.83 + phase * 31) * 0.05;
  p[P.nod] += sin(t * 0.53 + phase * 12) * 0.03;
  p[P.tilt] += sin(t * 0.29 + phase * 17) * 0.03;
}

function sitBase(p, c) {
  const k = 1 / c.height;
  p.fill(0);
  p[P.y] = 0.745 * k;
  p[P.z] = 0.06;
  p[P.chestLean] = -0.03;
  p[P.nod] = 0.05;
  feet(p, -0.13, -0.42, 0.14, -0.48);
  if (c.variety < 0.34) hands(p, -0.14, 0.9 * k, -0.27, 0.14, 0.9 * k, -0.25); // hands on lap
  else if (c.variety < 0.67) hands(p, -0.37 * k, 0.93 * k, -0.14, 0.15, 0.9 * k, -0.27); // one on the armrest
  else hands(p, -0.37 * k, 0.93 * k, -0.12, 0.37 * k, 0.93 * k, -0.12);
  both(p, P.elbow, 0.55);
  both(p, P.twist, 0.25);
  both(p, P.wrist, -0.2);
  p[P.knee] = 0.12;
}

function standBase(p, c) {
  const sway = sin(c.time * 0.55 + c.phase * 15);
  p.fill(0);
  p[P.y] = 1.025;
  p[P.x] = sway * 0.018;
  p[P.roll] = sway * 0.022;
  p[P.chestRoll] = -sway * 0.03;
  feet(p, -0.11, 0.02, 0.12, -0.04);
  hands(p, -0.275, 0.89, -0.04, 0.275, 0.89, -0.05);
  both(p, P.elbow, 0.5);
  both(p, P.twist, 1.2);
  if (!c.carry && c.standing === 'folded') {
    hands(p, 0.1, 1.27, -0.2, -0.1, 1.22, -0.235);
    both(p, P.elbow, 1.1);
    both(p, P.twist, 0);
  } else if (!c.carry && c.standing === 'hip') {
    hands(p, -0.275, 0.89, -0.04, 0.2, 1.05, 0.03);
    p[P.elbow + 1] = 2.2;
  }
}

/** Little things people do while nothing happens. Each runs once, from u = 0 to 1. */
export const GESTURES = {
  lookAround: { seconds: 5, apply(p, c, u) {
    const k = hold(u, 0, 0.2, 0.8, 1);
    const side = c.phase > 0.5 ? 1 : -1;
    p[P.turn] += k * side * mix(0.65, -0.45, ease((u - 0.4) / 0.2));
    p[P.chestYaw] += k * side * mix(0.16, -0.1, ease((u - 0.42) / 0.2));
  } },
  leanBack: { seconds: 7, seated: true, apply(p, c, u) {
    const k = hold(u, 0, 0.18, 0.8, 1);
    p[P.chestLean] -= k * 0.24;
    p[P.nod] -= k * 0.14;
    p[P.z] -= k * 0.03;
    const head = 1.56 / c.height;
    if (c.phase > 0.5) { // hands behind the head
      pull(p, 0, -0.1, head, 0.26, k); pull(p, 1, 0.1, head, 0.26, k);
      both(p, P.elbow, mix(0.55, 4, k));
    }
    p[P.foot + 2] -= k * 0.1;
  } },
  stretch: { seconds: 4, apply(p, c, u) {
    const k = hold(u, 0, 0.35, 0.65, 1);
    const top = p[P.y] + 1.08;
    pull(p, 0, -0.14, top, -0.04, k); pull(p, 1, 0.14, top, -0.04, k);
    both(p, P.elbow, mix(0.5, 1.6, k));
    p[P.chestLean] -= k * 0.1;
    p[P.nod] -= k * 0.16;
    if (k > 0.5) p[P.eyes] = 0.25;
  } },
  chin: { seconds: 6, apply(p, c, u) {
    const k = hold(u, 0, 0.16, 0.84, 1);
    pull(p, 1, 0.07, p[P.y] + 0.53, -0.25, k);
    pull(p, 0, 0.06, p[P.y] + 0.24, -0.2, k);
    p[P.wrist + 1] = mix(p[P.wrist + 1], -0.5, k);
    p[P.tilt] += k * 0.1;
    p[P.nod] += k * 0.08;
    p[P.chestLean] += k * 0.05;
  } },
  sip: { seconds: 6.5, seated: true, desk: true, apply(p, c, u) {
    const k = 1 / c.height;
    const reach = hold(u, 0, 0.17, 0.83, 1);
    const drink = hold(u, 0.22, 0.38, 0.6, 0.76);
    p[P.chestLean] += reach * (1 - drink) * 0.3;
    p[P.chestYaw] -= reach * (1 - drink) * 0.3;
    pull(p, 0, -0.5 * k, 1.02 * k, (c.mugZ + 0.1) * k, reach);
    pull(p, 0, -0.035, p[P.y] + 0.71, -0.285, drink);
    p[P.nod] += -drink * 0.1 + reach * (1 - drink) * 0.1;
    p[P.turn] = mix(p[P.turn], drink > 0.1 ? 0 : 0.3, reach);
    p[P.twist] = mix(p[P.twist], 1.2, reach);
    p[P.mug] = u > 0.18 && u < 0.81 ? 1 : 0;
    p[P.sip] = hold(u, 0.34, 0.42, 0.56, 0.64) * 0.6;
  } },
};

/** Short actions on request, from u = 0 to 1. `c.side` is -1 when the other person is on the left. */
export const ACTS = {
  /** Standing: reaches forward and down to put a folder on a desk. */
  give: { seconds: 1, apply(p, c, u) {
    const k = hold(u, 0, 0.45, 0.6, 1);
    p[P.chestLean] += k * 0.34;
    p[P.nod] += k * 0.16;
    pull(p, 0, -0.14, 1.12, -0.6, k); pull(p, 1, 0.14, 1.12, -0.6, k);
  } },
  /** Seated: turns to the visitor and takes the folder. */
  take: { seconds: 1.5, apply(p, c, u) {
    const k = hold(u, 0, 0.3, 0.6, 1);
    p[P.chestYaw] -= k * c.side * 0.5;
    p[P.turn] = mix(p[P.turn], -c.side * 0.7, k);
    p[P.nod] -= k * 0.12;
    const arm = c.side < 0 ? 0 : 1;
    pull(p, arm, c.side * 0.52, p[P.y] + 0.42, -0.32, k);
  } },
  /** Standing: bends over the work on a desk to read it. */
  review: { seconds: 3.2, apply(p, c, u) {
    const k = hold(u, 0, 0.16, 0.84, 1);
    p[P.chestLean] += k * 0.28;
    p[P.nod] += k * 0.3;
    pull(p, 0, -0.1, 1.1, -0.5, k); pull(p, 1, 0.05, p[P.y] + 0.52, -0.25, k);
  } },
};

/** Each pose writes all values into `p`. `c` is the person's context (see cast.js). */
export const POSES = {
  sit(p, c) { sitBase(p, c); alive(p, c); },

  stand(p, c) { standBase(p, c); alive(p, c); },

  typing(p, c) {
    const k = 1 / c.height;
    const t = c.time;
    const f = c.phase * 40;
    sitBase(p, c);
    alive(p, c);
    // Bursts of typing with short pauses to read.
    const busy = ease(sin(t * 0.9 + f) * 1.6 + sin(t * 0.37 + f * 2) + 1.3);
    const tap = (shift) => max(0, sin(t * 11 + shift) * sin(t * 4.3 + shift * 1.7)) * 0.022 * busy;
    const glide = (shift) => sin(t * 1.9 + shift) * 0.03 * busy;
    const mouse = ease((sin(t * 0.31 + f * 3) - 0.72) * 8); // now and then the right hand takes the mouse
    hands(p, -0.1 * k + glide(f), 1.045 * k + tap(f), c.keyZ * k + 0.1,
      mix(0.1 * k + glide(f + 2), 0.47 * k, mouse), 1.045 * k + tap(f + 2) * (1 - mouse) + 0.015 * mouse, c.keyZ * k + 0.1);
    both(p, P.elbow, 0.8);
    both(p, P.twist, 0);
    both(p, P.wrist, -0.45);
    p[P.chestLean] = 0.1 + sin(t * 0.43 + f) * 0.02;
    p[P.chestYaw] = sin(t * 0.61 + f) * 0.02 - mouse * 0.05;
    p[P.nod] = 0.1 + sin(t * 0.7 + f) * 0.03;
    p[P.turn] = c.monitors > 1 ? ease(sin(t * 0.25 + f) * 4 + 0.5) * 0.44 - 0.22 : p[P.turn] * 0.5;
    p[P.tilt] = 0.03;
    feet(p, -0.13, -0.46, 0.14, -0.4);
  },

  /** At the War Room table: leaning in, hands on the table, explaining something now and then. */
  meeting(p, c) {
    const t = c.time;
    const f = c.phase * 40;
    (c.seated ? sitBase : standBase)(p, c);
    alive(p, c);
    const k = 1 / c.height;
    const point = ease((sin(t * 0.47 + f) - 0.35) * 4);
    if (c.seated) {
      hands(p, -0.2, 1.06 * k, -0.5, 0.2, 1.06 * k, -0.5);
      both(p, P.elbow, 1);
      both(p, P.twist, 0);
      p[P.chestLean] = 0.14;
    }
    pull(p, 1, 0.16 + sin(t * 2.1 + f) * 0.05, p[P.y] + 0.42 + sin(t * 3.1 + f) * 0.04, -0.42, point);
    p[P.nod] = 0.08 + sin(t * 1.3 + f) * 0.05;
    p[P.turn] = sin(t * 0.33 + f) * 0.5;
  },

  walk(p, c) {
    const a = c.stride * PI * 2;
    const go = c.pace; // 0 standing .. 1 full speed
    p.fill(0);
    p[P.y] = 1.02 - 0.05 * go + cos(a * 2) * 0.016 * go;
    p[P.x] = sin(a) * 0.016 * go;
    p[P.lean] = 0.045 * go;
    p[P.yaw] = cos(a) * 0.07 * go;
    p[P.chestYaw] = -cos(a) * 0.15 * go;
    p[P.chestLean] = 0.02;
    p[P.turn] = cos(a) * 0.07 * go;
    for (let i = 0; i < 2; i++) {
      const u = (c.stride + i * 0.5) % 1; // first half on the ground, second half swinging
      const planted = u < 0.5;
      const s = planted ? u * 2 : u * 2 - 1;
      const reach = 0.33 * go;
      const at = P.foot + i * 3;
      p[at] = (i ? 1 : -1) * 0.09;
      p[at + 1] = planted ? 0 : sin(s * PI) * 0.13 * go;
      p[at + 2] = planted ? mix(-reach, reach, s) : mix(reach, -reach, ease(s));
      p[P.toe + i] = go * (planted ? mix(0.18, -0.3, ease(s * 1.2 - 0.2)) : mix(-0.5, 0.25, s));
      const swing = cos(a + i * PI); // arms move against the legs
      const h = P.hand + i * 3;
      p[h] = (i ? 1 : -1) * (0.29 - 0.03 * go);
      p[h + 1] = 0.94 + abs(swing) * 0.035 * go;
      p[h + 2] = -0.05 + swing * 0.2 * go;
    }
    both(p, P.elbow, 0.4);
    both(p, P.twist, 1.2);
    const turn = p[P.turn];
    alive(p, c);
    p[P.turn] = turn * 0.6 + p[P.turn] * 0.4;
  },

  raise(p, c) {
    (c.seated ? sitBase : standBase)(p, c);
    alive(p, c);
    const wave = sin(c.time * 3.2) * 0.035;
    pull(p, 1, 0.3 + wave, p[P.y] + 1.06, -0.06, 1);
    p[P.elbow + 1] = 1;
    p[P.twist + 1] = 0;
    p[P.wrist + 1] = 0;
    p[P.shrug + 1] += 0.045;
    p[P.chestRoll] += 0.07;
    p[P.tilt] += 0.06;
    p[P.brows] = 0.014;
  },

  sleep(p, c) {
    const k = 1 / c.height;
    sitBase(p, c);
    const breath = sin(c.time * 0.9 + c.phase * 9);
    const side = c.phase > 0.5 ? 1 : -1;
    p[P.breath] = 0.03 + breath * 0.03;
    p[P.lean] = 0.28;
    p[P.chestLean] = 0.8 + breath * 0.012;
    p[P.nod] = 0.05;
    p[P.turn] = side * 0.75;
    p[P.tilt] = side * 0.35;
    p[P.eyes] = 0.1;
    hands(p, 0.15, 1.0 * k, -0.55, -0.15, 1.0 * k, -0.48);
    both(p, P.elbow, 2.6);
    both(p, P.twist, 0);
    both(p, P.wrist, 0);
  },

  slump(p, c) {
    (c.seated ? sitBase : standBase)(p, c);
    alive(p, c);
    const shake = max(0, 1 - c.poseTime / 2.6) * sin(c.poseTime * 7) * 0.32; // a short "no"
    p[P.chestLean] += 0.2;
    p[P.nod] = 0.42;
    p[P.turn] = shake + sin(c.time * 0.4) * 0.05;
    p[P.brows] = -0.008;
    both(p, P.shrug, -0.02);
    if (c.seated) hands(p, -0.1, 0.9 / c.height, -0.33, 0.1, 0.9 / c.height, -0.32);
    else hands(p, -0.27, 0.91, -0.12, 0.27, 0.91, -0.12);
  },

  /** Two hops with both arms up. Lasts CHEER_SECONDS. */
  cheer(p, c) {
    standBase(p, c);
    alive(p, c);
    const u = (c.poseTime % 0.62) / 0.62;
    const jumping = c.poseTime > 0.1 && c.poseTime < 1.34;
    const air = jumping ? max(0, sin((u - 0.22) / 0.62 * PI)) * (u > 0.22 && u < 0.84 ? 1 : 0) : 0;
    const crouch = jumping ? 1 - ease(abs(u - 0.06) / 0.16) : 0;
    p[P.hop] = air * 0.2;
    p[P.y] = 1.025 - crouch * 0.11;
    const k = hold(c.poseTime, 0, 0.3, CHEER_SECONDS - 0.5, CHEER_SECONDS);
    const wave = sin(c.time * 9) * 0.04;
    pull(p, 0, -0.33 + wave, p[P.y] + 1.02, -0.06, k);
    pull(p, 1, 0.33 + wave, p[P.y] + 1.02, -0.06, k);
    both(p, P.elbow, mix(0.5, 1.5, k));
    both(p, P.twist, 1.2 * (1 - k));
    p[P.nod] -= 0.14 * k;
    p[P.brows] = 0.016 * k;
    p[P.toe] = p[P.toe + 1] = -air * 0.5;
  },
};
export const CHEER_SECONDS = 2.1;

/** Extras laid over any pose. `k` runs 0 to 1. */
export function holdFolder(p, c, k) {
  if (k <= 0) return;
  const y = c.seated ? p[P.y] + 0.24 : p[P.y] + 0.2;
  const bob = c.pace * sin(c.stride * PI * 4) * 0.008;
  pull(p, 0, -0.17, y + bob, -0.27, k);
  pull(p, 1, 0.17, y + bob, -0.27, k);
  for (let i = 0; i < 2; i++) {
    p[P.elbow + i] = mix(p[P.elbow + i], 0.7, k);
    p[P.twist + i] = mix(p[P.twist + i], 1.3, k);
  }
  p[P.folder] = k;
}
export function talk(p, c, k) {
  if (k <= 0) return;
  const t = c.time;
  p[P.nod] += sin(t * 5.1) * 0.045 * k;
  p[P.tilt] += sin(t * 2.3) * 0.04 * k;
  if (!c.carry) pull(p, 1, 0.24 + sin(t * 2.9) * 0.05, p[P.y] + 0.3 + sin(t * 4.3) * 0.05, -0.27, 0.9 * k);
}
