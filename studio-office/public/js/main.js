// Start-up, render loop and the public `studioOffice` object.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CAMERA, PALETTE, PRESETS, ZONES } from './config.js';
import { DEPARTMENTS } from './roster.js';
import { createMaterials, Kit } from './kit.js';
import { buildShell } from './shell.js';
import { buildZones } from './zones.js';
import { buildLighting } from './lighting.js';
import { createCameraRig } from './camera.js';

const MAX_PIXEL_RATIO = 2;
const MIN_QUALITY = 0.5;
const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

/** Asks the server which engine the project uses. Unknown means every rack stays dark. */
async function loadEngine() {
  try {
    const response = await fetch('/api/engine');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } catch (error) {
    console.warn('Could not read the project engine; all racks stay dark.', error);
    return { name: null, source: null, rack: null };
  }
}

async function start() {
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.background);
  // Distance haze: barely visible in the room, strong across the city.
  scene.fog = new THREE.Fog('#0c1024', CAMERA.distance + 8, CAMERA.distance + 88);

  const materials = createMaterials();
  const office = {
    THREE, scene, renderer, materials,
    kit: new Kit(materials),
    screenGeometry: new THREE.PlaneGeometry(1, 1),
    engine: await loadEngine(),
    departments: DEPARTMENTS,
    zones: ZONES,
    desks: new Map(), // desk id -> desk record
    surfaces: new Map(), // name -> updatable wall screen
    racks: new Map(), // engine id -> rack
    anchors: new Map(), // named points on interactive objects
    clocks: [],
    tickers: new Set(), // (elapsedSeconds, delta) => void, called every frame
    /** Shadows are baked once. Call this after moving or adding a shadow caster. */
    refreshShadows() { renderer.shadowMap.needsUpdate = true; },
  };

  buildLighting(office);
  buildShell(office);
  buildZones(office);
  scene.add(office.kit.build());
  delete office.kit;
  renderer.shadowMap.autoUpdate = false;
  office.refreshShadows();

  const rig = createCameraRig(canvas);
  Object.assign(office, { camera: rig.camera, controls: rig.controls, goTo: rig.goTo, rig });

  // High-density screens need fewer edge samples, and they have the most pixels to fill.
  const samples = window.devicePixelRatio > 1 ? 2 : 4;
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, rig.camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.55, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Resizing a canvas erases it. So resize() only runs at the start of a frame, just
  // before that frame is drawn; anywhere else the screen would flash black.
  let quality = 1; // share of the full pixel ratio, lowered by adapt()
  let needsResize = false;
  const resize = () => {
    needsResize = false;
    const pixelRatio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO) * quality;
    const { innerWidth: w, innerHeight: h } = window;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(w, h);
    rig.resize(w, h);
  };
  window.addEventListener('resize', () => { needsResize = true; });
  resize();
  rig.goTo('all', 0);

  buildMenu();
  const keys = Object.fromEntries(PRESETS.map((p) => [p.key, p.id]));
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || !keys[event.key]) return;
    fly(keys[event.key]);
  });
  function fly(id) {
    rig.goTo(id, calm.matches ? 0 : CAMERA.transitionSeconds);
    for (const button of document.querySelectorAll('#views button')) button.toggleAttribute('aria-current', button.dataset.view === id);
  }
  function buildMenu() {
    const nav = document.getElementById('views');
    for (const preset of PRESETS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.view = preset.id;
      const key = document.createElement('kbd');
      key.textContent = preset.key;
      button.append(key, preset.label);
      button.addEventListener('click', () => { fly(preset.id); button.blur(); });
      nav.append(button);
    }
    nav.firstElementChild.toggleAttribute('aria-current', true);
  }

  // Lower the resolution in small steps if the computer cannot hold about 50 frames a
  // second. Two slow readings in a row are needed, so one hiccup changes nothing.
  const pace = { frames: 0, time: 0, slow: 0, warmUp: 3 };
  const adapt = (delta) => {
    if (delta > 0.25) return; // tab was in the background
    if (pace.warmUp > 0) { // start-up is always uneven
      pace.warmUp -= delta;
      return;
    }
    pace.frames += 1;
    pace.time += delta;
    if (pace.time < 2.5) return;
    office.fps = pace.frames / pace.time;
    pace.frames = pace.time = 0;
    pace.slow = office.fps < 50 ? pace.slow + 1 : 0;
    if (pace.slow < 2 || quality <= MIN_QUALITY) return;
    pace.slow = 0;
    quality = Math.max(MIN_QUALITY, quality - 0.125);
    needsResize = true;
  };

  const clock = new THREE.Clock();
  let elapsed = 0;
  let minute = -1;
  renderer.setAnimationLoop(() => {
    const delta = clock.getDelta();
    adapt(delta);
    if (needsResize) resize();
    if (!calm.matches) elapsed += Math.min(delta, 0.1);
    for (const tick of office.tickers) tick(elapsed, delta);
    const now = Math.floor(Date.now() / 60000);
    if (now !== minute) {
      minute = now;
      for (const paint of office.clocks) paint();
    }
    rig.update(Math.min(delta, 0.1));
    composer.render(delta);
  });

  window.studioOffice = office;
  document.body.classList.add('ready');
}

start().catch((error) => {
  console.error(error);
  document.getElementById('status').textContent = 'The office could not start. This page needs WebGL 2. Details are in the browser console.';
});
