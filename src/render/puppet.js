// Procedural hero puppets. Every hero is drawn from simple shapes in "unit space"
// (1 unit = the hero's hitbox diameter), posed from the simulation state: facing, walk
// cycle, packing, wind-up, throw, hit flash, frozen.

import { YS, ZS, TEAM, mix, ellipse } from './view.js';

export const LOOKS = {
  pip: { kind: 'penguin', body: '#2f3f5e', belly: '#f6faff', feet: '#ff9d2e' },
  bruno: { kind: 'yeti', body: '#dcebfa', belly: '#bfd3ec', feet: '#9fb9da' },
  fenna: { kind: 'fox', body: '#fbfdff', belly: '#ffffff', feet: '#3a4763' },
  knut: { kind: 'snowman', body: '#ffffff', belly: '#ffffff', feet: '#ffffff' },
  greta: { kind: 'reindeer', body: '#a9744a', belly: '#ecd6b8', feet: '#4a3323' },
  hoot: { kind: 'owl', body: '#eef2f8', belly: '#ffffff', feet: '#e8a33c' },
  bertha: { kind: 'walrus', body: '#9b705b', belly: '#c09680', feet: '#6d4c3d' },
  hazel: { kind: 'hare', body: '#d8c3aa', belly: '#fbf3e7', feet: '#b79f86' },
  mika: { kind: 'husky', body: '#6f7f9c', belly: '#f6f9ff', feet: '#e8eef8' },
  bucky: { kind: 'beaver', body: '#8a5836', belly: '#c79a6d', feet: '#4f3423' },
  lumi: { kind: 'lynx', body: '#c9b8a4', belly: '#f6efe4', feet: '#a8937c' },
  sunny: { kind: 'seal', body: '#8fa3bd', belly: '#e9f0f8', feet: '#64788f' },
};

const OUT = '#1d2a44';

// Draw one hero. `a` carries the animation inputs prepared by the renderer.
export function drawHero(ctx, cam, p, a, time) {
  const look = LOOKS[p.hero.id] || LOOKS.pip;
  const U = cam.scale * p.hero.r * 2;
  const sx = cam.X(a.x), sy = cam.Y(a.y);
  const lift = a.z * cam.scale * ZS;
  const team = TEAM[p.team];

  // shadow and team ring on the ground
  const sh = 1 / (1 + a.z * 0.35);
  ctx.fillStyle = 'rgba(30,55,105,0.28)';
  if (!a.noShadow) { ellipse(ctx, sx, sy, U * 0.52 * sh, U * 0.52 * sh * YS); ctx.fill(); }
  ctx.strokeStyle = team.main; ctx.lineWidth = Math.max(2, U * 0.07);
  ctx.globalAlpha = a.me ? 0.95 : 0.6;
  if (!a.noRing) { ellipse(ctx, sx, sy, U * 0.66, U * 0.66 * YS); ctx.stroke(); }
  if (a.me) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1, U * 0.025); ellipse(ctx, sx, sy, U * 0.76, U * 0.76 * YS); ctx.stroke(); }
  ctx.globalAlpha = 1;

  const flash = a.flash, ice = a.frozen ? 0.55 : 0;
  const T = (c) => { let o = c; if (ice) o = mix(o, '#8fd0ff', ice); if (flash > 0) o = mix(o, '#ffffff', flash * 0.85); return o; };

  const fx = Math.cos(a.face), fy = Math.sin(a.face);
  const moving = a.speed > 0.6 && !a.frozen;
  const walk = a.walk;
  const bob = moving ? Math.abs(Math.sin(walk)) * 0.07 : Math.sin(time * 2.3 + p.id) * 0.015;
  const back = fy < -0.3;

  ctx.save();
  ctx.translate(sx, sy - lift);
  if (a.alpha < 1) ctx.globalAlpha = a.alpha;
  ctx.scale(U, U);
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.lineWidth = 0.05; ctx.strokeStyle = OUT;

  // squash and stretch
  let sqx = 1, sqy = 1, rot = 0;
  if (a.slide) { sqx = 1.25; sqy = 0.62; rot = fx * 0.5; }
  else if (a.hitAge < 7) { const k = 1 - a.hitAge / 7; sqx = 1 + 0.12 * k; sqy = 1 - 0.1 * k; }
  else if (a.throwAge < 9) { const k = 1 - a.throwAge / 9; sqx = 1 - 0.05 * k; sqy = 1 + 0.06 * k; rot = fx * 0.12 * k; }
  else if (moving) rot = fx * 0.07;
  if (a.z > 0.05) { sqy *= 1.08; sqx *= 0.95; }

  // feet
  const stepA = moving ? Math.sin(walk) * 0.16 : 0;
  const footCol = T(look.feet);
  if (look.kind !== 'snowman') {
    for (const s of [-1, 1]) {
      const ox = -fy * 0.2 * s + fx * stepA * s, oy = fx * 0.2 * s * YS + fy * stepA * s * YS;
      const up = moving ? Math.max(0, Math.sin(walk + (s > 0 ? 0 : Math.PI))) * 0.07 : 0;
      ctx.fillStyle = footCol;
      ellipse(ctx, ox, oy - 0.03 - up - (a.z > 0.05 ? 0.1 : 0), 0.16, 0.1); ctx.fill(); ctx.stroke();
    }
  }

  ctx.translate(0, -bob);
  ctx.rotate(rot);
  ctx.scale(sqx, sqy);

  // hand positions: right hand throws
  const fsx = fx, fsy = fy * YS;                       // facing on screen
  const sideX = -fy, sideY = fx * 0.35;                // screen offset of the right shoulder
  const hands = [];
  for (const s of [1, -1]) {
    let hx = sideX * 0.46 * s, hy = -0.5 + sideY * 0.46 * s;
    const swing = moving ? Math.sin(walk + (s > 0 ? Math.PI : 0)) * 0.12 : 0;
    hx += fsx * swing; hy += fsy * swing;
    let ball = 0;
    if (s === 1) {
      if (a.charging) { const k = 0.35 + 0.65 * a.charge; hx += -fsx * 0.22 * k; hy += -fsy * 0.22 * k - 0.38 * k; ball = 0.1 + 0.16 * a.charge; }
      else if (a.windup >= 0) { const k = a.windup; hx += -fsx * 0.34 * k; hy += -fsy * 0.34 * k - 0.42 * k; ball = a.castBall ? 0.13 : 0; }
      else if (a.throwAge < 10) { const k = 1 - a.throwAge / 10; hx += fsx * 0.5 * k; hy += fsy * 0.5 * k - 0.12 * k; }
    } else if (a.both && a.windup >= 0) { const k = a.windup; hy -= 0.5 * k; hx *= 1 - 0.3 * k; }
    hands.push({ x: hx, y: hy, depth: fx * s, s, ball });
  }

  const drawArm = (h) => {
    const shx = sideX * 0.34 * h.s, shy = -0.66 + sideY * 0.34 * h.s;
    if (look.kind === 'snowman') {
      ctx.strokeStyle = '#5b4030'; ctx.lineWidth = 0.055;
      ctx.beginPath(); ctx.moveTo(shx, shy); ctx.lineTo(h.x, h.y); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x + 0.09 * h.s, h.y - 0.1); ctx.moveTo(h.x, h.y); ctx.lineTo(h.x - 0.02, h.y - 0.13); ctx.stroke();
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.05;
    } else {
      ctx.lineWidth = 0.21; ctx.strokeStyle = OUT;
      ctx.beginPath(); ctx.moveTo(shx, shy); ctx.lineTo(h.x, h.y); ctx.stroke();
      ctx.lineWidth = 0.12; ctx.strokeStyle = T(look.kind === 'yeti' ? '#c9dcf3' : look.body);
      ctx.beginPath(); ctx.moveTo(shx, shy); ctx.lineTo(h.x, h.y); ctx.stroke();
      ctx.lineWidth = 0.05; ctx.strokeStyle = OUT;
      ctx.fillStyle = T(look.kind === 'penguin' || look.kind === 'owl' ? look.body : look.kind === 'yeti' ? '#b3c9e6' : mix(look.body, '#000000', 0.12));
      ellipse(ctx, h.x, h.y, 0.1, 0.1); ctx.fill(); ctx.stroke();
    }
    if (h.ball > 0) {
      ctx.fillStyle = '#ffffff';
      ellipse(ctx, h.x + 0.02, h.y - h.ball * 0.7, h.ball, h.ball); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(150,190,235,0.6)';
      ellipse(ctx, h.x + 0.02 + h.ball * 0.25, h.y - h.ball * 0.5, h.ball * 0.5, h.ball * 0.45); ctx.fill();
    }
  };

  const bodyCol = T(look.body), bellyCol = T(look.belly);

  // --- things behind the body
  if (!back) drawTail(ctx, look, T, fx, fy, time, p.id);
  for (const h of hands) if (h.depth < 0) drawArm(h);

  // --- body
  if (look.kind === 'snowman') {
    ctx.fillStyle = bodyCol;
    ellipse(ctx, 0, -0.36, 0.48, 0.4); ctx.fill(); ctx.stroke();
    ellipse(ctx, 0, -0.84, 0.36, 0.31); ctx.fill(); ctx.stroke();
    if (!back) {
      ctx.fillStyle = T('#27324a');
      for (const by of [-0.95, -0.76, -0.5]) { ellipse(ctx, fx * 0.24, by, 0.04, 0.04); ctx.fill(); }
    }
    ctx.fillStyle = 'rgba(150,185,230,0.4)';
    ellipse(ctx, 0.18, -0.28, 0.2, 0.2); ctx.fill();
  } else {
    const wide = look.kind === 'walrus' ? 1.12 : look.kind === 'fox' || look.kind === 'hare' ? 0.86 : look.kind === 'yeti' ? 1.06 : look.kind === 'lynx' ? 0.9 : look.kind === 'beaver' || look.kind === 'seal' ? 1.06 : 1;
    ctx.fillStyle = bodyCol;
    if (look.kind === 'yeti') furBlob(ctx, 0, -0.56, 0.47 * wide, 0.56, 13, 0.06);
    else ellipse(ctx, 0, -0.55, 0.45 * wide, 0.55);
    ctx.fill(); ctx.stroke();
    if (fy > -0.55) {
      ctx.save();
      if (look.kind === 'yeti') furBlob(ctx, 0, -0.56, 0.45 * wide, 0.54, 13, 0.06); else ellipse(ctx, 0, -0.55, 0.43 * wide, 0.53);
      ctx.clip();
      ctx.fillStyle = bellyCol;
      ellipse(ctx, fx * 0.3, -0.46, 0.3 * wide * (1 - Math.abs(fx) * 0.25), 0.42); ctx.fill();
      if (look.kind === 'lynx' || look.kind === 'seal') {
        ctx.fillStyle = T(look.kind === 'lynx' ? '#9c866c' : '#6f849f');
        for (const [ox, oy] of [[-0.34, -0.7], [-0.3, -0.4], [0.33, -0.62], [0.3, -0.32], [-0.36, -0.55]]) { ellipse(ctx, ox, oy, 0.045, 0.035); ctx.fill(); }
      }
      if (look.kind === 'owl') {
        ctx.fillStyle = T('#b9c4d6');
        for (let i = 0; i < 7; i++) { ellipse(ctx, fx * 0.3 + ((i % 3) - 1) * 0.14, -0.62 + ((i / 3) | 0) * 0.17 + (i % 2) * 0.05, 0.035, 0.028); ctx.fill(); }
      }
      ctx.restore();
    }
  }
  if (back) drawTail(ctx, look, T, fx, fy, time, p.id);

  // --- scarf in the team colour
  const neckY = look.kind === 'snowman' ? -1.1 : -1.02;
  ctx.fillStyle = flash > 0 ? mix(team.main, '#ffffff', flash * 0.7) : team.main;
  ctx.beginPath(); ctx.ellipse(0, neckY, 0.36, 0.13, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // scarf tail streams behind
  const wv = Math.sin(time * 9 + p.id) * (moving ? 0.07 : 0.02);
  const tx = -fx * 0.3 - (moving ? fx * 0.25 : 0), ty = neckY + 0.14;
  ctx.beginPath(); ctx.moveTo(-fx * 0.26 - 0.07, neckY + 0.02); ctx.quadraticCurveTo(tx - 0.1, ty + 0.1 + wv, tx - 0.02, ty + 0.36 + wv); ctx.lineTo(tx + 0.14, ty + 0.33 - wv); ctx.quadraticCurveTo(tx + 0.1, ty + 0.1, -fx * 0.26 + 0.09, neckY + 0.04); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = flash > 0 ? '#ffffff' : team.dark;
  ctx.beginPath(); ctx.moveTo(tx - 0.03, ty + 0.25 + wv); ctx.lineTo(tx + 0.13, ty + 0.23 - wv); ctx.lineTo(tx + 0.14, ty + 0.33 - wv); ctx.lineTo(tx - 0.02, ty + 0.36 + wv); ctx.closePath(); ctx.fill();

  // --- head
  drawHead(ctx, look, T, fx, fy, back, time, p, team, a);

  for (const h of hands) if (h.depth >= 0) drawArm(h);
  ctx.restore();

  // --- overlays in screen space
  const top = sy - lift - U * 1.85;
  if (a.frozen) drawIce(ctx, sx, sy - lift, U, time);
  if (a.reflect) {
    ctx.save();
    const pulse = 1 + Math.sin(time * 14) * 0.03;
    const g = ctx.createRadialGradient(sx - U * 0.3, sy - lift - U * 1.1, U * 0.1, sx, sy - lift - U * 0.8, U * 1.15 * pulse);
    g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.6, 'rgba(160,225,255,0.14)'); g.addColorStop(1, 'rgba(120,200,255,0.5)');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(210,240,255,0.95)'; ctx.lineWidth = Math.max(2, U * 0.05);
    ellipse(ctx, sx, sy - lift - U * 0.8, U * 0.95 * pulse, U * 1.1 * pulse); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (a.shield) {
    const wob = Math.sin(time * 5 + p.id) * 0.03;
    ctx.save();
    const g = ctx.createRadialGradient(sx - U * 0.3, sy - lift - U * 1.15, U * 0.1, sx, sy - lift - U * 0.8, U * 1.2);
    g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(0.55, 'rgba(190,255,235,0.08)'); g.addColorStop(1, 'rgba(255,170,230,0.42)');
    ctx.fillStyle = g; ctx.strokeStyle = 'rgba(225,255,245,0.9)'; ctx.lineWidth = Math.max(1.5, U * 0.035);
    ellipse(ctx, sx, sy - lift - U * 0.8, U * (0.98 + wob), U * (1.12 - wob)); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = Math.max(2, U * 0.06); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(sx, sy - lift - U * 0.8, U * 0.8, U * 0.94, 0, Math.PI * 1.1, Math.PI * 1.35); ctx.stroke();
    ctx.restore();
  }
  if (a.rooted) {
    // sticky amber around the feet
    ctx.fillStyle = 'rgba(226,160,52,0.85)'; ctx.strokeStyle = '#8a5a12'; ctx.lineWidth = Math.max(1.5, U * 0.04);
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) { const t = i / 14 * Math.PI * 2, k = i % 2 ? 0.62 : 0.5; const X = sx + Math.cos(t) * U * k, Y = sy + Math.sin(t) * U * k * YS; i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }
    ctx.closePath(); ctx.globalAlpha = 0.8; ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,235,180,0.8)'; ellipse(ctx, sx - U * 0.2, sy + U * 0.1, U * 0.1, U * 0.05); ctx.fill();
  }
  if (a.invuln) {
    ctx.save(); ctx.globalAlpha = 0.5 + Math.sin(time * 12) * 0.25;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, U * 0.05); ctx.setLineDash([U * 0.2, U * 0.14]); ctx.lineDashOffset = -time * 40;
    ellipse(ctx, sx, sy - lift - U * 0.8, U * 0.85, U * 1.05); ctx.stroke();
    ctx.restore();
  }
  if (a.haste) {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = Math.max(1.5, U * 0.04);
    for (let i = 0; i < 3; i++) {
      const o = ((time * 3 + i * 0.33) % 1);
      ctx.globalAlpha = 1 - o;
      ctx.beginPath(); ctx.moveTo(sx - fx * U * (0.5 + o * 0.9), sy - lift - U * (0.3 + i * 0.4)); ctx.lineTo(sx - fx * U * (0.9 + o * 0.9), sy - lift - U * (0.3 + i * 0.4)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (a.slow && !a.frozen) {
    ctx.fillStyle = 'rgba(120,190,255,0.9)';
    for (let i = 0; i < 3; i++) {
      const o = (time * 0.9 + i / 3) % 1, ang = i * 2.1 + time;
      ctx.globalAlpha = 1 - o;
      flake(ctx, sx + Math.cos(ang) * U * 0.5, sy - lift - U * (1.5 - o * 1.2), U * 0.11);
    }
    ctx.globalAlpha = 1;
  }
  return top;
}

function furBlob(ctx, x, y, rx, ry, n, amp) {
  ctx.beginPath();
  for (let i = 0; i <= n * 2; i++) {
    const t = i / (n * 2) * Math.PI * 2;
    const k = 1 + (i % 2 ? amp : -amp * 0.4);
    const px = x + Math.cos(t) * rx * k, py = y + Math.sin(t) * ry * k;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  }
  ctx.closePath();
}

function drawTail(ctx, look, T, fx, fy, time, id) {
  const k = look.kind;
  const bx = -fx * 0.42, by = -0.34 - fy * 0.08;
  if (k === 'fox') {
    const w = Math.sin(time * 4 + id) * 0.06;
    ctx.fillStyle = T(look.body);
    ctx.beginPath(); ctx.moveTo(bx * 0.6, by + 0.12);
    ctx.quadraticCurveTo(bx - fx * 0.5 - 0.22, by + 0.2 + w, bx - fx * 0.52, by - 0.5 + w);
    ctx.quadraticCurveTo(bx - fx * 0.1 + 0.2, by - 0.3, bx * 0.6, by - 0.14); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = T('#3a4763');
    ellipse(ctx, bx - fx * 0.47, by - 0.4 + w, 0.1, 0.13); ctx.fill();
  } else if (k === 'husky') {
    const w = Math.sin(time * 7 + id) * 0.07;
    ctx.fillStyle = T(look.body);
    ctx.beginPath(); ctx.moveTo(bx * 0.6, by + 0.1);
    ctx.quadraticCurveTo(bx - fx * 0.42 - 0.1, by - 0.02 + w, bx - fx * 0.24 + w, by - 0.5);
    ctx.quadraticCurveTo(bx + fx * 0.05 + w, by - 0.42, bx * 0.8 + 0.1, by - 0.12); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = T('#ffffff'); ellipse(ctx, bx - fx * 0.16 + w, by - 0.4, 0.07, 0.1); ctx.fill();
  } else if (k === 'beaver') {
    ctx.fillStyle = T('#4f3423');
    ctx.save(); ctx.translate(bx * 1.25, by + 0.2); ctx.rotate(-fx * 0.5);
    ellipse(ctx, 0, 0, 0.17, 0.28); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = T('#2f1e13'); ctx.lineWidth = 0.025;
    ctx.beginPath(); for (const o of [-0.12, 0, 0.12]) { ctx.moveTo(-0.13, o - 0.06); ctx.lineTo(0.13, o + 0.06); ctx.moveTo(-0.13, o + 0.06); ctx.lineTo(0.13, o - 0.06); } ctx.stroke();
    ctx.restore(); ctx.strokeStyle = OUT; ctx.lineWidth = 0.05;
  } else if (k === 'lynx') {
    ctx.fillStyle = T(look.body); ellipse(ctx, bx, by, 0.1, 0.14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = T('#2b2420'); ellipse(ctx, bx - fx * 0.05, by - 0.08, 0.07, 0.06); ctx.fill();
  } else if (k === 'seal') {
    ctx.fillStyle = T(look.feet);
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(bx * 1.15, by + 0.24 + s * 0.06, 0.2, 0.07, s * 0.5, 0, 7); ctx.fill(); ctx.stroke(); }
  } else if (k === 'hare') {
    ctx.fillStyle = T('#ffffff'); ellipse(ctx, bx * 1.05, by + 0.06, 0.14, 0.14); ctx.fill(); ctx.stroke();
  } else if (k === 'reindeer') {
    ctx.fillStyle = T('#f3e6d2'); ellipse(ctx, bx, by, 0.1, 0.12); ctx.fill(); ctx.stroke();
  } else if (k === 'penguin') {
    ctx.fillStyle = T(look.body);
    ctx.beginPath(); ctx.moveTo(bx * 0.7, by + 0.2); ctx.lineTo(bx * 1.45, by + 0.32); ctx.lineTo(bx * 0.8, by + 0.02); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
}

function drawHead(ctx, look, T, fx, fy, back, time, p, team, a) {
  const k = look.kind;
  const hy = k === 'snowman' ? -1.34 : k === 'walrus' ? -1.2 : -1.3;
  const hr = k === 'yeti' ? 0.4 : k === 'walrus' ? 0.4 : k === 'snowman' ? 0.27 : 0.38;
  const hx = fx * 0.05;
  const bodyCol = T(look.body);
  const blink = ((time * 0.7 + p.id * 0.37) % 1) > 0.96 || a.frozen;
  const faceX = hx + fx * hr * 0.55, faceY = hy + 0.03 + Math.max(0, fy) * 0.03;
  const spread = hr * 0.42 * (1 - Math.abs(fx) * 0.45);

  // ears and horns that sit behind the head
  const ears = () => {
    if (k === 'fox') {
      for (const s of [-1, 1]) {
        const ex = hx + s * hr * 0.62 - fx * 0.05, ey = hy - hr * 0.62;
        ctx.fillStyle = bodyCol;
        ctx.beginPath(); ctx.moveTo(ex - 0.13, ey + 0.1); ctx.lineTo(ex + s * 0.05, ey - 0.34); ctx.lineTo(ex + 0.13, ey + 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = T('#3a4763');
        ctx.beginPath(); ctx.moveTo(ex - 0.04, ey - 0.14); ctx.lineTo(ex + s * 0.05, ey - 0.34); ctx.lineTo(ex + 0.07, ey - 0.12); ctx.closePath(); ctx.fill();
      }
    } else if (k === 'husky' || k === 'lynx') {
      for (const s of [-1, 1]) {
        const ex = hx + s * hr * 0.62 - fx * 0.05, ey = hy - hr * 0.62;
        ctx.fillStyle = bodyCol;
        ctx.beginPath(); ctx.moveTo(ex - 0.14, ey + 0.1); ctx.lineTo(ex + s * 0.04, ey - 0.27); ctx.lineTo(ex + 0.14, ey + 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (!back) { ctx.fillStyle = T(k === 'husky' ? '#f3b8b8' : '#f6efe4'); ctx.beginPath(); ctx.moveTo(ex - 0.06, ey + 0.04); ctx.lineTo(ex + s * 0.03, ey - 0.15); ctx.lineTo(ex + 0.06, ey + 0.04); ctx.closePath(); ctx.fill(); }
        if (k === 'lynx') { // ear tufts
          ctx.strokeStyle = T('#2b2420'); ctx.lineWidth = 0.05;
          ctx.beginPath(); ctx.moveTo(ex + s * 0.04, ey - 0.25); ctx.lineTo(ex + s * 0.09, ey - 0.45); ctx.stroke();
          ctx.strokeStyle = OUT;
        }
      }
    } else if (k === 'beaver') {
      for (const s of [-1, 1]) { ctx.fillStyle = bodyCol; ellipse(ctx, hx + s * hr * 0.78, hy - hr * 0.62, 0.11, 0.11); ctx.fill(); ctx.stroke(); }
    } else if (k === 'hare') {
      for (const s of [-1, 1]) {
        const ex = hx + s * hr * 0.4 - fx * 0.06, ey = hy - hr * 0.75;
        const bend = s > 0 ? Math.sin(time * 2.2 + p.id) * 0.06 + 0.12 : -0.05;
        ctx.fillStyle = bodyCol;
        ctx.beginPath(); ctx.moveTo(ex - 0.09, ey + 0.08); ctx.quadraticCurveTo(ex - 0.13 + bend, ey - 0.4, ex + bend * 1.6, ey - 0.66);
        ctx.quadraticCurveTo(ex + 0.16 + bend, ey - 0.36, ex + 0.09, ey + 0.08); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (!back) { ctx.fillStyle = T('#f3b8b8'); ctx.beginPath(); ctx.ellipse(ex + bend * 0.7, ey - 0.3, 0.035, 0.18, bend, 0, 7); ctx.fill(); }
      }
    } else if (k === 'reindeer') {
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.11;
      const antler = (s, col, w) => {
        ctx.strokeStyle = col; ctx.lineWidth = w;
        const ex = hx + s * hr * 0.5 - fx * 0.05, ey = hy - hr * 0.7;
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.quadraticCurveTo(ex + s * 0.2, ey - 0.18, ex + s * 0.16, ey - 0.46);
        ctx.moveTo(ex + s * 0.13, ey - 0.16); ctx.lineTo(ex + s * 0.32, ey - 0.28);
        ctx.moveTo(ex + s * 0.17, ey - 0.3); ctx.lineTo(ex + s * 0.02, ey - 0.42); ctx.stroke();
      };
      for (const s of [-1, 1]) { antler(s, OUT, 0.12); antler(s, T('#e7d3a8'), 0.055); }
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.05;
      for (const s of [-1, 1]) { ctx.fillStyle = bodyCol; ctx.beginPath(); ctx.ellipse(hx + s * hr * 0.95, hy - hr * 0.15, 0.13, 0.08, s * 0.5, 0, 7); ctx.fill(); ctx.stroke(); }
    } else if (k === 'owl') {
      for (const s of [-1, 1]) {
        ctx.fillStyle = bodyCol;
        ctx.beginPath(); ctx.moveTo(hx + s * hr * 0.3, hy - hr * 0.8); ctx.lineTo(hx + s * hr * 0.95, hy - hr * 1.25); ctx.lineTo(hx + s * hr * 0.9, hy - hr * 0.4); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (k === 'yeti') {
      for (const s of [-1, 1]) {
        ctx.fillStyle = T('#fff3d6');
        ctx.beginPath(); ctx.moveTo(hx + s * hr * 0.55, hy - hr * 0.7); ctx.quadraticCurveTo(hx + s * hr * 1.15, hy - hr * 0.95, hx + s * hr * 1.05, hy - hr * 1.45);
        ctx.quadraticCurveTo(hx + s * hr * 0.75, hy - hr * 1.05, hx + s * hr * 0.3, hy - hr * 0.85); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (k === 'walrus' || k === 'penguin') { /* no ears */ }
  };
  ears();

  ctx.fillStyle = bodyCol;
  if (k === 'yeti') furBlob(ctx, hx, hy, hr, hr * 0.95, 11, 0.07);
  else if (k === 'walrus') ellipse(ctx, hx, hy, hr * 1.08, hr * 0.92);
  else ellipse(ctx, hx, hy, hr, hr * 0.95);
  ctx.fill(); ctx.stroke();

  if (!back) {
    ctx.save();
    ellipse(ctx, hx, hy, hr * 0.97, hr * 0.92); ctx.clip();
    // face patches
    if (k === 'penguin') { ctx.fillStyle = T('#f6faff'); ellipse(ctx, faceX - spread * 0.9, faceY + 0.02, hr * 0.42, hr * 0.5); ctx.fill(); ellipse(ctx, faceX + spread * 0.9, faceY + 0.02, hr * 0.42, hr * 0.5); ctx.fill(); ellipse(ctx, faceX, faceY + hr * 0.4, hr * 0.5, hr * 0.4); ctx.fill(); }
    if (k === 'yeti') { ctx.fillStyle = T('#8fb0d8'); ellipse(ctx, faceX, faceY + 0.04, hr * 0.7, hr * 0.56); ctx.fill(); }
    if (k === 'reindeer') { ctx.fillStyle = T('#ecd6b8'); ellipse(ctx, faceX, faceY + hr * 0.42, hr * 0.5, hr * 0.38); ctx.fill(); }
    if (k === 'hare') { ctx.fillStyle = T('#fbf3e7'); ellipse(ctx, faceX, faceY + hr * 0.4, hr * 0.46, hr * 0.34); ctx.fill(); }
    if (k === 'owl') {
      for (const s of [-1, 1]) { ctx.fillStyle = T('#ffffff'); ellipse(ctx, faceX + s * spread * 1.15, faceY - 0.01, hr * 0.42, hr * 0.44); ctx.fill(); ctx.lineWidth = 0.03; ctx.strokeStyle = T('#aab6c8'); ctx.stroke(); }
      ctx.lineWidth = 0.05; ctx.strokeStyle = OUT;
    }
    if (k === 'walrus') { ctx.fillStyle = T('#d9b9a2'); ellipse(ctx, faceX - spread * 0.75, faceY + hr * 0.42, hr * 0.4, hr * 0.32); ctx.fill(); ctx.stroke(); ellipse(ctx, faceX + spread * 0.75, faceY + hr * 0.42, hr * 0.4, hr * 0.32); ctx.fill(); ctx.stroke(); }
    if (k === 'fox') { ctx.fillStyle = T('#ffffff'); ellipse(ctx, faceX, faceY + hr * 0.4, hr * 0.38, hr * 0.3); ctx.fill(); }
    if (k === 'husky') {
      ctx.fillStyle = T('#f6f9ff');
      ellipse(ctx, faceX, faceY + hr * 0.42, hr * 0.62, hr * 0.5); ctx.fill();
      for (const s of [-1, 1]) { ellipse(ctx, faceX + s * spread * 1.05, faceY - 0.02, hr * 0.3, hr * 0.36); ctx.fill(); }
    }
    if (k === 'beaver') { ctx.fillStyle = T('#c79a6d'); ellipse(ctx, faceX, faceY + hr * 0.42, hr * 0.56, hr * 0.4); ctx.fill(); }
    if (k === 'lynx') {
      ctx.fillStyle = T('#f6efe4'); ellipse(ctx, faceX, faceY + hr * 0.42, hr * 0.5, hr * 0.36); ctx.fill();
      ctx.strokeStyle = T('#2b2420'); ctx.lineWidth = 0.03;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(faceX + s * spread * 1.6, faceY + 0.02); ctx.lineTo(faceX + s * spread * 2.5, faceY + 0.1); ctx.moveTo(faceX + s * spread * 1.5, faceY + 0.08); ctx.lineTo(faceX + s * spread * 2.2, faceY + 0.18); ctx.stroke(); }
      ctx.strokeStyle = OUT; ctx.lineWidth = 0.05;
    }
    if (k === 'seal') { ctx.fillStyle = T('#e9f0f8'); for (const s of [-1, 1]) { ellipse(ctx, faceX + s * spread * 0.55, faceY + hr * 0.42, hr * 0.32, hr * 0.26); ctx.fill(); } }

    // eyes
    const er = k === 'owl' ? 0.085 : k === 'seal' ? 0.09 : k === 'snowman' ? 0.045 : 0.062;
    for (const s of [-1, 1]) {
      const ex = faceX + s * spread * (k === 'owl' ? 1.15 : 1), ey = faceY - (k === 'walrus' ? 0.08 : 0.02);
      if (blink) { ctx.lineWidth = 0.04; ctx.beginPath(); ctx.moveTo(ex - er, ey); ctx.lineTo(ex + er, ey); ctx.stroke(); ctx.lineWidth = 0.05; continue; }
      if (k === 'owl') { ctx.fillStyle = T('#ffc83d'); ellipse(ctx, ex, ey, er * 1.5, er * 1.5); ctx.fill(); }
      if (k === 'husky' || k === 'lynx') { ctx.fillStyle = T(k === 'husky' ? '#5ec8ff' : '#e9c95a'); ellipse(ctx, ex, ey, er * 1.35, er * 1.35); ctx.fill(); }
      ctx.fillStyle = T('#141b2e'); ellipse(ctx, ex, ey, er, er * 1.15); ctx.fill();
      ctx.fillStyle = '#ffffff'; ellipse(ctx, ex + er * 0.3, ey - er * 0.35, er * 0.36, er * 0.36); ctx.fill();
    }
    // angry brows while winding up
    if (a.windup >= 0 || a.charging) {
      ctx.lineWidth = 0.045;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(faceX + s * spread * 1.5, faceY - 0.14); ctx.lineTo(faceX + s * spread * 0.45, faceY - 0.07); ctx.stroke(); }
      ctx.lineWidth = 0.05;
    }
    ctx.restore();

    // noses, beaks, tusks (may stick out of the head)
    const nx = faceX + fx * 0.05, ny = faceY + hr * 0.36;
    if (k === 'penguin' || k === 'owl') {
      ctx.fillStyle = T(k === 'owl' ? '#e8a33c' : '#ff9d2e');
      ctx.beginPath(); ctx.moveTo(nx - 0.09, ny - 0.07); ctx.lineTo(nx + 0.09, ny - 0.07); ctx.lineTo(nx + fx * 0.1, ny + 0.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (k === 'snowman') {
      ctx.fillStyle = T('#ff8a2a');
      ctx.beginPath(); ctx.moveTo(nx - 0.01, faceY - 0.02); ctx.lineTo(nx + fx * 0.36 + 0.02, faceY + 0.07 + Math.max(0, fy) * 0.1); ctx.lineTo(nx, faceY + 0.09); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = T('#27324a');
      for (let i = -2; i <= 2; i++) { ellipse(ctx, faceX + i * 0.05, faceY + 0.15 + (2 - Math.abs(i)) * 0.012, 0.018, 0.018); ctx.fill(); }
    } else if (k === 'reindeer') {
      ctx.fillStyle = T('#ff4a4a'); ellipse(ctx, nx, ny + 0.02, 0.085, 0.075); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.7)'; ellipse(ctx, nx + 0.025, ny - 0.005, 0.025, 0.02); ctx.fill();
    } else if (k === 'fox' || k === 'hare' || k === 'yeti') {
      ctx.fillStyle = T(k === 'hare' ? '#e58a8a' : '#141b2e'); ellipse(ctx, nx, ny, 0.055, 0.045); ctx.fill();
      if (k === 'hare') { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.rect(nx - 0.045, ny + 0.06, 0.09, 0.08); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(nx, ny + 0.06); ctx.lineTo(nx, ny + 0.14); ctx.stroke(); }
      if (k === 'yeti') { ctx.fillStyle = '#ffffff'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(nx + s * 0.1 - 0.035, ny + 0.1); ctx.lineTo(nx + s * 0.1, ny + 0.2); ctx.lineTo(nx + s * 0.1 + 0.035, ny + 0.1); ctx.closePath(); ctx.fill(); ctx.stroke(); } }
    } else if (k === 'husky' || k === 'lynx' || k === 'beaver' || k === 'seal') {
      ctx.fillStyle = T(k === 'lynx' ? '#d98a7a' : '#141b2e'); ellipse(ctx, nx, ny - 0.01, 0.065, 0.05); ctx.fill();
      ctx.lineWidth = 0.03; ctx.beginPath(); ctx.moveTo(nx, ny + 0.03); ctx.lineTo(nx, ny + 0.08); ctx.stroke(); ctx.lineWidth = 0.05;
      if (k === 'beaver') { ctx.fillStyle = T('#fffbe8'); ctx.beginPath(); ctx.rect(nx - 0.07, ny + 0.07, 0.14, 0.13); ctx.fill(); ctx.lineWidth = 0.035; ctx.stroke(); ctx.beginPath(); ctx.moveTo(nx, ny + 0.07); ctx.lineTo(nx, ny + 0.2); ctx.stroke(); ctx.lineWidth = 0.05; }
      if (k === 'husky') { ctx.fillStyle = T('#ff8fa3'); ctx.beginPath(); ctx.ellipse(nx + fx * 0.02, ny + 0.13, 0.045, 0.06, 0, 0, 7); ctx.fill(); ctx.lineWidth = 0.025; ctx.stroke(); ctx.lineWidth = 0.05; }
      if (k === 'seal' || k === 'lynx') { // whiskers
        ctx.lineWidth = 0.018; ctx.beginPath();
        for (const s of [-1, 1]) for (const o of [0, 0.05]) { ctx.moveTo(nx + s * 0.1, ny + 0.06 + o); ctx.lineTo(nx + s * 0.28, ny + 0.02 + o * 1.8); }
        ctx.stroke(); ctx.lineWidth = 0.05;
      }
    } else if (k === 'walrus') {
      ctx.fillStyle = T('#141b2e'); ellipse(ctx, nx, ny - 0.03, 0.06, 0.045); ctx.fill();
      ctx.fillStyle = T('#fffbe8');
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(nx + s * 0.12 - 0.04, ny + 0.1); ctx.quadraticCurveTo(nx + s * 0.14, ny + 0.36, nx + s * 0.1 + fx * 0.04, ny + 0.42); ctx.quadraticCurveTo(nx + s * 0.18, ny + 0.3, nx + s * 0.12 + 0.045, ny + 0.1); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
  }

  // hats
  const band = a.flash > 0 ? '#ffffff' : team.main;
  if (k === 'snowman') {
    ctx.fillStyle = T('#27324a');
    ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.78, hr * 1.25, hr * 0.32, 0, 0, 7); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.rect(hx - hr * 0.78, hy - hr * 2.15, hr * 1.56, hr * 1.4); ctx.fill(); ctx.stroke();
    ctx.fillStyle = band; ctx.fillRect(hx - hr * 0.78, hy - hr * 1.15, hr * 1.56, hr * 0.32);
    ctx.beginPath(); ctx.ellipse(hx, hy - hr * 2.15, hr * 0.78, hr * 0.2, 0, 0, 7); ctx.fillStyle = T('#34425f'); ctx.fill(); ctx.stroke();
  } else if (k === 'walrus' || k === 'penguin') {
    // beanie with pom-pom
    ctx.fillStyle = band;
    ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.45, hr * 1.0, hr * 0.72, 0, Math.PI, 0); ctx.quadraticCurveTo(hx, hy - hr * 0.2, hx - hr, hy - hr * 0.45); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ellipse(ctx, hx, hy - hr * 1.2, hr * 0.26, hr * 0.26); ctx.fill(); ctx.stroke();
    ctx.fillStyle = a.flash > 0 ? '#ffffff' : team.dark; ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.42, hr * 1.0, hr * 0.2, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (k === 'fox') {
    // goggles pushed up on the forehead
    if (!back) { ctx.fillStyle = band; ctx.beginPath(); ctx.roundRect(hx + fx * 0.1 - hr * 0.6, hy - hr * 0.62, hr * 1.2, hr * 0.28, 0.05); ctx.fill(); ctx.stroke(); }
  } else if (k === 'beaver') {
    // builder's helmet
    ctx.fillStyle = band;
    ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.42, hr * 0.92, hr * 0.78, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = a.flash > 0 ? '#ffffff' : team.light; ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.8, hr * 0.17, hr * 0.42, 0, 0, 7); ctx.fill();
    ctx.fillStyle = a.flash > 0 ? '#ffffff' : team.dark; ctx.beginPath(); ctx.ellipse(hx + fx * 0.08, hy - hr * 0.4, hr * 1.12, hr * 0.17, 0, 0, 7); ctx.fill(); ctx.stroke();
  } else if (k === 'seal') {
    // beret with a pom-pom
    ctx.fillStyle = band; ctx.beginPath(); ctx.ellipse(hx - fx * 0.06, hy - hr * 0.82, hr * 0.72, hr * 0.34, -fx * 0.2, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff'; ellipse(ctx, hx - fx * 0.08, hy - hr * 1.14, hr * 0.17, hr * 0.17); ctx.fill(); ctx.stroke();
  } else if (k === 'husky' || k === 'lynx') {
    // headband across the forehead
    ctx.save(); ellipse(ctx, hx, hy, hr * 0.97, hr * 0.92); ctx.clip();
    ctx.fillStyle = band; ctx.beginPath(); ctx.ellipse(hx, hy - hr * 0.5, hr * 1.05, hr * 0.16, 0, 0, 7); ctx.fill(); ctx.lineWidth = 0.035; ctx.stroke();
    ctx.restore(); ctx.lineWidth = 0.05;
  } else if (k === 'owl' || k === 'hare' || k === 'reindeer' || k === 'yeti') {
    // ear muffs
    for (const s of [-1, 1]) { ctx.fillStyle = band; ellipse(ctx, hx + s * hr * 0.98, hy + 0.02, 0.1, 0.14); ctx.fill(); ctx.stroke(); }
    ctx.lineWidth = 0.06; ctx.strokeStyle = a.flash > 0 ? '#ffffff' : team.dark;
    ctx.beginPath(); ctx.ellipse(hx, hy, hr * 1.0, hr * 1.02, 0, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
    ctx.lineWidth = 0.05; ctx.strokeStyle = OUT;
  }
}

function drawIce(ctx, x, y, U, time) {
  ctx.save();
  const w = U * 0.86, h = U * 2.0;
  const pts = [[-w, 0], [-w * 0.9, -h * 0.7], [-w * 0.35, -h], [w * 0.5, -h * 0.94], [w, -h * 0.6], [w * 0.92, 0]];
  ctx.beginPath(); pts.forEach(([px, py], i) => (i ? ctx.lineTo(x + px, y + py) : ctx.moveTo(x + px, y + py))); ctx.closePath();
  const g = ctx.createLinearGradient(x - w, y - h, x + w, y);
  g.addColorStop(0, 'rgba(230,248,255,0.75)'); g.addColorStop(0.5, 'rgba(140,205,255,0.42)'); g.addColorStop(1, 'rgba(90,160,235,0.6)');
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = 'rgba(235,250,255,0.95)'; ctx.lineWidth = Math.max(2, U * 0.045); ctx.lineJoin = 'round'; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = Math.max(1.5, U * 0.03);
  ctx.beginPath(); ctx.moveTo(x - w * 0.35, y - h); ctx.lineTo(x - w * 0.1, y - h * 0.3); ctx.lineTo(x + w * 0.5, y - h * 0.94); ctx.moveTo(x - w * 0.1, y - h * 0.3); ctx.lineTo(x - w * 0.2, y); ctx.stroke();
  const tw = (Math.sin(time * 6) + 1) / 2;
  ctx.fillStyle = `rgba(255,255,255,${0.5 + tw * 0.5})`;
  star(ctx, x - w * 0.5, y - h * 0.75, U * 0.12);
  star(ctx, x + w * 0.55, y - h * 0.35, U * 0.08);
  ctx.restore();
}

export function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, k = i % 2 ? 0.3 : 1; const px = x + Math.cos(a) * r * k, py = y + Math.sin(a) * r * k; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.closePath(); ctx.fill();
}

export function flake(ctx, x, y, r) {
  ctx.save(); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = Math.max(1, r * 0.28); ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r); ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  ctx.stroke(); ctx.restore();
}

// A knocked-out hero is a little snowman until the respawn.
export function drawSnowman(ctx, cam, p, x, y, time, sec) {
  const U = cam.scale * p.hero.r * 2, sx = cam.X(x), sy = cam.Y(y), team = TEAM[p.team];
  ctx.fillStyle = 'rgba(30,55,105,0.22)'; ellipse(ctx, sx, sy, U * 0.5, U * 0.5 * YS); ctx.fill();
  ctx.save(); ctx.translate(sx, sy); ctx.scale(U, U);
  ctx.lineWidth = 0.05; ctx.strokeStyle = '#6f8fb5'; ctx.lineJoin = 'round';
  ctx.fillStyle = '#ffffff';
  ellipse(ctx, 0, -0.28, 0.42, 0.32); ctx.fill(); ctx.stroke();
  ellipse(ctx, 0, -0.72, 0.3, 0.26); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#27324a'; ctx.lineWidth = 0.04; ctx.lineCap = 'round';
  for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 0.11 - 0.04, -0.8); ctx.lineTo(s * 0.11 + 0.04, -0.72); ctx.moveTo(s * 0.11 + 0.04, -0.8); ctx.lineTo(s * 0.11 - 0.04, -0.72); ctx.stroke(); }
  ctx.fillStyle = team.main; ctx.strokeStyle = '#1d2a44'; ctx.lineWidth = 0.045;
  ctx.beginPath(); ctx.ellipse(0, -0.5, 0.3, 0.09, 0, 0, 7); ctx.fill(); ctx.stroke();
  ctx.restore();
  if (sec > 0) {
    ctx.font = `700 ${Math.round(U * 0.42)}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = Math.max(3, U * 0.08); ctx.strokeStyle = 'rgba(20,35,65,0.85)'; ctx.fillStyle = '#ffffff';
    ctx.strokeText(String(Math.ceil(sec)), sx, sy - U * 1.25); ctx.fillText(String(Math.ceil(sec)), sx, sy - U * 1.25);
  }
  void time;
}
