// Turns recorded events into the state of the office. Pure: no files, no clock, no server.
// apply(event) for every event, then snapshot(now) for the answer at that moment.
// The rules are written down in OFFICE-SPEC.md under "Live status"; keep the two together.

export const RULES = {
  doneSeconds: 20, // a finished agent shows `done` this long
  handoffSeconds: 12, // a manager shows `handoff` this long
  sleepAfterSeconds: 180, // no event in any session: the office sleeps
  staleAfterSeconds: 1800, // a session this quiet, without an end event, counts as lost
  rateWindowMinutes: 30,
  recentTools: 5,
  requests: 10,
  feed: 50,
  files: 50,
  sessions: 20,
};
export const MAIN = 'you+claude';
const WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const LAUNCHERS = new Set(['Agent', 'Task']);
const SHELLS = new Set(['Bash', 'PowerShell']);
const isTeam = (command) => /^\/team-/.test(command ?? '');
const iso = (ms) => (ms === null || ms === undefined ? null : new Date(ms).toISOString());
const clip = (text, max = 120) => (text && text.length > max ? `${text.slice(0, max - 1)}…` : text || null);
const isHere = (file) => Boolean(file) && !/^(~|\/|[A-Za-z]:|\.\.)/.test(file);
const TIERS = { 1: 'directors', 2: 'leads', 3: 'specialists', engine: 'engineSpecialists' };
const ERRORS = {
  rate_limit: 'You have reached a usage limit', overloaded: 'Claude is overloaded', authentication_failed: 'You need to sign in again',
  billing_error: 'There is a billing problem', server_error: 'The Claude service had an error',
};

export class Engine {
  /** `roster` is the `agents` list of org.json. */
  constructor(roster) {
    this.roster = roster;
    this.byId = new Map(roster.map((agent) => [agent.id, agent]));
    this.sessions = new Map();
    this.seen = new Set();
    this.feed = [];
    this.times = []; // { at, tier } of each event, for the event rate and the chart
    this.officeFolder = null; // how the hooks write this repository's own folder
    this.projectFolder = null; // how the hooks write the folder of the game
    this.lastCheck = null; // the newest test or build command
    this.total = 0;
    this.selected = null;
  }

  session(id) {
    if (!this.sessions.has(id)) {
      this.sessions.set(id, {
        id, startedAt: null, endedAt: null, lastAt: null, busy: false, command: null, folder: null, prompts: 0, team: null,
        runs: new Map(), launches: [], asks: [], handing: new Map(), files: new Set(), blocked: new Set(),
        counts: { handoffs: 0, rejects: 0 }, error: null,
      });
    }
    return this.sessions.get(id);
  }

  /** Returns false for a duplicate or an event without a usable time or session. */
  apply(event, now = Infinity) {
    if (!event?.id || !event.sessionId || this.seen.has(event.id)) return false;
    const at = Date.parse(event.ts);
    if (!Number.isFinite(at) || at > now + 60_000) return false;
    this.seen.add(event.id);
    this.total += 1;
    this.times.push({ at, tier: event.attributed ? (event.agent === MAIN ? 'claude' : TIERS[this.byId.get(event.agent)?.tier] ?? 'other') : 'other' });
    const session = this.session(event.sessionId);
    session.lastAt = Math.max(session.lastAt ?? 0, at);
    if (session.endedAt !== null && event.hook !== 'SessionEnd' && (event.hook === 'SessionStart' || at > session.endedAt + 2000)) session.endedAt = null; // resumed
    this.choose(at);
    if (['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'Stop'].includes(event.hook)) session.error = null; // it goes on
    if (event.check) this.lastCheck = { kind: event.check, result: event.checkResult ?? null, command: event.command, agent: event.agent, time: iso(at), sessionId: session.id };
    const run = this.runOf(session, event, at);
    const state = this[`on${event.hook}`]?.(session, event, at, run);
    this.record(event, at, state ?? (run && !run.closedAt ? this.stateOf(run, at) : run ? 'idle' : session.busy ? 'working' : 'idle'), event.message ?? describe(event));
    return true;
  }

  // ---- Who ------------------------------------------------------------------------------
  /** The subagent run an event belongs to. null means the main session. */
  runOf(session, event, at) {
    // `claude --agent x`: the main session itself works as that agent.
    const key = event.run ?? (event.attributed && event.agent !== MAIN ? 'main' : null);
    if (key === null || event.hook === 'SubagentStart' || event.hook === 'SessionStart' || event.hook === 'SessionEnd') return null;
    const known = session.runs.get(key);
    if (known && (key !== 'main' || known.closedAt === null)) return known;
    if (['SubagentStop', 'Stop', 'StopFailure', 'Interrupt'].includes(event.hook)) return null; // never saw it start
    return this.open(session, key, event.agent, at, event.id);
  }

  open(session, key, agent, at, eventId) {
    const before = session.runs.get(key);
    const run = {
      key, agent, sessionId: session.id, startedAt: at, closedAt: null, outcome: null, message: before?.message ?? null, launch: null,
      waitingAt: null, background: false, currentFile: null, lastTool: before?.lastTool ?? null, tools: before?.tools ?? 0, files: before?.files ?? new Map(), blockedLast: null,
      edited: before?.edited ?? new Set(), actions: before?.actions ?? [], team: session.team, eventId, // the event behind the current state
    };
    session.runs.set(key, run);
    return run;
  }

  close(run, at, outcome, eventId) {
    Object.assign(run, { closedAt: at, outcome, eventId, waitingAt: null, currentFile: null });
  }

  // ---- What each event means --------------------------------------------------------------
  onSessionStart(session, event, at) {
    // Compacting a long conversation also sends SessionStart. That is not a new start.
    if (session.startedAt === null || event.source === 'resume') session.startedAt = at;
    session.folder = event.folder ?? session.folder;
    session.busy = false;
    return 'idle';
  }

  onSessionEnd(session, event, at) {
    session.endedAt = at;
    session.busy = false;
    session.asks = [];
    for (const run of session.runs.values()) if (run.closedAt === null) this.close(run, at, 'cut', event.id);
    return 'idle';
  }

  onUserPromptSubmit(session, event, at, run) {
    if (event.source !== 'agent') {
      session.prompts += 1;
      if (session.prompts === 1) session.command = event.command; // how this session began
      session.team = isTeam(event.command) ? event.command : null; // a team command lasts until the next prompt
    }
    // A background agent that fails sends no SubagentStop. Claude only hears about it.
    const failed = event.status === 'failed' ? session.runs.get(event.reportedRun) : null;
    if (failed && failed.closedAt === null) this.reject(session, failed, event, at, 'The task stopped with an error');
    session.busy = true;
    this.answer(session, null, event.id);
    return run ? undefined : 'working';
  }

  onPreToolUse(session, event, at, run) {
    if (LAUNCHERS.has(event.tool) && event.target) {
      const launch = { id: event.toolUseId, target: event.target, task: event.task, at, run: null };
      session.launches.push(launch);
      // The two hooks race, so the agent's start can be recorded a moment before its launch.
      const just = [...session.runs.values()].filter((other) => other.agent === launch.target && !other.launch && at - other.startedAt < 1000);
      if (just.length === 1) this.attach(just[0], launch);
    }
    if (!run && event.tool === 'Skill' && isTeam(event.command)) session.team = event.command; // Claude started the team itself
    // A new call from somebody who was waiting means the question is settled.
    this.answer(session, run?.key ?? null, event.id, at - 2000);
    if (!run) { session.busy = true; return 'working'; }
    if (run.closedAt !== null) return 'idle'; // arrived after the stop
    run.lastTool = event.tool;
    if (event.filePath) run.currentFile = event.filePath;
    return undefined;
  }

  onPostToolUse(session, event, at, run) {
    this.finishTool(session, event, run);
    this.act(run, event, at, true);
    if (run && event.filePath) run.files.set(event.filePath, at);
    if (run && event.filePath && WRITERS.has(event.tool)) run.edited.add(event.filePath);
    if (WRITERS.has(event.tool) && this.isProjectFile(event.filePath)) session.files.add(event.filePath);
    if (event.startedRun) this.link(session, event);
    return undefined;
  }

  onPostToolUseFailure(session, event, at, run) {
    this.finishTool(session, event, run);
    this.act(run, event, at, false);
    if (!LAUNCHERS.has(event.tool)) return undefined; // agents recover from most tool errors
    // The launch itself failed, so that agent's task did not go ahead. Claude Code sends no SubagentStop for it.
    const open = [...session.runs.values()].filter((other) => other.closedAt === null && other.agent === event.target);
    const victim = open.find((other) => other.launch === event.toolUseId) ?? (open.length === 1 && !open[0].launch ? open[0] : null);
    if (!victim) return undefined;
    if (event.interrupted) this.close(victim, at, 'cut', event.id);
    else this.reject(session, victim, event, at, 'The task stopped with an error');
    return undefined;
  }

  onToolBlocked(session, event, at, run) {
    if (event.toolUseId && session.blocked.has(event.toolUseId)) return undefined; // reported twice
    session.blocked.add(event.toolUseId ?? event.id);
    this.answer(session, run?.key ?? null, event.id);
    this.act(run, event, at, false);
    if (run) run.blockedLast = [event.message ?? 'Blocked', event.command ?? event.tool].filter(Boolean).join(': ');
    // A hook, a rule or auto mode refused a shell command. Saying no yourself is not an alarm.
    event.danger = SHELLS.has(event.tool) && event.message !== 'You declined it';
    return undefined;
  }

  onPermissionRequest(session, event, at, run) {
    session.asks.push({
      id: event.id, key: run?.key ?? null, agent: event.agent, tool: event.tool, at, noticed: false, notice: null,
      kind: ['AskUserQuestion', 'ExitPlanMode'].includes(event.tool) ? 'question' : 'permission',
      detail: event.question ?? event.filePath ?? event.command ?? null,
    });
    return undefined;
  }

  onNotification(session, event, at) {
    const isQuestion = event.notification === 'elicitation_dialog'; // a connected tool asks you for something
    if (event.notification !== 'permission_prompt' && !isQuestion) return 'idle'; // other notifications ask for nothing
    const kind = isQuestion ? 'question' : 'permission';
    const asks = session.asks;
    const people = new Set(asks.map((ask) => ask.key));
    const open = [...session.runs.values()].filter((run) => run.closedAt === null && run.key !== 'main');
    let key;
    if (people.size === 1) key = asks[0].key; // one unanswered request
    else if (!people.size && !open.length) key = null; // nobody but the main session
    if (key === undefined) {
      asks.push({ id: event.id, key: undefined, agent: 'unknown', tool: null, at, noticed: true, notice: null, kind, detail: null });
      for (const ask of asks) if (!ask.notice) Object.assign(ask, { notice: event.notice ?? null, noticeId: event.id });
    } else {
      if (!asks.length) asks.push({ id: event.id, key, agent: MAIN, tool: null, at, noticed: true, notice: null, kind, detail: null });
      for (const ask of asks) Object.assign(ask, { noticed: true }, !ask.notice && { notice: event.notice ?? null, noticeId: event.id });
      const run = session.runs.get(key);
      if (run && run.closedAt === null && run.waitingAt === null) Object.assign(run, { waitingAt: at, eventId: event.id });
      event = Object.assign(event, { agent: run?.agent ?? MAIN });
    }
    event.message = asks.every((ask) => ask.kind === 'question') ? 'Waiting for your answer' : 'Waiting for your permission';
    return 'waiting';
  }

  onSubagentStart(session, event, at) {
    if (!event.run) return undefined;
    const run = this.open(session, event.run, event.agent, at, event.id);
    // The start event does not say which task it is. That is certain only if one launch of this type is open.
    const named = session.launches.find((launch) => launch.run === event.run); // its result came first
    const open = named ? [named] : session.launches.filter((launch) => !launch.run && launch.target === event.agent);
    if (open.length === 1) this.attach(run, open[0]);
    this.handoff(session, run, at, 'out');
    return 'working';
  }

  onSubagentStop(session, event, at, run) {
    if (!run || run.closedAt !== null) return 'idle';
    const refused = session.asks.some((ask) => ask.key === run.key); // it asked, and stopped without going on
    this.answer(session, run.key, event.id);
    if (refused) this.reject(session, run, event, at, 'Stopped without your permission');
    else if (run.blockedLast) this.reject(session, run, event, at, run.blockedLast);
    else this.close(run, at, 'done', event.id);
    this.handoff(session, run, at, 'back');
    return run.outcome;
  }

  onStop(session, event, at, run) {
    session.busy = false;
    this.answer(session, null, event.id);
    if (run) this.close(run, at, 'cut', event.id); // finished responding is not the same as finished the task
    if (Array.isArray(event.openRuns)) {
      for (const other of session.runs.values()) if (other.closedAt === null && !event.openRuns.includes(other.key)) this.close(other, at, 'cut', event.id);
    }
    return 'idle';
  }

  /** You pressed Esc, or the API failed. The turn ends with every agent that it was waiting for. */
  onInterrupt(session, event, at) {
    session.busy = false;
    this.answer(session, null, event.id);
    for (const run of session.runs.values()) {
      if (run.closedAt !== null || run.background) continue;
      this.close(run, at, 'cut', event.id);
      this.answer(session, run.key, event.id);
    }
    return 'idle';
  }

  onStopFailure(session, event, at, run) {
    const code = /API error (\w+)/.exec(event.message ?? '')?.[1];
    if (!run) session.error = { id: event.id, at, message: ERRORS[code] ?? `Claude stopped with an error${code ? ` (${code})` : ''}` };
    return this.onInterrupt(session, event, at);
  }

  // ---- Helpers ------------------------------------------------------------------------------
  /** A file of this repository or of the game. */
  isProjectFile(file) { return isHere(file) || Boolean(file && this.projectFolder && file.startsWith(`${this.projectFolder}/`)); }

  /** Remembers a finished tool call for the person's screen. */
  act(run, event, at, ok) {
    if (!run) return;
    run.actions.push({ tool: event.tool, file: event.filePath, command: event.command, time: iso(at), ok });
    if (run.actions.length > RULES.recentTools) run.actions.shift();
  }

  finishTool(session, event, run) {
    const key = run?.key ?? null;
    session.asks = session.asks.filter((ask) => !(ask.key === key && (ask.tool === event.tool || ask.noticed)));
    if (!run) return;
    run.tools += 1;
    if (run.waitingAt !== null) Object.assign(run, { waitingAt: null, eventId: event.id });
    if (event.ok) run.blockedLast = null;
  }

  /** Forgets the permission questions of one agent (null: the main session), if asked before `until`. */
  answer(session, key, eventId, until = Infinity) {
    session.asks = session.asks.filter((ask) => !((ask.key === key || ask.key === undefined) && ask.at <= until));
    const run = session.runs.get(key);
    if (run && run.waitingAt !== null && !session.asks.some((ask) => ask.key === key)) Object.assign(run, { waitingAt: null, eventId });
  }

  attach(run, launch) {
    launch.run = run.key;
    run.launch = launch.id;
    run.background ||= launch.background === true;
    if (run.outcome !== 'rejected') run.message = clip(launch.task, 100); // the reason stays
  }

  /** The launch result names the run it started, which settles any doubt. */
  link(session, event) {
    const launch = session.launches.find((item) => item.id === event.toolUseId);
    const run = session.runs.get(event.startedRun);
    if (!launch) return;
    Object.assign(launch, { run: event.startedRun, background: event.background === true });
    if (run) this.attach(run, launch);
  }

  reject(session, run, event, at, message) {
    const id = `${event.id}:rejected`;
    this.close(run, at, 'rejected', id);
    run.message = clip(message);
    session.counts.rejects += 1;
    this.record({ ...event, id, agent: run.agent, attributed: true, hook: 'office:rejected' }, at, 'rejected', message);
  }

  /** The manager comes from org.json. Claude Code itself started the agent from the main session. */
  handoff(session, run, at, direction) {
    const agent = this.byId.get(run.agent);
    const manager = this.byId.get(agent?.reportsTo);
    if (!manager) return; // directors report to you, and helpers such as Explore are not on the chart
    session.counts.handoffs += 1;
    const [from, to] = direction === 'out' ? [manager, agent] : [agent, manager];
    const message = direction === 'out' ? run.message ?? 'Task handed over' : 'Returned the work';
    const id = `${run.key}:${direction}:${at}`;
    if (direction === 'out') session.handing.set(manager.id, { at, eventId: id, message: clip(`Handing work to ${agent.displayName}`, 100) });
    this.record({ id, run: run.key, sessionId: session.id, agent: from.id, attributed: false, hook: `office:handoff-${direction}` }, at, 'handoff', message, { toAgent: to.id, handoffSource: 'org-chart' });
  }

  /** A new picture in the evidence folder. The server found the file; no hook says who made it. */
  screenshot({ id, at, file, url }) {
    if (this.seen.has(id)) return;
    this.seen.add(id);
    this.record({ id, sessionId: null, hook: 'office:screenshot', agent: 'unknown', filePath: file }, at, 'idle', `New screenshot: ${file.split('/').pop()}`, { url });
  }

  record(event, at, state, message, extra = {}) {
    this.feed.push({
      id: event.id, time: iso(at), sessionId: event.sessionId, hook: event.hook, agent: event.agent, state,
      message: clip(message), toAgent: null, attributed: event.attributed === true,
      tool: event.tool ?? null, filePath: event.filePath ?? null, run: event.run ?? null, ...(event.danger && { danger: true }), ...extra,
    });
    if (this.feed.length > RULES.feed * 4) this.feed.splice(0, this.feed.length - RULES.feed * 2);
  }

  // ---- The answer --------------------------------------------------------------------------
  isStale(session, now) { return session.endedAt === null && now - session.lastAt > RULES.staleAfterSeconds * 1000; }
  isLive(session, now) { return session.endedAt === null && !this.isStale(session, now); }

  /** The session the header and counts describe. It stays until it ends or falls quiet while another works. */
  choose(now) {
    const current = this.sessions.get(this.selected);
    const quiet = (session) => now - session.lastAt > RULES.sleepAfterSeconds * 1000;
    const latest = (list) => list.reduce((best, session) => (!best || session.lastAt > best.lastAt ? session : best), null);
    const live = [...this.sessions.values()].filter((session) => this.isLive(session, now));
    if (current && this.isLive(current, now) && (!quiet(current) || live.every((other) => other === current || quiet(other)))) return current;
    const next = latest(live) ?? latest([...this.sessions.values()]);
    this.selected = next?.id ?? null;
    return next;
  }

  stateOf(run, now) {
    if (run.closedAt === null) return run.waitingAt === null ? 'working' : 'waiting';
    if (run.outcome === 'rejected') return 'rejected';
    return run.outcome === 'done' && now - run.closedAt < RULES.doneSeconds * 1000 ? 'done' : 'idle';
  }

  /** What one agent does in one session. */
  agentIn(session, id, now) {
    const runs = [...session.runs.values()].filter((run) => run.agent === id);
    const order = ['waiting', 'working', 'rejected', 'done', 'idle'];
    const ranked = runs.map((run) => ({ run, state: this.isLive(session, now) || (run.closedAt !== null && now - run.closedAt < RULES.doneSeconds * 1000) ? this.stateOf(run, now) : 'idle' }))
      .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.run.startedAt - a.run.startedAt);
    // Starting again clears an earlier rejection.
    const newest = Math.max(...runs.map((run) => run.startedAt));
    const top = ranked.find(({ run, state }) => state !== 'rejected' || run.startedAt === newest) ?? ranked[0];
    const handing = session.handing.get(id);
    const isHanding = handing && this.isLive(session, now) && now - handing.at < RULES.handoffSeconds * 1000;
    if (!top && !isHanding) return null;
    const state = top && top.state !== 'idle' ? top.state : isHanding ? 'handoff' : 'idle';
    const busy = state === 'working' || state === 'waiting';
    const files = new Map();
    for (const run of runs) for (const [file, at] of run.files) files.set(file, Math.max(at, files.get(file) ?? 0));
    const last = runs.reduce((best, run) => (run.lastTool && (!best || run.startedAt > best.startedAt) ? run : best), null);
    const since = state === 'handoff' ? handing.at
      : state === 'working' ? top.run.startedAt
        : state === 'waiting' ? top.run.waitingAt
          : state === 'idle' ? this.idleSince(session, top?.run, handing) : top.run.closedAt;
    return {
      id, state,
      message: state === 'handoff' ? handing.message : state === 'idle' ? null : state === 'waiting' ? this.waitingFor(session, top.run) : top.run.message,
      since: iso(since), currentFile: busy ? top.run.currentFile : null, lastTool: last?.lastTool ?? null,
      toolCount: runs.reduce((sum, run) => sum + run.tools, 0),
      filesTouched: [...files].sort((a, b) => b[1] - a[1]).slice(0, RULES.files).map(([file]) => file),
      filesEdited: new Set(runs.flatMap((run) => [...run.edited])).size,
      recentTools: runs.flatMap((run) => run.actions).sort((a, b) => b.time.localeCompare(a.time)).slice(0, RULES.recentTools),
      team: state === 'idle' || state === 'handoff' ? null : top.run.team,
      eventId: state === 'handoff' ? handing.eventId : top?.run.eventId ?? null,
      sessionId: session.id,
    };
  }

  waitingFor(session, run) {
    const asks = session.asks.filter((ask) => ask.key === run.key);
    return asks.length && asks.every((ask) => ask.kind === 'question') ? 'Waiting for your answer' : 'Waiting for your permission';
  }

  idleSince(session, run, handing) {
    if (!run) return handing.at + RULES.handoffSeconds * 1000;
    if (run.closedAt === null) return session.endedAt; // lost session: nobody knows when it stopped
    return run.closedAt + (run.outcome === 'done' ? RULES.doneSeconds * 1000 : 0);
  }

  /** `only` limits the answer to one session. Otherwise it covers the whole office. */
  snapshot(now, only = null) {
    const chosen = only ? this.sessions.get(only) ?? null : this.choose(now);
    const all = [...this.sessions.values()];
    const scope = only ? all.filter((session) => session === chosen) : all;
    const live = scope.filter((session) => this.isLive(session, now));
    const agents = this.roster.map(({ id }) => {
      // One entry per agent, from one session: never a mix. The selected session wins while the agent is busy there.
      const entries = scope.map((session) => ({ session, entry: this.agentIn(session, id, now) })).filter(({ entry }) => entry);
      const best = entries.sort((a, b) => (b.entry.state !== 'idle') - (a.entry.state !== 'idle')
        || (b.session === chosen) - (a.session === chosen) || b.session.lastAt - a.session.lastAt)[0];
      return best?.entry ?? { id, state: 'idle', message: null, since: null, currentFile: null, lastTool: null, toolCount: 0, filesTouched: [], filesEdited: 0, recentTools: [], team: null, eventId: null, sessionId: null };
    });
    const ended = new Map(); // agent -> when its last task ended, in any session
    for (const session of scope) for (const run of session.runs.values()) if (run.closedAt !== null) ended.set(run.agent, Math.max(run.closedAt, ended.get(run.agent) ?? 0));
    for (const agent of agents) agent.lastTaskEndedAt = iso(ended.get(agent.id));
    const lastAt = scope.reduce((max, session) => Math.max(max, session.lastAt), 0) || null;
    const asking = live.some((session) => session.error !== null || session.asks.some((ask) => ask.noticed));
    const active = agents.filter((agent) => agent.state === 'working');
    const asleep = lastAt === null || now - lastAt > RULES.sleepAfterSeconds * 1000;
    const since = now - RULES.rateWindowMinutes * 60_000;
    while (this.times.length && this.times[0].at < since - 60_000) this.times.shift();
    const runtimeEnd = !chosen || chosen.startedAt === null ? null : chosen.endedAt ?? (this.isStale(chosen, now) ? null : now);
    return {
      header: {
        mode: asking ? 'needs-you' : asleep ? 'sleeping' : 'working',
        sessionStart: iso(chosen?.startedAt),
        runtimeSec: runtimeEnd === null ? null : Math.max(0, Math.round((runtimeEnd - chosen.startedAt) / 1000)),
        lastEventAgoSec: lastAt === null ? null : Math.max(0, Math.round((now - lastAt) / 1000)),
        sessionId: chosen?.id ?? null,
        sessionState: chosen ? this.label(chosen, now) : null,
        lastEventAt: iso(lastAt),
      },
      agents,
      events: this.feed.filter((item) => !only || item.sessionId === only).slice(-RULES.feed),
      counts: {
        handoffs: chosen ? chosen.counts.handoffs : null,
        rejects: chosen ? chosen.counts.rejects : null,
        blockedCommands: chosen ? chosen.blocked.size : null,
        filesChanged: chosen ? chosen.files.size : null,
        agentsActiveNow: this.total ? active.length : null,
        eventsPerMinute: !this.total || only ? null : Math.round(this.times.filter(({ at }) => at >= since && at <= now).length / RULES.rateWindowMinutes * 100) / 100,
      },
      sessions: all.sort((a, b) => b.lastAt - a.lastAt).slice(0, RULES.sessions).map((session) => ({
        id: session.id, state: this.label(session, now), startedAt: iso(session.startedAt), lastEventAt: iso(session.lastAt), place: this.placeOf(session), selected: session === chosen,
      })),
      tiers: Object.fromEntries(Object.entries(TIERS).map(([tier, key]) => {
        const inTier = (agent) => String(this.byId.get(agent.id).tier) === tier;
        return [key, { active: this.total ? active.filter(inTier).length : null, total: agents.filter(inTier).length }];
      })),
      requests: this.requests(live),
      activity: only ? null : this.activity(now),
      lastCheck: only && this.lastCheck?.sessionId !== only ? null : this.lastCheck,
      command: chosen?.command ?? null,
    };
  }

  /** What waits for you, oldest first. `message` is the notification's own text. */
  requests(live) {
    const list = live.flatMap((session) => {
      const asks = session.asks.some((ask) => ask.noticed) ? session.asks : [];
      const named = asks.filter((ask) => ask.key !== undefined);
      const open = (named.length ? named : asks).map(({ id, kind, agent, tool, detail, notice, at }) => ({
        id, kind, agent, tool, detail, message: notice, since: iso(at), sessionId: session.id,
      }));
      if (session.error) open.push({ id: session.error.id, kind: 'error', agent: MAIN, tool: null, detail: null, message: session.error.message, since: iso(session.error.at), sessionId: session.id });
      return open;
    });
    return list.sort((a, b) => a.since.localeCompare(b.since)).slice(0, RULES.requests);
  }

  /** The events whose words are still needed: somebody in a live session waits for your answer. */
  openWords(now) {
    return new Set([...this.sessions.values()].filter((session) => this.isLive(session, now)).flatMap((session) => session.asks.flatMap((ask) => [ask.id, ask.noticeId])));
  }

  /** Where a session was started: in this repository, in the game, or elsewhere. */
  placeOf({ folder }) {
    const inside = (root) => folder === root || folder.startsWith(`${root}/`);
    if (folder === null) return null;
    return this.projectFolder && inside(this.projectFolder) ? 'game' : isHere(folder) || (this.officeFolder && inside(this.officeFolder)) ? 'studio' : 'other';
  }

  /** Events of the last 30 minutes by clock minute and tier. Minutes without events are left out. */
  activity(now) {
    const first = Math.floor(now / 60_000) - RULES.rateWindowMinutes + 1;
    const minutes = new Map();
    for (const { at, tier } of this.times) {
      const minute = Math.floor(at / 60_000);
      if (minute < first || at > now) continue;
      if (!minutes.has(minute)) minutes.set(minute, { minute: iso(minute * 60_000) });
      const bin = minutes.get(minute);
      bin[tier] = (bin[tier] ?? 0) + 1;
    }
    return [...minutes].sort((a, b) => a[0] - b[0]).map(([, bin]) => bin);
  }

  label(session, now) { return session.endedAt !== null ? 'ended' : this.isStale(session, now) ? 'unknown' : 'open'; }
}

/** Short words for a tool event, from names and paths only. */
function describe({ hook, tool, filePath, command, target, task, ok }) {
  if (!tool) return hook;
  const what = filePath ?? command ?? (target ? [target, task].filter(Boolean).join(': ') : null);
  return `${tool}${ok === true ? ' finished' : ok === false ? ' failed' : ''}${what ? `: ${what}` : ''}`;
}
