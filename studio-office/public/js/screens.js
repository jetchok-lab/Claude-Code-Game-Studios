// Paints the monitors and wall screens. screen-content.js says what is on each; a screen is
// painted again only when that changes, and only a few a frame, so the office keeps moving.
import { JP_FONT } from './textures.js';
import { PALETTE } from './config.js';
import { MAX_LINES, NONE, TIER_COLORS, TIER_NAMES, monitorContents, resting, roomContents } from './screen-content.js';

const INK = '#eef4fb';
const QUIET = '#9db0c8';
const WARM = '#ffcf8a';
const BACK = '#0b111d';
const PER_FRAME = 3;
const BRIGHT = { monitor: 1.35, rest: 1.1, wall: 1.2 };
const LIVE = { working: '#35E08B', waiting: '#FFB347' };

/** Breaks text into at most `lines` lines that fit `width`; what does not fit ends in dots. */
export function wrap(ctx, text, width, lines) {
  const out = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const longer = line ? `${line} ${word}` : word;
    if (!line || ctx.measureText(longer).width <= width) { line = longer; continue; }
    out.push(line);
    line = word;
  }
  out.push(line);
  if (out.length > lines) { out.length = lines; out[lines - 1] += '…'; }
  return out.map((item) => {
    let fit = item;
    while (ctx.measureText(fit).width > width && fit.length > 2) fit = `${fit.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
    return fit;
  });
}

const font = (ctx, size, weight = 600) => { ctx.font = `${weight} ${Math.round(size)}px "Helvetica Neue",Arial,${JP_FONT}`; };
const write = (ctx, text, x, y, width, color) => { ctx.fillStyle = color; ctx.fillText(wrap(ctx, text, width, 1)[0], x, y); };
function clear(ctx, accent) {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = BACK;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, width, Math.round(height * 0.018));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
}
/** The heading. Returns where the lines begin. */
function heading(ctx, accent, { title, live, big, note }) {
  const { width, height } = ctx.canvas;
  const pad = width * 0.035;
  const y = height * 0.105;
  let right = width - pad;
  font(ctx, height * 0.062);
  if (note) {
    ctx.textAlign = 'right';
    write(ctx, note, right, y, width * 0.4, QUIET);
    right -= ctx.measureText(note).width + pad;
    ctx.textAlign = 'left';
  }
  let left = pad;
  if (live) {
    ctx.fillStyle = LIVE[live];
    ctx.beginPath(); ctx.arc(left + height * 0.022, y, height * 0.022, 0, 7); ctx.fill();
    left += height * 0.07;
  }
  font(ctx, height * (big ? 0.11 : 0.084), 800);
  write(ctx, title, left, y, right - left, live ? INK : accent);
  return height * 0.19;
}
function mark(ctx, kind, x, y, size) {
  ctx.strokeStyle = kind === 'ok' ? '#35E08B' : '#FF6B78';
  ctx.lineWidth = size * 0.22;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (kind === 'ok') { ctx.moveTo(x - size * 0.5, y); ctx.lineTo(x - size * 0.12, y + size * 0.38); ctx.lineTo(x + size * 0.5, y - size * 0.4); }
  else for (const side of [-1, 1]) { ctx.moveTo(x - size * 0.38, y - size * 0.38 * side); ctx.lineTo(x + size * 0.38, y + size * 0.38 * side); }
  ctx.stroke();
}

const PAINT = {
  panel(ctx, accent, page) {
    clear(ctx, accent);
    const { width, height } = ctx.canvas;
    const pad = width * 0.035;
    const top = heading(ctx, accent, page);
    const step = (height - top - height * 0.03) / MAX_LINES;
    const size = height * 0.077;
    let row = 0;
    for (const item of page.lines) {
      if (row >= MAX_LINES) break;
      const y = top + step * (row + 0.5);
      let left = pad;
      let right = width - pad;
      if (item.dot || item.bullet) {
        ctx.fillStyle = item.dot ?? accent;
        ctx.beginPath(); ctx.arc(left + size * 0.25, y, size * (item.dot ? 0.27 : 0.16), 0, 7); ctx.fill();
        left += size * 0.85;
      }
      if (item.left) {
        font(ctx, size * 0.82);
        write(ctx, item.left, left, y, width * 0.35, QUIET);
        left += ctx.measureText(item.left).width + size * 0.5;
      }
      if (item.mark) { mark(ctx, item.mark, right - size * 0.4, y, size * 0.75); right -= size * 1.2; }
      font(ctx, item.tone === 'quiet' ? size * 0.84 : size, item.tone === 'accent' ? 700 : 600);
      const color = { quiet: QUIET, accent: WARM }[item.tone] ?? INK;
      const lines = wrap(ctx, item.text, right - left, item.rows ?? 1);
      lines.forEach((text, n) => { ctx.fillStyle = color; ctx.fillText(text, left, y + n * step); });
      row += lines.length;
    }
    if (page.foot) { font(ctx, size * 0.84); write(ctx, page.foot, pad, height - step * 0.7, width - pad * 2, QUIET); }
  },
  columns(ctx, accent, page) {
    clear(ctx, accent);
    const { width, height } = ctx.canvas;
    const pad = width * 0.03;
    const top = heading(ctx, WARM, page);
    const wide = (width - pad * 3) / 2;
    const rows = 4;
    const step = (height - top - height * 0.11) / rows;
    page.columns.forEach((column, i) => {
      const x = pad + i * (wide + pad);
      font(ctx, height * 0.072, 700);
      write(ctx, `${column.name}  ${column.count ?? NONE}`, x, top + height * 0.035, wide, accent);
      const shown = column.cards.length > rows ? column.cards.slice(0, rows - 1) : column.cards;
      shown.forEach((card, n) => {
        const y = top + height * 0.085 + n * step;
        ctx.fillStyle = card.current ? '#2c2618' : '#172033';
        ctx.beginPath(); ctx.roundRect(x, y, wide, step - height * 0.02, 5); ctx.fill();
        if (card.current) { ctx.strokeStyle = WARM; ctx.lineWidth = 2; ctx.stroke(); }
        font(ctx, height * 0.062);
        const lines = wrap(ctx, card.name, wide - 14, 2);
        ctx.fillStyle = INK;
        lines.forEach((text, k) => ctx.fillText(text, x + 7, y + (step - height * 0.02) / 2 + (k - (lines.length - 1) / 2) * height * 0.07));
      });
      if (shown.length < column.cards.length) { font(ctx, height * 0.068); write(ctx, `and ${column.cards.length - shown.length} more`, x + 7, top + height * 0.085 + (rows - 0.55) * step, wide, QUIET); }
    });
  },
  rest(ctx, accent, page) {
    clear(ctx, '#1a2336');
    const { width: w, height: h } = ctx.canvas;
    const glow = ctx.createRadialGradient(w / 2, h * 0.42, 0, w / 2, h * 0.42, w * 0.5);
    glow.addColorStop(0, '#1b2740');
    glow.addColorStop(1, BACK);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    // The studio logo: the two stacked plates of the page icon.
    const s = h * 0.15;
    const plate = (y, lower) => {
      ctx.beginPath();
      if (lower) { ctx.moveTo(w / 2 - s, y); ctx.lineTo(w / 2, y + s * 0.6); ctx.lineTo(w / 2 + s, y); } else { ctx.moveTo(w / 2 - s, y); ctx.lineTo(w / 2, y - s * 0.6); ctx.lineTo(w / 2 + s, y); ctx.lineTo(w / 2, y + s * 0.6); ctx.closePath(); }
      ctx.strokeStyle = lower ? WARM : accent;
      ctx.lineWidth = h * 0.018;
      ctx.lineJoin = 'round';
      ctx.stroke();
    };
    plate(h * 0.27);
    plate(h * 0.36, true);
    ctx.textAlign = 'center';
    ctx.fillStyle = INK;
    font(ctx, h * 0.088, 800);
    ctx.fillText('STUDIO OFFICE', w / 2, h * 0.64);
    font(ctx, h * 0.072);
    ctx.fillStyle = QUIET;
    ctx.fillText(page.text, w / 2, h * 0.79);
  },
  picture(ctx, accent, page, image) {
    clear(ctx, accent);
    const { width, height } = ctx.canvas;
    const bar = height * 0.13;
    const top = page.title ? heading(ctx, accent, page) : 0;
    if (image) {
      const k = Math.min(width / image.naturalWidth, (height - bar - top) / image.naturalHeight);
      const [w, h] = [image.naturalWidth * k, image.naturalHeight * k];
      ctx.drawImage(image, (width - w) / 2, top + (height - bar - top - h) / 2, w, h);
    }
    ctx.fillStyle = BACK;
    ctx.fillRect(0, height - bar, width, bar);
    const y = height - bar / 2;
    font(ctx, height * 0.07, 700);
    const verdict = { pass: 'PASS', fail: 'FAIL' }[page.result] ?? `Result ${NONE}`;
    write(ctx, verdict, width * 0.03, y, width * 0.3, { pass: '#35E08B', fail: '#FF6B78' }[page.result] ?? QUIET);
    const left = width * 0.06 + ctx.measureText(verdict).width;
    font(ctx, height * 0.062);
    write(ctx, image === null ? `${page.file} (cannot be shown)` : page.file, left, y, width * 0.97 - left, INK);
  },
  stats(ctx, accent, page) {
    clear(ctx, WARM);
    const { width, height } = ctx.canvas;
    const pad = width * 0.03;
    const wide = (width - pad * 2) / 4;
    page.tiles.forEach(([label, value], i) => {
      const x = pad + (i % 4) * wide;
      const y = height * (0.1 + Math.floor(i / 4) * 0.21);
      font(ctx, height * 0.1, 800);
      write(ctx, value, x, y, wide - 12, INK);
      font(ctx, height * 0.043);
      write(ctx, label, x, y + height * 0.08, wide - 12, QUIET);
    });
    // Events a minute. One stacked bar for each of the last 30 minutes.
    const base = height * 0.93;
    const high = height * 0.33;
    const axis = width * 0.055;
    const totals = page.bins.map((bin) => bin.reduce((sum, n) => sum + n, 0));
    const most = Math.max(4, ...totals);
    const top = [4, 6, 10, 20, 30, 40, 60, 80, 100, 150, 200, 300, 500, 1000].find((n) => n >= most) ?? most;
    font(ctx, height * 0.043);
    write(ctx, 'Events a minute', pad, height * 0.515, width * 0.25, INK);
    let x = width - pad;
    const tiers = Object.keys(TIER_COLORS);
    for (const [i, tier] of [...tiers.entries()].reverse()) { // the legend
      if (tier === 'other' && !page.bins.some((bin) => bin[i])) continue;
      x -= ctx.measureText(TIER_NAMES[tier]).width;
      write(ctx, TIER_NAMES[tier], x, height * 0.515, width, QUIET);
      x -= height * 0.045;
      ctx.fillStyle = TIER_COLORS[tier];
      ctx.fillRect(x, height * 0.5, height * 0.03, height * 0.03);
      x -= height * 0.04;
    }
    ctx.textAlign = 'right';
    for (const share of [0, 0.5, 1]) {
      const y = base - high * share;
      ctx.fillStyle = '#26324a';
      ctx.fillRect(axis, y, width - pad - axis, 1);
      write(ctx, String(top * share), axis - 10, y, axis, QUIET);
    }
    const step = (width - pad - axis) / page.bins.length;
    page.bins.forEach((bin, i) => {
      let y = base;
      bin.forEach((count, n) => {
        if (!count) return;
        const h = high * count / top;
        ctx.fillStyle = TIER_COLORS[tiers[n]];
        ctx.fillRect(axis + i * step + 3, y - h, step - 6, Math.max(1, h - 2)); // a gap between tiers
        y -= h;
      });
    });
    font(ctx, height * 0.04);
    write(ctx, page.until, width - pad, height * 0.968, width * 0.2, QUIET);
    ctx.textAlign = 'left';
    write(ctx, '30 min ago', axis, height * 0.968, width * 0.2, QUIET);
  },
};

const LOST = { kind: 'rest', text: 'No connection' };
const FIRST = { kind: 'rest', text: 'Connecting' };

/** `tv` is the lounge TV from props.js, which also shows new pictures: { busy, onFree }. */
export function createScreens(office, roster, tv) {
  const accentOf = (desk) => office.departments.find((d) => d.id === desk.department)?.color ?? (desk.department === 'engine' ? PALETTE.cyan : PALETTE.gold);
  const states = new Map(); // screen -> { key, page, accent, wall }
  const queue = new Set();
  const pictures = new Map(); // address -> image, or null if it cannot be shown
  let status = null;
  let minute = 0;
  let blank = FIRST; // what stands there without a status

  function put(screen, page, accent, wall = false) {
    const key = JSON.stringify(page);
    if (states.get(screen)?.key === key) return;
    states.set(screen, { key, page, accent, wall });
    queue.add(screen);
  }
  /** Loads a picture once, and paints again when it is there. */
  function picture(page, screen) {
    const url = `${page.url}?v=${encodeURIComponent(page.time)}`;
    if (pictures.has(url)) return pictures.get(url);
    pictures.clear(); // only the newest one is ever shown
    pictures.set(url, undefined);
    const image = new Image();
    const ready = (result) => { if (pictures.has(url)) { pictures.set(url, result); queue.add(screen); } };
    image.onload = () => ready(image);
    image.onerror = () => ready(null);
    image.src = url;
    return undefined;
  }
  function paint(screen) {
    const { page, accent, wall } = states.get(screen);
    const { ctx, mesh } = screen;
    ctx.save();
    PAINT[page.kind](ctx, accent, page, page.kind === 'picture' ? picture(page, screen) : undefined);
    ctx.restore();
    mesh.material.color.setScalar(page.kind === 'picture' ? 1 : page.kind === 'rest' ? BRIGHT.rest : wall ? BRIGHT.wall : BRIGHT.monitor);
    screen.update();
  }

  const tvScreen = office.surfaces.get('lounge-tv');
  function refresh() {
    const now = Date.now();
    minute = Math.floor(now / 60_000);
    const desks = status ? monitorContents(status, roster, office.departments, now) : new Map();
    for (const [id, desk] of office.desks) {
      desk.monitors.forEach((screen, i) => put(screen, desks.get(id)?.[i] ?? (status ? { kind: 'rest', text: desk.agent ? resting(null, now).text : 'Free desk' } : blank), accentOf(desk)));
    }
    const walls = status ? roomContents(status, roster, now) : {};
    for (const name of ['lounge-tv', 'war-display-1', 'war-display-2', 'corridor-monitor']) put(office.surfaces.get(name), walls[name] ?? blank, PALETTE.cyan, true);
  }
  tv.onFree = () => { if (states.has(tvScreen)) queue.add(tvScreen); };
  office.tickers.add((elapsed, delta) => {
    if (minute !== Math.floor(Date.now() / 60_000)) refresh(); // times and the chart move on
    let left = Math.max(PER_FRAME, Math.ceil(delta * 60 * PER_FRAME)); // as many a second on a slow computer
    for (const screen of queue) {
      if (screen === tvScreen && tv.busy) continue; // a new picture is on
      queue.delete(screen);
      paint(screen);
      if (!--left) break;
    }
  });
  refresh();

  return {
    show(next) { status = next; refresh(); },
    offline() { status = null; blank = LOST; refresh(); },
    /** What a screen shows now, for checks: page('monitor:producer:0'). */
    page(name) { return [...states].find(([screen]) => screen.name === name)?.[1].page ?? null; },
  };
}
