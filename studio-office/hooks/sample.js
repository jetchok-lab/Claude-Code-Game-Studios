// Development tool, not registered as a hook by default. Shows which fields Claude Code
// really sends. It stores the shape of a payload, never its text: every string becomes
// its length, and only fixed vocabulary such as event, tool and agent names stays readable.
// Use: register `node studio-office/hooks/sample.js` for an event, then read the output file.
import { appendFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'raw-sample.jsonl');
const READABLE = new Set(['hook_event_name', 'tool_name', 'agent_type', 'subagent_type', 'notification_type', 'source', 'permission_mode', 'status', 'type', 'reason']);
const WORD = /^[\w :.-]{0,48}$/;

function shape(value, key = '', depth = 0) {
  if (typeof value === 'string') return READABLE.has(key) && WORD.test(value) ? value : `<string ${value.length}>`;
  if (typeof value === 'number') return '<number>';
  if (typeof value !== 'object' || value === null) return value;
  if (depth > 4) return '<nested>';
  if (Array.isArray(value)) return value.slice(0, 2).map((item) => shape(item, key, depth + 1));
  return Object.fromEntries(Object.entries(value).slice(0, 40).map(([k, v]) => [WORD.test(k) ? k : '<key>', shape(v, k, depth + 1)]));
}

try {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  mkdirSync(path.dirname(OUT), { recursive: true });
  appendFileSync(OUT, `${JSON.stringify(shape(JSON.parse(Buffer.concat(chunks).toString('utf8'))))}\n`);
} catch { /* a sampler must never disturb Claude Code */ }
process.exitCode = 0;
