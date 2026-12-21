// One animated hero: a skinned model from assets/heroes/<id>.glb, posed in code every frame.
//
// The skeleton comes out of tools/assets/pack.py: every bone has an identity rest rotation,
// so a bone's local rotation is simply "how far it is turned away from the A-pose", and limbs
// can be aimed with direction vectors. Model space: +y up, +z is where the hero looks,
// +x is the hero's left.

import * as THREE from 'three';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { teamMaterial } from './mat.js';
import { HIP, HIPR, CHEST, HEAD, AL, AR, LL, LR, TILT, ROLL, N } from './pose.js';
import { INTRO } from './intros.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _qi = new THREE.Quaternion(), _e = new THREE.Euler(), _w2 = new THREE.Vector3(), _e3 = new THREE.Vector3();

function set3(p, i, x, y, z) { p[i] = x; p[i + 1] = y; p[i + 2] = z; }
function mixPose(out, a, b, t, from = 0, to = N) { for (let i = from; i < to; i++) out[i] = a[i] + (b[i] - a[i]) * t; }
const ease = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => (t < 0 ? 0 : t > 1 ? 1 : t);

// Standing, breathing.
function idlePose(p, t, out) {
  p.fill(0);
  const br = Math.sin(t * 2.1);
  set3(p, HIP, 0, br * 0.004 - 0.006, 0);
  set3(p, HIPR, 0.02, 0, 0);
  set3(p, CHEST, 0.03 + br * 0.018, Math.sin(t * 0.9) * 0.03, 0);
  set3(p, HEAD, -0.03 - br * 0.012, Math.sin(t * 0.7 + 1) * 0.07, 0);
  for (const [o, s] of [[AL, 1], [AR, -1]]) {
    set3(p, o, s * out, -0.93, 0.02 + br * 0.015);
    set3(p, o + 3, s * (out - 0.12), -0.88, 0.34);
  }
  for (const [o, s] of [[LL, 1], [LR, -1]]) { set3(p, o, s * 0.07, -1, 0.02); set3(p, o + 3, s * 0.03, -1, -0.04); }
  return p;
}

// Running in the direction (mx, mz) given in model space; ph is the stride phase.
function runPose(p, ph, mx, mz, power, out) {
  p.fill(0);
  const s = Math.sin(ph), c = Math.cos(ph);
  set3(p, HIP, 0, Math.cos(ph * 2) * 0.016 - 0.022, 0);
  set3(p, HIPR, 0.13 * mz * power, -s * 0.13 * mz, -mx * 0.14);
  set3(p, CHEST, 0.06 * mz, s * 0.2 * mz, -mx * 0.08);
  set3(p, HEAD, -0.12 * mz * power, -s * 0.1 * mz, mx * 0.06);
  for (const [o, side, k] of [[LL, 1, s], [LR, -1, -s]]) {
    const sw = k * 0.82 * power;
    const lift = Math.max(0, side * c) * 0.95 * power; // the knee folds while the leg swings forward
    set3(p, o, side * 0.07 + mx * sw, -1 + Math.abs(sw) * 0.28, mz * sw);
    set3(p, o + 3, side * 0.04 + mx * (sw - lift), -1 + lift * 0.42, mz * (sw - lift) - (1 - Math.abs(mz)) * 0);
  }
  for (const [o, side, k] of [[AL, 1, -s], [AR, -1, s]]) {
    const sw = k * 0.7 * power;
    set3(p, o, side * out, -0.9, mz * sw - 0.08);
    set3(p, o + 3, side * (out - 0.12), -0.55 + sw * 0.25 * mz, 0.62 + mz * sw * 0.5);
  }
  return p;
}

// Packing a snowball behind the shoulder (u = how full), the other hand points at the target.
function chargePose(p, u, t) {
  const sh = Math.sin(t * 38) * 0.012 * u;
  set3(p, HIPR, 0.02, -0.42 * (0.5 + 0.5 * u), 0);
  set3(p, CHEST, -0.1 * u, -0.38 * (0.5 + 0.5 * u), 0.05);
  set3(p, HEAD, 0.04, 0.62 * (0.5 + 0.5 * u), 0);
  set3(p, AR, -0.62, 0.22 + 0.3 * u + sh, -0.62);
  set3(p, AR + 3, -0.3, 0.9, -0.22 + sh);
  set3(p, AL, 0.34, -0.22, 0.84);
  set3(p, AL + 3, 0.12, 0.02, 1);
}

// The throw itself: u runs 0..1 from release to the end of the follow-through.
function throwPose(p, u) {
  const k = ease(clamp01(u * 2.2)), f = clamp01((u - 0.35) / 0.65);
  set3(p, HIPR, 0.06 * k, 0.22 * k * (1 - f * 0.6), 0);
  set3(p, CHEST, 0.2 * k * (1 - f * 0.5), 0.38 * k * (1 - f * 0.6), 0);
  set3(p, HEAD, -0.1 * k, -0.4 * k * (1 - f * 0.6), 0);
  set3(p, AR, -0.62 + 0.5 * k, 0.5 - 0.55 * k - 0.5 * f, -0.62 + 1.6 * k);
  set3(p, AR + 3, -0.3 + 0.3 * k + 0.3 * f, 0.9 - 1.1 * k - 0.6 * f, -0.2 + 1.2 * k - 0.4 * f);
  set3(p, AL, 0.34 + 0.1 * k, -0.22 - 0.6 * k, 0.84 - 1.2 * k);
  set3(p, AL + 3, 0.2, -0.5 * k, 1 - 1.0 * k);
}

// Both hands up, then slammed down (u = 0..1 through the wind-up).
function slamPose(p, u) {
  const up = Math.sin(clamp01(u) * Math.PI * 0.5);
  set3(p, HIP, 0, -0.03 * up, 0);
  set3(p, HIPR, -0.12 * up, 0, 0);
  set3(p, CHEST, -0.32 * up, 0, 0);
  set3(p, HEAD, -0.22 * up, 0, 0);
  for (const [o, s] of [[AL, 1], [AR, -1]]) { set3(p, o, s * 0.42, 0.25 + 0.7 * up, 0.5 - 0.4 * up); set3(p, o + 3, s * 0.12, 1, 0.25); }
}
function slamDown(p, u) {
  const k = ease(clamp01(u * 3)), back = clamp01((u - 0.4) / 0.6);
  set3(p, HIP, 0, -0.08 * k * (1 - back), 0);
  set3(p, HIPR, 0.3 * k * (1 - back), 0, 0);
  set3(p, CHEST, 0.5 * k * (1 - back), 0, 0);
  set3(p, HEAD, 0.1 * k, 0, 0);
  for (const [o, s] of [[AL, 1], [AR, -1]]) { set3(p, o, s * 0.35, 0.9 - 1.5 * k, 0.6 + 0.3 * k); set3(p, o + 3, s * 0.1, 0.8 - 1.7 * k, 0.5 + 0.4 * k); }
}

// One open hand pushed forward (walls, fires, bubbles, cannons).
function pushPose(p, u) {
  const k = ease(clamp01(u));
  set3(p, CHEST, 0.08 * k, 0.2 * k, 0);
  set3(p, AR, -0.2, 0.05 * k - 0.4 * (1 - k), 0.95);
  set3(p, AR + 3, -0.05, 0.25 * k, 1);
  set3(p, AL, 0.4, -0.75, -0.25 * k);
  set3(p, AL + 3, 0.3, -0.8, 0.1);
}

function flinchPose(p, u) { // u: 1 right after the hit, 0 when over
  set3(p, HIPR, -0.16 * u, 0, 0.05 * u);
  set3(p, CHEST, -0.34 * u, 0.12 * u, 0.08 * u);
  set3(p, HEAD, -0.3 * u, -0.1 * u, 0);
}

function flailPose(p, t) {
  for (const [o, s, f] of [[AL, 1, 21], [AR, -1, 25]]) { set3(p, o, s * 0.7, Math.sin(t * f) * 0.8, Math.cos(t * f) * 0.6); set3(p, o + 3, s * 0.5, Math.cos(t * f * 1.1) * 0.9, 0.4); }
  for (const [o, s, f] of [[LL, 1, 23], [LR, -1, 19]]) { set3(p, o, s * 0.3, -0.8, Math.sin(t * f) * 0.8); set3(p, o + 3, s * 0.2, -0.7, Math.sin(t * f + 1) * 0.9 - 0.3); }
  set3(p, HEAD, Math.sin(t * 17) * 0.25, Math.sin(t * 13) * 0.4, 0);
  set3(p, CHEST, 0, Math.sin(t * 11) * 0.3, 0);
}

function cheerPose(p, t) {
  const j = Math.abs(Math.sin(t * 7));
  set3(p, HIP, 0, j * 0.1 - 0.02, 0);
  set3(p, CHEST, -0.18, Math.sin(t * 7) * 0.1, 0);
  set3(p, HEAD, -0.25, 0, Math.sin(t * 7) * 0.08);
  for (const [o, s] of [[AL, 1], [AR, -1]]) { set3(p, o, s * (0.5 + 0.12 * Math.sin(t * 14)), 0.85, 0.1); set3(p, o + 3, s * 0.25, 1, 0.1 + 0.2 * Math.sin(t * 14 + s)); }
  for (const [o, s] of [[LL, 1], [LR, -1]]) { set3(p, o, s * 0.12, -1, 0.05 * j); set3(p, o + 3, s * 0.05, -1, -0.25 * j); }
}

// Belly slide / dive: arms swept back, legs straight out behind.
function slidePose(p) {
  set3(p, HEAD, -0.75, 0, 0);
  set3(p, CHEST, -0.1, 0, 0);
  for (const [o, s] of [[AL, 1], [AR, -1]]) { set3(p, o, s * 0.55, -0.7, -0.45); set3(p, o + 3, s * 0.4, -0.85, -0.3); }
  for (const [o, s] of [[LL, 1], [LR, -1]]) { set3(p, o, s * 0.1, -1, -0.15); set3(p, o + 3, s * 0.08, -1, -0.2); }
}

function leapPose(p, u) { // u: 0..1 through the jump
  const tuck = Math.sin(clamp01(u) * Math.PI);
  set3(p, HIPR, 0.25 - 0.4 * u, 0, 0);
  set3(p, CHEST, 0.15, 0, 0);
  for (const [o, s] of [[AL, 1], [AR, -1]]) { set3(p, o, s * 0.5, 0.4 * tuck - 0.5, -0.3 + 0.6 * u); set3(p, o + 3, s * 0.3, 0.2, 0.7); }
  for (const [o, s] of [[LL, 1], [LR, -1]]) { set3(p, o, s * 0.12, -1 + 0.6 * tuck, 0.7 * tuck); set3(p, o + 3, s * 0.1, -1, -0.9 * tuck); }
}

function howlPose(p, u) {
  const k = Math.sin(clamp01(u) * Math.PI);
  set3(p, CHEST, -0.3 * k, 0, 0);
  set3(p, HEAD, -0.75 * k, 0, 0);
  for (const [o, s] of [[AL, 1], [AR, -1]]) { set3(p, o, s * 0.55, -0.75, -0.3 * k); set3(p, o + 3, s * 0.5, -0.7, 0.2); }
}

const STANDARD = new Set(['root', 'hips', 'chest', 'head', 'top', 'armL1', 'armL2', 'handL', 'armR1', 'armR2', 'handR', 'legL1', 'legL2', 'footL', 'legR1', 'legR2', 'footR']);

export class HeroModel {
  // gltf: loaded template; opts: { height, heavy, team: THREE.Color }
  constructor(gltf, opts = {}) {
    this.opts = opts;
    this.group = new THREE.Group();          // world position and facing
    this.tilt = new THREE.Group();           // whole-body lean (slides, knock-backs)
    this.model = cloneSkinned(gltf.scene);
    this.group.add(this.tilt); this.tilt.add(this.model);
    this.height = opts.height || 2;
    this.model.scale.setScalar(this.height);
    this.model.rotation.y = 0;
    this.bones = {};
    this.meshes = [];
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name] = o;
      if (o.isSkinnedMesh || o.isMesh) { this.meshes.push(o); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; }
    });
    const B = this.bones;
    this.rest = {};
    for (const k in B) this.rest[k] = B[k].position.clone();
    const dir = (child) => (B[child] ? B[child].position.clone().normalize() : new THREE.Vector3(0, -1, 0));
    this.dirs = { armL1: dir('armL2'), armL2: dir('handL'), armR1: dir('armR2'), armR2: dir('handR'), legL1: dir('legL2'), legL2: dir('footL'), legR1: dir('legR2'), legR2: dir('footR') };
    // Legs keep most of the stance they were modelled in, so that the feet stay flat on the ground.
    for (const k of ['legL1', 'legL2', 'legR1', 'legR2']) this.dirs[k].lerp(new THREE.Vector3(0, -1, 0), 0.75).normalize();
    this.legless = !B.legL1;
    this.springs = [];
    for (const k in B) if (!STANDARD.has(k)) this.springs.push({ bone: B[k], name: k, x: 0, z: 0, vx: 0, vz: 0, stiff: /ear|ant/.test(k) ? 90 : 45, damp: /ear|ant/.test(k) ? 9 : 6, amp: /tail/.test(k) ? 1 : 0.6 });

    // material: team colour through the texture's alpha channel, hit flash, tint, rim light
    this.uniforms = { uTeam: { value: new THREE.Color(opts.team || 0x3db8ff) } };
    const mats = new Map();
    for (const m of this.meshes) {
      let mat = mats.get(m.material);
      if (!mat) { mat = teamMaterial(m.material, this.uniforms, { hero: true, roughness: 0.8 }); mats.set(m.material, mat); }
      m.material = mat;
    }
    this.materials = [...mats.values()];

    this.pose = new Float32Array(N); this.pa = new Float32Array(N); this.pb = new Float32Array(N); this.pc = new Float32Array(N);
    this.runW = 0; this.phase = 0; this.act = 0; this.time = Math.random() * 10;
    this.lastPos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.first = true;
  }

  setFade(a) { this.uniforms.uFade.value = a; }
  setTeam(c) { this.uniforms.uTeam.value.copy(c); }

  // Aim a bone whose rest direction is `rest` along `d` (given in its parent's space).
  aim(bone, rest, x, y, z) {
    _v.set(x, y, z).normalize();
    bone.quaternion.setFromUnitVectors(rest, _v);
  }
  aim2(upper, lower, restU, restL, p, o) {
    this.aim(upper, restU, p[o], p[o + 1], p[o + 2]);
    _qi.copy(upper.quaternion).invert();
    _w.set(p[o + 3], p[o + 4], p[o + 5]).normalize().applyQuaternion(_qi);
    lower.quaternion.setFromUnitVectors(restL, _w);
  }

  // s: { x, y, z, face, vx, vy, speed, charging, charge, windup, castKind, throwAge, hitAge,
  //      frozen, slide, leap, stuck, cheer, howl, intro: { id, t }, dt }   (ages in seconds, angles in radians)
  update(s, dt) {
    const B = this.bones, p = this.pose, a = this.pa, b = this.pb;
    if (!s.frozen) this.time += dt;
    const t = this.time;
    // how the hero moves relative to where it looks
    const sp = s.speed || 0;
    let mx = 0, mz = 1;
    if (sp > 0.3) {
      const c = Math.cos(s.face), n = Math.sin(s.face);
      const fwd = (s.vx * c + s.vy * n) / sp, side = (-s.vx * n + s.vy * c) / sp; // side > 0: to the hero's right on screen (world y down)
      mz = fwd; mx = -side;
    }
    const run = clamp01((sp - 0.4) / 2.2);
    this.runW += (run - this.runW) * Math.min(1, dt * 12);
    if (!s.frozen) this.phase += sp * dt * (this.opts.stride || 2.9) / Math.max(0.6, this.height * 0.42);
    idlePose(a, t, this.opts.armOut ?? 0.3);
    if (this.runW > 0.01) { runPose(b, this.phase, mx, mz, Math.min(1, 0.55 + sp / 9), this.opts.armOut ?? 0.3); mixPose(p, a, b, ease(this.runW)); } else p.set(a);

    // actions on top of the legs
    const c = this.pc; c.set(p);
    let w = 0, full = false;
    if (s.stuck) { flailPose(c, t); w = 1; full = true; }
    else if (s.slide) { slidePose(c); w = 1; full = true; }
    else if (s.leap !== undefined && s.leap >= 0) { leapPose(c, s.leap); w = 1; full = true; }
    else if (s.cheer) { cheerPose(c, t); w = 1; full = true; }
    else if (s.windup >= 0 && s.castKind === 'slam') { slamPose(c, s.windup); w = 1; }
    else if (s.windup >= 0 && s.castKind === 'push') { pushPose(c, s.windup); w = 1; }
    else if (s.windup >= 0 && s.castKind === 'howl') { howlPose(c, s.windup * 0.5); w = 1; }
    else if (s.windup >= 0) { chargePose(c, 0.4 + 0.6 * s.windup, t); w = 1; }
    else if (s.charging) { chargePose(c, s.charge, t); w = 1; }
    else if (s.throwAge < 0.3) {
      if (s.castKind === 'slam') slamDown(c, s.throwAge / 0.3); else if (s.castKind === 'push') pushPose(c, 1 - s.throwAge / 0.3); else if (s.castKind === 'howl') howlPose(c, 0.5 + s.throwAge / 0.6); else throwPose(c, s.throwAge / 0.3);
      w = s.throwAge < 0.22 ? 1 : 1 - (s.throwAge - 0.22) / 0.08;
    }
    this.act += ((w > 0 ? 1 : 0) - this.act) * Math.min(1, dt * (w > 0 ? 26 : 9));
    if (w > 0) { this.last = this.last || new Float32Array(N); this.last.set(c); }
    if (this.act > 0.01 && this.last) {
      const k = ease(this.act) * (w > 0 ? Math.max(w, 0.0) : 1);
      mixPose(p, p, this.last, k, 0, full ? N : LL); // upper body only unless it is a full-body move
    }
    if (s.hitAge < 0.28) { c.set(p); flinchPose(c, 1 - s.hitAge / 0.28); mixPose(p, p, c, 1, HIPR, AL); }
    // a short lag takes the snap out of changes from one move to the next
    if (dt > 0 && this.smooth) { const k = Math.min(1, dt * 30), sm = this.smooth; for (let i = 0; i < N; i++) { sm[i] += (p[i] - sm[i]) * k; p[i] = sm[i]; } }
    else { this.smooth = this.smooth || new Float32Array(N); this.smooth.set(p); }

    // ---- the entrance on the hero select screen
    let act = null;
    if (s.intro && INTRO[s.intro.id] && s.intro.t < INTRO[s.intro.id][0]) {
      const [len, fn] = INTRO[s.intro.id], u = s.intro.t;
      act = { y: 0, yaw: 0, roll: 0, tilt: 0, ball: null };
      c.set(p); fn(c, u, act);
      const head = c[HEAD + 1]; // a full turn of the head must not be blended or smoothed away
      mixPose(p, p, c, ease(clamp01(u / 0.12)) * ease(clamp01((len - u) / 0.25))); p[HEAD + 1] = head;
    }
    this.ball = act && act.ball;

    // ---- apply
    const H = 1; // bone offsets are in model units (height 1)
    B.hips.position.set(this.rest.hips.x + p[HIP] * H, this.rest.hips.y + p[HIP + 1] * H, this.rest.hips.z + p[HIP + 2] * H);
    B.hips.rotation.set(p[HIPR], p[HIPR + 1], p[HIPR + 2], 'YXZ');
    B.chest.rotation.set(p[CHEST], p[CHEST + 1], p[CHEST + 2], 'YXZ');
    B.head.rotation.set(p[HEAD], p[HEAD + 1], p[HEAD + 2], 'YXZ');
    const D = this.dirs;
    this.aim2(B.armL1, B.armL2, D.armL1, D.armL2, p, AL);
    this.aim2(B.armR1, B.armR2, D.armR1, D.armR2, p, AR);
    if (!this.legless) { this.aim2(B.legL1, B.legL2, D.legL1, D.legL2, p, LL); this.aim2(B.legR1, B.legR2, D.legR1, D.legR2, p, LR); }
    if (!this.legless && B.footL) {
      if (act) { // keep the lower foot on the ground and both soles level
        let low = 0, rest = 0;
        for (const q of ['L', 'R']) {
          const up = B['leg' + q + '1'], lo = B['leg' + q + '2'], a1 = this.rest['leg' + q + '2'], a2 = this.rest['foot' + q];
          _qi.copy(up.quaternion).multiply(lo.quaternion);
          low = Math.min(low, _v.copy(a1).applyQuaternion(up.quaternion).y + _w.copy(a2).applyQuaternion(_qi).y); rest = Math.min(rest, a1.y + a2.y);
          B['foot' + q].quaternion.copy(_qi).invert();
        }
        B.hips.position.y += rest - low; this.level = true;
      } else if (this.level) { B.footL.quaternion.identity(); B.footR.quaternion.identity(); this.level = false; }
    }

    // ---- world transform
    const g = this.group;
    g.position.set(s.x, s.z || 0, s.y);
    // turn quickly, but not in a single frame
    const want = Math.PI / 2 - s.face;
    if (dt > 0 && this.yaw !== undefined && !s.stuck) { let d = want - this.yaw; d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2; this.yaw += d * Math.min(1, dt * 24); } else this.yaw = want;
    g.rotation.set(0, this.yaw, 0);
    let tilt = p[TILT], roll = p[ROLL], lift = 0;
    if (s.slide) { tilt = 1.32; lift = this.height * 0.16; }
    if (s.stuck) tilt = 0;
    this.tilt.rotation.set(tilt, 0, roll);
    this.tilt.position.y = lift;
    if (act) { g.rotation.y += act.yaw; this.tilt.rotation.z += act.roll; this.tilt.rotation.x += act.tilt; this.tilt.position.y += act.y * this.height; }
    if (this.legless && !s.frozen) { // no legs: hop along
      const hop = Math.abs(Math.sin(this.phase * 0.9)) * 0.16 * this.runW * this.height;
      this.tilt.position.y += hop;
      this.tilt.rotation.x += 0.16 * this.runW * mz; this.tilt.rotation.z += -0.12 * this.runW * mx;
    }

    // ---- ears and tails trail behind
    if (this.first) { this.lastPos.copy(g.position); this.first = false; }
    _v.copy(g.position).sub(this.lastPos).divideScalar(Math.max(dt, 1e-3)); this.lastPos.copy(g.position);
    if (_v.lengthSq() > 900) _v.set(0, 0, 0);   // a respawn or a blink is not a movement
    this.vel.lerp(_v, Math.min(1, dt * 10));
    const cf = Math.cos(g.rotation.y), sf = Math.sin(g.rotation.y);
    const lvx = (this.vel.x * cf - this.vel.z * sf) / this.height, lvz = (this.vel.x * sf + this.vel.z * cf) / this.height;
    for (const sp2 of this.springs) {
      const tx = -lvz * 0.11 * sp2.amp + Math.sin(t * 2.3 + sp2.bone.id) * 0.05 * sp2.amp + Math.sin(this.phase * 2) * 0.1 * this.runW * sp2.amp;
      const tz = lvx * 0.11 * sp2.amp + (sp2.amp === 1 ? Math.sin(t * 3.1) * 0.22 : 0);
      sp2.vx += ((tx - sp2.x) * sp2.stiff - sp2.vx * sp2.damp) * dt; sp2.vz += ((tz - sp2.z) * sp2.stiff - sp2.vz * sp2.damp) * dt;
      sp2.x += sp2.vx * dt; sp2.z += sp2.vz * dt;
      if (sp2.x > 0.6) { sp2.x = 0.6; sp2.vx = 0; } else if (sp2.x < -0.6) { sp2.x = -0.6; sp2.vx = 0; }
      if (sp2.z > 0.6) { sp2.z = 0.6; sp2.vz = 0; } else if (sp2.z < -0.6) { sp2.z = -0.6; sp2.vz = 0; }
      sp2.bone.rotation.set(sp2.x, 0, sp2.z);
    }
  }

  // world position of a hand / the head, for attaching snowballs and name plates
  point(name, out) { const b = this.bones[name]; if (!b) return out.copy(this.group.position); b.updateWorldMatrix(true, false); return out.setFromMatrixPosition(b.matrixWorld); }

  // where the snowball of an entrance is right now; returns its radius (0: there is none)
  ballAt(out) {
    const b = this.ball; if (!b || !(b.r > 0.001)) return 0;
    this.group.updateMatrixWorld(true);
    const spot = (n, v) => {
      if (n !== 'head') return this.point('hand' + n, v).add(_e3.set(0, 0.03 + b.r, 0));
      const R = this.rest; return this.bones.head.localToWorld(v.set(0, 1 - R.hips.y - R.chest.y - R.head.y + b.r * 0.9, 0));
    };
    spot(b.from, out);
    if (b.to) { spot(b.to, _w2); out.lerp(_w2, b.u); out.y += 4 * b.u * (1 - b.u) * b.h; }
    return b.r;
  }

  dispose() { for (const m of this.materials) m.dispose(); }
}

void _q; void _e;
