// A short entrance for every hero, played on the hero select screen when a card is pointed at.
//
// Each entry: [seconds, (p, t, o) => void]. `p` is the pose of hero.js, already filled with the
// idle pose, `t` runs in seconds. `o` takes what is not part of a pose: y (height above the
// ground), yaw / roll / tilt (whole body, radians) and ball: { from, to, u, h, r } - a snowball in
// a hand ('L', 'R') or on the 'head'; with `to` it flies there (u 0..1) in an arc h high.
// Legs are planted automatically: bend them and the hips sink.

import { HIPR, CHEST, HEAD, AL, AR, LL, LR } from './pose.js';

const { sin, cos, PI, abs, max, min } = Math;
const ease = (t) => t * t * (3 - 2 * t);
const at = (t, a, b) => ease(max(0, min(1, (t - a) / (b - a))));             // 0 before a, 1 after b
const hold = (t, a, b, f = 0.18) => at(t, a, a + f) * (1 - at(t, b - f, b)); // on between a and b
const arc = (t, a, b) => (t <= a || t >= b ? 0 : sin((t - a) / (b - a) * PI)); // one bump
const hop = (t, a, b, h) => { const u = (t - a) / (b - a); return u <= 0 || u >= 1 ? 0 : 4 * u * (1 - u) * h; };
const turn = (p, i, x, y, z, k = 1) => { p[i] += x * k; p[i + 1] += y * k; p[i + 2] += z * k; };
// Aim an arm (side 1 = left, -1 = right): upper and lower arm, x counted outwards from the body.
const arm = (p, side, k, ux, uy, uz, lx, ly, lz) => {
  const o = side > 0 ? AL : AR, d = [side * ux, uy, uz, side * lx, ly, lz];
  for (let i = 0; i < 6; i++) p[o + i] += (d[i] - p[o + i]) * k;
};
const arms = (p, k, ...d) => { arm(p, 1, k, ...d); arm(p, -1, k, ...d); };
// Bend a leg: a = thigh forward, b = shin backward (radians), out = knee to the side.
const leg = (p, side, k, a, b, out = 0.07) => {
  const o = side > 0 ? LL : LR, d = [side * out, -cos(a), sin(a), side * out * 0.5, -cos(b), -sin(b)];
  for (let i = 0; i < 6; i++) p[o + i] += (d[i] - p[o + i]) * k;
};
const crouch = (p, k, a = 0.8, out = 0.2) => { leg(p, 1, k, a, a * 0.9, out); leg(p, -1, k, a, a * 0.9, out); };

export const INTRO = {
  // waddles on the spot, hops with a full turn and waves
  pip: [2.9, (p, t, o) => {
    const w = hold(t, 0, 1.15), s = sin(t * 13);
    o.roll = s * 0.17 * w; o.y = abs(s) * 0.03 * w + hop(t, 1.25, 1.75, 0.17);
    arms(p, w, 0.95, -0.35 + s * 0.12, 0, 0.9, 0.05, 0);
    crouch(p, max(arc(t, 1.08, 1.3), arc(t, 1.7, 1.95)), 0.7);
    o.yaw = at(t, 1.22, 1.8) * PI * 2;
    arms(p, hold(t, 1.2, 1.85), 0.8, 0.55, 0, 0.7, 0.75, 0);
    const h = hold(t, 1.9, 2.9, 0.22); arm(p, -1, h, 0.7, 0.55, 0.15, 0.35 + sin(t * 17) * 0.4, 1, 0.1); turn(p, HEAD, 0, 0, -0.16, h);
  }],
  // drums on the chest, then roars
  bruno: [3.1, (p, t, o) => {
    const d = hold(t, 0.1, 1.5), s = sin(t * 17);
    crouch(p, hold(t, 0, 2.7, 0.3), 0.45, 0.3); turn(p, CHEST, -0.12, s * 0.12, 0, d); turn(p, HEAD, 0.05, -s * 0.08, 0, d);
    for (const q of [1, -1]) { const k = max(0, s * q); arm(p, q, d, 0.75, -0.35, 0.45 + k * 0.35, -0.65 + k * 0.7, 0.1 + k * 0.35, 0.75); }
    const r = hold(t, 1.5, 2.75, 0.24), sh = sin(t * 46) * 0.025;
    turn(p, CHEST, -0.3, sh, 0, r); turn(p, HEAD, -0.42 + sh, 0, sh, r); arms(p, r, 0.92, 0.3, -0.1, 0.35, 0.95, 0.2); o.y = 0;
  }],
  // spins a snowball up, turns under it, catches it behind her back hand and strikes a pose
  fenna: [2.9, (p, t, o) => {
    arm(p, -1, hold(t, 0, 0.75, 0.2), 0.3, -0.5, 0.6, 0.1, 0.3 + 0.7 * at(t, 0.35, 0.55), 0.9);
    crouch(p, arc(t, 0.3, 0.6), 0.6, 0.12); o.yaw = -at(t, 0.55, 1.25) * PI * 2; o.y = hop(t, 0.6, 1.1, 0.07);
    arms(p, hold(t, 0.6, 1.2, 0.15), 0.45, -0.55, 0.1, 0.3, -0.5, 0.3);
    const c = at(t, 1.15, 1.4) * (1 - at(t, 2.6, 2.9)); arm(p, 1, c, 0.45, -0.35, 0.65, 0.1, 0.5, 0.8);
    arm(p, -1, c, 0.72, -0.62, -0.2, -0.6, -0.55, 0.45); // hand on the hip
    turn(p, HIPR, 0, 0, 0.09, c); turn(p, CHEST, 0, 0.18, -0.12, c); turn(p, HEAD, -0.06, -0.22, 0.13, c); leg(p, -1, c, 0.35, 0.3, 0.2);
    o.ball = t < 0.45 ? { from: 'R', r: 0.055 } : { from: 'R', to: 'L', u: min(1, (t - 0.45) / 0.92), h: 0.42, r: 0.055 };
    if (t > 2.6) o.ball.r *= 1 - at(t, 2.6, 2.85);
  }],
  // looks all the way round without moving the body, is surprised himself, and hops for joy
  knut: [3.0, (p, t, o) => {
    turn(p, HEAD, 0, at(t, 0.25, 1.25) * PI * 2, 0); arms(p, hold(t, 0.1, 1.35, 0.25), 0.9, -0.3, 0.1, 0.75, 0.35, 0.3);
    const w = hold(t, 1.35, 1.75, 0.12); turn(p, HEAD, -0.1, 0, 0.2, w);
    const h = hold(t, 1.65, 2.95, 0.2); o.y = hop(t, 1.7, 2.1, 0.13) + hop(t, 2.15, 2.55, 0.13);
    o.roll = (arc(t, 1.7, 2.1) - arc(t, 2.15, 2.55)) * 0.13; arms(p, h, 0.7, 0.6, 0.1, 0.4 + sin(t * 15) * 0.25, 1, 0.1);
  }],
  // paws the ground, shakes her antlers and takes a bow
  greta: [3.1, (p, t, o) => {
    const s = hold(t, 0.05, 1.05), k = abs(sin((t - 0.05) * 9.4)); leg(p, -1, s * k, 1.05, 0.7, 0.1); turn(p, HIPR, 0.05, 0, -0.04, s); turn(p, HEAD, 0.22, 0, 0, s);
    arms(p, s, 0.6, -0.6, -0.1, -0.35, -0.5, 0.6);
    turn(p, HEAD, -0.1, 0, sin(t * 22) * 0.17, hold(t, 1.05, 1.6, 0.12));
    const b = hold(t, 1.65, 3.0, 0.35); turn(p, HIPR, 0.22, 0, 0, b); turn(p, CHEST, 0.36, 0, 0, b); turn(p, HEAD, 0.18, 0, 0, b); leg(p, 1, b, 0.3, 0.75, 0.12);
    arm(p, 1, b, 0.85, 0.05, 0, 0.9, 0.3, 0.1); arm(p, -1, b, 0.4, -0.6, 0.55, -0.85, -0.05, 0.5); o.y = 0;
  }],
  // flaps up into the air, hovers and lands, then tilts the head the way owls do
  hoot: [3.1, (p, t, o) => {
    const f = hold(t, 0.1, 1.85, 0.2), s = sin(t * 19); crouch(p, max(arc(t, 0, 0.35), arc(t, 1.75, 2.1)), 0.6);
    o.y = (at(t, 0.25, 0.8) * (1 - at(t, 1.3, 1.82))) * (0.15 + 0.018 * s); arms(p, f, 1, 0.08 + s * 0.5, 0, 1, -0.1 + sin(t * 19 - 0.9) * 0.6, 0);
    turn(p, HIPR, 0.12, 0, 0, f); const u = at(t, 0.3, 0.6) * (1 - at(t, 1.5, 1.8)); leg(p, 1, u, 0.5, 0.6); leg(p, -1, u, 0.5, 0.6);
    turn(p, HEAD, 0, 0, 0.42, hold(t, 2.05, 2.55, 0.12)); turn(p, HEAD, 0, 0, -0.42, hold(t, 2.5, 3.0, 0.12));
  }],
  // drums on her belly and laughs until everything wobbles
  bertha: [3.0, (p, t, o) => {
    const d = hold(t, 0.05, 1.45), s = sin(t * 14); o.roll = sin(t * 7) * 0.05 * d;
    for (const q of [1, -1]) { const k = max(0, s * q); arm(p, q, d, 0.75, -0.7, 0.3 + k * 0.3, -0.35 + k * 0.7, -0.15 + k * 0.3, 0.85); }
    turn(p, HIPR, -0.05, 0, sin(t * 7) * 0.06, d); turn(p, CHEST, -0.1, 0, 0, d);
    const l = hold(t, 1.4, 2.85, 0.25), j = sin(t * 27); turn(p, CHEST, -0.2 + j * 0.04, 0, 0, l); turn(p, HEAD, -0.3 + j * 0.06, 0, 0.06, l);
    arms(p, l, 0.72, -0.68, 0.15, -0.55, -0.35, 0.6 + j * 0.05); crouch(p, l, 0.35 + j * 0.06, 0.22); o.y = 0;
  }],
  // three quick hops, then shadow boxing
  hazel: [2.9, (p, t, o) => {
    for (let i = 0; i < 3; i++) { const a = 0.08 + i * 0.36; o.y += hop(t, a, a + 0.28, 0.09 + i * 0.035); crouch(p, arc(t, a + 0.24, a + 0.42), 0.65, 0.15); }
    o.yaw = (arc(t, 0.05, 0.75) - arc(t, 0.45, 1.15)) * 0.45; arms(p, hold(t, 0, 1.2, 0.15), 0.4, -0.75, 0.2, -0.05, 0.25, 0.9);
    const b = hold(t, 1.15, 2.7, 0.2), s = sin(t * 15); crouch(p, b, 0.4 + 0.08 * sin(t * 15), 0.22);
    for (const q of [1, -1]) { const k = max(0, s * q) ** 0.6; arm(p, q, b, 0.35 - k * 0.25, -0.7 + k * 0.65, 0.4 + k * 0.6, -0.15, 0.8 - k * 0.75, 0.6 + k * 0.4); }
    turn(p, CHEST, 0.08, -s * 0.3, 0, b); turn(p, HEAD, 0, s * 0.22, 0, b);
  }],
  // howls, then salutes
  mika: [3.1, (p, t, o) => {
    crouch(p, arc(t, 0, 0.5), 0.5); const h = hold(t, 0.25, 1.75, 0.35); turn(p, CHEST, -0.26, 0, 0, h); turn(p, HEAD, -0.72 + sin(t * 30) * 0.015, 0, 0, h);
    arms(p, h, 0.65, -0.68, -0.3, 0.5, -0.75, -0.05);
    const s = hold(t, 1.85, 2.95, 0.2); arm(p, -1, s, 0.92, 0.1, 0.3, -0.62, 0.75, 0.25); arm(p, 1, s, 0.2, -0.97, 0, 0.1, -0.98, 0.05); turn(p, CHEST, -0.08, 0, 0, s); turn(p, HEAD, 0.02, 0, 0, s); o.y = 0;
  }],
  // hammers something together, wipes his brow and puts his fists on his hips
  bucky: [3.2, (p, t, o) => {
    const w = hold(t, 0, 1.45, 0.2), k = 0.5 - 0.5 * cos(max(0, t - 0.1) * 14.5); crouch(p, w, 0.55, 0.26); turn(p, CHEST, 0.12 + (1 - k) * 0.22, 0.12, 0, w); turn(p, HEAD, 0.08, -0.05, 0, w);
    arm(p, -1, w, 0.45, -0.55 + k * 0.95, 0.65 - k * 0.3, 0.05, -0.15 + k * 1.05, 0.9 - k * 0.7); arm(p, 1, w, 0.35, -0.75, 0.5, -0.15, -0.1, 0.95);
    const b = hold(t, 1.45, 2.2, 0.18); arm(p, -1, b, 0.7, 0.3, 0.6, -0.75 + 1.1 * at(t, 1.65, 2.05), 0.6, 0.35); turn(p, HEAD, -0.1, 0, -0.1, b);
    const h = hold(t, 2.15, 3.15, 0.2); arms(p, h, 0.85, -0.5, -0.1, -0.6, -0.65, 0.3); turn(p, CHEST, -0.16, 0, 0, h); turn(p, HEAD, -0.08, 0, 0, h); o.y = 0;
  }],
  // stalks low, pounces with a turn and slashes twice
  lumi: [3.0, (p, t, o) => {
    const c = hold(t, 0, 1.15, 0.25), s = sin(t * 5.5); crouch(p, c, 0.95, 0.28); turn(p, HIPR, 0.22, 0, 0, c); turn(p, CHEST, 0.2, s * 0.14, 0, c); turn(p, HEAD, -0.36, -s * 0.25, 0, c);
    arm(p, 1, c, 0.5, -0.55, 0.55 + s * 0.2, 0.05, -0.45, 0.85); arm(p, -1, c, 0.5, -0.55, 0.55 - s * 0.2, 0.05, -0.45, 0.85);
    o.y = hop(t, 1.1, 1.6, 0.16); o.yaw = at(t, 1.1, 1.65) * PI * 2; arms(p, hold(t, 1.05, 1.6, 0.15), 0.75, 0.4, -0.1, 0.5, 0.8, 0.2);
    const l = hold(t, 1.55, 2.85, 0.2); crouch(p, l, 0.5, 0.3); const a = at(t, 1.75, 1.92), b = at(t, 2.1, 2.27);
    arm(p, -1, l, 0.75 - a * 0.9, 0.55 - a * 0.95, 0.35 + a * 0.4, 0.45 - a * 0.9, 0.9 - a * 1.2, 0.4); arm(p, 1, l, 0.75 - b * 0.9, 0.55 - b * 0.95, 0.35 + b * 0.4, 0.45 - b * 0.9, 0.9 - b * 1.2, 0.4);
    turn(p, CHEST, 0.08, a * 0.45 - b * 0.8, 0, l); turn(p, HEAD, 0, b * 0.35 - a * 0.2, 0, l);
  }],
  // balances a snowball on her cap, tosses it up, catches it there again and claps
  sunny: [3.2, (p, t, o) => {
    const w = hold(t, 0, 2.0, 0.2), s = sin(t * 7); o.roll = s * 0.06 * w; turn(p, HEAD, 0, 0, -s * 0.1, w); arms(p, w, 0.95, -0.1 + s * 0.1, 0, 0.95, 0.15, 0);
    crouch(p, max(arc(t, 0.75, 1.05), arc(t, 1.5, 1.8)), 0.6); const c = hold(t, 1.95, 3.1, 0.2), k = 0.5 + 0.5 * sin(t * 24);
    arms(p, c, 0.5, -0.3, 0.75, -0.15 + k * 0.6, 0.15, 0.95); turn(p, HEAD, -0.12, 0, 0.1, c);
    o.y = hop(t, 2.2, 2.5, 0.05) + hop(t, 2.55, 2.85, 0.05);
    o.ball = { from: 'head', to: 'head', u: max(0, min(1, (t - 0.95) / 0.65)), h: 0.17, r: 0.075 * at(t, 0, 0.15) * (1 - at(t, 2.0, 2.2)) };
  }],
};
