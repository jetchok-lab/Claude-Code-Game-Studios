// Follows data/events.jsonl, keeps one log per session, and publishes the status.
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { appendFile, mkdir, open, readdir, readFile, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { EVIDENCE_DIR, isPicture, readEvidence } from './board.js';
import { Engine } from './engine.js';
import { NO_PROJECT, readProject } from './project.js';
import { findProject } from './project-path.js';
import { safePath } from '../hooks/sanitise.js';
import { dropWords, readWords } from '../hooks/words.js';

const TICK_MS = 500;
const SETTLE_MS = 400; // hooks run side by side, so lines can land slightly out of order
const BOARD_MS = 5000;
const EVIDENCE_MS = 1000;
const RATE_MS = 30_000;
const LOCK_MS = 10_000;
const LOCK_ID = randomUUID();
const CHUNK = 4 * 1024 * 1024;
const HOOKS = new Set(['SessionStart', 'SessionEnd', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'ToolBlocked',
  'PermissionRequest', 'SubagentStart', 'SubagentStop', 'Notification', 'Stop', 'StopFailure', 'Interrupt']);

const text = (value, max = 120) => (typeof value === 'string' && value ? value.slice(0, max) : null);
const name = (value) => (typeof value === 'string' && /^[\w:.+-]{1,80}$/.test(value) ? value : null);
const flag = (value) => (typeof value === 'boolean' ? value : null);

/** Rebuilds an event from the fields we know. Returns null for a line that is not one of our events. */
export function parseEvent(line) {
  let raw;
  try { raw = JSON.parse(line); } catch { return null; }
  if (!raw || typeof raw !== 'object' || !HOOKS.has(raw.hook)) return null;
  const event = {
    id: name(raw.id), ts: text(raw.ts, 40), sessionId: name(raw.sessionId), hook: raw.hook, agent: name(raw.agent) ?? 'unknown', attributed: raw.attributed === true,
    tool: name(raw.tool), filePath: text(raw.filePath, 400), command: text(raw.command), ok: flag(raw.ok), message: text(raw.message), run: name(raw.run),
  };
  if (!event.id || !event.sessionId || !Number.isFinite(Date.parse(event.ts))) return null;
  for (const key of ['toolUseId', 'target', 'startedRun', 'reportedRun', 'status', 'source', 'reason', 'notification']) if (name(raw[key])) event[key] = raw[key];
  if (text(raw.task)) event.task = text(raw.task, 100);
  if (text(raw.folder, 400)) event.folder = text(raw.folder, 400);
  if (['test', 'build'].includes(raw.check)) Object.assign(event, { check: raw.check, checkResult: ['pass', 'fail'].includes(raw.checkResult) ? raw.checkResult : null });
  for (const key of ['interrupted', 'background']) if (raw[key] === true) event[key] = true;
  if (Array.isArray(raw.openRuns)) event.openRuns = raw.openRuns.map(name).filter(Boolean);
  return event;
}

/** Emits `change` with the full status each time something in it really changes. */
export class StatusStore extends EventEmitter {
  /** `office` is this folder. The game repository is looked up again all the time, so it may move. */
  constructor({ dataDir, office, roster }) {
    super();
    this.setMaxListeners(0);
    Object.assign(this, { dataDir, office, projectRoot: null });
    this.file = path.join(dataDir, 'events.jsonl');
    this.sessionsDir = path.join(dataDir, 'sessions');
    this.engine = new Engine(roster);
    this.engine.officeFolder = safePath(path.dirname(office), path.dirname(office), homedir());
    this.logs = new Map(); // session id -> log file
    this.saved = new Set(); // event ids already in a session log
    this.broken = new Set(); // logs that end in half a line
    this.unsaved = []; // applied events that are not in a session log yet
    this.recording = false;
    this.waiting = []; // events read but not applied yet
    this.offset = 0;
    this.rest = Buffer.alloc(0);
    this.project = NO_PROJECT();
    this.key = '';
  }

  async start() {
    await mkdir(this.sessionsDir, { recursive: true });
    await this.lock();
    if (this.recording) await this.forgetOldWords();
    const past = await this.loadSaved();
    await this.readNew();
    this.waiting.push(...past);
    await this.applyUntil(Date.now());
    await this.refreshProject();
    await this.publish();
    this.timer = setTimeout(() => this.tick(), TICK_MS);
    this.timer.unref();
  }

  /** Reads the game repository again. What cannot be read now is unknown; an older answer is not kept. */
  async refreshProject() {
    this.boardAt = Date.now();
    const { root, looked, others } = await findProject(this.office);
    if (root !== this.projectRoot || !this.pictures) {
      // Whatever is in the evidence folder now is history. Only what comes later is new.
      this.pictures = new Set(root ? (await readEvidence(root)).files.map((item) => item.stamp) : []);
      this.pending = new Map();
      this.projectRoot = root;
      // How the hooks write a file of the game, which usually lies outside this repository.
      this.engine.projectFolder = root && safePath(root, path.dirname(this.office), homedir());
    }
    const hint = root ? null : `Not found on this computer. Looked for ${looked[0] ?? 'nothing'}`;
    this.project = root ? await readProject(root, others.length) : NO_PROJECT(hint);
  }

  /**
   * Only one server may write the logs. A second one on another port just shows the status,
   * and takes over when the first is gone. The owner touches the lock; an old one is left over.
   */
  async lock() {
    const file = path.join(this.dataDir, '.recorder.lock');
    const info = await stat(file).catch(() => null);
    const own = info && (await readFile(file, 'utf8').catch(() => '')) === LOCK_ID;
    if (info && !own && Date.now() - info.mtimeMs < LOCK_MS) { this.recording = false; return; }
    if (info && !own) await unlink(file).catch(() => {});
    if (own) await utimes(file, new Date(), new Date());
    else if (!(await writeFile(file, LOCK_ID, { flag: 'wx' }).then(() => true, () => false))) { this.recording = false; return; }
    if (this.recording) return;
    await this.loadSaved(); // the other server may have written some of these already
    this.recording = true;
  }

  /** An earlier version wrote questions and notices into the logs. Takes them out. */
  async forgetOldWords() {
    const clean = (body) => body.split('\n').map((line) => {
      if (!/"(question|notice)":/.test(line)) return line;
      try { const { question, notice, ...event } = JSON.parse(line); return JSON.stringify(event); } catch { return ''; }
    }).join('\n');
    for (const name of await readdir(this.sessionsDir)) {
      const file = path.join(this.sessionsDir, name);
      const body = name.endsWith('.jsonl') ? await readFile(file, 'utf8') : '';
      if (clean(body) === body) continue;
      await writeFile(`${file}.new`, clean(body), { mode: 0o600 });
      await rename(`${file}.new`, file);
    }
    const old = `${this.file}.old`; // hooks may add lines at any moment, so the file moves away first
    if (!(await stat(old).catch(() => null))) { // it is there when an earlier clean-up was cut off
      const body = await readFile(this.file, 'utf8').catch(() => '');
      if (clean(body) === body) return;
      await rename(this.file, old);
    }
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    await appendFile(this.file, clean(await readFile(old, 'utf8')), { mode: 0o600 });
    await unlink(old);
  }

  /** Lets the next server record at once. Synchronous, because it runs while the process ends. */
  release() {
    if (!this.recording) return;
    this.recording = false;
    try { unlinkSync(path.join(this.dataDir, '.recorder.lock')); } catch { /* already gone */ }
  }

  /** Reads which events are in the session logs, and returns them. */
  async loadSaved() {
    const past = [];
    for (const file of (await readdir(this.sessionsDir)).filter((entry) => entry.endsWith('.jsonl')).sort()) {
      const full = path.join(this.sessionsDir, file);
      const body = await readFile(full, 'utf8');
      for (const line of body.split('\n')) {
        const event = line && parseEvent(line);
        if (!event) continue;
        this.logs.set(event.sessionId, file);
        this.saved.add(event.id);
        past.push(event);
      }
      // A crash can leave half a line. End it, so that the next event gets its own.
      if (body && !body.endsWith('\n')) this.broken.add(file);
    }
    return past;
  }

  async tick() {
    try {
      await this.readNew();
      await this.applyUntil(Date.now() - SETTLE_MS);
      if (Date.now() - (this.boardAt ?? 0) > BOARD_MS) {
        await this.lock();
        await this.refreshProject();
      }
      if (Date.now() - (this.evidenceAt ?? 0) > EVIDENCE_MS) await this.checkEvidence();
      await this.save();
      if (this.recording) dropWords(this.dataDir, this.engine.openWords(Date.now()), this.engine.seen);
      await this.publish();
      this.failing = false;
    } catch (error) {
      if (!this.failing) console.error('Could not update the live status:', error); // once, not twice a second
      this.failing = true;
    }
    this.timer = setTimeout(() => this.tick(), TICK_MS);
    this.timer.unref();
  }

  /** Reports each new picture once. It must look finished: the same size and time in two checks. */
  async checkEvidence() {
    this.evidenceAt = Date.now();
    if (!this.projectRoot) return;
    const { files, evidence, total } = await readEvidence(this.projectRoot);
    const pending = new Map();
    for (const { file, time, stamp, size } of files.reverse()) { // oldest first
      if (this.pictures.has(stamp)) continue; // old, or an old one that was renamed or copied with its date
      if (this.pending.get(file) !== stamp) { pending.set(file, stamp); continue; }
      if (!size || !(await isPicture(this.projectRoot, file))) { pending.set(file, stamp); continue; }
      this.pictures.add(stamp);
      const url = `${evidence.find((item) => item.file === file)?.url ?? ''}?v=${encodeURIComponent(stamp)}`;
      if (url.startsWith('/')) this.engine.screenshot({ id: `shot:${file}:${stamp}`, at: Math.min(Date.parse(time), Date.now()), file: `${EVIDENCE_DIR}/${file}`, url });
    }
    this.pending = pending;
    this.project.board.evidence = evidence;
    this.project.screenshots = total;
  }

  /** Reads what was added to events.jsonl since last time. A half-written line waits for its end. */
  async readNew() {
    const info = await stat(this.file).catch(() => null);
    if (!info) { this.offset = 0; this.rest = Buffer.alloc(0); return; }
    if (info.size < this.offset) { this.offset = 0; this.rest = Buffer.alloc(0); } // the file was cleared; ids stop repeats
    if (info.size === this.offset) return;
    const handle = await open(this.file, 'r');
    try {
      while (this.offset < info.size) {
        const buffer = Buffer.alloc(Math.min(CHUNK, info.size - this.offset));
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, this.offset);
        if (!bytesRead) break;
        this.offset += bytesRead;
        const data = Buffer.concat([this.rest, buffer.subarray(0, bytesRead)]);
        const end = data.lastIndexOf(10) + 1;
        this.rest = data.subarray(end);
        for (const line of data.toString('utf8', 0, end).split('\n')) {
          if (!line.trim()) continue;
          const event = parseEvent(line);
          if (event) this.waiting.push(event);
        }
      }
    } finally { await handle.close(); }
  }

  async applyUntil(limit) {
    if (!this.waiting.length) return;
    // By time, but a tool call always comes before its own result, whichever hook was faster.
    const result = new Map(this.waiting.filter((event) => event.toolUseId && event.hook !== 'PreToolUse').map((event) => [event.toolUseId, Date.parse(event.ts)]));
    const order = new Map(this.waiting.map((event) => [event, event.hook === 'PreToolUse' ? Math.min(Date.parse(event.ts), (result.get(event.toolUseId) ?? Infinity) - 0.5) : Date.parse(event.ts)]));
    this.waiting.sort((a, b) => order.get(a) - order.get(b));
    const later = this.waiting.findIndex((event) => Date.parse(event.ts) > limit);
    const due = this.waiting.splice(0, later < 0 ? this.waiting.length : later);
    for (const event of due) {
      const line = JSON.stringify(event); // before apply, so the log holds what was recorded
      Object.assign(event, readWords(this.dataDir, event)); // never part of the log
      if (this.engine.apply(event, Date.now()) && !this.saved.has(event.id)) this.unsaved.push({ event, line });
    }
    await this.save();
  }

  async save() {
    if (!this.recording || !this.unsaved.length) return;
    const bodies = new Map();
    for (const { event, line } of this.unsaved) {
      if (this.saved.has(event.id)) continue;
      if (!this.logs.has(event.sessionId)) this.logs.set(event.sessionId, `${event.ts.slice(0, 19).replaceAll(':', '-')}-${event.sessionId}.jsonl`);
      const file = this.logs.get(event.sessionId);
      bodies.set(file, `${bodies.get(file) ?? (this.broken.has(file) ? '\n' : '')}${line}\n`);
      this.saved.add(event.id);
    }
    this.unsaved = [];
    for (const [file, body] of bodies) {
      await appendFile(path.join(this.sessionsDir, file), body, { mode: 0o600 });
      this.broken.delete(file);
    }
  }

  /** The complete status now. `session` limits it to one session. */
  status(session = null) {
    const now = Date.now();
    const { command, ...live } = this.engine.snapshot(now, session);
    const { board, project, storiesDone, screenshots } = this.project;
    const mission = board.mission || command ? { sprint: null, goal: null, source: null, stage: null, ...board.mission, command } : null;
    return { generatedAt: new Date(now).toISOString(), ...live, project, board: { ...board, mission }, counts: { ...live.counts, storiesDone, screenshots } };
  }

  /** Sent every few seconds, so that a page can tell a quiet office from a dead connection. */
  alive() { return { at: new Date().toISOString(), projectReadAt: this.project.project.readAt, ok: !this.failing }; }

  hasSession(id) { return this.engine.sessions.has(id); }

  async publish() {
    const status = this.status();
    const { generatedAt, header: { runtimeSec, lastEventAgoSec, ...header }, counts: { eventsPerMinute, ...counts }, project: { readAt, ...project }, ...body } = status;
    const key = JSON.stringify([header, counts, project, body]);
    const now = Date.now();
    // Clocks tick all the time; that is not news. The event rate falls slowly, so it may wait.
    if (key === this.key && (eventsPerMinute === this.rate || now - this.sentAt < RATE_MS)) return;
    Object.assign(this, { key, rate: eventsPerMinute, sentAt: now });
    if (this.recording) {
      const file = path.join(this.dataDir, 'team-status.json');
      await writeFile(`${file}.new`, `${JSON.stringify(status, null, 2)}\n`, { mode: 0o600 });
      await rename(`${file}.new`, file); // readers never see half a file
    }
    this.emit('change', status);
  }
}
