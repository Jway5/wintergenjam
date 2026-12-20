// Bot-versus-bot matches without graphics, for balancing.
//   node tools/balance.mjs [matches=40] [teamSize=5] [level=2] [seed=1]
// Prints match pace and a table per hero: win rate, kills, deaths, damage, healing, push.
import { World } from '../src/sim/world.js';
import { HERO_IDS, HEROES } from '../src/sim/heroes.js';
import { Bot } from '../src/ai/bot.js';
import { makeRng } from '../src/sim/geom.js';

import { spawn } from 'node:child_process';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const JOB = process.env.BALANCE_JOB; // set in child processes: run matches, print JSON
const N = +(process.argv[2] ?? 40), SIZE = +(process.argv[3] ?? 5), LEVEL = +(process.argv[4] ?? 2), SEED = +(process.argv[5] ?? 1);
const rng = makeRng(SEED * 7919);

function pick(n) {
  const pool = HERO_IDS.slice();
  const out = [];
  for (let i = 0; i < n; i++) out.push(pool.splice((rng() * pool.length) | 0, 1)[0]);
  return out;
}

const H = {};
for (const id of HERO_IDS) H[id] = { games: 0, wins: 0, k: 0, d: 0, a: 0, dmg: 0, heal: 0, push: 0, goals: 0, basic: 0, special: 0, extra: 0, spDmg: 0, spHits: 0, exDmg: 0, basicDmg: 0, basicHits: 0, crush: 0 };
// damage kinds that belong to each hero's special snowball and extra ability
const SPECIAL_KIND = {}, EXTRA_KIND = {};
for (const id of HERO_IDS) { SPECIAL_KIND[id] = HEROES[id].special.proj || HEROES[id].special.id; EXTRA_KIND[id] = HEROES[id].extra.id; }
let totalTicks = 0, totalGoals = 0, totalKills = 0, overtime = 0, timeouts = 0, sideWins = [0, 0];
const t0 = Date.now();

const JOBS = JOB ? 1 : Math.max(1, Math.min(8, os.cpus().length - 2, Math.ceil(N / 5)));
if (!JOB && JOBS > 1) {
  const parts = await Promise.all(Array.from({ length: JOBS }, (_, j) => new Promise((resolve, reject) => {
    const n = Math.floor(N / JOBS) + (j < N % JOBS ? 1 : 0);
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), n, SIZE, LEVEL, SEED * 100 + j], { env: { ...process.env, BALANCE_JOB: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; c.stdout.on('data', (d) => { out += d; });
    c.on('close', (code) => (code ? reject(new Error('job failed')) : resolve(JSON.parse(out))));
  })));
  for (const p of parts) {
    for (const id of HERO_IDS) for (const k in H[id]) H[id][k] += p.H[id][k];
    totalTicks += p.t[0]; totalGoals += p.t[1]; totalKills += p.t[2]; overtime += p.t[3]; timeouts += p.t[4]; sideWins[0] += p.t[5]; sideWins[1] += p.t[6];
  }
}

for (let m = 0; m < (JOBS > 1 ? 0 : N); m++) {
  const w = new World({ seed: SEED * 1000 + m });
  const bots = [];
  for (const team of process.env.SWAP ? [1, 0] : [0, 1]) { // SWAP=1: the right side is created (and updated) first
    for (const hero of pick(SIZE)) {
      const p = w.addPlayer({ team, hero, bot: true });
      bots.push(new Bot(w, p, LEVEL));
    }
  }
  let guard = 60 * 60 * 12;
  while (w.phase !== 'over' && guard-- > 0) {
    for (const b of bots) b.update();
    w.step();
    for (const e of w.events) {
      if (e.e === 'fire') { const p = w.byId.get(e.id); if (p) H[p.hero.id][e.ab]++; }
      else if (e.e === 'dmg') {
        if (e.k === 'crush') { const v = w.byId.get(e.id); if (v) H[v.hero.id].crush += e.a; }
        const s = w.byId.get(e.src);
        if (!s) continue;
        const h = H[s.hero.id];
        if (e.k === 'snow') { h.basicDmg += e.a; h.basicHits++; }
        else if (e.k === SPECIAL_KIND[s.hero.id]) { h.spDmg += e.a; h.spHits++; }
        else if (e.k === EXTRA_KIND[s.hero.id]) h.exDmg += e.a;
      }
    }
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

if (JOB) { console.log(JSON.stringify({ H, t: [totalTicks, totalGoals, totalKills, overtime, timeouts, ...sideWins] })); process.exit(0); }

const f = (v, n = 1) => v.toFixed(n).padStart(7);
console.log(`${N} matches ${SIZE}v${SIZE}, bot level ${LEVEL}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log(`avg length ${(totalTicks / N / 60).toFixed(0)} s, goals/match ${(totalGoals / N).toFixed(2)}, kills/match ${(totalKills / N).toFixed(1)}, overtime ${overtime}, unfinished ${timeouts}, wins left:right ${sideWins.join(':')}`);
console.log('hero      games  win%      K      D      A    dmg   heal   push  goals   (per match)');
const rows = HERO_IDS.map((id) => ({ id, ...H[id] })).filter((r) => r.games).sort((a, b) => b.wins / b.games - a.wins / a.games);
for (const r of rows) {
  const g = r.games;
  console.log(`${r.id.padEnd(8)} ${String(g).padStart(5)} ${f(100 * r.wins / g, 0)}${f(r.k / g)}${f(r.d / g)}${f(r.a / g)}${f(r.dmg / g, 0)}${f(r.heal / g, 0)}${f(r.push / g, 0)}${f(r.goals / g, 2)}   hp ${HEROES[r.id].hp}`);
}
console.log('\nhero      basic   hit%  b.dmg  special sp.hit/cast sp.dmg  extra  ex.dmg crushed   (per match)');
for (const r of rows) {
  const g = r.games;
  console.log(`${r.id.padEnd(8)}${f(r.basic / g, 0)}${f(100 * r.basicHits / Math.max(1, r.basic), 0)}${f(r.basicDmg / g, 0)}${f(r.special / g)}${f(r.spHits / Math.max(1, r.special), 2).padStart(12)}${f(r.spDmg / g, 0)}${f(r.extra / g)}${f(r.exDmg / g, 0)}${f(r.crush / g, 0)}`);
}
