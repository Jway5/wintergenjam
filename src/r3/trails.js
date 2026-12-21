// Ribbons behind flying snowballs: one mesh, rebuilt every frame from the last positions of
// each projectile. They are drawn in the team colour, so you can tell whose shot it is.

import * as THREE from 'three';

const SEG = 12, MAXT = 56, LIFE = 0.22;
const _t = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Vector3();

export class Trails {
  constructor() {
    const n = MAXT * SEG * 2;
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.col = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
    this.pos.setUsage(THREE.DynamicDrawUsage); this.col.setUsage(THREE.DynamicDrawUsage);
    const idx = [];
    for (let t = 0; t < MAXT; t++) for (let i = 0; i < SEG - 1; i++) { const a = (t * SEG + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', this.pos); geo.setAttribute('aCol', this.col); geo.setIndex(idx);
    const mat = new THREE.ShaderMaterial({
      vertexShader: 'attribute vec4 aCol; varying vec4 vCol; void main() { vCol = aCol; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec4 vCol; void main() { gl_FragColor = vec4( vCol.rgb * vCol.a, vCol.a * 0.55 ); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    mat.toneMapped = false;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
    this.trails = new Map();
  }

  clear() { this.trails.clear(); }

  // call once per frame for everything that should leave a ribbon
  touch(id, x, y, z, width, color) {
    let t = this.trails.get(id);
    if (!t) { if (this.trails.size >= MAXT) return; t = { pts: [], w: width, c: color }; this.trails.set(id, t); }
    t.w = width; t.c = color; t.live = true;
    const p = t.pts[0];
    if (p && Math.abs(x - p.x) + Math.abs(y - p.y) + Math.abs(z - p.z) > 6) t.pts.length = 0; // teleported
    if (!p || (x - p.x) ** 2 + (y - p.y) ** 2 + (z - p.z) ** 2 > 0.02) { t.pts.unshift({ x, y, z, age: 0 }); if (t.pts.length > SEG) t.pts.pop(); }
    else { p.x = x; p.y = y; p.z = z; }
  }

  update(dt, camPos) {
    const P = this.pos.array, C = this.col.array;
    let slot = 0;
    for (const [id, t] of this.trails) {
      for (const p of t.pts) p.age += dt;
      while (t.pts.length && t.pts[t.pts.length - 1].age > LIFE) t.pts.pop();
      if (!t.live && t.pts.length < 2) { this.trails.delete(id); continue; }
      t.live = false;
      const n = t.pts.length, base = slot * SEG * 2;
      if (!n) continue;
      for (let i = 0; i < SEG; i++) {
        const p = t.pts[Math.min(i, n - 1)], q = t.pts[Math.min(i + 1, n - 1)], o = t.pts[Math.max(0, Math.min(i, n - 1) - 1)];
        const k = i >= n ? 0 : Math.max(0, 1 - p.age / LIFE);
        _t.set((o.x - q.x), (o.z - q.z), (o.y - q.y));
        _c.set(camPos.x - p.x, camPos.y - p.z, camPos.z - p.y);
        _s.crossVectors(_t, _c);
        const l = _s.length();
        if (l > 1e-6) _s.multiplyScalar(t.w * (0.25 + 0.75 * k) / l); else _s.set(0, 0, 0);
        const v = (base + i * 2) * 3, c = (base + i * 2) * 4;
        P[v] = p.x + _s.x; P[v + 1] = p.z + _s.y; P[v + 2] = p.y + _s.z;
        P[v + 3] = p.x - _s.x; P[v + 4] = p.z - _s.y; P[v + 5] = p.y - _s.z;
        const a = n < 2 ? 0 : k * k;
        C[c] = C[c + 4] = t.c.r; C[c + 1] = C[c + 5] = t.c.g; C[c + 2] = C[c + 6] = t.c.b; C[c + 3] = C[c + 7] = a;
      }
      slot++;
    }
    this.pos.needsUpdate = true; this.col.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, slot * (SEG - 1) * 6);
    // the index buffer addresses trails by slot, so the first `slot` trails are the live ones
  }
}
