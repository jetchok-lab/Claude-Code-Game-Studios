// Checks the recorder, the status engine, the board reader and the server's new endpoints.
// Works in a temporary folder with made-up events and never touches data/.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync, appendFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandSummary, safePath, safeText } from '../hooks/sanitise.js';
import { Engine } from '../status/engine.js';
import { parseResults, readBoard } from '../status/board.js';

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
      { hook_event_name: 'Notification', notification_type: 'permission_prompt', message: secret },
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
