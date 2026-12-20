// Small geometry helpers shared by simulation, bots and renderer. No browser APIs.

export const TAU = Math.PI * 2;

export function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function len(x, y) { return Math.sqrt(x * x + y * y); }
export function dist(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return Math.sqrt(dx * dx + dy * dy); }
export function dist2(ax, ay, bx, by) { const dx = bx - ax, dy = by - ay; return dx * dx + dy * dy; }

export function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

// Deterministic PRNG (mulberry32). Returns a function giving floats in [0,1).
export function makeRng(seed) {
  let s = seed >>> 0;
  return function rng() {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Penetration of a circle into an oriented box. Returns null when they do not touch,
// otherwise {nx, ny, depth}: move the circle by n * depth to separate it.
export function circleBox(cx, cy, r, b) {
  const dx = cx - b.x, dy = cy - b.y;
  let lx, ly, c = 1, s = 0;
  if (b.ang) {
    c = Math.cos(b.ang); s = Math.sin(b.ang);
    lx = dx * c + dy * s;
    ly = -dx * s + dy * c;
  } else { lx = dx; ly = dy; }
  const px = clamp(lx, -b.hw, b.hw), py = clamp(ly, -b.hh, b.hh);
  let ox = lx - px, oy = ly - py;
  const d2 = ox * ox + oy * oy;
  let nx, ny, depth;
  if (d2 > 1e-9) {
    if (d2 >= r * r) return null;
    const d = Math.sqrt(d2);
    nx = ox / d; ny = oy / d; depth = r - d;
  } else {
    // centre is inside the box: leave through the nearest face
    const ex = b.hw - Math.abs(lx), ey = b.hh - Math.abs(ly);
    if (ex < ey) { nx = lx < 0 ? -1 : 1; ny = 0; depth = ex + r; }
    else { nx = 0; ny = ly < 0 ? -1 : 1; depth = ey + r; }
  }
  if (b.ang) return { nx: nx * c - ny * s, ny: nx * s + ny * c, depth };
  return { nx, ny, depth };
}

// Penetration of circle A into circle B (pushes A out of B).
export function circleCircle(ax, ay, ar, bx, by, br) {
  const dx = ax - bx, dy = ay - by, rr = ar + br;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rr * rr) return null;
  const d = Math.sqrt(d2);
  if (d < 1e-6) return { nx: 1, ny: 0, depth: rr };
  return { nx: dx / d, ny: dy / d, depth: rr - d };
}

// Does the segment a->b pass within r of point c?
export function segCircle(ax, ay, bx, by, cx, cy, r) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  const px = ax + dx * t, py = ay + dy * t;
  return dist2(px, py, cx, cy) <= r * r;
}

// Distance from point to segment, and the parameter of the closest point.
export function pointSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return { d: dist(px, py, ax + dx * t, ay + dy * t), t };
}
