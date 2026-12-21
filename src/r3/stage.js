// The arena as a 3D scene: ground, walls, scenery, spectators, light and weather.

import * as THREE from 'three';
import { MAP, HALF_W, HALF_H, GOAL_HALF, GOAL_DEPTH } from '../sim/map.js';
import { groundMaterial, plateauGeometry, TrailMap } from './ground.js';
import { teamMaterial, TEAM_COLORS, canvasTexture } from './mat.js';
import { PITCH } from './camera.js';

export const SKY = {
  day: {
    label: 'Day', sunColor: '#fff0d8', sunPower: 2.3, sunDir: [-0.62, 1.0, 0.42], zenith: '#3f86dc', horizon: '#cfe4fa', bounce: '#f1f6ff', env: 0.42,
    snow: '#f7faff', shade: '#c3d7ef', sparkle: 2.2, lamps: 0, exposure: 1.0, aurora: 0, fog: '#c4d9ee', paint: 1, bulbs: 0.9,
  },
  dusk: {
    label: 'Sunset', sunColor: '#ffd3a8', sunPower: 3.0, sunDir: [-1.0, 0.5, 0.22], zenith: '#5a6fd0', horizon: '#ffc9a8', bounce: '#e6d2e0', env: 0.6,
    snow: '#fff7f2', shade: '#c0b8e4', sparkle: 1.6, lamps: 1.0, exposure: 1.0, aurora: 0, fog: '#e6bdb8', paint: 0.9, bulbs: 1.6,
  },
  night: {
    label: 'Northern lights', sunColor: '#9fc0ff', sunPower: 0.9, sunDir: [0.5, 1.0, 0.3], zenith: '#0a1a52', horizon: '#1d4f8a', bounce: '#3a5aa0', env: 0.6,
    snow: '#dfe9ff', shade: '#8fa6dd', sparkle: 0.9, lamps: 1.1, exposure: 1.12, aurora: 1, fog: '#1d2f66', paint: 0.75, bulbs: 2.4,
  },
};

// Which way a generated model looks when it comes out of the pipeline (turned here so that
// "front" is the same for all of them).
export const YAW = { cannon: 2.25 };   // the cannon's muzzle, so that it can be aimed

const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

function skyEnvScene(sky) {
  const scene = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { zenith: { value: new THREE.Color(sky.zenith) }, horizon: { value: new THREE.Color(sky.horizon) }, bounce: { value: new THREE.Color(sky.bounce) }, sun: { value: new THREE.Color(sky.sunColor) }, sunDir: { value: new THREE.Vector3(...sky.sunDir).normalize() }, aurora: { value: sky.aurora } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = normalize( position ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec3 vDir; uniform vec3 zenith, horizon, bounce, sun, sunDir; uniform float aurora;
      void main() { vec3 d = normalize( vDir );
        vec3 c = d.y > 0.0 ? mix( horizon, zenith, pow( d.y, 0.55 ) ) : mix( horizon, bounce, pow( - d.y, 0.35 ) );
        c += sun * pow( max( dot( d, sunDir ), 0.0 ), 24.0 ) * 1.5;
        if ( aurora > 0.0 ) { float band = pow( sin( d.x * 5.0 + sin( d.z * 3.0 ) * 1.5 ) * 0.5 + 0.5, 3.0 ) * smoothstep( 0.05, 0.5, d.y ) * smoothstep( 1.0, 0.55, d.y );
          c += mix( vec3( 0.1, 1.0, 0.55 ), vec3( 0.6, 0.3, 1.0 ), smoothstep( 0.3, 0.9, d.y ) ) * band * 1.4; }
        gl_FragColor = vec4( c, 1.0 ); }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), mat));
  return scene;
}

export class Stage {
  constructor(renderer, assets, opts = {}) {
    this.renderer = renderer; this.assets = assets; this.opts = opts;
    const scene = this.scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xc4d9ee, 62, 150);
    scene.background = new THREE.Color(0xc4d9ee);

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const sh = this.sun.shadow;
    sh.mapSize.set(opts.shadow || 2048, opts.shadow || 2048);
    Object.assign(sh.camera, { left: -27, right: 27, top: 21, bottom: -21, near: 5, far: 160 });
    sh.bias = -0.0006; sh.normalBias = 0.045; sh.radius = 2.2;
    scene.add(this.sun, this.sun.target);
    this.fill = new THREE.HemisphereLight(0xffffff, 0xffffff, 0.35);
    scene.add(this.fill);

    this.trail = new TrailMap(renderer);
    this.groundMat = groundMaterial(this.trail.texture);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 50), this.groundMat);
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
    const plateau = new THREE.Mesh(plateauGeometry(), this.groundMat);
    plateau.receiveShadow = true; plateau.castShadow = true;
    scene.add(ground, plateau);

    this.mats = new Map();
    this.fadeTrees = [];
    this.lamps = []; this.lampGlows = [];
    this.buildWalls();
    this.buildScenery();
    this.buildFence();
    this.buildForest();
    this.buildCrowd();
    this.buildSnowfall();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envs = {};
    this.name = null;
    this.setSky('day');
  }

  // ------------------------------------------------------------------ light

  setSky(name) {
    if (!SKY[name]) name = 'day';
    if (name === this.name) return;
    this.name = name;
    const sky = this.sky = SKY[name], scene = this.scene;
    if (!this.envs[name]) this.envs[name] = this.pmrem.fromScene(skyEnvScene(sky), 0.02).texture;
    scene.environment = this.envs[name];
    scene.environmentIntensity = sky.env;
    scene.fog.color.set(sky.fog); scene.background.set(sky.fog);
    this.sun.color.set(sky.sunColor); this.sun.intensity = sky.sunPower;
    this.sunDir = new THREE.Vector3(...sky.sunDir).normalize();
    this.fill.color.set(sky.zenith); this.fill.groundColor.set(sky.bounce); this.fill.intensity = name === 'night' ? 0.25 : 0.12;
    const U = this.groundMat.userData.u;
    U.uSnow.value.set(sky.snow); U.uShade.value.set(sky.shade); U.uSparkle.value.set(sky.sunColor).multiplyScalar(sky.sparkle); U.uAurora.value = sky.aurora; U.uPaint.value = sky.paint;
    for (const l of this.lamps) { l.visible = sky.lamps > 0; l.intensity = 9 * sky.lamps; }
    for (const g of this.lampGlows) g.material.opacity = 0.25 + 0.55 * Math.min(1, sky.lamps);
    if (this.bulbs) this.bulbs.material.color.setScalar(sky.bulbs);
    if (this.snowfall) this.snowfall.material.uniforms.uColor.value.set(name === 'night' ? '#cfe0ff' : '#ffffff');
    this.renderer.toneMappingExposure = sky.exposure;
  }

  // ------------------------------------------------------------------ building blocks

  material(id, src, team) {
    const key = id + (team ?? '');
    let m = this.mats.get(key);
    if (!m) { m = teamMaterial(src, { uTeam: { value: team === undefined ? new THREE.Color('#d0d0d8') : TEAM_COLORS[team] } }, {}); this.mats.set(key, m); }
    return m;
  }

  // Put a model on the map. opts: { rot, h | w | fit: [len, height, width], team, y, shadow }
  prop(id, x, y, opts = {}) {
    const src = this.assets.prop(id);
    let mesh;
    if (src) {
      mesh = new THREE.Mesh(src.geometry, this.material(id, src.material, opts.team));
      const size = src.geometry.boundingBox.getSize(_s);
      if (opts.fit) {
        const f = opts.fit, sx = f[0] ? f[0] / size.x : null, sy = f[1] ? f[1] / size.y : null, sz = f[2] ? f[2] / size.z : null;
        const any = sx ?? sz ?? sy ?? 1;
        mesh.scale.set(sx ?? any, sy ?? Math.min(sx ?? any, sz ?? any), sz ?? any);
      } else if (opts.h) mesh.scale.setScalar(opts.h / size.y);
      else if (opts.w) mesh.scale.setScalar(opts.w / Math.max(size.x, size.z));
    } else {
      const f = opts.fit || [opts.w || 1.5, opts.h || 2, opts.w || 1.5];
      mesh = new THREE.Mesh(new THREE.BoxGeometry(f[0] || 1.5, f[1] || 1.5, f[2] || 1.5).translate(0, (f[1] || 1.5) / 2, 0), this.placeholder || (this.placeholder = new THREE.MeshStandardMaterial({ color: 0xdfe8f4, roughness: 0.9 })));
    }
    mesh.position.set(x, opts.y || 0, y);
    mesh.rotation.y = (opts.rot || 0) + (YAW[id] || 0);
    mesh.castShadow = opts.shadow !== false; mesh.receiveShadow = true;
    if (opts.dynamic) return mesh;   // the caller moves it around and adds it to the scene
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    this.scene.add(mesh);
    return mesh;
  }

  // A box of the collision map as a wall model; the model's long side is its x axis.
  boxProp(id, b, height, opts = {}) {
    const long = b.hw >= b.hh;
    const len = (long ? b.hw : b.hh) * 2, wid = (long ? b.hh : b.hw) * 2;
    return this.prop(id, b.x, b.y, { fit: [len * (opts.len || 1), height, wid * (opts.wid || 1)], rot: -(b.ang + (long ? 0 : Math.PI / 2)), ...opts });
  }

  buildWalls() {
    for (const b of MAP.boxes) {
      if (b.kind === 'fort') {
        // the wall stands along the inner face of the closed corner
        const v = b.vis, nx = -Math.sin(v.ang), ny = Math.cos(v.ang), s = (nx * -v.x + ny * -v.y) > 0 ? 1 : -1, off = v.hh - 0.85;
        this.boxProp('snowwall', { x: v.x + nx * s * off, y: v.y + ny * s * off, hw: v.hw + 0.4, hh: 0.85, ang: v.ang }, 2.0);
      } else if (b.kind === 'barricade') this.boxProp('barricade', b, 1.15, { wid: 1.25 });
      else if (b.kind === 'logs') this.boxProp('logs', b, 1.0, { wid: 1.2 });
    }
    for (const c of MAP.circles) {
      if (c.kind === 'tower') this.prop('tower', c.x, c.y, { w: 4.0, team: c.x < 0 ? 0 : 1, rot: c.x < 0 ? Math.PI / 2 : -Math.PI / 2 });
      else if (c.kind === 'rock') this.prop(hash(c.x * 3 + c.y) < 0.5 ? 'rock_a' : 'rock_b', c.x, c.y, { w: c.r * 2.35, rot: hash(c.x + c.y * 7) * 6.28 });
    }
    // goal pockets: low walls behind and beside, banners in the team colour
    for (const sx of [-1, 1]) {
      const team = sx < 0 ? 0 : 1;
      this.boxProp('snowwall', { x: sx * (HALF_W + GOAL_DEPTH + 0.5), y: 0, hw: 0.5, hh: GOAL_HALF + 1.0, ang: 0 }, 1.5);
      for (const sy of [-1, 1]) this.boxProp('snowwall', { x: sx * (HALF_W + GOAL_DEPTH / 2 + 0.55), y: sy * (GOAL_HALF + 0.5), hw: GOAL_DEPTH / 2 - 0.4, hh: 0.5, ang: 0 }, 1.3);
      for (const sy of [-1, 1]) this.prop('flag', sx * (HALF_W + GOAL_DEPTH + 0.6), sy * (GOAL_HALF + 1.3), { h: 4.6, team, rot: sx < 0 ? 0 : Math.PI });
    }
  }

  buildScenery() {
    for (const d of MAP.decor) {
      if (d.kind === 'igloo') this.prop('igloo', d.x, d.y, { w: 3.1, y: 0.45, rot: Math.atan2(d.x, d.y) + Math.PI });
      else if (d.kind === 'flag') this.prop('flag', d.x, d.y, { h: 3.6, team: d.team, rot: d.x < 0 ? 0 : Math.PI });
      else if (d.kind === 'lantern') {
        this.prop('lantern', d.x, d.y, { h: 2.5, rot: hash(d.x * 2 + d.y) * 6.28 });
        const l = new THREE.PointLight(0xffa858, 0, 11, 1.7);
        l.position.set(d.x, 2.15, d.y); l.visible = false;
        this.scene.add(l); this.lamps.push(l);
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xffb060, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.3 }));
        glow.position.set(d.x, 2.1, d.y); glow.scale.setScalar(2.6);
        this.scene.add(glow); this.lampGlows.push(glow);
      }
    }
    // things standing around outside the floor
    const extra = [
      ['crates', -24.6, -18.9, 2.4, 0.4], ['sled', 24.2, -19.0, 2.6, -0.5], ['crystals', -33.5, -9.5, 2.6, 0], ['crystals', 33.8, 9.2, 2.2, 1], ['crates', 34.5, -8.6, 2.2, 2.2],
      ['sled', -34.2, 8.8, 2.4, 2.5], ['xmastree', 0, -22.6, 7.5, 0], ['crystals', -12, -20.6, 1.8, 2], ['crystals', 13, -20.9, 2.0, 4],
    ];
    for (const [id, x, y, s, rot] of extra) this.prop(id, x, y, id === 'xmastree' ? { h: s, y: 0.5, rot } : { w: s, y: 0.5, rot });
    // cliffs close the view to the north and behind the forts
    const cliffs = [[-46, -33, 26, 0.2], [-18, -36, 30, 0.0], [12, -36.5, 28, 3.3], [42, -33, 27, 2.9], [-58, -6, 24, 1.4], [58, -4, 24, -1.5], [-56, 20, 20, 1.9], [56, 22, 20, -2.0]];
    cliffs.forEach(([x, y, w, rot], i) => this.prop(i % 2 ? 'cliff_a' : 'cliff_b', x, y, { w, rot, y: 0.3 }));
  }

  buildFence() {
    const wood = new THREE.MeshStandardMaterial({ color: 0x7b5233, roughness: 0.9 });
    const snow = new THREE.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.95 });
    const n = 19, posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.05, 0.16).translate(0, 0.52, 0), wood, n * 2);
    const caps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 8, 6).scale(1, 0.6, 1), snow, n * 2);
    const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.11, 0.07), wood, (n - 1) * 4);
    let k = 0, r = 0;
    for (const [z, h] of [[-HALF_H - 0.75, 1], [HALF_H + 0.75, 0.62]]) for (let i = 0; i < n; i++) {
      const x = -21.6 + i * 2.4;
      _m.compose(_p.set(x, 0.5, z), _q.identity(), _s.set(1, h, 1)); posts.setMatrixAt(k, _m);
      _m.compose(_p.set(x, 0.5 + 1.05 * h, z), _q.identity(), _s.set(1, 1, 1)); caps.setMatrixAt(k, _m); k++;
      if (i < n - 1) for (const y of [0.42, 0.82]) { _m.compose(_p.set(x + 1.2, 0.5 + y * h, z), _q.identity(), _s.set(1, 1, 1)); rails.setMatrixAt(r++, _m); }
    }
    for (const o of [posts, caps, rails]) { o.castShadow = true; o.receiveShadow = true; this.scene.add(o); }
    // a string of coloured bulbs along the far fence
    const cols = ['#ff5a4d', '#ffd24a', '#5dff8f', '#4ec0ff', '#ff8fe8'];
    const count = 46;
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), count);
    this.bulbs.material.toneMapped = false;
    for (let i = 0; i < count; i++) {
      const x = -21.6 + i * 0.96, t = ((x + 21.6) % 4.8) / 4.8;
      _m.compose(_p.set(x, 2.05 - Math.sin(t * Math.PI) * 0.42, -HALF_H - 0.75), _q.identity(), _s.set(1, 1, 1));
      this.bulbs.setMatrixAt(i, _m); this.bulbs.setColorAt(i, _c.set(cols[i % 5]));
    }
    this.scene.add(this.bulbs);
    const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.06, 1.7, 6).translate(0, 0.85, 0), wood, 10);
    for (let i = 0; i < 10; i++) { _m.compose(_p.set(-21.6 + i * 4.8, 0.5, -HALF_H - 0.75), _q.identity(), _s.set(1, 1, 1)); pole.setMatrixAt(i, _m); }
    this.scene.add(pole);
  }

  // Trees: the ones on the map (they have collision) and the forest around the arena.
  buildForest() {
    const list = [];
    let n = 0;
    const add = (x, y, s, fade = false) => list.push({ x, y, s: s * (0.85 + hash(n * 3.7) * 0.45), v: (hash(++n * 1.9) * 3) | 0, rot: hash(n * 5.3) * 6.28, fade });
    for (const c of MAP.circles) if (c.kind === 'tree') add(c.x, c.y + (c.y > 0 ? 0.55 : -0.3), c.y > 0 ? 0.72 : 1.05, c.y > 0);
    for (let row = 0; row < 5; row++) for (let x = -50; x <= 50; x += 2.7) {
      const jx = (hash(n * 2.1 + row) - 0.5) * 1.8, jy = (hash(n * 4.3 + row) - 0.5) * 1.2;
      if (Math.abs(x + jx) < 4.2 && row < 2) continue;                  // room for the big tree
      if (row > 0 || Math.abs(x) > 23) add(x + jx + (row % 2) * 1.3, -HALF_H - 5.6 - row * 2.3 + jy, 1.15 + row * 0.12);
      if (row < 3) add(x + jx + (row % 2) * 1.3, HALF_H + 3.4 + row * 2.4 + jy, 0.62 + row * 0.22, row === 0);
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 60; i++) {
      const x = sx * (HALF_W + GOAL_DEPTH + 3.2 + hash(i * 3.3) * 14), y = (hash(i * 7.1) * 2 - 1) * (HALF_H + 8);
      if (Math.abs(y) < 11 && Math.abs(x) < 37.5) continue;
      add(x, y, y > 6 ? 0.8 : 1.2);
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (let i = 0; i < 7; i++) {
      const u = hash(i * 5.5 + sx + sy * 3), v = hash(i * 9.9 + sx * 2 + sy);
      const x = sx * (26.5 + u * 5.5), y = sy * (13 + v * 4.6);
      if (Math.abs(x - sx * 28.2) < 2.3 && Math.abs(y - sy * 14.6) < 2.2) continue;   // keep the igloo free
      const t = (Math.abs(y) - 5.5) / 11.5;
      if (Math.abs(x) > 30 - t * 7.6 + 2.2) add(x, y, sy > 0 ? 0.7 : 1.05, sy > 0);
    }
    const ids = ['tree_a', 'tree_b', 'tree_c'];
    this.treeSets = [];
    ids.forEach((id, v) => {
      const items = list.filter((t) => t.v === v);
      const src = this.assets.prop(id);
      const geo = src ? src.geometry.clone() : new THREE.ConeGeometry(0.33, 1, 7).translate(0, 0.5, 0);
      const mat = src ? teamMaterial(src.material, {}, { instanced: true }) : teamMaterial(new THREE.MeshStandardMaterial({ color: 0x2f6b52 }), {}, { instanced: true });
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      const team = new Float32Array(items.length * 3).fill(1), fade = new Float32Array(items.length).fill(1);
      geo.setAttribute('aTeam', new THREE.InstancedBufferAttribute(team, 3));
      const fa = new THREE.InstancedBufferAttribute(fade, 1); fa.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aFade', fa);
      const hgt = [4.3, 5.6, 3.1][v];
      items.forEach((t, i) => {
        const h = hgt * t.s;
        _m.compose(_p.set(t.x, t.y < -HALF_H || t.y > HALF_H || Math.abs(t.x) > 26 ? 0.45 : 0, t.y), _q.setFromEuler(_e.set(0, t.rot, 0)), _s.setScalar(h));
        mesh.setMatrixAt(i, _m);
        if (t.fade) this.fadeTrees.push({ x: t.x, y: t.y, h, attr: fa, i, a: 1 });
      });
      mesh.castShadow = true; mesh.receiveShadow = true;
      this.scene.add(mesh); this.treeSets.push(mesh);
    });
  }

  // Spectators behind the far fence; they bounce when their team has something to cheer about.
  buildCrowd() {
    const ids = ['fan_bunny', 'fan_penguin', 'fan_bear'];
    const fans = [];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 27; i++) {
      const n = row * 40 + i, x = -21.6 + i * 1.66 + (row % 2) * 0.8 + (hash(n * 3.3) - 0.5) * 0.5;
      if (hash(n * 7.7) < 0.12 || Math.abs(x) > 22.5) continue;
      fans.push({ x, z: -HALF_H - 1.9 - row * 1.25, y: 0.5 + row * 0.42, v: (hash(n * 5.1) * 3) | 0, team: x < -2 ? 0 : x > 2 ? 1 : n % 2, n, s: 0.95 + hash(n * 2.2) * 0.3 });
    }
    // snow steps so the back rows can see
    const stepMat = new THREE.MeshStandardMaterial({ color: 0xeef4fc, roughness: 0.95 });
    for (let row = 1; row < 3; row++) { const st = new THREE.Mesh(new THREE.BoxGeometry(47, row * 0.42, 1.3), stepMat); st.position.set(0, 0.5 + row * 0.21, -HALF_H - 1.9 - row * 1.25); st.receiveShadow = true; this.scene.add(st); }
    this.fans = [];
    ids.forEach((id, v) => {
      const items = fans.filter((f) => f.v === v);
      const src = this.assets.prop(id);
      const geo = src ? src.geometry.clone() : new THREE.CapsuleGeometry(0.28, 0.4, 3, 8).translate(0, 0.48, 0);
      const mat = teamMaterial(src ? src.material : new THREE.MeshStandardMaterial({ color: 0xd9dde6 }), {}, { instanced: true });
      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      const team = new Float32Array(items.length * 3);
      items.forEach((f, i) => { TEAM_COLORS[f.team].toArray(team, i * 3); });
      geo.setAttribute('aTeam', new THREE.InstancedBufferAttribute(team, 3));
      geo.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(items.length).fill(1), 1));
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.fans.push({ mesh, items, h: src ? 1.15 : 1 });
    });
  }

  buildSnowfall() {
    const N = this.opts.flakes ?? 1500, box = new THREE.Vector3(70, 26, 46);
    const pos = new Float32Array(N * 3), rnd = new Float32Array(N);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * box.x; pos[i * 3 + 1] = Math.random() * box.y; pos[i * 3 + 2] = Math.random() * box.z; rnd[i] = Math.random(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uBox: { value: box }, uFocus: { value: new THREE.Vector3() }, uSize: { value: 1 }, uColor: { value: new THREE.Color('#ffffff') }, uAmount: { value: 1 } },
      vertexShader: `uniform float uTime; uniform vec3 uBox; uniform vec3 uFocus; uniform float uSize; attribute float aRnd; varying float vA;
        void main() {
          vec3 p = position;
          p.y -= uTime * ( 1.6 + aRnd * 1.5 );
          p.x += uTime * ( 0.7 + aRnd * 0.5 ) + sin( uTime * ( 0.6 + aRnd ) + aRnd * 40.0 ) * 0.5;
          p.z += cos( uTime * 0.5 + aRnd * 30.0 ) * 0.4;
          vec3 o = uFocus - uBox * vec3( 0.5, 0.0, 0.5 );
          p = mod( p - o, uBox ) + o;
          vec4 mv = modelViewMatrix * vec4( p, 1.0 );
          gl_Position = projectionMatrix * mv;
          gl_PointSize = uSize * ( 0.6 + aRnd * 0.9 ) * 120.0 / - mv.z;
          vA = smoothstep( 0.0, 1.5, p.y ) * ( 0.35 + 0.45 * aRnd );
        }`,
      fragmentShader: 'uniform vec3 uColor; uniform float uAmount; varying float vA; void main() { float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( uColor, smoothstep( 0.5, 0.15, d ) * vA * uAmount ); }',
    });
    this.snowfall = new THREE.Points(geo, mat);
    this.snowfall.frustumCulled = false; this.snowfall.renderOrder = 20;
    this.scene.add(this.snowfall);
  }

  // ------------------------------------------------------------------ per frame

  // focus: camera focus on the ground; bodies: [{x, y}] things that must stay visible; cheer: [a, b]
  update(dt, time, fx, fy, bodies, cheer, pxScale) {
    // the shadow map follows the view, moving in whole texels so that edges do not crawl
    const sh = this.sun.shadow, d = this.sunDir;
    const texel = (sh.camera.right - sh.camera.left) / sh.mapSize.x;
    _p.set(0, 1, 0); const right = _s.crossVectors(_p, d).normalize(); const up = _p.crossVectors(d, right).normalize();
    const cx = fx, cz = fy - 2.5;
    const a = cx * right.x + cz * right.z, b = cx * up.x + cz * up.z;
    const sa = Math.round(a / texel) * texel - a, sb = Math.round(b / texel) * texel - b;
    const tx = cx + right.x * sa + up.x * sb, ty = right.y * sa + up.y * sb, tz = cz + right.z * sa + up.z * sb;
    this.sun.target.position.set(tx, ty, tz);
    this.sun.position.set(tx + d.x * 70, ty + d.y * 70, tz + d.z * 70);
    this.sun.target.updateMatrixWorld();

    const U = this.groundMat.userData.u;
    U.uTime.value = time;
    const su = this.snowfall.material.uniforms;
    su.uTime.value = time; su.uFocus.value.set(fx, 0, fy); su.uSize.value = (pxScale || 40) / 40;

    // trees that stand between the camera and somebody turn see-through
    const depth = 1 / Math.tan(PITCH);
    for (const t of this.fadeTrees) {
      let cover = false;
      for (const o of bodies) if (Math.abs(o.x - t.x) < t.h * 0.36 + 0.4 && o.y < t.y + 0.3 && o.y > t.y - t.h * depth - 0.6) { cover = true; break; }
      const want = cover ? 0.28 : 1;
      if (Math.abs(want - t.a) > 0.004) { t.a += (want - t.a) * Math.min(1, dt * 9); t.attr.setX(t.i, t.a); t.attr.needsUpdate = true; }
    }

    for (const set of this.fans) {
      set.items.forEach((f, i) => {
        const c = Math.min(1, cheer[f.team]);
        const idle = Math.max(0, Math.sin(time * 2.2 + f.n * 1.7)) * 0.04;
        const jump = c > 0.02 ? Math.abs(Math.sin(time * 9 + f.n * 0.9)) * 0.42 * c : 0;
        _m.compose(_p.set(f.x, f.y + idle + jump, f.z), _q.setFromEuler(_e.set(0, Math.sin(time * 1.3 + f.n) * 0.25 + (c > 0.02 ? Math.sin(time * 7 + f.n) * 0.3 * c : 0), 0)), _s.setScalar(set.h * f.s));
        set.mesh.setMatrixAt(i, _m);
      });
      set.mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.sky.aurora) { this.fill.color.setHSL(0.47 + 0.18 * Math.sin(time * 0.13), 0.75, 0.55); this.fill.intensity = 0.55 + 0.2 * Math.sin(time * 0.31 + 1); }
    for (let i = 0; i < this.lamps.length; i++) if (this.lamps[i].visible) this.lamps[i].intensity = 9 * this.sky.lamps * (0.9 + 0.1 * Math.sin(time * 9 + i * 2.1) * Math.sin(time * 5.3 + i));
  }

  // flashing goal floor: amount 0..1 for the left and the right goal
  goalGlow(left, right) { this.groundMat.userData.u.uGoalGlow.value.set(left, right); }
}

let _glow = null;
export function glowTexture() {
  return _glow || (_glow = canvasTexture(128, (c, s) => {
    const g = c.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,255,255,0.45)'); g.addColorStop(0.65, 'rgba(255,255,255,0.1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, s, s);
  }));
}
