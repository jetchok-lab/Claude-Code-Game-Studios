// Draws the people. Each body part is one InstancedMesh shared by everybody, and each
// person is a set of bone matrices solved from a pose (see poses.js).
import * as THREE from 'three';
import { BODY, hasPart, part, triangles } from './people-geometry.js';
import { partsOf } from './appearance.js';
import { P } from './poses.js';
import { glowTexture } from './textures.js';

const BONES = [
  'pelvis', 'chest', 'torso', 'head', 'eyes', 'brows',
  'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'folder', 'mug', 'shadow',
];
const MAX_TRIANGLES = 1500;
const PROPS = [
  { shape: 'folder', bone: 'folder', color: '#4f8fd8', material: 'cloth', strength: 1 },
  { shape: 'mug', bone: 'mug', color: '#ffffff', material: 'cloth', strength: 1 },
  { shape: 'shadow', bone: 'shadow', color: '#ffffff', material: 'shadow', strength: 1 },
];

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _v = new THREE.Vector3();
const _joint = new THREE.Vector3();
const _target = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _bend = new THREE.Vector3();
const _mid = new THREE.Vector3();
const _one = new THREE.Vector3(1, 1, 1);
const WIDTH_AND_DEPTH = [0, 1, 2, 8, 9, 10]; // the x and z axes inside a matrix
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

const rotate = (matrix, x, y, z) => matrix.multiply(_m.makeRotationFromEuler(_e.set(x, y, z, 'YXZ')));
const shift = (matrix, x, y, z) => matrix.multiply(_m.makeTranslation(x, y, z));

/** Bone that hangs from `a` to `b` with its hinge along `hinge`. */
function hang(out, a, b, hinge) {
  Y.subVectors(a, b).normalize();
  X.copy(hinge);
  Z.crossVectors(X, Y).normalize();
  X.crossVectors(Y, Z);
  return out.makeBasis(X, Y, Z).setPosition(a);
}

/** Two-bone limb from `joint` to `target`. `side` +1 folds like a knee, -1 like an elbow. */
function limb(upper, lower, joint, target, l1, l2, pole, side) {
  _dir.subVectors(target, joint);
  const reach = Math.min(_dir.length(), (l1 + l2) * 0.998) || 1e-4;
  _dir.normalize();
  target.copy(joint).addScaledVector(_dir, reach);
  _bend.copy(pole).addScaledVector(_dir, -pole.dot(_dir)).normalize();
  const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  _mid.copy(joint).addScaledVector(_dir, along).addScaledVector(_bend, out);
  const hinge = _pole.crossVectors(_dir, _bend).multiplyScalar(side);
  hang(upper, joint, _mid, hinge);
  hang(lower, _mid, target, hinge);
}

export class People {
  /** `designs` come from dressStudio(). Nothing is created per frame after this. */
  constructor(scene, materials, designs) {
    const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, side: THREE.DoubleSide });
    cloth.name = 'people';
    const shadow = new THREE.MeshBasicMaterial({
      color: '#000000', alphaMap: glowTexture(), transparent: true, opacity: 0.62, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    const looks = { cloth, shadow, gold: materials.gold, led: materials.led };
    const buckets = new Map();
    const tint = new THREE.Color();

    this.members = designs.map((design) => {
      const pieces = [...partsOf(design, hasPart), ...PROPS];
      const total = pieces.reduce((sum, piece) => sum + triangles(piece.shape), 0);
      if (total > MAX_TRIANGLES) console.error(`${design.id} has ${total} triangles; the limit is ${MAX_TRIANGLES}`);
      const bones = BONES.map(() => new THREE.Matrix4());
      const member = { design, bones, pieces: [], triangles: total, folder: null, mug: null };
      for (const { shape, bone, color, material, strength, wide = 1 } of pieces) {
        const key = `${shape}|${material}`;
        if (!buckets.has(key)) buckets.set(key, { shape, material, colors: [] });
        const bucket = buckets.get(key);
        const piece = { bucket, index: bucket.colors.length, bone: BONES.indexOf(bone), wide };
        bucket.colors.push(tint.set(color).multiplyScalar(strength).clone());
        member.pieces.push(piece);
        if (shape === 'folder' || shape === 'mug') member[shape] = piece;
      }
      return member;
    });

    this.group = new THREE.Group();
    this.group.name = 'people';
    this.meshes = [];
    for (const [key, bucket] of buckets) {
      const mesh = new THREE.InstancedMesh(part(bucket.shape), looks[bucket.material], bucket.colors.length);
      mesh.name = `people:${key}`;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      bucket.colors.forEach((color, i) => mesh.setColorAt(i, color));
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = bucket.material === 'cloth';
      if (bucket.material === 'shadow') mesh.renderOrder = 1;
      bucket.mesh = mesh;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    scene.add(this.group);
  }

  tint(member, prop, color) {
    const { bucket, index } = member[prop];
    bucket.mesh.setColorAt(index, _tint.set(color));
    bucket.mesh.instanceColor.needsUpdate = true;
  }

  /** Solves one person's bones from a pose and writes them to the shared meshes. */
  place(member, pose, x, y, z, yaw) {
    const { bones, design } = member;
    const [pelvis, chest, torso, head, eyes, brows] = bones;
    pelvis.makeTranslation(pose[P.x], pose[P.y], pose[P.z]);
    rotate(pelvis, -pose[P.lean], pose[P.yaw], pose[P.roll]);
    shift(chest.copy(pelvis), 0, 0.08, 0);
    rotate(chest, -pose[P.chestLean], pose[P.chestYaw], pose[P.chestRoll]);
    shift(chest, 0, -0.08, 0);
    torso.copy(chest).scale(_v.set(design.build, 1, design.build * (1 + pose[P.breath])));
    shift(head.copy(chest), 0, 0.61, -0.01);
    rotate(head, -pose[P.nod], pose[P.turn], pose[P.tilt]);
    shift(eyes.copy(head), 0, 0.2, 0).scale(_v.set(1, pose[P.eyes], 1));
    shift(brows.copy(head), 0, pose[P.brows], 0);

    for (let i = 0; i < 2; i++) {
      const side = i ? 1 : -1;
      const a = i ? 9 : 6;
      _joint.set(side * BODY.shoulderX * design.build, BODY.shoulderY + pose[P.shrug + i], 0).applyMatrix4(chest);
      _target.fromArray(pose, P.hand + i * 3);
      limb(bones[a], bones[a + 1], _joint, _target, BODY.upperArm, BODY.foreArm, _v.set(side * pose[P.elbow + i], -1, 0.55), -1);
      shift(bones[a + 2].copy(bones[a + 1]), 0, -BODY.foreArm, 0);
      rotate(bones[a + 2], pose[P.wrist + i], side * pose[P.twist + i], 0);
      const l = i ? 15 : 12;
      _joint.set(side * BODY.hipX, BODY.hipY, 0).applyMatrix4(pelvis);
      _target.fromArray(pose, P.foot + i * 3);
      _target.y += BODY.ankle;
      limb(bones[l], bones[l + 1], _joint, _target, BODY.thigh, BODY.shin, _v.set(side * pose[P.knee], 0.2, -1), 1);
      bones[l + 2].makeTranslation(_target.x, _target.y, _target.z);
      rotate(bones[l + 2], pose[P.toe + i], -side * 0.14, 0);
    }
    if (pose[P.folder] > 0.02) {
      const grow = Math.min(1, pose[P.folder] * 1.4);
      bones[18].compose(
        _v.set((pose[P.hand] + pose[P.hand + 3]) / 2, (pose[P.hand + 1] + pose[P.hand + 4]) / 2 + 0.06, (pose[P.hand + 2] + pose[P.hand + 5]) / 2 - 0.05),
        _q.setFromEuler(_e.set(-0.35, 0, 0)), X.setScalar(grow),
      );
    } else bones[18].copy(HIDDEN);
    if (pose[P.mug] > 0.5) {
      bones[19].copy(bones[8]);
      _v.setFromMatrixPosition(bones[19]);
      bones[19].compose(_v.set(_v.x + 0.02, _v.y + 0.03, _v.z - 0.085), _q.setFromEuler(_e.set(pose[P.sip], 0, 0)), _one);
    } else bones[19].copy(HIDDEN);
    const wide = pose[P.y] < 0.9 ? 1.25 : 0.95;
    bones[20].compose(_v.set(pose[P.x], 0.03 - pose[P.hop], pose[P.z] - (wide - 0.95) * 0.6), _q.identity(), X.set(wide, 1, wide));

    const root = _root.makeRotationY(yaw).setPosition(x, y + pose[P.hop], z).scale(_v.setScalar(design.height));
    for (const bone of bones) bone.premultiply(root);
    for (const { bucket, index, bone, wide } of member.pieces) {
      const { array } = bucket.mesh.instanceMatrix;
      const at = index * 16;
      bones[bone].toArray(array, at);
      if (wide === 1) continue;
      for (const i of WIDTH_AND_DEPTH) array[at + i] *= wide; // thicker or slimmer, same length
    }
  }

  /** Call once per frame after placing everybody. */
  commit() {
    for (const mesh of this.meshes) mesh.instanceMatrix.needsUpdate = true;
  }

  /** World position of a point above the head. */
  crown(member, out) {
    out.set(0, 0.22, 0).applyMatrix4(member.bones[3]); // middle of the head
    out.y += 0.36 * member.design.height;
    return out;
  }
}
const _root = new THREE.Matrix4();
const _tint = new THREE.Color();
