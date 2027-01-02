// Things that change with the work: folders and paper on desks, the bell, the red light, the
// camera flash, new pictures on the lounge TV, the whiteboard and the dimmed lights.
// What the other screens say is in screens.js.
// Everything is made once at start-up; later calls only move, show or repaint it.
import * as THREE from 'three';
import { part } from './people-geometry.js';
import { glowTexture, JP_FONT } from './textures.js';
import { STORY_COLORS } from './screen-content.js';
import { wrap } from './screens.js';

const MAX_SHEETS = 6;
const SHEET = [0.24, 0.012, 0.32];
const DESK_TOP = 0.95;
const DROP_SECONDS = 0.5;
const INBOX_SECONDS = 6;
const DIMMED = 0.7;
const TV_SECONDS = 5; // at least this long for each new picture
const TV_LAST_SECONDS = 15; // the last one stays longer, then the numbers return
const OTHER_NOTE = '#d9c8ff';
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);
const ease = (t) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

export function createProps(office, agentList) {
  const { scene, renderer } = office;
  const desks = agentList.map((agent) => office.desks.get(agent.deskId));
  const index = new Map(agentList.map((agent, i) => [agent.id, i]));
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const moving = new Set(); // (now) => true while it still runs

  const instanced = (name, geometry, material, count) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    for (let i = 0; i < count; i++) { mesh.setMatrixAt(i, NOWHERE); mesh.setColorAt(i, _c.set('#ffffff')); }
    scene.add(mesh);
    return mesh;
  };
  const cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const paper = new THREE.MeshStandardMaterial({ color: '#b4bfd0', roughness: 0.9 });
  // Two folders a desk: the task in hand, and one that was just handed in.
  const folders = instanced('desk-folders', part('folder'), cloth, desks.length * 2);
  const sheets = instanced('desk-paper', new THREE.BoxGeometry(...SHEET), paper, desks.length * MAX_SHEETS);

  /** Places something on a desk. `x` is to the sitter's right, `z` towards the sitter. */
  const onDesk = (desk, x, y, z, turn, tilt, out) => {
    const { facing } = desk;
    _p.set(desk.position.x - facing.z * x - facing.x * z, desk.position.y + y, desk.position.z + facing.x * x - facing.z * z);
    _q.setFromAxisAngle(UP, desk.rotationY + turn);
    if (tilt) _q.multiply(_tilt.setFromAxisAngle(_right.set(1, 0, 0), tilt));
    return out.compose(_p, _q, _s.setScalar(1));
  };
  const _tilt = new THREE.Quaternion();
  const _right = new THREE.Vector3();

  const putFolder = (slot, desk, color, lift, turn) => {
    const senior = desk.width > 2; // clear of the mug and the lamp
    folders.setMatrixAt(slot, color ? onDesk(desk, senior ? -0.85 : -0.56, DESK_TOP + 0.02 + lift, senior ? 0.28 : -0.1, turn, -Math.PI / 2, _m) : NOWHERE);
    if (color) { folders.setColorAt(slot, _c.set(color)); folders.instanceColor.needsUpdate = true; }
    folders.instanceMatrix.needsUpdate = true;
  };
  const inboxUntil = new Map();

  const sheetCount = desks.map(() => 0);
  const putSheet = (i, n, rise, shown = true) => {
    const desk = desks[i];
    const turn = ((i * 7 + n * 13) % 9 - 4) * 0.045; // an untidy pile, the same every time
    sheets.setMatrixAt(i * MAX_SHEETS + n, shown ? onDesk(desk, desk.width / 2 - 0.22, DESK_TOP + 0.01 + n * 0.016 + rise, -desk.depth / 2 + 0.24, turn, 0, _m) : NOWHERE);
    sheets.instanceMatrix.needsUpdate = true;
  };

  // ---- Bell, red light, flash ----------------------------------------------------------------
  const additive = (color) => new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const glow = (name, color, x, y, z, size) => {
    const sprite = new THREE.Sprite(additive(color));
    sprite.name = name;
    sprite.position.set(x, y, z);
    sprite.scale.setScalar(size);
    sprite.visible = false;
    scene.add(sprite);
    return sprite;
  };
  const light = (sprite, strength) => { sprite.material.opacity = strength; sprite.visible = strength > 0.003; };
  const bell = office.anchors.get('desk-bell');
  const bellAt = bell.object.localToWorld(bell.offset.clone());
  const bellGlow = glow('glow:bell', '#ffc14d', bellAt.x, bellAt.y, bellAt.z, 2.6);
  const redLight = glow('glow:entrance', '#ff2036', -27.5, 3.9, 14.8, 11);
  const qa = office.desks.get('qa-tester');
  const flashLight = glow('glow:flash', '#f4f8ff', qa.position.x, 1.9, qa.position.z, 9);
  const moveBell = (lift, turn) => {
    for (const { mesh, index: at, matrix } of bell.parts) {
      _m.makeRotationZ(turn).setPosition(bellAt.x, bellAt.y + lift, bellAt.z).multiply(_back.makeTranslation(-bellAt.x, -bellAt.y, -bellAt.z)).multiply(matrix);
      mesh.setMatrixAt(at, _m);
      mesh.instanceMatrix.needsUpdate = true;
    }
  };
  const _back = new THREE.Matrix4();
  let ringing = false;

  /** Runs `step(t)` with t from 0 to 1, replacing an earlier run of the same name. */
  const runs = new Map();
  const animate = (name, seconds, step, after) => {
    moving.delete(runs.get(name));
    let time = 0;
    const tick = (delta) => {
      time += delta;
      const t = Math.min(1, time / seconds);
      step(t);
      if (t < 1) return true;
      after?.();
      return false;
    };
    runs.set(name, tick);
    moving.add(tick);
  };

  // ---- Lounge TV -----------------------------------------------------------------------------
  const tv = office.surfaces.get('lounge-tv');
  const tvBlank = document.createElement('canvas');
  Object.assign(tvBlank, { width: tv.canvas.width, height: tv.canvas.height });
  tvBlank.getContext('2d').drawImage(tv.canvas, 0, 0);
  const tvBrightness = 1.2;
  const tvQueue = [];

  const loadPicture = (url) => new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
  /** The whole picture, never cropped, with its file name and time. `offset` slides it in. */
  const paintTv = (image, file, time, offset) => {
    const { ctx, canvas: { width, height } } = tv;
    if (offset > 0) ctx.drawImage(tvBlank, 0, 0);
    ctx.save();
    ctx.translate(offset * width, 0);
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, width, height);
    const bar = Math.round(height * 0.1);
    const k = Math.min(width / image.naturalWidth, (height - bar) / image.naturalHeight);
    const [w, h] = [image.naturalWidth * k, image.naturalHeight * k];
    ctx.drawImage(image, (width - w) / 2, (height - bar - h) / 2, w, h);
    ctx.fillStyle = '#dce8f5';
    ctx.font = `600 ${Math.round(bar * 0.52)}px ${JP_FONT}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    const stamp = new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    ctx.fillText(stamp, width - 20, height - bar / 2);
    ctx.textAlign = 'left';
    ctx.fillText(wrap(ctx, file.split('/').pop(), width - 60 - ctx.measureText(stamp).width, 1)[0], 20, height - bar / 2);
    ctx.restore();
    tv.mesh.material.color.setScalar(offset > 0 ? tvBrightness : 1); // true colours once it stands still
    tv.update();
  };
  const showPicture = async (url, file, time) => {
    const image = await loadPicture(url);
    if (!image) return false;
    tvBlank.getContext('2d').drawImage(tv.canvas, 0, 0); // slides over what is there
    if (calm.matches) paintTv(image, file, time, 0);
    else animate('tv', 0.9, (t) => paintTv(image, file, time, 1 - ease(t)));
    return true;
  };
  const screen = { busy: false, onFree: () => {} };
  const playTv = async () => {
    if (screen.busy) return;
    screen.busy = true;
    while (tvQueue.length) {
      const item = tvQueue.shift();
      if (!(await showPicture(item.url, item.filePath, item.time))) continue;
      const until = Date.now() + TV_LAST_SECONDS * 1000;
      const enough = () => Date.now() >= until || (tvQueue.length && Date.now() >= until - (TV_LAST_SECONDS - TV_SECONDS) * 1000);
      while (!enough()) await new Promise((resolve) => { setTimeout(resolve, 250); });
    }
    screen.busy = false;
    screen.onFree();
  };

  // ---- Whiteboard ----------------------------------------------------------------------------
  const board = office.surfaces.get('war-whiteboard');
  const boardBlank = document.createElement('canvas');
  Object.assign(boardBlank, { width: board.canvas.width, height: board.canvas.height });
  boardBlank.getContext('2d').drawImage(board.canvas, 0, 0);
  let boardKey = '';
  const paintBoard = ({ mission, stories: all }) => {
    const order = ['in progress', 'review', 'blocked', 'backlog', null, 'done']; // the work in hand first, then its stage
    const rank = (story) => (order.includes(story.status) ? order.indexOf(story.status) : 2) + (mission?.stage && story.stage === mission.stage ? 0 : 10);
    const stories = [...all].sort((a, b) => rank(a) - rank(b));
    const key = JSON.stringify([mission?.sprint, stories]);
    if (key === boardKey) return;
    boardKey = key;
    const { ctx, canvas: { width, height } } = board;
    ctx.drawImage(boardBlank, 0, 0);
    ctx.fillStyle = '#17202f';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `800 30px ${JP_FONT}`;
    ctx.fillText(mission?.sprint ?? 'Sprint: —', 26, 32);
    if (!stories.length) {
      ctx.font = `600 26px ${JP_FONT}`;
      ctx.fillText('No stories found in the project', 26, 84);
      board.update();
      return;
    }
    const counts = new Map();
    for (const story of stories) counts.set(story.status ?? 'unclassified', (counts.get(story.status ?? 'unclassified') ?? 0) + 1);
    ctx.font = `600 18px ${JP_FONT}`;
    let x = width - 24;
    for (const [status, count] of [...counts].reverse()) { // the legend, so colour is not the only sign
      const label = `${status} ${count}`;
      x -= ctx.measureText(label).width;
      ctx.fillStyle = '#17202f';
      ctx.fillText(label, x, 32);
      ctx.fillStyle = STORY_COLORS[status] ?? OTHER_NOTE;
      ctx.fillRect(x - 24, 23, 18, 18);
      x -= 44;
    }
    const columns = stories.length <= 12 ? 6 : 8;
    const rows = stories.length <= 12 ? 2 : 3;
    const room = columns * rows;
    const shown = stories.length > room ? stories.slice(0, room - 1) : stories;
    const gap = 12;
    const w = (width - 48 - gap * (columns - 1)) / columns;
    const h = (height - 74 - gap * (rows - 1)) / rows;
    const size = rows === 2 ? 20 : 16;
    const cell = (i) => [24 + (i % columns) * (w + gap), 58 + Math.floor(i / columns) * (h + gap)];
    shown.forEach((story, i) => {
      const [left, top] = cell(i);
      ctx.fillStyle = '#0003';
      ctx.fillRect(left + 3, top + 4, w, h);
      ctx.fillStyle = STORY_COLORS[story.status] ?? OTHER_NOTE;
      ctx.fillRect(left, top, w, h);
      ctx.fillStyle = '#10182a';
      ctx.font = `700 ${size}px ${JP_FONT}`;
      const lines = Math.floor((h - 34) / (size + 4));
      wrap(ctx, story.name, w - 18, lines).forEach((line, n) => ctx.fillText(line, left + 9, top + 18 + n * (size + 4)));
      ctx.font = `600 ${size - 4}px ${JP_FONT}`;
      ctx.fillText(wrap(ctx, `${story.status ?? 'unclassified'}${story.owner ? ` · ${story.owner}` : ''}`, w - 18, 1)[0], left + 9, top + h - 14);
    });
    if (shown.length < stories.length) {
      const [left, top] = cell(room - 1);
      ctx.fillStyle = '#17202f';
      ctx.font = `800 24px ${JP_FONT}`;
      ctx.fillText(`+${stories.length - shown.length} more`, left + 9, top + h / 2);
    }
    board.update();
  };

  const exposure = renderer.toneMappingExposure;
  let dimGoal = 1;
  let dimNow = 1;

  office.tickers.add((elapsed, delta) => {
    const step = Math.min(delta, 0.1);
    for (const tick of moving) if (!tick(step)) moving.delete(tick);
    if (dimNow !== dimGoal) {
      dimNow = dimNow < dimGoal ? Math.min(dimGoal, dimNow + step * 0.3) : Math.max(dimGoal, dimNow - step * 0.15);
      renderer.toneMappingExposure = exposure * dimNow;
    }
    if (ringing) {
      const beat = (performance.now() / 1000) % 1.1;
      const hop = beat < 0.5 ? Math.sin(beat / 0.5 * Math.PI) : 0;
      if (!calm.matches) moveBell(hop * 0.16, Math.sin(beat * 34) * 0.22 * Math.max(0, 1 - beat * 1.6));
      light(bellGlow, calm.matches ? 0.7 : 0.45 + hop * 0.45);
    }
    for (const [slot, until] of inboxUntil) {
      if (performance.now() < until) continue;
      inboxUntil.delete(slot);
      putFolder(slot, desks[slot >> 1], null);
    }
  });

  return {
    /** The folder of the task in hand, or null. A rejected one is red. */
    folder(id, folder) {
      const i = index.get(id);
      putFolder(i * 2, desks[i], folder && (folder.red ? '#ff2b3f' : folder.color), 0, 0.12);
    },
    /** Finished work lies on the manager's desk for a moment. */
    inbox(id, color) {
      const i = index.get(id);
      putFolder(i * 2 + 1, desks[i], color, 0.035, -0.25);
      inboxUntil.set(i * 2 + 1, performance.now() + INBOX_SECONDS * 1000);
    },
    /** Sets the pile. Returns true if a new sheet dropped. */
    sheets(id, count, drop) {
      const i = index.get(id);
      const goal = Math.min(MAX_SHEETS, count);
      const from = sheetCount[i];
      if (goal === from) return false;
      for (let n = 0; n < MAX_SHEETS; n++) putSheet(i, n, 0, n < goal);
      sheetCount[i] = goal;
      if (!drop || goal < from) return false;
      if (!calm.matches) {
        animate(`sheets:${id}`, DROP_SECONDS + (goal - from - 1) * 0.15, (t) => {
          const time = t * (DROP_SECONDS + (goal - from - 1) * 0.15);
          for (let n = from; n < goal; n++) putSheet(i, n, 0.7 * (1 - ease((time - (n - from) * 0.15) / DROP_SECONDS)));
        });
      }
      return true;
    },
    bell(on) {
      if (ringing === on) return;
      ringing = on;
      if (!on) { moveBell(0, 0); light(bellGlow, 0); }
    },
    alarm() { animate('alarm', 2.4, (t) => light(redLight, calm.matches ? 0.7 * Math.sin(t * Math.PI) : Math.sin(t * Math.PI * 2) ** 2 * 0.95)); },
    flash() { animate('flash', 0.45, (t) => light(flashLight, (1 - t) ** 2 * (calm.matches ? 0.5 : 1))); },
    dim(on) { dimGoal = on ? DIMMED : 1; },
    /** A new picture slides in. Several at once are shown one after the other. */
    screenshot(event) {
      tvQueue.push(event);
      if (tvQueue.length > 5) tvQueue.shift();
      playTv();
    },
    /** The lounge TV, for screens.js: `busy` while a new picture is on, then `onFree()` is called. */
    tv: screen,
    board: paintBoard,
  };
}
