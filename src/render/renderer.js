// Draws one frame of a world (or a world-like object rebuilt from network snapshots).

import { Camera, YS, ZS, TEAM, mix, rgba, ellipse } from './view.js';
import { buildGround, Decals, buildProps, Sprites, drawProp, drawGround, drawLanternLight, drawBox3D } from './mapart.js';
import { drawHero, drawSnowman, star, flake } from './puppet.js';
import { Fx, Snowfall } from './fx.js';
import { Lighting } from './sky.js';
import { HALF_W, HALF_H, GOAL_DEPTH, MAP } from '../sim/map.js';
import { BASIC, PROJ } from '../sim/heroes.js';
import { lerp, clamp, len } from '../sim/geom.js';

const TPS = 60;
export const GIFT_COLOR = { mitts: '#ffd95e', skates: '#5ec8ff', plough: '#ff7a3d', globe: '#b9ffe9' };

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.cam = new Camera();
    this.fx = new Fx();
    this.snow = new Snowfall();
    this.ground = buildGround();
    this.decals = new Decals();
    this.props = buildProps();
    this.sprites = new Sprites();
    this.anim = new Map();
    this.time = 0;
    this.debug = false;
    this.ballTrack = null;
    this.items = [];
    this.light = new Lighting();
    this.cheer = [0, 0];
    this.hitMark = 0; this.hitBig = false;
    this.emotes = new Map();   // player id -> {k, t}
    this.quality = 1; this.slowFrames = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(320, Math.round(this.cv.clientWidth * dpr)), h = Math.max(240, Math.round(this.cv.clientHeight * dpr));
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    this.cam.resize(w, h);
    this.dpr = dpr;
  }

  // Lower the resolution step by step when the machine cannot keep up.
  adapt(dt) {
    this.slowFrames = Math.max(0, this.slowFrames + (dt > 0.024 ? 1 : -0.6));
    if (this.slowFrames > 75 && this.quality > 0.5) { this.quality = Math.max(0.5, this.quality - 0.17); this.slowFrames = 0; this.resize(); }
  }

  reset(sky) {
    this.emotes.clear(); if (sky) this.light.set(sky); this.cheer[0] = this.cheer[1] = 0; this.fx.clear(); this.decals.clear(); this.anim.clear(); this.ballTrack = null; this.cam.x = 0; this.cam.y = 0; }

  // interpolated render position
  ip(o, alpha) {
    if (o._pred) { o._rx = o._pred.x; o._ry = o._pred.y; return; } // predicted by the network client
    if (o._px === undefined || Math.abs(o.x - o._px) > 3 || Math.abs(o.y - o._py) > 3) { o._rx = o.x; o._ry = o.y; }
    else { o._rx = o._px + (o.x - o._px) * alpha; o._ry = o._py + (o.y - o._py) * alpha; }
  }

  draw(world, meId, alpha, dt, mouse) {
    const ctx = this.ctx, cam = this.cam, fx = this.fx;
    this.time += dt;
    const time = this.time;
    const me = world.byId.get(meId);

    for (const p of world.players) this.ip(p, alpha);
    for (const q of world.projectiles) this.ip(q, alpha);
    const ball = world.ball;
    this.ip(ball, alpha);

    // ---- camera
    let tx = 0, ty = 0;
    if (world.phase === 'over') { tx = ball._rx; ty = ball._ry; }
    else if (me && me.alive) {
      tx = me._rx; ty = me._ry;
      if (mouse) { tx += (mouse.wx - me._rx) * 0.14; ty += (mouse.wy - me._ry) * 0.14; }
    } else if (me && me.respawnT > 90 && ball.active) { tx = ball._rx; ty = ball._ry; }   // knocked out: watch the ball
    else if (me) { tx = me.spawn ? me.spawn.x : me._rx; ty = me.spawn ? me.spawn.y : me._ry; }  // about to respawn
    else if (ball.active) { tx = ball._rx * 0.8; ty = ball._ry * 0.6; }
    const viewW = cam.w / cam.scale, viewH = cam.h / (cam.scale * YS);
    const maxX = Math.max(0, HALF_W + GOAL_DEPTH + 2.5 - viewW / 2), maxY = Math.max(0, HALF_H + 2.6 - viewH / 2);
    tx = clamp(tx, -maxX, maxX); ty = clamp(ty + 0.9, -maxY - 3, maxY + 2.6);
    const k = 1 - Math.exp(-7 * dt);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
    cam.update(dt, time);

    fx.update(dt);
    this.decals.update(dt);
    this.animate(world, dt);

    // ---- ground
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#7f9fc2'; ctx.fillRect(0, 0, cam.w, cam.h);
    drawGround(ctx, cam, this.ground, this.decals);
    drawLanternLight(ctx, cam, time);
    this.light.reflection(ctx, cam, time);
    this.drawGroundMarks(world, me, time, mouse);
    fx.drawRings(ctx, cam);

    // ---- depth-sorted things
    const items = this.items;
    items.length = 0;
    const x0 = cam.worldX(-200), x1 = cam.worldX(cam.w + 200), y0 = cam.worldY(-80), y1 = cam.worldY(cam.h + 420);
    for (const pr of this.props) { if (pr.x < x0 || pr.x > x1 || pr.y < y0 || pr.y > y1) continue; items.push({ y: pr.sortY, t: 0, o: pr }); }
    for (const p of world.players) if (!p.stuck) items.push({ y: p._ry, t: 1, o: p });
    for (const q of world.projectiles) items.push({ y: q._ry, t: 2, o: q });
    if (ball.active) items.push({ y: ball._ry, t: 3, o: ball });
    for (const z of world.zones) items.push({ y: z.y, t: 4, o: z });
    for (const pk of world.pickups) items.push({ y: pk.y, t: 5, o: pk });
    if (world.gift) items.push({ y: world.gift.y, t: 6, o: world.gift });
    for (const t of [0, 1]) this.cheer[t] = Math.max(0, this.cheer[t] - dt * 0.22);
    items.sort((a, b) => a.y - b.y);
    // trees in front of somebody turn see-through
    for (const it of items) {
      const pr = it.o;
      if (it.t !== 0 || pr.kind !== 'tree') continue;
      const hides = (o, r) => Math.abs(o._rx - pr.x) < 1.35 * pr.s + r * 0.6 && o._ry < pr.y + 0.2 && o._ry > pr.y - 6.6 * pr.s;
      let cover = ball.active && hides(ball, ball.r);
      if (!cover) for (const p of world.players) if (p.alive && !p._hidden && hides(p, p.hero.r)) { cover = true; break; }
      pr.fade = (pr.fade ?? 1) + ((cover ? 0.38 : 1) - (pr.fade ?? 1)) * Math.min(1, dt * 9);
    }
    for (const it of items) {
      switch (it.t) {
        case 0: drawProp(ctx, cam, this.sprites, it.o, time, this.cheer); break;
        case 1: this.drawPlayer(world, it.o, me, time); break;
        case 2: this.drawProj(world, it.o, time); break;
        case 3: this.drawBall(world, it.o, time); break;
        case 4: this.drawZone(it.o, time); break;
        case 5: this.drawPickup(it.o, time); break;
        case 6: this.drawGift(it.o, time); break;
      }
    }

    fx.drawParts(ctx, cam);
    this.light.draw(ctx, cam, world, me, time);
    this.light.bulbs(ctx, cam, time);
    this.drawBars(world, me);
    fx.drawTexts(ctx, cam);
    if (this.debug) this.drawDebug(world);

    // ---- atmosphere
    this.snow.draw(ctx, cam, time, cam.x, cam.y);
    const vg = ctx.createRadialGradient(cam.w / 2, cam.h / 2, cam.h * 0.45, cam.w / 2, cam.h / 2, cam.h * 0.95);
    vg.addColorStop(0, 'rgba(20,40,90,0)'); vg.addColorStop(1, 'rgba(14,28,70,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, cam.w, cam.h);
    if (me && me.alive && me.hp < me.hero.hp * 0.3) {
      const a = 0.3 + 0.14 * Math.sin(time * 6), g = ctx.createRadialGradient(cam.w / 2, cam.h / 2, cam.h * 0.42, cam.w / 2, cam.h / 2, cam.h * 0.98);
      g.addColorStop(0, 'rgba(225,50,60,0)'); g.addColorStop(1, 'rgba(225,50,60,' + a.toFixed(3) + ')');
      ctx.fillStyle = g; ctx.fillRect(0, 0, cam.w, cam.h);
    }
    if (me && me.alive && me.frozen) { ctx.fillStyle = 'rgba(150,210,255,0.18)'; ctx.fillRect(0, 0, cam.w, cam.h); }
    if (me && !me.alive) { ctx.fillStyle = 'rgba(20,35,70,0.16)'; ctx.fillRect(0, 0, cam.w, cam.h); }
    this.drawEmotes(world, dt);
    this.drawReticle(me, mouse);
    this.hitMark = Math.max(0, this.hitMark - dt * 5);
  }

  drawEmotes(world, dt) {
    const ctx = this.ctx, cam = this.cam, u = cam.scale;
    for (const [id, e] of this.emotes) {
      const p = world.byId.get(id);
      e.t -= dt;
      if (e.t <= 0 || !p || p._hidden) { this.emotes.delete(id); continue; }
      const pop = Math.min(1, (2.2 - e.t) * 7), out = Math.min(1, e.t * 4), s = u * 0.62 * pop * out;
      const x = cam.X(p._rx) + u * 0.75, y = cam.Y(p._ry) - u * p.hero.r * 2 * 1.75 - u * 0.25 + Math.sin(e.t * 9) * u * 0.04;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1d2a44'; ctx.lineWidth = Math.max(2, u * 0.05); ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x - s * 0.55, y + s * 0.6); ctx.lineTo(x - s * 1.05, y + s * 1.25); ctx.lineTo(x - s * 0.1, y + s * 0.88); ctx.closePath(); ctx.fill(); ctx.stroke();
      ellipse(ctx, x, y, s, s * 0.92); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - s * 0.5, y + s * 0.55); ctx.lineTo(x - s * 0.82, y + s * 0.98); ctx.lineTo(x - s * 0.12, y + s * 0.8); ctx.closePath(); ctx.fill();
      drawEmote(ctx, e.k, x, y, s * 0.72);
    }
  }

  // walk cycles, footprints, ball track
  animate(world, dt) {
    for (const p of world.players) {
      let a = this.anim.get(p.id);
      if (!a) { a = { walk: 0, step: 0, lx: p.x, ly: p.y }; this.anim.set(p.id, a); }
      const sp = len(p.vx, p.vy);
      if (p.alive && sp > 0.6 && !p.leap && !p.frozen) {
        a.walk += sp * dt * 3.3;
        const st = Math.floor(a.walk / Math.PI);
        if (st !== a.step) {
          a.step = st;
          const ang = Math.atan2(p.vy, p.vx), side = st % 2 ? 1 : -1;
          this.decals.foot(p._rx - Math.sin(ang) * 0.18 * side, p._ry + Math.cos(ang) * 0.18 * side, ang, p.hero.r);
        }
      }
      if (p.dash && p.alive) { this.decals.track(a.lx, a.ly, p._rx, p._ry, p.hero.r * 0.9); if (Math.random() < 0.6) this.fx.spray(p._rx, p._ry, 0.1, Math.atan2(-p.dash.dy, -p.dash.dx), 1.2, 1, 4, 0.16); }
      a.lx = p._rx; a.ly = p._ry;
    }
    const b = world.ball;
    if (b.active) {
      if (!this.ballTrack) this.ballTrack = { x: b._rx, y: b._ry };
      const t = this.ballTrack;
      const d = len(b._rx - t.x, b._ry - t.y);
      if (d > 4) { t.x = b._rx; t.y = b._ry; }
      else if (d > 0.25) {
        this.decals.track(t.x, t.y, b._rx, b._ry, b.r);
        const sp = len(b.vx, b.vy);
        if (sp > 2.5) this.fx.spray(b._rx - b.vx / sp * b.r * 0.6, b._ry - b.vy / sp * b.r * 0.6, 0.1, Math.atan2(-b.vy, -b.vx), 2.2, 1 + (sp > 6 ? 1 : 0), sp * 0.5, 0.2);
        t.x = b._rx; t.y = b._ry;
      }
    } else this.ballTrack = null;
  }

  // ------------------------------------------------------------------ ground marks

  drawGroundMarks(world, me, time, mouse) {
    const ctx = this.ctx, cam = this.cam;
    // heal zones
    for (const z of world.zones) {
      if (z.kind !== 'fire') continue;
      const x = cam.X(z.x), y = cam.Y(z.y), r = z.r * cam.scale;
      const fade = Math.min(1, z.life / 30);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,190,90,${0.4 * fade})`); g.addColorStop(0.7, `rgba(255,170,80,${0.16 * fade})`); g.addColorStop(1, 'rgba(255,170,80,0)');
      ctx.save(); ctx.translate(x, y); ctx.scale(1, YS); ctx.translate(-x, -y);
      ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.restore();
      ctx.strokeStyle = rgba(TEAM[z.team].main, 0.75 * fade); ctx.lineWidth = Math.max(2, cam.scale * 0.06);
      ctx.setLineDash([cam.scale * 0.35, cam.scale * 0.25]); ctx.lineDashOffset = -time * cam.scale * 0.6;
      ellipse(ctx, x, y, r, r * YS); ctx.stroke(); ctx.setLineDash([]);
    }
    // deep snow
    for (const z of world.zones) {
      if (z.kind !== 'drift') continue;
      const x = cam.X(z.x), y = cam.Y(z.y), grow = Math.min(1, (z.maxLife - z.life + 3) / 12), fade = Math.min(1, z.life / 30);
      const r = z.r * cam.scale * grow;
      ctx.globalAlpha = fade;
      const g = ctx.createRadialGradient(x, y, r * 0.2, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.75, '#dfeaf8'); g.addColorStop(1, rgba(TEAM[z.team].light, 0.7));
      ctx.fillStyle = g; ctx.strokeStyle = rgba(TEAM[z.team].main, 0.8); ctx.lineWidth = Math.max(1.5, cam.scale * 0.05);
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) { const t = i / 40 * Math.PI * 2, k = 1 + Math.sin(t * 5 + z.id) * 0.05 + Math.sin(t * 9 + z.id * 2) * 0.03; const X = x + Math.cos(t) * r * k, Y = y + Math.sin(t) * r * k * YS; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
      ctx.closePath(); ctx.fill(); ctx.stroke();
      for (let i = 0; i < 7; i++) { // humps
        const t = i * 2.4 + z.id, d = r * (0.2 + (i % 3) * 0.25), X = x + Math.cos(t) * d, Y = y + Math.sin(t) * d * YS;
        ctx.fillStyle = 'rgba(140,175,220,0.35)'; ellipse(ctx, X + r * 0.03, Y + r * 0.04, r * 0.2, r * 0.1); ctx.fill();
        ctx.fillStyle = '#ffffff'; ellipse(ctx, X, Y, r * 0.19, r * 0.1); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // pickups: pad
    for (const pk of world.pickups) {
      const x = cam.X(pk.x), y = cam.Y(pk.y), r = cam.scale * 1.0;
      ctx.fillStyle = 'rgba(190,120,70,0.14)'; ellipse(ctx, x, y, r, r * YS); ctx.fill();
      ctx.strokeStyle = 'rgba(160,100,60,0.5)'; ctx.lineWidth = Math.max(1.5, cam.scale * 0.04);
      ellipse(ctx, x, y, r, r * YS); ctx.stroke();
      if (pk.t > 0) {
        const f = 1 - pk.t / (28 * TPS);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(2, cam.scale * 0.07);
        ctx.beginPath(); ctx.ellipse(x, y, r, r * YS, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(f, 0, 1)); ctx.stroke();
      }
    }
    // the present's landing spot
    if (world.gift) {
      const g = world.gift, x = cam.X(g.x), y = cam.Y(g.y), r = cam.scale * 1.15, soon = g.t > 0 && g.t < 5 * TPS;
      ctx.strokeStyle = g.t <= 0 || soon ? 'rgba(230,60,80,0.75)' : 'rgba(150,170,205,0.5)'; ctx.lineWidth = Math.max(2, cam.scale * 0.06);
      ctx.setLineDash([cam.scale * 0.3, cam.scale * 0.2]); ctx.lineDashOffset = -time * cam.scale * 0.4;
      ellipse(ctx, x, y, r, r * YS); ctx.stroke(); ctx.setLineDash([]);
      if (soon) { const k = 1 - g.t / (5 * TPS); ctx.fillStyle = 'rgba(30,55,105,' + (0.3 * k).toFixed(3) + ')'; ellipse(ctx, x, y, r * 0.7 * k, r * 0.7 * k * YS); ctx.fill(); }
    }
    // telegraphs
    for (const p of world.players) {
      if (!p.alive || (p.stealthT > 0 && me && p.team !== me.team)) continue;
      const tc = TEAM[p.team];
      if (p.gift) {
        const x = cam.X(p._rx), y = cam.Y(p._ry), r = cam.scale * (0.95 + Math.sin(time * 6) * 0.05);
        const col = GIFT_COLOR[p.gift];
        ctx.fillStyle = rgba(col, 0.25); ellipse(ctx, x, y, r, r * YS); ctx.fill();
        ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = Math.max(2, cam.scale * 0.06);
        ctx.setLineDash([cam.scale * 0.5, cam.scale * 0.25]); ctx.lineDashOffset = -time * cam.scale * 2.2; ellipse(ctx, x, y, r, r * YS); ctx.stroke(); ctx.setLineDash([]);
        if (Math.random() < 0.18) this.fx.add('spark', p._rx + (Math.random() - 0.5), p._ry + (Math.random() - 0.5) * 0.6, 0.2, 0, 0, 1.8, 0.5, 0.08, col, 0);
      }
      if (p.cast && p.cast.T > 0) {
        const u = 1 - p.cast.t / p.cast.T;
        const x = cam.X(p._rx), y = cam.Y(p._ry);
        if (p.cast.id === 'slam') {
          const r = p.hero.extra.radius * cam.scale;
          ctx.fillStyle = rgba(tc.main, 0.14); ellipse(ctx, x, y, r, r * YS); ctx.fill();
          ctx.fillStyle = rgba(tc.main, 0.3); ellipse(ctx, x, y, r * u, r * u * YS); ctx.fill();
          ctx.strokeStyle = rgba(tc.main, 0.9); ctx.lineWidth = Math.max(2, cam.scale * 0.07); ellipse(ctx, x, y, r, r * YS); ctx.stroke();
        } else if (p.cast.id === 'icicle' || p.cast.id === 'boulder' || p.cast.id === 'hook' || p.cast.id === 'freeze' || p.cast.id === 'sap') {
          const d = PROJ[p.hero.special.proj], rng = Math.min(d.range, 16) * cam.scale;
          const fxv = Math.cos(p.face), fyv = Math.sin(p.face) * YS;
          ctx.strokeStyle = rgba(tc.main, 0.2 + 0.4 * u); ctx.lineWidth = Math.max(2, d.r * 2 * cam.scale * (p.cast.id === 'icicle' ? 0.6 : 0.9)); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(x + fxv * cam.scale * 0.6, y + fyv * cam.scale * 0.6); ctx.lineTo(x + fxv * rng, y + fyv * rng); ctx.stroke();
        } else if (p.cast.id === 'gale') {
          const def = p.hero.extra, r = def.range * cam.scale;
          ctx.fillStyle = rgba(tc.main, 0.12 + 0.2 * u);
          ctx.save(); ctx.translate(x, y); ctx.scale(1, YS);
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, p.face - def.half, p.face + def.half); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
      }
      if (p.leap) {
        const x = cam.X(p.leap.x1), y = cam.Y(p.leap.y1), r = p.hero.extra.radius * cam.scale;
        ctx.strokeStyle = rgba(tc.main, 0.9); ctx.lineWidth = Math.max(2, cam.scale * 0.06);
        ctx.fillStyle = rgba(tc.main, 0.16); ellipse(ctx, x, y, r, r * YS); ctx.fill(); ctx.stroke();
      }
    }
    for (const q of world.projectiles) {
      if (!q.lob) continue;
      const d = PROJ[q.kind], tc = TEAM[q.team];
      const x = cam.X(q.lob.x1), y = cam.Y(q.lob.y1), r = d.aoe * cam.scale, u = q.lob.t / q.lob.T;
      ctx.fillStyle = rgba(tc.main, 0.13); ellipse(ctx, x, y, r, r * YS); ctx.fill();
      ctx.fillStyle = rgba(tc.main, 0.28); ellipse(ctx, x, y, r * u, r * u * YS); ctx.fill();
      ctx.strokeStyle = rgba(tc.main, 0.95); ctx.lineWidth = Math.max(2, cam.scale * 0.07);
      ctx.setLineDash([cam.scale * 0.4, cam.scale * 0.2]); ctx.lineDashOffset = time * cam.scale;
      ellipse(ctx, x, y, r, r * YS); ctx.stroke(); ctx.setLineDash([]);
    }
    // my own aim line while packing a snowball
    if (me && me.alive && me.charging && mouse) {
      const c = clamp(me.charge / BASIC.chargeMax, 0, 1);
      const range = lerp(BASIC.range[0], BASIC.range[1], c), rad = lerp(BASIC.r[0], BASIC.r[1], c);
      const ang = Math.atan2(mouse.wy - me._ry, mouse.wx - me._rx);
      const x = cam.X(me._rx), y = cam.Y(me._ry, 0.8);
      const ex = cam.X(me._rx + Math.cos(ang) * range), ey = cam.Y(me._ry + Math.sin(ang) * range, 0.8);
      const full = c >= 1;
      ctx.strokeStyle = full ? `rgba(255,225,120,${0.5 + Math.sin(time * 18) * 0.15})` : `rgba(255,255,255,${0.22 + c * 0.25})`;
      ctx.lineWidth = rad * 2 * cam.scale * 0.8; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * cam.scale * 0.7, y + Math.sin(ang) * cam.scale * 0.7 * YS); ctx.lineTo(ex, ey); ctx.stroke();
    }
    // goal light: flashing goal floor during the celebration
    if (world.phase === 'goal' || world.phase === 'over') {
      const t = world.lastGoalTeam;
      if (t === 0 || t === 1) {
        const sx = t === 0 ? 1 : -1; // scoring team t scores in the other side's goal
        ctx.fillStyle = rgba(TEAM[t].main, 0.25 + 0.2 * Math.sin(time * 14));
        const xa = cam.X(sx * HALF_W), xb = cam.X(sx * (HALF_W + GOAL_DEPTH));
        ctx.fillRect(Math.min(xa, xb), cam.Y(-4.6), Math.abs(xb - xa), cam.Y(4.6) - cam.Y(-4.6));
      }
    }
  }

  // ------------------------------------------------------------------ players

  drawPlayer(world, p, me, time) {
    const cam = this.cam, ctx = this.ctx;
    const an = this.anim.get(p.id) || { walk: 0 };
    if (!p.alive) {
      const sec = p.respawnT / TPS;
      drawSnowman(ctx, cam, p, p._rx, p._ry, time, me && p.id === me.id ? 0 : sec);
      return;
    }
    const tick = world.tick;
    // a hidden hero: own team sees a ghost, the other team only a faint trail in the snow
    const hidden = p.stealthT > 0;
    p._hidden = hidden && me && me.team !== p.team;
    if (hidden && Math.random() < 0.35) this.fx.add('puff', p._rx + (Math.random() - 0.5) * 0.5, p._ry + (Math.random() - 0.5) * 0.3, 0.05, 0, 0, 0.5, 0.35, 0.1, '#ffffff', 1);
    if (p._hidden) return;
    const a = {
      x: p._rx, y: p._ry, z: p.z || 0, face: p.face, speed: len(p.vx, p.vy), walk: an.walk,
      me: !!me && p.id === me.id,
      flash: Math.max(0, 1 - (tick - p.hitTick) / 7),
      hitAge: tick - p.hitTick,
      throwAge: tick - p.lastThrow,
      frozen: p.frozen, slide: !!p.dash,
      charging: p.charging, charge: clamp(p.charge / BASIC.chargeMax, 0, 1),
      windup: p.cast && p.cast.T > 0 ? 1 - p.cast.t / p.cast.T : -1,
      castBall: p.cast ? (p.cast.ab !== 'extra') : false,
      both: p.cast ? (p.cast.id === 'slam' || p.cast.id === 'gale' || p.cast.id === 'wall' || p.cast.id === 'campfire') : false,
      reflect: p.reflectT > 0, invuln: p.invulnT > 0, haste: p.hasteT > 0, slow: p.slowT > 0,
      shield: p.shieldT > 0, rooted: p.rootT > 0,
      alpha: hidden ? 0.42 : p.invulnT > 0 ? 0.75 : 1,
    };
    const top = drawHero(ctx, cam, p, a, time);
    p._top = top;
  }

  drawBars(world, me) {
    const ctx = this.ctx, cam = this.cam;
    ctx.textAlign = 'center';
    for (const p of world.players) {
      if (!p.alive || p._hidden || p.stuck) continue;
      const U = cam.scale * p.hero.r * 2;
      const x = cam.X(p._rx), y = (p._top ?? cam.Y(p._ry) - U * 1.9) - U * 0.16;
      const w = cam.scale * 1.25, h = Math.max(5, cam.scale * 0.15);
      const isMe = me && p.id === me.id, ally = me && p.team === me.team;
      const f = clamp(p.hp / p.hero.hp, 0, 1);
      ctx.fillStyle = 'rgba(14,24,48,0.82)';
      ctx.beginPath(); ctx.roundRect(x - w / 2 - 2, y - h - 2, w + 4, h + 4, 4); ctx.fill();
      ctx.fillStyle = isMe ? '#7dff9b' : ally ? TEAM[p.team].main : mix(TEAM[p.team].main, '#ff3b3b', me ? 0.35 : 0);
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - h, w * f, h, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)'; ctx.fillRect(x - w / 2, y - h, w * f, h * 0.4);
      if (p.shieldT > 0) { ctx.strokeStyle = '#eafff7'; ctx.lineWidth = Math.max(1.5, h * 0.28); ctx.beginPath(); ctx.roundRect(x - w / 2 - 1, y - h - 1, w + 2, h + 2, 4); ctx.stroke(); }
      // 25-warmth ticks
      ctx.fillStyle = 'rgba(14,24,48,0.55)';
      for (let v = 25; v < p.hero.hp; v += 25) ctx.fillRect(x - w / 2 + w * v / p.hero.hp - 0.75, y - h, 1.5, h);
      const px = Math.max(10, Math.round(cam.scale * 0.27));
      ctx.font = `700 ${px}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2.5, px * 0.24); ctx.strokeStyle = 'rgba(14,24,48,0.85)'; ctx.lineJoin = 'round';
      ctx.strokeText(p.name, x, y - h - px * 0.42); ctx.fillStyle = isMe ? '#ffffff' : TEAM[p.team].light; ctx.fillText(p.name, x, y - h - px * 0.42);
      // packing bar
      if (p.charging) {
        const c = clamp(p.charge / BASIC.chargeMax, 0, 1);
        ctx.fillStyle = 'rgba(14,24,48,0.8)'; ctx.fillRect(x - w / 2 - 1, y + 2, w + 2, h * 0.7 + 2);
        ctx.fillStyle = c >= 1 ? '#ffd95e' : '#ffffff'; ctx.fillRect(x - w / 2, y + 3, w * c, h * 0.7);
      }
    }
  }

  // ------------------------------------------------------------------ projectiles

  drawProj(world, q, time) {
    const ctx = this.ctx, cam = this.cam, u = cam.scale;
    const x = cam.X(q._rx), gy = cam.Y(q._ry), y = cam.Y(q._ry, q.z);
    const r = q.r * u;
    const tc = TEAM[q.team];
    const sp = len(q.vx, q.vy) || 1, dx = q.vx / sp, dy = q.vy / sp;
    // shadow
    ctx.fillStyle = 'rgba(30,55,105,0.25)'; ellipse(ctx, x, gy, r * 0.9, r * 0.9 * YS); ctx.fill();
    const ring = () => { ctx.strokeStyle = tc.main; ctx.lineWidth = Math.max(1.5, u * 0.05); };
    switch (q.kind) {
      case 'drift': {
        for (const [ox, oy, k] of [[-0.5, 0.1, 0.7], [0.45, 0.2, 0.65], [0, -0.35, 0.8], [0, 0.2, 0.9]]) { ctx.fillStyle = '#ffffff'; ellipse(ctx, x + ox * r, y + oy * r, r * k, r * k); ctx.fill(); ring(); ctx.globalAlpha = 0.55; ctx.stroke(); ctx.globalAlpha = 1; }
        ctx.fillStyle = '#ffffff'; ellipse(ctx, x, y, r * 0.8, r * 0.8); ctx.fill();
        this.fx.add('puff', q._rx - dx * q.r, q._ry - dy * q.r, q.z, (Math.random() - 0.5), (Math.random() - 0.5), -0.5, 0.35, 0.16, '#ffffff', 2);
        break;
      }
      case 'sap': {
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, '#ffe9b0'); g.addColorStop(0.5, '#eaa63a'); g.addColorStop(1, '#b36f14');
        ctx.fillStyle = g; ellipse(ctx, x, y, r, r); ctx.fill(); ring(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.8)'; ellipse(ctx, x - r * 0.3, y - r * 0.4, r * 0.25, r * 0.16); ctx.fill();
        if (Math.random() < 0.4) this.fx.add('dot', q._rx, q._ry, q.z, 0, 0, 0, 0.4, 0.05, '#eaa63a', 6);
        break;
      }
      case 'curve': {
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.75); ctx.rotate(time * 22);
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = tc.main; ctx.lineWidth = Math.max(1.5, u * 0.05);
        for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.9, -r * 0.9, r * 1.6, 0); ctx.quadraticCurveTo(r * 0.8, -r * 0.1, 0, r * 0.45); ctx.closePath(); ctx.fill(); ctx.stroke(); }
        ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.fill(); ctx.stroke();
        ctx.restore();
        this.fx.add('spark', q._rx, q._ry, q.z, 0, 0, 0, 0.25, 0.07, tc.light, 0);
        break;
      }
      case 'splash': {
        const wob = Math.sin(time * 30) * 0.08;
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1);
        g.addColorStop(0, '#f2fdff'); g.addColorStop(0.6, '#8fdcf5'); g.addColorStop(1, '#3fa9d8');
        ctx.fillStyle = g; ellipse(ctx, x, y, r * (1.05 + wob), r * (1.05 - wob)); ctx.fill(); ring(); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)'; ellipse(ctx, x - r * 0.35, y - r * 0.4, r * 0.28, r * 0.18); ctx.fill();
        if (Math.random() < 0.6) this.fx.add('dot', q._rx, q._ry, q.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1, 0.4, 0.05, '#a8e6fa', 9);
        break;
      }
      case 'snow': case 'pellet': case 'cannon': {
        if (Math.random() < 0.5) this.fx.add('puff', q._rx - dx * q.r, q._ry - dy * q.r, q.z, 0, 0, 0.3, 0.22, q.r * 0.5, '#ffffff', 0);
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#bfd6f2');
        ctx.fillStyle = g; ellipse(ctx, x, y, r, r); ctx.fill(); ring(); ctx.stroke();
        break;
      }
      case 'skipper': {
        ctx.save(); ctx.translate(x, y); ctx.scale(1, 0.6);
        ctx.fillStyle = '#c9f1ff'; ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, 7); ctx.fill(); ring(); ctx.stroke();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.5, u * 0.04);
        ctx.beginPath(); ctx.arc(0, 0, r * 0.7, time * 20, time * 20 + 2.2); ctx.stroke();
        ctx.restore();
        if (Math.random() < 0.4) this.fx.add('spark', q._rx, q._ry, q.z, 0, 0, 0, 0.2, 0.09, '#d6f4ff', 0);
        break;
      }
      case 'boulder': {
        const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.9, r * 0.1, x, y - r * 0.5, r * 1.1);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#a9c4e6');
        ctx.fillStyle = g; ellipse(ctx, x, y - r * 0.35, r, r); ctx.fill(); ring(); ctx.lineWidth = Math.max(2, u * 0.07); ctx.stroke();
        ctx.save(); ellipse(ctx, x, y - r * 0.35, r * 0.96, r * 0.96); ctx.clip();
        ctx.strokeStyle = 'rgba(120,160,210,0.6)'; ctx.lineWidth = Math.max(1.5, u * 0.05);
        const ph = q.dist / Math.max(0.3, q.r);
        for (let i = 0; i < 3; i++) { const o = ((ph / 6.28 + i / 3) % 1) * 2 - 1; ctx.beginPath(); ctx.ellipse(x + dx * o * r, y - r * 0.35 + dy * o * r * 0.7, r * 0.2 + Math.abs(dy) * r * 0.8, r * 0.2 + Math.abs(dx) * r * 0.8, 0, 0, 7); ctx.stroke(); }
        ctx.restore();
        this.fx.spray(q._rx - dx * q.r, q._ry - dy * q.r, 0.1, Math.atan2(-dy, -dx), 1.6, 1, 3, 0.16);
        break;
      }
      case 'icicle': {
        const ang = Math.atan2(dy * YS, dx);
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.fillStyle = '#dff6ff'; ctx.strokeStyle = tc.main; ctx.lineWidth = Math.max(1.5, u * 0.045); ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(u * 0.7, 0); ctx.lineTo(-u * 0.5, -u * 0.13); ctx.lineTo(-u * 0.3, 0); ctx.lineTo(-u * 0.5, u * 0.13); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(u * 0.6, 0); ctx.lineTo(-u * 0.3, -u * 0.05); ctx.lineTo(-u * 0.2, 0); ctx.closePath(); ctx.fill();
        ctx.restore();
        this.fx.add('spark', q._rx - dx * 0.5, q._ry - dy * 0.5, q.z, 0, 0, 0, 0.22, 0.07, '#e6f8ff', 0);
        break;
      }
      case 'freeze': {
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(x, y, 0, x, y, r * 2.6);
        g.addColorStop(0, 'rgba(160,225,255,0.8)'); g.addColorStop(1, 'rgba(120,200,255,0)');
        ctx.fillStyle = g; ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
        ctx.restore();
        ctx.fillStyle = '#cfeeff'; ellipse(ctx, x, y, r, r); ctx.fill(); ring(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; flake(ctx, x, y, r * 0.75);
        if (Math.random() < 0.6) this.fx.add('spark', q._rx, q._ry, q.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.5, 0.3, 0.08, '#bfeaff', 0);
        break;
      }
      case 'jingle': {
        ctx.fillStyle = '#ffd95e'; ellipse(ctx, x, y, r, r); ctx.fill(); ring(); ctx.stroke();
        ctx.fillStyle = '#fff6c9'; ellipse(ctx, x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.35); ctx.fill();
        ctx.fillStyle = '#b8862b'; ctx.fillRect(x - r * 0.7, y + r * 0.1, r * 1.4, r * 0.18);
        if (Math.random() < 0.5) this.fx.add('spark', q._rx, q._ry, q.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1, 0.35, 0.08, '#ffe58a', 0);
        break;
      }
      case 'bomb': {
        const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r * 1.4);
        g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#8fb4e3');
        ctx.fillStyle = g; ellipse(ctx, x, y, r * 1.4, r * 1.4); ctx.fill(); ring(); ctx.lineWidth = Math.max(2, u * 0.06); ctx.stroke();
        if (Math.random() < 0.7) this.fx.add('puff', q._rx, q._ry, q.z, 0, 0, 0, 0.3, 0.14, '#ffffff', 0);
        break;
      }
      case 'hook': {
        const owner = world.byId.get(q.owner);
        if (owner && owner.alive) {
          ctx.strokeStyle = '#6b4a35'; ctx.lineWidth = Math.max(2, u * 0.07); ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(cam.X(owner._rx), cam.Y(owner._ry, 0.9)); ctx.lineTo(x, y); ctx.stroke();
          ctx.strokeStyle = '#c9a27d'; ctx.lineWidth = Math.max(1, u * 0.03); ctx.setLineDash([u * 0.12, u * 0.12]);
          ctx.beginPath(); ctx.moveTo(cam.X(owner._rx), cam.Y(owner._ry, 0.9)); ctx.lineTo(x, y); ctx.stroke(); ctx.setLineDash([]);
        }
        ctx.fillStyle = '#fffbe8'; ctx.strokeStyle = tc.main; ctx.lineWidth = Math.max(1.5, u * 0.05);
        const ang = Math.atan2(dy * YS, dx);
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        ctx.beginPath(); ctx.moveTo(r * 1.6, 0); ctx.quadraticCurveTo(r * 0.2, -r * 1.5, -r * 1.0, -r * 0.9); ctx.quadraticCurveTo(0, -r * 0.4, -r * 0.2, 0); ctx.quadraticCurveTo(0, r * 0.4, -r * 1.0, r * 0.9); ctx.quadraticCurveTo(r * 0.2, r * 1.5, r * 1.6, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.restore();
        break;
      }
    }
  }

  // ------------------------------------------------------------------ the big ball

  // heroes rolled up in the ball, sticking out and going round with it
  drawStuck(p, x, y, r, time, me, front) {
    const s = p.stuck, c = Math.cos(s.phi), n = Math.sin(s.phi);
    if ((c * 0.55 + n * s.dy * 0.85 >= -0.05) !== front) return;
    const ctx = this.ctx, u = this.cam.scale;
    ctx.save();
    ctx.translate(x + s.dx * n * r * 1.02, y + s.dy * n * r * 1.02 * YS - c * r * 0.95);
    ctx.rotate(Math.atan2(s.dx * n, c * 0.8 - s.dy * n * 0.5));
    const cam = { scale: u, X: (v) => v * u, Y: (v, z = 0) => v * u * YS - z * u * ZS };
    drawHero(ctx, cam, p, {
      x: 0, y: 0.45, z: 0, face: Math.PI / 2 + Math.sin(time * 20) * 0.5, speed: 6, walk: time * 26, me: false, noRing: true, noShadow: true,
      flash: 0, hitAge: 99, throwAge: 99, frozen: false, slide: false, charging: false, charge: 0, windup: 0.6 + Math.sin(time * 24) * 0.4, castBall: false, both: true, alpha: 1,
    }, time);
    ctx.restore();
    void me;
  }

  drawBall(world, b, time) {
    const ctx = this.ctx, cam = this.cam, u = cam.scale;
    const x = cam.X(b._rx), gy = cam.Y(b._ry), r = b.r * u, y = gy - r * 0.86;
    for (const p of world.players) if (p.stuck && p.alive) this.drawStuck(p, x, y, r, time, null, false);
    ctx.fillStyle = 'rgba(30,55,105,0.3)'; ellipse(ctx, x + r * 0.12, gy + r * 0.04, r * 1.05, r * 1.05 * YS * 0.8); ctx.fill();
    if (b.lastTeam >= 0) {
      ctx.strokeStyle = rgba(TEAM[b.lastTeam].main, 0.8); ctx.lineWidth = Math.max(2, u * 0.09);
      ellipse(ctx, x, gy, r * 1.12, r * 1.12 * YS * 0.85); ctx.stroke();
    }
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, r * 0.1, x, y, r * 1.05);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#e4eefb'); g.addColorStop(1, '#a3bfe2');
    ctx.fillStyle = g; ellipse(ctx, x, y, r, r); ctx.fill();
    // rolling surface: lumps that travel across the disc with the distance rolled
    ctx.save(); ellipse(ctx, x, y, r * 0.985, r * 0.985); ctx.clip();
    const px = b._rx / (b.r * 1.6), py = b._ry / (b.r * 1.6);
    for (let i = 0; i < 12; i++) {
      const su = (((i * 0.377 + px) % 2) + 2) % 2 - 1, sv = (((i * 0.611 + py) % 2) + 2) % 2 - 1;
      const cu = Math.cos(su * Math.PI / 2), cv = Math.cos(sv * Math.PI / 2);
      const lx = x + Math.sin(su * Math.PI / 2) * r, ly = y + Math.sin(sv * Math.PI / 2) * r;
      ctx.fillStyle = i % 3 ? 'rgba(130,165,215,0.32)' : 'rgba(255,255,255,0.75)';
      ellipse(ctx, lx, ly, r * (0.16 + (i % 4) * 0.05) * cu + 0.5, r * (0.13 + (i % 3) * 0.05) * cv + 0.5); ctx.fill();
    }
    // shadow side
    const sh = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.5, x, y, r * 1.05);
    sh.addColorStop(0, 'rgba(60,100,170,0)'); sh.addColorStop(1, 'rgba(60,100,170,0.38)');
    ctx.fillStyle = sh; ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.restore();
    ctx.strokeStyle = '#5f7fa8'; ctx.lineWidth = Math.max(2, u * 0.06); ellipse(ctx, x, y, r, r); ctx.stroke();
    if (b.frozenT > 0) {
      ctx.fillStyle = 'rgba(120,200,255,0.42)'; ellipse(ctx, x, y, r * 1.04, r * 1.04); ctx.fill();
      ctx.strokeStyle = 'rgba(235,250,255,0.95)'; ctx.lineWidth = Math.max(2, u * 0.07); ctx.stroke();
      ctx.fillStyle = '#ffffff'; flake(ctx, x, y, r * 0.5);
      ctx.fillStyle = '#eaf8ff';
      for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85); ctx.lineTo(x + Math.cos(a + 0.12) * r * 1.22, y + Math.sin(a + 0.12) * r * 1.22); ctx.lineTo(x + Math.cos(a + 0.26) * r * 0.85, y + Math.sin(a + 0.26) * r * 0.85); ctx.closePath(); ctx.fill(); }
    }
    for (const p of world.players) if (p.stuck && p.alive) this.drawStuck(p, x, y, r, time, null, true);
    if (b.lockT > 0 && world.phase === 'play') {
      const f = b.lockT / 120;
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = Math.max(3, u * 0.1);
      ctx.beginPath(); ctx.arc(x, y, r * 1.2, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * f); ctx.stroke();
    }
    void time;
  }

  // ------------------------------------------------------------------ zones and pickups

  drawZone(z, time) {
    const ctx = this.ctx, cam = this.cam, u = cam.scale;
    if (z.kind === 'wall') {
      const grow = Math.min(1, (z.maxLife - z.life) / 8), fade = Math.min(1, z.life / 20);
      const hurt = z.hp < 25;
      drawBox3D(ctx, cam, z, 1.25 * grow, mix('#ffffff', TEAM[z.team].light, 0.35), hurt ? '#b9c9de' : mix('#d6e4f5', TEAM[z.team].main, 0.18), TEAM[z.team].dark, fade);
    } else if (z.kind === 'cannon') {
      const x = cam.X(z.x), y = cam.Y(z.y), tc = TEAM[z.team], grow = Math.min(1, (z.maxLife - z.life + 2) / 12), fade = Math.min(1, z.life / 20);
      const kick = clamp(((z.next ?? 0) - (z.rate ?? 42) + 8) / 8, 0, 1) * 0.12;
      ctx.save(); ctx.globalAlpha = fade; ctx.translate(x, y); ctx.scale(u * grow, u * grow); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.fillStyle = 'rgba(30,55,105,0.25)'; ellipse(ctx, 0.08, 0.02, 0.75, 0.75 * YS); ctx.fill();
      ctx.lineWidth = 0.06; ctx.strokeStyle = '#4f7099';
      const gg = ctx.createLinearGradient(-0.6, 0, 0.6, 0); gg.addColorStop(0, '#ffffff'); gg.addColorStop(1, '#bcd0e8');
      ctx.fillStyle = gg; ctx.beginPath(); ctx.ellipse(0, -0.05, 0.6, 0.6 * YS, 0, 0, Math.PI); ctx.lineTo(-0.46, -0.62); ctx.lineTo(0.46, -0.62); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = tc.main; ctx.beginPath(); ctx.ellipse(0, -0.3, 0.53, 0.53 * YS, 0, 0.15, Math.PI - 0.15); ctx.lineWidth = 0.12; ctx.strokeStyle = tc.main; ctx.stroke(); ctx.lineWidth = 0.06; ctx.strokeStyle = '#4f7099';
      // barrel, drawn behind or in front of the dome depending on where it points
      const c = Math.cos(z.ang), s = Math.sin(z.ang) * YS;
      const barrel = () => { ctx.strokeStyle = '#3f2a1c'; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.moveTo(0, -0.8); ctx.lineTo(c * (0.78 - kick), -0.84 + s * (0.78 - kick)); ctx.stroke(); ctx.strokeStyle = '#8a5c3c'; ctx.lineWidth = 0.29; ctx.stroke(); ctx.fillStyle = '#22160e'; ellipse(ctx, c * (0.86 - kick), -0.84 + s * (0.86 - kick), 0.12, 0.14); ctx.fill(); };
      if (s < 0) barrel();
      ctx.strokeStyle = '#4f7099'; ctx.lineWidth = 0.06; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(0, -0.66, 0.46, 0.42, 0, 0, 7); ctx.fill(); ctx.stroke();
      if (s >= 0) barrel();
      ctx.restore();
      const w = u * 1.0, f = clamp(z.hp / 45, 0, 1);
      ctx.fillStyle = 'rgba(14,24,48,0.8)'; ctx.fillRect(x - w / 2 - 1, y - u * 1.45, w + 2, u * 0.11 + 2);
      ctx.fillStyle = tc.main; ctx.fillRect(x - w / 2, y - u * 1.45 + 1, w * f, u * 0.11);
    } else if (z.kind === 'fire') {
      const x = cam.X(z.x), y = cam.Y(z.y);
      ctx.strokeStyle = '#4f3423'; ctx.lineWidth = Math.max(3, u * 0.16); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - u * 0.36, y + u * 0.05); ctx.lineTo(x + u * 0.36, y - u * 0.1); ctx.moveTo(x - u * 0.34, y - u * 0.1); ctx.lineTo(x + u * 0.34, y + u * 0.06); ctx.stroke();
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      const fl = 0.9 + Math.sin(time * 17) * 0.1;
      const g = ctx.createRadialGradient(x, y - u * 0.3, 0, x, y - u * 0.3, u * 2.2 * fl);
      g.addColorStop(0, 'rgba(255,200,110,0.55)'); g.addColorStop(1, 'rgba(255,140,60,0)');
      ctx.fillStyle = g; ctx.fillRect(x - u * 2.3, y - u * 2.6, u * 4.6, u * 4.6);
      ctx.restore();
      for (let i = 0; i < 3; i++) {
        const w = Math.sin(time * 11 + i * 2) * u * 0.05, hgt = u * (0.75 - i * 0.2) * fl;
        ctx.fillStyle = ['#ff8a2a', '#ffc23d', '#fff1b8'][i];
        ctx.beginPath(); ctx.moveTo(x - u * (0.26 - i * 0.07), y - u * 0.02); ctx.quadraticCurveTo(x - u * 0.2 + w, y - hgt * 0.6, x + w, y - hgt); ctx.quadraticCurveTo(x + u * 0.2 + w, y - hgt * 0.6, x + u * (0.26 - i * 0.07), y - u * 0.02); ctx.closePath(); ctx.fill();
      }
      if (Math.random() < 0.25) this.fx.add('spark', z.x + (Math.random() - 0.5) * 0.4, z.y, 0.6, (Math.random() - 0.5), (Math.random() - 0.5), 2.2, 0.7, 0.07, '#ffcf6b', -1);
    }
  }

  drawPickup(pk, time) {
    if (pk.t > 0) return;
    const ctx = this.ctx, cam = this.cam, u = cam.scale;
    const bobv = Math.sin(time * 3 + pk.x) * 0.08;
    const x = cam.X(pk.x), y = cam.Y(pk.y, 0.5 + bobv);
    ctx.fillStyle = 'rgba(30,55,105,0.22)'; ellipse(ctx, x, cam.Y(pk.y), u * 0.4, u * 0.4 * YS); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(x, y, 0, x, y, u * 1.2);
    g.addColorStop(0, 'rgba(255,200,120,0.4)'); g.addColorStop(1, 'rgba(255,200,120,0)');
    ctx.fillStyle = g; ctx.fillRect(x - u * 1.2, y - u * 1.2, u * 2.4, u * 2.4); ctx.restore();
    ctx.lineWidth = Math.max(1.5, u * 0.05); ctx.strokeStyle = '#1d2a44'; ctx.lineJoin = 'round';
    // handle
    ctx.beginPath(); ctx.arc(x + u * 0.36, y, u * 0.17, -1.2, 1.2); ctx.lineWidth = Math.max(3, u * 0.12); ctx.stroke();
    ctx.strokeStyle = '#ff5a4d'; ctx.lineWidth = Math.max(1.5, u * 0.06); ctx.stroke();
    ctx.lineWidth = Math.max(1.5, u * 0.05); ctx.strokeStyle = '#1d2a44';
    // mug
    ctx.fillStyle = '#ff5a4d';
    ctx.beginPath(); ctx.moveTo(x - u * 0.34, y - u * 0.28); ctx.lineTo(x + u * 0.34, y - u * 0.28); ctx.lineTo(x + u * 0.28, y + u * 0.3); ctx.quadraticCurveTo(x, y + u * 0.4, x - u * 0.28, y + u * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x - u * 0.3, y - u * 0.05, u * 0.6, u * 0.1);
    ctx.fillStyle = '#6b3f26'; ellipse(ctx, x, y - u * 0.28, u * 0.34, u * 0.12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ellipse(ctx, x - u * 0.08, y - u * 0.3, u * 0.1, u * 0.05); ctx.fill(); ellipse(ctx, x + u * 0.1, y - u * 0.27, u * 0.08, u * 0.04); ctx.fill();
    if (Math.random() < 0.12) this.fx.add('steam', pk.x + (Math.random() - 0.5) * 0.3, pk.y, 1.0, 0, 0, 0.9, 0.9, 0.12, '#ffffff', -0.2);
  }

  drawGift(g, time) {
    const ctx = this.ctx, cam = this.cam, u = cam.scale;
    if (g.t > 60) return;
    // it falls from the sky during the last second
    const z = g.t > 0 ? g.t / 60 * 13 : Math.abs(Math.sin(time * 2.4)) * 0.12;
    const x = cam.X(g.x), y = cam.Y(g.y, z + 0.1), s = u * 0.52;
    if (g.t > 0) {
      // little parachute
      ctx.strokeStyle = 'rgba(40,55,90,0.8)'; ctx.lineWidth = Math.max(1, u * 0.03);
      for (const o of [-0.8, 0, 0.8]) { ctx.beginPath(); ctx.moveTo(x, y - s * 1.6); ctx.lineTo(x + o * u, y - u * 2.3); ctx.stroke(); }
      for (let k = 0; k < 4; k++) { ctx.fillStyle = k % 2 ? '#ffffff' : '#ff5a6e'; ctx.beginPath(); ctx.moveTo(x, y - u * 3.2); ctx.ellipse(x, y - u * 2.3, u * 0.9, u * 0.9, 0, Math.PI * (1 + k / 4), Math.PI * (1 + (k + 1) / 4)); ctx.closePath(); ctx.fill(); }
    } else { ctx.fillStyle = 'rgba(30,55,105,0.28)'; ellipse(ctx, x, cam.Y(g.y), u * 0.62, u * 0.62 * YS); ctx.fill(); }
    ctx.save(); ctx.translate(x, y); ctx.rotate(g.t > 0 ? Math.sin(time * 5) * 0.12 : Math.sin(time * 2.4) * 0.05);
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1.5, u * 0.055); ctx.strokeStyle = '#1d2a44';
    ctx.fillStyle = '#e8364f'; ctx.beginPath(); ctx.roundRect(-s, -s * 1.5, s * 2, s * 1.5, s * 0.12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#b9203a'; ctx.beginPath(); ctx.rect(s * 0.25, -s * 1.45, s * 0.72, s * 1.4); ctx.globalAlpha = 0.5; ctx.fill(); ctx.globalAlpha = 1;
    ctx.fillStyle = '#ff5a6e'; ctx.beginPath(); ctx.roundRect(-s * 1.12, -s * 1.95, s * 2.24, s * 0.55, s * 0.12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd95e'; ctx.beginPath(); ctx.rect(-s * 0.2, -s * 1.95, s * 0.4, s * 1.95); ctx.fill(); ctx.stroke();
    for (const k of [-1, 1]) { ctx.beginPath(); ctx.ellipse(k * s * 0.42, -s * 2.18, s * 0.42, s * 0.24, k * -0.45, 0, 7); ctx.fill(); ctx.stroke(); }
    ellipse(ctx, 0, -s * 2.05, s * 0.18, s * 0.18); ctx.fill(); ctx.stroke();
    ctx.restore();
    if (g.t <= 0 && Math.random() < 0.15) this.fx.add('spark', g.x + (Math.random() - 0.5) * 1.2, g.y, 0.4 + Math.random(), 0, 0, 0.8, 0.6, 0.09, '#ffe58a', 0);
  }

  // ------------------------------------------------------------------ overlays

  drawReticle(me, mouse) {
    if (!mouse || !mouse.inside) return;
    const ctx = this.ctx, x = mouse.sx, y = mouse.sy, r = Math.max(9, this.cam.scale * 0.2);
    ctx.lineWidth = Math.max(2, r * 0.3); ctx.strokeStyle = 'rgba(14,24,48,0.75)';
    const cross = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.moveTo(x - r * 1.7, y); ctx.lineTo(x - r * 0.5, y); ctx.moveTo(x + r * 0.5, y); ctx.lineTo(x + r * 1.7, y); ctx.moveTo(x, y - r * 1.7); ctx.lineTo(x, y - r * 0.5); ctx.moveTo(x, y + r * 0.5); ctx.lineTo(x, y + r * 1.7); ctx.stroke(); };
    cross();
    ctx.lineWidth = Math.max(1.2, r * 0.14); ctx.strokeStyle = me && me.charging && me.charge >= BASIC.chargeMax ? '#ffd95e' : '#ffffff';
    cross();
    if (this.hitMark > 0) {
      const k = this.hitMark, a = r * (1.1 + (1 - k) * 0.7), b = a + r * (this.hitBig ? 1.3 : 0.9);
      for (const [w, c] of [[r * 0.5, 'rgba(14,24,48,' + (k * 0.8).toFixed(2) + ')'], [r * 0.26, this.hitBig ? 'rgba(255,217,94,' + k.toFixed(2) + ')' : 'rgba(255,255,255,' + k.toFixed(2) + ')']]) {
        ctx.lineWidth = w; ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.beginPath();
        for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + dx * a, y + dy * a); ctx.lineTo(x + dx * b, y + dy * b); }
        ctx.stroke();
      }
    }
  }

  drawDebug(world) {
    const ctx = this.ctx, cam = this.cam;
    ctx.lineWidth = 1.5;
    const circ = (x, y, r, col) => { ctx.strokeStyle = col; ellipse(ctx, cam.X(x), cam.Y(y), r * cam.scale, r * cam.scale * YS); ctx.stroke(); };
    for (const c of MAP.circles) circ(c.x, c.y, c.r, '#ff00ff');
    for (const b of MAP.boxes) {
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      ctx.strokeStyle = '#ff00ff'; ctx.beginPath();
      [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].forEach(([lx, ly], i) => { const X = cam.X(b.x + lx * c - ly * s), Y = cam.Y(b.y + lx * s + ly * c); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); });
      ctx.closePath(); ctx.stroke();
    }
    for (const p of world.players) if (p.alive) circ(p.x, p.y, p.hero.r, p.team ? '#ff3b3b' : '#00e1ff');
    for (const q of world.projectiles) circ(q.x, q.y, q.r, '#ffe600');
    if (world.ball.active) circ(world.ball.x, world.ball.y, world.ball.r, '#00ff66');
    for (const z of world.zones) if (z.r) circ(z.x, z.y, z.r, '#ffa000');
  }
}

// 0 cheer, 1 help, 2 grumpy, 3 laugh
export function drawEmote(ctx, k, x, y, r) {
  ctx.save(); ctx.translate(x, y); ctx.scale(r, r); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1d2a44'; ctx.lineWidth = 0.13;
  if (k === 1) {
    ctx.fillStyle = '#ff5a4d'; ctx.beginPath(); ctx.roundRect(-0.2, -0.95, 0.4, 1.15, 0.16); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0.65, 0.22, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); return;
  }
  ctx.fillStyle = k === 2 ? '#ff8a6b' : '#ffd95e'; ctx.beginPath(); ctx.arc(0, 0, 0.92, 0, 7); ctx.fill(); ctx.stroke();
  if (k === 0) {
    ctx.fillStyle = '#e8364f'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 0.36, 0.08); ctx.bezierCurveTo(s * 0.36 - 0.4, -0.2, s * 0.36 - 0.18, -0.52, s * 0.36, -0.3); ctx.bezierCurveTo(s * 0.36 + 0.18, -0.52, s * 0.36 + 0.4, -0.2, s * 0.36, 0.08); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0.2, 0.42, 0.15, Math.PI - 0.15); ctx.stroke();
  } else if (k === 2) {
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 0.55, -0.42); ctx.lineTo(s * 0.18, -0.2); ctx.stroke(); ctx.fillStyle = '#1d2a44'; ctx.beginPath(); ctx.arc(s * 0.34, -0.04, 0.1, 0, 7); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, 0.62, 0.32, Math.PI + 0.25, -0.25); ctx.stroke();
  } else {
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 0.55, -0.32); ctx.lineTo(s * 0.22, -0.16); ctx.lineTo(s * 0.55, 0); ctx.stroke(); }
    ctx.fillStyle = '#8c1d2f'; ctx.beginPath(); ctx.arc(0, 0.18, 0.46, 0, Math.PI); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

export { star };
