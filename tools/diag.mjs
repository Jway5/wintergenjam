// One bot match with a trace of the big ball, for debugging pace.
//   node tools/diag.mjs [seed=1] [seconds=180] [teamSize=5]
import { World } from '../src/sim/world.js';
import { HERO_IDS } from '../src/sim/heroes.js';
import { Bot } from '../src/ai/bot.js';

const seed = +(process.argv[2] ?? 1), secs = +(process.argv[3] ?? 180), size = +(process.argv[4] ?? 5);
const w = new World({ seed });
const bots = [];
for (let team = 0; team < 2; team++) for (let i = 0; i < size; i++) bots.push(new Bot(w, w.addPlayer({ team, hero: HERO_IDS[(i * 3 + team * 2 + seed) % HERO_IDS.length], bot: true }), 2));
const hist = new Array(12).fill(0);
let ev = {};
for (let t = 0; t < secs * 60 && w.phase !== 'over'; t++) {
  for (const b of bots) b.update();
  w.step();
  for (const e of w.events) ev[e.e] = (ev[e.e] || 0) + 1;
  w.events.length = 0;
  const b = w.ball;
  if (b.active) hist[Math.min(11, Math.max(0, Math.floor((b.x + 30) / 5)))]++;
  if (t % 300 === 0) {
    const alive = [0, 0], roles = [{}, {}];
    for (const bot of bots) { if (bot.p.alive) alive[bot.p.team]++; roles[bot.p.team][bot.role] = (roles[bot.p.team][bot.role] || 0) + 1; }
    console.log(`${String(t / 60).padStart(4)}s ball x=${b.x.toFixed(1).padStart(6)} y=${b.y.toFixed(1).padStart(6)} v=${Math.hypot(b.vx, b.vy).toFixed(1)} r=${b.r.toFixed(2)} frozen=${b.frozenT} alive ${alive.join(':')} roles ${JSON.stringify(roles)} score ${w.score.join(':')} ev ${JSON.stringify(ev)}`);
    ev = {};
  }
}
console.log('ball x histogram (5u bins, left to right):', hist.map((h) => Math.round(h / 60)).join(' '));
