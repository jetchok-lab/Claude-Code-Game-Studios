// Walking map and path finding. No Three.js, so Node scripts can use it too.
import { COLUMNS, ROOM } from './config.js';

export const NAV_VERSION = 1;
const CELL = 0.2;
const WALKER_RADIUS = 0.3;
const HALF_W = ROOM.width / 2;
const HALF_D = ROOM.depth / 2;

/** Convex hull of [x, z] points, counter-clockwise. */
export function convexHull(points) {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-9) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export function centre(points) {
  const sum = points.reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}

/** Distance from a point to a convex counter-clockwise outline; 0 inside. */
export function distanceToOutline(outline, x, z) {
  let inside = true;
  let best = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const [ax, az] = outline[i];
    const [bx, bz] = outline[(i + 1) % outline.length];
    const dx = bx - ax;
    const dz = bz - az;
    if (dx * (z - az) - dz * (x - ax) < 0) inside = false;
    const length2 = dx * dx + dz * dz || 1e-9;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / length2));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return inside ? 0 : best;
}

/** Builds the walking map from furniture outlines. Returns plain data for nav.json. */
export function buildNav(outlines) {
  const cols = Math.round(ROOM.width / CELL);
  const rows = Math.round(ROOM.depth / CELL);
  const open = new Uint8Array(cols * rows).fill(1);
  const columns = COLUMNS.map(([x, z]) => [[x - 0.5, z - 0.5], [x + 0.5, z - 0.5], [x + 0.5, z + 0.5], [x - 0.5, z + 0.5]]);
  const reach = WALKER_RADIUS;
  for (const outline of [...outlines, ...columns]) {
    const xs = outline.map((p) => p[0]);
    const zs = outline.map((p) => p[1]);
    const c0 = Math.max(0, Math.floor((Math.min(...xs) - reach + HALF_W) / CELL));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(...xs) + reach + HALF_W) / CELL));
    const r0 = Math.max(0, Math.floor((Math.min(...zs) - reach + HALF_D) / CELL));
    const r1 = Math.min(rows - 1, Math.ceil((Math.max(...zs) + reach + HALF_D) / CELL));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c;
        if (open[i] && distanceToOutline(outline, (c + 0.5) * CELL - HALF_W, (r + 0.5) * CELL - HALF_D) < reach) open[i] = 0;
      }
    }
  }
  const edge = Math.ceil((reach + 0.1) / CELL); // skirting and the cut-away edge
  const grid = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const rim = r < edge || c < edge || r >= rows - edge || c >= cols - edge;
      line += open[r * cols + c] && !rim ? '.' : '#';
    }
    grid.push(line);
  }
  return {
    version: NAV_VERSION, cell: CELL, cols, rows, originX: -HALF_W, originZ: -HALF_D,
    walkerRadius: WALKER_RADIUS, legend: '. walkable, # blocked; first row is z = originZ', grid,
  };
}

/** True for data shaped exactly like buildNav()'s result, with nothing added. */
export function isNavMap(data) {
  const sample = buildNav([]);
  return data !== null && typeof data === 'object'
    && Object.keys(sample).length === Object.keys(data).length
    && Object.entries(sample).every(([key, value]) => key === 'grid' || data[key] === value)
    && Array.isArray(data.grid) && data.grid.length === sample.rows
    && data.grid.every((line) => typeof line === 'string' && line.length === sample.cols && /^[.#]+$/.test(line));
}

/** Share of cells that differ between two maps; 1 when they cannot be compared. */
export function navDifference(a, b) {
  if (!a?.grid || !b?.grid || a.version !== b.version || a.grid.length !== b.grid.length || a.cols !== b.cols) return 1;
  let different = 0;
  a.grid.forEach((line, r) => {
    for (let c = 0; c < a.cols; c++) if (line[c] !== b.grid[r][c]) different++;
  });
  return different / (a.cols * a.rows);
}

export class NavMap {
  constructor(data) {
    this.data = data;
    const { cols, rows, grid } = data;
    this.open = new Uint8Array(cols * rows);
    grid.forEach((line, r) => { for (let c = 0; c < cols; c++) this.open[r * cols + c] = line[c] === '.' ? 1 : 0; });
    this.cost = new Float32Array(cols * rows);
    this.from = new Int32Array(cols * rows);
  }

  cellAt(x, z) {
    const { cell, cols, rows, originX, originZ } = this.data;
    const c = Math.floor((x - originX) / cell);
    const r = Math.floor((z - originZ) / cell);
    return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c;
  }

  point(i) {
    const { cell, cols, originX, originZ } = this.data;
    return { x: ((i % cols) + 0.5) * cell + originX, z: (Math.floor(i / cols) + 0.5) * cell + originZ };
  }

  isOpen(x, z) {
    const i = this.cellAt(x, z);
    return i >= 0 && this.open[i] === 1;
  }

  /** Closest walkable cell centre within `reach`, or null. */
  nearestOpen(x, z, reach = 1.5) {
    const { cell } = this.data;
    const steps = Math.ceil(reach / cell);
    let best = null;
    let bestDistance = reach;
    for (let dz = -steps; dz <= steps; dz++) {
      for (let dx = -steps; dx <= steps; dx++) {
        const i = this.cellAt(x + dx * cell, z + dz * cell);
        if (i < 0 || !this.open[i]) continue;
        const p = this.point(i);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bestDistance) { best = p; bestDistance = d; }
      }
    }
    return best;
  }

  /** True when a straight line stays on walkable cells. */
  clearLine(a, b) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(length / (this.data.cell * 0.4));
    for (let i = 0; i <= steps; i++) {
      const t = steps ? i / steps : 0;
      if (!this.isOpen(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /** Like findPath, but also keeps clear of people: `avoid` is a list of { x, z }. */
  findPath(start, goal, avoid = null) {
    if (!avoid?.length) return this.search(start, goal);
    const { cell } = this.data;
    const closed = [];
    const reach = 0.72;
    for (const { x, z } of avoid) {
      for (let dz = -reach; dz <= reach; dz += cell / 2) {
        for (let dx = -reach; dx <= reach; dx += cell / 2) {
          if (dx * dx + dz * dz > reach * reach) continue;
          const i = this.cellAt(x + dx, z + dz);
          if (i >= 0 && this.open[i]) { this.open[i] = 0; closed.push(i); }
        }
      }
    }
    const path = this.isOpen(goal.x, goal.z) ? this.search(start, goal) : null;
    for (const i of closed) this.open[i] = 1;
    return path;
  }

  /** A* over the grid, then straightened. Returns points from start to goal, or null. */
  search(start, goal) {
    const from = this.isOpen(start.x, start.z) ? start : this.nearestOpen(start.x, start.z);
    const to = this.isOpen(goal.x, goal.z) ? goal : this.nearestOpen(goal.x, goal.z);
    if (!from || !to) return null;
    if (this.clearLine(from, to)) return [from, to];
    const { cols } = this.data;
    const { open, cost, from: came } = this;
    const a = this.cellAt(from.x, from.z);
    const b = this.cellAt(to.x, to.z);
    const bc = b % cols;
    const br = Math.floor(b / cols);
    const guess = (i) => {
      const dx = Math.abs((i % cols) - bc);
      const dz = Math.abs(Math.floor(i / cols) - br);
      return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
    };
    cost.fill(Infinity);
    cost[a] = 0;
    came[a] = -1;
    const heap = [[guess(a), a]];
    const push = (entry) => {
      let i = heap.push(entry) - 1;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if (heap[parent][0] <= heap[i][0]) break;
        [heap[parent], heap[i]] = [heap[i], heap[parent]];
        i = parent;
      }
    };
    const pop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          let child = 2 * i + 1;
          if (child >= heap.length) break;
          if (child + 1 < heap.length && heap[child + 1][0] < heap[child][0]) child++;
          if (heap[i][0] <= heap[child][0]) break;
          [heap[child], heap[i]] = [heap[i], heap[child]];
          i = child;
        }
      }
      return top;
    };
    while (heap.length) {
      const [score, i] = pop();
      if (i === b) break;
      if (score > cost[i] + guess(i) + 1e-3) continue; // stale entry
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const n = i + dz * cols + dx;
          if (!open[n]) continue;
          if (dx && dz && !(open[i + dx] && open[i + dz * cols])) continue; // no corner cutting
          const next = cost[i] + (dx && dz ? 1.4142 : 1);
          if (next < cost[n] - 1e-6) {
            cost[n] = next;
            came[n] = i;
            push([next + guess(n), n]);
          }
        }
      }
    }
    if (cost[b] === Infinity) return null;
    const cells = [];
    for (let i = b; i !== -1; i = came[i]) cells.push(this.point(i));
    cells.reverse();
    cells[0] = from;
    cells[cells.length - 1] = to;
    // Keep only the corners that matter.
    const path = [cells[0]];
    for (let i = 0; i < cells.length - 1;) {
      let j = cells.length - 1;
      while (j > i + 1 && !this.clearLine(cells[i], cells[j])) j--;
      path.push(cells[j]);
      i = j;
    }
    return path;
  }
}

/** Places beside a desk's chair where a character can stand, best first. */
export function standingSpots(nav, desk) {
  const { x, z } = desk.position;
  const { facing } = desk;
  const right = { x: -facing.z, z: facing.x };
  const edge = desk.depth / 2;
  const spots = [];
  for (const [side, back] of [[0.95, 0.5], [-0.95, 0.5], [1, 0.9], [-1, 0.9], [0.8, 1.35], [-0.8, 1.35], [0, 1.6]]) {
    const px = x + right.x * side - facing.x * (edge + back);
    const pz = z + right.z * side - facing.z * (edge + back);
    if (nav.isOpen(px, pz)) spots.push({ x: px, z: pz });
  }
  return spots;
}
