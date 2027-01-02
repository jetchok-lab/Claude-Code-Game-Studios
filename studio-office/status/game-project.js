// Reads what a game repository says about itself: title, pillars, roadmap, decisions, engine
// version. Read-only. Whatever is not written there is null, and nothing is worked out from hints.
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const MAX_FILE = 2_000_000;
const SPEC_FILES = ['docs/design/game_design.json', 'design/game_design.json', 'game_design.json'];
const DECISION_FILES = ['docs/design/DECISIONS.md', 'docs/DECISIONS.md', 'design/DECISIONS.md', 'DECISIONS.md'];
const RISK_DIR = 'production/risk-register';

async function read(root, file) {
  try {
    const info = await stat(path.join(root, file));
    return info.isFile() && info.size <= MAX_FILE ? await readFile(path.join(root, file), 'utf8') : null;
  } catch { return null; }
}
async function firstOf(root, files) {
  for (const file of files) {
    const text = await read(root, file);
    if (text !== null) return { file, text };
  }
  return null;
}
const words = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const list = (value) => (Array.isArray(value) ? value : []);

/** A roadmap status in the board's words, or null. Only the first words count: "Planned (approved in principle)" is planned. */
export function roadmapStatus(value) {
  const text = words(value)?.toLowerCase() ?? '';
  if (/^(completed|complete|done|finished)\b/.test(text)) return 'done';
  if (/^(in )?review\b/.test(text)) return 'review';
  if (/^in (progress|development)\b/.test(text)) return 'in progress';
  if (/^(planned|backlog|to do|todo|not started)\b/.test(text)) return 'backlog';
  return null;
}

/** "M6" alone says little, so the start of its description joins it. */
function taskName(step) {
  const name = words(step.step) ?? words(step.name) ?? words(step.title);
  if (!name) return null;
  const about = /^[A-Z]{1,3}\d+(\.\d+)*$/.test(name) ? words(step.delivers)?.split(/[:;]|\. |\s\(/)[0].replace(/\.$/, '') : null;
  return about ? `${name} ${about}` : name;
}

/** Tasks of every roadmap direction that has stages with steps, and the stage the work is in. */
export function readRoadmap(roadmap) {
  const stories = [];
  let current = null;
  for (const [key, direction] of Object.entries(roadmap ?? {})) {
    if (!/^direction/.test(key) || !Array.isArray(direction?.stages)) continue;
    for (const stage of direction.stages) {
      const steps = list(stage?.steps).map((step) => ({
        id: null, name: taskName(step ?? {}), status: roadmapStatus(step?.status), statusText: words(step?.status),
        owner: words(step?.owner), department: words(step?.department), stage: words(stage.stage) ?? words(stage.name), file: null,
      })).filter((step) => step.name);
      stories.push(...steps);
      // The first stage with unfinished steps, in a direction that is being developed.
      if (!current && roadmapStatus(direction.status) === 'in progress' && steps.some((step) => step.status !== 'done')) {
        current = { id: words(stage.stage), name: words(stage.name), goal: words(stage.done_when) ?? words(stage.goal) };
      }
    }
  }
  return { stories, current };
}

const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
const plain = (text) => text.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*`]/g, '').trim();

/** Rows of every Markdown table as { heading, row: { column: text } }. */
function tables(text) {
  const rows = [];
  let heading = '';
  let columns = null;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (/^#+\s/.test(line)) heading = line.replace(/^#+\s*/, '').trim();
    if (!/^\s*\|/.test(line)) { columns = null; return; }
    if (/^\s*\|[\s:|-]+$/.test(line)) return;
    if (/^\s*\|[\s:|-]+$/.test(lines[i + 1] ?? '')) { columns = cells(line).map((cell) => cell.toLowerCase()); return; }
    if (columns) rows.push({ heading, row: Object.fromEntries(cells(line).map((cell, n) => [columns[n] ?? n, cell])) });
  });
  return rows;
}

/** Decisions newest first, and the questions that the log lists as open. */
export function parseDecisions(text, file) {
  const rows = tables(text);
  const decisions = rows.map(({ row }, order) => ({ row, order })).filter(({ row }) => row.decision && /^\d{4}-\d{2}-\d{2}/.test(row.date ?? '')).map(({ row, order }) => {
    const bold = /^\*\*(.+?)\*\*/.exec(row.decision)?.[1].replace(/\.$/, '');
    const title = plain(bold ?? row.decision.split(/(?<=[a-z)])[.:;] /)[0]);
    return { order, title: row.id ? `${plain(row.id)} ${title}` : title, date: row.date.slice(0, 10), status: words(plain(row.status ?? '')), file };
  });
  decisions.sort((a, b) => b.date.localeCompare(a.date) || b.order - a.order);
  return {
    decisions: decisions.map(({ order, ...decision }) => decision),
    questions: rows.filter(({ heading, row }) => /\bopen\b/i.test(heading) && row.question).map(({ row }) => plain(row.question)),
  };
}

/** The engine and version that the game project itself was last saved with. */
export async function readGameEngine(root) {
  const godot = await read(root, 'project.godot');
  if (godot !== null) {
    const features = /^config\/features\s*=\s*PackedStringArray\((.*)\)/m.exec(godot)?.[1] ?? '';
    return { name: 'Godot', version: /"(\d+(?:\.\d+)+)"/.exec(features)?.[1] ?? null, source: 'project.godot' };
  }
  const unity = await read(root, 'ProjectSettings/ProjectVersion.txt');
  if (unity !== null) return { name: 'Unity', version: /^m_EditorVersion:\s*(\S+)/m.exec(unity)?.[1] ?? null, source: 'ProjectSettings/ProjectVersion.txt' };
  return null;
}

/** The checked-out branch, so that a side branch is not mistaken for the main plan. */
async function readBranch(root) {
  const head = await read(root, '.git/HEAD');
  return head === null ? null : /^ref: refs\/heads\/(.+)$/m.exec(head)?.[1].trim() ?? 'detached';
}

async function readRisks(root) {
  const files = (await readdir(path.join(root, RISK_DIR)).catch(() => [])).filter((file) => /\.md$/i.test(file) && !/^readme/i.test(file)).sort();
  const risks = await Promise.all(files.map(async (file) => {
    const text = (await read(root, `${RISK_DIR}/${file}`)) ?? '';
    return { title: words(/^#\s+(.+)$/m.exec(text)?.[1]), file: `${RISK_DIR}/${file}` };
  }));
  return risks.filter((risk) => risk.title && !/\[.*\]/.test(risk.title));
}

/** Everything above in one answer, with the names of the sources that are missing. */
export async function readGame(root) {
  const missing = [];
  const [spec, log, engine, branch, risks, name] = await Promise.all([
    firstOf(root, SPEC_FILES), firstOf(root, DECISION_FILES), readGameEngine(root), readBranch(root), readRisks(root),
    read(root, 'project.godot').then((text) => words(/^config\/name\s*=\s*"(.*)"/m.exec(text ?? '')?.[1])),
  ]);
  let design = null;
  if (spec) {
    try { design = JSON.parse(spec.text); } catch { missing.push(`${spec.file} is not valid JSON`); }
    if (design === null || typeof design !== 'object') design = null;
  } else missing.push(`No design specification found (${SPEC_FILES[0]})`);
  const concept = design?.high_concept ?? {};
  // A newer set of pillars names itself as the direction; the older list stays as reference.
  const pillars = [concept.direction_pillars?.pillars, concept.design_pillars, design?.pillars].map(list).find((found) => found.length) ?? [];
  const { stories, current } = readRoadmap(design?.roadmap);
  const { decisions, questions } = log ? parseDecisions(log.text, log.file) : { decisions: [], questions: null };
  if (!log) missing.push(`No decision log found (${DECISION_FILES[0]})`);
  if (!pillars.length) missing.push('No vision pillars found');
  if (!risks.length) missing.push(`No tracked risks found (${RISK_DIR}/)`);
  return {
    project: {
      name: words(design?.project?.name) ?? name, version: words(design?.project?.document_version), updated: words(design?.project?.last_updated), branch,
      engine: engine ?? null, pillars: pillars.map((pillar) => words(pillar?.name) ?? words(pillar)).filter(Boolean), questions, source: design ? spec.file : null,
    },
    mission: current ? { sprint: [current.id && `Stage ${current.id}`, current.name].filter(Boolean).join(': '), goal: current.goal, source: spec.file, stage: current.id ?? current.name } : null,
    stories, decisions, risks, missing,
  };
}
