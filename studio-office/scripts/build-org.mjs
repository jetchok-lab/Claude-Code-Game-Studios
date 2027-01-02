// Builds org.json from the agent files and the studio documentation, then prints it.
//   node scripts/build-org.mjs           write org.json
//   node scripts/build-org.mjs --check   fail if org.json is out of date
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DEPARTMENTS } from '../public/js/roster.js';
import { computeDesks } from '../public/js/layout.js';

const OFFICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.dirname(OFFICE);
const AGENTS = '.claude/agents';
const ROSTER_DOC = '.claude/docs/agent-roster.md';
export const ORG_FILE = path.join(OFFICE, 'org.json');

const WORDS = {
  ai: 'AI', qa: 'QA', ux: 'UX', ui: 'UI', ue: 'UE', gas: 'GAS', umg: 'UMG', dots: 'DOTS',
  gdscript: 'GDScript', csharp: 'C#', gdextension: 'GDExtension', devops: 'DevOps',
};
const displayName = (id) => id.split('-').map((w) => WORDS[w] ?? w[0].toUpperCase() + w.slice(1)).join(' ');

function frontmatter(text, file) {
  const block = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!block) throw new Error(`${file} has no frontmatter`);
  const get = (key) => {
    const line = block[1].match(new RegExp(`^${key}:\\s*(.*)$`, 'm'));
    return line ? line[1].trim().replace(/^(["'])(.*)\1$/, '$2') : '';
  };
  return { name: get('name'), description: get('description'), model: get('model') || 'inherit' };
}

/** First sentence of the description. */
function oneLineRole(description) {
  const first = description.split(/\.\s/)[0].replace(/\.$/, '');
  return first[0].toUpperCase() + first.slice(1);
}

/** Tier per agent id, from the headings and tables in agent-roster.md. */
function tiersFromDoc(doc) {
  const tiers = new Map();
  let tier = null;
  for (const line of doc.split(/\r?\n/)) {
    const heading = line.match(/^##\s+(.*)$/);
    if (heading) {
      const number = heading[1].match(/^Tier (\d)/);
      tier = number ? Number(number[1]) : /^Engine-Specific/.test(heading[1]) ? 'engine' : null;
    }
    const row = tier && line.match(/^\|\s*`([a-z0-9-]+)`\s*\|/);
    if (row) tiers.set(row[1], tier);
  }
  return tiers;
}

const PLAIN = (text) => text.replace(/[*#]/g, '');

/** Agent ids in the paragraph or list that follows "Reports to:". A "(via x)" manager comes first. */
function managersFromFile(text, known) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((line) => /^Reports to:/.test(PLAIN(line).trim()));
  if (at < 0) return [];
  const first = PLAIN(lines[at]).trim();
  const block = [first];
  if (/^Reports to:\s*$/.test(first)) {
    for (const line of lines.slice(at + 1)) {
      if (!/^\s*-\s/.test(line)) break;
      block.push(line);
    }
  }
  const joined = block.join('\n');
  const ids = [...joined.matchAll(/`([a-z0-9-]+)`/g)].map((m) => m[1]).filter((id) => known.has(id));
  const via = joined.match(/via `([a-z0-9-]+)`/)?.[1];
  return [...new Set(via ? [via, ...ids] : ids)];
}

/** Agent ids listed under "Delegates to:". */
function delegatesFromFile(text, known) {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((line) => /^Delegates to:\s*$/.test(PLAIN(line).trim()));
  const ids = [];
  if (at < 0) return ids;
  for (const line of lines.slice(at + 1)) {
    if (!line.trim()) break;
    const id = line.match(/^\s*-\s*`([a-z0-9-]+)`/)?.[1];
    if (id && known.has(id)) ids.push(id);
  }
  return ids;
}

export async function buildOrg() {
  const files = (await readdir(path.join(ROOT, AGENTS))).filter((f) => f.endsWith('.md')).sort();
  const agents = await Promise.all(files.map(async (file) => {
    const text = await readFile(path.join(ROOT, AGENTS, file), 'utf8');
    return { id: file.slice(0, -3), file: `${AGENTS}/${file}`, text, ...frontmatter(text, file) };
  }));
  const known = new Set(agents.map((a) => a.id));
  const tiers = tiersFromDoc(await readFile(path.join(ROOT, ROSTER_DOC), 'utf8'));
  const desks = new Map(computeDesks().filter((d) => d.agent).map((d) => [d.agent, d]));
  const leads = new Map(DEPARTMENTS.map((d) => [d.id, d.lead]));
  const issues = [];

  // Who names whom under "Delegates to". Specialists' own engine lead or department lead wins over a director.
  const delegators = new Map();
  for (const agent of agents) {
    for (const id of delegatesFromFile(agent.text, known)) {
      delegators.set(id, [...(delegators.get(id) ?? []), agent]);
    }
  }
  const rank = (id) => ({ engine: 0, 3: 0, 2: 1, 1: 2 }[tiers.get(id)] ?? 3);

  const list = agents.map((agent) => {
    const { id } = agent;
    if (agent.name !== id) issues.push(`${agent.file}: frontmatter name "${agent.name}" differs from the file name`);
    const tier = tiers.get(id) ?? null;
    if (tier === null) issues.push(`${id}: no tier in ${ROSTER_DOC}`);
    const desk = desks.get(id) ?? null;
    if (!desk) issues.push(`${id}: no desk in the office`);
    const department = desk?.department ?? null;

    let managers = managersFromFile(agent.text, known);
    let source = 'documented';
    let evidence = agent.file;
    if (!managers.length && delegators.has(id)) {
      const by = [...delegators.get(id)].sort((a, b) => rank(a.id) - rank(b.id));
      managers = by.map((a) => a.id);
      evidence = by[0].file;
    }
    if (!managers.length) {
      evidence = null;
      const lead = leads.get(department);
      if (tier === 1) source = 'top-level';
      else if (lead && lead !== id) { managers = [lead]; source = 'inferred'; }
      else { source = 'unresolved'; issues.push(`${id}: no manager could be found`); }
    }
    return {
      id,
      displayName: displayName(id),
      tier,
      department,
      reportsTo: managers[0] ?? null,
      reportsToSource: source,
      reportsToEvidence: evidence,
      alsoReportsTo: managers.slice(1),
      model: agent.model,
      oneLineRole: oneLineRole(agent.description),
      deskId: desk?.id ?? null,
    };
  });
  for (const id of desks.keys()) if (!known.has(id)) issues.push(`desk ${id} belongs to an agent that does not exist`);
  return { generatedBy: 'studio-office/scripts/build-org.mjs', agents: list, issues };
}

export const serialise = (org) => `${JSON.stringify(org, null, 2)}\n`;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const org = await buildOrg();
  const columns = ['id', 'tier', 'department', 'reportsTo', 'reportsToSource', 'model', 'deskId'];
  const cell = (agent, key) => String(agent[key] ?? '-');
  const widths = columns.map((key) => Math.max(key.length, ...org.agents.map((a) => cell(a, key).length)));
  const print = (values) => console.log(values.map((v, i) => v.padEnd(widths[i])).join('  '));
  print(columns);
  print(widths.map((w) => '-'.repeat(w)));
  for (const agent of org.agents) print(columns.map((key) => cell(agent, key)));
  console.log(`\n${org.agents.length} agents, ${org.issues.length} issues`);
  for (const issue of org.issues) console.log(`ISSUE ${issue}`);

  if (process.argv.includes('--check')) {
    const current = await readFile(ORG_FILE, 'utf8').catch(() => '');
    if (current !== serialise(org)) {
      console.error('org.json is out of date. Run: npm run org');
      process.exit(1);
    }
  } else {
    await writeFile(ORG_FILE, serialise(org));
    console.log('Wrote org.json');
  }
}
