// The authoritative simulation. Pure JavaScript, no browser APIs: the same code runs the
// local game, the multiplayer host and the headless balance tool. One call to step() is
// one tick (1/60 s).

import { clamp, len, dist, dist2, angDiff, makeRng, circleBox, circleCircle, lerp, segCircle } from './geom.js';
import { MAP, HALF_W, HALF_H, GOAL_HALF, GOAL_DEPTH, onIce, hitStatic, resolveStatic, nearestFree, isFree, insideArena, repelStatic, lineFree } from './map.js';
import { HEROES, BASIC, PROJ, GIFTS, GIFT_IDS, S } from './heroes.js';

export const TPS = 60;
export const DT = 1 / TPS;

export const RULES = {
  goalsToWin: 3,
  matchTicks: 6 * 60 * S,
  overtimeTicks: 2 * 60 * S,
  respawnTicks: 8 * S,
  spawnProtect: 2 * S,
  countdownTicks: 4 * S,
  goalPauseTicks: 3 * S,
  regenDelay: 5 * S,
  regenPerSec: 3,
  pickupHeal: 35,
  pickupRespawn: 28 * S,
  giftFirst: 20 * S,
  giftEvery: 30 * S,
  freezeImmune: 90,
  assistWindow: 8 * S,
};

export const BALL = {
  r0: 1.3, rMax: 2.0, growPerUnit: 0.008, stuckTicks: 14 * S,
  pushScale: 2.4, maxSpeed: 11,
  frictionSnow: 0.5, frictionIce: 0.15,
  restitution: 0.55,
  crushSpeed: 3.2, crushBase: 6, crushPerSpeed: 3.2, crushCd: 48,
  rollSpeed: 5, rollTicks: 80,   // faster than this, the ball rolls people up and carries them along
  lockTicks: 2 * S,
};

const ABILITIES = ['basic', 'special', 'extra'];
const CANNON_R = 0.6;
const BUFFER = 9; // ticks a button press is remembered

const _res = { x: 0, y: 0, nx: 0, ny: 0, hit: false };

function newStats() { return { k: 0, d: 0, a: 0, dmg: 0, heal: 0, push: 0, goals: 0 }; }

export class World {
  constructor(opts = {}) {
    this.rng = makeRng(opts.seed ?? 1234567);
    this.tick = 0;
    this.players = [];
    this.byId = new Map();
    this.projectiles = [];
    this.zones = [];
    this.pickups = MAP.pickups.map((p, i) => ({ id: i, x: p.x, y: p.y, t: 8 * S }));
    this.gift = { i: this.rng() < 0.5 ? 0 : 1, x: 0, y: 0, t: RULES.giftFirst, kind: null };
    this.gift.x = MAP.gifts[this.gift.i].x; this.gift.y = MAP.gifts[this.gift.i].y;
    this.score = [0, 0];
    this.goalsToWin = opts.goalsToWin ?? RULES.goalsToWin;
    this.matchTicks = opts.matchTicks ?? RULES.matchTicks;
    this.timeLeft = this.matchTicks;
    this.phase = 'countdown';
    this.phaseT = RULES.countdownTicks;
    this.overtime = false;
    this.winner = -1;
    this.events = [];
    this.nextId = 1;
    this.spawnIdx = [0, 0];
    this.ball = { x: 0, y: 0, vx: 0, vy: 0, r: BALL.r0, frozenT: 0, lockT: RULES.countdownTicks, active: true, lastPusher: 0, lastTeam: -1, spin: 0, ax: 0, ay: 0, stuckT: 0, stuckHits: 0, wallT: 0 };
  }

  ev(e) { this.events.push(e); }

  addPlayer({ id, name, team, hero, bot = false }) {
    const h = HEROES[hero] || HEROES.pip;
    const sp = MAP.spawns[team][this.spawnIdx[team]++ % MAP.spawns[team].length];
    const p = {
      id: id ?? this.nextId++, name: name || h.name, team, hero: h, bot,
      x: sp.x, y: sp.y, vx: 0, vy: 0, kx: 0, ky: 0, z: 0, face: team === 0 ? 0 : Math.PI,
      spawn: sp,
      hp: h.hp, alive: true, respawnT: 0,
      in: { mx: 0, my: 0, ax: sp.x + (team === 0 ? 5 : -5), ay: sp.y, basic: false, special: false, extra: false },
      cd: { basic: 0, special: 0, extra: 0 },
      cast: null, charging: false, charge: 0, recover: 0, lastThrow: -999, throwC: 0,
      stunT: 0, frozen: false, freezeImmuneT: 0, rootT: 0, slowT: 0, slowMult: 1, hasteT: 0, hasteMult: 1,
      invulnT: RULES.spawnProtect, reflectT: 0, armorT: 0, armorMult: 1,
      shieldT: 0, shieldHp: 0, shieldBy: 0, stealthT: 0, gift: null, giftT: 0,
      dash: null, leap: null, pull: null, stuck: null, crushCd: 0,
      held: { basic: false, special: false, extra: false }, buf: { basic: 0, special: 0, extra: 0 },
      lastDamageTick: -9999, hitTick: -999, damagers: new Map(), lastHitBy: 0,
      streak: 0, lastKillTick: -9999,
      stats: newStats(),
    };
    if (p.id >= this.nextId) this.nextId = p.id + 1;
    this.players.push(p);
    this.byId.set(p.id, p);
    return p;
  }

  removePlayer(id) {
    const p = this.byId.get(id);
    if (!p) return;
    this.byId.delete(id);
    this.players.splice(this.players.indexOf(p), 1);
  }

  setInput(id, inp) {
    const p = this.byId.get(id);
    if (!p) return;
    const i = p.in;
    i.mx = +inp.mx || 0; i.my = +inp.my || 0;
    if (Number.isFinite(inp.ax)) i.ax = inp.ax;
    if (Number.isFinite(inp.ay)) i.ay = inp.ay;
    i.basic = !!inp.basic; i.special = !!inp.special; i.extra = !!inp.extra;
  }

  // A speech bubble above a hero. Purely social.
  emote(id, k) {
    const p = this.byId.get(id);
    if (!p || !(k >= 0 && k < 4) || this.tick - (p.emoteTick ?? -999) < 90) return;
    p.emoteTick = this.tick;
    this.ev({ e: 'emote', id, k: k | 0 });
  }

  // ------------------------------------------------------------------ main step

  step() {
    this.tick++;
    if (this.phase === 'over') return;

    if (this.phase === 'countdown') {
      if (--this.phaseT <= 0) { this.phase = 'play'; this.ev({ e: 'go' }); }
    } else if (this.phase === 'goal') {
      if (--this.phaseT <= 0) { this.phase = 'play'; this.resetBall(); }
    } else if (this.phase === 'play') {
      if (--this.timeLeft <= 0) {
        // overtime is over too: the team that has the ball in the other half wins
        if (this.overtime) this.finish(this.ball.x !== 0 ? (this.ball.x > 0 ? 0 : 1) : Math.max(0, this.ball.lastTeam));
        else if (this.score[0] !== this.score[1]) this.finish(this.score[0] > this.score[1] ? 0 : 1);
        else { this.overtime = true; this.timeLeft = RULES.overtimeTicks; this.ev({ e: 'overtime' }); }
      }
    }

    for (const p of this.players) this.updatePlayer(p);
    this.separatePlayers();
    this.updateProjectiles();
    this.updateZones();
    this.updateBall();
    this.updatePickups();
  }

  finish(team) {
    this.phase = 'over';
    this.winner = team;
    this.ev({ e: 'over', team });
  }

  resetBall() {
    const b = this.ball;
    b.x = MAP.ballSpawn.x; b.y = MAP.ballSpawn.y; b.vx = 0; b.vy = 0;
    b.r = BALL.r0; b.frozenT = 0; b.lockT = BALL.lockTicks; b.active = true; b.lastPusher = 0; b.lastTeam = -1;
    b.ax = b.x; b.ay = b.y; b.stuckT = 0; b.stuckHits = 0; b.wallT = 0;
    this.ev({ e: 'ballspawn', x: b.x, y: b.y });
  }

  // ------------------------------------------------------------------ players

  respawn(p) {
    const sp = p.spawn;
    p.x = sp.x; p.y = sp.y; p.vx = p.vy = p.kx = p.ky = 0; p.z = 0;
    p.hp = p.hero.hp; p.alive = true;
    p.invulnT = RULES.spawnProtect;
    p.stunT = 0; p.frozen = false; p.rootT = 0; p.slowT = 0; p.hasteT = 0; p.reflectT = 0; p.armorT = 0; p.shieldT = 0; p.shieldHp = 0; p.stealthT = 0;
    p.buf.basic = p.buf.special = p.buf.extra = 0; p.gift = null; p.giftT = 0;
    p.cast = null; p.charging = false; p.charge = 0; p.dash = p.leap = p.pull = p.stuck = null;
    p.damagers.clear(); p.lastHitBy = 0;
    this.ev({ e: 'respawn', id: p.id, x: p.x, y: p.y });
  }

  updatePlayer(p) {
    if (!p.alive) {
      if (--p.respawnT <= 0) this.respawn(p);
      return;
    }
    const inp = p.in;
    if (p.cd.basic > 0) p.cd.basic--;
    if (p.cd.special > 0) p.cd.special--;
    if (p.cd.extra > 0) p.cd.extra--;
    if (p.recover > 0) p.recover--;
    if (p.crushCd > 0) p.crushCd--;
    if (p.invulnT > 0) p.invulnT--;
    if (p.reflectT > 0) p.reflectT--;
    if (p.armorT > 0) p.armorT--;
    if (p.slowT > 0) p.slowT--;
    if (p.hasteT > 0) p.hasteT--;
    if (p.rootT > 0) p.rootT--;
    if (p.freezeImmuneT > 0) p.freezeImmuneT--;
    if (p.shieldT > 0 && --p.shieldT === 0) { p.shieldHp = 0; this.ev({ e: 'unshield', id: p.id, x: p.x, y: p.y, broken: false }); }
    if (p.giftT > 0 && --p.giftT === 0) p.gift = null;
    if (p.stealthT > 0 && --p.stealthT === 0) this.ev({ e: 'emerge', id: p.id, x: p.x, y: p.y });
    // a press shortly before a button is usable still counts (input buffer)
    for (const k of ABILITIES) {
      if (inp[k] && !p.held[k]) p.buf[k] = BUFFER;
      else if (p.buf[k] > 0) p.buf[k]--;
      p.held[k] = inp[k];
    }
    if (p.stunT > 0) {
      if (--p.stunT === 0) { if (p.frozen) { p.frozen = false; p.freezeImmuneT = RULES.freezeImmune; this.ev({ e: 'thaw', id: p.id, x: p.x, y: p.y }); } }
    }

    // slow regeneration when left alone
    if (this.tick - p.lastDamageTick > RULES.regenDelay && p.hp < p.hero.hp) {
      p.hp = Math.min(p.hero.hp, p.hp + RULES.regenPerSec * DT);
    }

    const locked = this.phase === 'countdown';
    const stunned = p.stunT > 0 || locked;

    let adx = inp.ax - p.x, ady = inp.ay - p.y;
    if (adx * adx + ady * ady < 1e-6) { adx = Math.cos(p.face); ady = Math.sin(p.face); }
    const aimAng = Math.atan2(ady, adx);

    if (p.stuck) { p.cast = null; p.charging = false; p.charge = 0; return; } // moved along by updateBall
    if (p.leap) { this.updateLeap(p); return; }
    if (p.pull) { this.updatePull(p); }
    else if (p.dash) { this.updateDash(p); }
    else if (stunned) { p.cast = null; p.charging = false; p.charge = 0; }
    else this.updateCasting(p, inp, aimAng);

    if (!p.dash && !p.pull && !p.leap) this.walk(p, inp.mx, inp.my, stunned);

    // face the aim point
    if (!stunned) {
      const d = angDiff(p.face, aimAng);
      const turn = 16 * DT;
      p.face += clamp(d, -turn, turn);
    }
  }

  // One tick of walking, sliding and being knocked about. Network guests run the same code
  // to predict their own hero.
  walk(p, mx, my, stunned) {
    let sp = p.hero.speed;
    if (p.slowT > 0) sp *= p.slowMult;
    if (p.hasteT > 0) sp *= p.hasteMult;
    const skates = p.gift === 'skates';
    if (skates) sp *= GIFTS.skates.speed;
    if (p.charging) sp *= BASIC.moveMult;
    if (p.cast) sp *= p.cast.move;
    const ml = len(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    if (stunned || p.rootT > 0) { mx = 0; my = 0; }
    const ice = onIce(p.x, p.y) && !skates;
    let acc = (ice ? 15 : 70) * DT;
    if (stunned) acc = (ice ? 2.5 : 70) * DT;
    const tx = mx * sp, ty = my * sp;
    const dvx = tx - p.vx, dvy = ty - p.vy;
    const dl = len(dvx, dvy);
    if (dl <= acc) { p.vx = tx; p.vy = ty; }
    else { p.vx += dvx / dl * acc; p.vy += dvy / dl * acc; }
    const kd = Math.exp(-(ice ? 1.6 : 5) * DT);
    p.kx *= kd; p.ky *= kd;
    if (Math.abs(p.kx) < 0.02) p.kx = 0;
    if (Math.abs(p.ky) < 0.02) p.ky = 0;
    p.x += (p.vx + p.kx) * DT;
    p.y += (p.vy + p.ky) * DT;
    this.collidePlayer(p);
  }

  collidePlayer(p) {
    resolveStatic(p.x, p.y, p.hero.r, _res);
    if (_res.hit) {
      // lose the velocity component going into the obstacle
      const vn = p.vx * _res.nx + p.vy * _res.ny;
      if (vn < 0) { p.vx -= vn * _res.nx; p.vy -= vn * _res.ny; }
      const kn = p.kx * _res.nx + p.ky * _res.ny;
      if (kn < 0) { p.kx -= kn * _res.nx; p.ky -= kn * _res.ny; }
    }
    p.x = _res.x; p.y = _res.y;
    for (const z of this.zones) {
      if (z.kind !== 'wall') continue;
      const h = circleBox(p.x, p.y, p.hero.r, z);
      if (h) { p.x += h.nx * h.depth; p.y += h.ny * h.depth; }
    }
    const b = this.ball;
    if (b.active) {
      const h = circleCircle(p.x, p.y, p.hero.r, b.x, b.y, b.r);
      if (h) { p.x += h.nx * h.depth; p.y += h.ny * h.depth; }
    }
  }

  separatePlayers() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      if (!a.alive || a.leap || a.stuck) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (!b.alive || b.leap || b.stuck) continue;
        const h = circleCircle(a.x, a.y, a.hero.r * 0.8, b.x, b.y, b.hero.r * 0.8);
        if (!h) continue;
        const push = h.depth * 0.5;
        a.x += h.nx * push; a.y += h.ny * push;
        b.x -= h.nx * push; b.y -= h.ny * push;
      }
    }
  }

  updateCasting(p, inp, aimAng) {
    if (p.cast) {
      if (--p.cast.t <= 0) { const c = p.cast; p.cast = null; this.fire(p, c, aimAng); }
      return;
    }
    if (p.charging) {
      if ((inp.extra || p.buf.extra > 0) && p.cd.extra === 0) { p.charging = false; p.charge = 0; this.startCast(p, 'extra', aimAng); return; }
      if ((inp.special || p.buf.special > 0) && p.cd.special === 0) { p.charging = false; p.charge = 0; this.startCast(p, 'special', aimAng); return; }
      p.charge += p.gift === 'mitts' ? GIFTS.mitts.pack : 1;
      if (!inp.basic || p.charge >= BASIC.chargeHold) {
        const c = p.charge < BASIC.tapBelow && p.gift !== 'mitts' ? 0 : clamp(p.charge / BASIC.chargeMax, 0, 1);
        p.charging = false; p.charge = 0;
        this.startCast(p, 'basic', aimAng, c);
      }
      return;
    }
    if (p.recover > 0) return;
    if ((inp.extra || p.buf.extra > 0) && p.cd.extra === 0) this.startCast(p, 'extra', aimAng);
    else if ((inp.special || p.buf.special > 0) && p.cd.special === 0) this.startCast(p, 'special', aimAng);
    else if ((inp.basic || p.buf.basic > 0) && p.cd.basic === 0) { p.charging = true; p.charge = 0; p.invulnT = 0; p.buf.basic = 0; this.reveal(p); }
  }

  startCast(p, ab, aimAng, c = 0) {
    const def = ab === 'basic' ? BASIC : p.hero[ab];
    p.invulnT = 0;
    p.buf[ab] = 0;
    this.reveal(p);
    const cast = { ab, id: def.id, t: def.windup, T: def.windup, c, move: def.moveMult ?? 0.6 };
    if (def.armor) { p.armorT = def.windup + 6; p.armorMult = def.armor; }
    this.ev({ e: 'cast', id: p.id, ab, a: def.id });
    if (def.windup <= 0) this.fire(p, cast, aimAng);
    else p.cast = cast;
  }

  // Throwing or being hit brings a hidden hero back into view.
  reveal(p) {
    if (p.stealthT <= 0) return;
    p.stealthT = 0; p.hasteT = 0;
    this.ev({ e: 'emerge', id: p.id, x: p.x, y: p.y });
  }

  fire(p, cast, ang) {
    const ab = cast.ab;
    const def = ab === 'basic' ? BASIC : p.hero[ab];
    p.cd[ab] = def.cd;
    p.recover = 6;
    p.lastThrow = this.tick;
    p.throwC = cast.c;
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const inp = p.in;
    this.ev({ e: 'fire', id: p.id, ab, a: def.id, x: p.x, y: p.y, ang });
    switch (def.id) {
      case 'snow': {
        const c = cast.c;
        this.spawnProj(p, 'snow', ang, {
          r: lerp(BASIC.r[0], BASIC.r[1], c), speed: lerp(BASIC.speed[0], BASIC.speed[1], c),
          range: lerp(BASIC.range[0], BASIC.range[1], c), dmg: lerp(BASIC.dmg[0], BASIC.dmg[1], c),
          push: lerp(BASIC.push[0], BASIC.push[1], c), kb: lerp(BASIC.kb[0], BASIC.kb[1], c), c,
        });
        break;
      }
      case 'skipper': case 'boulder': case 'icicle': case 'freeze': case 'jingle': case 'hook':
      case 'drift': case 'sap': case 'curve': case 'splash':
        this.spawnProj(p, def.proj, ang, PROJ[def.proj]);
        break;
      case 'flurry': {
        for (let i = 0; i < def.count; i++) {
          const a = ang + (i / (def.count - 1) - 0.5) * def.spread;
          this.spawnProj(p, 'pellet', a, PROJ.pellet);
        }
        break;
      }
      case 'bomb': {
        const d = PROJ.bomb;
        let tx = inp.ax - p.x, ty = inp.ay - p.y;
        let tl = len(tx, ty);
        if (tl < 1e-3) { tx = dx; ty = dy; tl = 1; }
        const rr = clamp(tl, d.minRange, d.maxRange);
        const x1 = clamp(p.x + tx / tl * rr, -HALF_W - GOAL_DEPTH + 0.5, HALF_W + GOAL_DEPTH - 0.5);
        const y1 = clamp(p.y + ty / tl * rr, -HALF_H + 0.5, HALF_H - 0.5);
        this.projectiles.push({
          id: this.nextId++, kind: 'bomb', owner: p.id, team: p.team, x: p.x, y: p.y, vx: 0, vy: 0, z: 1,
          r: d.r, dmg: d.dmg, life: d.lob, maxLife: d.lob, hits: [], pierce: 0, bounces: 0, push: d.push, kb: 0, c: 0,
          dist: 0, lob: { x0: p.x, y0: p.y, x1, y1, t: 0, T: d.lob },
        });
        break;
      }
      case 'slide': {
        p.dash = { dx, dy, speed: def.speed, t: Math.round(def.dist / def.speed * TPS), hits: [], def };
        break;
      }
      case 'slam': {
        this.ev({ e: 'slam', id: p.id, x: p.x, y: p.y, r: def.radius });
        for (const t of this.players) {
          if (t.team === p.team || !this.targetable(t)) continue;
          const d = dist(p.x, p.y, t.x, t.y);
          if (d > def.radius + t.hero.r) continue;
          const nx = d > 1e-3 ? (t.x - p.x) / d : dx, ny = d > 1e-3 ? (t.y - p.y) / d : dy;
          this.damage(t, def.dmg, p, 'slam');
          this.knock(t, nx, ny, def.kb);
          this.slow(t, def.slow[0], def.slow[1]);
        }
        for (const z of this.zones) if (z.kind === 'cannon' && z.team !== p.team && dist(p.x, p.y, z.x, z.y) < def.radius + z.r) z.hp -= def.dmg;
        const b = this.ball;
        if (b.active) {
          const d = dist(p.x, p.y, b.x, b.y);
          if (d < def.radius + b.r) this.pushBall((b.x - p.x) / (d || 1), (b.y - p.y) / (d || 1), def.ballPush, p);
        }
        break;
      }
      case 'blink': {
        let tx = inp.ax - p.x, ty = inp.ay - p.y;
        let tl = len(tx, ty);
        if (tl < 1e-3) { tx = dx; ty = dy; tl = 1; }
        let rr = Math.min(tl, def.dist);
        const ox = p.x, oy = p.y;
        let found = false;
        for (; rr > 0.4; rr -= 0.35) {
          const nx = p.x + tx / tl * rr, ny = p.y + ty / tl * rr;
          if (this.spotFree(nx, ny, p.hero.r)) { p.x = nx; p.y = ny; found = true; break; }
        }
        p.vx = p.vy = p.kx = p.ky = 0;
        p.hasteT = def.haste[1]; p.hasteMult = def.haste[0];
        p.slowT = 0;
        this.ev({ e: 'blink', id: p.id, x0: ox, y0: oy, x: p.x, y: p.y, ok: found });
        break;
      }
      case 'wall': {
        let tx = inp.ax - p.x, ty = inp.ay - p.y;
        let tl = len(tx, ty);
        if (tl < 1e-3) { tx = dx; ty = dy; tl = 1; }
        const rr = clamp(tl, 1.6, def.range);
        const wx = clamp(p.x + tx / tl * rr, -HALF_W + 0.5, HALF_W - 0.5);
        const wy = clamp(p.y + ty / tl * rr, -HALF_H + 0.5, HALF_H - 0.5);
        const z = { id: this.nextId++, kind: 'wall', x: wx, y: wy, hw: def.hw, hh: def.hh, ang: Math.atan2(ty, tx) + Math.PI / 2, team: p.team, owner: p.id, life: def.life, maxLife: def.life, hp: def.hp };
        this.zones.push(z);
        this.ev({ e: 'wall', x: wx, y: wy, ang: z.ang });
        break;
      }
      case 'campfire': {
        let tx = inp.ax - p.x, ty = inp.ay - p.y;
        const tl = len(tx, ty);
        const rr = Math.min(tl, def.range);
        let cx = p.x, cy = p.y;
        if (tl > 1e-3) { cx += tx / tl * rr; cy += ty / tl * rr; }
        const f = nearestFree(clamp(cx, -HALF_W + 1, HALF_W - 1), clamp(cy, -HALF_H + 1, HALF_H - 1), 0.5);
        this.zones.push({ id: this.nextId++, kind: 'fire', x: f.x, y: f.y, r: def.radius, team: p.team, owner: p.id, life: def.life, maxLife: def.life, hps: def.hps });
        this.ev({ e: 'campfire', x: f.x, y: f.y });
        break;
      }
      case 'gale': {
        this.ev({ e: 'gale', id: p.id, x: p.x, y: p.y, ang, r: def.range, half: def.half });
        const inCone = (x, y, extra) => {
          const d = dist(p.x, p.y, x, y);
          if (d > def.range + extra) return false;
          if (d < 0.8 + extra) return true;
          return Math.abs(angDiff(ang, Math.atan2(y - p.y, x - p.x))) < def.half + Math.atan2(extra, d);
        };
        for (const t of this.players) {
          if (t.team === p.team || !this.targetable(t) || !inCone(t.x, t.y, t.hero.r)) continue;
          const d = dist(p.x, p.y, t.x, t.y) || 1;
          this.damage(t, def.dmg, p, 'gale');
          this.knock(t, (t.x - p.x) / d * 0.6 + dx * 0.4, (t.y - p.y) / d * 0.6 + dy * 0.4, def.kb);
        }
        for (const q of this.projectiles) {
          if (q.team === p.team || q.lob || !inCone(q.x, q.y, q.r)) continue;
          const sp = len(q.vx, q.vy);
          q.vx = dx * sp; q.vy = dy * sp; q.team = p.team; q.owner = p.id; q.hits = []; q.life = Math.max(q.life, 30);
          this.ev({ e: 'reflect', x: q.x, y: q.y });
        }
        const b = this.ball;
        if (b.active && inCone(b.x, b.y, b.r)) this.pushBall(dx, dy, def.ballPush, p);
        break;
      }
      case 'howl': {
        this.ev({ e: 'howl', id: p.id, x: p.x, y: p.y, r: def.radius, team: p.team });
        for (const t of this.players) {
          if (t.team !== p.team || !t.alive || dist(p.x, p.y, t.x, t.y) > def.radius) continue;
          t.hasteMult = def.haste[0]; t.hasteT = def.haste[1];
          t.slowT = 0; t.rootT = 0;
        }
        break;
      }
      case 'cannon': {
        let tx = inp.ax - p.x, ty = inp.ay - p.y;
        const tl = len(tx, ty), rr = Math.min(tl, def.range);
        let cx = p.x, cy = p.y;
        if (tl > 1e-3) { cx += tx / tl * rr; cy += ty / tl * rr; }
        const f = nearestFree(clamp(cx, -HALF_W + 1, HALF_W - 1), clamp(cy, -HALF_H + 1, HALF_H - 1), 0.6);
        this.zones.push({ id: this.nextId++, kind: 'cannon', x: f.x, y: f.y, r: CANNON_R, ang, team: p.team, owner: p.id, life: def.life, maxLife: def.life, hp: def.hp, next: 24, rate: def.rate, reach: def.reach });
        this.ev({ e: 'build', x: f.x, y: f.y });
        break;
      }
      case 'dive': {
        p.stealthT = def.time;
        p.hasteT = def.haste[1]; p.hasteMult = def.haste[0];
        p.slowT = 0; p.rootT = 0;
        this.ev({ e: 'dive', id: p.id, x: p.x, y: p.y });
        break;
      }
      case 'bubble': {
        // the ally closest to the cursor, within reach; Sunny when nobody fits
        let who = p, best = 3.2;
        for (const t of this.players) {
          if (t.team !== p.team || !t.alive || dist(p.x, p.y, t.x, t.y) > def.range) continue;
          const d = dist(inp.ax, inp.ay, t.x, t.y);
          if (d < best) { best = d; who = t; }
        }
        who.shieldT = def.time; who.shieldHp = def.shield; who.shieldBy = p.id;
        who.slowT = 0; who.rootT = 0;
        if (who.frozen) { who.stunT = 0; who.frozen = false; this.ev({ e: 'thaw', id: who.id, x: who.x, y: who.y }); }
        this.ev({ e: 'bubble', id: who.id, x: who.x, y: who.y });
        break;
      }
      case 'reflect': {
        p.reflectT = def.time;
        p.armorT = def.time; p.armorMult = def.armor;
        break;
      }
      case 'hop': {
        let tx = inp.ax - p.x, ty = inp.ay - p.y;
        let tl = len(tx, ty);
        if (tl < 1e-3) { tx = dx; ty = dy; tl = 1; }
        const rr = clamp(tl, 1.5, def.dist);
        const f = nearestFree(clamp(p.x + tx / tl * rr, -HALF_W + 0.6, HALF_W - 0.6), clamp(p.y + ty / tl * rr, -HALF_H + 0.6, HALF_H - 0.6), p.hero.r);
        p.leap = { x0: p.x, y0: p.y, x1: f.x, y1: f.y, t: 0, T: def.time, def };
        p.vx = p.vy = p.kx = p.ky = 0;
        break;
      }
    }
  }

  spotFree(x, y, r) {
    if (!insideArena(x, y) || !isFree(x, y, r)) return false;
    for (const z of this.zones) if (z.kind === 'wall' && circleBox(x, y, r, z)) return false;
    const b = this.ball;
    if (b.active && dist2(x, y, b.x, b.y) < (r + b.r) * (r + b.r)) return false;
    return true;
  }

  updateDash(p) {
    const d = p.dash, def = d.def;
    const speed = d.speed * (onIce(p.x, p.y) ? 1.3 : 1);
    const steps = 2;
    for (let s = 0; s < steps; s++) {
      p.x += d.dx * speed * DT / steps;
      p.y += d.dy * speed * DT / steps;
      // big ball: shove it and stop
      const b = this.ball;
      if (b.active) {
        const h = circleCircle(p.x, p.y, p.hero.r, b.x, b.y, b.r);
        if (h) {
          this.pushBall(-h.nx * 0.5 + d.dx * 0.5, -h.ny * 0.5 + d.dy * 0.5, def.ballPush, p);
          p.x += h.nx * h.depth; p.y += h.ny * h.depth;
          this.knock(p, h.nx, h.ny, 3);
          d.t = 0;
          break;
        }
      }
      for (const t of this.players) {
        if (t.team === p.team || !this.targetable(t) || d.hits.includes(t.id)) continue;
        if (dist2(p.x, p.y, t.x, t.y) > (p.hero.r + t.hero.r + 0.25) ** 2) continue;
        d.hits.push(t.id);
        this.damage(t, def.dmg, p, 'slide');
        // knock to the side the target is already on, plus forward
        const side = (t.x - p.x) * -d.dy + (t.y - p.y) * d.dx >= 0 ? 1 : -1;
        this.knock(t, d.dx * 0.7 - d.dy * side * 0.5, d.dy * 0.7 + d.dx * side * 0.5, def.kb);
      }
      resolveStatic(p.x, p.y, p.hero.r, _res);
      p.x = _res.x; p.y = _res.y;
      let blocked = _res.hit && (_res.nx * d.dx + _res.ny * d.dy) < -0.5;
      for (const z of this.zones) {
        if (z.kind !== 'wall') continue;
        const h = circleBox(p.x, p.y, p.hero.r, z);
        if (h) { p.x += h.nx * h.depth; p.y += h.ny * h.depth; blocked = true; }
      }
      if (blocked) { d.t = 0; this.ev({ e: 'bonk', x: p.x, y: p.y }); break; }
    }
    if (--d.t <= 0) {
      p.vx = d.dx * p.hero.speed; p.vy = d.dy * p.hero.speed;
      p.dash = null;
    }
  }

  updateLeap(p) {
    const l = p.leap;
    l.t++;
    const u = clamp(l.t / l.T, 0, 1);
    p.x = lerp(l.x0, l.x1, u); p.y = lerp(l.y0, l.y1, u);
    p.z = 4 * 2.2 * u * (1 - u);
    if (l.t >= l.T) {
      p.leap = null; p.z = 0;
      const def = l.def;
      const f = this.spotFree(p.x, p.y, p.hero.r) ? p : nearestFree(p.x, p.y, p.hero.r);
      p.x = f.x; p.y = f.y;
      this.collidePlayer(p);
      this.ev({ e: 'land', id: p.id, x: p.x, y: p.y, r: def.radius });
      for (const t of this.players) {
        if (t.team === p.team || !this.targetable(t)) continue;
        if (dist(p.x, p.y, t.x, t.y) > def.radius + t.hero.r) continue;
        this.damage(t, def.dmg, p, 'hop');
        this.slow(t, def.slow[0], def.slow[1]);
      }
    }
  }

  updatePull(p) {
    const q = p.pull;
    const dx = q.x - p.x, dy = q.y - p.y;
    const d = len(dx, dy);
    const stepLen = 24 * DT;
    if (d <= stepLen || --q.t <= 0) { p.pull = null; p.vx = p.vy = 0; if (d <= stepLen && this.spotFree(q.x, q.y, p.hero.r)) { p.x = q.x; p.y = q.y; } this.collidePlayer(p); return; }
    p.x += dx / d * stepLen; p.y += dy / d * stepLen;
    resolveStatic(p.x, p.y, p.hero.r, _res);
    p.x = _res.x; p.y = _res.y;
    if (_res.hit) { p.pull = null; }
  }

  targetable(t) { return t.alive && !t.leap && !t.stuck && t.invulnT <= 0; }

  // ------------------------------------------------------------------ effects on players

  damage(t, amount, src, kind) {
    if (!t.alive || t.invulnT > 0 || t.leap || t.stuck) return 0;
    if (t.armorT > 0) amount *= t.armorMult;
    if (amount <= 0) return 0;
    this.reveal(t);
    if (t.shieldT > 0) {
      const soak = Math.min(t.shieldHp, amount);
      t.shieldHp -= soak; amount -= soak;
      const by = this.byId.get(t.shieldBy);
      if (by) by.stats.heal += soak;
      if (t.shieldHp <= 0) { t.shieldT = 0; this.ev({ e: 'unshield', id: t.id, x: t.x, y: t.y, broken: true }); }
      else this.ev({ e: 'soak', id: t.id, a: soak, x: t.x, y: t.y });
      if (amount <= 0) return 0;
    }
    t.hp -= amount;
    t.lastDamageTick = this.tick;
    t.hitTick = this.tick;
    if (src && src.team !== t.team) {
      src.stats.dmg += amount;
      t.damagers.set(src.id, this.tick);
      t.lastHitBy = src.id;
    }
    this.ev({ e: 'dmg', id: t.id, a: amount, x: t.x, y: t.y, src: src ? src.id : 0, k: kind });
    if (t.hp <= 0) this.kill(t, src, kind);
    return amount;
  }

  kill(t, src, kind) {
    t.alive = false; t.hp = 0;
    t.respawnT = RULES.respawnTicks;
    t.cast = null; t.charging = false; t.dash = t.leap = t.pull = t.stuck = null;
    t.stunT = 0; t.frozen = false; t.reflectT = 0; t.z = 0;
    t.shieldT = 0; t.shieldHp = 0; t.stealthT = 0; t.gift = null; t.giftT = 0;
    t.stats.d++;
    let killer = src && src.team !== t.team ? src : null;
    if (!killer && t.lastHitBy) {
      const when = t.damagers.get(t.lastHitBy);
      const c = this.byId.get(t.lastHitBy);
      if (c && when !== undefined && this.tick - when < RULES.assistWindow) killer = c;
    }
    const assists = [];
    for (const [id, when] of t.damagers) {
      if (killer && id === killer.id) continue;
      if (this.tick - when > RULES.assistWindow) continue;
      const a = this.byId.get(id);
      if (a) { a.stats.a++; assists.push(id); }
    }
    let multi = 1;
    if (killer) {
      killer.stats.k++;
      killer.streak = this.tick - killer.lastKillTick < 5 * S ? killer.streak + 1 : 1;
      killer.lastKillTick = this.tick;
      multi = killer.streak;
    }
    t.damagers.clear();
    this.ev({ e: 'kill', id: t.id, by: killer ? killer.id : 0, assists, x: t.x, y: t.y, k: kind, multi });
  }

  heal(t, amount, src) {
    if (!t.alive) return 0;
    const before = t.hp;
    t.hp = Math.min(t.hero.hp, t.hp + amount);
    const done = t.hp - before;
    if (done > 0 && src) src.stats.heal += done;
    return done;
  }

  freeze(t, ticks, src) {
    if (!this.targetable(t) || t.shieldT > 0) return;
    if (t.freezeImmuneT > 0 || t.frozen) { this.slow(t, 0.6, ticks); return; }
    t.stunT = Math.max(t.stunT, ticks);
    t.frozen = true;
    t.cast = null; t.charging = false; t.charge = 0; t.dash = null;
    this.ev({ e: 'freeze', id: t.id, x: t.x, y: t.y });
  }

  root(t, ticks) {
    if (!this.targetable(t) || t.shieldT > 0) return;
    t.rootT = Math.max(t.rootT, ticks);
    t.dash = null;
    this.ev({ e: 'root', id: t.id, x: t.x, y: t.y });
  }

  slow(t, mult, ticks) {
    if (!t.alive || t.shieldT > 0) return;
    if (t.slowT <= 0 || mult <= t.slowMult) { t.slowMult = mult; t.slowT = Math.max(t.slowT, ticks); }
  }

  knock(t, nx, ny, power) {
    if (!t.alive) return;
    const l = len(nx, ny) || 1;
    const m = t.armorT > 0 ? 0.5 : 1;
    t.kx += nx / l * power * m; t.ky += ny / l * power * m;
  }

  // ------------------------------------------------------------------ projectiles

  spawnProj(p, kind, ang, d) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const off = p.hero.r + d.r * 0.5;
    const q = {
      id: this.nextId++, kind, owner: p.id, team: p.team,
      x: p.x + dx * off, y: p.y + dy * off, vx: dx * d.speed, vy: dy * d.speed, z: 0.9,
      r: d.r, dmg: d.dmg, life: Math.round(d.range / d.speed * TPS), maxLife: 0,
      hits: [], pierce: d.pierce || 0, bounces: d.bounces || 0, push: d.push || 0, kb: d.kb || 0, c: d.c || 0,
      dist: 0, lob: null, back: false,
    };
    q.maxLife = q.life;
    if (kind === 'curve') q.life = 240; // ends when it is caught, not by range
    this.projectiles.push(q);
    return q;
  }

  updateProjectiles() {
    const list = this.projectiles;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      let dead = false;
      if (q.lob) dead = this.updateLob(q);
      else dead = this.updateFlat(q);
      if (dead) { list[i] = list[list.length - 1]; list.pop(); }
    }
  }

  updateLob(q) {
    const l = q.lob;
    l.t++;
    const u = l.t / l.T;
    q.x = lerp(l.x0, l.x1, u); q.y = lerp(l.y0, l.y1, u);
    q.z = 1 + 4 * 4.5 * u * (1 - u);
    if (l.t < l.T) return false;
    const d = PROJ[q.kind];
    const owner = this.byId.get(q.owner);
    this.ev({ e: 'boom', x: q.x, y: q.y, r: d.aoe, team: q.team });
    for (const t of this.players) {
      if (t.team === q.team || !this.targetable(t)) continue;
      const dd = dist(q.x, q.y, t.x, t.y);
      if (dd > d.aoe + t.hero.r) continue;
      const f = clamp(dd / d.aoe, 0, 1);
      this.damage(t, lerp(d.dmg, d.dmgEdge, f), owner, q.kind);
      this.slow(t, d.slow[0], d.slow[1]);
    }
    const b = this.ball;
    if (b.active) {
      const dd = dist(q.x, q.y, b.x, b.y);
      if (dd < d.aoe + b.r) this.pushBall((b.x - q.x) / (dd || 1), (b.y - q.y) / (dd || 1), d.push * (1 - 0.5 * clamp(dd / (d.aoe + b.r), 0, 1)), owner);
    }
    for (const z of this.zones) if ((z.kind === 'wall' || z.kind === 'cannon') && z.team !== q.team && dist(q.x, q.y, z.x, z.y) < d.aoe + (z.hw || z.r)) z.hp -= d.dmg;
    return true;
  }

  // What happens where a bursting snowball lands: deep snow, or a splash.
  burst(q, def) {
    const owner = this.byId.get(q.owner);
    if (q.kind === 'drift') {
      this.zones.push({ id: this.nextId++, kind: 'drift', x: q.x, y: q.y, r: def.zoneR, team: q.team, owner: q.owner, life: def.zoneLife, maxLife: def.zoneLife, mult: def.zoneSlow });
      this.ev({ e: 'drift', x: q.x, y: q.y, r: def.zoneR, team: q.team });
    } else if (q.kind === 'splash') {
      this.ev({ e: 'splash', x: q.x, y: q.y, r: def.aoe, team: q.team });
      for (const t of this.players) {
        if (t.team === q.team || !this.targetable(t)) continue;
        const d = dist(q.x, q.y, t.x, t.y);
        if (d > def.aoe + t.hero.r) continue;
        this.damage(t, def.dmg, owner, q.kind);
        this.knock(t, (t.x - q.x) / (d || 1) * 0.6 + q.vx / def.speed * 0.6, (t.y - q.y) / (d || 1) * 0.6 + q.vy / def.speed * 0.6, def.kb);
      }
      for (const z of this.zones) if ((z.kind === 'wall' || z.kind === 'cannon') && z.team !== q.team && dist(q.x, q.y, z.x, z.y) < def.aoe + (z.hw ? z.hw * 0.7 : z.r)) z.hp -= def.dmg;
    }
  }

  // Lumi's snowball turns around at the end of its range or when something stops it.
  turnBack(q) { q.back = true; q.hits = []; this.ev({ e: 'bounce', x: q.x, y: q.y }); }

  updateFlat(q) {
    if (q.kind === 'curve') {
      const o = this.byId.get(q.owner), d0 = PROJ.curve;
      if (!q.back && q.dist >= d0.range) this.turnBack(q);
      if (q.back) {
        if (!o || !o.alive) { this.ev({ e: 'puff', x: q.x, y: q.y, r: q.r, k: q.kind }); return true; }
        const dx = o.x - q.x, dy = o.y - q.y, d = len(dx, dy) || 1;
        if (d < o.hero.r + q.r + 0.15) { this.ev({ e: 'caught', id: o.id, x: o.x, y: o.y }); return true; }
        q.vx = dx / d * d0.speed * 1.1; q.vy = dy / d * d0.speed * 1.1;
      }
    }
    const sp = len(q.vx, q.vy);
    const steps = Math.max(1, Math.ceil(sp * DT / (q.r * 0.9)));
    const def = PROJ[q.kind];
    for (let s = 0; s < steps; s++) {
      q.x += q.vx * DT / steps; q.y += q.vy * DT / steps;
      q.dist += sp * DT / steps;

      // static geometry and enemy snow walls
      let h = hitStatic(q.x, q.y, q.r * 0.8);
      if (!h) {
        for (const z of this.zones) {
          if ((z.kind !== 'wall' && z.kind !== 'cannon') || z.team === q.team || z.hp <= 0) continue;
          h = z.kind === 'wall' ? circleBox(q.x, q.y, q.r, z) : circleCircle(q.x, q.y, q.r, z.x, z.y, z.r);
          if (h) { if (q.kind !== 'splash') z.hp -= q.dmg; break; }
        }
      }
      if (h) {
        if (q.bounces > 0) { this.bounceProj(q, h, def); continue; }
        if (q.kind === 'curve' && !q.back) { q.x += h.nx * (h.depth + 0.05); q.y += h.ny * (h.depth + 0.05); this.turnBack(q); return false; }
        if (q.kind === 'drift' || q.kind === 'splash') this.burst(q, def);
        this.ev({ e: 'puff', x: q.x, y: q.y, r: q.r, k: q.kind });
        return true;
      }

      // the big ball
      const b = this.ball;
      if (b.active && dist2(q.x, q.y, b.x, b.y) < (q.r + b.r) * (q.r + b.r)) {
        const owner = this.byId.get(q.owner);
        const d = dist(q.x, q.y, b.x, b.y) || 1;
        const nx = (b.x - q.x) / d, ny = (b.y - q.y) / d;
        const vx = q.vx / sp, vy = q.vy / sp;
        if (q.kind === 'freeze') {
          if (b.lockT <= 0) { b.frozenT = def.ballFreeze; b.vx = b.vy = 0; this.ev({ e: 'ballfreeze', x: b.x, y: b.y, r: b.r }); }
        } else if (q.kind === 'hook') {
          if (owner) {
            const od = dist(b.x, b.y, owner.x, owner.y) || 1;
            this.pushBall((owner.x - b.x) / od, (owner.y - b.y) / od, def.pullBall, owner);
            this.ev({ e: 'hookball', id: owner.id, x: b.x, y: b.y });
          }
        } else {
          let push = q.push;
          if (q.kind === 'boulder') push = lerp(def.push, def.pushMax, clamp(q.dist / def.full, 0, 1));
          this.pushBall(vx * 0.55 + nx * 0.45, vy * 0.55 + ny * 0.45, push, owner);
          if (q.bounces > 0) { this.bounceProj(q, { nx: -nx, ny: -ny, depth: q.r + b.r - d }, def); continue; }
          if (q.kind === 'drift' || q.kind === 'splash') this.burst(q, def);
          if (q.kind === 'curve' && !q.back) {
            this.ev({ e: 'ballhit', x: q.x, y: q.y, p: q.push, k: q.kind });
            q.x = b.x - nx * (b.r + q.r + 0.05); q.y = b.y - ny * (b.r + q.r + 0.05);
            this.turnBack(q);
            return false;
          }
        }
        this.ev({ e: 'ballhit', x: q.x, y: q.y, p: q.push, k: q.kind });
        return true;
      }

      // players
      for (const t of this.players) {
        if (!t.alive || t.leap || t.stuck || t.id === q.owner || q.hits.includes(t.id)) continue;
        const ally = t.team === q.team;
        if (ally && !(q.kind === 'jingle' && t.hp < t.hero.hp - 1)) continue;
        if (dist2(q.x, q.y, t.x, t.y) > (q.r + t.hero.r) * (q.r + t.hero.r)) continue;
        if (!ally && t.invulnT > 0) continue;
        if (!ally && t.reflectT > 0) {
          const d = dist(q.x, q.y, t.x, t.y) || 1;
          const nx = (q.x - t.x) / d, ny = (q.y - t.y) / d;
          const dot = q.vx * nx + q.vy * ny;
          if (dot < 0) { q.vx -= 2 * dot * nx; q.vy -= 2 * dot * ny; }
          q.vx *= 1.15; q.vy *= 1.15;
          q.team = t.team; q.owner = t.id; q.hits = []; q.life = Math.max(q.life, Math.round(q.maxLife * 0.8));
          this.ev({ e: 'reflect', x: q.x, y: q.y, id: t.id });
          if (q.kind === 'curve') { q.back = false; q.dist = 0; }
          break;
        }
        if (this.hitPlayer(q, t, def, ally)) return true;
      }
    }
    if (q.kind === 'boulder') q.r = Math.min(def.rMax, q.r + def.grow * DT);
    if (--q.life <= 0) {
      if (q.kind === 'drift' || q.kind === 'splash') this.burst(q, def);
      this.ev({ e: 'puff', x: q.x, y: q.y, r: q.r * 0.7, k: q.kind });
      return true;
    }
    return false;
  }

  bounceProj(q, h, def) {
    const dot = q.vx * h.nx + q.vy * h.ny;
    if (dot < 0) { q.vx -= 2 * dot * h.nx; q.vy -= 2 * dot * h.ny; }
    q.x += h.nx * (h.depth + 0.02); q.y += h.ny * (h.depth + 0.02);
    q.bounces--;
    q.dmg += def.bounceDmg || 0;
    q.hits = [];
    this.ev({ e: 'bounce', x: q.x, y: q.y });
  }

  // Returns true when the projectile is used up.
  hitPlayer(q, t, def, ally) {
    const owner = this.byId.get(q.owner);
    q.hits.push(t.id);
    if (ally) {
      const done = this.heal(t, def.heal, owner);
      t.hasteT = def.haste[1]; t.hasteMult = def.haste[0];
      this.ev({ e: 'heal', id: t.id, a: done, x: t.x, y: t.y });
      return true;
    }
    if (q.kind === 'splash') { this.ev({ e: 'hit', x: q.x, y: q.y, k: q.kind, c: 1, id: t.id }); this.burst(q, def); return true; }
    let dmg = q.dmg;
    if (q.kind === 'boulder') dmg = lerp(def.dmg, def.dmgMax, clamp(q.dist / def.full, 0, 1));
    this.ev({ e: 'hit', x: q.x, y: q.y, k: q.kind, c: q.c, id: t.id });
    this.damage(t, dmg, owner, q.kind);
    const sp = len(q.vx, q.vy) || 1;
    const vx = q.vx / sp, vy = q.vy / sp;
    if (def && def.slow) this.slow(t, def.slow[0], def.slow[1]);
    if (def && def.freeze) this.freeze(t, def.freeze, owner);
    if (def && def.root) this.root(t, def.root);
    if (q.kind === 'drift') this.burst(q, def);
    if (q.kind === 'boulder') {
      const side = (t.x - q.x) * -vy + (t.y - q.y) * vx >= 0 ? 1 : -1;
      this.knock(t, vx * 0.5 - vy * side * 0.8, vy * 0.5 + vx * side * 0.8, q.kb);
    } else if (q.kb > 0) this.knock(t, vx, vy, q.kb);
    if (q.kind === 'hook' && owner && owner.alive && t.alive && t.shieldT <= 0) {
      const d = dist(owner.x, owner.y, t.x, t.y) || 1;
      const gap = owner.hero.r + t.hero.r + 0.5;
      if (d > gap) {
        t.pull = { x: owner.x + (t.x - owner.x) / d * gap, y: owner.y + (t.y - owner.y) / d * gap, t: 30 };
        t.cast = null; t.charging = false; t.dash = null; t.kx = t.ky = 0;
        this.ev({ e: 'hooked', id: t.id, by: owner.id });
      }
    }
    if (q.pierce > 0) {
      q.pierce--;
      if (def && def.pierceMult) q.dmg *= def.pierceMult;
      return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ zones

  updateZones() {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life--;
      if (z.kind === 'fire' && z.life % 15 === 0) {
        const owner = this.byId.get(z.owner);
        for (const t of this.players) {
          if (t.team !== z.team || !t.alive) continue;
          if (dist2(z.x, z.y, t.x, t.y) > z.r * z.r) continue;
          const done = this.heal(t, z.hps * 15 / TPS, owner);
          if (done > 0.5) this.ev({ e: 'warm', id: t.id, x: t.x, y: t.y });
        }
      }
      if (z.kind === 'drift') {
        for (const t of this.players) {
          if (t.team === z.team || !this.targetable(t)) continue;
          if (dist2(z.x, z.y, t.x, t.y) < (z.r + t.hero.r * 0.5) ** 2) this.slow(t, z.mult, 10);
        }
        const b = this.ball;
        if (b.active && dist2(z.x, z.y, b.x, b.y) < (z.r + b.r * 0.4) ** 2) { const k = Math.exp(-1.6 * DT); b.vx *= k; b.vy *= k; }
      }
      if (z.kind === 'cannon') this.updateCannon(z);
      if (z.life <= 0 || ((z.kind === 'wall' || z.kind === 'cannon') && z.hp <= 0)) {
        this.ev({ e: 'zoneend', k: z.kind, x: z.x, y: z.y, ang: z.ang || 0, broken: z.life > 0 });
        this.zones.splice(i, 1);
      }
    }
  }

  updateCannon(z) {
    const b = this.ball;
    if (b.active && dist2(z.x, z.y, b.x, b.y) < (z.r + b.r) ** 2) { z.hp = 0; return; } // rolled flat
    if (--z.next > 0 || this.phase === 'countdown') return;
    let best = null, bd = z.reach;
    for (const t of this.players) {
      if (t.team === z.team || !this.targetable(t) || t.stealthT > 0) continue;
      const d = dist(z.x, z.y, t.x, t.y);
      if (d < bd && lineFree(z.x, z.y, t.x, t.y, 0.2) && !(b.active && segCircle(z.x, z.y, t.x, t.y, b.x, b.y, b.r))) { bd = d; best = t; }
    }
    if (!best) { z.next = 8; return; }
    z.next = z.rate;
    const owner = this.byId.get(z.owner);
    if (!owner) return;
    const time = bd / PROJ.cannon.speed * 0.7;
    z.ang = Math.atan2(best.y + best.vy * time - z.y, best.x + best.vx * time - z.x);
    const q = this.spawnProj(owner, 'cannon', z.ang, PROJ.cannon);
    q.x = z.x + Math.cos(z.ang) * 0.8; q.y = z.y + Math.sin(z.ang) * 0.8;
    this.ev({ e: 'shot', x: q.x, y: q.y, ang: z.ang });
  }

  // ------------------------------------------------------------------ the big ball

  pushBall(nx, ny, power, src) {
    const b = this.ball;
    if (!b.active || b.lockT > 0 || this.phase !== 'play') return;
    if (b.frozenT > 0) return;
    const l = len(nx, ny) || 1;
    if (src && src.gift === 'plough') power *= GIFTS.plough.push;
    const mass = b.r / BALL.r0;
    const dv = power * BALL.pushScale * this.pace() / mass;
    b.vx += nx / l * dv; b.vy += ny / l * dv;
    const sp = len(b.vx, b.vy);
    if (sp > BALL.maxSpeed) { b.vx *= BALL.maxSpeed / sp; b.vy *= BALL.maxSpeed / sp; }
    b.stuckHits++;
    if (src) { b.lastPusher = src.id; b.lastTeam = src.team; src.stats.push += power; }
  }

  // Pushes get stronger as the match goes on, so a game cannot stall: +12 % per minute,
  // and in overtime from double strength upwards.
  pace() {
    if (this.overtime) return 2 + (RULES.overtimeTicks - this.timeLeft) / (30 * S);
    return 1 + 0.12 * (this.matchTicks - this.timeLeft) / (60 * S);
  }

  // Caught in the big snowball: carried along and turned over until it slows down.
  rollUp(p) {
    const b = this.ball, sp = len(b.vx, b.vy) || 1;
    p.stuck = { t: BALL.rollTicks, phi: 1.2, dx: b.vx / sp, dy: b.vy / sp };
    p.dash = p.pull = null; p.cast = null; p.charging = false; p.stunT = 0; p.frozen = false;
    p.vx = p.vy = p.kx = p.ky = 0;
    this.reveal(p);
    this.ev({ e: 'rolled', id: p.id, by: b.lastPusher, x: b.x, y: b.y });
  }

  updateStuck() {
    const b = this.ball, sp = len(b.vx, b.vy);
    for (const p of this.players) {
      const s = p.stuck;
      if (!s) continue;
      if (sp > 0.5) { s.dx = b.vx / sp; s.dy = b.vy / sp; }
      s.phi += sp * DT / b.r;
      p.x = b.x; p.y = b.y;
      if (--s.t > 0 && sp > 2 && b.active) continue;
      // thrown out sideways, with a moment to find their feet
      p.stuck = null; p.crushCd = 100; p.invulnT = Math.max(p.invulnT, 40);
      const side = p.id % 2 ? 1 : -1, gap = b.r + p.hero.r + 0.15;
      let nx = -s.dy * side, ny = s.dx * side;
      if (!isFree(b.x + nx * gap, b.y + ny * gap, p.hero.r)) { nx = -nx; ny = -ny; }
      const f = nearestFree(b.x + nx * gap, b.y + ny * gap, p.hero.r);
      p.x = f.x; p.y = f.y;
      p.kx = nx * 8; p.ky = ny * 8;
      this.ev({ e: 'popout', id: p.id, x: p.x, y: p.y });
    }
  }

  updateBall() {
    this.updateStuck();
    const b = this.ball;
    if (!b.active) return;
    if (b.lockT > 0) { b.lockT--; return; }
    if (b.frozenT > 0) { b.frozenT--; b.vx = b.vy = 0; if (b.frozenT === 0) this.ev({ e: 'ballthaw', x: b.x, y: b.y, r: b.r }); return; }

    let sp = len(b.vx, b.vy);
    if (sp > 0) {
      const steps = Math.max(1, Math.ceil(sp * DT / 0.25));
      for (let s = 0; s < steps; s++) {
        b.x += b.vx * DT / steps; b.y += b.vy * DT / steps;
        this.collideBall(b);
      }
      const moved = sp * DT;
      b.r = Math.min(BALL.rMax, b.r + moved * BALL.growPerUnit);
      b.spin += moved / b.r;
      const ice = onIce(b.x, b.y);
      const size = (b.r - BALL.r0) / (BALL.rMax - BALL.r0);
      const fr = (ice ? BALL.frictionIce : BALL.frictionSnow) * (1 - 0.3 * size);
      const k = Math.exp(-fr * DT);
      b.vx *= k; b.vy *= k;
      sp *= k;
      if (sp < 0.12) { b.vx = b.vy = 0; sp = 0; }
    }

    // never rest against a wall: a slow drift back into the open keeps the ball playable
    if (sp < 1.2) {
      const h = repelStatic(b.x, b.y, b.r + 1.1);
      const hl = len(h.nx, h.ny);
      if (hl > 1e-4) { b.x += h.nx / hl * 1.6 * DT; b.y += h.ny / hl * 1.6 * DT; }
    }

    // failsafe: a ball that is being hit but has not really moved for a long time is reset
    if (this.phase === 'play') {
      if (dist2(b.x, b.y, b.ax, b.ay) > 9) { b.ax = b.x; b.ay = b.y; b.stuckT = 0; b.stuckHits = 0; b.wallT = 0; }
      else if (hitStatic(b.x, b.y, b.r + 0.35)) b.wallT++;
      if (++b.stuckT > BALL.stuckTicks && b.stuckHits > 12 && b.wallT > b.stuckT * 0.6) {
        this.ev({ e: 'ballstuck', x: b.x, y: b.y, r: b.r });
        this.resetBall();
        return;
      }
    }

    // players in the way
    for (const p of this.players) {
      if (!p.alive || p.leap || p.stuck) continue;
      const h = circleCircle(p.x, p.y, p.hero.r, b.x, b.y, b.r);
      if (!h) continue;
      const toward = b.vx * h.nx + b.vy * h.ny; // ball speed towards the player
      if (toward > BALL.crushSpeed && p.crushCd <= 0 && p.invulnT <= 0) {
        p.crushCd = BALL.crushCd;
        const src = this.byId.get(b.lastPusher);
        const dmg = BALL.crushBase + BALL.crushPerSpeed * toward;
        this.ev({ e: 'crush', id: p.id, x: p.x, y: p.y });
        // knocked aside, perpendicular to the roll
        const side = (h.nx * -b.vy + h.ny * b.vx) >= 0 ? 1 : -1;
        const bl = sp || 1;
        this.knock(p, h.nx * 0.5 + (-b.vy / bl) * side * 0.7, h.ny * 0.5 + (b.vx / bl) * side * 0.7, 6 + toward * 0.5);
        this.damage(p, dmg, src && src.team !== p.team ? src : null, 'crush');
        b.vx *= 0.9; b.vy *= 0.9;
        if (p.alive && toward > BALL.rollSpeed && p.shieldT <= 0) { this.rollUp(p); continue; }
      }
      p.x += h.nx * h.depth; p.y += h.ny * h.depth;
      resolveStatic(p.x, p.y, p.hero.r, _res);
      p.x = _res.x; p.y = _res.y;
    }

    // goals: the ball's centre has to cross the line inside the mouth
    if (this.phase === 'play' && Math.abs(b.x) > HALF_W + 0.4 && Math.abs(b.y) < GOAL_HALF + 0.5) {
      this.goal(b.x < 0 ? 1 : 0);
    }
  }

  collideBall(b) {
    for (let iter = 0; iter < 3; iter++) {
      let h = hitStatic(b.x, b.y, b.r);
      let wall = null;
      if (!h) {
        for (const z of this.zones) {
          if (z.kind !== 'wall' || z.hp <= 0) continue;
          h = circleBox(b.x, b.y, b.r, z);
          if (h) { wall = z; break; }
        }
      }
      if (!h) return;
      b.x += h.nx * h.depth; b.y += h.ny * h.depth;
      const vn = b.vx * h.nx + b.vy * h.ny;
      if (vn < 0) {
        if (wall && -vn > 6.5) { wall.hp = 0; b.x -= h.nx * h.depth; b.y -= h.ny * h.depth; b.vx *= 0.6; b.vy *= 0.6; this.ev({ e: 'smash', x: wall.x, y: wall.y }); continue; }
        b.vx -= (1 + BALL.restitution) * vn * h.nx;
        b.vy -= (1 + BALL.restitution) * vn * h.ny;
        if (-vn > 1.5) this.ev({ e: 'ballbounce', x: b.x - h.nx * b.r, y: b.y - h.ny * b.r, p: -vn });
      }
    }
  }

  goal(team) {
    const b = this.ball;
    this.score[team]++;
    let scorer = this.byId.get(b.lastPusher);
    if (scorer && scorer.team !== team) scorer = null;
    if (scorer) scorer.stats.goals++;
    b.active = false;
    this.lastGoalTeam = team;
    this.ev({ e: 'goal', team, by: scorer ? scorer.id : 0, x: b.x, y: b.y, r: b.r, score: [this.score[0], this.score[1]] });
    if (this.score[team] >= this.goalsToWin || this.overtime) { this.finish(team); return; }
    this.phase = 'goal';
    this.phaseT = RULES.goalPauseTicks;
  }

  // ------------------------------------------------------------------ pickups

  updateGift() {
    const g = this.gift;
    if (g.t > 0) {
      if (this.phase !== 'play') return;
      if (--g.t === 0) { g.kind = GIFT_IDS[(this.rng() * GIFT_IDS.length) | 0]; this.ev({ e: 'giftspawn', x: g.x, y: g.y }); }
      return;
    }
    for (const p of this.players) {
      if (!p.alive || p.leap || p.stuck || dist2(p.x, p.y, g.x, g.y) > (p.hero.r + 0.8) ** 2) continue;
      const def = GIFTS[g.kind];
      p.gift = g.kind; p.giftT = def.time;
      if (def.shield) { p.shieldHp = def.shield; p.shieldT = def.time; p.shieldBy = 0; p.slowT = 0; p.rootT = 0; }
      this.ev({ e: 'gift', id: p.id, kind: g.kind, x: g.x, y: g.y });
      g.i = 1 - g.i; g.x = MAP.gifts[g.i].x; g.y = MAP.gifts[g.i].y; g.t = RULES.giftEvery; g.kind = null;
      return;
    }
  }

  updatePickups() {
    this.updateGift();
    for (const k of this.pickups) {
      if (k.t > 0) { if (--k.t === 0) this.ev({ e: 'pickupspawn', x: k.x, y: k.y }); continue; }
      for (const p of this.players) {
        if (!p.alive || p.leap || p.stuck || p.hp >= p.hero.hp - 1) continue;
        if (dist2(p.x, p.y, k.x, k.y) > (p.hero.r + 0.75) ** 2) continue;
        const done = this.heal(p, RULES.pickupHeal, null);
        k.t = RULES.pickupRespawn;
        this.ev({ e: 'cocoa', id: p.id, a: done, x: k.x, y: k.y });
        break;
      }
    }
  }
}
