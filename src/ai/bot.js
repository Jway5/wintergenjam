// Bot brains. A bot only writes the same input record a human would (move, aim, three
// buttons), so bots and players are bound by exactly the same rules.

import { clamp, len, dist, dist2, angDiff, segCircle, pointSeg } from '../sim/geom.js';
import { MAP, HALF_W, HALF_H, GOAL_HALF, findPath, lineFree, onIce } from '../sim/map.js';
import { BASIC, PROJ } from '../sim/heroes.js';
import { BALL } from '../sim/world.js';

export const DIFFICULTY = [
  { name: 'Easy',   aimErr: 0.19, react: 20, dodge: 0.10, lead: 0.35, skill: 0.4, charge: 0.25 },
  { name: 'Normal', aimErr: 0.10, react: 11, dodge: 0.40, lead: 0.75, skill: 0.75, charge: 0.55 },
  { name: 'Hard',   aimErr: 0.05, react: 6,  dodge: 0.78, lead: 1.0,  skill: 1.0,  charge: 0.85 },
];

// How much a hero likes pushing the big ball (versus fighting).
const PUSH_LOVE = { bruno: 1.0, pip: 0.7, hazel: 0.65, knut: 0.5, bertha: 0.55, hoot: 0.45, greta: 0.35, fenna: 0.2, mika: 0.6, bucky: 0.4, lumi: 0.35, sunny: 0.55 };

const teamPlans = new WeakMap();

function planFor(world, team) {
  let all = teamPlans.get(world);
  if (!all) { all = [{ tick: -999, roles: new Map() }, { tick: -999, roles: new Map() }]; teamPlans.set(world, all); }
  const plan = all[team];
  if (world.tick - plan.tick < 30) return plan;
  plan.tick = world.tick;
  const b = world.ball;
  const mates = world.players.filter((p) => p.team === team && p.alive);
  const own = team === 0 ? -1 : 1;                 // x sign of our own goal
  const danger = b.active ? clamp((b.x * own + 6) / (HALF_W + 6), 0, 1) : 0; // 1 = ball at our goal
  let want = Math.max(1, Math.round(mates.length * (0.45 + 0.25 * danger)));
  if (!b.active) want = 0;
  const pos = pushSpot(world, team, 4);
  const scored = mates.map((p) => ({ p, s: dist(p.x, p.y, pos.x, pos.y) * 0.12 - (PUSH_LOVE[p.hero.id] ?? 0.5) * 2 + (p.hp < p.hero.hp * 0.3 ? 3 : 0) }));
  scored.sort((a, c) => a.s - c.s);
  plan.roles.clear();
  scored.forEach((o, i) => plan.roles.set(o.p.id, i < want ? 'push' : 'fight'));
  plan.danger = danger;
  return plan;
}

// Where to stand to push the ball towards the enemy goal.
function pushSpot(world, team, stand) {
  const b = world.ball;
  const gx = team === 0 ? HALF_W + 1.5 : -HALF_W - 1.5;
  // aim a little off-centre when the ball is far from the goal line to roll it down the lane
  const gy = clamp(b.y * 0.35, -GOAL_HALF * 0.6, GOAL_HALF * 0.6);
  let dx = gx - b.x, dy = gy - b.y;
  const l = len(dx, dy) || 1;
  dx /= l; dy /= l;
  return {
    x: clamp(b.x - dx * (b.r + stand), -HALF_W + 1, HALF_W - 1),
    y: clamp(b.y - dy * (b.r + stand), -HALF_H + 1, HALF_H - 1),
    dx, dy,
  };
}

export class Bot {
  constructor(world, player, level = 1) {
    this.w = world; this.p = player;
    this.d = DIFFICULTY[clamp(level, 0, 2)];
    this.rng = world.rng;
    this.role = 'fight';
    this.target = null;
    this.move = { x: player.x, y: player.y };
    this.path = null; this.pathT = 0; this.pathGoal = { x: 0, y: 0 };
    this.strafe = this.rng() < 0.5 ? 1 : -1; this.strafeT = 0;
    this.dodge = null;
    this.seen = new Set();
    this.aim = { x: player.x + (player.team === 0 ? 5 : -5), y: player.y };
    this.aimErr = 0;
    this.intent = null;      // {ab, t, target, point, speed}
    this.hold = 0;           // ticks left to keep packing the basic snowball
    this.shoot = null;       // 'enemy' | 'ball' | null
    this.retreat = false;
    this.think = (player.id * 7) % this.d.react;
    this.stuckT = 0; this.lastX = player.x; this.lastY = player.y;
    this.threatTick = -999; this.pushGood = 0;
    this.inp = { mx: 0, my: 0, ax: this.aim.x, ay: this.aim.y, basic: false, special: false, extra: false };
  }

  // bots are social too: a cheer after a goal or a knockout, a call for help when cold
  social() {
    const w = this.w, p = this.p;
    const won = w.phase === 'goal' && w.phaseT === 150 && w.lastGoalTeam === p.team, lost = w.phase === 'goal' && w.phaseT === 150 && !won;
    if (won && this.rng() < 0.45) w.emote(p.id, this.rng() < 0.6 ? 0 : 3);
    else if (lost && this.rng() < 0.2) w.emote(p.id, 2);
    else if (w.tick - p.lastKillTick === 12 && this.rng() < 0.06) w.emote(p.id, 3);
    else if (this.retreat && w.tick % 240 === p.id * 7 % 240 && this.rng() < 0.08) w.emote(p.id, 1);
  }

  update() {
    this.social();
    const w = this.w, p = this.p, inp = this.inp;
    if (!p.alive || w.phase === 'over') { inp.mx = inp.my = 0; inp.basic = inp.special = inp.extra = false; w.setInput(p.id, inp); return; }
    if (--this.think <= 0) { this.think = this.d.react + ((this.rng() * 3) | 0); this.decide(); }
    this.steer();
    this.aimAndFire();
    w.setInput(p.id, inp);
  }

  // ---------------------------------------------------------------- decisions

  // enemies this bot can see: a hidden hero is only noticed up close
  enemies() { const p = this.p; return this.w.players.filter((t) => t.team !== p.team && t.alive && !t.leap && !t.stuck && (t.stealthT <= 0 || dist2(p.x, p.y, t.x, t.y) < 5)); }
  allies() { return this.w.players.filter((t) => t.team === this.p.team && t.alive && t !== this.p); }

  decide() {
    const w = this.w, p = this.p, b = w.ball;
    const plan = planFor(w, p.team);
    this.role = plan.roles.get(p.id) || 'fight';
    const foes = this.enemies();
    const hpF = p.hp / p.hero.hp;

    // pick a target: close, hurt and helpless enemies first
    let best = null, bs = 1e9;
    for (const t of foes) {
      if (t.invulnT > 0) continue;
      const d = dist(p.x, p.y, t.x, t.y);
      if (d > 24) continue;
      let s = d + (t.hp / t.hero.hp) * 5;
      if (t.stunT > 0) s -= 4;
      if (t === this.target) s -= 1.5;
      if (s < bs) { bs = s; best = t; }
    }
    this.target = best;
    const td = best ? dist(p.x, p.y, best.x, best.y) : 99;

    // retreat when cold, come back when warmed up
    if (hpF < 0.3) this.retreat = true;
    if (hpF > 0.62) this.retreat = false;
    if (plan.danger > 0.8) this.retreat = false; // everyone defends on the goal line

    this.aimErr = gauss(this.rng) * this.d.aimErr;
    this.shoot = null;

    if (this.retreat) {
      let spot = null, sd = 1e9;
      for (const k of w.pickups) {
        if (k.t > 60) continue;
        const d = dist(p.x, p.y, k.x, k.y);
        if (d < sd) { sd = d; spot = k; }
      }
      for (const z of w.zones) {
        if (z.kind !== 'fire' || z.team !== p.team) continue;
        const d = dist(p.x, p.y, z.x, z.y) * 0.7;
        if (d < sd) { sd = d; spot = z; }
      }
      if (!spot || sd > 26) spot = p.spawn;
      this.goTo(spot.x, spot.y);
      if (best && td < p.hero.range + 3) this.shoot = 'enemy';
    } else if (this.role === 'push' && b.active) {
      const stand = clamp(p.hero.range * 0.55, 3.2, 5);
      const spot = pushSpot(w, p.team, stand);
      const off = dist(p.x, p.y, spot.x, spot.y);
      this.goTo(spot.x + this.strafe * -spot.dy * 0.9, spot.y + this.strafe * spot.dx * 0.9);
      // shoot the ball when the shot would roll it the right way
      const bx = b.x - p.x, by = b.y - p.y, bl = len(bx, by) || 1;
      const good = (bx / bl) * spot.dx + (by / bl) * spot.dy;
      if (good > 0.55 && bl < 13 && b.lockT <= 0 && b.frozenT <= 0) this.shoot = 'ball';
      else if (best && td < p.hero.range + 2) this.shoot = 'enemy';
      if (best && td < 4.5 && off < 3 && this.rng() < 0.5) this.shoot = 'enemy'; // defend yourself
      this.pushGood = good;
    } else if (best) {
      // keep the preferred distance and circle
      const want = p.stealthT > 0 ? 3.5 : p.hero.range * (0.75 + 0.2 * this.strafe);
      let dx = p.x - best.x, dy = p.y - best.y;
      const l = len(dx, dy) || 1;
      dx /= l; dy /= l;
      const tx = best.x + dx * want - dy * this.strafe * 3.2;
      const ty = best.y + dy * want + dx * this.strafe * 3.2;
      this.goTo(clamp(tx, -HALF_W + 1.2, HALF_W - 1.2), clamp(ty, -HALF_H + 1.2, HALF_H - 1.2));
      this.shoot = 'enemy';
    } else if (b.active) {
      const spot = pushSpot(w, p.team, 5);
      this.goTo(spot.x, spot.y);
      this.shoot = 'ball';
    } else {
      this.goTo(p.team === 0 ? -6 : 6, (p.id % 5 - 2) * 3);
    }

    // fetch a present when nobody on the team is closer
    const g = w.gift;
    if (!this.retreat && g.t < 150) {
      const gd = dist(p.x, p.y, g.x, g.y);
      if (gd < 15 && plan.danger < 0.75 && !this.allies().some((a) => dist(a.x, a.y, g.x, g.y) < gd)) this.goTo(g.x, g.y);
    }

    if (--this.strafeT <= 0) { this.strafe = -this.strafe; this.strafeT = 3 + ((this.rng() * 8) | 0); }

    this.scanThreats();
    if (!this.intent && this.rng() < this.d.skill) this.useKit(foes, best, td, hpF, plan);
  }

  goTo(x, y) {
    this.move.x = x; this.move.y = y;
    const p = this.p;
    if (this.path && dist2(x, y, this.pathGoal.x, this.pathGoal.y) < 4 && this.w.tick - this.pathT < 45) return;
    this.pathGoal.x = x; this.pathGoal.y = y; this.pathT = this.w.tick;
    if (lineFree(p.x, p.y, x, y, 0.6)) { this.path = null; return; }
    this.path = findPath(p.x, p.y, x, y);
  }

  // ---------------------------------------------------------------- threats

  scanThreats() {
    const w = this.w, p = this.p;
    const busy = this.dodge && this.dodge.t > 0;
    for (const q of w.projectiles) {
      if (q.team === p.team) continue;
      if (q.lob) {
        const aoe = PROJ[q.kind].aoe;
        const d = dist(p.x, p.y, q.lob.x1, q.lob.y1);
        if (d < aoe + 0.8 && q.lob.T - q.lob.t > 8) {
          if (busy || !this.roll(q.id)) continue;
          const l = d || 1;
          this.dodge = { dx: (p.x - q.lob.x1) / l, dy: (p.y - q.lob.y1) / l, t: 20 };
          return;
        }
        continue;
      }
      const vv = q.vx * q.vx + q.vy * q.vy;
      if (vv < 1) continue;
      const t = ((p.x - q.x) * q.vx + (p.y - q.y) * q.vy) / vv;
      if (t < 0.03 || t > 0.55) continue;
      const cx = q.x + q.vx * t, cy = q.y + q.vy * t;
      const miss = dist(p.x, p.y, cx, cy);
      if (miss > p.hero.r + q.r + 0.4) continue;
      this.threatTick = w.tick;
      if (busy || !this.roll(q.id)) continue;
      const side = ((p.x - q.x) * -q.vy + (p.y - q.y) * q.vx) >= 0 ? 1 : -1;
      const sp = Math.sqrt(vv);
      this.dodge = { dx: -q.vy / sp * side, dy: q.vx / sp * side, t: 14 };
      return;
    }
    // a rolling big ball
    const b = w.ball;
    if (b.active && !busy) {
      const sp = len(b.vx, b.vy);
      if (sp > BALL.crushSpeed * 0.9) {
        const t = ((p.x - b.x) * b.vx + (p.y - b.y) * b.vy) / (sp * sp);
        if (t > 0 && t < 1.1) {
          const cx = b.x + b.vx * t, cy = b.y + b.vy * t;
          if (dist(p.x, p.y, cx, cy) < b.r + p.hero.r + 0.6) {
            const side = ((p.x - b.x) * -b.vy + (p.y - b.y) * b.vx) >= 0 ? 1 : -1;
            this.dodge = { dx: -b.vy / sp * side, dy: b.vx / sp * side, t: 18 };
          }
        }
      }
    }
  }

  // One dodge roll per projectile, so difficulty decides how many shots are noticed.
  roll(id) {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > 200) this.seen.clear();
    return this.rng() < this.d.dodge;
  }

  // ---------------------------------------------------------------- hero kits

  cast(ab, opts) { this.intent = { ab, t: 45, target: opts.target || null, point: opts.point || null, speed: opts.speed || 0, lead: opts.lead ?? 1, lob: opts.lob || 0 }; }

  los(x, y, r = 0.25) {
    const p = this.p, b = this.w.ball;
    if (!lineFree(p.x, p.y, x, y, r)) return false;
    if (b.active && segCircle(p.x, p.y, x, y, b.x, b.y, b.r + r)) return false;
    for (const z of this.w.zones) {
      if (z.kind === 'cannon' && z.team !== p.team && pointSeg(z.x, z.y, p.x, p.y, x, y).d < z.r && dist2(x, y, z.x, z.y) > 1) return false;
      if (z.kind === 'wall' && z.team !== p.team && pointSeg(z.x, z.y, p.x, p.y, x, y).d < z.hw * 0.8) return false;
    }
    return true;
  }

  useKit(foes, best, td, hpF, plan) {
    const w = this.w, p = this.p, b = w.ball, h = p.hero.id;
    const sp = p.cd.special === 0, ex = p.cd.extra === 0;
    if (!sp && !ex) return;
    const own = p.team === 0 ? -1 : 1;
    const bd = b.active ? dist(p.x, p.y, b.x, b.y) : 99;
    const ballToOwn = b.active ? b.vx * own : 0;           // >0: rolling at our goal
    const ballNearOwn = b.active && (HALF_W - b.x * own) < 13;
    const pushing = this.role === 'push' && this.shoot === 'ball' && b.active && b.frozenT <= 0 && b.lockT <= 0;
    const near = foes.filter((t) => dist2(p.x, p.y, t.x, t.y) < 36);
    const away = () => {
      // a point away from the nearest enemy, biased to our own half
      let dx = own * 0.6, dy = 0;
      if (best) { const l = td || 1; dx += (p.x - best.x) / l; dy += (p.y - best.y) / l; }
      const l = len(dx, dy) || 1;
      return { x: p.x + dx / l * 8, y: clamp(p.y + dy / l * 8, -HALF_H + 1.5, HALF_H - 1.5) };
    };
    const visible = best && this.los(best.x, best.y);

    switch (h) {
      case 'pip':
        if (ex) {
          if (pushing && bd < 6.5 && this.pushGood > 0.8) return this.cast('extra', { point: { x: b.x, y: b.y } });
          if (hpF < 0.35 && td < 5) return this.cast('extra', { point: away() });
          if (best && td < 6 && best.hp < 30 && visible) return this.cast('extra', { target: best, speed: 20 });
        }
        if (sp && best && td < 14 && visible) return this.cast('special', { target: best, speed: PROJ.skipper.speed });
        break;
      case 'bruno':
        if (ex) {
          const inR = foes.filter((t) => dist(p.x, p.y, t.x, t.y) < 2.9 + t.hero.r).length;
          if (inR >= 1 && (inR >= 2 || hpF < 0.6 || this.rng() < 0.5)) return this.cast('extra', { point: { x: p.x, y: p.y } });
          if (pushing && bd < 3.0 + b.r && this.pushGood > 0.75) return this.cast('extra', { point: { x: b.x, y: b.y } });
          if (ballToOwn > 2.5 && bd < 2.8 + b.r && (b.x - p.x) * own < 0) return this.cast('extra', { point: { x: b.x, y: b.y } });
        }
        if (sp) {
          if (pushing && bd < 11 && this.pushGood > 0.8) return this.cast('special', { point: { x: b.x, y: b.y } });
          if (best && td < 11 && visible) return this.cast('special', { target: best, speed: PROJ.boulder.speed, lead: 0.6 });
        }
        break;
      case 'fenna':
        if (ex) {
          if (hpF < 0.4 && td < 6.5) return this.cast('extra', { point: away() });
          if (this.w.tick - this.threatTick < 8 && this.rng() < 0.3) return this.cast('extra', { point: away() });
          if (best && best.hp < 26 && td > 8 && td < 14 && hpF > 0.5) return this.cast('extra', { point: { x: best.x, y: best.y } });
        }
        if (sp && best && td < 19 && visible) return this.cast('special', { target: best, speed: PROJ.icicle.speed });
        break;
      case 'knut':
        if (ex && b.active) {
          const bs = len(b.vx, b.vy);
          if (ballToOwn > 2.6 && ballNearOwn && bd < 12) {
            const ahead = b.r + 1.6 + bs * 0.25;
            return this.cast('extra', { point: { x: clamp(b.x + b.vx / bs * ahead, -HALF_W + 1, HALF_W - 1), y: b.y + b.vy / bs * ahead } });
          }
          if (hpF < 0.4 && best && td < 6) return this.cast('extra', { point: { x: (p.x + best.x) / 2, y: (p.y + best.y) / 2 } });
        }
        if (sp) {
          if (b.active && ballToOwn > 3.2 && (HALF_W - b.x * own) < 11 && bd < 12 && b.frozenT <= 0 && this.los2(b.x, b.y)) return this.cast('special', { point: { x: b.x, y: b.y } });
          if (best && td < 11 && visible && best.freezeImmuneT <= 0 && !best.frozen) return this.cast('special', { target: best, speed: PROJ.freeze.speed });
        }
        break;
      case 'greta':
        if (ex) {
          const hurt = this.allies().filter((a) => dist2(p.x, p.y, a.x, a.y) < 20 && a.hp < a.hero.hp * 0.7).length;
          if (hpF < 0.55 || hurt >= 2) return this.cast('extra', { point: { x: p.x, y: p.y } });
        }
        if (sp) {
          let who = null, wh = 0.72;
          for (const a of this.allies()) {
            const f = a.hp / a.hero.hp;
            if (f < wh && dist(p.x, p.y, a.x, a.y) < 12 && this.los(a.x, a.y, 0.4)) { wh = f; who = a; }
          }
          if (who) return this.cast('special', { target: who, speed: PROJ.jingle.speed });
          if (best && td < 11 && visible) return this.cast('special', { target: best, speed: PROJ.jingle.speed });
        }
        break;
      case 'hoot':
        if (ex) {
          if (near.some((t) => dist(p.x, p.y, t.x, t.y) < 4.2)) { const t = near[0]; return this.cast('extra', { target: t, speed: 0 }); }
          if (pushing && bd < 4.5 + b.r && this.pushGood > 0.8) return this.cast('extra', { point: { x: b.x, y: b.y } });
          if (ballToOwn > 2.5 && bd < 4.5 + b.r && (b.x - p.x) * own < 0) return this.cast('extra', { point: { x: b.x, y: b.y } });
        }
        if (sp && best && td > 3.5 && td < 15) return this.cast('special', { target: best, speed: 0, lead: 0.55, lob: 0.75 });
        break;
      case 'bertha':
        if (ex && this.w.tick - this.threatTick < 6) return this.cast('extra', { point: { x: p.x, y: p.y } });
        if (ex && near.filter((t) => t.charging || t.cast).length >= 2) return this.cast('extra', { point: { x: p.x, y: p.y } });
        if (sp) {
          if (b.active && b.frozenT <= 0 && b.lockT <= 0 && bd < 10 && (p.x - b.x) * -own > 2.5 && this.los2(b.x, b.y)) return this.cast('special', { point: { x: b.x, y: b.y } });
          if (best && td < 10 && td > 2.5 && visible) return this.cast('special', { target: best, speed: PROJ.hook.speed });
        }
        break;
      case 'hazel':
        if (ex) {
          if (hpF < 0.38 && td < 5.5) return this.cast('extra', { point: away() });
          if (best && best.hp < 30 && td > 5 && td < 9 && hpF > 0.5) return this.cast('extra', { target: best, speed: 0 });
          if (this.role === 'push' && dist(p.x, p.y, this.move.x, this.move.y) > 9) return this.cast('extra', { point: { x: this.move.x, y: this.move.y } });
        }
        if (sp) {
          if (pushing && bd < 5 + b.r && this.pushGood > 0.8) return this.cast('special', { point: { x: b.x, y: b.y } });
          if (best && td < 6 && visible) return this.cast('special', { target: best, speed: PROJ.pellet.speed });
        }
        break;
      case 'mika':
        if (ex) {
          const pack = this.allies().filter((a) => dist2(p.x, p.y, a.x, a.y) < 36);
          if (p.rootT > 20 || (p.slowT > 50 && hpF < 0.6)) return this.cast('extra', { point: { x: p.x, y: p.y } });
          if (pack.length >= 2 && (near.length || pushing || plan.danger > 0.6)) return this.cast('extra', { point: { x: p.x, y: p.y } });
          if (this.retreat && td < 7) return this.cast('extra', { point: { x: p.x, y: p.y } });
        }
        if (sp) {
          // deep snow in front of a ball that rolls at our goal
          if (ballToOwn > 2.6 && ballNearOwn && bd < 11) { const bs = len(b.vx, b.vy) || 1; return this.cast('special', { point: { x: b.x + b.vx / bs * (b.r + 1), y: b.y + b.vy / bs * (b.r + 1) } }); }
          if (best && td < 10 && visible) return this.cast('special', { target: best, speed: PROJ.drift.speed });
        }
        break;
      case 'bucky':
        if (ex && best && td < 10 && !this.retreat) return this.cast('extra', { point: { x: p.x + (best.x - p.x) * 0.25, y: p.y + (best.y - p.y) * 0.25 } });
        if (ex && this.retreat && td < 8) return this.cast('extra', { point: { x: p.x, y: p.y } });
        if (sp && best && td < 11 && visible && best.rootT <= 0 && best.shieldT <= 0) return this.cast('special', { target: best, speed: PROJ.sap.speed });
        break;
      case 'lumi':
        if (p.stealthT > 0 && best && td > 4.5 && !this.retreat) return; // sneak up first
        if (ex) {
          if (hpF < 0.45 && td < 8) return this.cast('extra', { point: away() });
          if (best && td > 7 && td < 16 && hpF > 0.6 && this.role === 'fight') return this.cast('extra', { point: { x: best.x, y: best.y } });
        }
        if (sp && best && td < 8.5 && visible) return this.cast('special', { target: best, speed: PROJ.curve.speed });
        break;
      case 'sunny':
        if (ex) {
          let who = null, wh = 0.65;
          for (const a of [p, ...this.allies()]) {
            const f = a.hp / a.hero.hp;
            if (a.shieldT > 0 || dist(p.x, p.y, a.x, a.y) > 8.5) continue;
            const hot = w.tick - a.lastDamageTick < 45 || a.frozen || a.rootT > 0;
            if (hot && f < wh) { wh = f; who = a; }
          }
          if (who) return this.cast('extra', { point: { x: who.x, y: who.y } });
        }
        if (sp) {
          if (pushing && bd < 9 && this.pushGood > 0.8) return this.cast('special', { point: { x: b.x, y: b.y } });
          if (best && td < 10.5 && visible) return this.cast('special', { target: best, speed: PROJ.splash.speed });
        }
        break;
    }
  }

  // line of sight to the ball itself (ignores the ball as a blocker)
  los2(x, y) { return lineFree(this.p.x, this.p.y, x, y, 0.3); }

  // ---------------------------------------------------------------- movement

  steer() {
    const p = this.p, inp = this.inp, w = this.w;
    let tx = this.move.x, ty = this.move.y;
    if (this.path && this.path.length) {
      const n = this.path[0];
      if (dist2(p.x, p.y, n.x, n.y) < 0.8) this.path.shift();
      if (this.path.length) { tx = this.path[0].x; ty = this.path[0].y; }
    }
    let mx = tx - p.x, my = ty - p.y;
    const d = len(mx, my);
    if (d > 0.35) { mx /= d; my /= d; } else { mx = 0; my = 0; }

    // walk around the big ball instead of into it
    const b = w.ball;
    if (b.active && d > 0.35) {
      const bd = dist(p.x, p.y, b.x, b.y);
      const reach = b.r + p.hero.r + 0.9;
      if (bd < reach + 1.5 && pointSeg(b.x, b.y, p.x, p.y, p.x + mx * 3, p.y + my * 3).d < reach) {
        const side = ((b.x - p.x) * -my + (b.y - p.y) * mx) >= 0 ? -1 : 1;
        const ox = -my * side, oy = mx * side;
        mx = mx * 0.35 + ox; my = my * 0.35 + oy;
      }
    }

    // keep a little distance from team mates
    for (const a of w.players) {
      if (a === p || !a.alive || a.team !== p.team) continue;
      const dd = dist2(p.x, p.y, a.x, a.y);
      if (dd < 2.6 && dd > 1e-4) { const l = Math.sqrt(dd); mx += (p.x - a.x) / l * 0.5; my += (p.y - a.y) / l * 0.5; }
    }

    if (this.dodge && this.dodge.t > 0) {
      this.dodge.t--;
      mx = mx * 0.25 + this.dodge.dx; my = my * 0.25 + this.dodge.dy;
    }
    const l = len(mx, my);
    if (l > 1) { mx /= l; my /= l; }
    inp.mx = mx; inp.my = my;

    // unstick
    if (w.tick % 30 === 0) {
      if (l > 0.5 && dist2(p.x, p.y, this.lastX, this.lastY) < 0.05 && !p.cast && p.stunT <= 0) { this.stuckT++; if (this.stuckT >= 2) { this.path = findPath(p.x, p.y, this.move.x, this.move.y); this.strafe = -this.strafe; this.stuckT = 0; } }
      else this.stuckT = 0;
      this.lastX = p.x; this.lastY = p.y;
    }
  }

  // ---------------------------------------------------------------- aiming and buttons

  leadPoint(t, speed, lead, lob) {
    const p = this.p;
    const d = dist(p.x, p.y, t.x, t.y);
    const time = lob ? lob : (speed > 0 ? d / speed : 0);
    const k = time * lead * this.d.lead;
    return { x: t.x + (t.vx + t.kx * 0.3) * k, y: t.y + (t.vy + t.ky * 0.3) * k };
  }

  aimAndFire() {
    const p = this.p, inp = this.inp, w = this.w, b = w.ball;
    inp.special = false; inp.extra = false;

    // an ability in progress owns the aim until it has fired
    if (this.intent) {
      const it = this.intent;
      const fired = p.cd[it.ab] > 0 && !p.cast;
      if (fired || --it.t <= 0 || p.stunT > 0) { this.intent = null; }
      else {
        let pt = it.point;
        if (it.target) pt = it.target.alive ? this.leadPoint(it.target, it.speed, it.lead, it.lob) : null;
        if (!pt) { this.intent = null; }
        else {
          this.setAim(pt.x, pt.y, this.aimErr * 0.7, true);
          inp[it.ab] = true;
          inp.basic = false; this.hold = 0;
          return;
        }
      }
    }

    // while hidden, do not give the ambush away with a long shot
    if (p.stealthT > 0 && !this.retreat && this.target && dist(p.x, p.y, this.target.x, this.target.y) > 5) { inp.basic = false; this.setAim(this.target.x, this.target.y, 0); return; }
    if (p.stealthT > 0 && this.retreat) { inp.basic = false; return; }

    let pt = null, canShoot = false, wantCharge = false;
    if (this.shoot === 'ball' && b.active) {
      pt = { x: b.x + b.vx * 0.15, y: b.y + b.vy * 0.15 };
      canShoot = this.los2(pt.x, pt.y) && dist(p.x, p.y, b.x, b.y) < 13;
      const threat = this.target && dist(p.x, p.y, this.target.x, this.target.y) < 6;
      wantCharge = !threat;
    } else if (this.shoot === 'enemy' && this.target && this.target.alive) {
      const t = this.target;
      const d = dist(p.x, p.y, t.x, t.y);
      pt = this.leadPoint(t, BASIC.speed[0], 1);
      canShoot = d < BASIC.range[1] && this.los(t.x, t.y);
      wantCharge = d > 6.5 || t.stunT > 20 || t.slowT > 30;
    } else if (this.target && this.target.alive) {
      pt = { x: this.target.x, y: this.target.y };
    }
    if (pt) this.setAim(pt.x, pt.y, this.aimErr);
    else if (len(inp.mx, inp.my) > 0.1) this.setAim(p.x + inp.mx * 5, p.y + inp.my * 5, 0);

    // basic snowball: tap, or hold to pack
    if (p.charging) {
      if (this.hold > 0) { this.hold--; inp.basic = canShoot || this.hold > 0; }
      else inp.basic = false;
      if (!canShoot && p.charge > 20) inp.basic = false;
    } else if (canShoot && p.cd.basic === 0 && !p.cast) {
      inp.basic = true;
      this.hold = wantCharge && this.rng() < this.d.charge ? 24 + ((this.rng() * 32) | 0) : 0;
    } else inp.basic = false;
  }

  setAim(x, y, err, snap) {
    const p = this.p, inp = this.inp;
    let a = Math.atan2(y - p.y, x - p.x) + err;
    const d = Math.max(1.5, dist(p.x, p.y, x, y));
    const tx = p.x + Math.cos(a) * d, ty = p.y + Math.sin(a) * d;
    // aim moves smoothly, like a hand on a mouse
    const k = snap ? 1 : 0.35;
    this.aim.x += (tx - this.aim.x) * k;
    this.aim.y += (ty - this.aim.y) * k;
    inp.ax = this.aim.x; inp.ay = this.aim.y;
  }
}

function gauss(rng) { return (rng() + rng() + rng() + rng() - 2) * 1.2; }

export { pushSpot, onIce, angDiff, MAP };
