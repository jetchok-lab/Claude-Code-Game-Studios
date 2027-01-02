// Reads the project board from the files that the studio's own commands write. Read-only.
// A source that does not exist gives null or an empty list, and is named in `missing`.
import { open, readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

export const EVIDENCE_DIR = 'production/qa/evidence';
export const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const SPRINT_FILE = 'production/sprint-status.yaml';
const LATEST = { decisions: 10, evidence: 50, checks: 20 };
const MAX_FILE = 2_000_000;

/** Studio status words -> the board's words. Anything else is shown as written. */
const STATUS = {
  backlog: 'backlog', 'ready-for-dev': 'backlog', 'not started': 'backlog', ready: 'backlog',
  'in-progress': 'in progress', 'in progress': 'in progress', review: 'review', 'in review': 'review',
  done: 'done', complete: 'done', blocked: 'blocked',
};
const boardStatus = (raw) => {
  const text = raw?.toLowerCase().trim();
  if (!text) return null;
  return STATUS[text] ?? STATUS[/^[a-z-]+( started| progress| review)?(?=\W|$)/.exec(text)?.[0]] ?? raw;
};

/** A filled-in value, or null for empty text and template placeholders such as `[sprint goal]`. */
const real = (value) => {
  const text = value?.trim();
  return !text || /^\[.*\]$/s.test(text) || text === 'null' || text === '~' ? null : text.slice(0, 200);
};
const isoDate = (value) => (/^\d{4}-\d{2}-\d{2}/.exec(value ?? '')?.[0] ?? null);

async function read(file) {
  try {
    const info = await stat(file);
    return info.isFile() && info.size <= MAX_FILE ? await readFile(file, 'utf8') : null;
  } catch { return null; }
}

/** Files below a folder as paths relative to it. Does not follow links. */
async function walk(dir, match, depth = 4) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => null);
  if (!entries) return null;
  const found = [];
  for (const entry of entries) {
    if (entry.isFile() && match(entry.name)) found.push(entry.name);
    else if (entry.isDirectory() && depth > 1) {
      for (const file of (await walk(path.join(dir, entry.name), match, depth - 1)) ?? []) found.push(`${entry.name}/${file}`);
    }
  }
  return found.sort();
}

const scalar = (text) => {
  const quoted = /^(["'])(.*?)\1\s*(?:#.*)?$/.exec(text.trim());
  return quoted ? quoted[2] : text.replace(/\s+#.*$/, '').trim();
};

/** Reads the flat layout of .claude/docs/templates/sprint-status.yaml. */
export function parseSprint(text) {
  const sprint = { stories: [] };
  let inStories = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const top = /^(\w+):\s*(.*)$/.exec(line);
    if (top) {
      inStories = top[1] === 'stories';
      if (!inStories) sprint[top[1]] = scalar(top[2]);
      continue;
    }
    const field = inStories && /^\s+(- )?\s*(\w+):\s*(.*)$/.exec(line);
    if (!field) continue;
    if (field[1]) sprint.stories.push({});
    if (sprint.stories.length) sprint.stories.at(-1)[field[2]] = scalar(field[3]);
  }
  return sprint;
}

const section = (text, heading) => {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^##\\s+${heading}\\s*$`, 'i').test(line));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,2}\s/.test(line));
  return rest.slice(0, end < 0 ? undefined : end).map((line) => line.trim()).find((line) => line && !line.startsWith('>')) ?? null;
};
const field = (text, name) => new RegExp(`^[>\\-\\s]*\\**${name}\\**:\\**[ \\t]*(.+)$`, 'im').exec(text)?.[1].replace(/\*/g, '').trim() ?? null;
const title = (text) => real(/^#\s+(.+)$/m.exec(text)?.[1]);

async function readSprint(root) {
  const text = await read(path.join(root, SPRINT_FILE));
  if (text !== null) {
    const sprint = parseSprint(text);
    const number = real(sprint.sprint);
    return {
      name: number && (/^\d+$/.test(number) ? `Sprint ${number}` : number), goal: real(sprint.goal), source: SPRINT_FILE,
      stories: sprint.stories.filter((story) => real(story.name) || real(story.id)).map((story) => ({
        id: real(story.id), name: real(story.name) ?? real(story.id), status: boardStatus(real(story.status)), owner: real(story.owner), file: real(story.file),
      })),
    };
  }
  // No status file. The newest sprint plan still names the sprint and its goal.
  const plans = (await walk(path.join(root, 'production/sprints'), (name) => /^sprint-.*\.md$/i.test(name), 1)) ?? [];
  const newest = (await stamp(path.join(root, 'production/sprints'), plans))[0];
  const plan = newest && (await read(path.join(root, 'production/sprints', newest.file)));
  return plan ? { name: title(plan), goal: real(section(plan, 'Sprint Goal')), source: `production/sprints/${newest.file}`, stories: null } : null;
}

/** Story files are the plan itself when the project works without sprints. */
async function readStoryFiles(root) {
  const files = ((await walk(path.join(root, 'production/epics'), (name) => /^story-.*\.md$/.test(name), 2)) ?? []).filter((file) => file.includes('/'));
  return Promise.all(files.map(async (file) => {
    const text = (await read(path.join(root, 'production/epics', file))) ?? '';
    return { id: null, name: title(text) ?? file, status: boardStatus(real(field(text, 'Status'))), owner: real(field(text, 'Owner')), file: `production/epics/${file}` };
  }));
}

/** Newest first, with the time each file was last changed. */
async function stamp(dir, files) {
  const list = await Promise.all(files.map(async (file) => {
    const info = await stat(path.join(dir, file)).catch(() => null);
    return info && { file, time: info.mtime.toISOString(), stamp: `${info.size}:${info.mtimeMs}`, size: info.size };
  }));
  return list.filter(Boolean).sort((a, b) => b.time.localeCompare(a.time));
}

async function readDecisions(root) {
  const dir = path.join(root, 'docs/architecture');
  const files = (await walk(dir, (name) => /^adr-.*\.md$/i.test(name), 2)) ?? [];
  const list = await Promise.all(files.map(async (file) => {
    const text = (await read(path.join(dir, file))) ?? '';
    return { title: title(text) ?? file, date: isoDate(section(text, 'Date')), status: real(section(text, 'Status')), file: `docs/architecture/${file}` };
  }));
  return list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.file.localeCompare(a.file)).slice(0, LATEST.decisions);
}

const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;
const number = (value) => (value !== null && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null);

/** Totals of a JUnit or NUnit results file, or null if it is neither. */
export function parseResults(text) {
  const nunit = /<test-run\b[^>]*>/.exec(text)?.[0];
  const tags = nunit ? [nunit] : /<testsuites\b[^>]*\stests="/.test(text) ? [/<testsuites\b[^>]*>/.exec(text)[0]] : text.match(/<testsuite\b[^>]*>/g);
  if (!tags) return null;
  const sum = (...names) => tags.reduce((total, tag) => total + (number(names.map((name) => attribute(tag, name)).find((value) => value !== null) ?? null) ?? 0), 0);
  const total = sum(...(nunit ? ['total', 'testcasecount'] : ['tests']));
  const failed = sum(...(nunit ? ['failed'] : ['failures'])) + (nunit ? 0 : sum('errors'));
  const seconds = sum(...(nunit ? ['duration'] : ['time']));
  const when = Date.parse((attribute(tags[0], nunit ? 'end-time' : 'timestamp') ?? '').replace(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d)Z?$/, '$1T$2Z'));
  return { total, failed, seconds: seconds || null, time: Number.isFinite(when) ? new Date(when).toISOString() : null };
}

async function readChecks(root) {
  const checks = [];
  const qa = path.join(root, 'production/qa');
  const smoke = (await walk(qa, (name) => /^smoke-.*\.md$/i.test(name), 1)) ?? [];
  for (const { file, time } of await stamp(qa, smoke)) {
    const verdict = /^#{2,3}\s*Verdict:\s*(PASS WITH WARNINGS|PASS|NOT ASSESSED|FAIL)\b/im.exec((await read(path.join(qa, file))) ?? '')?.[1].toUpperCase();
    checks.push({
      rule: 'Smoke check', result: { PASS: 'pass', 'PASS WITH WARNINGS': 'pass', FAIL: 'fail' }[verdict] ?? null,
      detail: verdict ?? null, time, durationSec: null, file: `production/qa/${file}`,
    });
  }
  for (const folder of ['reports', 'test-results']) {
    const dir = path.join(root, folder);
    const files = (await walk(dir, (name) => /\.xml$/i.test(name))) ?? [];
    for (const { file, time } of (await stamp(dir, files)).slice(0, LATEST.checks)) {
      const results = parseResults((await read(path.join(dir, file))) ?? '');
      if (!results) continue;
      checks.push({
        rule: `Automated tests (${file})`, result: results.failed ? 'fail' : results.total ? 'pass' : null, // no tests proves nothing
        detail: `${results.total - results.failed} of ${results.total} passed`, time: results.time ?? time, durationSec: results.seconds, file: `${folder}/${file}`,
      });
    }
  }
  return checks.sort((a, b) => b.time.localeCompare(a.time)).slice(0, LATEST.checks);
}

/**
 * Pass or fail of the newest picture: from the evidence document beside it that names the picture
 * (.claude/docs/templates/test-evidence.md). null without one, or while a criterion is not filled in.
 */
async function evidenceResult(dir, file) {
  const folder = path.join(dir, path.dirname(file));
  for (const name of ((await walk(folder, (entry) => /\.md$/i.test(entry), 1)) ?? []).slice(0, 50)) {
    const text = await read(path.join(folder, name));
    if (!text?.includes(path.basename(file))) continue;
    const results = text.split(/\r?\n/).filter((line) => /^\|\s*AC-/i.test(line) && !line.includes(path.basename(file)))
      .map((line) => line.split('|').map((cell) => cell.replace(/[*`]/g, '').trim().toUpperCase())).filter((cells) => cells.length >= 5).map((cells) => cells[3]);
    if (results.includes('FAIL')) return 'fail';
    if (results.length && results.every((result) => result === 'PASS')) return 'pass';
  }
  return null;
}

/** Pictures in the evidence folder, newest first. `total` is null without a folder. */
export async function readEvidence(root) {
  const dir = path.join(root, EVIDENCE_DIR);
  const images = await walk(dir, (name) => Object.hasOwn(IMAGE_TYPES, path.extname(name).toLowerCase()));
  const files = await stamp(dir, images ?? []);
  const evidence = files.slice(0, LATEST.evidence).map(({ file, time }) => ({ file, time, url: `/evidence/${file.split('/').map(encodeURIComponent).join('/')}` }));
  if (evidence.length) evidence[0].result = await evidenceResult(dir, evidence[0].file);
  return { files, evidence, total: images ? images.length : null };
}

/** True when the file really starts like a picture, so a half-written or renamed file does not count. */
export async function isPicture(root, file) {
  const handle = await open(path.join(root, EVIDENCE_DIR, file), 'r').catch(() => null);
  if (!handle) return false;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(12), 0, 12, 0);
    const head = buffer.toString('latin1', 0, bytesRead);
    return head.startsWith('\x89PNG\r\n\x1a\n') || head.startsWith('\xff\xd8\xff') || /^GIF8[79]a/.test(head) || /^RIFF[\s\S]{4}WEBP/.test(head);
  } catch { return false; } finally { await handle.close(); }
}

export async function readBoard(root) {
  const [sprint, storyFiles, decisions, pictures, checks] = await Promise.all([
    readSprint(root), readStoryFiles(root), readDecisions(root),
    readEvidence(root), readChecks(root),
  ]);
  const stories = sprint?.stories ?? storyFiles;
  const known = Boolean(sprint?.stories) || storyFiles.length > 0;
  const missing = [];
  if (!sprint) missing.push(`No sprint found (${SPRINT_FILE}, production/sprints/)`);
  if (!known) missing.push('No stories found (production/epics/*/story-*.md)');
  if (!decisions.length) missing.push('No architecture decisions found (docs/architecture/adr-*.md)');
  if (pictures.total === null) missing.push(`No evidence directory was found (${EVIDENCE_DIR}/)`);
  if (!checks.length) missing.push('No check results found (production/qa/smoke-*.md, reports/, test-results/)');
  return {
    board: {
      mission: sprint ? { sprint: sprint.name, goal: sprint.goal, source: sprint.source } : null,
      stories, decisions, checks, missing,
      evidence: pictures.evidence,
    },
    storiesDone: known ? stories.filter((story) => story.status === 'done').length : null,
    screenshots: pictures.total,
  };
}
