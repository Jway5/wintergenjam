// Particles, ground rings and floating texts. The simulation side (add / burst / spray / ring /
// text) is what events.js talks to; drawing happens in one point-sprite draw call.

import * as THREE from 'three';
import { canvasTexture } from './mat.js';

const KINDS = { puff: 0, steam: 1, spark: 2, shard: 3, dot: 4, flame: 5, flake: 6, glow: 7 };
const MAX = 1400;
const colorCache = new Map();
export function cssColor(str) {
  let c = colorCache.get(str);
  if (!c) {
    const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(str);
    c = m ? new THREE.Color(+m[1] / 255, +m[2] / 255, +m[3] / 255) : new THREE.Color(str);
    if (m) c.convertSRGBToLinear();
    colorCache.set(str, c);
  }
  return c;
}

// 4 x 2 atlas of sprite shapes
function atlas() {
  return canvasTexture(512, (c) => {
    const cell = (i, draw) => { c.save(); c.translate((i % 4) * 128 + 64, ((i / 4) | 0) * 128 + 64); draw(); c.restore(); };
    const soft = (r, stops) => { const g = c.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([o, a]) => g.addColorStop(o, `rgba(255,255,255,${a})`)); c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); };
    cell(0, () => { soft(60, [[0, 1], [0.55, 0.85], [0.85, 0.3], [1, 0]]); });                                  // puff
    cell(1, () => { soft(60, [[0, 0.55], [0.6, 0.25], [1, 0]]); });                                             // steam
    cell(2, () => { soft(58, [[0, 1], [0.12, 0.8], [0.4, 0.14], [1, 0]]); c.fillStyle = '#fff'; for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, -5); c.lineTo(58, 0); c.lineTo(0, 5); c.fill(); } }); // spark
    cell(3, () => { c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-34, 30); c.lineTo(-4, -52); c.lineTo(40, 34); c.closePath(); c.fill(); c.fillStyle = 'rgba(160,200,255,0.55)'; c.beginPath(); c.moveTo(-34, 30); c.lineTo(-4, -52); c.lineTo(-2, 32); c.closePath(); c.fill(); }); // shard
    cell(4, () => { c.fillStyle = '#fff'; c.beginPath(); c.roundRect(-44, -24, 88, 48, 8); c.fill(); });      // confetti
    cell(5, () => { const g = c.createRadialGradient(0, 14, 0, 0, 0, 60); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(0, -60); c.bezierCurveTo(40, -10, 44, 30, 0, 54); c.bezierCurveTo(-44, 30, -40, -10, 0, -60); c.fill(); }); // flame
    cell(6, () => { c.strokeStyle = '#fff'; c.lineWidth = 9; c.lineCap = 'round'; for (let k = 0; k < 3; k++) { c.rotate(Math.PI / 3); c.beginPath(); c.moveTo(-50, 0); c.lineTo(50, 0); c.stroke(); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 30, 0); c.lineTo(s * 44, 14); c.moveTo(s * 30, 0); c.lineTo(s * 44, -14); c.stroke(); } } }); // snowflake
    cell(7, () => { soft(62, [[0, 1], [0.25, 0.5], [0.6, 0.12], [1, 0]]); });                                   // glow
  });
}

export class Fx {
  constructor() {
    this.parts = []; this.rings = []; this.texts = [];
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3);
    this.aCol = new THREE.BufferAttribute(new Float32Array(MAX * 4), 4);
    this.aMisc = new THREE.BufferAttribute(new Float32Array(MAX * 3), 3); // size, kind, rotation
    for (const a of [this.aPos, this.aCol, this.aMisc]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos); geo.setAttribute('aCol', this.aCol); geo.setAttribute('aMisc', this.aMisc);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: atlas() }, uPx: { value: 600 }, uTint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: `uniform float uPx; attribute vec4 aCol; attribute vec3 aMisc; varying vec4 vCol; varying vec2 vCell; varying float vRot; varying float vAdd;
        void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv;
          gl_PointSize = aMisc.x * uPx / - mv.z; vCol = aCol; float k = aMisc.y; vAdd = step( 1.5, k ) * ( 1.0 - step( 2.5, k ) ) + step( 4.5, k ) * ( 1.0 - step( 5.5, k ) ) + step( 6.5, k );
          vCell = vec2( mod( k, 4.0 ), floor( k / 4.0 ) ); vRot = aMisc.z; }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uTint; varying vec4 vCol; varying vec2 vCell; varying float vRot; varying float vAdd;
        void main() { vec2 p = gl_PointCoord - 0.5; float c = cos( vRot ), s = sin( vRot ); p = vec2( p.x * c - p.y * s, p.x * s + p.y * c );
          if ( abs( p.x ) > 0.5 || abs( p.y ) > 0.5 ) discard;
          vec4 t = texture2D( uMap, vec2( ( vCell.x + p.x + 0.5 ) * 0.25, 1.0 - ( vCell.y + p.y + 0.5 ) * 0.25 ) );
          float a = t.a * vCol.a; vec3 col = vCol.rgb * t.rgb * mix( uTint, vec3( 1.6 ), vAdd );
          gl_FragColor = vec4( col * a, a * ( 1.0 - vAdd ) ); }`,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false; this.points.renderOrder = 10;
    geo.setDrawRange(0, 0);
  }

  clear() { this.parts.length = 0; this.rings.length = 0; this.texts.length = 0; }

  // kind: 'puff' soft white blob, 'spark' star, 'shard' ice chip, 'dot' confetti, 'steam', 'flame', 'flake', 'glow'
  add(kind, x, y, z, vx, vy, vz, life, size, color = '#ffffff', grav = 0) {
    if (this.parts.length > MAX - 2) this.parts.shift();
    this.parts.push({ kind, k: KINDS[kind] ?? 0, x, y, z, vx, vy, vz, life, max: life, size, col: cssColor(color), grav, rot: Math.random() * 7, vr: (Math.random() - 0.5) * 8 });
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

  ring(x, y, r0, r1, life, color = 'rgba(255,255,255,', width = 0.12) { this.rings.push({ x, y, r0, r1, life, max: life, col: cssColor(color), width }); }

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
      if (p.k < 2) { const k = Math.exp(-3.5 * dt); p.vx *= k; p.vy *= k; }
      if (p.z < 0.03) { p.z = 0.03; p.vz = p.k === 4 || p.k === 3 ? -p.vz * 0.35 : 0; p.vx *= 0.7; p.vy *= 0.7; }
      p.rot += p.vr * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) { this.rings[i].life -= dt; if (this.rings[i].life <= 0) this.rings.splice(i, 1); }
    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt; t.z += 1.7 * dt * (t.life / t.max + 0.3); t.x += t.vx * dt;
      if (t.life <= 0) this.texts.splice(i, 1);
    }
  }

  // copy the particles into the vertex buffers; pxPerUnit = canvas height / (2 tan(fov / 2))
  upload(pxPerUnit, marks) {
    const P = this.aPos.array, C = this.aCol.array, M = this.aMisc.array;
    const n = Math.min(this.parts.length, MAX);
    for (let i = 0; i < n; i++) {
      const p = this.parts[i], t = p.life / p.max;
      let size = p.size * 2, a = Math.min(1, t * 2), rot = p.rot;
      if (p.k === 0) { size *= 1.5 - t * 0.6; a = Math.min(1, t * 1.6) * 0.92; rot = 0; }
      else if (p.k === 1) { size *= 2 - t; a = t * 0.5; rot = 0; }
      else if (p.k === 2 || p.k === 7) { size *= 1.2 * (0.5 + t); rot = p.k === 7 ? 0 : p.rot * 0.2; }
      else if (p.k === 5) { size *= 0.7 + t * 0.6; a = Math.min(1, t * 1.5); rot = Math.sin(p.rot) * 0.2; }
      else if (p.k === 4) size *= 1.3;
      P[i * 3] = p.x; P[i * 3 + 1] = p.z; P[i * 3 + 2] = p.y;
      C[i * 4] = p.col.r; C[i * 4 + 1] = p.col.g; C[i * 4 + 2] = p.col.b; C[i * 4 + 3] = a;
      M[i * 3] = size; M[i * 3 + 1] = p.k; M[i * 3 + 2] = rot;
    }
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aMisc.needsUpdate = true;
    this.points.geometry.setDrawRange(0, n);
    this.material.uniforms.uPx.value = pxPerUnit;
    for (const r of this.rings) {
      const t = 1 - r.life / r.max, e = 1 - (1 - t) * (1 - t);
      marks.ring(r.x, r.y, r.r0 + (r.r1 - r.r0) * e, Math.max(0.05, r.width * (1 - t * 0.6)), r.col, (1 - t) * 0.95);
    }
  }
}
