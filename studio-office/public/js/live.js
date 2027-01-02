// The connection to the server. Listens to /events, falls back to asking for /status.json
// every second, and passes each status on: people (choreographer.js), box and event log.
// It decides nothing itself. Unknown values are shown as a dash, unknown agents stay idle.
import * as agents from '../agents.js';
import { Choreographer } from './choreographer.js';
import { createProps } from './props.js';

const MODES = { working: ['#35E08B', 'Working'], sleeping: ['#B9A2FF', 'Sleeping'], 'needs-you': ['#FFB347', 'Needs you'] };
const ENDED = ['#8A94A6', 'Session ended'];
const OFFLINE = ['#FF4D5E', 'Not connected'];
const COUNTS = [
  ['agentsActiveNow', 'Agents working'], ['handoffs', 'Handoffs'], ['rejects', 'Rejected'], ['blockedCommands', 'Commands blocked'],
  ['filesChanged', 'Files changed'], ['storiesDone', 'Stories done'], ['screenshots', 'Screenshots'], ['eventsPerMinute', 'Events a minute'],
];
export const NONE = '—';
const OFFLINE_AFTER = 5000; // a short break is not worth showing
const POLL_MS = 1000;
const REOPEN_MS = 5000;

export function duration(seconds) {
  if (seconds === null || !Number.isFinite(seconds)) return NONE;
  const s = Math.max(0, Math.round(seconds));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h ? `${h} h ${m} min` : m ? `${m} min ${s % 60} s` : `${s} s`;
}

/** Starts listening. `panels` shows the event log and the side card. Returns { refresh, source }. */
export function connectLive(office, panels) {
  agents.settings.sleepAfterSeconds = 0; // the server knows when the studio sleeps
  const props = createProps(office, agents.list());
  const color = (id) => office.departments.find((d) => d.id === agents.get(id).department)?.color ?? '#D9A94E';
  const pause = (ms) => new Promise((resolve) => { // in office time, so that it stands still with the office
    let left = ms / 1000;
    const tick = (elapsed, delta) => {
      left -= Math.min(delta, 0.1);
      if (left > 0) return;
      office.tickers.delete(tick);
      resolve();
    };
    office.tickers.add(tick);
  });
  const play = new Choreographer({ agents, props, color, pause, onWalk: (id) => panels.followWalk(id) });
  const box = createStatusBox();
  let status = null;
  let live = false; // false until a first status has shown how things stand
  let shownAt = ''; // when the server wrote the newest status shown

  function apply(next) {
    if (next.generatedAt < shownAt) return; // an answer that was overtaken
    shownAt = next.generatedAt;
    status = next;
    // In a hidden tab nothing moves. What happens meanwhile is history by the time anybody looks.
    const watched = live && !document.hidden;
    play.show(next, watched);
    props.board(next.board, watched);
    live = !document.hidden;
    box.show(next);
    panels.show(next);
  }

  /** Nobody knows what the agents do now, so nobody pretends to. */
  function goOffline() {
    status = null;
    play.lose();
    box.offline();
    panels.offline();
  }

  let source = null;
  let lost = null;
  let polling = null;
  const found = () => { clearTimeout(lost); lost = null; };
  const missing = () => { lost ??= setTimeout(goOffline, OFFLINE_AFTER); };

  /** While the stream is down: one question a second, never two at a time. */
  function poll() {
    if (polling) return;
    live = false; // whatever happened during the break is not acted out
    const ask = async () => {
      const mine = polling;
      try {
        const response = await fetch('/status.json', { signal: AbortSignal.timeout(4000) });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const next = await response.json();
        if (polling !== mine) return;
        found();
        apply(next);
      } catch {
        if (polling !== mine) return;
        live = false;
        missing();
      }
      polling = setTimeout(ask, POLL_MS);
    };
    polling = setTimeout(ask, POLL_MS);
  }

  function listen() {
    source = new EventSource('/events');
    source.addEventListener('status', (event) => {
      clearTimeout(polling);
      polling = null;
      found();
      apply(JSON.parse(event.data));
    });
    source.addEventListener('error', () => {
      missing();
      poll();
      if (source.readyState === EventSource.CLOSED) setTimeout(listen, REOPEN_MS); // the browser has given up
    });
  }
  listen();

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { live = false; return; }
    if (status) { shownAt = ''; apply(status); }
  });
  setInterval(() => { if (status) box.tick(status.header); }, 1000);

  return { refresh: () => play.refresh(), play, get source() { return polling ? 'polling' : 'stream'; } };
}

function createStatusBox() {
  const make = (tag, text = '', className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
  const box = make('section');
  box.id = 'live';
  box.setAttribute('aria-label', 'Live status');
  const dot = make('span', '', 'dot');
  const word = make('strong');
  word.setAttribute('role', 'status');
  document.getElementById('mode').append(dot, word); // in the page header
  const mission = make('p');
  const grid = make('dl');
  const cells = {};
  for (const [key, label] of [['runtime', 'Session time'], ['last', 'Last event'], ...COUNTS]) {
    const row = make('div');
    cells[key] = make('dd', NONE);
    row.append(make('dt', label), cells[key]);
    grid.append(row);
  }
  const help = make('p', 'Start the server with "npm start" in studio-office');
  help.hidden = true;
  box.append(mission, grid, help);
  document.body.append(box);

  const setMode = ([color, label]) => {
    dot.style.setProperty('--status', color);
    if (word.textContent !== label) word.textContent = label;
  };
  const tick = (header) => {
    const running = header.sessionState === 'open' && header.sessionStart;
    cells.runtime.textContent = duration(running ? (Date.now() - Date.parse(header.sessionStart)) / 1000 : header.runtimeSec);
    const ago = duration(header.lastEventAt ? (Date.now() - Date.parse(header.lastEventAt)) / 1000 : null);
    cells.last.textContent = ago === NONE ? NONE : `${ago} ago`;
  };
  return {
    tick,
    show(status) {
      const { mode, sessionState } = status.header;
      setMode(mode === 'working' && sessionState === 'ended' ? ENDED : MODES[mode] ?? OFFLINE);
      const { mission: work } = status.board;
      mission.textContent = [work?.sprint, work?.goal, work?.command].filter(Boolean).join(' · ');
      mission.hidden = !mission.textContent;
      tick(status.header);
      for (const [key] of COUNTS) cells[key].textContent = status.counts[key] ?? NONE;
      help.hidden = true;
    },
    offline() {
      setMode(OFFLINE);
      mission.hidden = true;
      for (const cell of Object.values(cells)) cell.textContent = NONE;
      help.hidden = false;
    },
  };
}
