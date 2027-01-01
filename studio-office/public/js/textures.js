// Every texture is drawn on a canvas at start-up, so there are no image files.
import * as THREE from 'three';
import { PALETTE } from './config.js';

// System Japanese fonts: macOS, Windows, then Linux.
export const JP_FONT = '"Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic","Meiryo","Noto Sans CJK JP","Noto Sans JP","IPAGothic",sans-serif';

/** Seeded random numbers, so the office looks the same on every load. */
export function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')];
}

export function canvasTexture(canvas, { color = true, repeat = null, anisotropy = 4 } = {}) {
  const texture = new THREE.CanvasTexture(canvas);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(...repeat);
  }
  texture.anisotropy = anisotropy;
  return texture;
}

/** Sets the largest font that fits `text` into `maxWidth`. */
function fitFont(ctx, text, maxWidth, size, weight = 700) {
  let px = size;
  do {
    ctx.font = `${weight} ${px}px ${JP_FONT}`;
    px -= 2;
  } while (ctx.measureText(text).width > maxWidth && px > 8);
}

function speckle(ctx, size, random, count, alpha) {
  for (let i = 0; i < count; i++) {
    const v = random() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${random() * alpha})`;
    ctx.fillRect(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2);
  }
}

/** Walnut planks. Returns { map, roughnessMap }; one tile covers 8 x 8 units. */
export function walnutPlanks() {
  const size = 1024;
  const random = makeRandom(11);
  const [map, ctx] = makeCanvas(size, size);
  const [rough, rtx] = makeCanvas(size, size);
  const rows = 14;
  const h = size / rows;
  for (let r = 0; r < rows; r++) {
    let x = -random() * 380;
    while (x < size) {
      const w = 260 + random() * 260;
      const tone = 0.72 + random() * 0.5;
      ctx.fillStyle = `rgb(${74 * tone},${52 * tone},${41 * tone})`;
      ctx.fillRect(x, r * h, w, h);
      for (let g = 0; g < 16; g++) { // grain
        ctx.strokeStyle = `rgba(${random() > 0.4 ? '15,8,6' : '150,105,80'},${0.05 + random() * 0.13})`;
        ctx.lineWidth = 0.6 + random() * 1.6;
        const y = r * h + random() * h;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.bezierCurveTo(x + w * 0.3, y + random() * 9 - 4, x + w * 0.7, y + random() * 9 - 4, x + w, y);
        ctx.stroke();
      }
      const shine = 95 + random() * 60;
      rtx.fillStyle = `rgb(${shine},${shine},${shine})`;
      rtx.fillRect(x, r * h, w, h);
      ctx.fillStyle = rtx.fillStyle = '#0c0807';
      ctx.fillRect(x, r * h, 2.5, h);
      x += w;
    }
    ctx.fillStyle = '#0c0807';
    ctx.fillRect(0, r * h, size, 2.5);
    rtx.fillStyle = '#dddddd';
    rtx.fillRect(0, r * h, size, 3);
  }
  return {
    map: canvasTexture(map, { repeat: [1, 1], anisotropy: 8 }),
    roughnessMap: canvasTexture(rough, { color: false, repeat: [1, 1] }),
  };
}

/** Riveted steel floor panels; one tile covers 4 x 4 units. */
export function metalPanels() {
  const size = 512;
  const random = makeRandom(23);
  const [map, ctx] = makeCanvas(size, size);
  for (let px = 0; px < 2; px++) {
    for (let py = 0; py < 2; py++) {
      const x = px * 256;
      const y = py * 256;
      const v = 52 + random() * 14;
      ctx.fillStyle = `rgb(${v},${v + 6},${v + 17})`;
      ctx.fillRect(x, y, 256, 256);
      for (let i = 0; i < 60; i++) { // brushed streaks
        ctx.fillStyle = `rgba(${random() > 0.5 ? '190,205,225' : '0,0,0'},${random() * 0.05})`;
        ctx.fillRect(x, y + random() * 256, 256, 1 + random() * 2);
      }
      ctx.strokeStyle = '#0d1018';
      ctx.lineWidth = 6;
      ctx.strokeRect(x, y, 256, 256);
      ctx.strokeStyle = 'rgba(160,180,210,.16)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 5, y + 5, 246, 246);
      for (const [rx, ry] of [[18, 18], [238, 18], [18, 238], [238, 238]]) {
        ctx.fillStyle = '#0f131b';
        ctx.beginPath(); ctx.arc(x + rx, y + ry, 4.5, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(170,190,215,.35)';
        ctx.beginPath(); ctx.arc(x + rx - 1, y + ry - 1, 2, 0, 7); ctx.fill();
      }
    }
  }
  speckle(ctx, size, random, 1800, 0.08);
  return canvasTexture(map, { repeat: [1, 1], anisotropy: 8 });
}

/** Board-marked charcoal concrete; one tile covers 6 x 6 units. */
export function concrete() {
  const size = 512;
  const random = makeRandom(37);
  const [map, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#8f949f';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const x = random() * size;
    const y = random() * size;
    const r = 30 + random() * 90;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const v = random() > 0.5 ? '255,255,255' : '20,24,34';
    g.addColorStop(0, `rgba(${v},${random() * 0.11})`);
    g.addColorStop(1, `rgba(${v},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  speckle(ctx, size, random, 5000, 0.16);
  ctx.fillStyle = 'rgba(12,14,20,.5)';
  for (const p of [0, 256]) { ctx.fillRect(0, p, size, 2); ctx.fillRect(p, 0, 2, size); }
  for (const x of [64, 192, 320, 448]) for (const y of [64, 192, 320, 448]) { // formwork tie holes
    ctx.fillStyle = 'rgba(15,17,24,.55)';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill();
  }
  return canvasTexture(map, { repeat: [1, 1] });
}

/** Woven circular rug with a department-coloured border. */
export function rug(color, seed) {
  const size = 512;
  const c = size / 2;
  const random = makeRandom(seed);
  const [canvas, ctx] = makeCanvas(size, size);
  ctx.fillStyle = '#232733';
  ctx.fillRect(0, 0, size, size);
  ctx.globalAlpha = 0.13;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = color;
  // Seigaiha (overlapping waves), a traditional Japanese pattern, kept faint.
  ctx.globalAlpha = 0.15;
  ctx.lineWidth = 2;
  for (let row = 0; row < 22; row++) {
    for (let col = -1; col < 12; col++) {
      for (const r of [10, 17, 24]) {
        ctx.beginPath();
        ctx.arc(col * 48 + (row % 2) * 24, row * 25, r, Math.PI, 0);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 0.7;
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(c, c, c - 14, 0, 7); ctx.stroke();
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(c, c, c - 28, 0, 7); ctx.stroke();
  ctx.globalAlpha = 1;
  speckle(ctx, size, random, 14000, 0.1);
  return canvasTexture(canvas);
}

/** Dark textured rectangular rug for the lounge. */
export function loungeRug() {
  const [canvas, ctx] = makeCanvas(512, 320);
  const random = makeRandom(71);
  ctx.fillStyle = '#211d31';
  ctx.fillRect(0, 0, 512, 320);
  ctx.strokeStyle = 'rgba(155,92,255,.17)';
  ctx.lineWidth = 2;
  for (let x = -320; x < 512; x += 32) { // asanoha-like diagonals
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 320, 320); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 320, 0); ctx.lineTo(x, 320); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,229,255,.28)';
  ctx.lineWidth = 5;
  ctx.strokeRect(14, 14, 484, 292);
  speckle(ctx, 512, random, 12000, 0.13);
  return canvasTexture(canvas);
}

/** Soft round falloff used for light pools; drawn additively. */
export function glowTexture() {
  const [canvas, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (let i = 0; i <= 10; i++) g.addColorStop(i / 10, `rgba(255,255,255,${(1 - i / 10) ** 2.2})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return canvasTexture(canvas, { color: false });
}

/** Bright at the top edge, fading down; used for light washing a wall. */
export function washTexture() {
  const [canvas, ctx] = makeCanvas(64, 128);
  const image = ctx.createImageData(64, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 64; x++) {
      const side = Math.min(1, Math.min(x, 63 - x) / 10);
      const i = (y * 64 + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = 255 * side * (1 - y / 127) ** 2.4;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvasTexture(canvas, { color: false });
}

/** Dark idle screen with one small standby light. */
export function paintIdleScreen(ctx, accent = PALETTE.cyan, label = 'STANDBY') {
  const { width: w, height: h } = ctx.canvas;
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#0d1424');
  g.addColorStop(1, '#070a13');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(220,232,245,.022)';
  for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = accent;
  ctx.fillRect(0, h - h * 0.02, w, h * 0.02);
  ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.arc(w * 0.09, h * 0.14, h * 0.032, 0, 7); ctx.fill();
  ctx.globalAlpha = 0.55;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${h * 0.085}px ${JP_FONT}`;
  ctx.fillText(label, w * 0.14, h * 0.145);
  ctx.globalAlpha = 0.3;
  ctx.textAlign = 'center';
  ctx.font = `600 ${h * 0.15}px ${JP_FONT}`;
  ctx.fillText('待機中', w / 2, h * 0.55);
  ctx.globalAlpha = 1;
}

/** Hanging sign: name in Latin script, Japanese below. The canvas is as wide as the text. */
export function departmentSign(name, jp, color) {
  const [canvas, ctx] = makeCanvas(768, 192);
  ctx.font = `800 84px ${JP_FONT}`;
  const nameWidth = ctx.measureText(name.toUpperCase()).width;
  ctx.font = `600 46px ${JP_FONT}`;
  const width = Math.min(900, Math.ceil(Math.max(nameWidth, ctx.measureText(jp).width) + 84));
  canvas.width = width; // also resets the context
  ctx.fillStyle = '#0c1019';
  ctx.fillRect(0, 0, width, 192);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 14, 192);
  ctx.globalAlpha = 0.5;
  ctx.fillRect(0, 186, width, 6);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  fitFont(ctx, name.toUpperCase(), width - 78, 84, 800);
  ctx.fillText(name.toUpperCase(), 46, 72);
  ctx.fillStyle = '#aebccd';
  fitFont(ctx, jp, width - 78, 46, 600);
  ctx.fillText(jp, 48, 144);
  const texture = canvasTexture(canvas);
  texture.userData = { aspect: width / 192 };
  return texture;
}

/** Plain two-line plate for rooms, racks and directories. */
export function plate(lines, { width = 512, height = 128, bg = '#0c1019', align = 'center', border = null } = {}) {
  const [canvas, ctx] = makeCanvas(width, height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
  }
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  for (const { text, y, size, color, weight } of lines) {
    fitFont(ctx, text, width - 48, size, weight);
    ctx.fillStyle = color;
    ctx.fillText(text, align === 'center' ? width / 2 : 24, y);
  }
  return canvasTexture(canvas);
}

/** Neon tube lettering on a transparent background, horizontal or vertical. */
export function neonText(text, color, vertical = false) {
  const chars = [...text];
  const cell = 128;
  const [canvas, ctx] = vertical ? makeCanvas(cell + 48, cell * chars.length + 48) : makeCanvas(1, 1);
  const font = `700 ${cell * 0.8}px ${JP_FONT}`;
  if (!vertical) {
    ctx.font = font;
    canvas.width = Math.ceil(ctx.measureText(text).width) + 72;
    canvas.height = cell + 48;
  }
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const draw = (method) => (vertical
    ? chars.forEach((ch, i) => ctx[method](ch === 'ー' ? '｜' : ch, canvas.width / 2, 24 + cell * (i + 0.5)))
    : ctx[method](text, canvas.width / 2, canvas.height / 2));
  ctx.shadowColor = color;
  ctx.shadowBlur = 20;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  draw('strokeText');
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff';
  ctx.globalAlpha = 0.6;
  draw('fillText');
  const texture = canvasTexture(canvas);
  texture.userData = { aspect: canvas.width / canvas.height };
  return texture;
}

const POSTERS = [
  { title: '新宿', sub: 'SHINJUKU', a: '#2a1040', b: '#ff2d95', art: 'towers' },
  { title: '秋葉原', sub: 'AKIHABARA', a: '#06222e', b: '#00e5ff', art: 'sun' },
  { title: '渋谷', sub: 'SHIBUYA', a: '#1b1440', b: '#9b5cff', art: 'crossing' },
  { title: '東京電脳', sub: 'NEON TOKYO', a: '#200d1d', b: '#ffb347', art: 'sun' },
  { title: '夜行', sub: 'NIGHT RUNNER', a: '#0a1730', b: '#268bff', art: 'crossing' },
  { title: '雨の街', sub: 'CITY OF RAIN', a: '#0b1e24', b: '#00d5c8', art: 'towers' },
];

/** Original cyberpunk posters. No real games or brands. */
export function poster(index) {
  const { title, sub, a, b, art } = POSTERS[index % POSTERS.length];
  const random = makeRandom(100 + index);
  const [canvas, ctx] = makeCanvas(256, 384);
  const g = ctx.createLinearGradient(0, 0, 0, 384);
  g.addColorStop(0, '#0b0d18');
  g.addColorStop(0.7, a);
  g.addColorStop(1, '#090b14');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 384);
  ctx.fillStyle = b;
  if (art === 'sun') {
    ctx.beginPath(); ctx.arc(128, 190, 74, 0, 7); ctx.fill();
    ctx.fillStyle = '#0b0d18';
    for (let i = 0; i < 6; i++) ctx.fillRect(40, 186 + i * 14, 176, 3 + i * 1.3);
  } else if (art === 'crossing') {
    ctx.save();
    ctx.translate(128, 210);
    ctx.transform(1, 0, -0.5, 0.55, 0, 0);
    ctx.globalAlpha = 0.8;
    for (let i = -4; i <= 4; i++) ctx.fillRect(i * 26, -90, 12, 190);
    ctx.restore();
  }
  for (let i = 0; i < 12; i++) { // skyline
    const h = 40 + random() * (art === 'towers' ? 170 : 70);
    const x = i * 22 - 4;
    ctx.fillStyle = '#0a0c16';
    ctx.fillRect(x, 290 - h, 20, h);
    ctx.fillStyle = b;
    for (let n = 0; n < h / 14; n++) if (random() > 0.5) ctx.fillRect(x + 3 + random() * 12, 290 - h + n * 14 + 5, 3, 4);
  }
  ctx.fillStyle = '#090b14';
  ctx.fillRect(0, 288, 256, 96);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#dce8f5';
  fitFont(ctx, title, 220, 56, 800);
  ctx.fillText(title, 128, 322);
  ctx.fillStyle = b;
  fitFont(ctx, sub, 220, 24, 700);
  ctx.fillText(sub, 128, 361);
  return canvasTexture(canvas);
}

/** Glass front of a drinks machine (自動販売機). */
export function vendingFront(accent) {
  const [canvas, ctx] = makeCanvas(256, 448);
  const random = makeRandom(accent.length + accent.charCodeAt(2));
  ctx.fillStyle = '#10141f';
  ctx.fillRect(0, 0, 256, 448);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, 256, 52);
  ctx.fillStyle = '#090c14';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, '自動販売機', 230, 38, 800);
  ctx.fillText('自動販売機', 128, 27);
  ctx.fillStyle = '#26354b';
  ctx.fillRect(14, 64, 228, 232);
  const cans = ['#c84d68', '#3f9fb5', '#c7a04c', '#7d66bd', '#5aa27d', '#b9c4d2'];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 7; c++) {
      ctx.fillStyle = cans[Math.floor(random() * cans.length)];
      ctx.fillRect(24 + c * 31, 72 + r * 56, 20, 38);
      ctx.fillStyle = 'rgba(255,255,255,.3)';
      ctx.fillRect(27 + c * 31, 74 + r * 56, 4, 34);
    }
    ctx.fillStyle = '#0c111b';
    ctx.fillRect(14, 112 + r * 56, 228, 7);
  }
  ctx.fillStyle = '#05070c';
  ctx.fillRect(40, 372, 176, 46);
  ctx.fillStyle = '#8d97a6';
  ctx.fillRect(196, 312, 36, 46);
  ctx.fillStyle = accent;
  ctx.fillRect(24, 318, 80, 8);
  return canvasTexture(canvas);
}

/** Lit-window facade; tiled over the city towers. */
export function cityFacade() {
  const [canvas, ctx] = makeCanvas(256, 512);
  const random = makeRandom(5);
  ctx.fillStyle = '#2c3049';
  ctx.fillRect(0, 0, 256, 512);
  const colors = ['#ffcf8a', '#ffb765', '#9fd4ff', '#d5e6ff', '#7f8fe8', '#ff8ac0'];
  for (let y = 0; y < 32; y++) {
    const floorLit = random();
    for (let x = 0; x < 16; x++) {
      if (random() > 0.05 + floorLit * 0.2) continue;
      ctx.globalAlpha = 0.25 + random() * 0.75;
      ctx.fillStyle = colors[Math.floor(random() ** 1.6 * colors.length)];
      ctx.fillRect(x * 16 + 3, y * 16 + 4, 10, 7);
    }
  }
  ctx.globalAlpha = 1;
  return canvasTexture(canvas, { repeat: [1, 1] });
}

/** Front of one server rack: blades, LEDs and vents. */
export function rackFront(active) {
  const [canvas, ctx] = makeCanvas(256, 512);
  const random = makeRandom(91);
  ctx.fillStyle = '#0b0e16';
  ctx.fillRect(0, 0, 256, 512);
  for (let u = 0; u < 16; u++) {
    const y = 10 + u * 31;
    ctx.fillStyle = u % 5 === 4 ? '#10141e' : '#1a2130';
    ctx.fillRect(12, y, 232, 27);
    ctx.strokeStyle = '#2b3446';
    ctx.strokeRect(12.5, y + 0.5, 231, 26);
    ctx.fillStyle = '#06080d';
    for (let v = 0; v < 15; v++) ctx.fillRect(84 + v * 10, y + 6, 5, 15);
    for (let l = 0; l < 4; l++) {
      ctx.fillStyle = active ? (random() > 0.25 ? PALETTE.cyan : PALETTE.amber) : '#263043';
      ctx.fillRect(22 + l * 13, y + 11, 6, 5);
    }
  }
  return canvasTexture(canvas);
}
