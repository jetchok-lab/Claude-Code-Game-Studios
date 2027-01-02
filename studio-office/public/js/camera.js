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
  let aside = 0; // share of the free width that the panels on the left cover; counts only up close
  let tween = null;
  let current = PRESETS[0];
  let before = null; // the view to return to after looking over a shoulder
  let tracked = null; // () => point to keep in the middle, or null

  const place = (target, polar, azimuth, zoom, distance = CAMERA.distance) => {
    controls.target.copy(target);
    camera.position.setFromSpherical(spherical.set(distance, polar, azimuth)).add(target);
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
    release();
    return fly(new THREE.Vector3(...preset.target), preset.size, seconds);
  }

  /** Flies to any point and fits [width, height] world units around it. */
  function focusOn(point, size, seconds = CAMERA.transitionSeconds) {
    current = null;
    release();
    return fly(point.clone(), size, seconds);
  }

  const now = () => (tween ? { ...tween.to } : { target: controls.target.clone(), polar: controls.getPolarAngle(), azimuth: controls.getAzimuthalAngle(), zoom: camera.zoom, distance: CAMERA.distance });
  function release() { before = null; tracked = null; }

  /**
   * Looks at `point` from behind somebody who faces `yaw`, close enough to read a monitor.
   * Dragging is off until leave() or another view, because the normal limits do not fit here.
   */
  function overShoulder(point, yaw, seconds = CAMERA.transitionSeconds) {
    tracked = null;
    before ??= now();
    const azimuth = Math.atan2(Math.sin(yaw + 0.36), Math.cos(yaw + 0.36));
    return closeUp(point, azimuth, 50, [2.9, 2.3], 5, seconds);
  }

  /** Stands straight in front of a wall screen of [width, height] that faces `yaw`. Ends like overShoulder(). */
  function face(point, yaw, [width, height], seconds = CAMERA.transitionSeconds) {
    tracked = null;
    before ??= now();
    return closeUp(point, Math.atan2(Math.sin(yaw), Math.cos(yaw)), 84, [width * 1.12, height * 1.3], 4, seconds);
  }

  /** Fits [width, height] world units around a point into the part of the page that no panel covers. */
  function closeUp(point, azimuth, polarDeg, [width, height], distance, seconds) {
    const zoom = Math.min(frustum.width * (1 - aside) / width, frustum.height / height);
    const shift = aside / 2 * frustum.width / zoom;
    const target = new THREE.Vector3(point.x - Math.cos(azimuth) * shift, point.y, point.z + Math.sin(azimuth) * shift);
    return fly(target, null, seconds, { target, polar: polarDeg * RAD, azimuth, zoom, distance });
  }

  /** Back to the view from before overShoulder() or face(). */
  function leave(seconds = CAMERA.transitionSeconds) {
    tracked = null;
    if (!before) return;
    const to = before;
    before = null;
    fly(to.target, null, seconds, to);
  }

  /** Keeps a moving point in the picture until track(null), a drag or another view. */
  function track(getPoint, size = [15, 10], seconds = CAMERA.transitionSeconds) {
    if (!getPoint) { tracked = null; return; }
    focusOn(getPoint(), size, seconds);
    tracked = getPoint;
  }

  function fly(target, size, seconds, view = null) {
    const to = view ?? { target, ...home, zoom: zoomFor(size), distance: CAMERA.distance };
    if (seconds <= 0) {
      tween = null;
      controls.enabled = !before;
      place(to.target, to.polar, to.azimuth, to.zoom, to.distance);
      if (!before) controls.update();
      return true;
    }
    tween = {
      from: { target: controls.target.clone(), polar: controls.getPolarAngle(), azimuth: controls.getAzimuthalAngle(), zoom: camera.zoom, distance: camera.position.distanceTo(controls.target) },
      to, seconds, elapsed: 0,
    };
    controls.enabled = false;
    return true;
  }

  const finish = () => {
    tween = null;
    controls.enabled = !before;
  };
  const cancel = () => {
    if (before) return; // looking over a shoulder; Esc or the card closes it
    tracked = null;
    if (!tween) return;
    // Stopped half-way out of a close view: go to the normal distance at once.
    if (Math.abs(camera.position.distanceTo(controls.target) - CAMERA.distance) > 1) place(tween.to.target, tween.to.polar, tween.to.azimuth, tween.to.zoom);
    finish();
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
      if (tracked) to.target.copy(tracked());
      place(
        point.lerpVectors(from.target, to.target, k),
        THREE.MathUtils.lerp(from.polar, to.polar, k),
        THREE.MathUtils.lerp(from.azimuth, to.azimuth, k),
        from.zoom * (to.zoom / from.zoom) ** k,
        from.distance * (to.distance / from.distance) ** k,
      );
      if (t === 1) finish();
      return;
    }
    if (before) return;
    if (tracked) {
      point.copy(tracked()).sub(controls.target).multiplyScalar(1 - Math.exp(-delta * 4));
      controls.target.add(point);
      camera.position.add(point);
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

  /** `covered` is the width in pixels on the right that a panel hides; the view is centred in the rest. */
  function resize(width, height, covered = 0) {
    const free = width - covered;
    aside = covered ? 302 / free : 0;
    const aspect = free / height;
    const view = Math.max(CAMERA.viewHeight, CAMERA.viewWidth / aspect);
    const wasAtPreset = current && !tween && Math.abs(camera.zoom - zoomFor(current.size)) < 1e-3;
    frustum = { width: view * aspect, height: view };
    camera.left = -frustum.width / 2;
    camera.right = frustum.width / 2;
    camera.top = frustum.height / 2;
    camera.bottom = -frustum.height / 2;
    camera.setViewOffset(free, height, 0, 0, width, height);
    if (wasAtPreset) camera.zoom = zoomFor(current.size);
    camera.updateProjectionMatrix();
  }

  return { camera, controls, goTo, focusOn, overShoulder, face, leave, track, update, resize, get close() { return before !== null; }, get moving() { return tween !== null; } };
}
