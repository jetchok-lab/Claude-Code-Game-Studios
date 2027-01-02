// The connection to the server. Listens to /events, falls back to asking for /status.json
// every second, and passes each status on: people (choreographer.js), screens (screens.js),
// the page around the picture (overlay.js) and the event log (panels.js).
// It decides nothing itself. Unknown values are shown as a dash, unknown agents stay idle.
import * as agents from '../agents.js';
import { Choreographer } from './choreographer.js';
import { createOverlay } from './overlay.js';
import { createProps } from './props.js';
import { NONE } from './screen-content.js';
import { createScreens } from './screens.js';

const OFFLINE_AFTER = 5000; // a short break is not worth showing
const QUIET_AFTER = 15_000; // the server says something every 5 seconds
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
  const screens = createScreens(office, agents.list(), props.tv);
  const overlay = createOverlay(office, panels);
  let status = null;
  let live = false; // false until a first status has shown how things stand
  let heardAt = Date.now(); // the last sign of life
  let streamAt = 0; // the same, from the open stream only
  let shownAt = ''; // when the server wrote the newest status shown

  function apply(next) {
    if (next.generatedAt < shownAt) return; // an answer that was overtaken
    shownAt = next.generatedAt;
    status = next;
    // In a hidden tab nothing moves. What happens meanwhile is history by the time anybody looks.
    const watched = live && !document.hidden;
    play.show(next, watched);
    props.board(next.board);
    screens.show(next);
    live = !document.hidden;
    overlay.show(next);
    overlay.contact(next.generatedAt, next.project.readAt);
    panels.show(next);
  }

  /** Nobody knows what the agents do now, so nobody pretends to. */
  function goOffline() {
    status = null;
    play.lose();
    overlay.offline();
    screens.offline();
    props.board({ mission: null, stories: [] });
    panels.offline();
  }

  let source = null;
  let lost = null;
  let polling = null;
  const found = () => { clearTimeout(lost); lost = null; heardAt = Date.now(); };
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
        if (source.readyState === EventSource.OPEN && Date.now() - streamAt < QUIET_AFTER) { polling = null; return; }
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
    source.addEventListener('alive', (event) => {
      streamAt = Date.now();
      if (!status) return poll(); // back after a break: what stands on the page is not enough
      if (polling) return; // the next answer ends the polling
      const { at, projectReadAt, ok } = JSON.parse(event.data);
      found();
      overlay.contact(at, projectReadAt, ok);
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
  setInterval(() => {
    // An open connection to a server that hangs brings no error, only silence.
    if (status && !polling && Date.now() - heardAt > QUIET_AFTER) { overlay.stale(); missing(); poll(); }
    overlay.tick();
  }, 1000);

  return { refresh: () => play.refresh(), play, screens, get source() { return polling ? 'polling' : 'stream'; } };
}
