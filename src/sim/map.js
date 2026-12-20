// Arena geometry: static collision, spawn points, pickups and the navigation grid for bots.
// The arena is mirrored left/right (teams) and top/bottom.

import { circleBox, circleCircle, dist2 } from './geom.js';

export const HALF_W = 30;      // playfield spans x in [-30, 30]
export const HALF_H = 17;      // and y in [-17, 17]
export const GOAL_HALF = 4.6;  // half width of the goal mouth
export const GOAL_DEPTH = 3.6; // how deep the goal pocket is

function mirror4(list, make) {
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) list.push(make(sx, sy));
}
function mirrorX(list, make) { for (const sx of [-1, 1]) list.push(make(sx)); }

function buildMap() {
  const boxes = [];   // {x,y,hw,hh,ang,kind}
  const circles = []; // {x,y,r,kind}

  // outer walls (thick, so nothing tunnels out)
  boxes.push({ x: 0, y: -(HALF_H + 3), hw: HALF_W + 8, hh: 3, ang: 0, kind: 'edge' });
  boxes.push({ x: 0, y: (HALF_H + 3), hw: HALF_W + 8, hh: 3, ang: 0, kind: 'edge' });
  const sideH = (HALF_H - GOAL_HALF) / 2;
  mirror4(boxes, (sx, sy) => ({ x: sx * (HALF_W + 3), y: sy * (GOAL_HALF + sideH), hw: 3, hh: sideH, ang: 0, kind: 'edge' }));
  mirrorX(boxes, (sx) => ({ x: sx * (HALF_W + GOAL_DEPTH + 2), y: 0, hw: 2, hh: GOAL_HALF + 1, ang: 0, kind: 'goalback' }));

  // goal posts (fort towers)
  mirror4(circles, (sx, sy) => ({ x: sx * (HALF_W - 0.1), y: sy * (GOAL_HALF + 0.9), r: 1.0, kind: 'tower' }));

  // fort walls: each end of the arena is a funnel, so a ball rolled along the edge slides
  // into the goal mouth instead of dying in a corner. The collision box fills the whole
  // corner behind the wall (nobody can blink in there); `vis` is the wall that is drawn.
  const fort = (sx, sy, half) => ({ x: sx * (26.35 + 0.84 * half), y: sy * (11.55 + 0.543 * half), hw: 7.5, hh: half, ang: Math.atan2(sy * 11.9, -sx * 7.7) });
  mirror4(boxes, (sx, sy) => ({ ...fort(sx, sy, 3.7), kind: 'fort', vis: fort(sx, sy, 1.5) }));

  // snow barricades in front of each fort (cover for defenders)
  mirror4(boxes, (sx, sy) => ({ x: sx * 21.5, y: sy * 8.2, hw: 0.55, hh: 2.1, ang: sx * sy * 0.35, kind: 'barricade' }));

  // rocks flanking the main lane
  mirror4(circles, (sx, sy) => ({ x: sx * 13.5, y: sy * 6.9, r: 1.25, kind: 'rock' }));

  // pine trees stand along the edge, tight against the wall, so the big ball can never
  // wedge behind one. Every gap in this arena is either closed or wide enough for the ball.
  const trees = [[4.2, 16.5], [9.6, 16.4], [15.4, 16.5], [20.6, 16.4]];
  for (const [tx, ty] of trees) mirror4(circles, (sx, sy) => ({ x: sx * tx, y: sy * ty, r: 0.65, kind: 'tree' }));

  // log piles near the pond
  mirror4(boxes, (sx, sy) => ({ x: sx * 6.2, y: sy * 10.4, hw: 1.7, hh: 0.5, ang: -sx * sy * 0.5, kind: 'logs' }));

  const spawns = [[], []];
  const sp = [[-20.5, -13.4], [-20.5, 13.4], [-18.4, -14.8], [-18.4, 14.8], [-22.8, -9.8]];
  for (const [x, y] of sp) { spawns[0].push({ x, y }); spawns[1].push({ x: -x, y }); }

  // hot cocoa on both sides, presents on the centre line
  const pickups = [{ x: -18.5, y: 0 }, { x: 18.5, y: 0 }];
  mirror4(pickups, (sx, sy) => ({ x: sx * 11.6, y: sy * 13.2 }));
  const gifts = [{ x: 0, y: -12.6 }, { x: 0, y: 12.6 }];

  // purely visual things the renderer places (no collision)
  const decor = [];
  mirror4(decor, (sx, sy) => ({ x: sx * 28.2, y: sy * 14.6, kind: 'igloo' }));
  mirror4(decor, (sx, sy) => ({ x: sx * 23.5, y: sy * 4.6, kind: 'lantern' }));
  mirror4(decor, (sx, sy) => ({ x: sx * 9.5, y: sy * 5.2, kind: 'lantern' }));
  mirrorX(decor, (sx) => ({ x: sx * 28.6, y: -6.6, kind: 'flag', team: sx < 0 ? 0 : 1 }));
  mirrorX(decor, (sx) => ({ x: sx * 28.6, y: 6.6, kind: 'flag', team: sx < 0 ? 0 : 1 }));

  return {
    boxes, circles, spawns, pickups, gifts, decor,
    pond: { x: 0, y: 0, rx: 8.2, ry: 5.4 },
    ballSpawn: { x: 0, y: 0 },
  };
}

export const MAP = buildMap();

export function onIce(x, y) {
  const p = MAP.pond;
  const dx = (x - p.x) / p.rx, dy = (y - p.y) / p.ry;
  return dx * dx + dy * dy < 1;
}

// First static obstacle a circle overlaps, as {nx, ny, depth, obj}; null when free.
export function hitStatic(x, y, r) {
  for (const b of MAP.boxes) {
    if (Math.abs(x - b.x) > b.hw + b.hh + r) continue;
    const h = circleBox(x, y, r, b);
    if (h) { h.obj = b; return h; }
  }
  for (const c of MAP.circles) {
    const h = circleCircle(x, y, r, c.x, c.y, c.r);
    if (h) { h.obj = c; return h; }
  }
  return null;
}

// Push a circle out of all static geometry. Mutates and returns `out` = {x, y, nx, ny, hit}.
export function resolveStatic(x, y, r, out) {
  out.hit = false; out.nx = 0; out.ny = 0;
  for (let iter = 0; iter < 4; iter++) {
    let any = false;
    for (const b of MAP.boxes) {
      if (Math.abs(x - b.x) > b.hw + b.hh + r) continue;
      const h = circleBox(x, y, r, b);
      if (h) { x += h.nx * h.depth; y += h.ny * h.depth; out.nx = h.nx; out.ny = h.ny; out.hit = true; any = true; }
    }
    for (const c of MAP.circles) {
      const h = circleCircle(x, y, r, c.x, c.y, c.r);
      if (h) { x += h.nx * h.depth; y += h.ny * h.depth; out.nx = h.nx; out.ny = h.ny; out.hit = true; any = true; }
    }
    if (!any) break;
  }
  out.x = x; out.y = y;
  return out;
}

export function isFree(x, y, r) { return hitStatic(x, y, r) === null; }

// Is the straight line a->b free of static obstacles for a circle of radius r?
export function lineFree(ax, ay, bx, by, r) {
  const dx = bx - ax, dy = by - ay;
  const d = Math.sqrt(dx * dx + dy * dy);
  const steps = Math.max(1, Math.ceil(d / 0.5));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (hitStatic(ax + dx * t, ay + dy * t, r)) return false;
  }
  return true;
}

// ---------------------------------------------------------------- navigation grid

const CELL = 1;
const GX0 = -(HALF_W + GOAL_DEPTH), GY0 = -HALF_H;
const GW = Math.round((HALF_W + GOAL_DEPTH) * 2 / CELL), GH = Math.round(HALF_H * 2 / CELL);
const blocked = new Uint8Array(GW * GH);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
  const x = GX0 + (i + 0.5) * CELL, y = GY0 + (j + 0.5) * CELL;
  blocked[j * GW + i] = hitStatic(x, y, 0.75) ? 1 : 0;
}
function cellOf(x, y) {
  let i = Math.floor((x - GX0) / CELL), j = Math.floor((y - GY0) / CELL);
  if (i < 0) i = 0; else if (i >= GW) i = GW - 1;
  if (j < 0) j = 0; else if (j >= GH) j = GH - 1;
  return j * GW + i;
}
function nearestOpen(c) {
  if (!blocked[c]) return c;
  const ci = c % GW, cj = (c / GW) | 0;
  for (let rad = 1; rad < 6; rad++) {
    for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      if (!blocked[j * GW + i]) return j * GW + i;
    }
  }
  return c;
}

const gScore = new Float32Array(GW * GH);
const cameFrom = new Int32Array(GW * GH);
const closed = new Uint8Array(GW * GH);
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

// A* on the grid. Returns a list of waypoints [{x,y}, ...] ending at the target, or null.
export function findPath(ax, ay, bx, by) {
  const start = nearestOpen(cellOf(ax, ay)), goal = nearestOpen(cellOf(bx, by));
  if (start === goal) return [{ x: bx, y: by }];
  gScore.fill(Infinity); closed.fill(0);
  const open = [start];
  gScore[start] = 0; cameFrom[start] = -1;
  const gi = goal % GW, gj = (goal / GW) | 0;
  const fOf = (c) => {
    const i = c % GW, j = (c / GW) | 0;
    const dx = Math.abs(i - gi), dy = Math.abs(j - gj);
    return gScore[c] + Math.max(dx, dy) + 0.414 * Math.min(dx, dy);
  };
  let guard = 0;
  while (open.length && guard++ < 4000) {
    let bi = 0, bf = fOf(open[0]);
    for (let k = 1; k < open.length; k++) { const f = fOf(open[k]); if (f < bf) { bf = f; bi = k; } }
    const cur = open[bi];
    open[bi] = open[open.length - 1]; open.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const ci = cur % GW, cj = (cur / GW) | 0;
    for (const [di, dj, cost] of NB) {
      const i = ci + di, j = cj + dj;
      if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      const n = j * GW + i;
      if (blocked[n] || closed[n]) continue;
      if (di && dj && (blocked[cj * GW + i] || blocked[j * GW + ci])) continue; // no corner cutting
      const g = gScore[cur] + cost;
      if (g < gScore[n]) { gScore[n] = g; cameFrom[n] = cur; open.push(n); }
    }
  }
  if (gScore[goal] === Infinity) return null;
  const cells = [];
  for (let c = goal; c !== -1; c = cameFrom[c]) cells.push(c);
  cells.reverse();
  const pts = cells.map((c) => ({ x: GX0 + ((c % GW) + 0.5) * CELL, y: GY0 + (((c / GW) | 0) + 0.5) * CELL }));
  pts[pts.length - 1] = { x: bx, y: by };
  // string pulling: drop waypoints that can be skipped in a straight line
  const out = [];
  let from = { x: ax, y: ay }, k = 0;
  while (k < pts.length) {
    let far = k;
    for (let m = pts.length - 1; m > k; m--) {
      if (lineFree(from.x, from.y, pts[m].x, pts[m].y, 0.6)) { far = m; break; }
    }
    out.push(pts[far]); from = pts[far]; k = far + 1;
  }
  return out;
}

export function nearestFree(x, y, r) {
  if (isFree(x, y, r)) return { x, y };
  for (let rad = 0.5; rad < 8; rad += 0.5) {
    for (let a = 0; a < 16; a++) {
      const px = x + Math.cos(a * Math.PI / 8) * rad, py = y + Math.sin(a * Math.PI / 8) * rad;
      if (Math.abs(px) < HALF_W - r && Math.abs(py) < HALF_H - r && isFree(px, py, r)) return { x: px, y: py };
    }
  }
  return { x: 0, y: 0 };
}

export function insideArena(x, y) {
  if (Math.abs(y) > HALF_H) return false;
  if (Math.abs(x) <= HALF_W) return true;
  return Math.abs(x) <= HALF_W + GOAL_DEPTH && Math.abs(y) <= GOAL_HALF;
}

export { dist2 };

// Combined direction away from all static geometry within r of the point (zero when clear).
export function repelStatic(x, y, r) {
  let nx = 0, ny = 0;
  for (const b of MAP.boxes) {
    if (Math.abs(x - b.x) > b.hw + b.hh + r) continue;
    const h = circleBox(x, y, r, b);
    if (h) { nx += h.nx * h.depth; ny += h.ny * h.depth; }
  }
  for (const c of MAP.circles) {
    const h = circleCircle(x, y, r, c.x, c.y, c.r);
    if (h) { nx += h.nx * h.depth; ny += h.ny * h.depth; }
  }
  return { nx, ny };
}