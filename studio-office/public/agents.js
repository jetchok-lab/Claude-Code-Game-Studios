// The one place to control the people in the office. It knows agents, desks and states,
// but nothing about how characters are drawn: the office connects a "stage" that
// carries out the orders. Later live data only needs the functions exported here.
//
//   import { setState, walkTo } from '/agents.js';
//   setState('writer', 'working', 'Drafting chapter 2');
//   await walkTo('writer', 'narrative-director', { carry: '#FF568E' });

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
/** Resolves with the list of agents once the office is open. */
export const ready = new Promise((resolve) => { announceReady = resolve; });

/** Called once by the office. `stage` needs perform, walk, say, show, focus and hasDesk. */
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

/** Shows a status and starts the matching behaviour. `message` appears as a speech bubble. */
export function setState(agentId, state, message = '') {
  const agent = find(agentId);
  if (!Object.hasOwn(STATES, state)) throw new Error(`Unknown state: ${state}. Use one of ${Object.keys(STATES).join(', ')}.`);
  stir(agentId);
  agent.state = state;
  agent.message = String(message ?? '');
  stage.show(agentId, { state, ...STATES[state] });
  stage.perform(agentId, STATES[state].activity);
  if (agent.message) stage.say(agentId, agent.message, MESSAGE_SECONDS);
}

/**
 * Walks the agent to stand beside a desk. `carry` is a folder colour such as '#FF8738'.
 * Resolves with { arrived }, which is false if another order interrupted the walk.
 */
export async function walkTo(agentId, targetDeskId, { carry = null } = {}) {
  find(agentId);
  if (!stage.hasDesk(targetDeskId)) throw new Error(`Unknown desk: ${targetDeskId}`);
  if (carry !== null && !COLOR.test(carry)) throw new Error(`Folder colour must look like #FF8738, not ${carry}`);
  stir(agentId);
  return stage.walk(agentId, targetDeskId, carry);
}

/** Walks the agent back to their own chair. Resolves like walkTo(). */
export async function returnToDesk(agentId) {
  const agent = find(agentId);
  stir(agentId);
  return stage.walk(agentId, agent.deskId, null);
}

/** Shows a speech bubble for a number of seconds. */
export function say(agentId, text, seconds = 4) {
  find(agentId);
  stir(agentId);
  stage.say(agentId, String(text), Math.max(0.5, Number(seconds) || 4));
}

/** Moves the camera to the agent. */
export function focus(agentId) {
  find(agentId);
  stage.focus(agentId);
}

/** Plays one animation without changing the status: idle, typing, stand, sit, raise, slump, sleep or celebrate. */
export function play(agentId, activity) {
  find(agentId);
  stir(agentId);
  stage.perform(agentId, activity);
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
