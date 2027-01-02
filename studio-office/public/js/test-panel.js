// Hidden panel for trying the animations. Press T to open or close it. Closing it
// puts everybody back into their real state.
import * as agents from '../agents.js';

const LINES = ['Build is green.', 'Can you check this?', 'Pushed the new level.', 'Coffee, then bugs.', 'お疲れさまです！'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function createTestPanel(office, labels, onClose) {
  const roster = agents.list();
  const panel = document.createElement('section');
  panel.id = 'test-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'Animation test panel');
  const title = document.createElement('h2');
  const role = document.createElement('p');
  const grid = document.createElement('div');
  const report = document.createElement('p');
  report.setAttribute('role', 'status');
  const speed = document.createElement('p');
  setInterval(() => { if (!panel.hidden) speed.textContent = `Speed: ${office.fps ? `${Math.round(office.fps)} frames a second` : '—'}`; }, 1000);
  panel.append(title, role, grid, report, speed);
  document.body.append(panel);

  let agent = null;
  const choose = () => {
    agent = pick(roster.filter((a) => a.id !== agent?.id));
    title.textContent = agent.displayName;
    role.textContent = `Desk: ${agent.deskId}`;
    report.textContent = '';
    labels.chosen = agent.id;
  };
  const otherDesk = () => pick(roster.filter((a) => a.id !== agent.id));
  const walk = async (carry) => {
    const who = agent;
    const target = otherDesk();
    report.textContent = `Walking to ${target.displayName}`;
    const { arrived } = await agents.walkTo(who.id, target.deskId, { carry });
    if (who === agent) report.textContent = arrived ? `Arrived at ${target.displayName}` : 'Walk interrupted';
  };
  const folderColor = () => office.departments.find((d) => d.id === agent.department)?.color ?? '#D9A94E';
  const actions = [
    ['Idle', () => agents.setState(agent.id, 'idle')],
    ['Typing', () => agents.setState(agent.id, 'working')],
    ['Stand', () => agents.play(agent.id, 'stand')],
    ['Walk', () => walk(null)],
    ['Sit down', () => agents.returnToDesk(agent.id)],
    ['Carry', () => walk(folderColor())],
    ['Raise hand', () => agents.setState(agent.id, 'waiting')],
    ['Sleep', () => agents.play(agent.id, 'sleep')],
    ['Celebrate', () => agents.setState(agent.id, 'done')],
    ['Speech bubble', () => agents.say(agent.id, pick(LINES), 5)],
    ['Focus agent', () => agents.focus(agent.id)],
    ['Another agent', choose],
  ];
  for (const [label, act] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => {
      report.textContent = '';
      act();
      button.blur(); // keep the number keys and T for the camera and the panel
    });
    grid.append(button);
  }

  window.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 't' || event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
    panel.hidden = !panel.hidden;
    if (panel.hidden) {
      labels.chosen = null;
      onClose();
    } else if (agent) labels.chosen = agent.id;
    else choose();
  });
}
