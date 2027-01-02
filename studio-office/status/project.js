// The project half of the status: studio files and the game's own documents in one answer.
// Everything here comes from files that were read just now. All of it is cleaned for display.
import { safeDocument } from '../hooks/sanitise.js';
import { readBoard } from './board.js';
import { readGame } from './game-project.js';

const LATEST_DECISIONS = 20;

/** The answer without a game repository: nothing is known. */
export const NO_PROJECT = (hint = null) => ({
  project: { name: null, version: null, updated: null, branch: null, engine: null, pillars: [], questions: null, source: null, found: false, hint, readAt: null },
  board: { mission: null, stories: [], decisions: [], risks: [], evidence: [], checks: [], missing: hint ? [hint] : [] },
  storiesDone: null, screenshots: null,
});

/** Cleans every text. Evidence keeps its file names, because they are also addresses. */
function clean(value, key) {
  if (key === 'evidence') return value;
  if (key === 'file' || key === 'source') return value && value.split('/').map((part) => safeDocument(part)).join('/');
  if (typeof value === 'string') return safeDocument(value);
  if (Array.isArray(value)) return value.map((item) => clean(item));
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, item]) => [name, clean(item, name)])) : value;
}

/** Studio files (sprint, stories, ADRs) are more precise than a roadmap, so they win where they exist. */
export async function readProject(root, otherCopies = 0) {
  try {
    const [{ board, storiesDone, screenshots }, game] = await Promise.all([readBoard(root), readGame(root)]);
    const fromStudio = storiesDone !== null;
    const stories = fromStudio ? board.stories : game.stories;
    const mission = board.mission ?? game.mission;
    const missing = [...board.missing, ...game.missing].filter((text) => !(/^No sprint/.test(text) && mission) && !(/^No stories/.test(text) && stories.length)
      && !(/^No architecture/.test(text) && game.decisions.length) && !(/^No decision log/.test(text) && board.decisions.length));
    if (otherCopies) missing.push(`Another copy of the game is on this computer; this is the one used last`);
    const decisions = [...board.decisions, ...game.decisions].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')).slice(0, LATEST_DECISIONS);
    return {
      project: { ...clean(game.project), found: true, hint: null, readAt: new Date().toISOString() },
      board: clean({ ...board, mission, stories, decisions, risks: game.risks, missing }),
      storiesDone: fromStudio ? storiesDone : stories.length ? stories.filter((story) => story.status === 'done').length : null,
      screenshots,
    };
  } catch (error) {
    return NO_PROJECT(`The game repository could not be read (${error.code ?? 'error'})`);
  }
}
