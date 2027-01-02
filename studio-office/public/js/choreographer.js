// Turns the server's status into what each person does. Every order names the recorded event
// behind it. No Three.js and no page here, so scripts/verify-choreography.mjs can test it.
//
// Each person is a small state machine:
//   posture  what the status asks for (typing, hand up, in the War Room, at rest)
//   errands  walks that wait their turn; they run one at a time, only while at rest
// A new posture interrupts an errand. An errand never interrupts a posture.

const WORDS = 8;
const GOLD = '#D9A94E';
const HISTORY_SECONDS = 30; // an older event is history, never something to act out
const ATTENTION_SECONDS = 20; // how long somebody looks up for a folder before starting anyway
const TOOLS = {
  Edit: 'pencil', Write: 'pencil', MultiEdit: 'pencil', NotebookEdit: 'pencil',
  Read: 'magnifier', Grep: 'magnifier', Glob: 'magnifier',
  Bash: 'terminal', PowerShell: 'terminal', WebFetch: 'globe', WebSearch: 'globe',
};
const WRITERS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const RESTFUL = new Set(['idle', 'handoff', 'done', 'rejected']);

export const shorten = (text) => {
  const words = String(text ?? '').trim().split(/\s+/);
  return words.length > WORDS ? `${words.slice(0, WORDS).join(' ')}…` : words.join(' ');
};
export const toolIcon = (tool) => TOOLS[tool] ?? 'puzzle';
const runOf = (event) => event.run ?? null;

/**
 * `agents` is agents.js, `props` the things on desks and walls (see props.js), `color(id)` the
 * department colour, `now()` the time in ms, `pause(ms)` a promise.
 */
export class Choreographer {
  constructor({ agents, props, color, now = Date.now, pause, onWalk = () => {} }) {
    Object.assign(this, { agents, props, color, now, pause, onWalk });
    this.people = new Map(agents.list().map((agent) => [agent.id, {
      agent, id: agent.id, entry: null, key: 'idle:desk', shownEvent: null, errands: [], current: null, turn: 0, free: true, away: false,
      folder: null, folderDue: null,
    }]));
    this.seen = new Set();
    this.ended = new Set(); // runs that are over; nobody delivers a folder to them
    this.asleep = false;
    this.mode = null;
  }

  /**
   * Shows a status. `live` is false for the first one after opening the page or after a break:
   * then everybody is put in their real place, and everything in it counts as already seen.
   */
  show(status, live) {
    const fresh = status.events.filter((event) => !this.seen.has(event.id));
    for (const { id } of fresh) this.seen.add(id);
    if (this.seen.size > 5000) this.seen = new Set([...this.seen].slice(-2000));
    for (const event of fresh) if (['SubagentStop', 'office:rejected', 'office:handoff-back'].includes(event.hook)) this.ended.add(runOf(event));
    if (this.ended.size > 2000) this.ended = new Set([...this.ended].slice(-500));

    const recent = live ? fresh.filter((event) => this.now() - Date.parse(event.time) < HISTORY_SECONDS * 1000) : [];
    const entries = new Map(status.agents.map((entry) => [entry.id, entry]));
    const sleeping = status.header.mode === 'sleeping';
    const last = status.events.at(-1)?.id ?? null;
    this.setSleep(sleeping, live, sleeping ? `quiet since ${status.header.lastEventAt ?? 'the start'}` : last);

    // Somebody about to get a folder looks up for it first.
    for (const event of recent) {
      if (event.hook !== 'office:handoff-out' || this.ended.has(runOf(event)) || entries.get(event.toAgent)?.team) continue;
      const receiver = this.people.get(event.toAgent);
      if (receiver && this.people.has(event.agent)) receiver.folderDue = runOf(event);
    }
    const asker = [...this.people.values()].find((person) => person.entry?.state === 'waiting');
    for (const person of this.people.values()) this.follow(person, entries.get(person.id) ?? null, live);
    for (const event of recent) this.react(event);
    for (const person of this.people.values()) this.updateDesk(person, recent);

    if (status.header.mode !== this.mode) {
      const calls = status.header.mode === 'needs-you';
      const cause = [...status.events].reverse().find((event) => event.hook === 'Notification')?.id ?? null;
      if (calls || this.mode === 'needs-you') this.agents.note('owner', calls ? 'bell rings' : 'bell stops', calls ? cause : asker?.entry?.eventId ?? last);
      this.props.bell(calls);
      this.mode = status.header.mode;
    }
    for (const person of this.people.values()) this.next(person);
  }

  /** The connection is gone. Nobody knows what the agents do, so nobody pretends to work. */
  lose() {
    this.mode = null;
    this.props.bell(false);
    this.setSleep(false, true, 'connection lost');
    for (const person of this.people.values()) {
      this.follow(person, null, true, 'connection lost');
      person.errands = [];
      this.updateDesk(person, []);
      this.next(person);
    }
  }

  /** After trying things by hand with the T panel: everybody back to what is real. */
  refresh() {
    for (const person of this.people.values()) {
      person.errands = [];
      this.place(person, person.entry);
    }
  }

  // ---- Posture -----------------------------------------------------------------------------
  placeOf(entry) { return entry?.team && (entry.state === 'working' || entry.state === 'waiting') ? 'war' : 'desk'; }

  /** Compares the new status of one person with what they show, and acts on a difference. */
  follow(person, entry, live, reason = null) {
    const state = entry?.state ?? 'idle';
    person.entry = entry;
    this.agents.mark(person.id, state, entry?.message ?? '', state === 'working' ? entry.since : null);
    const key = `${state === 'handoff' ? 'idle' : state}:${this.placeOf(entry)}`;
    const once = state === 'done' || state === 'rejected'; // these happen once per event
    const same = key === person.key && !(once && entry.eventId !== person.shownEvent);
    const before = person.key;
    person.key = key;
    person.shownEvent = entry?.eventId ?? person.shownEvent;
    if (same) return;
    if (!live) { this.place(person, entry); return; }
    const cause = reason ?? entry?.eventId ?? null;
    // After its 20 seconds a finished agent is simply idle. It may still be on its way.
    if (key === 'idle:desk' && /^(done|rejected):/.test(before)) return;
    if (!RESTFUL.has(state) || once) this.interrupt(person);
    else if (/^(working|waiting):/.test(before)) this.interrupt(person);
    else return;
    this.take(person, state, entry, cause);
  }

  /** At once into the right place, without acting anything out. */
  place(person, entry) {
    const state = entry?.state ?? 'idle';
    this.interrupt(person);
    person.errands = [];
    person.away = false;
    person.folderDue = null;
    const place = this.placeOf(entry);
    const activity = state === 'working' ? (place === 'war' ? 'meeting' : 'typing') : state === 'waiting' ? 'raise' : this.asleep ? 'sleep' : 'sit';
    this.agents.hold(person.id, null);
    this.agents.settle(person.id, place, activity, { cause: entry?.eventId ?? 'current status' });
    // A folder is on the desk while its task is open. Team members get theirs at the table.
    const open = (state === 'working' || state === 'waiting' || state === 'rejected') && !entry.team && this.people.has(person.agent.reportsTo);
    this.setFolder(person, open ? { color: this.folderColor(person.agent.reportsTo), red: state === 'rejected' } : null);
  }

  interrupt(person) {
    person.turn += 1;
    person.free = true;
    const { current } = person;
    person.current = null;
    if (!current) return;
    this.agents.hush(person.id);
    this.agents.hold(person.id, null);
    if (current.kind === 'deliver' && !current.delivered) person.errands.unshift(current); // for when they are free again
  }

  /** Plays one posture. Every step checks that no newer order has taken over. */
  async take(person, state, entry, cause) {
    const { id } = person;
    const turn = person.turn;
    const mine = () => person.turn === turn;
    person.free = false;
    if (state === 'working') {
      person.away = true;
      if (person.folder?.red) this.setFolder(person, null); // a new start clears the old rejection
      if (entry.team) {
        const { arrived } = await this.agents.joinMeeting(id, { cause });
        if (!mine()) return;
        if (arrived) { this.agents.play(id, 'meeting', { cause }); return; }
        this.agents.play(id, 'typing', { cause }); // no place left at the table
        return;
      }
      if (person.folderDue !== null) {
        this.agents.play(id, 'attend', { cause });
        const until = this.now() + ATTENTION_SECONDS * 1000;
        while (mine() && person.folderDue !== null && this.now() < until) await this.pause(150);
        if (!mine()) return;
        person.folderDue = null;
      }
      this.agents.play(id, 'typing', { cause });
      return;
    }
    person.folderDue = null;
    if (state === 'waiting') { person.away = true; this.agents.play(id, 'raise', { cause }); return; }
    if (state === 'done') await this.agents.play(id, 'cheer', { cause });
    if (state === 'rejected') {
      this.agents.say(id, shorten(entry.message ?? 'Rejected'), 8, { cause, tone: 'bad' });
      await this.agents.play(id, 'discourage', { cause });
    }
    if (!mine()) return;
    person.away = true; // next() sends them home unless there is an errand
    person.homeCause = cause;
    person.free = true;
    this.next(person);
  }

  setSleep(sleeping, live, cause) {
    if (sleeping === this.asleep) return;
    this.asleep = sleeping;
    this.sleepCause = cause;
    this.agents.note('office', sleeping ? 'lights dim' : 'lights up', cause);
    this.props.dim(sleeping);
    for (const person of this.people.values()) {
      if (!this.atRest(person) || !person.free || person.away || person.errands.length) continue;
      if (live) this.agents.play(person.id, sleeping ? 'sleep' : 'idle', { cause });
      else this.agents.settle(person.id, 'desk', sleeping ? 'sleep' : 'sit', { cause });
    }
  }

  atRest(person) { return RESTFUL.has(person.entry?.state ?? 'idle'); }

  // ---- Events ------------------------------------------------------------------------------
  react(event) {
    const person = this.people.get(event.agent);
    switch (event.hook) {
      case 'PreToolUse':
        if (!person || !event.run || !event.tool) return;
        this.agents.showTool(person.id, toolIcon(event.tool), { cause: event.id });
        person.folderDue = null; // at work, so no more waiting for the folder
        return;
      case 'office:handoff-out': {
        const to = this.people.get(event.toAgent);
        if (!person || !to || this.ended.has(runOf(event)) || to.entry?.team) return;
        person.errands.push({ kind: 'deliver', to, run: runOf(event), cause: event.id, text: shorten(event.message) });
        return;
      }
      case 'office:handoff-back': {
        // The folder of a rejected task stays on the desk, and somebody from a team took none.
        if (!person || person.entry?.state !== 'done' || person.entry.team) return;
        person.errands.push({ kind: 'return', to: this.people.get(event.toAgent), run: runOf(event), cause: event.id });
        return;
      }
      case 'office:rejected': {
        const manager = person && this.people.get(person.agent.reportsTo);
        if (!person) return;
        this.agents.note(person.id, 'folder turns red', event.id);
        this.setFolder(person, { color: person.folder?.color ?? this.folderColor(person.agent.reportsTo), red: true });
        if (manager) manager.errands.push({ kind: 'review', to: person, run: runOf(event), cause: event.id });
        return;
      }
      case 'ToolBlocked':
      case 'office:screenshot':
        if (event.danger) {
          this.agents.note('entrance', 'red light', event.id);
          this.props.alarm();
        }
        if (event.hook === 'office:screenshot' && event.url) {
          this.agents.note('qa desk', 'camera flash', event.id);
          this.props.flash();
          this.props.screenshot(event);
        }
        return;
      default:
    }
  }

  /** Paper, monitor and folder. The pile only ever shows the number of files that were edited. */
  updateDesk(person, recent) {
    const { entry, id } = person;
    const taking = [person.current, ...person.errands].some((errand) => errand?.kind === 'return');
    if (person.folder && !person.folder.red && (entry?.state ?? 'idle') === 'idle' && !taking) this.setFolder(person, null);
    const edits = recent.filter((event) => event.hook === 'PostToolUse' && event.agent === id && WRITERS.has(event.tool));
    const dropped = this.props.sheets(id, entry?.filesEdited ?? 0, edits.length > 0);
    if (dropped) this.agents.note(id, 'paper on the desk', edits.at(-1).id);
    this.props.monitor(id, entry);
  }

  folderColor(managerId) {
    const manager = this.people.get(managerId)?.agent;
    return !manager || manager.tier === 1 ? GOLD : this.color(managerId);
  }
  setFolder(person, folder) {
    person.folder = folder;
    this.props.folder(person.id, folder);
  }

  // ---- Errands -----------------------------------------------------------------------------
  isValid(errand) {
    if (errand.kind !== 'deliver') return true;
    return !this.ended.has(errand.run) && !RESTFUL.has(errand.to.entry?.state ?? 'idle') && !errand.to.entry.team;
  }

  /** Starts the next walk if the person is free, otherwise sends them home. */
  next(person) {
    if (!person.free || !this.atRest(person)) return;
    let errand = person.errands.shift();
    while (errand && !this.isValid(errand)) errand = person.errands.shift();
    if (errand) { this.run(person, errand); return; }
    if (!person.away) return;
    person.away = false;
    this.goHome(person, person.homeCause ?? person.entry?.eventId ?? null);
  }

  async goHome(person, cause) {
    const turn = person.turn;
    person.free = false;
    if (this.agents.isHome(person.id)) this.agents.play(person.id, 'idle', { cause }); // stops typing
    else await this.agents.returnToDesk(person.id, { cause });
    if (person.turn !== turn) return;
    person.free = true;
    if (this.asleep && !person.errands.length) this.agents.play(person.id, 'sleep', { cause: this.sleepCause });
    this.next(person);
  }

  async run(person, errand) {
    const { id } = person;
    const { to, kind, cause } = errand;
    const turn = person.turn;
    const mine = () => person.turn === turn;
    person.free = false;
    person.away = true;
    person.homeCause = cause;
    person.current = errand;
    if (!to) { person.current = null; person.free = true; this.next(person); return; }
    let carry = null;
    if (kind === 'deliver') {
      carry = this.folderColor(id);
      this.agents.say(id, errand.text, 90, { cause });
      this.onWalk(id);
    } else if (kind === 'return') {
      carry = person.folder?.color ?? this.folderColor(to.id);
      this.setFolder(person, null);
    }
    const walk = this.agents.walkTo(id, to.agent.deskId, { carry, cause });
    // If the task ends first, there is nothing left to hand over.
    let arrived = null;
    walk.then((result) => { arrived = result.arrived; });
    while (mine() && arrived === null) {
      await this.pause(120);
      if (kind === 'deliver' && !this.isValid(errand)) break;
    }
    if (!mine()) return;
    if (arrived) await this.meet(person, errand, carry, mine);
    if (!mine()) return;
    this.agents.hush(id);
    this.agents.hold(id, null);
    person.current = null;
    person.free = true;
    this.next(person);
  }

  /** At the other desk: put the folder down, or look at what went wrong. */
  async meet(person, { to, kind, cause, ...errand }, carry, mine) {
    const { id } = person;
    if (kind === 'review') {
      await this.agents.act(id, 'review', { towards: to.id, cause });
      return;
    }
    const receives = this.agents.isHome(to.id) && !this.asleep && (kind === 'deliver' || to.free);
    if (receives) this.agents.act(to.id, 'take', { towards: id, cause });
    const act = this.agents.act(id, 'give', { towards: to.id, cause });
    await this.pause(480);
    if (!mine()) return;
    this.agents.hold(id, null);
    if (kind === 'deliver') {
      person.current.delivered = true;
      this.setFolder(to, { color: carry, red: false });
      await act;
      if (to.folderDue === errand.run) to.folderDue = null;
    } else {
      this.props.inbox(to.id, carry);
      await act;
    }
  }
}
