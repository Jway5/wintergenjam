// Sounds that follow the state of the match instead of single events: footsteps, the crunch of
// packing a snowball, the rolling ball, and which music fits the moment.
import { sfx, rolling, setScene, getScene } from './audio.js';
import { onIce } from './sim/map.js';
import { BASIC, S } from './sim/heroes.js';

const steps = new Map();
let packAt = -1;

// Volume and side of something at (x, y) as heard from the camera.
export function hear(cam, x, y) {
  const dx = (x ?? cam.x) - cam.x, d = Math.hypot(dx, (y ?? cam.y) - cam.y);
  return { pan: Math.max(-1, Math.min(1, dx / 14)), gain: d > 26 ? 0 : 1 / (1 + d * d * 0.012) };
}

export function soundscape(w, meId, R, paused) {
  const b = w.ball, moving = !paused && b.active && b.frozenT <= 0;
  const hb = hear(R.cam, b._rx ?? b.x, b._ry ?? b.y);
  rolling(moving ? Math.hypot(b.vx, b.vy) : 0, hb.pan, hb.gain);
  if (paused) return;
  for (const p of w.players) {
    // the renderer counts the steps for the footprints, so sound and print happen together
    const a = R.anim.get(p.id), n = a ? a.step : 0, last = steps.get(p.id);
    if (n === last) continue;
    steps.set(p.id, n);
    if (last === undefined || !p.alive || p.dash || p.leap || p.stealthT > 0) continue;   // nobody hears a hidden Lumi
    const h = hear(R.cam, p._rx, p._ry), k = p.hero.r;
    sfx.step(h.pan, h.gain * (p.id === meId ? 1 : 0.55), onIce(p.x, p.y), Math.max(0, Math.min(1, (k - 0.42) / 0.2)));
  }
  const me = w.byId.get(meId);
  if (me && me.alive && me.charging) {
    const k = Math.min(1, me.charge / BASIC.chargeMax), n = k >= 1 ? 99 : Math.floor(me.charge / 10);
    if (n !== packAt) { if (n === 99) sfx.packed(); else if (n > 0) sfx.pack(k); packAt = n; }
  } else packAt = -1;
  if (w.phase === 'over') return;
  // the last minute, overtime: the finale
  setScene(w.overtime || (w.timeLeft < 60 * S && w.phase !== 'countdown') || getScene() === 'finale' ? 'finale' : 'battle');
}
export function resetSoundscape() { steps.clear(); packAt = -1; }
