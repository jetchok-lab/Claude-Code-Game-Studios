// What is private on this computer: the game's files, and the labels the office recorded.
// Nothing read here is ever printed or stored.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

export const RUN = 8; // this many words in a row are a copy, not a coincidence
const MAX_TEXT = 1024 * 1024;
const SKIP = /\.(import|uid|tscn|tres|cfg|godot|lock|svg)$|(^|\/)(addons|node_modules)\//; // made by tools, alike in every project

export const git = (cwd, args, options = {}) => execFileSync('git', args, { cwd, maxBuffer: 1 << 30, stdio: ['pipe', 'pipe', 'ignore'], ...options });
export const isBinary = (buffer) => buffer.subarray(0, 8000).includes(0);
export const words = (text) => text.toLowerCase().match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu) ?? [];

/** Every run of RUN words that says something: not "0 0 0 0" or "a b a b". */
export function runs(text) {
  const all = words(text);
  const found = new Set();
  for (let i = 0; i + RUN <= all.length; i += 1) {
    const run = all.slice(i, i + RUN);
    if (new Set(run).size >= 6 && run.filter((word) => /\p{L}/u.test(word)).length >= 5) found.add(run.join(' '));
  }
  return found;
}

/** Objects of a repository by id: Map of sha -> { type, body }. */
export function objects(cwd, shas) {
  const result = new Map();
  if (!shas.length) return result;
  const out = git(cwd, ['cat-file', '--batch'], { input: `${shas.join('\n')}\n` });
  for (let at = 0; at < out.length;) {
    const end = out.indexOf(10, at);
    const [sha, type, size] = out.subarray(at, end).toString().split(' ');
    at = end + 1;
    if (type === 'missing') continue;
    result.set(sha, { type, body: out.subarray(at, at + Number(size)) });
    at += Number(size) + 1;
  }
  return result;
}

/** Runs of words in the files of one commit that is public already. */
export function publicRuns(cwd, commit) {
  const shas = git(cwd, ['ls-tree', '-r', '-z', commit]).toString().split('\0').filter((line) => line && !SKIP.test(line.split('\t')[1])).map((line) => line.split(/[ \t]/)[2]);
  const found = new Set();
  for (const { body } of objects(cwd, [...new Set(shas)]).values()) if (body.length < MAX_TEXT && !isBinary(body)) for (const run of runs(body.toString())) found.add(run);
  return found;
}

/** Short texts the office recorded: what agents were asked to do, and open questions. */
function recordedLabels(data) {
  const labels = new Set();
  const read = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };
  const list = (folder) => { try { return readdirSync(path.join(data, folder)).map((name) => path.join(data, folder, name)); } catch { return []; } };
  for (const file of [path.join(data, 'events.jsonl'), ...list('sessions'), ...list('asks')]) {
    for (const [, text] of read(file).matchAll(/"(?:task|question|notice)":"((?:[^"\\]|\\.)*)"/g)) {
      const label = words(text);
      if (label.length >= 5 && new Set(label).size >= 5) labels.add(label.join(' '));
    }
  }
  return labels;
}

/** `root` is the game's folder or null. */
export function privateText(root, data) {
  const found = new Set();
  const names = new Set();
  const local = new Set(); // ids of files that Git does not hold yet
  if (root) {
    const files = git(root, ['ls-files', '-z', '-c', '-o', '--exclude-standard']).toString().split('\0').filter(Boolean);
    const here = files.filter((file) => { try { return statSync(path.join(root, file)).isFile(); } catch { return false; } });
    for (const sha of git(root, ['hash-object', '--no-filters', '--stdin-paths'], { input: here.map((file) => `${path.join(root, file)}\n`).join('') }).toString().split('\n')) local.add(sha);
    for (const file of here) {
      names.add(path.basename(file));
      if (SKIP.test(file) || statSync(path.join(root, file)).size > MAX_TEXT) continue;
      const body = readFileSync(path.join(root, file));
      if (!isBinary(body)) for (const run of runs(body.toString())) found.add(run);
    }
  }
  return {
    names,
    labels: recordedLabels(data),
    runs: found,
    /** Which of these blob ids the game's repository holds, now or at any time in its history. */
    copies(shas) {
      if (!root || !shas.length) return new Set();
      const held = git(root, ['cat-file', '--batch-check'], { input: `${shas.join('\n')}\n` }).toString().split('\n').filter((line) => / blob \d+$/.test(line)).map((line) => line.split(' ')[0]);
      return new Set([...held, ...shas.filter((sha) => local.has(sha))]);
    },
  };
}
