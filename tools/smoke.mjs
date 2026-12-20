// Headless sanity check of the simulation: random inputs for every hero, looking for
// NaN positions, players outside the arena and exceptions.
import { World } from '../src/sim/world.js';
import { HERO_IDS } from '../src/sim/heroes.js';
import { HALF_W, HALF_H, GOAL_DEPTH, findPath, isFree, insideArena, MAP } from '../src/sim/map.js';
import { makeRng } from '../src/sim/geom.js';

const rng = makeRng(42);
let problems = 0;
for (let round = 0; round < 6; round++) {
  const w = new World({ seed: round + 1 });
  for (let t = 0; t < 2; t++) for (let i = 0; i < 5; i++) w.addPlayer({ team: t, hero: HERO_IDS[(i + round * 3 + t) % HERO_IDS.length], bot: true });
  const counts = {};
  for (let tick = 0; tick < 60 * 90; tick++) {
    if (tick % 12 === 0) {
      for (const p of w.players) {
        const a = rng() * Math.PI * 2;
        const target = w.players[(rng() * w.players.length) | 0];
        const atBall = rng() < 0.5;
        w.setInput(p.id, {
          mx: Math.cos(a), my: Math.sin(a),
          ax: atBall ? w.ball.x : target.x, ay: atBall ? w.ball.y : target.y,
          basic: rng() < 0.6, special: rng() < 0.3, extra: rng() < 0.2,
        });
      }
    }
    w.step();
    for (const e of w.events) counts[e.e] = (counts[e.e] || 0) + 1;
    w.events.length = 0;
    for (const p of w.players) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.hp)) { console.log('NaN player', p.hero.id, tick); problems++; }
      if (Math.abs(p.x) > HALF_W + GOAL_DEPTH + 0.5 || Math.abs(p.y) > HALF_H + 0.5) { console.log('player outside', p.hero.id, p.x.toFixed(1), p.y.toFixed(1), tick); problems++; p.x = 0; p.y = 0; }
    }
    const b = w.ball;
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y)) { console.log('NaN ball', tick); problems++; break; }
    if (b.active && (Math.abs(b.x) > HALF_W + GOAL_DEPTH + 1 || Math.abs(b.y) > HALF_H + 0.5)) { console.log('ball outside', b.x.toFixed(1), b.y.toFixed(1), tick); problems++; b.x = 0; b.y = 0; }
    if (w.phase === 'over') break;
  }
  console.log(`round ${round}: score ${w.score.join(':')} phase ${w.phase} tick ${w.tick}`, JSON.stringify(counts));
}
// Every free spot a blink or a hop could land on must be connected to the spawn points.
{
  const st = 0.25, r = 0.42, key = (i, j) => i * 10000 + j, seen = new Set(), todo = [];
  const free = (i, j) => insideArena(i * st, j * st) && isFree(i * st, j * st, r);
  const s = MAP.spawns[0][0], s0 = [Math.round(s.x / st), Math.round(s.y / st)];
  seen.add(key(...s0)); todo.push(s0);
  while (todo.length) { const [i, j] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = key(i + a, j + b); if (!seen.has(k) && free(i + a, j + b)) { seen.add(k); todo.push([i + a, j + b]); } } }
  let lost = 0, ex = null;
  for (let i = -140; i <= 140; i++) for (let j = -70; j <= 70; j++) if (free(i, j) && !seen.has(key(i, j))) { lost++; ex = [i * st, j * st]; }
  console.log(`reachable cells ${seen.size}, unreachable ${lost}`, ex || '');
  if (lost) problems++;
  for (const team of MAP.spawns) for (const p of team) if (!isFree(p.x, p.y, 0.65)) { console.log('spawn blocked', p); problems++; }
  for (const p of [...MAP.pickups, ...MAP.gifts]) if (!isFree(p.x, p.y, 0.65)) { console.log('pickup blocked', p); problems++; }
}
const path = findPath(-26, -11, 26, 11);
console.log('path waypoints', path ? path.length : null);
console.log(problems ? `PROBLEMS: ${problems}` : 'OK');
process.exit(problems ? 1 : 0);
