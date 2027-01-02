// Materials and the instancing kit.
// Furniture code calls kit.box(...), kit.cyl(...) and so on. Nothing is drawn until
// kit.build(), which turns every (geometry, material) pair into one InstancedMesh.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALETTE, floorHeight } from './config.js';
import { centre, convexHull } from './navigation.js';
import * as tex from './textures.js';

export function createMaterials() {
  const std = (color, roughness, metalness, extra = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const wood = tex.walnutPlanks();
  const glow = tex.glowTexture();
  const additive = {
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  };

  const materials = {
    // Surfaces
    floorWood: std('#ffffff', 0.85, 0.05, wood),
    floorMetal: std('#ffffff', 0.42, 0.55, { map: tex.metalPanels() }),
    concrete: std('#6a6f7d', 0.92, 0, { map: tex.concrete() }),
    charcoal: std('#2a3142', 0.7, 0.1),
    black: std('#1f2431', 0.5, 0.2),
    steel: std('#343b4a', 0.42, 0.45),
    metal: std('#5b6577', 0.4, 0.5),
    aluminium: std(PALETTE.aluminium, 0.34, 0.6),
    gold: std(PALETTE.gold, 0.28, 0.9, { emissive: '#7a5518', emissiveIntensity: 0.55 }),
    walnut: std('#6a4936', 0.48, 0.05),
    walnutDark: std('#4b3428', 0.42, 0.08),
    fabric: std('#3a4257', 0.95, 0),
    leather: std('#3d2d33', 0.5, 0.05),
    sofa: std('#3b3852', 0.9, 0),
    ceramic: std('#ffffff', 0.4, 0),
    leaf: std('#2f6b4b', 0.8, 0, { side: THREE.DoubleSide }),
    soil: std('#15100e', 1, 0),
    red: std('#a52a35', 0.5, 0.2),
    // Glass: plain transparency. Transmission would render the scene twice.
    glass: std('#263653', 0.12, 0.3, { transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    window: std('#16233f', 0.1, 0.3, { transparent: true, opacity: 0.26, depthWrite: false }),
    // Light sources: unlit, tinted per instance.
    led: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    // Light falling on a surface: additive, tinted per instance.
    pool: new THREE.MeshBasicMaterial({ map: glow, ...additive }),
    wash: new THREE.MeshBasicMaterial({ map: tex.washTexture(), ...additive }),
  };
  for (const [name, material] of Object.entries(materials)) material.name = name;
  return materials;
}

// These never cast shadows.
const NO_CAST = new Set(['led', 'pool', 'wash', 'glass', 'window', 'floorWood', 'floorMetal']);
const NO_RECEIVE = new Set(['led', 'pool', 'wash', 'glass', 'window']);

const _position = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _quaternion = new THREE.Quaternion();
const _euler = new THREE.Euler();

/** Matrix for a position and Y rotation; the frame each piece of furniture is built in. */
export function frame(x, y, z, rotationY = 0) {
  return new THREE.Matrix4().makeRotationY(rotationY).setPosition(x, y, z);
}

/** Four-sided leaf with flat faces. Stored normals, because derived ones can glitch edge-on. */
function facetedCone() {
  const geometry = new THREE.ConeGeometry(1, 1, 4, 1).toNonIndexed();
  geometry.computeVertexNormals();
  return geometry;
}

export class Kit {
  constructor(materials) {
    this.materials = materials;
    this.buckets = new Map();
    this.geometries = new Map([
      ['box', new THREE.BoxGeometry(1, 1, 1)],
      ['cyl', new THREE.CylinderGeometry(1, 1, 1, 18)],
      ['disc', new THREE.CylinderGeometry(1, 1, 1, 72)],
      ['cone', new THREE.CylinderGeometry(0.45, 1, 1, 18, 1, true)],
      ['sphere', new THREE.IcosahedronGeometry(1, 1)],
      ['leaf', facetedCone()],
      ['handle', new THREE.TorusGeometry(1, 0.22, 6, 12)],
      ['plane', new THREE.PlaneGeometry(1, 1)],
    ]);
  }

  /** Adds one instance. `rot` is [x, y, z] in radians, `color` is a per-instance tint. */
  add(geometry, material, parent, [x, y, z], [sx, sy, sz], rot, color) {
    const key = `${geometry}|${material}`;
    if (!this.buckets.has(key)) this.buckets.set(key, { geometry, material, items: [] });
    _quaternion.setFromEuler(rot ? _euler.set(rot[0], rot[1], rot[2]) : _euler.set(0, 0, 0));
    const matrix = new THREE.Matrix4().compose(_position.set(x, y, z), _quaternion, _scale.set(sx, sy, sz));
    if (parent) matrix.premultiply(parent);
    const item = { matrix, color, mesh: null, index: -1 };
    this.buckets.get(key).items.push(item);
    this.recording?.push(item);
  }

  /** Runs `fn` and returns the instances it added, so they can be moved after build(). */
  record(fn) {
    const outer = this.recording;
    this.recording = [];
    fn();
    const items = this.recording;
    this.recording = outer;
    return items;
  }

  /**
   * Floor outlines of everything a walker could bump into: [x, z] hulls of each
   * instance's bounding box, where it stands between ankle and head height.
   */
  footprints() {
    const outlines = [];
    const corner = new THREE.Vector3();
    for (const { geometry, material, items } of this.buckets.values()) {
      if (NO_RECEIVE.has(material) && material !== 'glass') continue;
      const shape = this.geometries.get(geometry);
      shape.computeBoundingBox();
      const { min, max } = shape.boundingBox;
      for (const { matrix } of items) {
        const points = [];
        let low = Infinity;
        let high = -Infinity;
        for (let i = 0; i < 8; i++) {
          corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(matrix);
          points.push([corner.x, corner.z]);
          low = Math.min(low, corner.y);
          high = Math.max(high, corner.y);
        }
        const hull = convexHull(points);
        const [cx, cz] = centre(hull);
        const floor = floorHeight(cx, cz);
        if (high > floor + 0.25 && low < floor + 2.2) outlines.push(hull);
      }
    }
    return outlines;
  }

  /** Box centred on x/z whose underside is at y. */
  box(material, parent, x, y, z, w, h, d, rot, color) {
    this.add('box', material, parent, [x, y + h / 2, z], [w, h, d], rot, color);
  }

  /** Rounded box, same placement as box(). Geometry is cached per size. */
  round(material, parent, x, y, z, w, h, d, radius = 0.05, rot, color) {
    const key = `round:${w}:${h}:${d}:${radius}`;
    if (!this.geometries.has(key)) {
      this.geometries.set(key, new RoundedBoxGeometry(w, h, d, 2, Math.min(radius, w / 2.01, h / 2.01, d / 2.01)));
    }
    this.add(key, material, parent, [x, y + h / 2, z], [1, 1, 1], rot, color);
  }

  /** Upright cylinder whose underside is at y. */
  cyl(material, parent, x, y, z, radius, h, rot, color) {
    this.add('cyl', material, parent, [x, y + h / 2, z], [radius, h, radius], rot, color);
  }

  /** Like cyl(), but smooth enough for circles several units wide. */
  disc(material, parent, x, y, z, radius, h, color) {
    this.add('disc', material, parent, [x, y + h / 2, z], [radius, h, radius], null, color);
  }

  /** Light pool lying flat on a surface. */
  pool(parent, x, y, z, w, d, color, strength = 1) {
    const tint = new THREE.Color(color).multiplyScalar(strength);
    this.add('plane', 'pool', parent, [x, y, z], [w, d, 1], [-Math.PI / 2, 0, 0], tint);
  }

  /** Light falling down a wall from a strip at height y; faces local +z. */
  wash(parent, x, y, z, w, h, color, strength = 1) {
    const tint = new THREE.Color(color).multiplyScalar(strength);
    this.add('plane', 'wash', parent, [x, y - h / 2, z], [w, h, 1], null, tint);
  }

  build() {
    const group = new THREE.Group();
    group.name = 'furniture-instances';
    const white = new THREE.Color('#ffffff');
    const tint = new THREE.Color();
    for (const [key, { geometry, material, items }] of this.buckets) {
      const mesh = new THREE.InstancedMesh(this.geometries.get(geometry), this.materials[material], items.length);
      mesh.name = `inst:${key}`;
      const tinted = items.some((item) => item.color);
      items.forEach((item, i) => {
        item.mesh = mesh;
        item.index = i;
        mesh.setMatrixAt(i, item.matrix);
        if (tinted) mesh.setColorAt(i, item.color ? tint.set(item.color) : white);
      });
      mesh.castShadow = !NO_CAST.has(material);
      mesh.receiveShadow = !NO_RECEIVE.has(material);
      mesh.matrixAutoUpdate = false;
      if (material === 'pool' || material === 'wash') mesh.renderOrder = 1;
      if (material === 'glass' || material === 'window') mesh.renderOrder = 3;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    this.buckets.clear();
    return group;
  }
}
