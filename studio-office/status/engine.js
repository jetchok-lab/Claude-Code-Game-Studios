// Turns recorded events into the state of the office. Pure: no files, no clock, no server.
// apply(event) for every event, then snapshot(now) for the answer at that moment.
// The rules are written down in OFFICE-SPEC.md under "Live status"; keep the two together.

export const RULES = {
  doneSeconds: 20, // a finished agent shows `done` this long
  handoffSeconds: 12, // a manager shows `handoff` this long
  sleepAfterSeconds: 180, // no event in any session: the office sleeps
  staleAfterSeconds: 1800, // a session this quiet, without an end event, counts as lost
  rateWindowMinutes: 30,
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
const isProjectFile = (file) => Boolean(file) && !/^(~|\/|[A-Za-z]:|\.\.)/.test(file);

export class Engine {
  /** `roster` is the `agents` list of org.json. */
  constructor(roster) {
    this.roster = roster;
    this.byId = new Map(roster.map((agent) => [agent.id, agent]));
    this.sessions = new Map();
    this.seen = new Set();
    this.feed = [];
    this.times = []; // when each event happened, for the event rate
    this.total = 0;
    this.selected = null;
  }

  session(id) {
    if (!this.sessions.has(id)) {
      this.sessions.set(id, {
        id, startedAt: null, endedAt: null, lastAt: null, busy: false, command: null, prompts: 0, team: null,
        runs: new Map(), launches: [], asks: [], handing: new Map(), files: new Set(), blocked: new Set(),
        counts: { handoffs: 0, rejects: 0 },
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
    this.times.push(at);
    const session = this.session(event.sessionId);
    session.lastAt = Math.max(session.lastAt ?? 0, at);
    if (session.endedAt !== null && event.hook !== 'SessionEnd' && (event.hook === 'SessionStart' || at > session.endedAt + 2000)) session.endedAt = null; // resumed
    this.choose(at);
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
      edited: before?.edited ?? new Set(), team: session.team, eventId, // the event behind the current state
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
    if (run && event.filePath) run.files.set(event.filePath, at);
    if (run && event.filePath && WRITERS.has(event.tool)) run.edited.add(event.filePath);
    if (WRITERS.has(event.tool) && isProjectFile(event.filePath)) session.files.add(event.filePath);
    if (event.startedRun) this.link(session, event);
    return undefined;
  }

  onPostToolUseFailure(session, event, at, run) {
    this.finishTool(session, event, run);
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
    if (run) run.blockedLast = [event.message ?? 'Blocked', event.command ?? event.tool].filter(Boolean).join(': ');
    // A hook, a rule or auto mode refused a shell command. Saying no yourself is not an alarm.
    event.danger = SHELLS.has(event.tool) && event.message !== 'You declined it';
    return undefined;
  }

  onPermissionRequest(session, event, at, run) {
    session.asks.push({ key: run?.key ?? null, agent: event.agent, tool: event.tool, at, noticed: false });
    return undefined;
  }

  onNotification(session, event, at) {
    if (event.notification !== 'permission_prompt') return 'idle'; // other notifications ask for nothing
    const asks = session.asks;
    const people = new Set(asks.map((ask) => ask.key));
    const open = [...session.runs.values()].filter((run) => run.closedAt === null && run.key !== 'main');
    let key;
    if (people.size === 1) key = asks[0].key; // one unanswered request
    else if (!people.size && !open.length) key = null; // nobody but the main session
    if (key === undefined) {
      asks.push({ key: undefined, agent: 'unknown', tool: null, at, noticed: true });
    } else {
      if (!asks.length) asks.push({ key, agent: MAIN, tool: null, at, noticed: true });
      for (const ask of asks) ask.noticed = true;
      const run = session.runs.get(key);
      if (run && run.closedAt === null && run.waitingAt === null) Object.assign(run, { waitingAt: at, eventId: event.id });
      event = Object.assign(event, { agent: run?.agent ?? MAIN });
    }
    event.message = 'Waiting for your permission';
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

  onStopFailure(session, event, at) { return this.onInterrupt(session, event, at); }

  // ---- Helpers ------------------------------------------------------------------------------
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
      message: state === 'handoff' ? handing.message : state === 'idle' ? null : state === 'waiting' ? 'Waiting for your permission' : top.run.message,
      since: iso(since), currentFile: busy ? top.run.currentFile : null, lastTool: last?.lastTool ?? null,
      toolCount: runs.reduce((sum, run) => sum + run.tools, 0),
      filesTouched: [...files].sort((a, b) => b[1] - a[1]).slice(0, RULES.files).map(([file]) => file),
      filesEdited: new Set(runs.flatMap((run) => [...run.edited])).size,
      team: state === 'idle' || state === 'handoff' ? null : top.run.team,
      eventId: state === 'handoff' ? handing.eventId : top?.run.eventId ?? null,
      sessionId: session.id,
    };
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
      return best?.entry ?? { id, state: 'idle', message: null, since: null, currentFile: null, lastTool: null, toolCount: 0, filesTouched: [], filesEdited: 0, team: null, eventId: null, sessionId: null };
    });
    const lastAt = scope.reduce((max, session) => Math.max(max, session.lastAt), 0) || null;
    const asking = live.some((session) => session.asks.some((ask) => ask.noticed));
    const asleep = lastAt === null || now - lastAt > RULES.sleepAfterSeconds * 1000;
    const since = now - RULES.rateWindowMinutes * 60_000;
    while (this.times.length && this.times[0] < since - 60_000) this.times.shift();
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
        agentsActiveNow: this.total ? agents.filter((agent) => agent.state === 'working').length : null,
        eventsPerMinute: !this.total || only ? null : Math.round(this.times.filter((at) => at >= since && at <= now).length / RULES.rateWindowMinutes * 100) / 100,
      },
      sessions: all.sort((a, b) => b.lastAt - a.lastAt).slice(0, RULES.sessions).map((session) => ({
        id: session.id, state: this.label(session, now), startedAt: iso(session.startedAt), lastEventAt: iso(session.lastAt), selected: session === chosen,
      })),
      command: chosen?.command ?? null,
    };
  }

  label(session, now) { return session.endedAt !== null ? 'ended' : this.isStale(session, now) ? 'unknown' : 'open'; }
}

/** Short words for a tool event, from names and paths only. */
function describe({ hook, tool, filePath, command, target, task, ok }) {
  if (!tool) return hook;
  const what = filePath ?? command ?? (target ? [target, task].filter(Boolean).join(': ') : null);
  return `${tool}${ok === true ? ' finished' : ok === false ? ' failed' : ''}${what ? `: ${what}` : ''}`;
}
