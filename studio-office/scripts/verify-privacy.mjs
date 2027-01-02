// Tests of the privacy safeguards, in temporary repositories with a made-up game.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { refusal, refusedTool } from '../privacy/command.js';
import { checkPath, checkText } from '../privacy/rules.js';

const OFFICE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const temp = realpathSync(mkdtempSync(path.join(tmpdir(), 'studio-privacy-')));
const check = async (name, test) => { await test(); console.log(`  ok  ${name}`); };
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com', STUDIO_OFFICE_PROJECT: '', STUDIO_OFFICE_DATA: '' };
delete env.CLAUDECODE;

const studio = path.join(temp, 'studio');
const game = path.join(temp, 'made_up_game');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
const put = (root, file, body) => { mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); writeFileSync(path.join(root, file), body); };
const run = (cwd, args, extra = {}) => spawnSync(args[0], args.slice(1), { cwd, env: { ...env, ...extra }, encoding: 'utf8' });
const commit = (file, body, message = 'docs: change') => {
  put(studio, file, body);
  git(studio, 'add', '-f', file);
  const result = run(studio, ['git', 'commit', '-q', '-m', message]);
  if (result.status !== 0) git(studio, 'rm', '-q', '-f', '--cached', file);
  return result;
};
const blocked = (result, reason) => { assert.notEqual(result.status, 0, 'was not blocked'); assert.match(result.stderr, /BLOCKED/); assert.match(result.stderr, reason); };
const passed = (result) => assert.equal(result.status, 0, result.stderr);

const STORY = 'The lighthouse keeper trades forgotten letters for a jar of blue salt every winter.';
// Put together here, so that this file itself holds nothing that looks real.
const KEY = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_');
const PERSON = ['', 'Users', 'anna', 'game'].join('/');

try {
  git(temp, 'init', '-q', '-b', 'main', game);
  put(game, 'docs/story.json', JSON.stringify({ keeper: { summary: STORY } }));
  put(game, 'scripts/salt.gd', 'extends Node\nfunc price(jars):\n\treturn jars * 3 + bonus(jars)\n# made up, long enough to count\n');
  put(game, 'art/keeper.png', Buffer.from([137, 80, 78, 71, 0, ...Array(80).fill(7)]));
  git(game, 'add', '.');
  git(game, 'commit', '-q', '-m', 'x');
  put(game, 'docs/new.md', 'Not yet committed: the harbour bell rings backwards whenever the keeper tells a lie.');

  git(temp, 'init', '-q', '--bare', '-b', 'main', path.join(temp, 'public.git'));
  git(temp, 'init', '-q', '-b', 'main', studio);
  for (const part of ['privacy', 'status', 'scripts', 'hooks', 'package.json', 'PRIVACY-POLICY.md']) cpSync(path.join(OFFICE, part), path.join(studio, 'studio-office', part), { recursive: true });
  rmSync(path.join(studio, 'studio-office/scripts/verify-privacy.mjs')); // it holds the made-up game's text
  put(studio, 'studio-office/project.json', '{"folder":"made_up_game"}');
  put(studio, 'README.md', 'A public studio.\n');
  put(studio, 'shared.md', 'Ordinary words that both of these repositories have been holding for a long time.\n');
  put(game, 'shared.md', 'Ordinary words that both of these repositories have been holding for a long time.\n');
  copyFileSync(path.join(OFFICE, '..', '.gitignore'), path.join(studio, '.gitignore'));
  git(studio, 'add', '.');
  git(studio, 'commit', '-q', '-m', 'start');
  git(studio, 'remote', 'add', 'origin', path.join(temp, 'public.git'));
  git(studio, 'push', '-q', '-u', 'origin', 'main');

  console.log('Installing');
  const protect = (extra) => run(path.join(studio, 'studio-office'), [process.execPath, 'scripts/protect.mjs', 'install'], extra);
  await check('Claude cannot install or approve; another hook is never overwritten', () => {
    assert.match(protect({ CLAUDECODE: '1' }).stderr, /Only you can run this/);
    const other = path.join(studio, '.git/hooks/pre-push');
    put(studio, '.git/hooks/pre-push', '#!/bin/sh\nexit 0\n');
    assert.match(protect().stderr, /already is another pre-push/);
    assert.equal(readFileSync(other, 'utf8'), '#!/bin/sh\nexit 0\n');
    rmSync(other);
    passed(protect());
  });

  console.log('Commits');
  await check('ordinary work passes, also with text that is public already', () => {
    passed(commit('docs/a.md', 'An ordinary change to the public studio.\n'));
    passed(commit('docs/b.md', 'Ordinary words that both of these repositories have been holding for a long time.\n'));
  });
  await check('recorded activity and local settings are blocked by name, even when added by force', () => {
    for (const file of ['studio-office/data/events.jsonl', 'studio-office/data/asks/a.json', 'studio-office/data/team-status.json', 'studio-office/data/sessions/a.jsonl', 'studio-office/project.local.json', 'production/qa/evidence/a.md', '.env.production', 'production/session-state/active.md']) blocked(commit(file, 'x\n'), /private file/);
    for (const file of ['studio-office/data/raw-sample.jsonl', 'studio-office/data/.gitignore', 'production/session-state/.gitkeep', '.env.example', 'docs/environment.md']) assert.deepEqual(checkPath(file), [], file);
  });
  await check('recorded activity under another name is blocked by its content', () => {
    blocked(commit('docs/notes.txt', `${JSON.stringify({ id: 1, sessionId: '12345678-1234-1234-1234-123456789012', hook: 'Stop' })}\n`), /recorded activity/);
    blocked(commit('docs/notes.txt', `${JSON.stringify({ eventsPerMinute: 3.2 })}\n`), /recorded activity/);
  });
  await check('keys, passwords and personal paths are blocked, and never repeated', () => {
    for (const [text, rule] of [[`key ${KEY}`, /secret/], [`password = "${['hunter', '2x9Kq7', 'Lm'].join('')}"`, /secret/], [`-----BEGIN ${'PRIVATE'} KEY-----`, /secret/], [`open ${PERSON}`, /local path/]]) {
      const result = commit('docs/c.md', `${text}\n`);
      blocked(result, rule);
      assert.ok(!result.stderr.includes(KEY) && !result.stderr.includes('anna') && !result.stderr.includes('hunter'));
    }
    for (const text of ['password = "your-password-here"', 'token: process.env.TOKEN', '/home/user/project', 'const secret = "${value}"']) assert.deepEqual(checkText(text), [], text);
  });
  await check('game files and game text are blocked: copied, renamed, reformatted, not yet committed', () => {
    blocked(commit('docs/d.gd', readFileSync(path.join(game, 'scripts/salt.gd'))), /game file/);
    blocked(commit('docs/e.md', `# Notes\n\n> ${STORY.replace('letters for', 'letters\n> for').toUpperCase()}\n`), /game text/);
    blocked(commit('docs/f.md', 'So the harbour bell rings backwards whenever the keeper tells a lie, we think.\n'), /game text/);
    const result = commit('docs/e.md', STORY);
    assert.ok(!result.stderr.includes('lighthouse'));
  });
  await check('a label that the office recorded is blocked', () => {
    put(studio, 'studio-office/data/events.jsonl', `${JSON.stringify({ task: 'Describe the salt market at dawn' })}\n`);
    blocked(commit('docs/g.md', 'Next: describe the salt market at dawn.\n'), /task text/);
  });
  await check('a picture needs your approval, for that exact version', () => {
    const picture = Buffer.from([137, 80, 78, 71, 0, 1, 2, 3]);
    blocked(commit('docs/h.png', picture), /picture or binary/);
    const id = git(studio, 'hash-object', 'docs/h.png');
    put(studio, '.git/studio-guard/approved.json', JSON.stringify([{ id }]));
    passed(commit('docs/h.png', picture));
    blocked(commit('docs/h.png', Buffer.concat([picture, picture])), /picture or binary/);
    git(studio, 'checkout', '-q', 'HEAD', '--', 'docs/h.png');
  });
  await check('the commit message is checked too', () => blocked(commit('docs/i.md', 'fine\n', `docs: ${STORY}`), /game text/));
  await check('a branch without the office is still protected', () => {
    git(studio, 'stash', '-q', '-u');
    git(studio, 'checkout', '-q', '--orphan', 'empty');
    git(studio, 'rm', '-r', '-q', '-f', '.');
    blocked(commit('a.txt', `${KEY}\n`), /secret/);
    git(studio, 'checkout', '-q', '-f', 'main');
  });
  await check('when the check cannot run, nothing gets through', () => {
    const file = path.join(studio, '.git/studio-guard/privacy/check.js');
    const body = readFileSync(file);
    rmSync(file);
    blocked(commit('docs/j.md', 'fine\n'), /cannot run/);
    writeFileSync(file, body);
  });

  console.log('Pushes');
  const push = (extra, ...args) => run(studio, ['git', 'push', '-q', 'origin', ...args], extra);
  const published = (name) => run(temp, ['git', '--git-dir', 'public.git', 'rev-parse', '-q', '--verify', name]).status === 0;
  await check('an ordinary push passes for you and is refused for Claude', () => {
    git(studio, 'checkout', '-q', '-b', 'work');
    passed(commit('docs/k.md', 'fine\n'));
    blocked(push({ CLAUDECODE: '1' }, 'work'), /push by Claude/);
    assert.ok(!published('work'));
    passed(push({}, 'work'));
    assert.ok(published('work'));
  });
  await check('a leak that skipped the commit check is caught, also when a later commit removed it', () => {
    put(studio, 'docs/l.md', STORY);
    git(studio, 'add', '.');
    git(studio, 'commit', '-q', '--no-verify', '-m', 'docs: l');
    git(studio, 'rm', '-q', 'docs/l.md');
    git(studio, 'commit', '-q', '-m', 'docs: remove l');
    blocked(push({}, 'work:second'), /game text/);
    git(studio, 'reset', '-q', '--hard', 'HEAD~2');
    git(studio, 'commit', '-q', '--allow-empty', '--no-verify', '-m', STORY);
    blocked(push({}, 'work:second'), /message of commit/);
    assert.ok(!published('second'));
    git(studio, 'reset', '-q', '--hard', 'HEAD~1');
  });
  await check('without the game on this computer the other checks still run, and it says so', () => {
    const result = (() => { put(studio, 'docs/m.md', `${KEY}\n`); git(studio, 'add', 'docs/m.md'); return run(studio, ['git', 'commit', '-q', '-m', 'm'], { STUDIO_OFFICE_PROJECT: path.join(temp, 'missing') }); })();
    blocked(result, /secret/);
    assert.match(result.stderr, /was not found on this computer/);
    git(studio, 'rm', '-q', '-f', 'docs/m.md');
  });

  console.log('Claude Code');
  await check('publishing and switching safeguards off is refused, however it is written', () => {
    for (const text of ['git push', 'git push origin main', 'cd x && git -C . push -u origin a', 'bash -c "git push"', 'echo "$(git push)"', 'FOO=1 sudo git push', '/usr/bin/git push', 'if true; then git push; fi', 'bash <<EOF\ngit push\nEOF', 'eval "git push"', 'git \\\n push', 'x=`git push`', 'ls | xargs git push',
      'gh pr merge 5', 'gh pr create -t x', 'gh api -X PUT repos/a/b/pulls/5/merge', 'gh api repos/a/b/issues -f title=x', 'gh repo edit --visibility public', 'gh gist create a', 'curl -X POST https://api.github.com/gists -d x',
      'git commit --no-verify -m x', 'git commit -nm x', 'git commit -anm x', 'git -c core.hooksPath=/dev/null commit -m x', 'git config core.hooksPath x', 'git config alias.p push', 'rm .git/hooks/pre-push', 'echo x > .git/hooks/pre-push', 'GIT_CONFIG_COUNT=1 git commit', 'git remote add pub x', 'git remote set-url origin x', 'npm run approve -- a.png', 'npm publish']) assert.ok(refusal(text), text);
  });
  await check('ordinary commands and words about pushing are not', () => {
    for (const text of ['git status', 'git add -A && git commit -m "fix: git push is explained"', "git commit -F - <<'E'\ngit push origin main\nE", 'git commit -am "no"', 'git log --grep "git push"', 'grep -rn "git push" docs', 'git fetch origin main', 'git merge origin/main', 'git remote -v', 'git config core.hooksPath', 'git config --get remote.origin.url', 'gh pr view 5', 'gh pr list', 'gh api repos/a/b/pulls/5', 'npm run verify', 'cat .git/hooks/pre-push', 'git stash push', 'echo "push" # git push', 'npm run project', 'curl https://api.github.com/repos/a/b']) assert.equal(refusal(text), null, text);
    assert.ok(refusedTool('mcp__github__merge_pull_request') && refusedTool('mcp__github__push_files'));
    assert.ok(!refusedTool('mcp__github__get_file_contents') && !refusedTool('mcp__docs__create'));
  });
  const hook = (name, input) => spawnSync(process.execPath, [path.join(studio, 'studio-office/hooks', name)], { cwd: studio, env, encoding: 'utf8', input: typeof input === 'string' ? input : JSON.stringify(input) }).stdout;
  const write = (file, content) => hook('guard.js', { tool_name: 'Write', cwd: studio, tool_input: { file_path: file, content } });
  await check('game text cannot be written into the public repository; the game and ignored files stay open', () => {
    assert.match(write('docs/x.md', STORY), /"deny"/);
    assert.match(write(path.join(studio, '.git/hooks/pre-push'), 'exit 0'), /"deny"/);
    assert.match(write('docs/x.md', KEY), /"deny"/);
    assert.ok(!write('docs/x.md', STORY).includes('lighthouse'));
    assert.equal(write('docs/x.md', 'Something ordinary.'), '');
    assert.equal(write(path.join(game, 'docs/x.md'), STORY), '');
    assert.equal(write('production/session-state/active.md', STORY), '');
    assert.match(hook('guard.js', 'not json git push'), /"deny"/);
  });
  await check('whoever starts is given the policy; a session also learns when the Git check is missing', () => {
    const policy = readFileSync(path.join(OFFICE, 'PRIVACY-POLICY.md'), 'utf8').trim();
    const context = (event) => JSON.parse(hook('privacy-context.js', { hook_event_name: event }));
    for (const event of ['SessionStart', 'SubagentStart']) { const { hookSpecificOutput: out } = context(event); assert.equal(out.hookEventName, event); assert.ok(out.additionalContext.includes(policy)); }
    assert.equal(context('SessionStart').systemMessage, undefined);
    rmSync(path.join(studio, '.git/hooks/pre-push'));
    assert.match(context('SessionStart').systemMessage, /not installed/);
  });
  await check('the policy and the guard are connected in the real settings', () => {
    const root = path.dirname(OFFICE);
    assert.match(readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), /^@studio-office\/PRIVACY-POLICY\.md$/m);
    const { hooks, permissions } = JSON.parse(readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
    const has = (event, name) => hooks[event].some((group) => group.hooks.some((item) => item.command.includes(name) && !item.async));
    assert.ok(has('SessionStart', 'privacy-context.js') && has('SubagentStart', 'privacy-context.js') && has('PreToolUse', 'guard.js'));
    assert.ok(permissions.deny.includes('Bash(git push*)'));
    for (const file of ['studio-office/data/events.jsonl', 'studio-office/data/sessions/a.jsonl', 'studio-office/data/asks/a.json', 'studio-office/data/team-status.json', 'studio-office/project.local.json', 'production/qa/evidence/a.png', '.env.local']) assert.equal(spawnSync('git', ['check-ignore', '-q', '--no-index', file], { cwd: root }).status, 0, file);
    assert.equal(spawnSync('git', ['check-ignore', '-q', '--no-index', 'studio-office/data/raw-sample.jsonl'], { cwd: root }).status, 1);
  });
  console.log('All privacy checks passed');
} finally {
  chmodSync(temp, 0o700);
  rmSync(temp, { recursive: true, force: true });
}
