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
import { Cast } from './cast.js';
import { Labels } from './labels.js';
import { createTestPanel } from './test-panel.js';
import { connectLive } from './live.js';
import { createPanels } from './panels.js';
import { buildNav, isNavMap, navDifference } from './navigation.js';
import * as agents from '../agents.js';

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

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.json();
}

/**
 * The walking map from nav.json, if it still matches the furniture. Otherwise the map
 * just measured, which also replaces the file. A few cells may differ between browsers.
 */
async function loadNav(measured) {
  const saved = await loadJson('/api/nav').catch(() => null);
  if (isNavMap(saved) && navDifference(saved, measured) < 2e-4) return saved;
  const response = await fetch('/api/nav', { method: 'PUT', body: JSON.stringify(measured) }).catch(() => null);
  console.info(response?.ok ? 'The furniture changed, so nav.json was updated.' : 'nav.json does not match the furniture and could not be saved.');
  return measured;
}

/** Puts the people in the office and connects them to agents.js. */
function addPeople(office, org, nav) {
  const cast = new Cast(office, org, nav);
  const labels = new Labels(office, cast, org.agents);
  cast.still = calm.matches;
  calm.addEventListener('change', () => { cast.still = calm.matches; });
  const present = org.agents.filter(({ id }) => cast.actors.has(id));
  const head = new THREE.Vector3();
  agents.connect(present, {
    hasDesk: (deskId) => office.desks.has(deskId),
    perform: (id, activity, seconds) => cast.perform(id, activity, seconds),
    walk: (id, deskId, carry) => cast.walk(id, deskId, carry),
    meet: (id) => cast.meet(id),
    act: (id, name, towards) => cast.act(id, name, towards),
    settle: (id, place, activity) => cast.settle(id, place, activity),
    carry: (id, color) => cast.setCarry(id, color),
    isHome: (id) => cast.isHome(id),
    show: (id, status) => labels.show(id, status),
    tool: (id, icon) => labels.tool(id, icon),
    say(id, text, seconds, tone) {
      if (text) cast.talk(id, Math.min(seconds, 4));
      else cast.stopTalking(id);
      labels.say(id, text, seconds, tone);
    },
    focus(id) {
      labels.chosen = id;
      cast.crown(id, head).y -= 1;
      office.rig.focusOn(head, [10, 7], calm.matches ? 0 : CAMERA.transitionSeconds);
    },
  });
  office.update = (delta) => { // people move first, then the camera, then the labels
    cast.update(delta);
    agents.tick(delta);
  };
  Object.assign(office, { cast, labels, agents });
  const panels = office.panels = createPanels(office, calm);
  office.live = connectLive(office, panels);
  createTestPanel(office, labels, () => office.live.refresh());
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
    meeting: [], // the chairs in the War Room, described like desks
    clocks: [],
    tickers: new Set(), // (elapsedSeconds, delta) => void, called every frame
    /** Shadows are baked once. Call this after moving or adding a shadow caster. */
    refreshShadows() { renderer.shadowMap.needsUpdate = true; },
  };

  buildLighting(office);
  buildShell(office);
  buildZones(office);
  const measured = buildNav(office.kit.footprints());
  scene.add(office.kit.build());
  delete office.kit;
  renderer.shadowMap.autoUpdate = false;
  office.refreshShadows();

  const rig = createCameraRig(canvas);
  Object.assign(office, { camera: rig.camera, controls: rig.controls, goTo: rig.goTo, rig });

  const org = await loadJson('/api/org').catch((cause) => {
    throw new Error('The page is newer than the running server. In Terminal, press Ctrl+C to stop the server, run "npm start" in studio-office again, then reload this page.', { cause });
  });
  const nav = await loadNav(measured);
  addPeople(office, org, nav);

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
    rig.resize(w, h, office.panels.width());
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
    office.panels.shut({ back: false });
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
    office.update(Math.min(delta, 0.1));
    rig.update(Math.min(delta, 0.1));
    office.labels.update(delta);
    composer.render(delta);
  });

  window.studioOffice = office;
  document.body.classList.add('ready');
}

start().catch((error) => {
  console.error(error);
  const hasWebGL = document.createElement('canvas').getContext('webgl2') !== null;
  document.getElementById('status').textContent = hasWebGL
    ? `The office could not start. ${error.message}`
    : 'The office could not start, because this browser has no WebGL 2. Try another browser, or turn on graphics acceleration in its settings.';
});
