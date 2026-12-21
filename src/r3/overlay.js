// What is drawn flat on top of the 3D picture: health bars, names, damage numbers, emotes,
// the cursor and the hit box view. A transparent 2D canvas over the WebGL canvas.

import { TEAM_CSS as TEAM } from './mat.js';
import { BASIC } from '../sim/heroes.js';
import { MAP } from '../sim/map.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const S = { x: 0, y: 0, visible: true };

export class Overlay {
  constructor(glCanvas) {
    const cv = this.cv = document.createElement('canvas');
    cv.id = 'overlay';
    cv.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:5';
    glCanvas.after(cv);
    this.ctx = cv.getContext('2d');
  }

  resize(w, h) { if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } }
  clear() { this.ctx.setTransform(1, 0, 0, 1, 0, 0); this.ctx.clearRect(0, 0, this.cv.width, this.cv.height); }

  // tops: Map player id -> height of the head above the ground (world units)
  bars(world, me, cam, tops) {
    const ctx = this.ctx, u = cam.scale;
    ctx.textAlign = 'center';
    for (const p of world.players) {
      if (!p.alive || p._hidden || p.stuck) continue;
      cam.toScreen(p._rx, p._ry, (p.z || 0) + (tops.get(p.id) || 2) + 0.25, S);
      if (!S.visible) continue;
      const x = S.x, y = S.y;
      const w = u * 1.3, h = Math.max(5, u * 0.15);
      const isMe = me && p.id === me.id, ally = me && p.team === me.team;
      const f = clamp(p.hp / p.hero.hp, 0, 1);
      ctx.fillStyle = 'rgba(10,18,40,0.85)';
      ctx.beginPath(); ctx.roundRect(x - w / 2 - 2, y - h - 2, w + 4, h + 4, 4); ctx.fill();
      ctx.fillStyle = isMe ? '#7dff9b' : ally || !me ? TEAM[p.team].main : (p.team ? '#ff6a4a' : '#5aa8ff');
      ctx.beginPath(); ctx.roundRect(x - w / 2, y - h, w * f, h, 3); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.fillRect(x - w / 2, y - h, w * f, h * 0.4);
      if (p.shieldT > 0) { ctx.strokeStyle = '#eafff7'; ctx.lineWidth = Math.max(1.5, h * 0.28); ctx.beginPath(); ctx.roundRect(x - w / 2 - 1, y - h - 1, w + 2, h + 2, 4); ctx.stroke(); }
      ctx.fillStyle = 'rgba(10,18,40,0.6)';
      for (let v = 25; v < p.hero.hp; v += 25) ctx.fillRect(x - w / 2 + w * v / p.hero.hp - 0.75, y - h, 1.5, h);
      const px = Math.max(10, Math.round(u * 0.28));
      ctx.font = `700 ${px}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.lineWidth = Math.max(2.5, px * 0.24); ctx.strokeStyle = 'rgba(10,18,40,0.9)'; ctx.lineJoin = 'round';
      ctx.strokeText(p.name, x, y - h - px * 0.42); ctx.fillStyle = isMe ? '#ffffff' : TEAM[p.team].light; ctx.fillText(p.name, x, y - h - px * 0.42);
      if (p.charging) {
        const c = clamp(p.charge / BASIC.chargeMax, 0, 1);
        ctx.fillStyle = 'rgba(10,18,40,0.85)'; ctx.fillRect(x - w / 2 - 1, y + 2, w + 2, h * 0.7 + 2);
        ctx.fillStyle = c >= 1 ? '#ffd95e' : '#ffffff'; ctx.fillRect(x - w / 2, y + 3, w * c, h * 0.7);
      }
    }
  }

  // small bar over something that can be destroyed (cannon), or a countdown over a snowman
  bar(cam, x, y, z, f, color) {
    cam.toScreen(x, y, z, S);
    const ctx = this.ctx, u = cam.scale, w = u * 1.0, h = Math.max(4, u * 0.11);
    ctx.fillStyle = 'rgba(10,18,40,0.85)'; ctx.fillRect(S.x - w / 2 - 1, S.y - 1, w + 2, h + 2);
    ctx.fillStyle = color; ctx.fillRect(S.x - w / 2, S.y, w * clamp(f, 0, 1), h);
  }
  label(cam, x, y, z, str, color = '#ffffff', size = 0.42) {
    cam.toScreen(x, y, z, S);
    const ctx = this.ctx, px = Math.round(cam.scale * size);
    ctx.textAlign = 'center'; ctx.font = `800 ${px}px "Trebuchet MS", system-ui, sans-serif`; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(3, px * 0.22); ctx.strokeStyle = 'rgba(10,18,40,0.9)';
    ctx.strokeText(str, S.x, S.y); ctx.fillStyle = color; ctx.fillText(str, S.x, S.y);
  }

  texts(fx, cam) {
    const ctx = this.ctx;
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const t of fx.texts) {
      const k = t.life / t.max, pop = k > 0.85 ? 1 + (k - 0.85) * 4 : 1;
      const px = Math.round(cam.scale * 0.46 * t.size * pop);
      cam.toScreen(t.x, t.y, t.z, S);
      ctx.font = `800 ${px}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.lineWidth = Math.max(3, px * 0.22); ctx.strokeStyle = 'rgba(12,22,48,0.92)';
      ctx.strokeText(t.str, S.x, S.y); ctx.fillStyle = t.color; ctx.fillText(t.str, S.x, S.y);
    }
    ctx.globalAlpha = 1;
  }

  emotes(world, emotes, cam, tops, dt) {
    const ctx = this.ctx, u = cam.scale;
    for (const [id, e] of emotes) {
      const p = world.byId.get(id);
      e.t -= dt;
      if (e.t <= 0 || !p || p._hidden) { emotes.delete(id); continue; }
      const pop = Math.min(1, (2.2 - e.t) * 7), out = Math.min(1, e.t * 4), s = u * 0.62 * pop * out;
      cam.toScreen(p._rx, p._ry, (p.z || 0) + (tops.get(id) || 2) + 0.9, S);
      const x = S.x + u * 0.8, y = S.y + Math.sin(e.t * 9) * u * 0.04;
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1d2a44'; ctx.lineWidth = Math.max(2, u * 0.05); ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x - s * 0.55, y + s * 0.6); ctx.lineTo(x - s * 1.05, y + s * 1.25); ctx.lineTo(x - s * 0.1, y + s * 0.88); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.92, 0, 0, 7); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - s * 0.5, y + s * 0.55); ctx.lineTo(x - s * 0.82, y + s * 0.98); ctx.lineTo(x - s * 0.12, y + s * 0.8); ctx.closePath(); ctx.fill();
      drawEmote(ctx, e.k, x, y, s * 0.72);
    }
  }

  // red when badly hurt, blue when frozen, grey while knocked out
  screen(me, time, w, h) {
    const ctx = this.ctx;
    if (me && me.alive && me.hp < me.hero.hp * 0.3) {
      const a = 0.3 + 0.14 * Math.sin(time * 6), g = ctx.createRadialGradient(w / 2, h / 2, h * 0.42, w / 2, h / 2, h * 0.98);
      g.addColorStop(0, 'rgba(225,50,60,0)'); g.addColorStop(1, 'rgba(225,50,60,' + a.toFixed(3) + ')');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    }
    if (me && me.alive && me.frozen) { ctx.fillStyle = 'rgba(150,210,255,0.16)'; ctx.fillRect(0, 0, w, h); }
    if (me && !me.alive) { ctx.fillStyle = 'rgba(20,35,70,0.2)'; ctx.fillRect(0, 0, w, h); }
  }

  reticle(me, mouse, scale, hitMark, hitBig) {
    if (!mouse || !mouse.inside) return;
    const ctx = this.ctx, x = mouse.sx, y = mouse.sy, r = Math.max(9, scale * 0.22);
    const cross = () => { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.moveTo(x - r * 1.7, y); ctx.lineTo(x - r * 0.5, y); ctx.moveTo(x + r * 0.5, y); ctx.lineTo(x + r * 1.7, y); ctx.moveTo(x, y - r * 1.7); ctx.lineTo(x, y - r * 0.5); ctx.moveTo(x, y + r * 0.5); ctx.lineTo(x, y + r * 1.7); ctx.stroke(); };
    ctx.lineWidth = Math.max(2, r * 0.3); ctx.strokeStyle = 'rgba(10,18,40,0.8)'; cross();
    ctx.lineWidth = Math.max(1.2, r * 0.14); ctx.strokeStyle = me && me.charging && me.charge >= BASIC.chargeMax ? '#ffd95e' : '#ffffff'; cross();
    if (hitMark > 0) {
      const k = hitMark, a = r * (1.1 + (1 - k) * 0.7), b = a + r * (hitBig ? 1.3 : 0.9);
      for (const [w, c] of [[r * 0.5, 'rgba(10,18,40,' + (k * 0.8).toFixed(2) + ')'], [r * 0.26, hitBig ? 'rgba(255,217,94,' + k.toFixed(2) + ')' : 'rgba(255,255,255,' + k.toFixed(2) + ')']]) {
        ctx.lineWidth = w; ctx.strokeStyle = c; ctx.lineCap = 'round'; ctx.beginPath();
        for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { ctx.moveTo(x + dx * a, y + dy * a); ctx.lineTo(x + dx * b, y + dy * b); }
        ctx.stroke();
      }
    }
  }

  // F3: the real hit boxes, projected onto the ground
  debug(world, cam) {
    const ctx = this.ctx;
    ctx.lineWidth = 1.5;
    const circ = (x, y, r, col) => { ctx.strokeStyle = col; ctx.beginPath(); for (let i = 0; i <= 28; i++) { const a = i / 28 * Math.PI * 2; cam.toScreen(x + Math.cos(a) * r, y + Math.sin(a) * r, 0.02, S); i ? ctx.lineTo(S.x, S.y) : ctx.moveTo(S.x, S.y); } ctx.stroke(); };
    for (const c of MAP.circles) circ(c.x, c.y, c.r, '#ff00ff');
    for (const b of MAP.boxes) {
      const c = Math.cos(b.ang), s = Math.sin(b.ang);
      ctx.strokeStyle = '#ff00ff'; ctx.beginPath();
      [[-b.hw, -b.hh], [b.hw, -b.hh], [b.hw, b.hh], [-b.hw, b.hh]].forEach(([lx, ly], i) => { cam.toScreen(b.x + lx * c - ly * s, b.y + lx * s + ly * c, 0.02, S); i ? ctx.lineTo(S.x, S.y) : ctx.moveTo(S.x, S.y); });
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
