// Draws one frame of a world (or a world-like object rebuilt from network snapshots) in 3D.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GameCamera } from './camera.js';
import { Assets } from './assets.js';
import { Stage, SKY } from './stage.js';
import { INTRO } from './intros.js';
import { HeroModel } from './hero.js';
import { Things } from './things.js';
import { Fx, cssColor } from './fx3.js';
import { Marks } from './marks.js';
import { Trails } from './trails.js';
import { Overlay } from './overlay.js';
import { TEAM_COLORS } from './mat.js';
import { BASIC, PROJ } from '../sim/heroes.js';
import { lerp, clamp, len } from '../sim/geom.js';

const TPS = 60;
export const GIFT_COLOR = { mitts: '#ffd95e', skates: '#5ec8ff', plough: '#ff7a3d', globe: '#b9ffe9' };
// how tall each hero stands (world units); the hit box is p.hero.r
export const HEIGHT = { pip: 2.15, bruno: 3.3, fenna: 2.55, knut: 2.8, greta: 2.95, hoot: 2.2, bertha: 3.0, hazel: 2.85, mika: 2.7, bucky: 2.25, lumi: 2.6, sunny: 2.3 };
// how each hero carries itself: armOut = how far the arms hang away from the body, stride = step length
export const LOOK = {
  pip: { armOut: 0.5, stride: 3.6 }, bruno: { armOut: 0.44, stride: 2.5 }, fenna: { armOut: 0.24, stride: 3.0 }, knut: { armOut: 0.5 }, greta: { armOut: 0.28 }, hoot: { armOut: 0.62, stride: 3.6 },
  bertha: { armOut: 0.46, stride: 2.5 }, hazel: { armOut: 0.26, stride: 3.0 }, mika: { armOut: 0.34 }, bucky: { armOut: 0.4, stride: 3.3 }, lumi: { armOut: 0.26, stride: 3.0 }, sunny: { armOut: 0.7, stride: 3.6 },
};
const CAST_KIND = { slam: 'slam', gale: 'slam', boulder: 'slam', wall: 'push', campfire: 'push', cannon: 'push', bubble: 'push', howl: 'howl' };
const WHITE = new THREE.Color(1, 1, 1), GOLD = new THREE.Color('#ffe178'), _c = new THREE.Color(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _r = new THREE.Vector3();

export class Renderer {
  constructor(canvas) {
    this.cv = canvas;
    const gl = this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
    gl.setPixelRatio(1);
    gl.shadowMap.enabled = true; gl.shadowMap.type = THREE.PCFShadowMap;
    gl.toneMapping = THREE.NeutralToneMapping; gl.outputColorSpace = THREE.SRGBColorSpace;
    this.cam = new GameCamera();
    this.fx = new Fx();
    this.marks = new Marks();
    this.overlay = new Overlay(canvas);
    this.assets = new Assets();
    this.heroes = new Map();    // player id -> view
    this.tops = new Map();
    this.anim = new Map();
    this.time = 0; this.debug = false; this.ballTrack = null;
    this.cheer = [0, 0]; this.hitMark = 0; this.hitBig = false;
    this.emotes = new Map();
    this.quality = 1; this.slowFrames = 0; this.fancy = true; this.gfx = 'auto';
    this.light = { name: 'day', set: (k) => { this.light.name = SKY[k] ? k : 'day'; if (this.stage) this.applySky(); } };
    this.decals = { foot() {}, track() {}, crater() {}, clear() {}, update() {} };
    this.ready = false;
  }

  // Load the models and build the scene. onProgress(0..1)
  async load(onProgress) {
    const gl = this.gl;
    await this.assets.load((d, t) => onProgress && onProgress(d / t * 0.9), Math.min(8, gl.capabilities.getMaxAnisotropy()));
    this.stage = new Stage(gl, this.assets, {});
    this.decals = this.stage.trail;
    this.scene = this.stage.scene;
    this.things = new Things(this.stage, this.fx, this.marks);
    this.trails = this.things.trails = new Trails();
    this.scene.add(this.fx.points, this.marks.mesh, this.trails.mesh);
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(gl, rt);
    this.composer.addPass(new RenderPass(this.scene, this.cam.cam));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.6, 1.0);
    this.composer.addPass(this.bloom);
    // colour grade: a little more colour and contrast, darker corners
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uSat: { value: 1.12 }, uContrast: { value: 1.06 }, uVig: { value: 0.32 }, uTint: { value: new THREE.Color(1, 1, 1) } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uSat, uContrast, uVig; uniform vec3 uTint; varying vec2 vUv;
        void main() { vec4 c = texture2D( tDiffuse, vUv ); float l = dot( c.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
          vec3 col = mix( vec3( l ), c.rgb, uSat ); col = ( col - 0.18 ) * uContrast + 0.18; col *= uTint;
          vec2 d = vUv - 0.5; col *= 1.0 - uVig * smoothstep( 0.25, 0.95, dot( d, d ) * 2.2 );
          gl_FragColor = vec4( max( col, 0.0 ), c.a ); }`,
    });
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
    // the ice mirrors heroes and snowballs: they are drawn once more from below the surface
    this.mirrorCam = new THREE.PerspectiveCamera(); this.mirrorCam.layers.set(1);
    this.mirrorRT = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    this.stage.groundMat.userData.u.uRefl.value = this.mirrorRT.texture;
    this.stage.sun.layers.enable(1); this.stage.fill.layers.enable(1);
    for (const o of [this.things.ball, this.things.ice]) o.layers.enable(1);
    this.ready = true;
    this.setGraphics(this.gfx);
    this.applySky();
    this.resize();
    gl.compile(this.scene, this.cam.cam);
    if (onProgress) onProgress(1);
  }

  applySky() {
    this.stage.setSky(this.light.name);
    const sky = this.stage.sky, night = this.light.name === 'night';
    this.fx.material.uniforms.uTint.value.set(sky.snow).multiplyScalar(night ? 0.5 : this.light.name === 'dusk' ? 0.85 : 1);
    this.marks.dim = night ? 0.75 : 1;
    if (this.bloom) this.bloom.strength = night ? 0.5 : this.light.name === 'dusk' ? 0.4 : 0.3;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2) * this.quality;
    const w = Math.max(320, Math.round(this.cv.clientWidth * dpr)), h = Math.max(240, Math.round(this.cv.clientHeight * dpr));
    if (this.w === w && this.h === h) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.gl.setSize(w, h, false);
    if (this.composer) { this.composer.setSize(w, h); this.mirrorRT.setSize(w >> 1, h >> 1); }
    this.cam.resize(w, h);
    this.overlay.resize(w, h);
  }

  // 'auto' adapts while playing, 'high' never lowers anything, 'low' is for weak graphics cards
  setGraphics(mode) {
    this.gfx = mode === 'high' || mode === 'low' ? mode : 'auto';
    const low = this.gfx === 'low';
    this.quality = low ? 0.8 : 1; this.fancy = !low; this.slowFrames = 0;
    if (this.stage) {
      const sh = this.stage.sun.shadow, size = low ? 1024 : 2048;
      if (sh.mapSize.x !== size) { sh.mapSize.set(size, size); if (sh.map) { sh.map.dispose(); sh.map = null; } }
      this.stage.snowfall.material.uniforms.uAmount.value = low ? 0.6 : 1;
      this.cheapGround(low);
      if (this.bloom) this.bloom.enabled = true;
    }
    this.w = 0; this.resize();
  }

  cheapGround(on) {
    const m = this.stage.groundMat, has = !!(m.defines && m.defines.LOWQ);
    if (on === has) return;
    m.defines = m.defines || {};
    if (on) m.defines.LOWQ = 1; else delete m.defines.LOWQ;
    m.needsUpdate = true;
  }

  // Lower the resolution step by step when the machine cannot keep up.
  adapt(dt) {
    if (this.gfx !== 'auto') return;
    this.slowFrames = Math.max(0, this.slowFrames + (dt > 0.024 ? 1 : -0.6));
    if (this.slowFrames > 75) {
      this.slowFrames = 0;
      if (this.quality > 0.7) this.quality = Math.max(0.7, this.quality - 0.15);
      else if (this.fancy) { this.fancy = false; this.bloom.enabled = false; this.cheapGround(true); }
      else if (this.quality > 0.5) this.quality = 0.5;
      this.resize();
    }
  }

  reset(sky) {
    this.emotes.clear(); this.cheer[0] = this.cheer[1] = 0; this.fx.clear(); this.anim.clear(); this.ballTrack = null; this.cam.x = 0; this.cam.y = 0;
    if (sky) this.light.name = SKY[sky] ? sky : 'day';
    if (!this.ready) return;
    this.applySky();
    this.decals.clear();
    for (const v of this.heroes.values()) this.dropHero(v);
    this.heroes.clear(); this.tops.clear();
    this.things.reset(); this.trails.clear();
  }

  // A picture of a hero for the menus (cached). opts: { pose: 'idle' | 'throw' | 'cheer', px }
  portrait(heroId, team, opts = {}) {
    const px = opts.px || 320, pose = opts.pose || 'idle', key = heroId + team + pose + px + (opts.bust ? 'b' : '');
    this.pics = this.pics || new Map();
    if (this.pics.has(key)) return this.pics.get(key);
    const gl = this.gl;
    if (!this.pScene) {
      const s = this.pScene = new THREE.Scene();
      s.add(new THREE.HemisphereLight(0xffffff, 0xaec0e0, 2.1));
      const key1 = new THREE.DirectionalLight(0xfff2dc, 2.8); key1.position.set(-2, 3, 4); s.add(key1);
      const rim = new THREE.DirectionalLight(0x9fd0ff, 1.6); rim.position.set(3, 2, -3); s.add(rim);
      this.pCam = new THREE.OrthographicCamera(-0.62, 0.62, 1.14, -0.1, 0.1, 20);
    }
    const model = new HeroModel(this.assets.hero(heroId), { ...(LOOK[heroId] || {}), height: 1, team: TEAM_COLORS[team] });
    model.time = 1.3; model.act = 1;
    model.update({ x: 0, y: 0, z: 0, face: Math.PI / 2 - 0.42, vx: 0, vy: 0, speed: 0, charging: pose === 'throw', charge: 1, windup: -1, throwAge: 9, hitAge: 9, frozen: false, slide: false, cheer: pose === 'cheer' }, 0);
    model.uniforms.uRimAmt.value = 0.35; model.uniforms.uRim.value.copy(TEAM_COLORS[team]);
    this.pScene.add(model.group);
    const pc = this.pCam;
    if (opts.bust) {
      model.group.updateMatrixWorld(true);
      const neck = model.point('head', _v).y, half = Math.max(0.24, (1.05 - neck) * 0.5 + 0.1), mid = neck + (1.02 - neck) * 0.5 - 0.02;
      pc.left = -half; pc.right = half; pc.top = mid + half; pc.bottom = mid - half;
    } else { pc.left = -0.62; pc.right = 0.62; pc.top = 1.14; pc.bottom = -0.1; }
    pc.position.set(0, 0, 6); pc.lookAt(0, 0, 0); pc.updateProjectionMatrix();
    const rt = new THREE.WebGLRenderTarget(px, px, { samples: 4 });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const oldRt = gl.getRenderTarget(), oldCol = gl.getClearColor(new THREE.Color()), oldA = gl.getClearAlpha();
    gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); gl.clear();
    gl.render(this.pScene, this.pCam);
    const buf = new Uint8Array(px * px * 4);
    gl.readRenderTargetPixels(rt, 0, 0, px, px, buf);
    gl.setRenderTarget(oldRt); gl.setClearColor(oldCol, oldA);
    this.pScene.remove(model.group); model.dispose(); rt.dispose();
    const cv = document.createElement('canvas'); cv.width = cv.height = px;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(px, px);
    for (let y = 0; y < px; y++) img.data.set(buf.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
    ctx.putImageData(img, 0, 0);
    this.pics.set(key, cv);
    return cv;
  }

  // The same picture, but alive: the hero makes an entrance (when `intro` is a new object), then
  // breathes, turns a little and throws now and then.
  // Used for the big picture on the hero select screen; returns a canvas that is redrawn on every call.
  showcase(heroId, team, time, intro = null, px = 520) {
    this.portrait(heroId, team, { px: 64 });       // makes sure the little studio exists
    let s = this.show;
    if (!s) {
      s = this.show = { key: '', model: null, rt: new THREE.WebGLRenderTarget(px, px, { samples: 4 }), buf: new Uint8Array(px * px * 4), cv: document.createElement('canvas'), t: 0 };
      s.rt.texture.colorSpace = THREE.SRGBColorSpace;
      s.cv.width = s.cv.height = px; s.ctx = s.cv.getContext('2d'); s.img = s.ctx.createImageData(px, px);
    }
    const key = heroId + team;
    if (s.key !== key) {
      if (s.model) { this.pScene.remove(s.model.group); s.model.dispose(); }
      s.model = new HeroModel(this.assets.hero(heroId), { ...(LOOK[heroId] || {}), height: 1, team: TEAM_COLORS[team] });
      s.model.uniforms.uRimAmt.value = 0.35; s.model.uniforms.uRim.value.copy(TEAM_COLORS[team]);
      s.key = key; s.t0 = time; s.last = time;
    }
    if (s.intro !== intro) { s.intro = intro; s.t0 = time; s.last = time; }
    const dt = Math.min(0.05, Math.max(0, time - s.last)); s.last = time;
    const act = intro && INTRO[heroId], len = act ? act[0] : 0, since = time - s.t0, after = Math.max(0, since - len);
    const t = after > 0 || !act ? (after + 1.2) % 5.2 : 0;
    s.model.update({ x: 0, y: 0, z: 0, face: Math.PI / 2 - 0.3 + Math.sin(after * 0.6) * 0.45, intro: act ? { id: heroId, t: since } : null, vx: 0, vy: 0, speed: 0, charging: t > 3.4 && t < 4.3, charge: clamp((t - 3.4) / 0.8, 0, 1), windup: -1, throwAge: t >= 4.3 ? t - 4.3 : 9, hitAge: 9, frozen: false, slide: false }, dt);
    const gl = this.gl, pc = this.pCam;
    { const half = heroId === 'pip' || heroId === 'hoot' ? 0.8 : 0.71; pc.left = -half; pc.right = half; pc.bottom = -0.1; pc.top = 2 * half - 0.1; pc.updateProjectionMatrix(); }
    this.pScene.add(s.model.group);
    if (!s.ball) { s.ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshStandardMaterial({ color: 0xf4f9ff, roughness: 0.95 })); }
    const br = s.model.ballAt(s.ball.position);
    if (br) { s.ball.scale.setScalar(br); this.pScene.add(s.ball); }
    const oldRt = gl.getRenderTarget(), oldCol = gl.getClearColor(new THREE.Color()), oldA = gl.getClearAlpha();
    gl.setRenderTarget(s.rt); gl.setClearColor(0x000000, 0); gl.clear();
    gl.render(this.pScene, pc);
    gl.readRenderTargetPixels(s.rt, 0, 0, px, px, s.buf);
    gl.setRenderTarget(oldRt); gl.setClearColor(oldCol, oldA);
    this.pScene.remove(s.model.group); this.pScene.remove(s.ball);
    for (let y = 0; y < px; y++) s.img.data.set(s.buf.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
    s.ctx.putImageData(s.img, 0, 0);
    return s.cv;
  }

  // Render what the ice reflects (everything on layer 1) from the mirrored camera.
  mirror() {
    const U = this.stage.groundMat.userData.u, cam = this.cam, c = cam.cam;
    const on = this.fancy && Math.abs(cam.x) < 27 && Math.abs(cam.y) < 19;
    U.uReflOn.value = on ? 1 : 0;
    if (!on) return;
    const m = this.mirrorCam, gl = this.gl, sc = this.scene;
    m.fov = c.fov; m.aspect = c.aspect; m.near = c.near; m.far = c.far; m.updateProjectionMatrix();
    m.position.set(c.position.x, -c.position.y, c.position.z);
    m.lookAt(cam.fx, 0, cam.fz);
    m.updateMatrixWorld();
    U.uReflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const bg = sc.background, auto = gl.shadowMap.autoUpdate;
    sc.background = null; gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(this.mirrorRT); gl.setClearColor(0x000000, 0); gl.clear();
    gl.render(sc, m);
    gl.setRenderTarget(null); sc.background = bg; gl.shadowMap.autoUpdate = auto;
  }

  // interpolated render position
  ip(o, alpha) {
    if (o._pred) { o._rx = o._pred.x; o._ry = o._pred.y; return; } // predicted by the network client
    if (o._px === undefined || Math.abs(o.x - o._px) > 3 || Math.abs(o.y - o._py) > 3) { o._rx = o.x; o._ry = o.y; }
    else { o._rx = o._px + (o.x - o._px) * alpha; o._ry = o._py + (o.y - o._py) * alpha; }
  }

  // ------------------------------------------------------------------ heroes

  makeHero(p) {
    const gltf = this.assets.hero(p.hero.id);
    const h = HEIGHT[p.hero.id] || 2.3;
    const model = new HeroModel(gltf, { ...(LOOK[p.hero.id] || {}), height: h, team: TEAM_COLORS[p.team] });
    const T = this.things;
    const v = { model, id: p.id, hero: p.hero.id, team: p.team, h, lastCast: null, cheerT: 0 };
    v.bubble = new THREE.Mesh(T.geo.sphere, T.mat.bubble); v.bubble.visible = false; v.bubble.renderOrder = 6;
    v.ice = new THREE.Mesh(T.geo.spikes, T.mat.iceShell); v.ice.visible = false;
    v.hand = new THREE.Mesh(T.geo.ball, T.mat.snow); v.hand.visible = false; v.hand.castShadow = true;
    v.goo = new THREE.Mesh(T.geo.dome, T.mat.amber); v.goo.visible = false;
    this.scene.add(model.group, v.bubble, v.ice, v.hand, v.goo);
    for (const o of [...model.meshes, v.ice, v.hand]) o.layers.enable(1);   // seen in the ice
    this.tops.set(p.id, h);
    return v;
  }
  dropHero(v) { this.scene.remove(v.model.group, v.bubble, v.ice, v.hand, v.goo); v.model.dispose(); }

  // cheering and laughing emotes are acted out for a moment
  acting(id) { const e = this.emotes.get(id); return !!e && (e.k === 0 || e.k === 3) && e.t > 0.9 && e.t < 2.1; }

  heroPoint(id, bone, out) {
    const v = this.heroes.get(id);
    if (!v || !v.model.group.visible) return null;
    return v.model.point(bone, out);
  }

  updateHeroes(world, me, time, dt) {
    const tick = world.tick, fx = this.fx, marks = this.marks, ball = world.ball;
    const seen = new Set();
    const scored = (world.phase === 'goal' || world.phase === 'over') ? (world.phase === 'over' ? world.winner : world.lastGoalTeam) : -1;
    for (const p of world.players) {
      seen.add(p.id);
      let v = this.heroes.get(p.id);
      if (v && (v.hero !== p.hero.id || v.team !== p.team)) { this.dropHero(v); v = null; }
      if (!v) { v = this.makeHero(p); this.heroes.set(p.id, v); }
      const m = v.model, g = m.group, U = m.uniforms;
      v.bubble.visible = v.ice.visible = v.hand.visible = v.goo.visible = false;
      this.things.snowman(p, !p.alive);
      if (!p.alive) { g.visible = false; continue; }
      const hidden = p.stealthT > 0;
      p._hidden = hidden && !!me && me.team !== p.team;
      if (hidden && Math.random() < 0.35) fx.add('puff', p._rx + (Math.random() - 0.5) * 0.5, p._ry + (Math.random() - 0.5) * 0.3, 0.08, 0, 0, 0.5, 0.35, 0.12, '#ffffff', 1);
      g.visible = !p._hidden;
      if (p._hidden) continue;

      const sp = len(p.vx, p.vy);
      if (p.cast) v.lastCast = p.cast.id; else if (p.charging) v.lastCast = 'snow';
      const isMe = !!me && p.id === me.id;
      const s = {
        x: p._rx, y: p._ry, z: p.z || 0, face: p.dash ? Math.atan2(p.dash.dy, p.dash.dx) : p.face, vx: p.vx, vy: p.vy, speed: sp,
        charging: p.charging, charge: clamp(p.charge / BASIC.chargeMax, 0, 1),
        windup: p.cast && p.cast.T > 0 ? 1 - p.cast.t / p.cast.T : -1,
        castKind: CAST_KIND[p.cast ? p.cast.id : v.lastCast] || 'throw',
        throwAge: (tick - p.lastThrow) / TPS, hitAge: (tick - p.hitTick) / TPS,
        frozen: p.frozen, slide: !!p.dash, leap: p.leap ? clamp((p.z || 0) / 2.2, 0, 1) * 0.5 : undefined,
        stuck: !!p.stuck, cheer: (scored === p.team || this.acting(p.id)) && !p.stuck,
      };
      m.update(s, dt);

      // rolled up in the big ball: stuck to its surface, going round with it
      if (p.stuck && ball.active) {
        const st = p.stuck, c = Math.cos(st.phi), n = Math.sin(st.phi), r = ball.r;
        _r.set(st.dx * n, c, st.dy * n).normalize();
        g.position.set(ball._rx + _r.x * r * 0.7, r * 0.97 + _r.y * r * 0.7, ball._ry + _r.z * r * 0.7);
        g.quaternion.setFromUnitVectors(_up, _r);
      }

      // look
      const flash = Math.max(0, 1 - (tick - p.hitTick) / 7);
      U.uFlash.value = flash * flash * 0.38;
      U.uTintAmt.value = p.frozen ? 0.7 : p.slowT > 0 ? 0.28 : 0;
      U.uRim.value.copy(isMe ? WHITE : TEAM_COLORS[p.team]);
      U.uRimAmt.value = (isMe ? 0.3 : 0.42) + (p.invulnT > 0 ? 0.9 + 0.5 * Math.sin(time * 14) : 0) + (p.hasteT > 0 ? 0.5 : 0);
      m.setFade(hidden ? 0.45 : 1);

      // extras
      const cx = g.position.x, cz = g.position.z, cy = g.position.y;
      if (p.shieldT > 0 || p.reflectT > 0) {
        v.bubble.visible = true;
        v.bubble.position.set(cx, cy + v.h * 0.5, cz);
        v.bubble.scale.setScalar(v.h * (p.reflectT > 0 ? 0.68 + Math.sin(time * 20) * 0.02 : 0.64));
      }
      if (p.frozen) { v.ice.visible = true; v.ice.position.set(cx, cy + v.h * 0.48, cz); v.ice.scale.set(v.h * 0.42, v.h * 0.6, v.h * 0.42); v.ice.rotation.y = p.id; }
      if (p.rootT > 0) { v.goo.visible = true; v.goo.position.set(cx, 0, cz); v.goo.scale.set(p.hero.r * 1.5, 0.3, p.hero.r * 1.5); }
      if ((p.charging || (p.cast && s.castKind === 'throw')) && !p.stuck) {
        const k = p.charging ? s.charge : 0.5;
        m.point('handR', _v);
        v.hand.visible = true; v.hand.position.copy(_v); v.hand.position.y += 0.12;
        v.hand.scale.setScalar(lerp(BASIC.r[0], BASIC.r[1], k) * (p.charging ? 1 : 0.9));
        v.hand.rotation.set(time * 5, time * 3, 0);
      }
      if (p.hasteT > 0 && sp > 2 && Math.random() < 0.5) fx.add('puff', p._rx - p.vx / sp * 0.4, p._ry - p.vy / sp * 0.4, 0.15, -p.vx * 0.1, -p.vy * 0.1, 0.6, 0.3, 0.13, '#ffffff', 1);
      if (p.slowT > 0 && Math.random() < 0.12) fx.add('flake', p._rx + (Math.random() - 0.5) * 0.8, p._ry + (Math.random() - 0.5) * 0.4, v.h * 0.8, 0, 0, -0.8, 0.6, 0.1, '#bfe6ff', 0);

      // ring under the feet
      if (!p.stuck) {
        const tc = TEAM_COLORS[p.team];
        marks.ring(p._rx, p._ry, p.hero.r + 0.2, isMe ? 0.11 : 0.08, isMe ? WHITE : tc, isMe ? 0.9 : 0.75);
        if (isMe) marks.disc(p._rx, p._ry, p.hero.r + 0.14, tc, 0.22);
        if (p.gift) {
          const col = cssColor(GIFT_COLOR[p.gift]);
          marks.disc(p._rx, p._ry, 1.0, col, 0.2);
          marks.ring(p._rx, p._ry, 1.02 + Math.sin(time * 6) * 0.04, 0.09, col, 0.9, 10, time * 0.7);
          if (Math.random() < 0.18) fx.add('spark', p._rx + (Math.random() - 0.5), p._ry + (Math.random() - 0.5) * 0.6, 0.3, 0, 0, 1.8, 0.5, 0.08, GIFT_COLOR[p.gift], 0);
        }
      }
    }
    for (const [id, v] of this.heroes) if (!seen.has(id)) { this.dropHero(v); this.heroes.delete(id); this.tops.delete(id); }
  }

  // walk cycles leave foot prints, the ball leaves a track
  animate(world, dt) {
    const decals = this.decals, fx = this.fx;
    for (const p of world.players) {
      let a = this.anim.get(p.id);
      if (!a) { a = { walk: 0, step: 0, lx: p._rx, ly: p._ry }; this.anim.set(p.id, a); }
      const sp = len(p.vx, p.vy);
      if (p.alive && sp > 0.6 && !p.leap && !p.frozen && !p.stuck) {
        a.walk += sp * dt * 3.3;
        const st = Math.floor(a.walk / Math.PI);
        if (st !== a.step) {
          a.step = st;
          const ang = Math.atan2(p.vy, p.vx), side = st % 2 ? 1 : -1;
          decals.foot(p._rx - Math.sin(ang) * 0.2 * side, p._ry + Math.cos(ang) * 0.2 * side, ang, p.hero.r);
          if (sp > 3) fx.add('puff', p._rx - Math.sin(ang) * 0.2 * side - p.vx / sp * 0.2, p._ry + Math.cos(ang) * 0.2 * side - p.vy / sp * 0.2, 0.06, -p.vx * 0.12, -p.vy * 0.12, 0.7, 0.28, 0.07 + p.hero.r * 0.06, '#ffffff', 2);
        }
      }
      if (p.dash && p.alive) { decals.track(a.lx, a.ly, p._rx, p._ry, p.hero.r * 0.9); if (Math.random() < 0.6) fx.spray(p._rx, p._ry, 0.1, Math.atan2(-p.dash.dy, -p.dash.dx), 1.2, 1, 4, 0.16); }
      a.lx = p._rx; a.ly = p._ry;
    }
    const b = world.ball;
    if (b.active) {
      if (!this.ballTrack) this.ballTrack = { x: b._rx, y: b._ry };
      const t = this.ballTrack, d = len(b._rx - t.x, b._ry - t.y);
      if (d > 4) { t.x = b._rx; t.y = b._ry; }
      else if (d > 0.2) {
        decals.track(t.x, t.y, b._rx, b._ry, b.r * 0.8);
        const sp = len(b.vx, b.vy);
        if (sp > 2.5) fx.spray(b._rx - b.vx / sp * b.r * 0.6, b._ry - b.vy / sp * b.r * 0.6, 0.1, Math.atan2(-b.vy, -b.vx), 2.2, 1 + (sp > 6 ? 1 : 0), sp * 0.5, 0.2);
        t.x = b._rx; t.y = b._ry;
      }
    } else this.ballTrack = null;
  }

  // ------------------------------------------------------------------ telegraphs on the ground

  groundMarks(world, me, time, mouse) {
    const marks = this.marks;
    for (const p of world.players) {
      if (!p.alive || (p.stealthT > 0 && me && p.team !== me.team)) continue;
      const tc = TEAM_COLORS[p.team];
      if (p.cast && p.cast.T > 0) {
        const u = 1 - p.cast.t / p.cast.T, id = p.cast.id;
        if (id === 'slam') {
          const r = p.hero.extra.radius;
          marks.disc(p._rx, p._ry, r, tc, 0.16); marks.disc(p._rx, p._ry, r * u, tc, 0.3); marks.ring(p._rx, p._ry, r, 0.12, tc, 0.95);
        } else if (id === 'icicle' || id === 'boulder' || id === 'hook' || id === 'freeze' || id === 'sap') {
          const d = PROJ[p.hero.special.proj], rng = Math.min(d.range, 16);
          const fxv = Math.cos(p.face), fyv = Math.sin(p.face);
          marks.line(p._rx + fxv * 0.7, p._ry + fyv * 0.7, p._rx + fxv * rng, p._ry + fyv * rng, d.r * 2 * (id === 'icicle' ? 0.7 : 0.95), tc, 0.2 + 0.4 * u);
        } else if (id === 'gale') {
          const def = p.hero.extra;
          marks.sector(p._rx, p._ry, def.range, p.face, def.half, tc, 0.18 + 0.3 * u);
        }
      }
      if (p.leap) { const r = p.hero.extra.radius; marks.disc(p.leap.x1, p.leap.y1, r, tc, 0.18); marks.ring(p.leap.x1, p.leap.y1, r, 0.1, tc, 0.95); }
    }
    for (const q of world.projectiles) {
      if (!q.lob) continue;
      const d = PROJ[q.kind], tc = TEAM_COLORS[q.team], u = q.lob.t / q.lob.T;
      marks.disc(q.lob.x1, q.lob.y1, d.aoe, tc, 0.15); marks.disc(q.lob.x1, q.lob.y1, d.aoe * u, tc, 0.3);
      marks.ring(q.lob.x1, q.lob.y1, d.aoe, 0.12, tc, 0.95, 20, time * 0.5);
    }
    // my own aim line while packing a snowball
    if (me && me.alive && me.charging && mouse) {
      const c = clamp(me.charge / BASIC.chargeMax, 0, 1);
      const range = lerp(BASIC.range[0], BASIC.range[1], c), rad = lerp(BASIC.r[0], BASIC.r[1], c);
      const ang = Math.atan2(mouse.wy - me._ry, mouse.wx - me._rx), full = c >= 1;
      marks.line(me._rx + Math.cos(ang) * 0.8, me._ry + Math.sin(ang) * 0.8, me._rx + Math.cos(ang) * range, me._ry + Math.sin(ang) * range, rad * 1.7, full ? GOLD : WHITE, full ? 0.5 + Math.sin(time * 18) * 0.15 : 0.2 + c * 0.25);
    }
    const b = world.ball;
    if (b.active) {
      if (b.lastTeam >= 0) marks.ring(b._rx, b._ry, b.r * 1.12, 0.14, TEAM_COLORS[b.lastTeam], 0.85);
      if (b.lockT > 0 && world.phase === 'play') marks.ring(b._rx, b._ry, b.r * 1.35, 0.16, WHITE, 0.9, 0, 0, b.lockT / 120);
    }
    // the goal that was just scored in flashes
    let gl = 0, gr = 0;
    if (world.phase === 'goal' || world.phase === 'over') {
      const t = world.lastGoalTeam, k = 0.55 + 0.45 * Math.sin(time * 14);
      if (t === 0) gr = k; else if (t === 1) gl = k;
    }
    this.stage.goalGlow(gl, gr);
  }

  // ------------------------------------------------------------------ frame

  draw(world, meId, alpha, dt, mouse) {
    if (!this.ready) return;
    this.resize();
    const cam = this.cam, fx = this.fx;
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
    } else if (me && me.respawnT > 90 && ball.active) { tx = ball._rx; ty = ball._ry; }
    else if (me) { tx = me.spawn ? me.spawn.x : me._rx; ty = me.spawn ? me.spawn.y : me._ry; }
    else if (ball.active) { tx = ball._rx * 0.8; ty = ball._ry * 0.6; }
    if (this.lock) { tx = this.lock.x; ty = this.lock.y; }   // development: fixed view
    const mx = cam.limitX(), my = cam.limitY();
    tx = clamp(tx, -mx, mx); ty = clamp(ty - 0.6, -my - 2.2, my + 1.2);
    const k = 1 - Math.exp(-7 * dt);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
    cam.place(dt, time);

    fx.update(dt);
    this.animate(world, dt);
    for (const t of [0, 1]) this.cheer[t] = Math.max(0, this.cheer[t] - dt * 0.22);

    this.marks.begin();
    this.updateHeroes(world, me, time, dt);
    this.things.mat.bubble.uniforms.uTime.value = time;
    this.things.projectiles(world, time, (id, bone, out) => this.heroPoint(id, bone, out));
    this.things.bigBall(world, time);
    this.things.zonesUpdate(world, time);
    this.things.pickups(world, time);
    this.things.present(world, time);
    this.groundMarks(world, me, time, mouse);
    fx.upload(this.h / (2 * Math.tan(cam.cam.fov * Math.PI / 360)), this.marks);
    this.marks.end();
    this.trails.update(dt, cam.cam.position);

    const bodies = [];
    for (const p of world.players) if (p.alive && !p._hidden) bodies.push({ x: p._rx, y: p._ry });
    if (ball.active) bodies.push({ x: ball._rx, y: ball._ry });
    this.stage.update(dt, time, cam.x, cam.y, bodies, this.cheer, cam.scale);
    this.decals.update(dt);
    this.mirror();

    if (this.fancy) this.composer.render(); else { this.gl.setRenderTarget(null); this.gl.render(this.scene, cam.cam); }

    // ---- flat things on top
    const o = this.overlay;
    o.clear();
    for (const z of world.zones) if (z.kind === 'cannon') o.bar(cam, z.x, z.y, 2.1, z.hp / 45, TEAM_COLORS[z.team].getStyle());
    for (const p of world.players) if (!p.alive && !(me && p.id === me.id) && p.respawnT > 0) o.label(cam, p._rx, p._ry, 2.2, String(Math.ceil(p.respawnT / TPS)), '#dfe9f7', 0.4);
    o.bars(world, me, cam, this.tops);
    o.texts(fx, cam);
    if (this.debug) o.debug(world, cam);
    o.screen(me, time, this.w, this.h);
    o.emotes(world, this.emotes, cam, this.tops, dt);
    o.reticle(me, mouse, cam.scale, this.hitMark, this.hitBig);
    this.hitMark = Math.max(0, this.hitMark - dt * 5);
  }
}

void _c; void _q;
