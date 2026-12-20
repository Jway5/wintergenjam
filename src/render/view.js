// Camera and the oblique 3/4 projection used for everything on screen.
// World: x to the right, y towards the viewer, z up. Screen y is world y squashed, minus height.

export const YS = 0.62;   // how much the ground's depth axis is squashed
export const ZS = 0.9;    // screen units per unit of height

export const TEAM = [
  { name: 'Aurora', main: '#3db8ff', dark: '#1b6fb3', light: '#b9e6ff', glow: 'rgba(61,184,255,' },
  { name: 'Ember', main: '#ff7a3d', dark: '#b3431b', light: '#ffd2b9', glow: 'rgba(255,122,61,' },
];

export class Camera {
  constructor() { this.x = 0; this.y = 0; this.scale = 40; this.w = 1280; this.h = 720; this.shake = 0; this.sx = 0; this.sy = 0; }
  resize(w, h) { this.w = w; this.h = h; this.scale = Math.max(w / 31, h / (30 * YS)); }
  X(x) { return (x - this.x) * this.scale + this.w / 2 + this.sx; }
  Y(y, z = 0) { return (y - this.y) * this.scale * YS - z * this.scale * ZS + this.h / 2 + this.sy; }
  worldX(sx) { return (sx - this.w / 2) / this.scale + this.x; }
  worldY(sy) { return (sy - this.h / 2) / (this.scale * YS) + this.y; }
  addShake(a) { this.shake = Math.min(1.6, this.shake + a); }
  update(dt, time) {
    this.shake *= Math.exp(-7 * dt);
    const s = this.shake * this.scale * 0.18;
    this.sx = Math.sin(time * 71) * s; this.sy = Math.cos(time * 53) * s;
  }
}

// ---- colour helpers

const cache = new Map();
function parse(c) {
  let v = cache.get(c);
  if (v) return v;
  if (c[0] === '#') {
    const n = c.length === 4
      ? [parseInt(c[1] + c[1], 16), parseInt(c[2] + c[2], 16), parseInt(c[3] + c[3], 16)]
      : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    v = n;
  } else v = [255, 255, 255];
  cache.set(c, v);
  return v;
}
// Mix colour a towards b by t (0..1).
export function mix(a, b, t) {
  if (t <= 0) return a;
  const A = parse(a), B = parse(b);
  return `rgb(${(A[0] + (B[0] - A[0]) * t) | 0},${(A[1] + (B[1] - A[1]) * t) | 0},${(A[2] + (B[2] - A[2]) * t) | 0})`;
}
export function shade(c, t) { return t >= 0 ? mix(c, '#ffffff', t) : mix(c, '#0b1630', -t); }
export function rgba(c, a) { const A = parse(c); return `rgba(${A[0]},${A[1]},${A[2]},${a})`; }

export function ellipse(ctx, x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, Math.PI * 2); }

// Tiny seeded hash noise for placing decoration deterministically.
export function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
