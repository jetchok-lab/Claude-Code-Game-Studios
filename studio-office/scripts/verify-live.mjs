// Checks the recorder, the status engine, the board reader and the server's new endpoints.
// Works in a temporary folder with made-up events and never touches data/.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, realpathSync, statSync, symlinkSync, utimesSync, writeFileSync, appendFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCommand, commandSummary, safeDocument, safePath, safeText } from '../hooks/sanitise.js';
import { keepWords } from '../hooks/words.js';
import { recorderSettings } from '../status/recorder-hooks.js';
import { Engine } from '../status/engine.js';
import { parseResults, readBoard } from '../status/board.js';
import { findProject } from '../status/project-path.js';
import { readProject } from '../status/project.js';

const OFFICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const roster = JSON.parse(readFileSync(path.join(OFFICE, 'org.json'), 'utf8')).agents;
const temp = mkdtempSync(path.join(tmpdir(), 'studio-office-'));
const PORT = 4600 + (process.pid % 300);
let passed = 0;
async function check(name, run) {
  await run();
  passed += 1;
  console.log(`  ok  ${name}`);
}

// ---- Engine helpers ------------------------------------------------------------------------
const T0 = Date.parse('2027-01-01T00:00:00Z');
let count = 0;
const event = (seconds, hook, fields = {}) => ({
  id: `e${++count}`, ts: new Date(T0 + seconds * 1000).toISOString(), sessionId: 's1', hook, agent: fields.run ? 'writer' : 'you+claude',
  attributed: hook !== 'Notification', tool: null, filePath: null, command: null, ok: null, message: null, run: null, ...fields,
});
const play = (events) => {
  const engine = new Engine(roster);
  for (const item of events) engine.apply({ ...item });
  return engine;
};
const at = (engine, seconds, session) => {
  const status = engine.snapshot(T0 + seconds * 1000, session);
  return { ...status, agent: (id) => status.agents.find((agent) => agent.id === id) };
};
const launch = (second, run = 'r1', agent = 'writer', extra = {}) => [
  event(second, 'PreToolUse', { tool: 'Agent', toolUseId: `t-${run}`, target: agent, task: `Task of ${run}`, ...extra }),
  event(second + 0.1, 'SubagentStart', { run, agent, ...extra }),
];
const start = [event(0, 'SessionStart'), event(1, 'UserPromptSubmit')];

let server;
try {
  console.log('Recorder');
  await check('keeps program names, never arguments', () => {
    assert.equal(commandSummary('git commit -m "pw hunter2" && npm run verify'), 'git commit, npm run');
    assert.equal(commandSummary('API_KEY=abc curl -H "Authorization: Bearer x" https://u:p@h/'), 'curl');
    assert.equal(commandSummary('cat <<EOF\nmy secret\nEOF'), 'cat');
    assert.equal(commandSummary('"$SECRET" run'), null);
  });
  await check('hides secrets, emails and long text', () => {
    for (const secret of ['ghp_abcdefghijklmnop', 'sk-ant-abcdefgh12345', 'password: hunter2', 'me@example.com', 'eyJhbGciOi.eyJzdWIiOi.abc']) {
      assert.ok(!safeText(`Use ${secret} now`).includes(secret), secret);
    }
    assert.equal(safeText('x'.repeat(500)).length, 120);
    assert.equal(safePath('/home/me/game/design/a.md', '/home/me/game', '/home/me'), 'design/a.md');
    assert.equal(safePath('/home/me/.ssh/id', '/home/me/game', '/home/me'), '~/.ssh/id');
  });
  const record = (input) => spawnSync(process.execPath, [path.join(OFFICE, 'hooks/emit.js')], { input, encoding: 'utf8', env: { ...process.env, STUDIO_OFFICE_DATA: path.join(temp, 'hook') } });
  await check('stores no prompt, content, output or unknown field, and always exits 0 in silence', () => {
    const secret = 'TOPSECRET';
    const base = { session_id: 'abc', env: { A: secret }, extra: secret };
    const inputs = [
      { hook_event_name: 'UserPromptSubmit', prompt: secret },
      { hook_event_name: 'PreToolUse', tool_name: 'Write', tool_input: { file_path: 'a.md', content: secret } },
      { hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_input: { command: `echo ${secret}` }, tool_response: { stdout: secret } },
      { hook_event_name: 'PostToolUseFailure', tool_name: 'Bash', tool_input: { command: 'make' }, error: `Exit code 2\n${secret}` },
      { hook_event_name: 'SubagentStop', agent_id: 'r', agent_type: 'writer', last_assistant_message: secret },
      { hook_event_name: 'Notification', notification_type: 'permission_prompt', message: `Claude needs your permission, token: ${secret}` },
      { hook_event_name: 'PreToolUse', tool_name: 'Skill', tool_input: { skill: secret, args: secret } },
      { hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_input: { subagent_type: 'writer', description: 'Short brief', prompt: secret } },
    ];
    for (const input of [...inputs.map((item) => JSON.stringify({ ...base, ...item })), 'not json', '', '{"hook_event_name":"__proto__"}', 'null']) {
      const { status, stdout, stderr } = record(input);
      assert.deepEqual([status, stdout, stderr], [0, '', ''], input.slice(0, 60));
    }
    const body = readFileSync(path.join(temp, 'hook/events.jsonl'), 'utf8');
    assert.ok(!body.includes(secret));
    assert.equal(body.trim().split('\n').length, inputs.length);
    assert.match(body, /"message":"Exit code 2"/);
    record(JSON.stringify({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Skill', tool_input: { skill: 'team-audio', args: secret } }));
    const last = JSON.parse(readFileSync(path.join(temp, 'hook/events.jsonl'), 'utf8').trim().split('\n').at(-1));
    assert.equal(last.command, '/team-audio');
  });

  await check('the words of a question stay out of the log and go when it is answered, with or without an office', () => {
    const data = path.join(temp, 'hook');
    const asks = () => readdirSync(path.join(data, 'asks')).map((file) => readFileSync(path.join(data, 'asks', file), 'utf8')).join('');
    const send = (fields) => record(JSON.stringify({ session_id: 'abc', ...fields }));
    const ask = { questions: [{ question: 'Which drink first? password: hunter2', options: [{ label: 'CHOICE' }] }, { question: 'Second' }] };
    const question = { hook_event_name: 'PermissionRequest', tool_name: 'AskUserQuestion', tool_input: ask };
    send({ hook_event_name: 'UserPromptSubmit', prompt: 'x' });
    assert.equal(asks(), '');
    send(question);
    send({ hook_event_name: 'Notification', notification_type: 'permission_prompt', message: 'NOTICE' });
    assert.match(asks(), /"question":"Which drink first\? \[hidden\] \(and 1 more\)"/);
    assert.ok(asks().includes('NOTICE') && !/hunter2|CHOICE/.test(asks()));
    assert.ok(readdirSync(path.join(data, 'asks')).every((file) => (statSync(path.join(data, 'asks', file)).mode & 0o77) === 0));
    send({ hook_event_name: 'PostToolUse', tool_name: 'AskUserQuestion', tool_input: { ...ask, answers: { a: 'ANSWER' } } });
    assert.equal(asks(), '');
    for (const end of ['Stop', 'StopFailure', 'Interrupt', 'SessionEnd']) { send(question); send({ hook_event_name: end }); assert.equal(asks(), '', end); }
    send({ ...question, session_id: 'crashed' });
    const [left] = readdirSync(path.join(data, 'asks'));
    utimesSync(path.join(data, 'asks', left), new Date(0), new Date(0));
    send({ hook_event_name: 'SessionStart', source: 'startup' });
    assert.equal(asks(), '');
    assert.ok(!/Which drink|NOTICE|hunter2|CHOICE|ANSWER/.test(readFileSync(path.join(data, 'events.jsonl'), 'utf8')));
  });
  await check('a session in the game folder gets this recorder, the privacy guard and nothing else from the settings', async () => {
    const { hooks } = await recorderSettings(path.dirname(OFFICE));
    const all = Object.values(hooks).flat().flatMap((group) => group.hooks.map((hook) => hook.command));
    assert.ok(all.length >= 15 && all.every((command) => command.includes(`"${OFFICE}/hooks/`) && !command.includes('CLAUDE_PROJECT_DIR')));
    for (const name of ['emit.js', 'guard.js', 'privacy-context.js']) assert.ok(all.some((command) => command.includes(name)), name);
    await assert.rejects(recorderSettings('/tmp/$(x)'));
  });
  await check('npm run game and npm run studio start Claude Code in the right folder, whatever is added', () => {
    const bin = path.join(temp, 'bin');
    const game = path.join(temp, 'launch game');
    mkdirSync(bin);
    mkdirSync(game);
    writeFileSync(path.join(bin, 'claude'), '#!/bin/sh\npwd -P\nfor a in "$@"; do echo "$a"; done\n', { mode: 0o755 });
    const start = (mode) => spawnSync(process.execPath, [path.join(OFFICE, 'scripts/claude.mjs'), mode, '--', 'PROMPT'], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STUDIO_OFFICE_PROJECT: game } }).stdout.trim().split('\n').slice(1);
    const [folder, option, settings, ...rest] = start('game');
    assert.deepEqual([folder, option, rest], [realpathSync(game), '--settings', ['--', 'PROMPT']]);
    assert.deepEqual(Object.keys(JSON.parse(settings)), ['hooks']);
    assert.deepEqual(start('studio'), [realpathSync(path.dirname(OFFICE)), `--add-dir=${game}`, '--', 'PROMPT']);
    assert.deepEqual(readdirSync(game), []);
  });
  await check('a test or build result counts only when the command line settles it', () => {
    const cases = {
      'npm test': ['test', true, false], 'cd game && npm test': ['test', true, false], 'npm run lint && npm test': ['test', true], 'npm test && echo ok': ['test', true],
      'npm test | tail -5': ['test'], 'npm test || true': ['test'], 'npm test; echo done': ['test'], 'PORT=1 npm run build': ['build', true, false],
      'godot --headless --path . -s res://tests/shop_test.gd 2>&1': ['test', true, false], '"/Applications/Godot.app/Contents/MacOS/Godot" --headless --export-release mac a.zip': ['build', true, false],
    };
    for (const [line, [kind, ...sure]] of Object.entries(cases)) assert.deepEqual(checkCommand(line), { check: kind, sure }, line);
    for (const line of ['ls', 'echo "npm test"', 'git commit -m "npm test"', 'cat tests/a_test.gd']) assert.equal(checkCommand(line), null, line);
  });
  await check('design documents may talk about tokens and secrets, but may not show one', () => {
    assert.equal(safeDocument('The secret door and the token economy'), 'The secret door and the token economy');
    for (const text of ['api_key: abc123', 'Mail me@example.com', 'ghp_abcdefghijklmnop']) assert.match(safeDocument(text), /\[hidden\]/);
  });

  console.log('Status engine');
  await check('start, hand-over, work, done for 20 seconds, then idle', () => {
    const engine = play([...start, ...launch(2), event(3, 'PreToolUse', { run: 'r1', tool: 'Write', filePath: 'design/a.md' }),
      event(4, 'PostToolUse', { run: 'r1', tool: 'Write', filePath: 'design/a.md', ok: true }), event(10, 'SubagentStop', { run: 'r1' })]);
    assert.deepEqual([at(engine, 11).agent('writer').state, at(engine, 31).agent('writer').state], ['done', 'idle']);
    const { counts, events, agent } = at(engine, 11);
    assert.deepEqual([counts.handoffs, counts.filesChanged, counts.rejects, agent('writer').toolCount], [2, 1, 0, 1]);
    assert.deepEqual(events.filter((item) => item.handoffSource).map((item) => [item.agent, item.toAgent, item.handoffSource]),
      [['narrative-director', 'writer', 'org-chart'], ['writer', 'narrative-director', 'org-chart']]);
    const working = at(play([...start, ...launch(2)]), 3);
    assert.deepEqual([working.agent('writer').state, working.agent('writer').message, working.agent('narrative-director').state], ['working', 'Task of r1', 'handoff']);
    assert.equal(working.agents.length, roster.length);
  });
  await check('an ordinary error is not a rejection; a block that ends the task is', () => {
    const before = [...start, ...launch(2), event(3, 'PostToolUseFailure', { run: 'r1', tool: 'Bash', ok: false })];
    assert.equal(at(play(before), 4).agent('writer').state, 'working');
    const blocked = [...before, event(4, 'ToolBlocked', { run: 'r1', tool: 'Bash', toolUseId: 'b1', ok: false })];
    assert.equal(at(play(blocked), 5).agent('writer').state, 'working');
    const ended = at(play([...blocked, event(6, 'SubagentStop', { run: 'r1' })]), 7);
    assert.deepEqual([ended.agent('writer').state, ended.counts.rejects, ended.counts.blockedCommands], ['rejected', 1, 1]);
    const recovered = [...blocked, event(5, 'PostToolUse', { run: 'r1', tool: 'Read', ok: true }), event(6, 'SubagentStop', { run: 'r1' })];
    assert.equal(at(play(recovered), 7).agent('writer').state, 'done');
  });
  await check('waiting only for a real permission prompt, and only for the agent that asked', () => {
    const asks = [...start, ...launch(2), ...launch(2, 'r2', 'qa-tester'), event(3, 'PermissionRequest', { run: 'r1', tool: 'Write' })];
    const other = play([...asks, event(9, 'Notification', { agent: 'unknown', notification: 'idle_prompt' })]);
    assert.equal(at(other, 10).header.mode, 'working');
    const prompt = [...asks, event(9, 'Notification', { agent: 'unknown', notification: 'permission_prompt' })];
    const waiting = at(play(prompt), 10);
    assert.deepEqual([waiting.header.mode, waiting.agent('writer').state, waiting.agent('qa-tester').state], ['needs-you', 'waiting', 'working']);
    assert.equal(at(play(prompt), 1000).header.mode, 'needs-you');
    const after = at(play([...prompt, event(12, 'PostToolUse', { run: 'r1', tool: 'Write', ok: true })]), 13);
    assert.deepEqual([after.header.mode, after.agent('writer').state], ['working', 'working']);
    assert.equal(at(play([...prompt, event(12, 'SubagentStop', { run: 'r1' })]), 13).agent('writer').state, 'rejected');
  });
  await check('an unclear permission prompt names nobody', () => {
    const { agents, events, header } = at(play([...start, ...launch(2), ...launch(2, 'r2', 'qa-tester'), event(9, 'Notification', { agent: 'unknown', notification: 'permission_prompt' })]), 10);
    assert.equal(header.mode, 'needs-you');
    assert.ok(agents.every((agent) => agent.state !== 'waiting'));
    assert.deepEqual([events.at(-1).agent, events.at(-1).attributed], ['unknown', false]);
  });
  await check('silence means sleeping, not done; a cut-off agent is idle, not done', () => {
    const engine = play([...start, ...launch(2)]);
    const quiet = at(engine, 200);
    assert.deepEqual([quiet.header.mode, quiet.agent('writer').state], ['sleeping', 'working']);
    assert.equal(at(engine, 4000).agent('writer').state, 'idle');
    assert.equal(at(play([...start, ...launch(2), event(5, 'Stop', { openRuns: [] })]), 6).agent('writer').state, 'idle');
    assert.equal(at(play([...start, ...launch(2), event(5, 'Interrupt')]), 6).agent('writer').state, 'idle');
  });
  await check('hooks that arrive out of order, twice or broken', () => {
    const [pre, begin] = launch(2);
    const engine = play([...start, event(1.9, 'SubagentStart', { run: 'r1' }), { ...pre }, event(6, 'SubagentStop', { run: 'r1' }), event(6.1, 'PostToolUse', { run: 'r1', tool: 'Read', ok: true })]);
    assert.deepEqual([at(engine, 7).agent('writer').state, at(engine, 7).agent('writer').message], ['done', 'Task of r1']);
    const before = at(engine, 7).counts.handoffs;
    assert.equal(engine.apply({ ...pre }), false);
    assert.equal(engine.apply({ ...begin, ts: 'yesterday' }), false);
    assert.equal(at(engine, 7).counts.handoffs, before);
  });
  await check('every state names the recorded event behind it', () => {
    const [pre, begin] = launch(2);
    const stop = event(9, 'SubagentStop', { run: 'r1' });
    const engine = play([...start, pre, begin]);
    assert.equal(at(engine, 3).agent('writer').eventId, begin.id);
    engine.apply({ ...stop });
    const after = at(engine, 10);
    assert.equal(after.agent('writer').eventId, stop.id);
    assert.equal(after.agent('producer').eventId, null);
    assert.equal(new Set(after.events.map((item) => item.id)).size, after.events.length);
  });
  await check('a team lasts until the next prompt and marks only the agents it starts', () => {
    const typed = [event(0, 'SessionStart'), event(1, 'UserPromptSubmit', { command: '/team-audio' })];
    assert.ok(at(play(typed), 2).agents.every((agent) => agent.team === null && agent.state === 'idle'));
    const report = event(3, 'UserPromptSubmit', { source: 'agent', status: 'completed' });
    const engine = play([...typed, ...launch(2), report, ...launch(4, 'r2', 'qa-tester'), event(5, 'UserPromptSubmit'), ...launch(6, 'r3', 'producer')]);
    assert.deepEqual(['writer', 'qa-tester', 'producer', 'art-director'].map((id) => at(engine, 7).agent(id).team), ['/team-audio', '/team-audio', null, null]);
    const own = play([...start, event(2, 'PreToolUse', { tool: 'Skill', command: '/team-qa' }), ...launch(3)]);
    assert.equal(at(own, 4).agent('writer').team, '/team-qa');
  });
  await check('edited files are counted once each, and reading is not editing', () => {
    const use = (tool, filePath, ok = true) => event(4, ok ? 'PostToolUse' : 'PostToolUseFailure', { run: 'r1', tool, filePath, ok });
    const engine = play([...start, ...launch(2), use('Write', 'a.md'), use('Edit', 'a.md'), use('Edit', 'b.md'), use('Read', 'c.md')]);
    assert.equal(at(engine, 5).agent('writer').filesEdited, 2);
  });
  await check('a rejection gives the real reason, also when the session ends at once; only a blocked shell command is an alarm', () => {
    const blocked = (fields) => [...start, ...launch(2), event(4, 'ToolBlocked', { run: 'r1', ok: false, ...fields }), event(6, 'SubagentStop', { run: 'r1' }), event(6.1, 'SessionEnd')];
    const rule = play(blocked({ tool: 'Bash', command: 'rm', message: 'Blocked by a permission rule' }));
    const { state, message, eventId } = at(rule, 7).agent('writer');
    assert.deepEqual([state, message], ['rejected', 'Blocked by a permission rule: rm']);
    assert.ok(at(rule, 7).events.some((item) => item.id === eventId && item.hook === 'office:rejected'));
    assert.equal(at(rule, 40).agent('writer').state, 'idle');
    const alarms = (engine) => at(engine, 7).events.filter((item) => item.danger).length;
    assert.deepEqual([alarms(rule), alarms(play(blocked({ tool: 'Bash', message: 'You declined it' }))), alarms(play(blocked({ tool: 'Write', message: 'Blocked by a hook' })))], [1, 0, 0]);
  });
  await check('the office sleeps after three quiet minutes, not when a session ends', () => {
    const engine = play([...start, event(5, 'SessionEnd')]);
    assert.notEqual(at(engine, 100).header.mode, 'sleeping');
    assert.equal(at(engine, 190).header.mode, 'sleeping');
  });
  await check('sessions stay apart and the office never counts an agent twice', () => {
    const two = { sessionId: 's2' };
    const engine = play([...start, ...launch(2), event(3, 'SessionStart', two), ...launch(4, 'r9', 'writer', two), ...launch(5, 'r8', 'qa-tester', two), event(6, 'PostToolUse', { ...two, run: 'r9', tool: 'Write', filePath: 'b.md', ok: true })]);
    const office = at(engine, 7);
    assert.deepEqual([office.header.sessionId, office.counts.agentsActiveNow, office.counts.filesChanged, office.sessions.length], ['s1', 2, 0, 2]);
    assert.equal(at(engine, 7, 's2').counts.filesChanged, 1);
    assert.equal(at(engine, 7, 's1').agent('qa-tester').state, 'idle');
  });
  await check('nothing recorded gives null, not zero', () => {
    const empty = at(play([]), 0);
    assert.ok([...Object.values(empty.counts), empty.header.sessionStart, empty.header.runtimeSec, empty.header.lastEventAgoSec].every((value) => value === null));
  });

  await check('a request says who asks, what, and where it comes from, and goes when it is settled', () => {
    const notice = { agent: 'unknown', notification: 'permission_prompt', notice: 'Claude needs your permission' };
    const asks = [...start, ...launch(2), event(3, 'PermissionRequest', { run: 'r1', tool: 'Bash', command: 'npm run' })];
    assert.deepEqual(at(play(asks), 4).requests, []); // not yet certain that you have to do something
    const [request] = at(play([...asks, event(9, 'Notification', notice)]), 10).requests;
    assert.deepEqual([request.kind, request.agent, request.tool, request.detail, request.message], ['permission', 'writer', 'Bash', 'npm run', 'Claude needs your permission']);
    assert.deepEqual(at(play([...asks, event(9, 'Notification', notice), event(12, 'PostToolUse', { run: 'r1', tool: 'Bash', ok: true })]), 13).requests, []);
    const question = [...start, event(3, 'PermissionRequest', { tool: 'AskUserQuestion', question: 'Which drink?' }), event(9, 'Notification', notice)];
    const open = at(play(question), 10);
    assert.deepEqual(open.requests.map((item) => [item.kind, item.agent, item.detail]), [['question', 'you+claude', 'Which drink?']]);
    assert.equal(at(play([...question, event(12, 'PostToolUse', { tool: 'AskUserQuestion', ok: true })]), 13).header.mode, 'working');
    assert.deepEqual(at(play([...start, event(9, 'Notification', { agent: 'unknown', notification: 'idle_prompt', notice: 'Waiting for your input' })]), 10).requests, []);
  });
  await check('an error of Claude needs you until work goes on', () => {
    const failed = [...start, event(3, 'StopFailure', { message: 'Claude stopped: API error rate_limit' })];
    const status = at(play(failed), 4);
    assert.deepEqual([status.header.mode, status.requests.map((item) => [item.kind, item.message])], ['needs-you', [['error', 'You have reached a usage limit']]]);
    assert.deepEqual(at(play([...failed, event(5, 'UserPromptSubmit')]), 6).requests, []);
    assert.deepEqual(at(play([...failed, event(5, 'SessionEnd')]), 6).requests, []);
  });
  await check('the last five tool calls, the last task and the last test result', () => {
    const calls = [1, 2, 3, 4, 5, 6].map((n) => event(3 + n, n === 4 ? 'PostToolUseFailure' : 'PostToolUse', { run: 'r1', tool: 'Read', filePath: `f${n}.md`, ok: n !== 4 }));
    const test = event(12, 'PostToolUseFailure', { run: 'r1', tool: 'Bash', command: 'godot', ok: false, check: 'test', checkResult: 'fail' });
    const status = at(play([...start, ...launch(2), ...calls, test, event(14, 'SubagentStop', { run: 'r1' })]), 60);
    const { recentTools, lastTaskEndedAt } = status.agent('writer');
    assert.deepEqual(recentTools.map(({ tool, file, ok }) => [tool, file, ok]), [['Bash', null, false], ['Read', 'f6.md', true], ['Read', 'f5.md', true], ['Read', 'f4.md', false], ['Read', 'f3.md', true]]);
    assert.equal(lastTaskEndedAt, new Date(T0 + 14_000).toISOString());
    assert.deepEqual([status.lastCheck.kind, status.lastCheck.result, status.lastCheck.agent], ['test', 'fail', 'writer']);
    assert.equal(status.agent('producer').lastTaskEndedAt, null);
  });
  await check('people at work and events a minute by tier add up to the totals', () => {
    const status = at(play([...start, ...launch(2), ...launch(61, 'r2', 'qa-lead'), ...launch(62, 'r3', 'godot-specialist')]), 63);
    const { tiers, counts } = status;
    const sum = (key) => Object.values(tiers).reduce((total, tier) => total + tier[key], 0);
    assert.deepEqual([sum('active'), sum('total')], [counts.agentsActiveNow, status.agents.length]);
    assert.deepEqual([tiers.leads, tiers.directors], [{ active: 1, total: 8 }, { active: 0, total: 3 }]);
    assert.deepEqual(status.activity, [
      { minute: '2027-01-01T00:00:00.000Z', claude: 3, specialists: 1 }, { minute: '2027-01-01T00:01:00.000Z', claude: 2, leads: 1, engineSpecialists: 1 }]);
    assert.deepEqual(at(play(start), 1900).activity, []);
  });
  await check('a file of the game counts as changed wherever the game lies; other outside files do not', () => {
    const engine = new Engine(roster);
    engine.projectFolder = '~/Projects/my_game';
    for (const [n, filePath] of ['~/Projects/my_game/a.gd', '~/Projects/my_game2/b.gd', '~/notes.md', 'c.md'].entries()) engine.apply(event(n, 'PostToolUse', { tool: 'Write', filePath, ok: true }));
    assert.equal(at(engine, 5).counts.filesChanged, 2);
  });
  await check('a session says whether it was started in the game, here or elsewhere', () => {
    const engine = new Engine(roster);
    Object.assign(engine, { projectFolder: '~/Projects/my_game', officeFolder: '~/studio' });
    for (const [i, folder] of ['~/Projects/my_game', '~/Projects/my_game/scenes', '~/studio', '~/other', undefined].entries()) engine.apply(event(i, 'SessionStart', { sessionId: `p${i}`, folder }));
    assert.deepEqual(at(engine, 9).sessions.map((session) => session.place).reverse(), ['game', 'game', 'studio', 'other', null]);
  });

  console.log('Project board');
  const project = path.join(temp, 'project');
  const put = (file, body) => { mkdirSync(path.dirname(path.join(project, file)), { recursive: true }); writeFileSync(path.join(project, file), body); };
  await check('an empty project gives empty lists, null counts and the missing sources', async () => {
    mkdirSync(project);
    const { board, storiesDone, screenshots } = await readBoard(project);
    assert.deepEqual([board.mission, board.stories, board.evidence, storiesDone, screenshots, board.missing.length], [null, [], [], null, null, 5]);
  });
  await check('reads the files that the studio commands write', async () => {
    put('production/sprint-status.yaml', 'sprint: 2\ngoal: "Serve one customer"\nstories:\n  - id: "1-1"\n    name: "Order screen"   # note\n    status: done\n    owner: "ui-programmer"\n  - id: "1-2"\n    name: Queue\n    status: in-progress\n    owner: ""\n');
    put('docs/architecture/adr-0001-a.md', '# ADR-0001: Use scenes\n\n## Status\n\nAccepted\n\n## Date\n\n2026-12-30\n');
    put('docs/architecture/adr-0002-b.md', '# ADR-0002: Use signals\n\n## Date\n\n[Date of decision]\n');
    put('production/qa/evidence/order/01-open.png', 'PNG');
    put('production/qa/evidence/notes.txt', 'no');
    put('production/qa/smoke-2026-12-31.md', '## Smoke Check Report\n\n### Verdict: PASS WITH WARNINGS\n');
    put('reports/results.xml', '<testsuites name="x" tests="4" failures="1"><testsuite tests="4" failures="1" time="0.5"></testsuite></testsuites>');
    const { board, storiesDone, screenshots } = await readBoard(project);
    assert.deepEqual([board.mission.sprint, board.mission.goal, storiesDone, screenshots], ['Sprint 2', 'Serve one customer', 1, 1]);
    assert.deepEqual(board.stories.map((story) => [story.name, story.status, story.owner]), [['Order screen', 'done', 'ui-programmer'], ['Queue', 'in progress', null]]);
    assert.deepEqual(board.decisions.map((item) => [item.title, item.date]), [['ADR-0001: Use scenes', '2026-12-30'], ['ADR-0002: Use signals', null]]);
    assert.deepEqual(board.checks.map((item) => item.result).sort(), ['fail', 'pass']);
    assert.equal(parseResults('<testsuites tests="0"></testsuites>').total, 0);
  });

  await check("reads a game repository's own design files and guesses nothing", async () => {
    const game = path.join(temp, 'my_game');
    const write = (file, body) => { mkdirSync(path.dirname(path.join(game, file)), { recursive: true }); writeFileSync(path.join(game, file), body); };
    write('project.godot', 'config_version=5\n[application]\nconfig/name="My Game"\nconfig/features=PackedStringArray("4.4", "Forward Plus")\n');
    write('.git/HEAD', 'ref: refs/heads/main\n');
    const step = (name, status) => ({ step: name, delivers: `Part ${name}: and more`, status });
    write('docs/design/game_design.json', JSON.stringify({
      project: { name: 'My Game', document_version: '1.2' }, high_concept: { design_pillars: [{ name: 'Old' }], direction_pillars: { pillars: [{ name: 'Kind' }, { name: 'Small token: abc123' }] } },
      roadmap: { completed_foundation: ['x'], direction_1: { status: 'In development', stages: [
        { stage: 'A', name: 'First', done_when: 'All done', steps: [step('M1', 'Completed (details in review)')] },
        { stage: 'B', name: 'Second', done_when: 'It works', steps: [step('M2', 'In review'), step('M3', 'In progress'), step('M4', 'Planned (approved)'), step('M5', 'Later'), { step: 'Playtest' }] }] },
      direction_2: { status: 'Deferred' } },
    }));
    write('docs/design/DECISIONS.md', '# Log\n\n| ID | Date | Decision | Status |\n|---|---|---|---|\n| D1 | 2026-01-01 | **Use tiles.** Because. | Approved |\n| D2 | 2026-02-01 | Use signals. More text. | Provisional |\n\n## Still open\n\n| Question | Notes |\n|---|---|\n| How big? | - |\n');
    const { project: info, board, storiesDone } = await readProject(game);
    assert.deepEqual([info.name, info.version, info.branch, info.engine.name, info.engine.version, info.pillars, info.questions], ['My Game', '1.2', 'main', 'Godot', '4.4', ['Kind', 'Small [hidden]'], ['How big?']]);
    assert.deepEqual([board.mission.sprint, board.mission.goal, board.mission.stage, storiesDone], ['Stage B: Second', 'It works', 'B', 1]);
    assert.deepEqual(board.stories.map((story) => [story.name, story.status, story.owner]), [['M1 Part M1', 'done', null], ['M2 Part M2', 'review', null], ['M3 Part M3', 'in progress', null], ['M4 Part M4', 'backlog', null], ['M5 Part M5', null, null], ['Playtest', null, null]]);
    assert.deepEqual(board.decisions.map((item) => [item.title, item.date]), [['D2 Use signals', '2026-02-01'], ['D1 Use tiles', '2026-01-01']]);
    assert.deepEqual(board.risks, []);
    write('docs/design/game_design.json', '{ half');
    const broken = await readProject(game);
    assert.deepEqual([broken.board.stories, broken.board.mission, broken.storiesDone, broken.project.pillars], [[], null, null, []]); // nothing from before
  });
  await check('finds the game beside this repository, and never takes another folder than the chosen one', async () => {
    const office = path.join(temp, 'repos/studio/studio-office');
    mkdirSync(office, { recursive: true });
    mkdirSync(path.join(temp, 'repos/my_game'));
    writeFileSync(path.join(office, 'project.json'), '{ "folder": "my_game" }');
    assert.match((await findProject(office, {}, temp)).root, /my_game$/);
    writeFileSync(path.join(office, 'project.local.json'), JSON.stringify({ path: path.join(temp, 'gone') }));
    assert.equal((await findProject(office, {}, temp)).root, null);
    assert.equal((await findProject(office, { STUDIO_OFFICE_PROJECT: project }, temp)).root, project);
  });
  await check('the newest picture passes only if its evidence document says so for every criterion', async () => {
    const result = async (...words) => {
      put('production/qa/evidence/order/order.md', `| # | Criterion | Result | Notes |\n|---|---|---|---|\n${words.map((word, n) => `| AC-${n + 1} | It works | ${word} | |\n`).join('')}| 1 | \`01-open.png\` | Screen | AC-1 |\n`);
      return (await readBoard(project)).board.evidence[0].result;
    };
    assert.deepEqual([await result('PASS', 'PASS'), await result('PASS', 'FAIL'), await result('PASS', 'PASS / FAIL')], ['pass', 'fail', null]);
    rmSync(path.join(project, 'production/qa/evidence/order/order.md'));
  });

  console.log('Server');
  const data = path.join(temp, 'data');
  mkdirSync(data);
  const fresh = (seconds, hook, fields) => JSON.stringify({ ...event(0, hook, fields), ts: new Date(Date.now() - 5000 + seconds * 1000).toISOString() });
  writeFileSync(path.join(data, 'events.jsonl'), `${fresh(0, 'SessionStart')}\nbroken {\n${fresh(1, 'SubagentStart', { run: 'r1' })}\n`);
  const boot = async () => {
    server = spawn(process.execPath, [path.join(OFFICE, 'server.js')], { env: { ...process.env, PORT, STUDIO_OFFICE_DATA: data, STUDIO_OFFICE_PROJECT: project }, stdio: ['ignore', 'pipe', 'inherit'] });
    await new Promise((resolve) => { server.stdout.once('data', resolve); });
  };
  const halt = () => new Promise((resolve) => { server.once('exit', resolve); server.kill('SIGINT'); });
  const get = (url, headers = {}) => new Promise((resolve, reject) => { // raw path: fetch() would tidy up `..`
    request({ host: '127.0.0.1', port: PORT, path: url, headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; }).on('end', () => resolve({ status: res.statusCode, body, type: res.headers['content-type'] }));
    }).on('error', reject).end();
  });
  const logged = () => readdirSync(path.join(data, 'sessions')).map((file) => readFileSync(path.join(data, 'sessions', file), 'utf8')).join('').trim().split('\n').length;
  await boot();
  await check('/status.json matches what was recorded', async () => {
    const { status, body } = await get('/status.json');
    const office = JSON.parse(body);
    assert.deepEqual([status, office.agents.length, office.agents.find((agent) => agent.id === 'writer').state, office.counts.screenshots], [200, roster.length, 'working', 1]);
    assert.equal((await get('/status.json?session=nobody')).status, 404);
  });
  await check('/evidence serves pictures of its folder and nothing else', async () => {
    writeFileSync(path.join(temp, 'outside.png'), 'PRIVATE');
    symlinkSync(path.join(temp, 'outside.png'), path.join(project, 'production/qa/evidence/link.png'));
    const good = await get('/evidence/order/01-open.png');
    assert.deepEqual([good.status, good.type, good.body], [200, 'image/png', 'PNG']);
    for (const url of ['/evidence/../../../reports/results.xml', '/evidence/..%2f..%2f..%2freports%2fresults.xml', '/evidence/%2e%2e/%2e%2e/%2e%2e/%2e%2e/outside.png',
      '/evidence/link.png', '/evidence/notes.txt', '/evidence/', '/evidence/nope.png', `/evidence/${encodeURIComponent(path.join(temp, 'outside.png'))}`, '/evidence/..%5c..%5coutside.png', '/data/events.jsonl', '/..%2fdata%2fevents.jsonl']) {
      const { status, body } = await get(url);
      assert.ok(status === 404 && !body.includes('PRIVATE'), `${url} gave ${status}`);
    }
  });
  await check('another website cannot read the activity', async () => {
    for (const url of ['/status.json', '/events', '/evidence/order/01-open.png']) assert.equal((await get(url, { host: 'evil.example' })).status, 403);
  });
  await check('/events sends the status at once, then one message for a real change and none for the clock', async () => {
    let text = '';
    const stream = request({ host: '127.0.0.1', port: PORT, path: '/events' }, (res) => res.on('data', (chunk) => { text += chunk; }));
    stream.on('error', () => {});
    stream.end();
    const messages = () => text.split('event: status').length - 1;
    await new Promise((resolve) => { setTimeout(resolve, 1600); });
    assert.equal(messages(), 1);
    appendFileSync(path.join(data, 'events.jsonl'), `${fresh(6, 'SubagentStop', { run: 'r1' })}\n`);
    await new Promise((resolve) => { setTimeout(resolve, 2600); });
    stream.destroy();
    assert.equal(messages(), 2);
    assert.match(text, /"state":"done"/);
    assert.ok(!text.includes('PRIVATE'));
  });
  await check('a new picture is reported once; old, renamed and unfinished ones are not', async () => {
    const shots = async () => JSON.parse((await get('/status.json')).body).events.filter((item) => item.hook === 'office:screenshot');
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('rest')]);
    const evidence = path.join(project, 'production/qa/evidence');
    assert.deepEqual(await shots(), []); // 01-open.png was there when the server started
    renameSync(path.join(evidence, 'order/01-open.png'), path.join(evidence, 'order/01-renamed.png'));
    put('production/qa/evidence/not-a-picture.png', 'just text');
    writeFileSync(path.join(evidence, 'new.png'), png);
    await wait(4000);
    const found = await shots();
    assert.deepEqual(found.map((item) => [item.filePath, item.agent, item.attributed]), [['production/qa/evidence/new.png', 'unknown', false]]);
    assert.equal((await get(found[0].url)).status, 200);
    renameSync(path.join(evidence, 'order/01-renamed.png'), path.join(evidence, 'order/01-open.png'));
    await halt();
    await boot();
    await wait(2500);
    assert.deepEqual(await shots(), []); // after a restart it is history
  });
  await check('the office shows the words while the question is open, then removes them; older logs are cleaned', async () => {
    const asked = { ...event(0, 'PermissionRequest', { tool: 'AskUserQuestion', sessionId: 's9' }), ts: new Date().toISOString() };
    const noticed = { ...event(0, 'Notification', { agent: 'unknown', notification: 'permission_prompt', sessionId: 's9' }), ts: new Date().toISOString() };
    keepWords(data, { session: 's9', run: null, event: asked.id, question: 'Which drink?' });
    keepWords(data, { session: 's9', run: null, event: noticed.id, notice: 'Claude asks' });
    const old = { ...event(0, 'Notification', { agent: 'unknown', notification: 'idle_prompt', sessionId: 's8', notice: 'OLDWORDS' }), ts: new Date(Date.now() + 5).toISOString() };
    appendFileSync(path.join(data, 'events.jsonl'), [asked, noticed, old].map((item) => `${JSON.stringify(item)}\n`).join(''));
    const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
    await wait(1700);
    const open = async () => JSON.parse((await get('/status.json')).body).requests.filter((item) => item.sessionId === 's9').map((item) => [item.detail, item.message]);
    assert.deepEqual([await open(), readdirSync(path.join(data, 'asks')).length], [[['Which drink?', 'Claude asks']], 2]);
    await halt();
    await boot();
    assert.deepEqual(await open(), [['Which drink?', 'Claude asks']]); // a restart does not lose an open question
    appendFileSync(path.join(data, 'events.jsonl'), `${JSON.stringify({ ...event(0, 'PostToolUse', { tool: 'AskUserQuestion', ok: true, sessionId: 's9' }), ts: new Date().toISOString() })}\n`);
    await wait(1700);
    assert.deepEqual([await open(), readdirSync(path.join(data, 'asks')).length], [[], 0]);
    const files = ['events.jsonl', 'team-status.json', ...readdirSync(path.join(data, 'sessions')).map((file) => `sessions/${file}`)];
    for (const file of files) assert.ok(!/OLDWORDS|Which drink|Claude asks/.test(readFileSync(path.join(data, file), 'utf8')), file);
  });
  await check('a restart keeps the history and repeats nothing', async () => {
    const before = JSON.parse((await get('/status.json')).body);
    const lines = logged();
    await halt();
    rmSync(path.join(data, 'events.jsonl')); // the session log alone must be enough
    await boot();
    const after = JSON.parse((await get('/status.json')).body);
    assert.deepEqual([after.counts, after.events, logged()], [before.counts, before.events, lines]);
  });
  await halt();
  console.log(`OK: ${passed} checks passed`);
} finally {
  if (server && server.exitCode === null) server.kill();
  rmSync(temp, { recursive: true, force: true });
}
