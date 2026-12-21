// Everything that moves and is not a hero: snowballs of all kinds, the big ball, walls,
// cannons, campfires, cocoa, presents and the snowmen that knocked-out players turn into.

import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TEAM_COLORS } from './mat.js';
import { glowTexture, YAW } from './stage.js';

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _ax = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const hashf = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// A sphere with soft lumps, and vertex colours that are a little blue in the hollows.
export function lumpyBall(detail = 3, amount = 0.07, seed = 1) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-4);   // shared vertices, so that the surface shades smoothly
  const p = g.attributes.position, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i).normalize();
    let n = Math.sin(_v.x * 4.1 + seed) * Math.cos(_v.y * 3.7 + seed * 2) + Math.sin(_v.z * 5.3 + _v.x * 2.2 + seed * 3) * 0.6 + Math.sin(_v.y * 9 + _v.z * 7 + seed) * 0.3;
    if (detail >= 4) n += Math.sin(_v.x * 13 + _v.y * 11 + seed * 5) * Math.sin(_v.z * 12 + _v.x * 9) * 0.34 + Math.sin(_v.y * 23 + _v.z * 19) * Math.sin(_v.x * 21 + _v.z * 17 + seed) * 0.16;
    const d = 1 + n * amount * 0.5;
    p.setXYZ(i, _v.x * d, _v.y * d, _v.z * d);
    const k = Math.min(1, Math.max(0, 0.5 + n * 0.45));
    col[i * 3] = 0.66 + 0.34 * k; col[i * 3 + 1] = 0.79 + 0.21 * k; col[i * 3 + 2] = 0.95 + 0.05 * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

export class Things {
  constructor(stage, fx, marks) {
    this.stage = stage; this.scene = stage.scene; this.fx = fx; this.marks = marks;
    const M = this.mat = {
      snow: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true }),
      ice: new THREE.MeshStandardMaterial({ color: 0xc8eeff, roughness: 0.12, metalness: 0, emissive: 0x4aa3d8, emissiveIntensity: 0.45, transparent: true, opacity: 0.9 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xffc23a, roughness: 0.28, metalness: 0.9, emissive: 0x7a4a00, emissiveIntensity: 0.5 }),
      amber: new THREE.MeshStandardMaterial({ color: 0xf0a21c, roughness: 0.15, emissive: 0x9a5200, emissiveIntensity: 0.5 }),
      water: new THREE.MeshStandardMaterial({ color: 0x7fd4f5, roughness: 0.05, transparent: true, opacity: 0.82, emissive: 0x2a86b8, emissiveIntensity: 0.35 }),
      ivory: new THREE.MeshStandardMaterial({ color: 0xfff6dc, roughness: 0.45 }),
      rope: new THREE.MeshStandardMaterial({ color: 0x7a5236, roughness: 1 }),
      shell: TEAM_COLORS.map((c) => { const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.BackSide }); m.toneMapped = false; return m; }),
      iceShell: new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.08, transparent: true, opacity: 0.55, emissive: 0x3b8fd0, emissiveIntensity: 0.5, flatShading: true }),
      bubble: new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.FrontSide,
        uniforms: { uColor: { value: new THREE.Color('#bffff0') }, uTime: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main() { vec4 mv = modelViewMatrix * vec4( position, 1.0 ); vN = normalize( normalMatrix * normal ); vV = normalize( - mv.xyz ); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 uColor; uniform float uTime; varying vec3 vN; varying vec3 vV; void main() { float f = pow( 1.0 - max( dot( normalize( vN ), normalize( vV ) ), 0.0 ), 2.2 ); float sw = 0.5 + 0.5 * sin( vN.y * 9.0 + uTime * 3.0 + vN.x * 5.0 ); gl_FragColor = vec4( uColor * ( 0.9 + 0.5 * sw ), f * 0.85 + 0.07 ); }',
      }),
      chute: new THREE.MeshStandardMaterial({ color: 0xff5a6e, roughness: 0.8, side: THREE.DoubleSide }),
    };
    this.geo = {
      ball: lumpyBall(2, 0.1, 1), bigball: lumpyBall(5, 0.1, 4), disc: new THREE.CylinderGeometry(1, 0.85, 0.3, 14),
      cone: new THREE.ConeGeometry(0.42, 2.6, 6).rotateZ(-Math.PI / 2), crystal: new THREE.OctahedronGeometry(1, 0), sphere: new THREE.SphereGeometry(1, 20, 14),
      tusk: new THREE.TorusGeometry(1.2, 0.34, 6, 10, 2.2).rotateZ(-1.1).translate(-0.5, 0, 0), star: lumpyBall(1, 0.4, 7), rope: new THREE.CylinderGeometry(0.045, 0.045, 1, 5).rotateZ(Math.PI / 2).translate(0.5, 0, 0),
      spikes: new THREE.IcosahedronGeometry(1, 1), dome: lumpyBall(3, 0.22, 9),
    };
    void M;
    this.proj = [];           // pooled projectile visuals
    this.zones = new Map(); this.snowmen = new Map(); this.cocoa = [];
    // the big ball
    const b = this.ball = new THREE.Mesh(this.geo.bigball, this.mat.snow);
    b.castShadow = true; b.receiveShadow = true; b.visible = false;
    this.ice = new THREE.Mesh(this.geo.spikes, this.mat.iceShell); this.ice.visible = false;
    this.scene.add(b, this.ice);
    this.ballPrev = null;
    this.gift = null; this.chute = null;
  }

  reset() {
    for (const z of this.zones.values()) this.dropZone(z);
    this.zones.clear();
    for (const s of this.snowmen.values()) this.scene.remove(s);
    this.snowmen.clear();
    for (const p of this.proj) p.g.visible = false;
    this.ballPrev = null; this.ball.quaternion.identity();
  }

  // ------------------------------------------------------------------ projectiles

  makeProj() {
    const g = new THREE.Group();
    const main = new THREE.Mesh(this.geo.ball, this.mat.snow); main.castShadow = true;
    const shell = new THREE.Mesh(this.geo.ball, this.mat.shell[0]);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    const rope = new THREE.Mesh(this.geo.rope, this.mat.rope); rope.visible = false;
    g.add(main, shell, glow);
    main.layers.enable(1);   // seen in the ice
    this.scene.add(g, rope);
    const p = { g, main, shell, glow, rope, kind: null };
    this.proj.push(p);
    return p;
  }

  style(p, kind) {
    p.kind = kind;
    const G = this.geo, M = this.mat;
    const set = (geo, mat, shellScale = 1.16, glow = null) => { p.main.geometry = geo; p.main.material = mat; p.shell.geometry = geo; p.shell.scale.setScalar(shellScale); p.shell.visible = shellScale > 0; p.glow.visible = !!glow; if (glow) p.glow.material.color.set(glow); };
    switch (kind) {
      case 'skipper': set(G.disc, M.ice, 1.12, '#9fe4ff'); break;
      case 'icicle': set(G.cone, M.ice, 1.25, '#bfeaff'); break;
      case 'freeze': set(G.crystal, M.ice, 1.2, '#7fd0ff'); break;
      case 'jingle': set(G.sphere, M.gold, 1.14, '#ffd45e'); break;
      case 'hook': set(G.tusk, M.ivory, 1.18); break;
      case 'sap': set(G.sphere, M.amber, 1.14, '#ffb436'); break;
      case 'curve': set(G.star, M.snow, 1.2, '#e8f6ff'); break;
      case 'splash': set(G.sphere, M.water, 1.12, '#8fdcf5'); break;
      default: set(G.ball, M.snow, 1.15);
    }
  }

  projectiles(world, time, heroPoint) {
    const fx = this.fx;
    let n = 0;
    for (const q of world.projectiles) {
      const p = this.proj[n] || this.makeProj(); n++;
      if (p.kind !== q.kind) this.style(p, q.kind);
      const g = p.g, sp = Math.hypot(q.vx, q.vy) || 1, dx = q.vx / sp, dy = q.vy / sp;
      g.visible = true;
      let r = q.r, z = q.z ?? 0.9;
      if (q.kind === 'bomb') r *= 1.4;
      if (q.kind === 'boulder') z = q.r * 0.95;
      g.position.set(q._rx, Math.max(z, r * 0.9), q._ry);
      g.scale.setScalar(r);
      p.shell.material = this.mat.shell[q.team] || this.mat.shell[0];
      p.glow.scale.setScalar(4.2);
      if (this.trails && q.kind !== 'hook') this.trails.touch(q.id ?? n, q._rx, q._ry, Math.max(z, r * 0.9), Math.min(0.6, r * 0.85), TEAM_COLORS[q.team] || TEAM_COLORS[0]);
      p.rope.visible = false;
      const m = p.main;
      switch (q.kind) {
        case 'skipper': g.rotation.set(0, time * 20, 0); g.scale.set(r * 1.3, r, r * 1.3); if (Math.random() < 0.4) fx.add('spark', q._rx, q._ry, z, 0, 0, 0, 0.2, 0.09, '#d6f4ff', 0); break;
        case 'icicle': g.rotation.set(0, -Math.atan2(dy, dx), 0); g.scale.setScalar(0.42); fx.add('spark', q._rx - dx * 0.5, q._ry - dy * 0.5, z, 0, 0, 0, 0.22, 0.07, '#e6f8ff', 0); break;
        case 'freeze': g.rotation.set(time * 3, time * 4, 0); if (Math.random() < 0.6) fx.add('flake', q._rx, q._ry, z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.5, 0.35, 0.1, '#bfeaff', 0); break;
        case 'jingle': g.rotation.set(Math.sin(time * 14) * 0.4, 0, Math.cos(time * 11) * 0.4); if (Math.random() < 0.5) fx.add('spark', q._rx, q._ry, z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1, 0.35, 0.08, '#ffe58a', 0); break;
        case 'hook': {
          g.rotation.set(0, -Math.atan2(dy, dx), 0); g.scale.setScalar(r * 0.75);
          const o = heroPoint(q.owner, 'handR', _v);
          if (o) { p.rope.visible = true; p.rope.position.copy(o); _ax.copy(g.position).sub(o); const len = _ax.length(); p.rope.scale.set(len, 1, 1); p.rope.quaternion.setFromUnitVectors(_up.set(1, 0, 0), _ax.divideScalar(len || 1)); _up.set(0, 1, 0); }
          break;
        }
        case 'drift': g.rotation.set(time * 5, time * 3, 0); fx.add('puff', q._rx - dx * q.r, q._ry - dy * q.r, z, (Math.random() - 0.5), (Math.random() - 0.5), -0.5, 0.35, 0.16, '#ffffff', 2); break;
        case 'sap': g.scale.set(r * (1 + Math.sin(time * 26) * 0.08), r * (1 - Math.sin(time * 26) * 0.08), r); if (Math.random() < 0.4) fx.add('dot', q._rx, q._ry, z, 0, 0, 0, 0.4, 0.05, '#eaa63a', 6); break;
        case 'curve': g.rotation.set(0, time * 22, 0.4); g.scale.set(r * 1.5, r * 0.55, r * 1.5); fx.add('spark', q._rx, q._ry, z, 0, 0, 0, 0.25, 0.07, '#b9e6ff', 0); break;
        case 'splash': { const w = Math.sin(time * 30) * 0.1; g.scale.set(r * (1.05 + w), r * (1.05 - w), r * (1.05 + w)); if (Math.random() < 0.6) fx.add('dot', q._rx, q._ry, z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 1, 0.4, 0.05, '#a8e6fa', 9); break; }
        case 'boulder': {
          _ax.set(dy, 0, -dx); m.quaternion.setFromAxisAngle(_ax, (q.dist || 0) / Math.max(0.3, q.r));
          fx.spray(q._rx - dx * q.r, q._ry - dy * q.r, 0.1, Math.atan2(-dy, -dx), 1.6, 1, 3, 0.16);
          break;
        }
        case 'bomb': m.rotation.set(time * 6, time * 4, 0); if (Math.random() < 0.7) fx.add('puff', q._rx, q._ry, z, 0, 0, 0, 0.3, 0.14, '#ffffff', 0); break;
        default: m.rotation.set(time * 9 + n, time * 7, 0); if (Math.random() < 0.5) fx.add('puff', q._rx - dx * q.r, q._ry - dy * q.r, z, 0, 0, 0.3, 0.22, q.r * 0.5, '#ffffff', 0);
      }
      if (q.kind !== 'boulder') m.quaternion.identity();
      if (q.kind === 'bomb' || q.kind === 'snow' || q.kind === 'pellet' || q.kind === 'cannon') m.rotation.set(time * 9 + n, time * 7, 0);
    }
    for (let i = n; i < this.proj.length; i++) { this.proj[i].g.visible = false; this.proj[i].rope.visible = false; }
  }

  // ------------------------------------------------------------------ the big ball

  bigBall(world, time) {
    const b = world.ball, m = this.ball;
    m.visible = !!b.active;
    this.ice.visible = false;
    if (!b.active) { this.ballPrev = null; return; }
    const x = b._rx, y = b._ry;
    if (this.ballPrev && Math.hypot(x - this.ballPrev.x, y - this.ballPrev.y) < 3) {
      const dx = x - this.ballPrev.x, dy = y - this.ballPrev.y, d = Math.hypot(dx, dy);
      if (d > 1e-5) { _ax.set(dy / d, 0, -dx / d); _q.setFromAxisAngle(_ax, d / b.r); m.quaternion.premultiply(_q); }
    }
    this.ballPrev = { x, y };
    m.position.set(x, b.r * 0.97, y);
    m.scale.setScalar(b.r);
    if (b.frozenT > 0) {
      this.ice.visible = true; this.ice.position.copy(m.position); this.ice.scale.setScalar(b.r * 1.13); this.ice.rotation.y = 0.4;
    }
    void time;
  }

  // ------------------------------------------------------------------ zones

  dropZone(z) { this.scene.remove(z.obj); if (z.light) this.scene.remove(z.light); }

  makeZone(z) {
    const S = this.stage;
    let obj, light = null;
    if (z.kind === 'wall') obj = S.prop('snowwall', z.x, z.y, { fit: [z.hw * 2 + 0.3, 1.45, z.hh * 2 + 0.55], rot: -z.ang, dynamic: true });
    else if (z.kind === 'cannon') obj = S.prop('cannon', z.x, z.y, { w: 1.9, team: z.team, dynamic: true });
    else if (z.kind === 'fire') {
      obj = S.prop('campfire', z.x, z.y, { w: 1.7, dynamic: true });
      light = new THREE.PointLight(0xff9a3c, 15, 10, 1.6); light.position.set(z.x, 1.2, z.y); this.scene.add(light);
    } else { obj = new THREE.Mesh(this.geo.dome, this.mat.snow); obj.receiveShadow = true; obj.position.set(z.x, 0, z.y); obj.rotation.y = z.id; }
    obj.userData.base = obj.scale.clone();
    this.scene.add(obj);
    return { obj, light, kind: z.kind };
  }

  zonesUpdate(world, time) {
    const seen = new Set(), fx = this.fx, marks = this.marks;
    for (const z of world.zones) {
      seen.add(z.id);
      let v = this.zones.get(z.id);
      if (!v) { v = this.makeZone(z); this.zones.set(z.id, v); }
      const o = v.obj, base = o.userData.base, born = z.maxLife - z.life, fade = Math.min(1, z.life / 20);
      const tc = TEAM_COLORS[z.team] || TEAM_COLORS[0];
      if (z.kind === 'wall') {
        const grow = Math.min(1, born / 8);
        o.scale.set(base.x, base.y * grow * (0.4 + 0.6 * fade), base.z);
        o.position.y = -0.02;
        marks.line(z.x - Math.cos(z.ang) * z.hw, z.y - Math.sin(z.ang) * z.hw, z.x + Math.cos(z.ang) * z.hw, z.y + Math.sin(z.ang) * z.hw, z.hh * 2 + 0.7, tc, 0.4 * fade);
      } else if (z.kind === 'cannon') {
        const grow = Math.min(1, (born + 2) / 12);
        const kick = Math.max(0, Math.min(1, ((z.next ?? 0) - (z.rate ?? 42) + 8) / 8)) * 0.14;
        o.scale.copy(base).multiplyScalar(grow * (0.5 + 0.5 * fade));
        o.rotation.y = -(z.ang || 0) + (YAW.cannon || 0);
        o.position.set(z.x - Math.cos(z.ang || 0) * kick, 0, z.y - Math.sin(z.ang || 0) * kick);
        marks.ring(z.x, z.y, 0.95, 0.1, tc, 0.8 * fade);
      } else if (z.kind === 'fire') {
        const grow = Math.min(1, (born + 2) / 10);
        o.scale.copy(base).multiplyScalar(grow * (0.5 + 0.5 * fade));
        const fl = 0.85 + Math.sin(time * 17) * 0.1 + Math.sin(time * 31) * 0.05;
        if (v.light) v.light.intensity = 15 * fl * fade;
        for (let k = 0; k < 2; k++) if (Math.random() < 0.8) fx.add('flame', z.x + (Math.random() - 0.5) * 0.4, z.y + (Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.2, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.3, 1.6 + Math.random(), 0.4 + Math.random() * 0.25, 0.3, ['#ff8a2a', '#ffc23d', '#fff1b8'][(Math.random() * 3) | 0], -1.5);
        if (Math.random() < 0.25) fx.add('spark', z.x + (Math.random() - 0.5) * 0.4, z.y, 0.6, (Math.random() - 0.5), (Math.random() - 0.5), 2.2, 0.7, 0.07, '#ffcf6b', -1);
        marks.disc(z.x, z.y, z.r, _c.set(0xffb45a), 0.13 * fade);
        marks.ring(z.x, z.y, z.r, 0.11, tc, 0.75 * fade, 26, time * 0.25);
      } else if (z.kind === 'drift') {
        const grow = Math.min(1, (born + 3) / 12);
        o.scale.set(z.r * grow * 0.98, 0.34 * grow * fade + 0.01, z.r * grow * 0.98);
        marks.ring(z.x, z.y, z.r * grow, 0.1, tc, 0.8 * fade);
      }
    }
    for (const [id, v] of this.zones) if (!seen.has(id)) { this.dropZone(v); this.zones.delete(id); }
  }

  // ------------------------------------------------------------------ cocoa and presents

  pickups(world, time) {
    const S = this.stage, fx = this.fx, marks = this.marks;
    world.pickups.forEach((pk, i) => {
      let o = this.cocoa[i];
      if (!o) { o = this.cocoa[i] = S.prop('cocoa', pk.x, pk.y, { w: 0.95, dynamic: true }); this.scene.add(o); }
      o.visible = pk.t <= 0;
      marks.disc(pk.x, pk.y, 1.0, _c.set(0xbe7846), 0.12);
      marks.ring(pk.x, pk.y, 1.0, 0.06, _c.set(0xa0643c), 0.5);
      if (pk.t > 0) marks.ring(pk.x, pk.y, 1.0, 0.1, _c.set(0xffffff), 0.8, 0, 0, Math.max(0.001, Math.min(1, 1 - pk.t / (28 * 60))));
      if (o.visible) {
        o.position.set(pk.x, 0.45 + Math.sin(time * 3 + pk.x) * 0.1, pk.y); o.rotation.y = time * 1.2 + i;
        if (Math.random() < 0.12) fx.add('steam', pk.x + (Math.random() - 0.5) * 0.3, pk.y, 1.3, 0, 0, 0.9, 0.9, 0.16, '#ffffff', -0.2);
      }
    });
  }

  present(world, time) {
    const g = world.gift, S = this.stage, marks = this.marks;
    if (!this.gift) {
      this.gift = S.prop('gift', 0, 0, { w: 1.05, dynamic: true }); this.scene.add(this.gift);
      const ch = this.chute = new THREE.Group();
      ch.add(new THREE.Mesh(new THREE.SphereGeometry(1.25, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.2), this.mat.chute));
      for (let k = 0; k < 4; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 2.0, 4), this.mat.rope); const a = k * Math.PI / 2 + 0.7; l.position.set(Math.cos(a) * 0.52, -0.55, Math.sin(a) * 0.52); l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5); ch.add(l); }
      this.scene.add(ch);
    }
    const o = this.gift, ch = this.chute;
    o.visible = ch.visible = false;
    if (!g) return;
    const soon = g.t > 0 && g.t < 300;
    marks.ring(g.x, g.y, 1.15, 0.09, _c.set(g.t <= 0 || soon ? 0xe63c50 : 0x96aacd), g.t <= 0 || soon ? 0.75 : 0.5, 18, -time * 0.2);
    if (soon) { const k = 1 - g.t / 300; marks.disc(g.x, g.y, 0.8 * k, _c.set(0x1e3769), 0.3 * k); }
    if (g.t > 60) return;
    o.visible = true;
    const z = g.t > 0 ? g.t / 60 * 13 : Math.abs(Math.sin(time * 2.4)) * 0.12;
    o.position.set(g.x, z, g.y);
    o.rotation.set(g.t > 0 ? Math.sin(time * 5) * 0.12 : 0, time * 0.6, g.t > 0 ? Math.cos(time * 4) * 0.12 : Math.sin(time * 2.4) * 0.05);
    if (g.t > 0) { ch.visible = true; ch.position.set(g.x, z + 2.3, g.y); ch.rotation.y = time * 0.5; }
    else if (Math.random() < 0.15) this.fx.add('spark', g.x + (Math.random() - 0.5) * 1.2, g.y + (Math.random() - 0.5) * 0.6, 0.4 + Math.random(), 0, 0, 0.8, 0.6, 0.09, '#ffe58a', 0);
  }

  // ------------------------------------------------------------------ knocked-out players

  snowman(p, show) {
    let o = this.snowmen.get(p.id);
    if (!show) { if (o) o.visible = false; return; }
    if (!o) { o = this.stage.prop('snowman', p._rx, p._ry, { h: 1.55, team: p.team, dynamic: true }); this.scene.add(o); this.snowmen.set(p.id, o); o.userData.rot = hashf(p.id) * 6; }
    o.visible = true;
    o.position.set(p._rx, 0, p._ry);
    o.rotation.y = Math.PI * 0 + (o.userData.yaw || 0);
  }
}

const _c = new THREE.Color();
