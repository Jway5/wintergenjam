// A running match on this machine: the world, the bots, and the glue that feeds events to
// graphics, sound and HUD. Used for single player, for the multiplayer host and for the
// demo match behind the menu.

import { World, DT } from './sim/world.js';
import { HERO_IDS, HEROES } from './sim/heroes.js';
import { Bot } from './ai/bot.js';
import { applyEvent } from './r3/events.js';
import { sfx, setIntensity, setScene } from './audio.js';
import { hear } from './soundscape.js';

export const SKIES = ['day', 'dusk', 'night'];
export function pickSky(want) { return SKIES.includes(want) ? want : SKIES[(Math.random() * SKIES.length) | 0]; }

export const BOT_NAMES = ['Frostbite', 'Mittens', 'Slushy', 'Icicle', 'Blizz', 'Sleet', 'Flurry', 'Cocoa', 'Mogul', 'Yule', 'Toboggan', 'Nippy', 'Drift', 'Powder', 'Shiver', 'Glacier', 'Tinsel', 'Pom-Pom'];

// roster: [{name, team, hero, bot, level, id?, local?}]
export class Match {
  constructor({ roster, seed, renderer, hud, input, onEnd, demo = false, onEvents = null, goalsToWin, matchTicks, sky }) {
    this.R = renderer; this.hud = hud; this.input = input; this.onEnd = onEnd; this.demo = demo; this.onEvents = onEvents;
    this.world = new World({ seed: seed ?? ((Math.random() * 1e9) | 0), goalsToWin, matchTicks });
    this.bots = [];
    this.meId = 0;
    this.remoteInputs = new Map();
    for (const r of roster) {
      const p = this.world.addPlayer({ id: r.id, name: r.name, team: r.team, hero: r.hero, bot: !!r.bot });
      if (r.bot) this.bots.push(new Bot(this.world, p, r.level ?? 1));
      if (r.local) this.meId = p.id;
      r.id = p.id;
    }
    if (input && !demo) input.me = this.world.byId.get(this.meId) || null;
    this.acc = 0;
    this.ended = false;
    this.endT = 0;
    this.sky = sky || 'day';
    this.slowmo = 0;
    renderer.reset(this.sky);
    if (hud) hud.begin(this.world, this.meId);
  }

  emote(k) { this.world.emote(this.meId, k); }

  setRemoteInput(id, inp) { this.remoteInputs.set(id, inp); }

  // Advance by real time; returns the interpolation factor for rendering.
  update(dt) {
    const w = this.world;
    dt = Math.min(dt, 0.1);
    // a short slow motion when a goal falls (not in multiplayer, where the host keeps real time)
    if (this.slowmo > 0) { this.slowmo -= dt; dt *= 0.28; }
    this.acc += dt;
    let steps = 0;
    while (this.acc >= DT && steps < 5) {
      this.acc -= DT; steps++;
      for (const p of w.players) { p._px = p.x; p._py = p.y; }
      for (const q of w.projectiles) { q._px = q.x; q._py = q.y; }
      w.ball._px = w.ball.x; w.ball._py = w.ball.y;
      if (this.meId && this.input) w.setInput(this.meId, this.input.sample());
      for (const [id, inp] of this.remoteInputs) w.setInput(id, inp);
      for (const b of this.bots) b.update();
      w.step();
      if (w.events.length) {
        if (this.onEvents) this.onEvents(w.events, w);
        for (const e of w.events) this.handle(e);
        w.events.length = 0;
      }
      if (this.onTick) this.onTick(w);
    }
    if (steps === 5) this.acc = 0;
    if (w.phase === 'over' && !this.ended) { this.endT += dt; if (this.endT > 3.2) { this.ended = true; if (this.onEnd) this.onEnd(w); } }
    return this.acc / DT;
  }

  handle(e) {
    if (e.e === 'goal' && !this.onEvents && !this.demo) this.slowmo = 0.95;
    presentEvent(e, this.world, this.R, this.hud, this.meId, this.demo);
  }

  frame(dt) {
    const alpha = this.update(dt);
    const mouse = this.input && !this.demo ? this.input.aim(this.R.cam) : null;
    this.R.draw(this.world, this.meId, alpha, dt, mouse);
    if (this.hud) this.hud.update(this.world, this.meId, dt);
  }
}

// Graphics, sound and HUD reactions to one simulation event. Shared by local matches and
// network clients.
export function presentEvent(e, w, R, hud, meId, quiet) {
  applyEvent(R, w, e, meId);
  if (hud) hud.event(e, w, meId);
  if (quiet) return;
  const cam = R.cam;
  const { gain: g, pan: p } = hear(cam, e.x, e.y);
  if (g <= 0 && e.e !== 'giftspawn' && e.e !== 'goal' && e.e !== 'over' && e.e !== 'kill' && e.e !== 'go' && e.e !== 'overtime') return;
  const me = w.byId.get(meId);
  if (e.e === 'dmg' && e.src === meId && e.id !== meId) { R.hitMark = 1; R.hitBig = e.a >= 20; sfx.mark(e.a >= 20); }
  switch (e.e) {
    case 'emote': sfx.ui(); break;
    case 'fire': {
      const by = w.byId.get(e.id), mine = e.id === meId ? 1 : 0.7;
      if (e.ab === 'basic') sfx.throw(p, g * mine, by ? by.throwC : 0);
      else sfx.cast(e.a, p, g * (e.id === meId ? 1 : 0.85));   // wall, slam, cannon, howl, dive and bubble have events of their own
      break;
    }
    case 'hit': { const big = (e.c || 0) > 0.5 || e.k === 'icicle' || e.k === 'boulder'; if (e.id === meId) sfx.hurt(big); else sfx.hit(p, g, big, e.k); break; }
    case 'puff': sfx.puff(p, g * 0.6); break;
    case 'freeze': sfx.freeze(p, g); break;
    case 'thaw': sfx.thaw(p, g); break;
    case 'ballhit': sfx.ball(p, g, e.p || 1); break;
    case 'ballbounce': sfx.bounce(p, g * Math.min(1, e.p / 5)); break;
    case 'crush': sfx.crush(p, g); break;
    case 'slam': sfx.slam(p, g); break;
    case 'rolled': sfx.rolled(p, g); break;
    case 'popout': sfx.popout(p, g); break;
    case 'boom': sfx.boom(p, g); break;
    case 'land': sfx.land(p, g); break;
    case 'wall': sfx.wall(p, g); break;
    case 'bounce': sfx.ricochet(p, g); break;
    case 'bonk': sfx.land(p, g * 0.8); break;
    case 'hooked': case 'hookball': sfx.hooked(p, g); break;
    case 'ballthaw': sfx.thaw(p, g); break;
    case 'soak': sfx.reflect(p, g * 0.5); break;
    case 'emerge': sfx.puff(p, g); break;
    case 'zoneend': if (e.broken) sfx.smash(p, g * 0.8); break;
    case 'reflect': sfx.reflect(p, g); break;
    case 'howl': sfx.howl(p, g); break;
    case 'build': sfx.build(p, g); break;
    case 'shot': sfx.shot(p, g * 0.8); break;
    case 'dive': sfx.dive(p, g * (me && e.id !== meId && w.byId.get(e.id) && w.byId.get(e.id).team !== me.team ? 0.4 : 1)); break;
    case 'bubble': sfx.bubble(p, g); break;
    case 'unshield': if (e.broken) sfx.pop(p, g); break;
    case 'splash': sfx.splash(p, g); break;
    case 'drift': sfx.drift(p, g); break;
    case 'root': sfx.squelch(p, g); break;
    case 'heal': if (e.a > 0.5) sfx.heal(p, g); break;
    case 'cocoa': if (e.id === meId) sfx.cocoa(); break;
    case 'gift': sfx.gift(p, e.id === meId ? 1 : g * 0.6); break;
    case 'giftspawn': sfx.jingle(p, Math.max(0.25, g)); break;
    case 'ballfreeze': sfx.freeze(p, g * 1.2); break;
    case 'smash': sfx.smash(p, g); break;
    case 'kill': if (e.id === meId) sfx.death(); else if (e.by === meId) sfx.kill(true); else sfx.kill(false, p, Math.max(0.3, g)); break;
    case 'respawn': if (e.id === meId) sfx.respawn(); break;
    case 'goal': sfx.goal(me ? me.team === e.team : true); setIntensity(1); break;
    case 'go': sfx.go(); break;
    case 'overtime': sfx.horn(); setIntensity(1); break;
    case 'over': setScene(!me || me.team === e.team ? 'win' : 'lose'); break;
  }
}

// Fill a team up with bots. `taken` lists heroes already picked on that team.
export function botRoster(teamSize, level, picks) {
  // picks: [{name, team, hero, local?}] human choices
  const roster = picks.map((p) => ({ ...p }));
  const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
  for (const team of [0, 1]) {
    const used = new Set(roster.filter((r) => r.team === team).map((r) => r.hero));
    let n = roster.filter((r) => r.team === team).length;
    const pool = HERO_IDS.filter((h) => !used.has(h)).sort(() => Math.random() - 0.5);
    while (n < teamSize) {
      const hero = pool.length ? pool.pop() : HERO_IDS[(Math.random() * HERO_IDS.length) | 0];
      roster.push({ name: names.pop() || HEROES[hero].name, team, hero, bot: true, level });
      n++;
    }
  }
  return roster;
}
