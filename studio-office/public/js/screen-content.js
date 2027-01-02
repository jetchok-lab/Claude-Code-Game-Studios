// What every screen says, worked out from one status. Pure: no canvas, no clock, no Three.js, so
// Node can test it. A missing value is a dash; nothing here estimates or fills in.
export const NONE = '—';
export const MAX_LINES = 6;
export const TIER_COLORS = { directors: '#C98500', leads: '#3987E5', specialists: '#199E70', engineSpecialists: '#9085E9', claude: '#8A94A6', other: '#566074' };
export const TIER_NAMES = { directors: 'Directors', leads: 'Leads', specialists: 'Specialists', engineSpecialists: 'Engine', claude: 'Claude', other: 'Other' };
export const STORY_COLORS = { backlog: '#c3ccd9', 'in progress': '#63c8ff', review: '#ffc665', done: '#6fe3a4', blocked: '#ff7a86' };
export const COLUMNS = [['backlog', 'Backlog'], ['in progress', 'In progress'], ['review', 'Review'], ['done', 'Done']];
const TOOL_ENDED = { true: 'ok', false: 'failed' };
const BUSY = new Set(['working', 'waiting']);

export const clock = (time, seconds = true) => (time ? new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', ...(seconds && { second: '2-digit' }) }) : NONE);
const fileName = (file) => file?.split('/').pop() ?? null;
const line = (text, more = {}) => ({ text: text || NONE, ...more });
const quiet = (text) => line(text, { tone: 'quiet' });

/** "4 min", "3 h 5 min", "2 days": coarse, so that a resting screen is repainted rarely. */
export function span(ms) {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} h${hours < 10 && minutes % 60 ? ` ${minutes % 60} min` : ''}` : `${Math.floor(hours / 24)} days`;
}
export const resting = (entry, now) => ({
  kind: 'rest', text: entry?.lastTaskEndedAt ? `Last task ended ${span(now - Date.parse(entry.lastTaskEndedAt))} ago` : 'Last task: —',
});

/** Cards of the current stage first, then the order of the source. */
const byStage = (stories, stage) => [...stories].sort((a, b) => (stage !== null && b.stage === stage) - (stage !== null && a.stage === stage));

/** The four columns. Stories without a verified status are in none of them, only counted. */
export function sprintColumns({ mission, stories }) {
  const stage = mission?.stage ?? null;
  return {
    columns: COLUMNS.map(([status, name]) => ({
      status, name, count: stories.length ? stories.filter((story) => story.status === status).length : null,
      cards: byStage(stories.filter((story) => story.status === status), stage).map((story) => ({ name: story.name, current: stage !== null && story.stage === stage })),
    })),
    others: stories.filter((story) => !COLUMNS.some(([status]) => status === story.status)).length,
  };
}

const taskOf = (entry) => entry.message ?? NONE;
const toolLine = (item) => line([item.tool, fileName(item.file) ?? item.command].filter(Boolean).join(' '), { left: clock(item.time), mark: TOOL_ENDED[item.ok] ?? null });
const working = (entry) => ({
  kind: 'panel', title: taskOf(entry), live: entry.state,
  lines: [line(`File: ${fileName(entry.currentFile) ?? NONE}`), ...entry.recentTools.slice(0, 5).map(toolLine), ...(entry.recentTools.length ? [] : [quiet('No finished tool call yet')])],
});

function creativeDirector({ project, board: { mission } }) {
  const stage = mission?.stage ?? null;
  return [
    { kind: 'panel', title: project.name ?? NONE, big: true, lines: [
      line(mission?.sprint ?? 'Sprint: —', { tone: 'accent' }),
      quiet(stage === null ? 'Sprint goal' : 'Goal of the current stage'),
      line(mission?.goal, { rows: 4 }),
    ] },
    { kind: 'panel', title: 'Vision pillars', lines: project.pillars.length ? project.pillars.slice(0, MAX_LINES).map((text) => line(text, { bullet: true })) : [line(NONE)] },
  ];
}

function technicalDirector({ project, board }) {
  const decisions = board.decisions.slice(0, 3).flatMap((item) => [line(item.title), quiet([item.date ?? NONE, item.status].filter(Boolean).join('  ·  '))]);
  const questions = project.questions;
  const risks = board.risks.slice(0, 3).map((risk) => line(risk.title, { bullet: true }));
  const open = questions === null ? [line('Open questions: —')] : [line(`Open questions: ${questions.length}`, { tone: 'accent' }), ...questions.map((text) => line(text, { bullet: true }))];
  return [
    { kind: 'panel', title: 'Latest decisions', lines: decisions.length ? decisions : [line(NONE)] },
    { kind: 'panel', title: 'Technical risks', lines: [...(risks.length ? risks : [line('Tracked risks: —')]), ...open].slice(0, MAX_LINES) },
  ];
}

function producer({ board }) {
  const { columns, others } = sprintColumns(board);
  const title = board.mission?.sprint ?? 'Sprint: —';
  return [
    { kind: 'columns', title, columns: columns.slice(0, 2), note: null },
    { kind: 'columns', title, columns: columns.slice(2), note: others ? `${others} unclassified` : null },
  ];
}

/** `pod` lists the agents of the department, the lead first. */
function lead(status, department, pod, byId) {
  const names = new Map(pod.flatMap((agent) => [[agent.id, agent], [agent.displayName.toLowerCase(), agent]]));
  const own = status.board.stories.filter((story) => story.department?.toLowerCase() === department.id || story.department?.toLowerCase() === department.name.toLowerCase() || names.has(story.owner?.toLowerCase()));
  const open = [...own].sort((a, b) => (a.status === 'done') - (b.status === 'done'));
  const stories = open.slice(0, 3).flatMap((story) => [
    line(story.name, { dot: STORY_COLORS[story.status] ?? '#d9c8ff' }),
    quiet(`${story.status ?? 'unclassified'}  ·  ${names.get(story.owner?.toLowerCase())?.displayName ?? story.owner ?? `owner ${NONE}`}`),
  ]);
  const busy = pod.filter((agent) => BUSY.has(byId.get(agent.id)?.state));
  const shown = busy.length > MAX_LINES ? busy.slice(0, MAX_LINES - 1) : busy;
  const people = shown.map((agent) => line(`${agent.displayName}: ${taskOf(byId.get(agent.id))}`, { dot: byId.get(agent.id).state === 'waiting' ? '#FFB347' : '#35E08B' }));
  if (shown.length < busy.length) people.push(quiet(`and ${busy.length - shown.length} more`));
  return [
    { kind: 'panel', title: `${department.name} stories${own.length > 3 ? ` (${own.length})` : ''}`, lines: stories.length ? stories : [line(NONE), quiet(status.board.stories.length ? 'No story names this department' : 'No stories found')] },
    { kind: 'panel', title: 'Working now', lines: people.length ? people : [quiet('Nobody in this pod')] },
  ];
}

const RESULT = { pass: 'passed', fail: 'failed' };
function engineSpecialist(status, agent, entry) {
  const { engine } = status.project;
  const { lastCheck } = status;
  const name = engine ? [engine.name, engine.version].filter(Boolean).join(' ') : null;
  const facts = [
    line(`Project engine: ${name ?? NONE}${engine && !engine.version ? ' (version —)' : ''}`, { tone: 'accent' }),
    lastCheck
      ? line(`Last ${lastCheck.kind}: ${RESULT[lastCheck.result] ?? `result ${NONE}`}`, { mark: { pass: 'ok', fail: 'failed' }[lastCheck.result] ?? null })
      : line('Last build or test: —'),
    ...(lastCheck ? [quiet([clock(lastCheck.time), lastCheck.command].filter(Boolean).join('  ·  '))] : []),
  ];
  if (BUSY.has(entry.state)) return { kind: 'panel', title: taskOf(entry), live: entry.state, lines: [...facts, line(`File: ${fileName(entry.currentFile) ?? NONE}`), ...entry.recentTools.slice(0, MAX_LINES - 1 - facts.length).map(toolLine)] };
  return { kind: 'panel', title: agent.displayName, lines: facts, rest: true };
}

function qaTester(status, entry) {
  const [newest] = status.board.evidence;
  const live = BUSY.has(entry.state) ? { title: taskOf(entry), live: entry.state } : {};
  if (newest) return { kind: 'picture', url: newest.url, time: newest.time, file: fileName(newest.file), result: newest.result ?? null, ...live };
  return live.title ? working(entry) : { kind: 'panel', title: 'Newest evidence', lines: [line(NONE), quiet('No screenshot in the project yet')], rest: true };
}

/** What waits for you, in words. Also used by the panel on the page. */
export const REQUEST_NAMES = { permission: 'Permission request', question: 'Question', error: 'Error' };
export function requestText(request) {
  if (request.kind === 'error') return request.message ?? NONE;
  if (request.kind === 'question') return request.detail ?? request.message ?? NONE;
  return request.tool ? `Wants to use ${[request.tool, request.detail].filter(Boolean).join(': ')}` : request.message ?? NONE;
}

/** Map of desk id -> one content for each monitor. `roster` is the list of agents, `departments` has id, name and lead. */
export function monitorContents(status, roster, departments, now) {
  const byId = new Map(status.agents.map((entry) => [entry.id, entry]));
  const contents = new Map();
  for (const agent of roster) {
    const entry = byId.get(agent.id);
    const department = departments.find((item) => item.lead === agent.id);
    let screens;
    if (agent.id === 'creative-director') screens = creativeDirector(status);
    else if (agent.id === 'technical-director') screens = technicalDirector(status);
    else if (agent.id === 'producer') screens = producer(status);
    else if (department) screens = lead(status, department, [agent, ...roster.filter((other) => other.department === agent.department && other !== agent)], byId);
    else if (agent.tier === 'engine') screens = [engineSpecialist(status, agent, entry)];
    else if (agent.id === 'qa-tester') screens = [qaTester(status, entry)];
    else screens = [BUSY.has(entry.state) ? working(entry) : resting(entry, now)];
    // Facts of an engine specialist and the tester stay up; below them, the time since the last task.
    for (const screen of screens) if (screen.rest) screen.foot = resting(entry, now).text;
    contents.set(agent.deskId, screens);
  }
  contents.set('owner', [{ kind: 'panel', title: 'Needs you', lines: status.requests.length ? status.requests.slice(0, 3).flatMap((request) => [line(REQUEST_NAMES[request.kind], { tone: 'accent' }), line(requestText(request))]) : [quiet('Nothing waits for you')] }]);
  return contents;
}

/** Thirty minutes up to now, oldest first, each with its events by tier. */
export function activityBins(activity, now) {
  const last = Math.floor(now / 60_000);
  const known = new Map((activity ?? []).map((bin) => [Date.parse(bin.minute) / 60_000, bin]));
  return Array.from({ length: 30 }, (_, i) => {
    const bin = known.get(last - 29 + i) ?? {};
    return Object.keys(TIER_COLORS).map((tier) => bin[tier] ?? 0);
  });
}

export function runtime(header, now) {
  const open = header.sessionState === 'open' && header.sessionStart;
  return open ? (now - Date.parse(header.sessionStart)) / 1000 : header.runtimeSec;
}

/** The wall screens by surface name. */
export function roomContents(status, roster, now) {
  const { header, counts, board, project } = status;
  const seconds = runtime(header, now);
  const value = (key) => (counts[key] ?? NONE).toString();
  const busy = status.agents.filter((entry) => BUSY.has(entry.state));
  const names = new Map(roster.map((agent) => [agent.id, agent.displayName]));
  const { columns, others } = sprintColumns(board);
  return {
    'lounge-tv': {
      kind: 'stats',
      tiles: [
        ['Runtime', seconds === null || seconds === undefined ? NONE : span(seconds * 1000).replace('less than a minute', '< 1 min')],
        ['Agents active now', counts.agentsActiveNow === null ? NONE : `${counts.agentsActiveNow} / ${status.agents.length}`],
        ['Handoffs', value('handoffs')], ['Rejects', value('rejects')], ['Blocked commands', value('blockedCommands')],
        ['Files changed', value('filesChanged')], ['Stories done', value('storiesDone')], ['Screenshots', value('screenshots')],
      ],
      bins: activityBins(status.activity, now), until: clock(now, false),
    },
    'war-display-1': { kind: 'panel', title: project.name ?? NONE, lines: [
      line(board.mission?.sprint ?? 'Sprint: —', { tone: 'accent' }),
      ...columns.map(({ status: key, name, count }) => line(`${name}: ${count ?? NONE}`, { dot: STORY_COLORS[key] })),
      line(`Unclassified: ${board.stories.length ? others : NONE}`, { dot: '#d9c8ff' }),
    ] },
    'war-display-2': { kind: 'panel', title: `Working now: ${counts.agentsActiveNow ?? NONE}`, lines: busy.length ? busy.slice(0, MAX_LINES).map((entry) => line(`${names.get(entry.id)}: ${taskOf(entry)}`, { dot: entry.state === 'waiting' ? '#FFB347' : '#35E08B' })) : [quiet('Nobody')] },
    'corridor-monitor': { kind: 'panel', title: 'Studio', lines: [
      line(`${{ working: 'Working', sleeping: 'Sleeping', 'needs-you': 'Needs you' }[header.mode]}${header.mode === 'working' && header.sessionState === 'ended' ? ' (session ended)' : ''}`, { tone: 'accent' }),
      line(`Agents active: ${counts.agentsActiveNow ?? NONE} of ${status.agents.length}`),
      line(`Handoffs: ${value('handoffs')}`), line(`Files changed: ${value('filesChanged')}`), line(`Last event: ${clock(header.lastEventAt)}`),
    ] },
  };
}
