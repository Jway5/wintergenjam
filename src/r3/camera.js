// The game camera: a perspective view from above, looking north, as in any top-down arena game.
// Simulation coordinates are (x, y) on the ground with z up; in three.js that is (x, z, y).

import * as THREE from 'three';
import { HALF_W, HALF_H, GOAL_DEPTH } from '../sim/map.js';

const PITCH = 45 * Math.PI / 180;   // angle between the view direction and the ground
const FOV = 30;                     // vertical field of view in degrees
const VIEW_W = 31;                  // world units visible across the screen at the focus point
const VIEW_D = 22;                  // and at least this much ground depth, on tall narrow windows

const _v = new THREE.Vector3(), _ray = new THREE.Ray(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

export class GameCamera {
  constructor() {
    this.cam = new THREE.PerspectiveCamera(FOV, 16 / 9, 2, 400);
    this.x = 0; this.y = 0;       // focus point on the ground
    this.w = 1280; this.h = 720;  // canvas size in pixels
    this.scale = 40;              // pixels per world unit at the focus point
    this.shake = 0; this.zoom = 1; this.zoomTarget = 1; this.base = 40;   // zoom: 1 = the normal view, more = closer
    this.dist = 40;
    this.place(0, 0);
  }

  resize(w, h) {
    this.w = w; this.h = h;
    const aspect = w / h, t = Math.tan(FOV * Math.PI / 360);
    this.cam.aspect = aspect;
    this.cam.updateProjectionMatrix();
    // far enough to show VIEW_W across, and VIEW_D in depth on narrow windows
    this.dist = Math.max(VIEW_W / 2 / (t * aspect), VIEW_D / 2 * Math.sin(PITCH) / t);
    this.base = h / (2 * this.dist * t);
    this.scale = this.base * this.zoom;
  }

  // how far the focus may move so that the view stays over the arena
  limitX() { return Math.max(0, HALF_W + GOAL_DEPTH + 4 - this.w / this.scale / 2); }
  limitY() { return Math.max(0, HALF_H + 3.5 - this.h / this.scale / Math.sin(PITCH) / 2); }

  addShake(a) { this.shake = Math.min(1.6, this.shake + a); }
  // mouse wheel: closer for a better look, never further out than the normal view
  wheel(dir) { this.zoomTarget = Math.min(1.9, Math.max(1, this.zoomTarget * (dir > 0 ? 1.12 : 1 / 1.12))); }
  setZoom(z) { this.zoom = this.zoomTarget = z; this.scale = this.base * z; }

  place(dt, time) {
    this.shake *= Math.exp(-7 * dt);
    this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 10);
    this.scale = this.base * this.zoom;
    const s = this.shake * 0.16, d = this.dist / this.zoom;
    const fx = this.x + Math.sin(time * 71) * s, fz = this.y + Math.cos(time * 53) * s * 0.7;
    this.fx = fx; this.fz = fz;
    this.cam.position.set(fx, Math.sin(PITCH) * d, fz + Math.cos(PITCH) * d);
    this.cam.lookAt(fx, 0, fz);
    this.cam.updateMatrixWorld();
  }

  // world -> canvas pixels; out = {x, y, visible}
  toScreen(x, y, z, out) {
    _v.set(x, z, y).project(this.cam);
    out.x = (_v.x * 0.5 + 0.5) * this.w; out.y = (0.5 - _v.y * 0.5) * this.h; out.visible = _v.z < 1 && _v.z > -1;
    return out;
  }

  // canvas pixels -> the point at `height` above the ground under that pixel; out = {x, y}
  pick(sx, sy, height, out) {
    _v.set(sx / this.w * 2 - 1, 1 - sy / this.h * 2, 0.5).unproject(this.cam);
    _ray.origin.copy(this.cam.position); _ray.direction.copy(_v.sub(this.cam.position).normalize());
    _plane.constant = -height;
    const hit = _ray.intersectPlane(_plane, _v);
    if (hit) { out.x = hit.x; out.y = hit.z; } else { out.x = this.x; out.y = this.y; }
    return out;
  }
}

export { PITCH };
