// Real lights, environment reflections and shadow set-up.
// Most coloured light is not here: it is `pool` and `wash` planes (see kit.js).
import * as THREE from 'three';
import { ROOM, PALETTE } from './config.js';

/** Real point lights. Few on purpose: each one costs time on every lit pixel. */
const POINTS = [
  // name, position, colour, intensity, range
  ['directors', [-21.5, 4.6, -14.5], '#ffcf98', 80, 16],
  ['war-room', [22.7, 4.4, -14], '#b9b0ff', 75, 15],
  ['lounge-violet', [20.5, 3.6, 11.5], PALETTE.violet, 44, 14],
  ['lounge-cyan', [27.5, 3.2, 10.5], PALETTE.cyan, 12, 9],
  ['entrance', [-26, 3.6, 14.5], PALETTE.magenta, 24, 13],
  ['owner', [-18.6, 3.6, 15], PALETTE.cyan, 20, 10],
  ['back-wall', [-0.5, 3.6, -16.5], '#6f8cff', 34, 15],
  ['engine', [25.6, 4.2, -4.5], '#86a4c8', 26, 12],
];

/** A tiny room of soft coloured panels, used only for reflections. */
function reflectionRoom() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0a0d18');
  const panel = (color, strength, position, size) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(...size), material);
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel('#9fb4e8', 3.2, [0, 9, 0], [9, 5]);
  panel(PALETTE.violet, 2.6, [-9, 3, -3], [7, 3]);
  panel(PALETTE.cyan, 1.8, [-3, 2, -9], [6, 2]);
  panel(PALETTE.magenta, 1.8, [7, 2, -8], [4, 2]);
  panel('#ffb871', 1.6, [8, 4, 5], [4, 3]);
  return scene;
}

export function buildLighting({ scene, renderer }) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(reflectionRoom(), 0.03).texture;
  pmrem.dispose();

  scene.add(new THREE.HemisphereLight('#aab2d2', '#54424f', 2.3));

  const key = new THREE.DirectionalLight('#d3d8f2', 2.4);
  key.name = 'light:key';
  key.position.set(16, 38, 26);
  key.castShadow = true;
  key.shadow.mapSize.set(4096, 4096);
  const reach = Math.hypot(ROOM.width, ROOM.depth) / 2 + 1;
  Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 100 });
  key.shadow.radius = 3;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.04;
  scene.add(key);

  for (const [name, position, color, intensity, range] of POINTS) {
    const light = new THREE.PointLight(color, intensity, range, 1.8);
    light.name = `light:${name}`;
    light.position.set(...position);
    scene.add(light);
  }
}
