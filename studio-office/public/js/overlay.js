// The page around the 3D picture: header, numbers, the "Needs you" panel and the small map.
// All text is set as text, never as HTML.
import * as THREE from 'three';
import * as agents from '../agents.js';
import { CAMERA, ROOM, ZONES } from './config.js';
import { duration } from './live.js';
import { NONE, REQUEST_NAMES, TIER_NAMES, clock, requestText, runtime } from './screen-content.js';

const MODES = { working: ['#35E08B', 'Working'], sleeping: ['#98A2B3', 'Sleeping'], 'needs-you': ['#FFB347', 'Needs you'] };
const ENDED = ['#98A2B3', 'Session ended'];
const OFFLINE = ['#FF4D5E', 'Not connected'];
const STALE = ['#FF8A4D', 'Connection stale'];
const COUNTS = [
  ['agentsActiveNow', 'Agents working'], ['handoffs', 'Handoffs'], ['rejects', 'Rejected'], ['blockedCommands', 'Commands blocked'],
  ['filesChanged', 'Files changed'], ['storiesDone', 'Stories done'], ['screenshots', 'Screenshots'], ['eventsPerMinute', 'Events a minute'],
];
const SOURCES = { permission: 'Claude Code permission request', question: 'Claude Code question', error: 'Claude Code error report' };
const MAP_MS = 250;
const VIEW = [17, 11]; // world units in view after a click on the map

const make = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };

export function createOverlay(office, panels) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const byId = (id) => document.getElementById(id);
  let status = null;
  let contact = null; // when the server last confirmed the data
  let projectRead = null;
  let trouble = false; // the server answers, but says that it cannot read something
  let old = false;

  // ---- Header --------------------------------------------------------------------------------
  const chip = make('strong', '', 'chip');
  const dot = make('span', '', 'dot');
  const moon = make('span', '☾', 'moon');
  moon.setAttribute('aria-hidden', 'true');
  const word = make('span');
  word.setAttribute('role', 'status');
  chip.append(dot, moon, word);
  const time = make('time', NONE);
  time.title = 'Time since the session started';
  byId('mode').append(chip, time);
  const setMode = (mode, [color, label]) => {
    chip.dataset.mode = mode;
    chip.style.setProperty('--status', color);
    dot.hidden = mode === 'sleeping';
    moon.hidden = mode !== 'sleeping';
    setText(word, label);
  };

  // ---- Numbers -------------------------------------------------------------------------------
  const box = make('section');
  box.id = 'live';
  box.setAttribute('aria-label', 'Live status');
  const mission = make('p');
  const grid = make('dl');
  const cells = {};
  for (const [key, label] of [...COUNTS, ['last', 'Last event'], ['read', 'Game files read']]) {
    const row = make('div');
    cells[key] = make('dd', NONE);
    row.append(make('dt', label), cells[key]);
    grid.append(row);
  }
  const help = make('p');
  box.append(mission, grid, help);
  document.body.append(box);

  const tick = () => {
    const seconds = status ? runtime(status.header, Date.now()) : null;
    const s = Math.max(0, Math.floor(seconds ?? 0));
    setText(time, Number.isFinite(seconds) ? [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':') : NONE);
    const ago = duration(status?.header.lastEventAt ? (Date.now() - Date.parse(status.header.lastEventAt)) / 1000 : null);
    setText(cells.last, ago === NONE ? NONE : `${ago} ago`);
    setText(cells.read, clock(status ? projectRead : null));
    const line = byId('updated');
    const shown = clock(contact);
    setText(line, old || !status ? `Last good data: ${shown}` : trouble ? `Status service has a problem. Last good data: ${shown}` : `Updated ${shown}`);
    line.toggleAttribute('data-old', old || !status || trouble);
  };

  // ---- Needs you -----------------------------------------------------------------------------
  const needs = byId('needs');
  let needsKey = '';
  const showRequests = (requests) => {
    const key = JSON.stringify(requests);
    if (key === needsKey) return;
    needsKey = key;
    needs.hidden = !requests.length;
    const list = make('ul');
    for (const request of requests) {
      const item = make('li');
      item.dataset.kind = request.kind;
      const name = request.agent === 'unknown' ? 'An agent (Claude Code does not say which one)' : panels.nameOf(request.agent);
      const known = office.cast.actors.has(request.agent);
      const who = make(known ? 'button' : 'span', `${REQUEST_NAMES[request.kind]}: ${name}`, 'who');
      if (known) { who.type = 'button'; who.addEventListener('click', () => panels.open(request.agent)); }
      item.append(who, make('p', requestText(request)));
      const quote = request.kind !== 'error' && request.message ? `“${request.message}” · ` : '';
      item.append(make('p', `${quote}${SOURCES[request.kind]}, ${clock(request.since)}, session ${request.sessionId.slice(0, 8)}`, 'from'));
      list.append(item);
    }
    needs.replaceChildren(make('h2', requests.length > 1 ? `${requests.length} things need you` : 'Needs you'), list, make('p', 'Answer in your Claude Code terminal', 'how'));
  };

  // ---- Map -----------------------------------------------------------------------------------
  const map = make('section');
  map.id = 'map';
  map.setAttribute('aria-label', 'Floor plan');
  const canvas = make('canvas');
  canvas.title = 'Click to move the camera';
  canvas.setAttribute('role', 'img');
  const legend = make('ul');
  for (const { color, label } of Object.values(agents.STATES)) {
    const item = make('li', label);
    const sign = make('span', '', 'dot');
    sign.style.setProperty('--status', color);
    item.prepend(sign);
    legend.append(item);
  }
  map.append(canvas, legend);
  document.body.append(map);
  const [W, H] = [248, 165];
  const ratio = 2;
  Object.assign(canvas, { width: W * ratio, height: H * ratio });
  const scale = W / ROOM.width;
  const plan = document.createElement('canvas'); // what never changes
  Object.assign(plan, { width: W * ratio, height: H * ratio });
  const x = (worldX) => (worldX + ROOM.width / 2) * scale;
  const y = (worldZ) => (worldZ + ROOM.depth / 2) * scale;
  {
    const ctx = plan.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.fillStyle = '#1A1719';
    ctx.fillRect(0, 0, W, H);
    for (const [id, { bounds: [x0, x1, z0, z1] }] of Object.entries(ZONES)) {
      if (id === 'pods') continue;
      ctx.fillStyle = '#2A2527';
      ctx.fillRect(x(x0), y(z0), (x1 - x0) * scale, (z1 - z0) * scale);
    }
    for (const desk of office.desks.values()) {
      ctx.save();
      ctx.translate(x(desk.position.x), y(desk.position.z));
      ctx.rotate(-desk.rotationY);
      ctx.fillStyle = `${office.departments.find((d) => d.id === desk.department)?.color ?? '#D9A94E'}88`;
      ctx.fillRect(-desk.width / 2 * scale, -desk.depth / 2 * scale, desk.width * scale, desk.depth * scale);
      ctx.restore();
    }
    ctx.fillStyle = '#B9B2AC';
    ctx.font = '600 9px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (const [id, label] of [['directors', 'Directors'], ['war', 'War Room'], ['engine', 'Engine'], ['lounge', 'Lounge'], ['entrance', 'You']]) {
      const [x0, x1, z0, z1] = ZONES[id].bounds;
      ctx.fillText(label, x((x0 + x1) / 2), id === 'directors' ? y(z1) - 5 : y(z0) + 10);
    }
  }
  let mapKey = '';
  const drawMap = () => {
    if (!map.offsetWidth) return;
    const dots = (status?.agents ?? []).filter((entry) => entry.state !== 'idle').map(({ id, state }) => {
      const actor = office.cast.actors.get(id);
      return actor && [Math.round(x(actor.x) * 2) / 2, Math.round(y(actor.z) * 2) / 2, agents.STATES[state].color];
    }).filter(Boolean);
    const { target } = office.controls;
    const eye = [Math.round(x(target.x)), Math.round(y(target.z))];
    const key = JSON.stringify([dots, eye]);
    if (key === mapKey) return;
    mapKey = key;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(plan, 0, 0);
    ctx.scale(ratio, ratio);
    ctx.strokeStyle = '#FFCF8A';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); // the middle of the view
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(eye[0] + dx * 3, eye[1] + dy * 3); ctx.lineTo(eye[0] + dx * 7, eye[1] + dy * 7); }
    ctx.stroke();
    for (const [dx, dy, color] of dots) {
      ctx.fillStyle = color;
      ctx.strokeStyle = '#0B0A0C';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(dx, dy, 4, 0, 7); ctx.fill(); ctx.stroke();
    }
    canvas.setAttribute('aria-label', `Floor plan with ${dots.length} active ${dots.length === 1 ? 'person' : 'people'}`);
  };
  setInterval(drawMap, MAP_MS);
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    const point = new THREE.Vector3((event.clientX - rect.left) / rect.width * ROOM.width - ROOM.width / 2, 1, (event.clientY - rect.top) / rect.height * ROOM.depth - ROOM.depth / 2);
    panels.shut({ back: false });
    office.rig.leave(0);
    office.rig.focusOn(point, VIEW, calm.matches ? 0 : CAMERA.transitionSeconds);
    for (const button of document.querySelectorAll('#views [aria-current]')) button.removeAttribute('aria-current');
  });

  // The card of a person starts below the header, however many lines that has.
  new ResizeObserver(([{ target }]) => document.documentElement.style.setProperty('--under-header', `${target.offsetTop + target.offsetHeight + 10}px`)).observe(document.querySelector('header'));

  setMode('offline', OFFLINE);
  return {
    tick,
    show(next) {
      status = next;
      old = false;
      const { mode, sessionState } = next.header;
      if (mode === 'working' && sessionState === 'ended') setMode('ended', ENDED);
      else setMode(mode, MODES[mode] ?? OFFLINE);
      setText(byId('project'), next.project.name ?? NONE);
      setText(byId('tiers'), ['directors', 'leads', 'specialists', 'engineSpecialists'].map((key) => `${TIER_NAMES[key]} ${next.tiers[key].active ?? NONE}/${next.tiers[key].total}`).join(' · '));
      const { mission: work } = next.board;
      setText(mission, [work?.sprint, work?.command].filter(Boolean).join(' · '));
      mission.hidden = !mission.textContent;
      for (const [key] of COUNTS) setText(cells[key], String(next.counts[key] ?? NONE));
      setText(help, next.project.found ? '' : `Game project: ${next.project.hint ?? 'not found'}. Choose it with "npm run project".`);
      help.hidden = !help.textContent;
      showRequests(next.requests);
      tick();
    },
    /** The server confirmed at `at` that what is shown is right. */
    contact(at, readAt, ok = true) { contact = at; projectRead = readAt; trouble = !ok; tick(); },
    stale() { old = true; setMode('stale', STALE); tick(); },
    offline() {
      status = null;
      setMode('offline', OFFLINE);
      mission.hidden = true;
      setText(byId('project'), NONE);
      setText(byId('tiers'), `No live data: ${NONE}`);
      for (const cell of Object.values(cells)) setText(cell, NONE);
      setText(help, 'Start the server with "npm start" in studio-office');
      help.hidden = false;
      showRequests([]);
      tick();
    },
  };
}
