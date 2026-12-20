// Bot-versus-bot matches without graphics, for balancing.
//   node tools/balance.mjs [matches=40] [teamSize=5] [level=2] [seed=1]
// Prints match pace and a table per hero: win rate, kills, deaths, damage, healing, push.
import { World } from '../src/sim/world.js';
import { HERO_IDS, HEROES } from '../src/sim/heroes.js';
import { Bot } from '../src/ai/bot.js';
import { makeRng } from '../src/sim/geom.js';

const N = +(process.argv[2] ?? 40), SIZE = +(process.argv[3] ?? 5), LEVEL = +(process.argv[4] ?? 2), SEED = +(process.argv[5] ?? 1);
const rng = makeRng(SEED * 7919);

function pick(n) {
  const pool = HERO_IDS.slice();
  const out = [];
  for (let i = 0; i < n; i++) out.push(pool.splice((rng() * pool.length) | 0, 1)[0]);
  return out;
}

const H = {};
for (const id of HERO_IDS) H[id] = { games: 0, wins: 0, k: 0, d: 0, a: 0, dmg: 0, heal: 0, push: 0, goals: 0 };
let totalTicks = 0, totalGoals = 0, totalKills = 0, overtime = 0, timeouts = 0, sideWins = [0, 0];
const t0 = Date.now();

for (let m = 0; m < N; m++) {
  const w = new World({ seed: SEED * 1000 + m });
  const bots = [];
  for (let team = 0; team < 2; team++) {
    for (const hero of pick(SIZE)) {
      const p = w.addPlayer({ team, hero, bot: true });
      bots.push(new Bot(w, p, LEVEL));
    }
  }
  let guard = 60 * 60 * 12;
  while (w.phase !== 'over' && guard-- > 0) {
    for (const b of bots) b.update();
    w.step();
    w.events.length = 0;
  }
  if (w.phase !== 'over') timeouts++;
  if (w.overtime) overtime++;
  totalTicks += w.tick;
  totalGoals += w.score[0] + w.score[1];
  if (w.winner >= 0) sideWins[w.winner]++;
  for (const p of w.players) {
    const h = H[p.hero.id];
    h.games++;
    if (p.team === w.winner) h.wins++;
    for (const k of ['k', 'd', 'a', 'dmg', 'heal', 'push', 'goals']) h[k] += p.stats[k];
    totalKills += p.stats.k;
  }
}

const f = (v, n = 1) => v.toFixed(n).padStart(7);
console.log(`${N} matches ${SIZE}v${SIZE}, bot level ${LEVEL}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`avg length ${(totalTicks / N / 60).toFixed(0)} s, goals/match ${(totalGoals / N).toFixed(2)}, kills/match ${(totalKills / N).toFixed(1)}, overtime ${overtime}, unfinished ${timeouts}, wins left:right ${sideWins.join(':')}`);
console.log('hero      games  win%      K      D      A    dmg   heal   push  goals   (per match)');
const rows = HERO_IDS.map((id) => ({ id, ...H[id] })).filter((r) => r.games).sort((a, b) => b.wins / b.games - a.wins / a.games);
for (const r of rows) {
  const g = r.games;
  console.log(`${r.id.padEnd(8)} ${String(g).padStart(5)} ${f(100 * r.wins / g, 0)}${f(r.k / g)}${f(r.d / g)}${f(r.a / g)}${f(r.dmg / g, 0)}${f(r.heal / g, 0)}${f(r.push / g, 0)}${f(r.goals / g, 2)}   hp ${HEROES[r.id].hp}`);
}
