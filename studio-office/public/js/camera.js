// Orthographic camera, OrbitControls limits and eased preset views.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA, PRESETS, ROOM } from './config.js';

const RAD = Math.PI / 180;
const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

export function createCameraRig(canvas) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, CAMERA.distance * 2.2);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.minZoom = CAMERA.minZoom;
  controls.maxZoom = CAMERA.maxZoom;
  // Stay on the open front-right side, above the floor and in front of both walls.
  controls.minPolarAngle = 20 * RAD;
  controls.maxPolarAngle = 76 * RAD;
  controls.minAzimuthAngle = 4 * RAD;
  controls.maxAzimuthAngle = 86 * RAD;

  const home = { polar: (90 - CAMERA.elevationDeg) * RAD, azimuth: CAMERA.azimuthDeg * RAD };
  const spherical = new THREE.Spherical();
  let frustum = { width: 1, height: 1 };
  let tween = null;
  let current = PRESETS[0];

  const place = (target, polar, azimuth, zoom) => {
    controls.target.copy(target);
    camera.position.setFromSpherical(spherical.set(CAMERA.distance, polar, azimuth)).add(target);
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    camera.lookAt(target);
  };
  const zoomFor = ([w, h]) => THREE.MathUtils.clamp(Math.min(frustum.width / w, frustum.height / h), CAMERA.minZoom, CAMERA.maxZoom);

  /** Flies to a preset id. Pass seconds = 0 to jump. */
  function goTo(id, seconds = CAMERA.transitionSeconds) {
    const preset = PRESETS.find((p) => p.id === id);
    if (!preset) return false;
    current = preset;
    return fly(new THREE.Vector3(...preset.target), preset.size, seconds);
  }

  /** Flies to any point and fits [width, height] world units around it. */
  function focusOn(point, size, seconds = CAMERA.transitionSeconds) {
    current = null;
    return fly(point.clone(), size, seconds);
  }

  function fly(target, size, seconds) {
    const to = { target, ...home, zoom: zoomFor(size) };
    if (seconds <= 0) {
      tween = null;
      controls.enabled = true;
      place(to.target, to.polar, to.azimuth, to.zoom);
      controls.update();
      return true;
    }
    tween = {
      from: { target: controls.target.clone(), polar: controls.getPolarAngle(), azimuth: controls.getAzimuthalAngle(), zoom: camera.zoom },
      to, seconds, elapsed: 0,
    };
    controls.enabled = false;
    return true;
  }

  const cancel = () => {
    if (!tween) return;
    tween = null;
    controls.enabled = true;
  };
  // Capture phase: the user's own input takes over before OrbitControls sees it.
  canvas.addEventListener('pointerdown', cancel, { capture: true });
  canvas.addEventListener('wheel', cancel, { capture: true, passive: true });

  const point = new THREE.Vector3();
  function update(delta) {
    if (tween) {
      tween.elapsed += delta;
      const t = Math.min(1, tween.elapsed / tween.seconds);
      const k = ease(t);
      const { from, to } = tween;
      place(
        point.lerpVectors(from.target, to.target, k),
        THREE.MathUtils.lerp(from.polar, to.polar, k),
        THREE.MathUtils.lerp(from.azimuth, to.azimuth, k),
        from.zoom * (to.zoom / from.zoom) ** k,
      );
      if (t === 1) cancel();
      return;
    }
    controls.update();
    // Keep the point being looked at inside the room.
    const { target } = controls;
    point.copy(target);
    target.set(
      THREE.MathUtils.clamp(target.x, -ROOM.width / 2, ROOM.width / 2),
      THREE.MathUtils.clamp(target.y, 0, 4),
      THREE.MathUtils.clamp(target.z, -ROOM.depth / 2, ROOM.depth / 2),
    );
    camera.position.add(target).sub(point);
  }

  function resize(width, height) {
    const aspect = width / height;
    const view = Math.max(CAMERA.viewHeight, CAMERA.viewWidth / aspect);
    const wasAtPreset = current && !tween && Math.abs(camera.zoom - zoomFor(current.size)) < 1e-3;
    frustum = { width: view * aspect, height: view };
    camera.left = -frustum.width / 2;
    camera.right = frustum.width / 2;
    camera.top = frustum.height / 2;
    camera.bottom = -frustum.height / 2;
    if (wasAtPreset) camera.zoom = zoomFor(current.size);
    camera.updateProjectionMatrix();
  }

  return { camera, controls, goTo, focusOn, update, resize, get moving() { return tween !== null; } };
}
