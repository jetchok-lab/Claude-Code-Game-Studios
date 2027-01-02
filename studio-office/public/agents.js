// The one place to control the people in the office. It knows agents, desks and states,
// but nothing about how characters are drawn: the office connects a "stage" that
// carries out the orders. Later live data only needs the functions exported here.
//
//   import { setState, walkTo } from '/agents.js';
//   setState('writer', 'working', 'Drafting chapter 2');
//   await walkTo('writer', 'narrative-director', { carry: '#FF568E' });
//
// Every order takes `cause`: the id of the recorded event behind it. It goes into `journal`,
// so anybody can check that nothing moved without a reason.

/** Status shown on the label, and what the person does in that state. */
export const STATES = {
  idle: { color: '#8A94A6', label: 'Idle', activity: 'idle' },
  working: { color: '#35E08B', label: 'Working', activity: 'typing' },
  handoff: { color: '#3FA0FF', label: 'Handoff', activity: 'idle' },
  waiting: { color: '#FFB347', label: 'Waiting for you', activity: 'raise' },
  rejected: { color: '#FF4D5E', label: 'Rejected', activity: 'slump' },
  done: { color: '#F4F8FF', label: 'Done', activity: 'celebrate' },
};
const MESSAGE_SECONDS = 6;
const JOURNAL = 2000;
const COLOR = /^#[0-9a-f]{6}$/i;

export const settings = {
  /** Everybody falls asleep once the whole studio has been idle this long. 0 turns it off. */
  sleepAfterSeconds: 600,
};

const agents = new Map(); // id -> { ...org.json entry, state, message }
let stage = null;
let quietSince = 0;
let asleep = false;
let announceReady;

/** The latest orders: { time, agent, action, cause }. `cause` is null for an order by hand. */
export const journal = [];
export function note(agent, action, cause = null) {
  journal.push({ time: new Date().toISOString(), agent, action, cause });
  if (journal.length > JOURNAL) journal.splice(0, journal.length - JOURNAL);
}

/** Resolves with the list of agents once the office is open. */
export const ready = new Promise((resolve) => { announceReady = resolve; });

/** Called once by the office. main.js lists what `stage` needs. */
export function connect(roster, newStage) {
  stage = newStage;
  for (const agent of roster) agents.set(agent.id, { ...agent, state: 'idle', message: '' });
  announceReady(list());
}

function find(agentId) {
  if (!stage) throw new Error('The office is not open yet. Wait for `ready`.');
  const agent = agents.get(agentId);
  if (!agent) throw new Error(`Unknown agent: ${agentId}`);
  return agent;
}

/** Something happened, so the studio is awake. */
function stir(except) {
  quietSince = 0;
  if (!asleep) return;
  asleep = false;
  for (const { id } of agents.values()) if (id !== except) stage.perform(id, 'idle');
}

export const list = () => [...agents.values()].map((agent) => ({ ...agent }));
export const get = (agentId) => ({ ...find(agentId) });

/** Shows a status on the label only. `since` starts the ring of somebody at work. */
export function mark(agentId, state, message = '', since = null) {
  const agent = find(agentId);
  if (!Object.hasOwn(STATES, state)) throw new Error(`Unknown state: ${state}. Use one of ${Object.keys(STATES).join(', ')}.`);
  agent.state = state;
  agent.message = String(message ?? '');
  stage.show(agentId, { state, since, ...STATES[state] });
}

/** Shows a status and starts the matching behaviour. `message` appears as a speech bubble. */
export function setState(agentId, state, message = '', { cause } = {}) {
  mark(agentId, state, message);
  stir(agentId);
  note(agentId, STATES[state].activity, cause);
  stage.perform(agentId, STATES[state].activity);
  if (message) stage.say(agentId, String(message), MESSAGE_SECONDS);
}

/**
 * Walks the agent to stand beside a desk. `carry` is a folder colour such as '#FF8738'.
 * Resolves with { arrived }, which is false if another order interrupted the walk.
 */
export async function walkTo(agentId, targetDeskId, { carry = null, cause } = {}) {
  find(agentId);
  if (!stage.hasDesk(targetDeskId)) throw new Error(`Unknown desk: ${targetDeskId}`);
  if (carry !== null && !COLOR.test(carry)) throw new Error(`Folder colour must look like #FF8738, not ${carry}`);
  stir(agentId);
  note(agentId, `walk to ${targetDeskId}${carry ? ' with a folder' : ''}`, cause);
  return stage.walk(agentId, targetDeskId, carry);
}

/** Walks the agent back to their own chair. Resolves like walkTo(). */
export async function returnToDesk(agentId, { cause } = {}) {
  const agent = find(agentId);
  stir(agentId);
  note(agentId, 'walk home', cause);
  return stage.walk(agentId, agent.deskId, null);
}

/** Walks into the War Room and sits down at the table. Resolves like walkTo(). */
export async function joinMeeting(agentId, { cause } = {}) {
  find(agentId);
  stir(agentId);
  note(agentId, 'walk to the War Room', cause);
  return stage.meet(agentId);
}

/** Shows a speech bubble for a number of seconds. `tone: 'bad'` makes it red. */
export function say(agentId, text, seconds = 4, { cause, tone } = {}) {
  find(agentId);
  stir(agentId);
  note(agentId, 'speech bubble', cause);
  stage.say(agentId, String(text), Math.max(0.5, Number(seconds) || 4), tone);
}
/** Ends the speech bubble. */
export const hush = (agentId) => { find(agentId); stage.say(agentId, '', 0); };

/** Shows a small tool symbol over the head: pencil, magnifier, terminal, globe or puzzle. */
export function showTool(agentId, icon, { cause } = {}) {
  find(agentId);
  note(agentId, `tool symbol: ${icon}`, cause);
  stage.tool(agentId, icon);
}

/** One short action beside whatever the person does: give, take or review. */
export async function act(agentId, name, { towards, cause } = {}) {
  find(agentId);
  note(agentId, name, cause);
  return stage.act(agentId, name, towards);
}

/** Changes what the person holds: a folder colour, or null for empty hands. */
export const hold = (agentId, color) => { find(agentId); stage.carry(agentId, color); };

/** Puts somebody in place at once. For a state that was reached while nobody was watching. */
export function settle(agentId, place, activity, { cause } = {}) {
  find(agentId);
  note(agentId, `placed: ${activity} (${place})`, cause);
  stage.settle(agentId, place, activity);
}

/** True when the person sits at their own desk. */
export const isHome = (agentId) => stage.isHome(agentId);

/** Moves the camera to the agent. */
export function focus(agentId) {
  find(agentId);
  stage.focus(agentId);
}

/**
 * Plays one animation without changing the status: idle, typing, stand, sit, raise, slump, sleep, celebrate,
 * cheer (celebrate and stay up), discourage (slump for a moment), attend (sit at the own desk) or meeting.
 * Resolves with { arrived } when it has ended or settled.
 */
export async function play(agentId, activity, { cause, seconds } = {}) {
  find(agentId);
  stir(agentId);
  note(agentId, activity, cause);
  return stage.perform(agentId, activity, seconds);
}

/** Called by the office once per frame, to notice a long quiet period. */
export function tick(seconds) {
  if (asleep || !stage || !settings.sleepAfterSeconds) return;
  for (const agent of agents.values()) if (agent.state !== 'idle') { quietSince = 0; return; }
  quietSince += seconds;
  if (quietSince < settings.sleepAfterSeconds) return;
  asleep = true;
  for (const { id } of agents.values()) stage.perform(id, 'sleep');
}
