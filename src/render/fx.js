// Particles, ground rings and floating texts. All positions are in world units.

import { YS, ZS, ellipse } from './view.js';
import { star } from './puppet.js';

export class Fx {
  constructor() { this.parts = []; this.rings = []; this.texts = []; }
  clear() { this.parts.length = 0; this.rings.length = 0; this.texts.length = 0; }

  // kind: 'puff' soft white blob, 'spark' star, 'shard' ice chip, 'dot' coloured confetti, 'steam'
  add(kind, x, y, z, vx, vy, vz, life, size, color = '#ffffff', grav = 0) {
    if (this.parts.length > 900) this.parts.shift();
    this.parts.push({ kind, x, y, z, vx, vy, vz, life, max: life, size, color, grav, rot: Math.random() * 7, vr: (Math.random() - 0.5) * 8 });
  }

  burst(x, y, z, n, speed, size, opts = {}) {
    const kind = opts.kind || 'puff', color = opts.color || '#ffffff', life = opts.life || 0.5, up = opts.up ?? 2, grav = opts.grav ?? (kind === 'puff' ? 3 : 9);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.35 + Math.random() * 0.65);
      this.add(kind, x, y, z, Math.cos(a) * s, Math.sin(a) * s, up * (0.3 + Math.random()), life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.7), color, grav);
    }
  }

  // directed spray, e.g. snow kicked up behind something
  spray(x, y, z, ang, spread, n, speed, size, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = ang + (Math.random() - 0.5) * spread, s = speed * (0.4 + Math.random() * 0.6);
      this.add(opts.kind || 'puff', x, y, z, Math.cos(a) * s, Math.sin(a) * s, (opts.up ?? 1.5) * Math.random(), (opts.life || 0.45) * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.7), opts.color || '#ffffff', opts.grav ?? 3);
    }
  }

  ring(x, y, r0, r1, life, color = 'rgba(255,255,255,', width = 0.12) { this.rings.push({ x, y, r0, r1, life, max: life, color, width }); }

  text(x, y, z, str, color = '#ffffff', size = 1, life = 0.9) {
    if (this.texts.length > 60) this.texts.shift();
    this.texts.push({ x: x + (Math.random() - 0.5) * 0.5, y, z, str, color, size, life, max: life, vx: (Math.random() - 0.5) * 0.8 });
  }

  update(dt) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts[i] = this.parts[this.parts.length - 1]; this.parts.pop(); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vz -= p.grav * dt;
      if (p.kind === 'puff' || p.kind === 'steam') { const k = Math.exp(-3.5 * dt); p.vx *= k; p.vy *= k; }
      if (p.z < 0) { p.z = 0; p.vz = p.kind === 'dot' || p.kind === 'shard' ? -p.vz * 0.35 : 0; p.vx *= 0.7; p.vy *= 0.7; }
      p.rot += p.vr * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].life -= dt; if (this.rings[i].life <= 0) this.rings.splice(i, 1); }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt; t.z += 1.7 * dt * (t.life / t.max + 0.3); t.x += t.vx * dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }

  drawRings(ctx, cam) {
    for (const r of this.rings) {
      const t = 1 - r.life / r.max, e = 1 - (1 - t) * (1 - t);
      const rad = (r.r0 + (r.r1 - r.r0) * e) * cam.scale;
      ctx.strokeStyle = r.color + (1 - t).toFixed(3) + ')';
      ctx.lineWidth = Math.max(1.5, r.width * cam.scale * (1 - t * 0.6));
      ellipse(ctx, cam.X(r.x), cam.Y(r.y), rad, rad * YS); ctx.stroke();
    }
  }

  drawParts(ctx, cam) {
    for (const p of this.parts) {
      const t = p.life / p.max;
      const x = cam.X(p.x), y = cam.Y(p.y, p.z);
      if (x < -40 || x > cam.w + 40 || y < -40 || y > cam.h + 40) continue;
      const s = p.size * cam.scale;
      if (p.kind === 'puff') {
        ctx.globalAlpha = Math.min(1, t * 1.6) * 0.9;
        ctx.fillStyle = p.color;
        ellipse(ctx, x, y, s * (1.5 - t * 0.6), s * (1.5 - t * 0.6) * 0.85); ctx.fill();
      } else if (p.kind === 'steam') {
        ctx.globalAlpha = t * 0.45; ctx.fillStyle = p.color;
        ellipse(ctx, x, y, s * (2 - t), s * (2 - t)); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.globalAlpha = Math.min(1, t * 2); ctx.fillStyle = p.color; star(ctx, x, y, s * (0.5 + t));
      } else if (p.kind === 'shard') {
        ctx.globalAlpha = Math.min(1, t * 2); ctx.fillStyle = p.color;
        ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
        ctx.beginPath(); ctx.moveTo(-s, s * 0.5); ctx.lineTo(0, -s); ctx.lineTo(s * 0.8, s * 0.6); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.restore();
      } else {
        ctx.globalAlpha = Math.min(1, t * 2); ctx.fillStyle = p.color;
        ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.fillRect(-s, -s * 0.5, s * 2, s); ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
  }

  drawTexts(ctx, cam) {
    ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    for (const t of this.texts) {
      const k = t.life / t.max;
      const pop = k > 0.85 ? 1 + (k - 0.85) * 4 : 1;
      const px = Math.round(cam.scale * 0.42 * t.size * pop);
      ctx.font = `800 ${px}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.globalAlpha = Math.min(1, k * 2.5);
      const x = cam.X(t.x), y = cam.Y(t.y, t.z);
      ctx.lineWidth = Math.max(3, px * 0.22); ctx.strokeStyle = 'rgba(16,28,56,0.9)';
      ctx.strokeText(t.str, x, y); ctx.fillStyle = t.color; ctx.fillText(t.str, x, y);
    }
    ctx.globalAlpha = 1;
  }
}

// Screen-space snowfall in two layers.
export class Snowfall {
  constructor(n = 110) {
    this.f = [];
    for (let i = 0; i < n; i++) this.f.push({ x: Math.random(), y: Math.random(), s: 0.4 + Math.random() * 1.2, d: Math.random() * 7, layer: i % 3 === 0 ? 1 : 0 });
  }
  draw(ctx, cam, time, camX, camY) {
    ctx.fillStyle = '#ffffff';
    for (const f of this.f) {
      const par = f.layer ? 0.9 : 0.4;
      let x = (f.x + Math.sin(time * 0.6 + f.d) * 0.012 + time * 0.012 * f.s - camX * par * 0.012) % 1;
      let y = (f.y + time * (0.05 + f.s * 0.05) - camY * par * 0.02) % 1;
      if (x < 0) x += 1; if (y < 0) y += 1;
      const r = (f.layer ? 2.4 : 1.4) * f.s * cam.h / 900;
      ctx.globalAlpha = f.layer ? 0.75 : 0.5;
      ctx.beginPath(); ctx.arc(x * cam.w, y * cam.h, r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

export { ZS };
