// Shows what the server reports: people's states, hand-over walks and the status box.
// It decides nothing itself. Unknown values are shown as a dash, unknown agents stay idle.
import * as agents from '../agents.js';

const MODES = { working: ['#35E08B', 'Working'], sleeping: ['#B9A2FF', 'Sleeping'], 'needs-you': ['#FFB347', 'Needs you'] };
const OFFLINE = ['#FF4D5E', 'Not connected'];
const COUNTS = [
  ['agentsActiveNow', 'Agents working'], ['handoffs', 'Handoffs'], ['rejects', 'Rejected'], ['blockedCommands', 'Commands blocked'],
  ['filesChanged', 'Files changed'], ['storiesDone', 'Stories done'], ['screenshots', 'Screenshots'], ['eventsPerMinute', 'Events a minute'],
];
const NONE = '—';
const OFFLINE_AFTER = 5000; // a short break is not worth showing
const WALK_LIMIT = 30_000; // older hand-overs are history, not something to act out
const CHEER = 2200;
const FILE_EVERY = 8000; // at most one file name per person in this time
const LISTED = 8;

const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const clock = (time) => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

function duration(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return NONE;
  const s = Math.max(0, Math.round(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}

/** Starts listening. Returns { refresh } to put everybody back into their real state. */
export function connectLive(office) {
  agents.settings.sleepAfterSeconds = 0; // the server knows when the studio sleeps
  const people = new Map(agents.list().map((agent) => [agent.id, { agent, real: null, shown: 'idle', errand: 0, fileAt: 0, file: null }]));
  const box = createStatusBox();
  let status = null;
  let asleep = null;
  let played = null; // ids of the hand-overs already acted out or too old

  const color = (id) => office.departments.find((d) => d.id === people.get(id).agent.department)?.color ?? '#D9A94E';
  const atRest = (state) => state === 'idle' || state === 'done' || state === 'handoff';

  /** Puts the status on the person. Someone on their way finishes first, unless there is work to do. */
  function show(person, force = false) {
    const state = person.real?.state ?? 'idle';
    if (!force && state === person.shown) return;
    if (!force && person.errand && atRest(state)) return; // shown when they are back
    person.errand = 0;
    person.shown = state;
    agents.setState(person.agent.id, state, person.real?.message ?? '');
    if (state === 'idle' && asleep) agents.play(person.agent.id, 'sleep');
  }

  /** Carries a folder to a colleague's desk and comes back. */
  async function handOver(fromId, toId, delay = 0) {
    const person = people.get(fromId);
    const target = people.get(toId);
    if (!person || !target || person.errand || !atRest(person.real?.state ?? 'idle')) return;
    const errand = person.errand = performance.now();
    const onIt = () => person.errand === errand;
    await pause(delay);
    if (!onIt()) return;
    const { arrived } = await agents.walkTo(fromId, target.agent.deskId, { carry: color(fromId) });
    if (arrived && onIt()) await pause(1200);
    if (onIt()) await agents.returnToDesk(fromId);
    if (!onIt()) return;
    person.errand = 0;
    show(person, person.shown !== (person.real?.state ?? 'idle'));
  }

  function apply(next) {
    status = next;
    const sleeping = next.header.mode === 'sleeping';
    const turned = asleep !== null && sleeping !== asleep;
    const first = asleep === null;
    asleep = sleeping;
    const real = new Map(next.agents.map((entry) => [entry.id, entry]));
    for (const [id, person] of people) {
      person.real = real.get(id) ?? null;
      const before = person.shown;
      show(person);
      if ((first && sleeping || turned) && person.shown === 'idle' && before === 'idle' && !person.errand) agents.play(id, sleeping ? 'sleep' : 'idle');
      const { currentFile = null, state } = person.real ?? {};
      if (currentFile !== person.file && performance.now() - person.fileAt > FILE_EVERY) {
        person.file = currentFile;
        person.fileAt = performance.now();
        if (currentFile && state === 'working' && before === 'working') agents.say(id, currentFile.split('/').pop(), 4);
      }
    }
    const handovers = next.events.filter((event) => event.handoffSource);
    if (played) {
      for (const event of handovers) {
        if (played.has(event.id) || Date.now() - Date.parse(event.time) > WALK_LIMIT) continue;
        handOver(event.agent, event.toAgent, real.get(event.agent)?.state === 'done' ? CHEER : 0);
      }
    }
    played = new Set(handovers.map((event) => event.id));
    box.show(next, people);
  }

  /** Nobody knows what the agents do now, so nobody pretends to. */
  function goOffline() {
    status = null;
    asleep = null;
    for (const person of people.values()) {
      person.real = null;
      show(person);
    }
    box.offline();
  }

  let lost = null;
  const source = new EventSource('/events');
  source.addEventListener('status', (event) => {
    clearTimeout(lost);
    lost = null;
    apply(JSON.parse(event.data));
  });
  source.addEventListener('error', () => { lost ??= setTimeout(goOffline, source.readyState === EventSource.CLOSED ? 0 : OFFLINE_AFTER); });
  setInterval(() => { if (status) box.tick(status.header); }, 1000);

  return { refresh() { for (const person of people.values()) show(person, true); } };
}

function createStatusBox() {
  const make = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
  const box = make('section');
  box.id = 'live';
  box.setAttribute('aria-label', 'Live status');
  const mode = make('p', '', 'mode');
  const dot = make('span', '', 'dot');
  const word = make('strong');
  word.setAttribute('role', 'status');
  mode.append(dot, word);
  const mission = make('p');
  const grid = make('dl');
  const cells = {};
  for (const [key, label] of [['runtime', 'Session time'], ['last', 'Last event'], ...COUNTS]) {
    const row = make('div');
    cells[key] = make('dd', NONE);
    row.append(make('dt', label), cells[key]);
    grid.append(row);
  }
  const details = make('details');
  const list = make('ol');
  details.append(make('summary', 'Recent activity'), list);
  box.append(mode, mission, grid, details);
  document.body.append(box);

  const setMode = ([color, label]) => {
    dot.style.setProperty('--status', color);
    word.textContent = label;
  };
  const tick = (header) => {
    const running = header.sessionState === 'open' && header.sessionStart;
    cells.runtime.textContent = duration(running ? (Date.now() - Date.parse(header.sessionStart)) / 1000 : header.runtimeSec);
    const ago = duration(header.lastEventAt ? (Date.now() - Date.parse(header.lastEventAt)) / 1000 : null);
    cells.last.textContent = ago === NONE ? NONE : `${ago} ago`;
  };
  return {
    tick,
    show(status, people) {
      const name = (id) => people.get(id)?.agent.displayName ?? (id === 'you+claude' ? 'You + Claude' : id);
      setMode(MODES[status.header.mode] ?? OFFLINE);
      const { mission: work } = status.board;
      mission.textContent = [work?.sprint, work?.goal, work?.command].filter(Boolean).join(' · ');
      mission.hidden = !mission.textContent;
      tick(status.header);
      for (const [key] of COUNTS) cells[key].textContent = status.counts[key] ?? NONE;
      const latest = status.events.slice(-LISTED).reverse().map((event) => {
        const item = make('li');
        item.append(make('time', clock(event.time)), ` ${name(event.agent)}${event.toAgent ? ` to ${name(event.toAgent)}` : ''}: ${event.message ?? event.state}`);
        return item;
      });
      list.replaceChildren(...(latest.length ? latest : [make('li', 'Nothing recorded yet')]));
    },
    offline() {
      setMode(OFFLINE);
      mission.hidden = true;
      for (const cell of Object.values(cells)) cell.textContent = NONE;
      list.replaceChildren(make('li', 'Start the server with "npm start" in studio-office'));
    },
  };
}
