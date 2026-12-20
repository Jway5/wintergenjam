// Keyboard and mouse state for the local player.

export class Input {
  constructor(canvas) {
    this.cv = canvas;
    this.keys = new Set();
    this.mouse = { sx: 0, sy: 0, wx: 0, wy: 0, inside: false };
    this.btn = [false, false, false];
    this.latch = { special: false, extra: false, basic: false };
    this.enabled = false;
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
    const r = this.cv.getBoundingClientRect();
    const k = this.cv.width / r.width;
    this.mouse.sx = (e.clientX - r.left) * k; this.mouse.sy = (e.clientY - r.top) * k;
    this.mouse.inside = true;
  }

  // Update the world position under the cursor (the camera moves even when the mouse does not).
  aim(cam) {
    this.mouse.wx = cam.worldX(this.mouse.sx - cam.sx);
    this.mouse.wy = cam.worldY(this.mouse.sy - cam.sy);
    return this.mouse;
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
    if (!this.enabled) { out.mx = out.my = 0; out.basic = out.special = out.extra = false; }
    this.latch.basic = this.latch.special = this.latch.extra = false;
    return out;
  }
}
