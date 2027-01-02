// Checks what the screens say for a given status: real values or a dash, never more than six lines.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEPARTMENTS } from '../public/js/roster.js';
import { MAX_LINES, NONE, activityBins, monitorContents, requestText, roomContents, span, sprintColumns } from '../public/js/screen-content.js';
import { Engine } from '../status/engine.js';
import { NO_PROJECT } from '../status/project.js';

const roster = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'org.json'), 'utf8')).agents;
const T0 = Date.parse('2027-01-01T00:00:00Z');
let passed = 0;
const check = (name, run) => { run(); passed += 1; console.log(`  ok  ${name}`); };
let count = 0;
const event = (seconds, hook, fields = {}) => ({ id: `e${++count}`, ts: new Date(T0 + seconds * 1000).toISOString(), sessionId: 's1', hook, agent: 'you+claude', attributed: true, tool: null, filePath: null, command: null, ok: null, message: null, run: null, ...fields });
const now = T0 + 60_000;
function statusOf(events = [], project = NO_PROJECT()) {
  const engine = new Engine(roster);
  for (const item of events) engine.apply(item);
  const live = engine.snapshot(now);
  return { ...live, project: project.project, board: project.board, counts: { ...live.counts, storiesDone: project.storiesDone, screenshots: project.screenshots } };
}
const screens = (status) => monitorContents(status, roster, DEPARTMENTS, now);
const words = (page) => JSON.stringify(page);

const story = (name, status, more = {}) => ({ id: null, name, status, owner: null, department: null, stage: 'A', file: null, ...more });
const game = NO_PROJECT();
Object.assign(game.project, { name: 'My Game', found: true, engine: { name: 'Godot', version: '4.4', source: 'project.godot' }, pillars: ['Kind', 'Small'], questions: ['How big?'] });
Object.assign(game.board, {
  mission: { sprint: 'Stage A: First', goal: 'It works', source: 'x', stage: 'A' },
  stories: [story('One', 'done'), story('Two', 'in progress', { owner: 'writer' }), story('Three', null), story('Four', 'backlog', { stage: 'B' }), story('Five', 'backlog')],
  decisions: [{ title: 'D1 Use tiles', date: '2026-01-01', status: null, file: 'x' }],
});
Object.assign(game, { storiesDone: 1, screenshots: null });
const work = [
  event(0, 'SessionStart'), event(1, 'UserPromptSubmit'),
  event(2, 'PreToolUse', { tool: 'Agent', toolUseId: 't1', target: 'writer', task: 'Write greetings' }), event(2.1, 'SubagentStart', { run: 'r1', agent: 'writer' }),
  ...[3, 4, 5, 6, 7, 8].flatMap((s) => [event(s, 'PreToolUse', { run: 'r1', agent: 'writer', tool: 'Edit', filePath: `a/f${s}.md` }), event(s + 0.5, 'PostToolUse', { run: 'r1', agent: 'writer', tool: 'Edit', filePath: `a/f${s}.md`, ok: true })]),
];

console.log('Screens');
check('without data every screen shows a dash and no number', () => {
  const status = statusOf();
  const all = screens(status);
  for (const id of ['creative-director', 'technical-director', 'producer']) assert.ok(all.get(id).every((page) => words(page).includes(NONE) || page.kind === 'columns'), id);
  assert.ok(all.get('producer').every((page) => page.columns.every((column) => column.count === null && !column.cards.length)));
  assert.match(words(all.get('writer')), /Last task: —/);
  assert.match(words(all.get('godot-specialist')), /Project engine: —.*Last build or test: —/);
  const { tiles, bins } = roomContents(status, roster, now)['lounge-tv'];
  assert.ok(tiles.every(([, value]) => value === NONE));
  assert.ok(bins.flat().every((n) => n === 0));
});
check('no monitor has more than six lines', () => {
  const many = { ...game, board: { ...game.board, decisions: Array(9).fill(game.board.decisions[0]), stories: Array(30).fill(story('S', 'review', { owner: 'writer' })) }, project: { ...game.project, pillars: Array(9).fill('P'), questions: Array(9).fill('Q') } };
  const busy = roster.flatMap((agent, i) => [event(2, 'SubagentStart', { run: `r${i}`, agent: agent.id }), ...[3, 4, 5, 6, 7, 8].map((s) => event(s, 'PostToolUse', { run: `r${i}`, agent: agent.id, tool: 'Read', filePath: 'a.md', ok: true }))]);
  const status = statusOf([event(0, 'SessionStart'), ...busy], many);
  const pages = [...[...screens(status).values()].flat(), ...Object.values(roomContents(status, roster, now))];
  for (const page of pages) if (page.lines) assert.ok(page.lines.length <= MAX_LINES, words(page));
});
check('the sprint: cards by status, the current stage first, unclear ones only counted', () => {
  const { columns, others } = sprintColumns(game.board);
  assert.deepEqual(columns.map((column) => [column.name, column.count, column.cards.map((card) => [card.name, card.current])]), [
    ['Backlog', 2, [['Five', true], ['Four', false]]], ['In progress', 1, [['Two', true]]], ['Review', 0, []], ['Done', 1, [['One', true]]]]);
  assert.equal(others, 1);
  assert.match(words(screens(statusOf([], game)).get('producer')[1]), /1 unclassified/);
});
check('a specialist at work: task, file and the last five tool calls with times', () => {
  const [page] = screens(statusOf(work, game)).get('writer');
  assert.deepEqual([page.title, page.lines[0].text, page.lines.length], ['Write greetings', 'File: f8.md', 6]);
  assert.deepEqual(page.lines.slice(1).map((line) => line.text), ['Edit f8.md', 'Edit f7.md', 'Edit f6.md', 'Edit f5.md', 'Edit f4.md']);
  assert.ok(page.lines.slice(1).every((line) => /\d\d:\d\d/.test(line.left) && line.mark === 'ok'));
});
check('a lead sees the stories of the pod with owner and status, and who works', () => {
  const [stories, people] = screens(statusOf(work, game)).get('narrative-director');
  assert.deepEqual(stories.lines.map((line) => line.text), ['Two', 'in progress  ·  Writer']);
  assert.deepEqual(people.lines.map((line) => line.text), ['Writer: Write greetings']);
  assert.equal(screens(statusOf(work, game)).get('art-director')[0].lines[0].text, NONE);
});
check('a test result is shown only if it is known', () => {
  const run = (checkResult) => words(screens(statusOf([...work, event(9, 'PostToolUse', { tool: 'Bash', command: 'godot', ok: true, check: 'test', checkResult })], game)).get('godot-specialist'));
  assert.match(run('pass'), /Last test: passed/);
  assert.match(run(null), /Last test: result —/);
});
check('the wall shows the same numbers as the status', () => {
  const status = statusOf(work, game);
  const { tiles, bins } = roomContents(status, roster, now)['lounge-tv'];
  assert.deepEqual(Object.fromEntries(tiles), { Runtime: '1 min', 'Agents active now': `1 / ${roster.length}`, Handoffs: '1', Rejects: '0', 'Blocked commands': '0', 'Files changed': String(status.counts.filesChanged), 'Stories done': '1', Screenshots: NONE });
  assert.equal(bins.length, 30);
  assert.equal(bins.flat().reduce((a, b) => a + b, 0), work.length);
  assert.deepEqual(activityBins(status.activity, now + 31 * 60_000).flat().filter(Boolean), []); // old minutes leave the chart
});
check('words for requests and times', () => {
  assert.equal(requestText({ kind: 'permission', tool: 'Bash', detail: 'npm run' }), 'Wants to use Bash: npm run');
  assert.equal(requestText({ kind: 'question', detail: null, message: null }), NONE);
  assert.deepEqual([span(5000), span(61_000), span(3_900_000), span(3 * 86_400_000)], ['less than a minute', '1 min', '1 h 5 min', '3 days']);
});
console.log(`OK: ${passed} checks passed`);
