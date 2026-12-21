// Keyboard, mouse and gamepad state for the local player.

const CHEST = 0.9; // people point at bodies, not at feet: the cursor aims at this height
const PT = { x: 0, y: 0, visible: true };
// abilities that land on the ground use the spot under the cursor instead
const GROUND = new Set(['bomb', 'wall', 'hop', 'blink', 'campfire', 'cannon']);

export class Input {
  constructor(canvas) {
    this.cv = canvas;
    this.keys = new Set();
    this.mouse = { sx: 0, sy: 0, wx: 0, wy: 0, inside: false };
    this.btn = [false, false, false];
    this.latch = { special: false, extra: false, basic: false };
    this.enabled = false;
    this.me = null;    // the local player, set by the running match
    this.pad = null;   // last gamepad reading, see pollPad
    this.onKey = null; // (code) => void, for UI shortcuts

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (this.enabled && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.keys.add(e.code);
        if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.latch.extra = true;
        if (e.code === 'KeyE' || e.code === 'KeyQ') this.latch.special = true;
        if (this.onKey) this.onKey(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.btn = [false, false, false]; });
    canvas.addEventListener('mousemove', (e) => this.move(e));
    canvas.addEventListener('mousedown', (e) => {
      this.move(e);
      if (!this.enabled) return;
      this.btn[e.button] = true;
      if (e.button === 0) this.latch.basic = true;
      if (e.button === 2) this.latch.special = true;
      if (e.button === 1) { this.latch.extra = true; e.preventDefault(); }
    });
    window.addEventListener('mouseup', (e) => { this.btn[e.button] = false; });
    canvas.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  move(e) {
    if (this.pad) this.pad.aiming = false; // the mouse takes over again
    const r = this.cv.getBoundingClientRect();
    const k = this.cv.width / r.width;
    this.mouse.sx = (e.clientX - r.left) * k; this.mouse.sy = (e.clientY - r.top) * k;
    this.mouse.inside = true;
  }

  // Update the world position under the cursor (the camera moves even when the mouse does not).
  aim(cam) {
    const m = this.mouse;
    this.pollPad(cam);
    cam.pick(m.sx, m.sy, CHEST, PT); m.wx = PT.x; m.wy = PT.y;   // where the cursor is at chest height
    cam.pick(m.sx, m.sy, 0, PT); m.gx = PT.x; m.gy = PT.y;       // and on the ground
    return m;
  }

  // Left stick moves, right stick aims, triggers and shoulder buttons are the abilities.
  pollPad(cam) {
    const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g && g.connected && g.axes.length >= 4) : null;
    if (!gp) { this.pad = null; return; }
    const p = this.pad || (this.pad = { aiming: false, last: {} });
    const dead = (x, y) => { const l = Math.hypot(x, y); return l < 0.22 ? [0, 0] : [x, y]; };
    const b = (i) => !!gp.buttons[i] && gp.buttons[i].value > 0.35;
    [p.mx, p.my] = dead(gp.axes[0], gp.axes[1]);
    const [rx, ry] = dead(gp.axes[2], gp.axes[3]);
    p.basic = b(7); p.special = b(6) || b(4); p.extra = b(5) || b(0);
    if (rx || ry) { p.aiming = true; p.rx = rx; p.ry = ry; }
    else if ((p.mx || p.my) && p.aiming) { p.rx = p.mx * 0.6; p.ry = p.my * 0.6; }
    if (p.aiming && this.me) {
      cam.toScreen((this.me._rx ?? this.me.x) + p.rx * 9, (this.me._ry ?? this.me.y) + p.ry * 9, CHEST, PT);
      this.mouse.sx = PT.x; this.mouse.sy = PT.y;
      this.mouse.inside = true;
    }
    const start = b(9);
    if (start && !p.last.start && this.onKey) this.onKey('Escape');
    p.last.start = start;
  }

  wantsGround(special, extra) {
    const p = this.me;
    if (!p) return false;
    if (p.cast) return GROUND.has(p.cast.id);
    return (extra && p.cd.extra === 0 && GROUND.has(p.hero.extra.id)) || (special && p.cd.special === 0 && GROUND.has(p.hero.special.id));
  }

  // One input record for the simulation. Short presses are latched so none is lost between ticks.
  sample() {
    const k = this.keys;
    let mx = 0, my = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) my -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) my += 1;
    const out = {
      mx, my, ax: this.mouse.wx, ay: this.mouse.wy,
      basic: this.btn[0] || this.latch.basic,
      special: this.btn[2] || k.has('KeyE') || k.has('KeyQ') || this.latch.special,
      extra: k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight') || this.btn[1] || this.latch.extra,
    };
    const pad = this.pad;
    if (pad) { if (pad.mx || pad.my) { out.mx = pad.mx; out.my = pad.my; } out.basic ||= pad.basic; out.special ||= pad.special; out.extra ||= pad.extra; }
    if (this.wantsGround(out.special, out.extra)) { out.ax = this.mouse.gx ?? out.ax; out.ay = this.mouse.gy ?? out.ay; }
    if (!this.enabled) { out.mx = out.my = 0; out.basic = out.special = out.extra = false; }
    this.latch.basic = this.latch.special = this.latch.extra = false;
    return out;
  }
}
