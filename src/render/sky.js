// Time of day. The scene is painted in daylight; at dusk and at night a small light map
// (ambient colour, drifting aurora, lamps, fires, snowballs) is multiplied over it.

import { MAP } from '../sim/map.js';
import { YS, TEAM, ellipse, rgba } from './view.js';

export const SKY = {
  day: { label: 'Day', snow: 1 },
  dusk: { label: 'Sunset', ambient: ['#ffb896', '#c9a3d6'], lamp: 0.75, snow: 1 },
  night: { label: 'Northern lights', ambient: ['#5669b8', '#46569f'], lamp: 1, aurora: true, snow: 1.2 },
};

const DIV = 5; // the light map is this many times smaller than the screen

function glowSprite(color) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, rgba(color, 1)); g.addColorStop(0.35, rgba(color, 0.5)); g.addColorStop(0.7, rgba(color, 0.13)); g.addColorStop(1, rgba(color, 0));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return c;
}

export const GARLAND = [];
for (let i = 0; i < 46; i++) {
  const x = -21.6 + i * 0.96, k = ((x + 21.6) % 4.8) / 4.8;
  GARLAND.push({ x, z: 1.62 - Math.sin(k * Math.PI) * 0.42, color: ['#ff6b5e', '#ffd95e', '#7dff9b', '#5ec8ff', '#ff9df0'][i % 5] });
}

export class Lighting {
  constructor() {
    this.cv = document.createElement('canvas'); this.c = this.cv.getContext('2d');
    this.warm = glowSprite('#ffa04a'); this.white = glowSprite('#dfeaff');
    this.team = [glowSprite(TEAM[0].main), glowSprite(TEAM[1].main)];
    this.green = glowSprite('#5cffb0'); this.violet = glowSprite('#b678ff');
    this.name = 'day';
    this.rv = document.createElement('canvas'); this.rv.width = 160; this.rv.height = 56;
    this.rc = this.rv.getContext('2d');
  }

  set(name) { this.name = SKY[name] ? name : 'day'; }

  draw(ctx, cam, world, me, time) {
    const sky = SKY[this.name];
    if (!sky.ambient) return;
    const w = Math.ceil(cam.w / DIV), h = Math.ceil(cam.h / DIV), c = this.c;
    if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, sky.ambient[0]); bg.addColorStop(1, sky.ambient[1]);
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    c.globalCompositeOperation = 'lighter';
    const light = (img, x, y, r, a, z = 0) => {
      const X = cam.X(x) / DIV, Y = cam.Y(y, z) / DIV, R = r * cam.scale / DIV;
      if (X < -R || X > w + R || Y < -R || Y > h + R) return;
      c.globalAlpha = a; c.drawImage(img, X - R, Y - R * 0.8, R * 2, R * 1.6);
    };
    if (sky.aurora) {
      for (let i = 0; i < 7; i++) {
        const x = -30 + i * 10 + Math.sin(time * 0.13 + i * 1.7) * 7, y = Math.sin(time * 0.17 + i * 2.3) * 11;
        light(i % 3 === 1 ? this.violet : this.green, x, y, 11 + Math.sin(time * 0.21 + i) * 3, 0.17 + 0.07 * Math.sin(time * 0.5 + i * 2));
      }
    }
    const L = sky.lamp;
    for (const d of MAP.decor) {
      if (d.kind === 'lantern') light(this.warm, d.x, d.y, 5.8 + Math.sin(time * 9 + d.x * 3) * 0.15, 0.78 * L, 0.6);
      else if (d.kind === 'igloo') light(this.warm, d.x + (d.x < 0 ? 0.9 : -0.9), d.y, 2.6, 0.7 * L);
    }
    for (let i = 2; i < GARLAND.length; i += 5) light(this.warm, GARLAND[i].x, -17, 4.2, 0.42 * L, 1);
    for (const t of [0, 1]) light(this.team[t], t ? 32 : -32, 0, 8, 0.65 * L);
    for (const z of world.zones) {
      if (z.kind === 'fire') light(this.warm, z.x, z.y, 6.5 + Math.sin(time * 13) * 0.2, 1);
      else light(this.team[z.team], z.x, z.y, 3, 0.35);
    }
    for (const p of world.players) {
      if (!p.alive || p._hidden) continue;
      light(this.white, p._rx, p._ry, me && p.id === me.id ? 5.2 : 3.4, me && p.id === me.id ? 0.55 : 0.42, 0.7);
    }
    for (const q of world.projectiles) light(this.team[q.team], q._rx, q._ry, 2.3 + q.r * 2, 0.75, q.z);
    const b = world.ball;
    if (b.active) light(this.white, b._rx, b._ry, b.r * 3.4, 0.8, 1);
    for (const k of world.pickups) if (k.t <= 0) light(this.warm, k.x, k.y, 2.6, 0.75);
    if (world.gift && world.gift.t <= 0) light(this.warm, world.gift.x, world.gift.y, 4.5, 1);
    c.globalAlpha = 1;
    ctx.globalCompositeOperation = 'multiply';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.cv, 0, 0, w * DIV, h * DIV);
    ctx.globalCompositeOperation = 'source-over';
  }

  // The aurora mirrored in the pond, drawn on the ice before anything stands on it.
  reflection(ctx, cam, time) {
    if (!SKY[this.name].aurora) return;
    const p = MAP.pond, x = cam.X(p.x), y = cam.Y(p.y), rx = p.rx * cam.scale, ry = p.ry * cam.scale * YS;
    if (x + rx < 0 || x - rx > cam.w || y + ry < 0 || y - ry > cam.h) return;
    ctx.save();
    ellipse(ctx, x, y, rx, ry); ctx.clip();
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(40,70,140,0.55)'; ctx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
    // curtains of light, painted small and stretched so they stay soft
    const rc = this.rc, W = 160, H = 56;
    rc.globalCompositeOperation = 'source-over'; rc.clearRect(0, 0, W, H);
    rc.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 3; k++) {
      const col = ['80,255,170', '90,215,255', '185,110,255'][k];
      for (let i = 0; i < W; i += 2) {
        const u = i / W;
        const wave = Math.sin(u * 7 + time * 0.5 + k * 2) * 0.28 + Math.sin(u * 15 - time * 0.35 + k) * 0.1;
        const top = H / 2 + (wave - 0.5 + k * 0.3) * H / 2, hgt = H / 2 * (0.95 + 0.35 * Math.sin(u * 11 + time * 0.8 + k * 3));
        const a = 0.62 * (0.62 + 0.38 * Math.sin(u * 17 + time * 1.1 + k)) * Math.sin(u * Math.PI);
        const g = rc.createLinearGradient(0, top, 0, top + hgt);
        g.addColorStop(0, `rgba(${col},0)`); g.addColorStop(0.22, `rgba(${col},${a.toFixed(3)})`); g.addColorStop(1, `rgba(${col},0)`);
        rc.fillStyle = g; rc.fillRect(i, top, 2, hgt);
      }
    }
    ctx.globalCompositeOperation = 'lighter'; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.rv, x - rx, y - ry, rx * 2, ry * 2);
    ctx.restore();
  }

  // Coloured bulbs shine on top of the darkened picture.
  bulbs(ctx, cam, time) {
    const dark = !!SKY[this.name].ambient;
    for (let i = 0; i < GARLAND.length; i++) {
      const g = GARLAND[i], x = cam.X(g.x), y = cam.Y(-17.35, g.z), r = cam.scale * 0.1;
      if (x < -20 || x > cam.w + 20 || y < -20 || y > cam.h) continue;
      const on = 0.65 + 0.35 * Math.sin(time * 2.5 + i * 1.3);
      if (dark) { ctx.globalAlpha = 0.35 * on; ctx.fillStyle = g.color; ellipse(ctx, x, y, r * 2.8, r * 2.8); ctx.fill(); }
      ctx.globalAlpha = 1; ctx.fillStyle = g.color; ellipse(ctx, x, y, r, r * 1.15); ctx.fill();
      ctx.globalAlpha = 0.8; ctx.fillStyle = '#ffffff'; ellipse(ctx, x - r * 0.3, y - r * 0.35, r * 0.3, r * 0.3); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}
