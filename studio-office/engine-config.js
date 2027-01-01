// Reads the project's selected engine. Read-only, and mirrors the lookup order of
// _yh_engine_name in .claude/hooks/yaml-helper.sh:
//   project.local.yaml -> project.yaml -> .claude/docs/technical-preferences.md
import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Engines that have a physical rack in the Engine Room. */
export const RACKS = ['godot', 'unity', 'unreal'];

/** Returns the `name:` value inside a top-level `engine:` block, or ''. */
export function engineNameFromYaml(text) {
  let inEngine = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    if (/^\S/.test(line)) {
      inEngine = /^engine\s*:\s*(#.*)?$/.test(line);
      continue;
    }
    const match = inEngine && line.match(/^\s+name\s*:\s*(.*)$/);
    if (match) {
      return match[1].replace(/\s+#.*$/, '').trim().replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  return '';
}

/** Returns the first word of the legacy `- **Engine**: X` line, or ''. */
export function engineNameFromPreferences(text) {
  const match = text.match(/^\s*[-*]?\s*\*{0,2}Engine\*{0,2}\s*:\s*(.*)$/im);
  const word = match ? match[1].replace(/\*/g, '').trim().split(/\s+/)[0] : '';
  return word.startsWith('[') ? '' : word;
}

/** Maps an engine name such as "Unreal Engine 5" to a rack id, or null. */
export function rackForEngine(name) {
  const lower = name.toLowerCase();
  return RACKS.find((rack) => lower.startsWith(rack)) ?? null;
}

/** Resolves { name, source, rack }. All three are null when no engine is set. */
export async function readEngine(projectRoot) {
  const sources = [
    ['project.local.yaml', engineNameFromYaml],
    ['project.yaml', engineNameFromYaml],
    ['.claude/docs/technical-preferences.md', engineNameFromPreferences],
  ];
  for (const [source, parse] of sources) {
    let text;
    try {
      text = await readFile(path.join(projectRoot, source), 'utf8');
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    const name = parse(text);
    if (name) return { name, source, rack: rackForEngine(name) };
  }
  return { name: null, source: null, rack: null };
}
