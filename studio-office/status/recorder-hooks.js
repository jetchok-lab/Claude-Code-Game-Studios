// The office's hook entries from .claude/settings.json (recorder and privacy guard), for a session that starts in another
// folder. They are passed to that one session and written nowhere.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Settings with only those entries in them. `repository` replaces $CLAUDE_PROJECT_DIR, which would be the other folder. */
export async function recorderSettings(repository) {
  if (/["$`\\\n]/.test(repository)) throw new Error(`The folder name ${repository} holds a character that is not safe in a command`);
  const { hooks } = JSON.parse(await readFile(path.join(repository, '.claude/settings.json'), 'utf8'));
  const own = Object.entries(hooks).map(([event, groups]) => [event, groups.map((group) => ({
    ...group, hooks: group.hooks.filter((hook) => hook.command?.includes('/studio-office/hooks/')).map((hook) => ({ ...hook, command: hook.command.replaceAll('$CLAUDE_PROJECT_DIR', repository) })),
  })).filter((group) => group.hooks.length)]).filter(([, groups]) => groups.length);
  if (!own.length) throw new Error('No recorder entries found in .claude/settings.json');
  return { hooks: Object.fromEntries(own) };
}
