// Everything to click: people in the scene, the side card, the event log and the Follow switch.
import * as THREE from 'three';
import * as agents from '../agents.js';
import { CAMERA } from './config.js';
import { duration } from './live.js';
import { NONE } from './screen-content.js';

const TIERS = { 1: 'Director', 2: 'Department lead', 3: 'Specialist', engine: 'Engine specialist' };
const REACH = 0.42; // how far from the body's middle line a click still counts, in world units
const CLICK_PIXELS = 5;
const OUTLINE = 0.022;
const MAIN = 'You + Claude';
const WALL_SCREENS = ['lounge-tv', 'war-whiteboard', 'war-display-1', 'war-display-2', 'corridor-monitor']; // click to read
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _turn = new THREE.Quaternion();

const make = (tag, className = '', text = '') => Object.assign(document.createElement(tag), { className, textContent: text });

/** A soft line around one person: the same body parts, slightly larger, seen from the inside. */
function createOutline(office) {
  const material = new THREE.MeshBasicMaterial({ color: '#8fe9ff', side: THREE.BackSide, transparent: true, opacity: 0.75, depthWrite: false });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal + vec3(1e-5)) * ${OUTLINE.toFixed(3)};`);
  };
  const group = new THREE.Group();
  group.visible = false;
  office.scene.add(group);
  let member = null;
  return {
    show(actor) {
      group.visible = actor !== null;
      if (!actor) { member = null; return; }
      if (member !== actor.member) {
        member = actor.member;
        const pieces = member.pieces.filter((piece) => !/^(shadow|folder|mug|eyes|brows)$/.test(piece.bucket.shape));
        while (group.children.length < pieces.length) {
          const mesh = new THREE.Mesh(undefined, material);
          mesh.matrixAutoUpdate = false;
          mesh.frustumCulled = false;
          group.add(mesh);
        }
        group.children.forEach((mesh, i) => {
          mesh.visible = i < pieces.length;
          if (!mesh.visible) return;
          mesh.geometry = pieces[i].bucket.mesh.geometry;
          mesh.userData.piece = pieces[i];
        });
      }
      for (const mesh of group.children) {
        if (!mesh.visible) continue;
        const { bucket, index } = mesh.userData.piece;
        mesh.matrix.fromArray(bucket.mesh.instanceMatrix.array, index * 16);
        mesh.matrixWorldNeedsUpdate = true;
      }
    },
  };
}

export function createPanels(office, calm) {
  const { cast, labels, rig } = office;
  const canvas = office.renderer.domElement;
  const roster = new Map(agents.list().map((agent) => [agent.id, agent]));
  const nameOf = (id) => roster.get(id)?.displayName ?? (id === 'you+claude' ? MAIN : id === 'unknown' ? 'Unknown' : id);
  const seconds = () => (calm.matches ? 0 : CAMERA.transitionSeconds);
  let status = null;

  // ---- Side card -----------------------------------------------------------------------------
  const card = make('aside');
  card.id = 'card';
  card.hidden = true;
  const title = make('h2');
  const close = Object.assign(make('button', 'close', '×'), { type: 'button' });
  close.setAttribute('aria-label', 'Close and go back');
  const role = make('p', 'role');
  const state = make('p', 'state');
  const stateDot = make('span', 'dot');
  const stateWord = make('strong');
  state.append(stateDot, stateWord);
  const task = make('p', 'task');
  const facts = make('dl');
  const cells = {};
  for (const label of ['Tier', 'Department', 'Model', 'Reports to', 'Current file', 'Tools used', 'Time in state']) {
    const row = make('div');
    cells[label] = make('dd', '', NONE);
    row.append(make('dt', '', label), cells[label]);
    facts.append(row);
  }
  card.append(close, title, role, state, task, facts);
  document.body.append(card);
  let chosen = null;

  const entryOf = (id) => status?.agents.find((entry) => entry.id === id) ?? null;
  function fillCard() {
    if (!chosen) return;
    const agent = roster.get(chosen);
    const entry = entryOf(chosen);
    const shown = entry ? agents.STATES[entry.state] : null;
    title.textContent = agent.displayName;
    role.textContent = agent.oneLineRole;
    stateDot.style.setProperty('--status', shown?.color ?? '#414957');
    stateWord.textContent = shown?.label ?? NONE;
    task.textContent = entry?.message ?? NONE;
    const set = (label, value) => { cells[label].textContent = value ?? NONE; };
    set('Tier', TIERS[agent.tier] ?? String(agent.tier));
    set('Department', office.departments.find((d) => d.id === agent.department)?.name ?? (agent.department === 'directors' ? 'Directors' : agent.department));
    set('Model', agent.model);
    set('Reports to', agent.reportsTo ? nameOf(agent.reportsTo) : null);
    set('Current file', entry?.currentFile);
    cells['Current file'].title = entry?.currentFile ?? '';
    set('Tools used', entry ? String(entry.toolCount) : null);
    set('Time in state', duration(entry?.since ? (Date.now() - Date.parse(entry.since)) / 1000 : null));
  }
  setInterval(fillCard, 1000);

  /** Flies behind somebody at a desk so that the monitor is readable, or to them anywhere else. */
  function open(id) {
    if (!cast.actors.has(id)) return;
    const actor = cast.actors.get(id);
    chosen = id;
    labels.chosen = id;
    card.hidden = false;
    fillCard();
    if (cast.isHome(id) && actor.desk.monitors.length) {
      const { desk } = actor;
      rig.overShoulder(new THREE.Vector3(desk.position.x, desk.position.y + 1.4, desk.position.z), desk.rotationY, seconds());
    } else {
      if (rig.close) rig.leave(0);
      rig.track(() => _a.set(actor.x, 1.1, actor.z), [10, 7], seconds());
    }
  }
  function shut({ back = true } = {}) {
    if (!chosen) { if (back && rig.close) rig.leave(seconds()); return; }
    chosen = null;
    labels.chosen = null;
    card.hidden = true;
    if (back) rig.leave(seconds());
  }
  close.addEventListener('click', () => shut());
  window.addEventListener('keydown', (event) => { if (event.key === 'Escape') shut(); });

  // ---- Pointing at people --------------------------------------------------------------------
  const outline = createOutline(office);
  const pointer = { x: 0, y: 0, inside: false, down: null };
  const toScreen = (v, rect) => { v.project(office.camera); v.x = (v.x + 1) / 2 * rect.width; v.y = (1 - v.y) / 2 * rect.height; return v; };

  /** The person whose body is under the pointer; the one in front if there are several. */
  function personAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    const { camera } = office;
    const pixels = camera.zoom * rect.height / (camera.top - camera.bottom);
    let best = null;
    let depth = Infinity;
    for (const actor of cast.crowd) {
      if (actor.hidden) continue;
      toScreen(cast.crown(actor.id, _a), rect);
      toScreen(_b.set(actor.x, 0.3, actor.z), rect);
      const dx = _b.x - _a.x;
      const dy = _b.y - _a.y;
      const t = Math.min(1, Math.max(0, ((x - _a.x) * dx + (y - _a.y) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - _a.x - dx * t, y - _a.y - dy * t) > Math.max(6, REACH * pixels) || _a.z >= depth) continue;
      best = actor;
      depth = _a.z;
    }
    return best;
  }
  const walls = WALL_SCREENS.map((name) => office.surfaces.get(name).mesh);
  const ray = new THREE.Raycaster();
  const spot = new THREE.Vector2();
  /** The wall screen under the pointer. Furniture in front of it does not matter. */
  function screenAt(x, y) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(spot.set(x / rect.width * 2 - 1, 1 - y / rect.height * 2), office.camera);
    return ray.intersectObjects(walls, false)[0]?.object ?? null;
  }
  function read(mesh) {
    if (chosen) shut({ back: false });
    mesh.matrixWorld.decompose(_a, _turn, _b);
    const [width, height] = [_b.x, _b.y];
    _b.set(0, 0, 1).applyQuaternion(_turn);
    rig.face(_a, Math.atan2(_b.x, _b.z), [width, height], seconds());
  }
  canvas.addEventListener('pointermove', (event) => Object.assign(pointer, { x: event.clientX, y: event.clientY, inside: event.pointerType !== 'touch' }));
  canvas.addEventListener('pointerleave', () => { pointer.inside = false; });
  canvas.addEventListener('pointerdown', (event) => { pointer.down = event.button === 0 ? { x: event.clientX, y: event.clientY } : null; });
  canvas.addEventListener('pointerup', (event) => {
    const { down } = pointer;
    pointer.down = null;
    if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_PIXELS) return;
    const actor = personAt(event.clientX, event.clientY);
    if (actor) return open(actor.id);
    const wall = screenAt(event.clientX, event.clientY);
    if (wall && !rig.close) read(wall);
    else if (!wall && rig.close && !chosen) shut();
  });
  let hovered = null;
  let onWall = false;
  office.tickers.add(() => {
    const actor = pointer.inside && !pointer.down && !rig.moving ? personAt(pointer.x, pointer.y) : null;
    outline.show(actor);
    labels.root.hidden = rig.close; // names would cover the monitor
    const wall = !actor && !rig.close && pointer.inside && !pointer.down && !rig.moving && screenAt(pointer.x, pointer.y) !== null;
    if (wall !== onWall) { onWall = wall; canvas.style.cursor = wall ? 'zoom-in' : ''; }
    if (actor === hovered) return;
    hovered = actor;
    labels.hovered = actor?.id ?? null;
    labels.sinceLayout = Infinity;
    canvas.style.cursor = actor ? 'pointer' : onWall ? 'zoom-in' : '';
  });

  // ---- Event log -----------------------------------------------------------------------------
  const log = make('section');
  log.id = 'log';
  log.setAttribute('aria-label', 'Event log');
  const head = make('div', 'head');
  const follow = Object.assign(make('button', '', 'Follow'), { type: 'button', title: 'The camera follows each new handoff' });
  follow.setAttribute('aria-pressed', 'false');
  head.append(make('h2', '', 'Events'), follow);
  const list = make('ol');
  log.append(head, list);
  document.body.append(log);
  let following = false;
  follow.addEventListener('click', () => {
    following = !following;
    follow.setAttribute('aria-pressed', String(following));
    if (!following) rig.track(null);
    follow.blur();
  });
  const clock = (time) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const rows = new Map();
  function row(event) {
    const item = make('li', event.attributed ? 'attributed' : '');
    const known = roster.has(event.agent);
    const body = make(known ? 'button' : 'div', 'row');
    if (known) {
      body.type = 'button';
      body.addEventListener('click', () => { open(event.agent); body.blur(); });
    }
    const dot = make('span', 'dot');
    dot.style.setProperty('--status', agents.STATES[event.state]?.color ?? '#8A94A6');
    dot.title = agents.STATES[event.state]?.label ?? event.state;
    const words = make('span');
    words.append(make('time', '', clock(event.time)), ` ${nameOf(event.agent)}${event.toAgent ? ` to ${nameOf(event.toAgent)}` : ''}: ${event.message ?? event.state}`);
    body.append(dot, words);
    item.append(body);
    return item;
  }

  return {
    open,
    read: (name) => read(office.surfaces.get(name).mesh),
    nameOf,
    width: () => (log.offsetWidth ? window.innerWidth - log.offsetLeft : 0),
    shut,
    show(next) {
      status = next;
      const ids = new Set(next.events.map((event) => event.id));
      for (const [id, item] of rows) if (!ids.has(id)) { item.remove(); rows.delete(id); }
      list.querySelector('.empty')?.remove();
      let after = null; // newest on top; rows that are already there are left alone
      for (const event of next.events) {
        if (!rows.has(event.id)) {
          const item = row(event);
          rows.set(event.id, item);
          if (after) after.before(item);
          else list.append(item);
        }
        after = rows.get(event.id);
      }
      if (!rows.size) list.append(make('li', 'empty', 'Nothing recorded yet'));
      fillCard();
    },
    offline() {
      status = null;
      rows.clear();
      list.replaceChildren(make('li', 'empty', NONE));
      fillCard();
    },
    /** Called when a manager sets off with a folder. */
    followWalk(id) {
      if (!following || chosen) return;
      const actor = cast.actors.get(id);
      const at = new THREE.Vector3();
      rig.track(() => at.set(actor.x, 1.1, actor.z), [17, 11], seconds());
    },
  };
}
