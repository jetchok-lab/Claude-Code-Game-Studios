// Name labels, speech bubbles and small symbols above people's heads. They are HTML on
// top of the 3D picture, so text stays sharp at every zoom and always faces the viewer.
import * as THREE from 'three';

const IDLE_MIN_SCALE = 25; // pixels per world unit; below this, idle labels are hidden
const ROW = 1.12; // how far a label moves up to make room, in label heights
const LAYOUT_SECONDS = 0.2;
const _v = new THREE.Vector3();
const IDLE = '#8A94A6';
const TOOL_SECONDS = 1.5;
const RING_SECONDS = 600;
const icon = (shapes) => `<svg viewBox="0 0 24 24" aria-hidden="true">${shapes}</svg>`;
const ICONS = {
  pencil: icon('<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M13.5 6.5l4 4"/>'),
  magnifier: icon('<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5.5 5.5"/>'),
  terminal: icon('<rect x="3" y="4.5" width="18" height="15" rx="2"/><path d="M7 9.5l3 2.5-3 2.5M12.5 15H17"/>'),
  globe: icon('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17"/>'),
  puzzle: icon('<path d="M4 8h5.2a2.4 2.4 0 1 1 4.6 0H19v4.7a2.4 2.4 0 1 0 0 4.6V20H4z"/>'),
};

const element = (tag, className, parent, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  parent?.append(node);
  return node;
};

export class Labels {
  constructor(office, cast, agents) {
    this.office = office;
    this.cast = cast;
    this.root = element('div', '', document.body);
    this.root.id = 'labels';
    const colors = new Map(office.departments.map((d) => [d.id, d.color]));
    this.items = agents.filter(({ id }) => cast.actors.has(id)).map((agent) => {
      const node = element('div', 'person', this.root);
      node.style.setProperty('--dept', colors.get(agent.department) ?? '#D9A94E');
      node.style.setProperty('--status', IDLE);
      node.dataset.agent = agent.id;
      const bubble = element('div', 'bubble', node);
      const symbol = element('div', 'symbol', node);
      const pill = element('div', 'pill', node);
      element('span', 'name', pill, agent.displayName);
      const ring = element('span', 'ring', pill);
      element('span', 'dot', ring);
      const tool = element('div', 'tool', node);
      pill.title = agent.oneLineRole;
      return {
        id: agent.id, node, pill, bubble, symbol, ring, tool, since: null, toolUntil: 0, state: 'idle', rank: agent.tier === 1 ? 2 : agent.tier === 2 ? 1 : 0,
        width: 0, height: 0, lift: 0, liftGoal: 0, mode: '', x: 0, y: 0, quietAt: 0, kind: '',
      };
    });
    this.byId = new Map(this.items.map((item) => [item.id, item]));
    this.signs = [];
    office.scene.traverse((node) => { if (node.name.startsWith('sign:')) this.signs.push(node); });
    this.hovered = null; // the agent under the pointer
    this.chosen = null; // the agent the camera or the test panel is on
    this.sinceLayout = Infinity;
    this.measure();
    document.fonts?.ready.then(() => this.measure());
  }

  measure() {
    for (const item of this.items) {
      item.width = item.pill.offsetWidth;
      item.height = item.pill.offsetHeight;
    }
  }

  show(id, { state, color, label, since = null }) {
    const item = this.byId.get(id);
    item.since = since === null ? null : Date.parse(since);
    this.turnRing(item);
    if (item.state === state) return;
    item.state = state;
    item.node.style.setProperty('--status', color);
    item.node.dataset.state = state;
    item.pill.setAttribute('aria-label', `${id}: ${label}`);
    this.sinceLayout = Infinity;
  }

  /** The ring round the dot fills during the first ten minutes of work, then stays full. */
  turnRing(item) {
    const share = item.since === null ? 0 : Math.min(1, Math.max(0, (Date.now() - item.since) / 1000 / RING_SECONDS));
    item.ring.style.setProperty('--full', `${(share * 360).toFixed(0)}deg`);
    item.ring.classList.toggle('on', item.since !== null);
  }

  tool(id, icon) {
    const item = this.byId.get(id);
    item.tool.innerHTML = ICONS[icon]; // fixed drawings from this file
    item.tool.classList.remove('on');
    void item.tool.offsetWidth; // restarts the little jump
    item.tool.classList.add('on');
    item.toolUntil = this.cast.now + TOOL_SECONDS;
  }

  say(id, text, seconds, tone = '') {
    const item = this.byId.get(id);
    if (!text) { item.quietAt = item.quietAt && -1; return; }
    item.bubble.dataset.tone = tone;
    item.bubble.textContent = text;
    item.node.classList.add('talking');
    item.quietAt = this.cast.now + seconds;
    this.sinceLayout = Infinity;
  }

  /** Symbol that belongs to what the person is doing: raised hand, asleep or cheering. */
  setSymbol(item, kind) {
    if (item.kind === kind) return;
    item.kind = kind;
    item.symbol.className = `symbol ${kind}`;
    const content = { raise: ['?'], sleep: ['Z', 'z', 'z'], cheer: ['', '', '', '', '', ''] }[kind] ?? [];
    item.symbol.replaceChildren(...content.map((text) => element('i', '', null, text)));
    this.sinceLayout = Infinity;
  }

  update(delta) {
    const { camera } = this.office;
    const width = window.innerWidth;
    const height = window.innerHeight;
    const pixels = camera.zoom * height / (camera.top - camera.bottom); // per world unit
    const scale = Math.min(1.2, Math.max(0.74, pixels / 46));
    this.sinceRing = (this.sinceRing ?? 0) + delta;
    if (this.sinceRing > 1) {
      this.sinceRing = 0;
      for (const item of this.items) if (item.since !== null) this.turnRing(item);
    }
    for (const item of this.items) {
      const actor = this.cast.actors.get(item.id);
      this.setSymbol(item, ['raise', 'sleep', 'cheer'].includes(actor.poseName) ? actor.poseName : '');
      if (item.quietAt && this.cast.now > item.quietAt) {
        item.quietAt = 0;
        item.node.classList.remove('talking');
        this.sinceLayout = Infinity;
      }
      if (item.toolUntil && this.cast.now > item.toolUntil) {
        item.toolUntil = 0;
        item.tool.classList.remove('on');
      }
      if (this.cast.isHidden(item.id)) { item.x = item.y = -1e4; continue; }
      this.cast.crown(item.id, _v).project(camera);
      item.x = (_v.x + 1) / 2 * width;
      item.y = (1 - _v.y) / 2 * height - (item.kind === 'raise' ? 0.3 * pixels : 0); // clear of the raised hand
    }
    this.sinceLayout += delta;
    if (this.sinceLayout > LAYOUT_SECONDS) {
      this.sinceLayout = 0;
      this.arrange(pixels, scale, width, height);
    }
    const k = 1 - Math.exp(-delta * 12);
    for (const item of this.items) {
      if (item.mode === 'hidden') continue;
      item.lift += (item.liftGoal - item.lift) * k;
      item.node.style.transform = `translate(${item.x.toFixed(1)}px, ${(item.y - item.lift).toFixed(1)}px) scale(${scale.toFixed(3)})`;
    }
  }

  /** Screen rectangle of a flat sign. */
  boxOf(sign, width, height) {
    const box = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      _v.set(x, y, 0).applyMatrix4(sign.matrixWorld).project(this.office.camera);
      const sx = (_v.x + 1) / 2 * width;
      const sy = (1 - _v.y) / 2 * height;
      box.x0 = Math.min(box.x0, sx); box.x1 = Math.max(box.x1, sx);
      box.y0 = Math.min(box.y0, sy); box.y1 = Math.max(box.y1, sy);
    }
    return box;
  }

  /** Gives every label a free place. Important ones choose first; idle ones shrink to a dot if squeezed. */
  arrange(pixels, scale, width, height) {
    const far = pixels < IDLE_MIN_SCALE;
    const weight = (item) => (item.id === this.chosen || item.id === this.hovered ? 100 : 0) + (item.quietAt ? 40 : 0) + (item.kind && item.kind !== 'sleep' ? 20 : 0)
      + (item.state !== 'idle' ? 10 : 0) + item.rank + (item.mode === 'full' ? 0.5 : 0);
    const placed = this.signs.map((sign) => this.boxOf(sign, width, height)); // never cover a department sign
    const free = (box) => placed.every((b) => box.x1 < b.x0 || box.x0 > b.x1 || box.y1 < b.y0 || box.y0 > b.y1);
    const order = this.items.map((item) => [weight(item), item]).sort((a, b) => b[0] - a[0] || b[1].y - a[1].y);
    for (const [value, item] of order) {
      const busy = value >= 10;
      let mode = 'hidden';
      const onScreen = item.x > -60 && item.x < width + 60 && item.y > -20 && item.y < height + 80;
      if (onScreen && far && !busy && item.kind === 'sleep') {
        mode = 'dot'; // only the Z; a whole sleeping studio would bury the room in names
        item.liftGoal = 0;
      } else if (onScreen && (busy || !far)) {
        mode = 'dot';
        const w = item.width * scale / 2 + 3;
        const h = item.height * scale;
        const extra = (item.quietAt ? item.bubble.offsetHeight + 8 : item.kind ? 26 : 0) * scale;
        for (const row of busy ? [0, 1, 2, 3] : [0, 1, 2]) {
          const lift = row * h * ROW;
          const box = { x0: item.x - w, x1: item.x + w, y0: item.y - lift - h - extra, y1: item.y - lift };
          if (!free(box) && !(busy && row === 3)) continue;
          placed.push(box);
          item.liftGoal = lift;
          mode = 'full';
          break;
        }
        if (mode === 'dot') item.liftGoal = 0;
      }
      if (mode !== item.mode) {
        if (item.mode === 'hidden') item.lift = item.liftGoal;
        item.mode = mode;
        item.node.dataset.mode = mode;
      }
    }
  }
}
