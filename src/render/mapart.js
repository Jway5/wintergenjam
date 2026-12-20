// Static arena art: the pre-rendered snow floor, the decal layer (footprints, ball tracks)
// and the props that are depth-sorted with the players (trees, rocks, fort walls ...).

import { MAP, HALF_W, HALF_H, GOAL_HALF, GOAL_DEPTH } from '../sim/map.js';
import { YS, ZS, TEAM, mix, shade, rgba, ellipse, hash } from './view.js';
import { drawHero } from './puppet.js';

export const G = 40;             // ground canvas pixels per world unit
export const GX = 44, GY = 26;   // world offset of the ground canvas origin
const GW = GX * 2, GH = GY * 2;

const gx = (x) => (x + GX) * G;
const gy = (y) => (y + GY) * G * YS;

// Outline of the playable floor (clockwise from top-left).
export const FLOOR = [
  [-22.4, -HALF_H], [22.4, -HALF_H], [HALF_W, -5.5], [HALF_W, -GOAL_HALF], [HALF_W + GOAL_DEPTH, -GOAL_HALF],
  [HALF_W + GOAL_DEPTH, GOAL_HALF], [HALF_W, GOAL_HALF], [HALF_W, 5.5], [22.4, HALF_H], [-22.4, HALF_H],
  [-HALF_W, 5.5], [-HALF_W, GOAL_HALF], [-HALF_W - GOAL_DEPTH, GOAL_HALF], [-HALF_W - GOAL_DEPTH, -GOAL_HALF],
  [-HALF_W, -GOAL_HALF], [-HALF_W, -5.5],
];

function floorPath(c) {
  c.beginPath();
  FLOOR.forEach(([x, y], i) => (i ? c.lineTo(gx(x), gy(y)) : c.moveTo(gx(x), gy(y))));
  c.closePath();
}

export function buildGround() {
  const cv = document.createElement('canvas');
  const K = 1.5; // resolution of the canvas relative to G
  const full = { width: GW * G, height: Math.ceil(GH * G * YS) };
  cv.width = full.width * K; cv.height = full.height * K;
  const c = cv.getContext('2d');
  c.scale(K, K);

  // outside: shaded forest floor
  const bg = c.createLinearGradient(0, 0, 0, full.height);
  bg.addColorStop(0, '#8fb0d0'); bg.addColorStop(0.5, '#a9c4dd'); bg.addColorStop(1, '#7f9fc2');
  c.fillStyle = bg; c.fillRect(0, 0, full.width, full.height);
  for (let i = 0; i < 900; i++) {
    const x = hash(i) * full.width, y = hash(i + 0.5) * full.height, r = 20 + hash(i + 0.25) * 90;
    c.fillStyle = hash(i + 0.7) < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(40,70,120,0.05)';
    ellipse(c, x, y, r, r * YS); c.fill();
  }

  // the floor itself
  c.save();
  floorPath(c);
  c.shadowColor = 'rgba(20,50,100,0.55)'; c.shadowBlur = 40;
  c.fillStyle = '#eef5fc'; c.fill();
  c.shadowBlur = 0;
  c.clip();
  const fl = c.createRadialGradient(gx(0), gy(0), 100, gx(0), gy(0), gx(HALF_W) - gx(0));
  fl.addColorStop(0, '#f8fcff'); fl.addColorStop(0.7, '#edf4fb'); fl.addColorStop(1, '#dbe8f5');
  c.fillStyle = fl; c.fillRect(0, 0, full.width, full.height);

  // soft drifts and hollows
  for (let i = 0; i < 520; i++) {
    const x = gx((hash(i * 3.1) * 2 - 1) * (HALF_W + 4)), y = gy((hash(i * 5.3) * 2 - 1) * HALF_H);
    const r = 30 + hash(i * 7.7) * 120;
    const light = hash(i * 1.3) < 0.5;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, light ? 'rgba(255,255,255,0.5)' : 'rgba(120,160,215,0.17)');
    g.addColorStop(1, light ? 'rgba(255,255,255,0)' : 'rgba(120,160,215,0)');
    c.fillStyle = g;
    c.save(); c.translate(x, y); c.scale(1, YS); c.translate(-x, -y);
    c.fillRect(x - r, y - r, r * 2, r * 2);
    c.restore();
  }

  // team halves: a faint tint so sides read at a glance
  for (const t of [0, 1]) {
    const sx = t === 0 ? -1 : 1;
    const g = c.createLinearGradient(gx(sx * (HALF_W + GOAL_DEPTH)), 0, gx(sx * 6), 0);
    g.addColorStop(0, TEAM[t].glow + '0.22)'); g.addColorStop(1, TEAM[t].glow + '0)');
    c.fillStyle = g; c.fillRect(0, 0, full.width, full.height);
  }

  // painted lines: centre line, centre ring, goal creases
  c.lineCap = 'round';
  const line = (col, w) => { c.strokeStyle = col; c.lineWidth = w; };
  line('rgba(110,150,205,0.5)', 5);
  c.setLineDash([18, 16]);
  c.beginPath(); c.moveTo(gx(0), gy(-HALF_H)); c.lineTo(gx(0), gy(HALF_H)); c.stroke();
  c.setLineDash([]);
  for (const t of [0, 1]) {
    const sx = t === 0 ? -1 : 1;
    line(rgba(TEAM[t].main, 0.55), 6);
    c.beginPath();
    c.ellipse(gx(sx * HALF_W), gy(0), 8.2 * G, 8.2 * G * YS, 0, sx < 0 ? -Math.PI / 2 : Math.PI / 2, sx < 0 ? Math.PI / 2 : Math.PI * 1.5);
    c.stroke();
    // goal floor
    c.fillStyle = rgba(TEAM[t].main, 0.3);
    c.fillRect(Math.min(gx(sx * HALF_W), gx(sx * (HALF_W + GOAL_DEPTH))), gy(-GOAL_HALF), GOAL_DEPTH * G, gy(GOAL_HALF) - gy(-GOAL_HALF));
    line(rgba(TEAM[t].dark, 0.7), 7);
    c.beginPath(); c.moveTo(gx(sx * HALF_W), gy(-GOAL_HALF)); c.lineTo(gx(sx * HALF_W), gy(GOAL_HALF)); c.stroke();
    // chevrons pointing into the goal
    line(rgba(TEAM[t].main, 0.35), 5);
    for (let k = 0; k < 3; k++) {
      const x0 = sx * (HALF_W - 2.2 - k * 1.6);
      c.beginPath(); c.moveTo(gx(x0 - sx * 0.7), gy(-1.4)); c.lineTo(gx(x0), gy(0)); c.lineTo(gx(x0 - sx * 0.7), gy(1.4)); c.stroke();
    }
  }

  // the frozen pond
  const p = MAP.pond;
  c.save();
  c.translate(gx(p.x), gy(p.y)); c.scale(1, YS);
  const rim = c.createRadialGradient(0, 0, p.ry * G * 0.2, 0, 0, p.rx * G * 1.12);
  rim.addColorStop(0, 'rgba(160,190,225,0)'); rim.addColorStop(0.82, 'rgba(160,190,225,0)'); rim.addColorStop(0.9, 'rgba(120,160,210,0.5)'); rim.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = rim; c.beginPath(); c.ellipse(0, 0, p.rx * G * 1.12, p.ry * G / YS * 1.12 * YS, 0, 0, 7); c.fill();
  c.beginPath(); c.ellipse(0, 0, p.rx * G, p.ry * G, 0, 0, 7);
  const ice = c.createRadialGradient(-p.rx * G * 0.3, -p.ry * G * 0.4, 20, 0, 0, p.rx * G);
  ice.addColorStop(0, '#e3f6ff'); ice.addColorStop(0.5, '#b4def5'); ice.addColorStop(1, '#86c2e6');
  c.fillStyle = ice; c.fill();
  c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,0.9)'; c.stroke();
  c.clip();
  // skate scratches and cracks
  c.lineWidth = 2;
  for (let i = 0; i < 70; i++) {
    const a = hash(i * 9.1) * 7, r = hash(i * 4.3) * p.rx * G, l = 30 + hash(i * 2.9) * 160, a2 = hash(i * 6.7) * 7;
    c.strokeStyle = `rgba(255,255,255,${0.15 + hash(i) * 0.35})`;
    c.beginPath();
    const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.66;
    c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a2) * l * 0.5 + 20, y + Math.sin(a2) * l * 0.5, x + Math.cos(a2) * l, y + Math.sin(a2) * l);
    c.stroke();
  }
  c.strokeStyle = 'rgba(70,130,190,0.35)'; c.lineWidth = 2.5;
  for (let i = 0; i < 9; i++) {
    let x = (hash(i * 3.3) - 0.5) * p.rx * G * 1.4, y = (hash(i * 8.1) - 0.5) * p.ry * G * 1.4;
    c.beginPath(); c.moveTo(x, y);
    for (let k = 0; k < 5; k++) { x += (hash(i * 11 + k) - 0.5) * 90; y += (hash(i * 13 + k) - 0.5) * 90; c.lineTo(x, y); }
    c.stroke();
  }
  // glare
  c.fillStyle = 'rgba(255,255,255,0.28)';
  c.beginPath(); c.ellipse(-p.rx * G * 0.35, -p.ry * G * 0.35, p.rx * G * 0.42, p.ry * G * 0.2, -0.3, 0, 7); c.fill();
  c.restore();

  // centre ring around the pond
  line('rgba(110,150,205,0.45)', 5);
  c.beginPath(); c.ellipse(gx(0), gy(0), (p.rx + 1.3) * G, (p.ry + 1.3) * G * YS, 0, 0, 7); c.stroke();

  // sparkle
  for (let i = 0; i < 2600; i++) {
    const x = hash(i * 1.7) * full.width, y = hash(i * 2.3) * full.height;
    c.fillStyle = `rgba(255,255,255,${0.4 + hash(i * 3.1) * 0.6})`;
    c.fillRect(x, y, 2, 2);
  }
  c.restore();

  // soft contact shadows for everything that stands on the floor
  c.fillStyle = 'rgba(40,70,125,0.22)';
  for (const o of MAP.circles) { ellipse(c, gx(o.x + o.r * 0.25), gy(o.y + 0.1), o.r * G * 1.35, o.r * G * 1.35 * YS); c.fill(); }
  for (const b of MAP.boxes) {
    if (b.kind === 'edge' || b.kind === 'goalback' || b.kind === 'fort') continue;
    c.save(); c.translate(gx(b.x + 0.25), gy(b.y + 0.15)); c.scale(1, YS); c.rotate(b.ang);
    c.beginPath(); c.roundRect(-b.hw * G - 8, -b.hh * G - 8, b.hw * 2 * G + 16, b.hh * 2 * G + 16, 14); c.fill();
    c.restore();
  }
  return cv;
}

// ---------------------------------------------------------------- decals

export class Decals {
  constructor() {
    this.cv = document.createElement('canvas');
    this.cv.width = GW * G / 2; this.cv.height = Math.ceil(GH * G * YS / 2);
    this.c = this.cv.getContext('2d');
    this.c.scale(0.5, 0.5);
    this.fadeT = 0;
  }
  update(dt) {
    this.fadeT += dt;
    if (this.fadeT > 0.6) {
      this.fadeT = 0;
      const c = this.c;
      c.save(); c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalCompositeOperation = 'destination-out';
      c.fillStyle = 'rgba(0,0,0,0.035)';
      c.fillRect(0, 0, this.cv.width, this.cv.height);
      c.restore();
    }
  }
  foot(x, y, ang, r) {
    const c = this.c;
    c.save(); c.translate(gx(x), gy(y)); c.scale(1, YS); c.rotate(ang);
    c.fillStyle = 'rgba(105,145,200,0.33)';
    c.beginPath(); c.ellipse(0, 0, r * G * 0.42, r * G * 0.26, 0, 0, 7); c.fill();
    c.restore();
  }
  track(x0, y0, x1, y1, r) {
    const c = this.c;
    c.strokeStyle = 'rgba(120,160,212,0.16)'; c.lineCap = 'round';
    c.save(); c.scale(1, YS);
    c.lineWidth = r * 1.5 * G;
    c.beginPath(); c.moveTo(gx(x0), gy(y0) / YS); c.lineTo(gx(x1), gy(y1) / YS); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.2)'; c.lineWidth = r * 0.5 * G;
    c.beginPath(); c.moveTo(gx(x0), gy(y0) / YS); c.lineTo(gx(x1), gy(y1) / YS); c.stroke();
    c.restore();
  }
  crater(x, y, r, dark = 0.22) {
    const c = this.c;
    c.save(); c.translate(gx(x), gy(y)); c.scale(1, YS);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, r * G);
    g.addColorStop(0, `rgba(110,150,205,${dark})`); g.addColorStop(0.7, `rgba(110,150,205,${dark * 0.6})`); g.addColorStop(0.85, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, r * G, 0, 7); c.fill();
    c.restore();
  }
  clear() { this.c.save(); this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.clearRect(0, 0, this.cv.width, this.cv.height); this.c.restore(); }
}

// ---------------------------------------------------------------- props

// Decorative trees outside the walls (no collision), generated once.
function forest() {
  const out = [];
  let n = 0;
  // trees in front of the arena (bottom edge) are kept small so they never hide the floor
  const add = (x, y, k = 1) => out.push({ kind: 'tree', x, y, s: (0.85 + hash(n++ * 3.7) * 0.7) * k, v: (hash(n * 1.9) * 3) | 0, decor: true });
  for (let row = 0; row < 4; row++) {
    for (let x = -42; x <= 42; x += 2.3) {
      const jx = (hash(n * 2.1 + row) - 0.5) * 1.6, jy = (hash(n * 4.3 + row) - 0.5) * 1.0;
      add(x + jx + (row % 2) * 1.1, -HALF_H - 4.2 - row * 1.7 + jy);
      add(x + jx + (row % 2) * 1.1, HALF_H + 2.4 + row * 1.5 + jy, 0.36 + row * 0.1);
    }
  }
  // behind the forts
  for (const sx of [-1, 1]) for (let i = 0; i < 46; i++) {
    const x = sx * (HALF_W + GOAL_DEPTH + 2.2 + hash(i * 3.3) * 8), y = (hash(i * 7.1) * 2 - 1) * (HALF_H + 6);
    add(x, y, y > 6 ? 0.55 : 1);
  }
  // in the closed corners behind the diagonal walls
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (let i = 0; i < 5; i++) {
    const u = hash(i * 5.5 + sx + sy * 3), v = hash(i * 9.9 + sx * 2 + sy);
    const x = sx * (25.5 + u * 5.5), y = sy * (12.2 + v * 4.2);
    if (Math.abs(x - sx * 28.2) < 2 && Math.abs(y - sy * 14.6) < 1.6) continue; // keep the igloo visible
    // only behind the wall line
    const t = (Math.abs(y) - 5.5) / 11.5;
    if (Math.abs(x) > 30 - t * 7.6 + 1.6) add(x, y, sy > 0 ? 0.5 : 1);
  }
  return out;
}

export function buildProps() {
  const props = [];
  for (const c of MAP.circles) props.push({ kind: c.kind, x: c.x, y: c.y, r: c.r, s: 1 + hash(c.x * 3 + c.y) * 0.25, v: (hash(c.x + c.y * 7) * 3) | 0 });
  for (const b of MAP.boxes) {
    if (b.kind === 'edge' || b.kind === 'goalback') continue;
    const v = b.vis || b;
    props.push({ kind: b.kind, x: v.x, y: v.y, box: v, sortBias: b.kind === 'fort' ? (b.y < 0 ? -6 : 6) : 0 });
  }
  for (const d of MAP.decor) props.push({ kind: d.kind, x: d.x, y: d.y, team: d.team, decor: true });
  // goal frames: low walls around each goal pocket (the collision is the arena edge itself)
  for (const sx of [-1, 1]) {
    const team = sx < 0 ? 0 : 1;
    props.push({ kind: 'goalwall', team, x: sx * (HALF_W + GOAL_DEPTH + 0.45), y: 0, box: { x: sx * (HALF_W + GOAL_DEPTH + 0.45), y: 0, hw: 0.45, hh: GOAL_HALF + 0.9, ang: 0 }, back: true });
    for (const sy of [-1, 1]) props.push({ kind: 'goalwall', team, x: sx * (HALF_W + GOAL_DEPTH / 2 + 0.6), y: sy * (GOAL_HALF + 0.45), box: { x: sx * (HALF_W + GOAL_DEPTH / 2 + 0.6), y: sy * (GOAL_HALF + 0.45), hw: GOAL_DEPTH / 2 - 0.35, hh: 0.45, ang: 0 } });
  }
  for (const t of forest()) props.push(t);
  // wooden fence along the long sides, spectators behind the far one
  for (let i = 0; i < 18; i++) {
    const x = -21.6 + i * 2.4;
    props.push({ kind: 'fence', x: x + 1.2, y: -HALF_H - 0.3, x0: x, x1: x + 2.4, decor: true });
    props.push({ kind: 'fence', x: x + 1.2, y: HALF_H + 0.45, x0: x, x1: x + 2.4, decor: true, low: true });
  }
  const crowd = ['pip', 'hazel', 'fenna', 'hoot', 'sunny', 'mika', 'bucky', 'lumi', 'knut', 'greta'];
  for (let row = 0; row < 2; row++) for (let i = 0; i < 25; i++) {
    const n = row * 40 + i, x = -20.8 + i * 1.72 + row * 0.8 + (hash(n * 3.3) - 0.5) * 0.5;
    if (hash(n * 7.7) < 0.14) continue;
    props.push({ kind: 'fan', x, y: -HALF_H - 1.2 - row * 1.15, hero: crowd[(hash(n * 5.1) * crowd.length) | 0], team: x < -2 ? 0 : x > 2 ? 1 : n % 2, n, decor: true });
  }
  for (const pr of props) pr.sortY = pr.y + (pr.sortBias || 0);
  return props;
}

// Sprites are rendered once per camera scale and reused every frame.
export class Sprites {
  constructor() { this.scale = 0; this.map = new Map(); }
  get(key, scale, w, h, draw) {
    if (scale !== this.scale) { this.map.clear(); this.scale = scale; }
    let s = this.map.get(key);
    if (!s) {
      s = document.createElement('canvas');
      s.width = Math.ceil(w); s.height = Math.ceil(h);
      draw(s.getContext('2d'), s.width, s.height);
      this.map.set(key, s);
    }
    return s;
  }
}

function drawTree(c, w, h, u, variant) {
  // u = pixels per world unit at tree scale 1
  const cx = w / 2, base = h - u * 0.25;
  c.fillStyle = '#5b4030'; c.fillRect(cx - u * 0.16, base - u * 0.9, u * 0.32, u * 0.9);
  const tiers = 4;
  const greens = [['#1f5a4a', '#184536'], ['#24634f', '#1a4a3a'], ['#2a6d55', '#1d5240']][variant % 3];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const y0 = base - u * (0.55 + t * 2.1), wd = u * (1.25 - t * 0.78), ht = u * 1.2;
    c.beginPath(); c.moveTo(cx, y0 - ht); c.lineTo(cx + wd, y0); c.quadraticCurveTo(cx, y0 + u * 0.22, cx - wd, y0); c.closePath();
    const g = c.createLinearGradient(cx - wd, 0, cx + wd, 0);
    g.addColorStop(0, greens[0]); g.addColorStop(1, greens[1]);
    c.fillStyle = g; c.fill();
    // snow cap on each tier
    c.beginPath(); c.moveTo(cx, y0 - ht); c.lineTo(cx + wd * 0.62, y0 - ht * 0.36);
    c.quadraticCurveTo(cx + wd * 0.3, y0 - ht * 0.2, cx + wd * 0.1, y0 - ht * 0.38);
    c.quadraticCurveTo(cx - wd * 0.2, y0 - ht * 0.14, cx - wd * 0.45, y0 - ht * 0.36);
    c.quadraticCurveTo(cx - wd * 0.55, y0 - ht * 0.3, cx - wd * 0.66, y0 - ht * 0.33);
    c.closePath();
    c.fillStyle = '#f4f9ff'; c.fill();
  }
}

function drawRock(c, w, h, u, r) {
  const cx = w / 2, base = h - r * u * 0.3;
  const pts = [[-1, 0], [-0.82, -0.75], [-0.3, -1.12], [0.35, -1.0], [0.9, -0.55], [1, 0], [0.5, 0.22], [-0.5, 0.22]];
  c.beginPath(); pts.forEach(([x, y], i) => { const X = cx + x * r * u, Y = base + y * r * u * 0.95; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath();
  const g = c.createLinearGradient(cx - r * u, 0, cx + r * u, 0);
  g.addColorStop(0, '#93a4bd'); g.addColorStop(0.55, '#74869f'); g.addColorStop(1, '#55657e');
  c.fillStyle = g; c.fill();
  c.strokeStyle = '#3c4a61'; c.lineWidth = Math.max(1.5, u * 0.05); c.lineJoin = 'round'; c.stroke();
  c.strokeStyle = 'rgba(40,55,80,0.35)'; c.lineWidth = Math.max(1, u * 0.03);
  c.beginPath(); c.moveTo(cx - 0.3 * r * u, base - 1.12 * r * u * 0.95); c.lineTo(cx - 0.05 * r * u, base - 0.3 * r * u); c.lineTo(cx + 0.5 * r * u, base + 0.2 * r * u); c.stroke();
  // snow cap
  c.beginPath();
  c.moveTo(cx - 0.86 * r * u, base - 0.66 * r * u); c.lineTo(cx - 0.3 * r * u, base - 1.14 * r * u); c.lineTo(cx + 0.36 * r * u, base - 1.02 * r * u); c.lineTo(cx + 0.92 * r * u, base - 0.5 * r * u);
  c.quadraticCurveTo(cx + 0.6 * r * u, base - 0.4 * r * u, cx + 0.4 * r * u, base - 0.62 * r * u);
  c.quadraticCurveTo(cx + 0.1 * r * u, base - 0.4 * r * u, cx - 0.2 * r * u, base - 0.66 * r * u);
  c.quadraticCurveTo(cx - 0.5 * r * u, base - 0.42 * r * u, cx - 0.86 * r * u, base - 0.66 * r * u);
  c.fillStyle = '#f6fbff'; c.fill();
}

// Extruded oriented box, used for barricades, fort walls and Knut's wall.
export function drawBox3D(ctx, cam, b, height, top, side, edge, alpha = 1) {
  const c = Math.cos(b.ang || 0), s = Math.sin(b.ang || 0);
  const cs = [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].map(([lx, ly]) => [b.x + lx * c - ly * s, b.y + lx * s + ly * c]);
  const P = cs.map(([x, y]) => [cam.X(x), cam.Y(y)]);
  const dz = height * cam.scale * ZS;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.5, cam.scale * 0.045); ctx.strokeStyle = edge;
  for (let i = 0; i < 4; i++) {
    const a = cs[i], d = cs[(i + 1) % 4];
    // outward normal of this edge; draw faces that look towards the viewer (+y)
    const nx = d[1] - a[1], ny = -(d[0] - a[0]);
    if (-ny <= 0.001 && !(Math.abs(ny) < 0.001 && nx > 0)) continue;
    const A = P[i], D = P[(i + 1) % 4];
    ctx.beginPath(); ctx.moveTo(A[0], A[1]); ctx.lineTo(D[0], D[1]); ctx.lineTo(D[0], D[1] - dz); ctx.lineTo(A[0], A[1] - dz); ctx.closePath();
    ctx.fillStyle = Math.abs(nx) > Math.abs(ny) ? shade(side, -0.12) : side; ctx.fill(); ctx.stroke();
  }
  ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1] - dz) : ctx.moveTo(p[0], p[1] - dz))); ctx.closePath();
  ctx.fillStyle = top; ctx.fill(); ctx.stroke();
  ctx.restore();
  return P;
}

// a round, shaded clump of packed snow
function lump(ctx, x, y, rx, ry) {
  const g = ctx.createRadialGradient(x - rx * 0.3, y - ry * 0.5, rx * 0.1, x, y, rx * 1.05);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#eaf3fc'); g.addColorStop(1, '#aec7e3');
  ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 7); ctx.fill(); ctx.stroke();
}

function drawFence(ctx, cam, pr, u) {
  const h = pr.low ? 0.5 : 0.85, xa = cam.X(pr.x0), xb = cam.X(pr.x1), y = cam.Y(pr.y);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const rail = (z) => {
    const Y = cam.Y(pr.y, z);
    ctx.strokeStyle = '#3f2a1c'; ctx.lineWidth = u * 0.17; ctx.beginPath(); ctx.moveTo(xa, Y); ctx.lineTo(xb, Y); ctx.stroke();
    ctx.strokeStyle = '#94633f'; ctx.lineWidth = u * 0.1; ctx.stroke();
    ctx.strokeStyle = '#f6fbff'; ctx.lineWidth = u * 0.06; ctx.beginPath(); ctx.moveTo(xa + u * 0.2, Y - u * 0.07); ctx.lineTo(xb - u * 0.2, Y - u * 0.07); ctx.stroke();
  };
  rail(h * 0.42); rail(h * 0.85);
  const top = cam.Y(pr.y, h + 0.12);
  ctx.strokeStyle = '#3f2a1c'; ctx.lineWidth = u * 0.28; ctx.beginPath(); ctx.moveTo(xa, y); ctx.lineTo(xa, top); ctx.stroke();
  ctx.strokeStyle = '#80543a'; ctx.lineWidth = u * 0.19; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ellipse(ctx, xa, top - u * 0.1, u * 0.2, u * 0.11); ctx.fill();
  // snow piled against the foot
  ctx.fillStyle = '#f3f9ff';
  for (let k = 0; k < 4; k++) { const X = xa + (xb - xa) * (k + 0.5) / 4; ellipse(ctx, X, y + u * 0.04, u * (0.42 + hash(pr.x0 * 3 + k) * 0.16), u * (0.15 + hash(pr.x0 + k * 5) * 0.06)); ctx.fill(); }
  if (!pr.low && Math.round((pr.x0 + 21.6) / 2.4) % 2 === 0) {
    // pole and cable of the string lights
    const pt = cam.Y(pr.y, 1.75);
    ctx.strokeStyle = '#3f2a1c'; ctx.lineWidth = u * 0.12; ctx.beginPath(); ctx.moveTo(xa, top); ctx.lineTo(xa, pt); ctx.stroke();
    ctx.strokeStyle = 'rgba(25,35,60,0.85)'; ctx.lineWidth = Math.max(1, u * 0.035);
    const xc = cam.X(pr.x0 + 4.8);
    if (pr.x0 < 19) { ctx.beginPath(); for (let k = 0; k <= 12; k++) { const X = xa + (xc - xa) * k / 12, Y = cam.Y(pr.y, 1.72 - Math.sin(k / 12 * Math.PI) * 0.42); k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); } ctx.stroke(); }
  }
}

// cheer: [excitement of team 0, team 1], 0..1
export function drawProp(ctx, cam, sprites, pr, time, cheer) {
  const u = cam.scale, x = cam.X(pr.x), y = cam.Y(pr.y);
  switch (pr.kind) {
    case 'tree': {
      const s = pr.s * (pr.decor ? 1.15 : 1);
      const w = u * 2.8 * s, h = u * 4.6 * s;
      if (x < -w || x > cam.w + w || y < -20 || y - h > cam.h) return;
      const sp = sprites.get('tree' + pr.v + ':' + s.toFixed(2), u, w, h, (c, W, H) => drawTree(c, W, H, u * s, pr.v));
      if (pr.fade < 0.99) ctx.globalAlpha = pr.fade;
      ctx.drawImage(sp, x - w / 2, y - h + u * 0.25 * s);
      ctx.globalAlpha = 1;
      break;
    }
    case 'rock': {
      const w = u * pr.r * 2.4, h = u * pr.r * 2.2;
      const sp = sprites.get('rock' + pr.r, u, w, h, (c, W, H) => drawRock(c, W, H, u, pr.r));
      ctx.drawImage(sp, x - w / 2, y - h + pr.r * u * 0.62);
      break;
    }
    case 'tower': {
      const t = pr.x < 0 ? 0 : 1, r = pr.r * u, hgt = 2.3 * u * ZS;
      // body
      const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#dbe8f6'); g.addColorStop(1, '#b3c9e2');
      ctx.fillStyle = g; ctx.strokeStyle = '#6f8fb5'; ctx.lineWidth = Math.max(1.5, u * 0.045);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * YS, 0, 0, Math.PI); ctx.lineTo(x - r, y - hgt); ctx.lineTo(x + r, y - hgt); ctx.closePath(); ctx.fill(); ctx.stroke();
      // block lines
      ctx.strokeStyle = 'rgba(120,155,200,0.45)'; ctx.lineWidth = Math.max(1, u * 0.025);
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.ellipse(x, y - hgt * i / 4, r, r * YS, 0, 0.1, Math.PI - 0.1); ctx.stroke(); }
      // team band and top
      ctx.fillStyle = TEAM[t].main; ctx.beginPath(); ctx.ellipse(x, y - hgt * 0.86, r * 1.02, r * YS, 0, 0, Math.PI); ctx.lineTo(x - r * 1.02, y - hgt); ctx.lineTo(x + r * 1.02, y - hgt); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f7fbff'; ctx.strokeStyle = '#6f8fb5'; ctx.lineWidth = Math.max(1.5, u * 0.045);
      ellipse(ctx, x, y - hgt, r * 1.08, r * 1.08 * YS); ctx.fill(); ctx.stroke();
      // flag
      const fh = 1.5 * u;
      ctx.strokeStyle = '#5b4030'; ctx.lineWidth = Math.max(2, u * 0.07);
      ctx.beginPath(); ctx.moveTo(x, y - hgt); ctx.lineTo(x, y - hgt - fh); ctx.stroke();
      ctx.fillStyle = TEAM[t].main; ctx.strokeStyle = TEAM[t].dark; ctx.lineWidth = Math.max(1, u * 0.03);
      const dir = pr.x < 0 ? 1 : -1, wv = Math.sin(time * 3 + pr.y) * u * 0.08;
      ctx.beginPath(); ctx.moveTo(x, y - hgt - fh); ctx.quadraticCurveTo(x + dir * u * 0.5, y - hgt - fh + u * 0.1 + wv, x + dir * u * 1.0, y - hgt - fh + u * 0.28 - wv);
      ctx.quadraticCurveTo(x + dir * u * 0.5, y - hgt - fh + u * 0.5 + wv, x, y - hgt - fh + u * 0.58); ctx.closePath(); ctx.fill(); ctx.stroke();
      break;
    }
    case 'fort': {
      const b = pr.box;
      // only the inner strip is drawn as wall; the rest is the closed corner behind it
      drawBox3D(ctx, cam, { x: b.x, y: b.y, hw: b.hw, hh: b.hh, ang: b.ang }, 0.95, '#f4f9ff', '#cfdff0', '#7f9cc0');
      ctx.save(); ctx.strokeStyle = 'rgba(120,155,200,0.4)'; ctx.lineWidth = Math.max(1, u * 0.03);
      { const c0 = Math.cos(b.ang), s0 = Math.sin(b.ang); ctx.beginPath();
        for (let k = -7; k <= 7; k += 1.4) { const ax = b.x + c0 * k + s0 * b.hh, ay = b.y + s0 * k - c0 * b.hh, bx = b.x + c0 * k - s0 * b.hh, by = b.y + s0 * k + c0 * b.hh; ctx.moveTo(cam.X(ax), cam.Y(ay, 0.95)); ctx.lineTo(cam.X(bx), cam.Y(by, 0.95)); }
        ctx.moveTo(cam.X(b.x - c0 * b.hw), cam.Y(b.y - s0 * b.hw, 0.95)); ctx.lineTo(cam.X(b.x + c0 * b.hw), cam.Y(b.y + s0 * b.hw, 0.95)); ctx.stroke(); }
      ctx.restore();
      // crenellation along the wall
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#8aa6c8'; ctx.lineWidth = Math.max(1, u * 0.03);
      for (let k = -3; k <= 3; k++) {
        const wx = b.x + c * k * 2.0, wy = b.y + s * k * 2.0;
        // towards the arena centre
        const nx = -s, ny = c;
        const sgn = (nx * -b.x + ny * -b.y) > 0 ? 1 : -1;
        const px = wx + nx * sgn * (b.hh - 0.45), py = wy + ny * sgn * (b.hh - 0.45);
        const X = cam.X(px), Y = cam.Y(py, 0.95);
        lump(ctx, X, Y - u * 0.2, u * 0.46, u * 0.36);
      }
      break;
    }
    case 'barricade': {
      const b = pr.box;
      drawBox3D(ctx, cam, b, 0.8, '#f6fbff', '#cbdcef', '#7f9cc0');
      // packed snow lumps along the top
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#8aa6c8'; ctx.lineWidth = Math.max(1, u * 0.03);
      for (let k = -2; k <= 2; k++) {
        const X = cam.X(b.x - s * k * 0.85), Y = cam.Y(b.y + c * k * 0.85, 0.8);
        lump(ctx, X, Y - u * 0.2, u * 0.52, u * 0.38);
      }
      break;
    }
    case 'goalwall': {
      const t = TEAM[pr.team];
      drawBox3D(ctx, cam, pr.box, pr.back ? 1.5 : 1.1, mix('#ffffff', t.light, 0.5), mix('#d6e4f5', t.main, 0.45), t.dark);
      if (pr.back) {
        // a net of crossed lines on the side that faces the arena
        const b = pr.box, inner = b.x < 0 ? b.x + b.hw : b.x - b.hw;
        ctx.save();
        ctx.strokeStyle = rgba('#ffffff', 0.65); ctx.lineWidth = Math.max(1, u * 0.035);
        const yA = -b.hh, yB = b.hh, top = 1.5;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const y = yA + (yB - yA) * k / 10;
          ctx.moveTo(cam.X(inner), cam.Y(y, 0)); ctx.lineTo(cam.X(inner), cam.Y(y, top));
        }
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case 'logs': {
      // three logs: two on the snow, one on top, snow lying on them
      const b = pr.box;
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      const rad = 0.3;
      const logs = [[-0.27, rad], [0.27, rad], [0, rad * 2.55]].sort((p, q) => (p[0] * c) - (q[0] * c));
      // the log further from the viewer first; the top one last
      logs.sort((p, q) => (p[1] - q[1]) || ((p[0] * c) - (q[0] * c)));
      ctx.lineCap = 'round';
      for (const [o, z] of logs) {
        const ax = b.x - c * b.hw - s * o, ay = b.y - s * b.hw + c * o, bx = b.x + c * b.hw - s * o, by = b.y + s * b.hw + c * o;
        const X0 = cam.X(ax), Y0 = cam.Y(ay, z), X1 = cam.X(bx), Y1 = cam.Y(by, z);
        ctx.strokeStyle = '#3f2a1c'; ctx.lineWidth = rad * 2 * u * 0.98; ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X1, Y1); ctx.stroke();
        ctx.strokeStyle = '#8a5c3c'; ctx.lineWidth = rad * 2 * u * 0.82; ctx.beginPath(); ctx.moveTo(X0, Y0); ctx.lineTo(X1, Y1); ctx.stroke();
        ctx.strokeStyle = '#a57349'; ctx.lineWidth = rad * 2 * u * 0.3; ctx.beginPath(); ctx.moveTo(X0, Y0 - rad * u * 0.2); ctx.lineTo(X1, Y1 - rad * u * 0.2); ctx.stroke();
        // snow on top
        ctx.strokeStyle = '#f6fbff'; ctx.lineWidth = rad * 2 * u * 0.42; ctx.beginPath(); ctx.moveTo(X0 + (X1 - X0) * 0.08, Y0 + (Y1 - Y0) * 0.08 - rad * u * 0.62); ctx.lineTo(X0 + (X1 - X0) * 0.92, Y0 + (Y1 - Y0) * 0.92 - rad * u * 0.62); ctx.stroke();
        // the cut end that faces the viewer
        const ex = Y1 > Y0 ? X1 : X0, ey = Y1 > Y0 ? Y1 : Y0;
        ctx.fillStyle = '#e2bd88'; ctx.strokeStyle = '#3f2a1c'; ctx.lineWidth = Math.max(1, u * 0.035);
        ellipse(ctx, ex, ey, rad * u * 0.86, rad * u * 0.9); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(110,70,40,0.6)'; ellipse(ctx, ex, ey, rad * u * 0.5, rad * u * 0.52); ctx.stroke(); ellipse(ctx, ex, ey, rad * u * 0.2, rad * u * 0.2); ctx.stroke();
      }
      break;
    }
    case 'igloo': {
      const r = 1.7 * u;
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.7, r * 0.1, x, y - r * 0.3, r * 1.2);
      g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bcd0e8');
      ctx.fillStyle = g; ctx.strokeStyle = '#7f9cc0'; ctx.lineWidth = Math.max(1.5, u * 0.045);
      ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.95, 0, Math.PI, 0); ctx.ellipse(x, y, r, r * YS * 0.5, 0, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(120,155,200,0.5)'; ctx.lineWidth = Math.max(1, u * 0.025);
      for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.ellipse(x, y, r * Math.cos(i * 0.36), r * 0.95 * 0.3, 0, Math.PI * 1.02, -0.06); ctx.save(); ctx.translate(0, -r * 0.95 * Math.sin(i * 0.36)); ctx.stroke(); ctx.restore(); }
      const dir = pr.x < 0 ? 1 : -1;
      ctx.fillStyle = '#2b3d5c';
      ctx.beginPath(); ctx.ellipse(x + dir * r * 0.5, y + r * 0.12, r * 0.3, r * 0.42, 0, Math.PI, 0); ctx.lineTo(x + dir * r * 0.5 + r * 0.3, y + r * 0.2); ctx.lineTo(x + dir * r * 0.5 - r * 0.3, y + r * 0.2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,190,90,0.55)';
      ctx.beginPath(); ctx.ellipse(x + dir * r * 0.5, y + r * 0.16, r * 0.2, r * 0.28, 0, Math.PI, 0); ctx.closePath(); ctx.fill();
      break;
    }
    case 'lantern': {
      const hgt = 1.7 * u * ZS;
      ctx.strokeStyle = '#3d2c22'; ctx.lineWidth = Math.max(2, u * 0.09); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - hgt); ctx.stroke();
      const fl = 0.85 + Math.sin(time * 9 + pr.x * 3) * 0.08 + Math.sin(time * 23 + pr.y) * 0.05;
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(x, y - hgt, 0, x, y - hgt, u * 2.4 * fl);
      g.addColorStop(0, 'rgba(255,200,110,0.55)'); g.addColorStop(0.3, 'rgba(255,170,80,0.18)'); g.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = g; ctx.fillRect(x - u * 2.5, y - hgt - u * 2.5, u * 5, u * 5);
      ctx.restore();
      ctx.fillStyle = '#ffe9b0'; ctx.strokeStyle = '#3d2c22'; ctx.lineWidth = Math.max(1.5, u * 0.05);
      ctx.beginPath(); ctx.roundRect(x - u * 0.17, y - hgt - u * 0.2, u * 0.34, u * 0.4, u * 0.06); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f4f9ff'; ctx.beginPath(); ctx.ellipse(x, y - hgt - u * 0.22, u * 0.24, u * 0.1, 0, 0, 7); ctx.fill();
      break;
    }
    case 'fence': if (x > -u * 3 && x < cam.w + u * 3) drawFence(ctx, cam, pr, u); break;
    case 'fan': {
      const w = u * 1.5, h = u * 1.9;
      if (x < -w || x > cam.w + w) return;
      const ex = cheer[pr.team], idle = Math.max(0, Math.sin(time * 1.1 + pr.n * 2.1) - 0.93) * 3;
      const hop = Math.abs(Math.sin(time * (5 + (pr.n % 5) * 0.5) + pr.n)) * (ex * 0.6 + idle);
      const sad = cheer[1 - pr.team] > 0.3 && ex < 0.1;
      const key = 'fan:' + pr.hero + pr.team + (ex > 0.25 ? 'y' : sad ? 's' : 'n');
      const sp = sprites.get(key, u, w, h, (c, W, H) => {
        const fake = { scale: u, X: (vx) => W / 2 + vx * u, Y: (vy, vz = 0) => H * 0.9 + vy * u - vz * u * 0.9 };
        drawHero(c, fake, { id: 1, team: pr.team, hero: { id: pr.hero, r: 0.36 } }, {
          x: 0, y: 0, z: 0, face: sad ? 2.2 : 1.45, speed: 0, walk: 0, me: false, noRing: true, flash: 0, hitAge: 99, throwAge: 99, frozen: false, slide: false,
          charging: false, charge: 0, windup: ex > 0.25 ? 0.9 : -1, castBall: false, both: ex > 0.25, alpha: 1,
        }, 0.1);
      });
      ctx.drawImage(sp, x - w / 2, y - h * 0.9 - hop * u);
      break;
    }
    case 'flag': break; // flags live on the towers
  }
}

// Warm light pools on the floor under the lanterns (drawn right after the ground).
export function drawLanternLight(ctx, cam, time) {
  ctx.save(); ctx.globalCompositeOperation = 'soft-light';
  for (const d of MAP.decor) {
    if (d.kind !== 'lantern') continue;
    const x = cam.X(d.x), y = cam.Y(d.y), r = cam.scale * 3.2;
    if (x < -r || x > cam.w + r) continue;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,190,90,0.55)'); g.addColorStop(1, 'rgba(255,190,90,0)');
    ctx.fillStyle = g;
    ctx.save(); ctx.translate(x, y); ctx.scale(1, YS); ctx.translate(-x, -y);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
  }
  ctx.restore();
  void time;
}

export function drawGround(ctx, cam, ground, decals) {
  const x = cam.X(-GX), y = cam.Y(-GY), w = GW * cam.scale, h = GH * cam.scale * YS;
  ctx.drawImage(ground, x, y, w, h);
  ctx.drawImage(decals.cv, x, y, w, h);
}

export { mix };
