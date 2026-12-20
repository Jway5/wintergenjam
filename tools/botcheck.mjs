// Looks for silly bot behaviour: standing around, being stuck, clumping, wasted throws.
//   node tools/botcheck.mjs [matches=12] [level=1]
import { World } from '../src/sim/world.js';
import { HERO_IDS } from '../src/sim/heroes.js';
import { Bot } from '../src/ai/bot.js';

const N = +(process.argv[2] ?? 12), LEVEL = +(process.argv[3] ?? 1);
const per = {}; for (const h of HERO_IDS) per[h] = { n: 0, idle: 0, stuck: 0 };
let samples = 0, idle = 0, stuck = 0, clump = 0, thrown = 0, hitP = 0, hitB = 0, wall = 0, rolled = 0, gifts = 0, cocoa = 0, minutes = 0, quiet = 0;
const spots = new Map();
for (let m = 0; m < N; m++) {
  const w = new World({ seed: 5000 + m }), bots = [];
  for (let t = 0; t < 2; t++) for (let i = 0; i < 5; i++) bots.push(new Bot(w, w.addPlayer({ team: t, hero: HERO_IDS[(m * 5 + t * 5 + i) % HERO_IDS.length], bot: true }), LEVEL));
  const last = new Map(); let lastFight = 0;
  while (w.phase !== 'over') {
    for (const b of bots) b.update();
    w.step();
    for (const e of w.events) {
      if (e.e === 'fire' && e.ab === 'basic') thrown++;
      if (e.e === 'hit' && e.k === 'snow') hitP++;
      if (e.e === 'ballhit' && e.k === 'snow') hitB++;
      if (e.e === 'puff' && e.k === 'snow') wall++;
      if (e.e === 'rolled') rolled++; if (e.e === 'gift') gifts++; if (e.e === 'cocoa') cocoa++;
      if (e.e === 'dmg' || e.e === 'ballhit') lastFight = w.tick;
    }
    w.events.length = 0;
    if (w.phase === 'play' && w.tick - lastFight > 180) quiet++;
    if (w.tick % 120 === 0 && w.phase === 'play') {
      for (const b of bots) {
        const p = b.p, l = last.get(p.id);
        if (p.alive && l && l.alive && p.stunT <= 0 && !p.stuck && p.rootT <= 0) {
          samples++; per[p.hero.id].n++;
          const d = Math.hypot(p.x - l.x, p.y - l.y), want = Math.hypot(b.move.x - p.x, b.move.y - p.y);
          if (d < 0.5 && want < 1.5) { idle++; per[p.hero.id].idle++; }
          if (d < 0.5 && want >= 1.5) { stuck++; per[p.hero.id].stuck++; const k = `${Math.round(Math.abs(p.x) / 2) * 2},${Math.round(Math.abs(p.y) / 2) * 2}`; spots.set(k, (spots.get(k) || 0) + 1); }
          if (w.players.some((q) => q !== p && q.alive && q.team === p.team && Math.hypot(q.x - p.x, q.y - p.y) < 0.9)) clump++;
        }
        last.set(p.id, { x: p.x, y: p.y, alive: p.alive });
      }
    }
  }
  minutes += w.tick / 3600;
}
const pc = (a, b) => (100 * a / b).toFixed(1) + ' %';
console.log(`level ${LEVEL}, ${N} matches, ${samples} samples`);
console.log(`standing idle ${pc(idle, samples)}, stuck ${pc(stuck, samples)}, on top of a team mate ${pc(clump, samples)}`);
console.log(`basic throws: hit a hero ${pc(hitP, thrown)}, hit the ball ${pc(hitB, thrown)}, hit nothing ${pc(wall, thrown)}`);
console.log(`per match: rolled up ${(rolled / N).toFixed(1)}, presents ${(gifts / N).toFixed(1)}, cocoa ${(cocoa / N).toFixed(1)}; nothing going on for 3 s+: ${pc(quiet, minutes * 3600)} of the time`);
console.log('stuck most at |x|,|y|:', [...spots].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} (${v})`).join('  '));
console.log('per hero idle/stuck:', HERO_IDS.map((h) => `${h} ${(100 * per[h].idle / per[h].n).toFixed(0)}/${(100 * per[h].stuck / per[h].n).toFixed(0)}`).join('  '));
