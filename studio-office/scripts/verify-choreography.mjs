// Checks who does what for which event, without drawing. People are stand-ins that only
// write down their orders; the decisions come from the real choreographer and engine.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from '../status/engine.js';
import { Choreographer, shorten, toolIcon } from '../public/js/choreographer.js';
import { NavMap } from '../public/js/navigation.js';

const OFFICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roster = JSON.parse(readFileSync(path.join(OFFICE, 'org.json'), 'utf8')).agents;
const T0 = Date.parse('2027-01-01T00:00:00Z');
const breathe = () => new Promise((resolve) => { setImmediate(resolve); });
let passed = 0;
async function check(name, run) {
  await run();
  passed += 1;
  console.log(`  ok  ${name}`);
}

/** An office where time only moves in to(seconds), and a walk takes four seconds. */
function office() {
  let now = T0;
  let count = 0;
  const timers = new Set();
  const orders = [];
  const at = new Map(roster.map(({ id }) => [id, { place: id, holds: null, trip: 0, bubble: '' }]));
  const pause = (ms) => new Promise((resolve) => { timers.add({ at: now + ms, resolve }); });
  const note = (agent, action, cause) => { orders.push({ agent, action, cause }); };
  const go = async (id, place, action, cause, seconds = 4) => {
    note(id, action, cause);
    const person = at.get(id);
    const trip = ++person.trip;
    await pause(seconds * 1000);
    if (person.trip !== trip) return { arrived: false };
    if (place) person.place = place;
    return { arrived: true };
  };
  const agents = {
    note, list: () => roster, mark() {}, showTool: (id, icon, { cause }) => note(id, `tool ${icon}`, cause),
    say: (id, text, seconds, { cause }) => { at.get(id).bubble = text; note(id, `say ${text}`, cause); },
    hush: (id) => { at.get(id).bubble = ''; }, hold: (id, color) => { at.get(id).holds = color; }, isHome: (id) => at.get(id).place === id,
    settle: (id, place, activity, { cause }) => { const person = at.get(id); person.trip += 1; person.place = place === 'war' ? 'war' : id; note(id, `placed ${activity}`, cause); },
    play: (id, activity, { cause }) => go(id, ['typing', 'attend', 'sleep'].includes(activity) ? id : null, activity, cause, 2),
    act: async (id, name, { cause }) => { note(id, name, cause); await pause(1000); return { finished: true }; },
    walkTo: (id, desk, { carry, cause }) => { at.get(id).holds = carry; return go(id, desk, `walk to ${desk}`, cause); },
    returnToDesk: (id, { cause }) => go(id, id, 'walk home', cause),
    joinMeeting: (id, { cause }) => go(id, 'war', 'join', cause),
  };
  const state = { folder: new Map(), sheets: new Map(), alarms: 0, flashes: [], dim: false, bell: false };
  const props = {
    folder: (id, folder) => state.folder.set(id, folder), inbox() {}, monitor() {}, bell: (on) => { state.bell = on; }, dim: (on) => { state.dim = on; },
    sheets: (id, n, drop) => { const before = state.sheets.get(id) ?? 0; state.sheets.set(id, n); return drop && n > before; },
    alarm() { state.alarms += 1; }, flash() {}, screenshot: (event) => state.flashes.push(event.id),
  };
  const engine = new Engine(roster);
  const play = new Choreographer({ agents, props, color: () => '#20D69A', now: () => now, pause });
  return {
    orders, state, engine, play, at: (id) => at.get(id),
    send(hook, fields = {}) {
      const event = { id: `e${++count}`, ts: new Date(now).toISOString(), sessionId: 's1', hook, agent: fields.run ? 'writer' : 'you+claude', attributed: true, tool: null, filePath: null, command: null, ok: null, message: null, run: null, ...fields };
      engine.apply(event);
      return event.id;
    },
    start(run, agent) {
      this.send('PreToolUse', { tool: 'Agent', toolUseId: `t-${run}`, target: agent, task: `Task of ${run}` });
      return this.send('SubagentStart', { run, agent });
    },
    show(live = true) { play.show(JSON.parse(JSON.stringify(engine.snapshot(now))), live); },
    async to(seconds, { show = true } = {}) {
      const end = T0 + seconds * 1000;
      while (now < end) {
        now += 250;
        for (const timer of [...timers]) if (timer.at <= now) { timers.delete(timer); timer.resolve(); }
        for (let i = 0; i < 8; i++) await breathe();
        if (show && (now - T0) % 500 === 0) this.show();
      }
    },
    did: (id) => orders.filter((order) => order.agent === id).map((order) => order.action),
    clear() { orders.length = 0; },
  };
}
const begin = (command = null) => { const o = office(); o.send('SessionStart'); o.send('UserPromptSubmit', { command }); o.show(false); o.clear(); return o; };
const inOrder = (list, ...wanted) => { let i = 0; for (const item of list) if (item === wanted[i]) i += 1; assert.equal(i, wanted.length, `${wanted.join(' > ')} not in ${list.join(' > ')}`); };

console.log('Choreography');
await check('handoff: manager brings a folder, agent takes it and types, manager goes home', async () => {
  const o = begin();
  const cause = o.start('r1', 'writer');
  await o.to(12);
  inOrder(o.did('narrative-director'), 'say Task of r1', 'walk to writer', 'give', 'walk home');
  inOrder(o.did('writer'), 'attend', 'take', 'typing');
  assert.ok(o.orders.every((order) => order.cause));
  assert.equal(o.orders.find((order) => order.agent === 'writer').cause, cause);
  assert.deepEqual([o.state.folder.get('writer'), o.at('narrative-director').holds], [{ color: '#20D69A', red: false }, null]);
});
await check('a director hands over a gold folder', async () => {
  const o = begin();
  o.start('r1', 'art-director');
  await o.to(8);
  assert.equal(o.state.folder.get('art-director').color, '#D9A94E');
});
await check('a busy manager queues the walks and makes them one at a time', async () => {
  const o = begin();
  o.start('r1', 'writer');
  o.start('r2', 'world-builder');
  await o.to(20);
  inOrder(o.did('narrative-director'), 'walk to writer', 'give', 'walk to world-builder', 'give', 'walk home');
  const p = begin();
  p.start('r0', 'narrative-director');
  await p.to(10);
  p.clear();
  p.start('r1', 'writer');
  await p.to(20);
  assert.ok(!p.did('narrative-director').some((action) => action.startsWith('walk')), 'a working manager left the desk');
  p.send('SubagentStop', { run: 'r0', agent: 'narrative-director' });
  await p.to(45);
  inOrder(p.did('narrative-director'), 'cheer', 'walk to writer', 'give');
});
await check('done: celebrate, take the folder back, go home and stop typing', async () => {
  const o = begin();
  o.start('r1', 'writer');
  await o.to(12);
  o.clear();
  o.send('SubagentStop', { run: 'r1' });
  await o.to(40);
  inOrder(o.did('writer'), 'cheer', 'walk to narrative-director', 'give', 'walk home');
  assert.equal(o.did('writer').filter((action) => action === 'cheer').length, 1);
  assert.equal(o.state.folder.get('writer'), null);
  const cut = begin();
  cut.start('r1', 'writer');
  await cut.to(12);
  cut.send('Interrupt');
  await cut.to(16);
  assert.equal(cut.did('writer').at(-1), 'idle');
});
await check('a task that ends early is not handed over any more', async () => {
  const o = begin();
  o.start('r1', 'writer');
  await o.to(2);
  o.send('SubagentStop', { run: 'r1' });
  await o.to(30);
  assert.ok(!o.did('narrative-director').includes('give'));
  assert.equal(o.at('narrative-director').place, 'narrative-director');
});
await check('tools: one symbol per call, paper only for edited files', async () => {
  assert.deepEqual(['Edit', 'Grep', 'Bash', 'WebSearch', 'Skill'].map(toolIcon), ['pencil', 'magnifier', 'terminal', 'globe', 'puzzle']);
  const o = begin();
  o.start('r1', 'writer');
  await o.to(1);
  o.send('PreToolUse', { run: 'r1', tool: 'Read', filePath: 'a.md' });
  o.send('PostToolUse', { run: 'r1', tool: 'Read', filePath: 'a.md', ok: true });
  for (const file of ['b.md', 'b.md', 'c.md']) o.send('PostToolUse', { run: 'r1', tool: 'Write', filePath: file, ok: true });
  await o.to(4);
  assert.equal(o.did('writer').filter((action) => action.startsWith('tool')).length, 1);
  assert.equal(o.state.sheets.get('writer'), 2);
});
await check('rejected: red folder, real reason, manager comes to review; a blocked shell command is an alarm', async () => {
  const o = begin();
  o.start('r1', 'writer');
  await o.to(12);
  o.clear();
  o.send('ToolBlocked', { run: 'r1', tool: 'Bash', command: 'rm', message: 'Blocked by a permission rule', ok: false });
  await o.to(13);
  assert.equal(o.state.alarms, 1);
  o.send('SubagentStop', { run: 'r1' });
  o.send('SessionEnd'); // at once, as with `claude -p`
  await o.to(35);
  inOrder(o.did('writer'), 'say Blocked by a permission rule: rm', 'discourage');
  inOrder(o.did('narrative-director'), 'walk to writer', 'review', 'walk home');
  assert.ok(!o.did('writer').some((action) => action === 'cheer' || action.startsWith('walk to')));
  assert.equal(o.state.folder.get('writer').red, true);
  const p = begin();
  p.start('r1', 'writer');
  p.send('ToolBlocked', { run: 'r1', tool: 'Bash', message: 'You declined it', ok: false });
  await p.to(2);
  assert.equal(p.state.alarms, 0);
});
await check('waiting: hand up and bell, until the answer', async () => {
  const o = begin();
  o.start('r1', 'writer');
  await o.to(1);
  o.send('PermissionRequest', { run: 'r1', tool: 'Bash' });
  await o.to(2);
  assert.ok(!o.did('writer').includes('raise'));
  const cause = o.send('Notification', { agent: 'unknown', attributed: false, notification: 'permission_prompt' });
  await o.to(3);
  assert.deepEqual([o.orders.find((order) => order.action === 'raise').cause, o.state.bell], [cause, true]);
  o.send('PostToolUse', { run: 'r1', tool: 'Bash', ok: true });
  await o.to(4);
  assert.deepEqual([o.state.bell, o.did('writer').at(-1)], [false, 'typing']);
});
await check('War Room: a team command moves nobody; only its started agents go, and leave when they stop', async () => {
  const o = begin('/team-narrative');
  await o.to(5);
  assert.deepEqual(o.orders, []);
  o.start('r1', 'writer');
  o.start('r2', 'level-designer');
  await o.to(12);
  assert.deepEqual(roster.filter(({ id }) => o.at(id).place === 'war').map(({ id }) => id).sort(), ['level-designer', 'writer']);
  assert.ok(!o.did('narrative-director').some((action) => action.startsWith('walk')));
  o.send('SubagentStop', { run: 'r1' });
  await o.to(24);
  assert.deepEqual([o.at('writer').place, o.at('level-designer').place], ['writer', 'war']);
  o.send('UserPromptSubmit', { command: null });
  o.start('r3', 'economy-designer');
  await o.to(36);
  assert.equal(o.at('economy-designer').place, 'economy-designer');
});
await check('the same agent started twice stays one person, until the last run stops', async () => {
  const o = begin('/team-narrative');
  o.start('r1', 'writer');
  o.start('r2', 'writer');
  await o.to(8);
  o.send('SubagentStop', { run: 'r1' });
  await o.to(20);
  assert.equal(o.at('writer').place, 'war');
  o.send('SubagentStop', { run: 'r2' });
  await o.to(32);
  assert.equal(o.at('writer').place, 'writer');
  assert.equal(o.did('writer').filter((action) => action === 'join').length, 1);
});
await check('opening the page or coming back acts nothing out and puts everybody in place', async () => {
  const o = office();
  o.send('SessionStart');
  o.send('UserPromptSubmit', { command: '/team-narrative' });
  o.start('r1', 'writer');
  o.start('r2', 'qa-tester');
  o.send('SubagentStop', { run: 'r2', agent: 'qa-tester' });
  o.engine.screenshot({ id: 'shot:1', at: T0, file: 'a.png', url: '/evidence/a.png' });
  o.show(false);
  await o.to(10);
  assert.equal(o.at('writer').place, 'war');
  assert.ok(o.orders.every((order) => /^(placed|lights)/.test(order.action)), JSON.stringify(o.orders));
  assert.deepEqual(o.state.flashes, []);
  o.play.lose();
  await o.to(18, { show: false });
  assert.equal(o.at('writer').place, 'writer');
  o.clear();
  o.show(false);
  await o.to(20);
  assert.deepEqual([o.at('writer').place, o.did('writer')], ['war', ['placed meeting']]);
});
await check('an event is acted out once, and never when it is old', async () => {
  const o = begin();
  o.start('r1', 'writer');
  for (let i = 0; i < 3; i++) o.show();
  o.engine.screenshot({ id: 'shot:1', at: T0, file: 'a.png', url: '/evidence/a.png' });
  o.engine.screenshot({ id: 'shot:1', at: T0, file: 'a.png', url: '/evidence/a.png' });
  o.engine.screenshot({ id: 'shot:old', at: T0 - 60_000, file: 'b.png', url: '/evidence/b.png' });
  await o.to(12);
  assert.equal(o.did('narrative-director').filter((action) => action === 'walk to writer').length, 1);
  assert.deepEqual(o.state.flashes, ['shot:1']);
});
await check('three quiet minutes: lights down, idle people sleep, workers do not; the next event wakes them', async () => {
  const o = begin();
  o.start('r1', 'writer');
  await o.to(179);
  assert.equal(o.state.dim, false);
  await o.to(182);
  assert.equal(o.state.dim, true);
  assert.deepEqual([o.did('producer').at(-1), o.did('writer').includes('sleep')], ['sleep', false]);
  o.send('PreToolUse', { run: 'r1', tool: 'Read' });
  await o.to(183);
  assert.deepEqual([o.state.dim, o.did('producer').at(-1)], [false, 'idle']);
});
await check('all 49 at once: every order has an event and everybody ends at their own desk', async () => {
  const o = begin();
  roster.forEach(({ id }, i) => o.start(`r${i}`, id));
  await o.to(15);
  roster.forEach(({ id }, i) => o.send('SubagentStop', { run: `r${i}`, agent: id }));
  await o.to(90);
  assert.ok(o.orders.every((order) => order.cause), 'an order without an event');
  assert.ok(roster.every(({ id }) => o.at(id).place === id && o.at(id).holds === null));
});
await check('walks: a way around somebody, no way through a closed map, and the map stays as it was', () => {
  const nav = new NavMap(JSON.parse(readFileSync(path.join(OFFICE, 'nav.json'), 'utf8')));
  const before = nav.open.slice();
  const [from, to] = [{ x: 19.5, z: -8 }, { x: 19.5, z: 6 }];
  assert.ok(nav.isOpen(from.x, from.z) && nav.isOpen(to.x, to.z));
  const around = nav.findPath(from, to, [{ x: 19.5, z: -1 }]);
  assert.ok(around.length > nav.findPath(from, to).length);
  nav.open.fill(0);
  assert.equal(nav.findPath(from, to), null);
  nav.open.set(before);
  nav.findPath(from, to, [{ x: 19.5, z: -1 }]);
  assert.deepEqual(nav.open, before);
});
assert.equal(shorten('one two three four five six seven eight nine'), 'one two three four five six seven eight…');
console.log(`OK: ${passed} checks passed`);
