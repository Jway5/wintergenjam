// Sound: recorded effects from one packed file (assets/audio, built by tools/audio/mix.py),
// cheerful Christmas music that follows the match, and the arena's ambience.

const DIR = new URL('../assets/audio/', import.meta.url);
let ac = null, master = null, limiter = null, sfxGain = null, musicGain = null, duckGain = null, musicTone = null, ambGain = null;
let started = false, musicOn = true;
export const settings = { volume: 0.7, music: 0.5 };
const MUSIC_LEVEL = 1.9;

function ensure() {
  if (ac) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  try { ac = new AC({ latencyHint: 'interactive' }); } catch { return false; }
  master = ac.createGain(); master.gain.value = settings.volume;
  // keeps a busy ten-player brawl from clipping
  limiter = ac.createDynamicsCompressor(); limiter.threshold.value = -9; limiter.knee.value = 8; limiter.ratio.value = 10; limiter.attack.value = 0.002; limiter.release.value = 0.16;
  const trim = ac.createGain(); trim.gain.value = 0.85;            // the compressor adds gain of its own
  master.connect(limiter); limiter.connect(trim); trim.connect(ac.destination); limiter = trim;
  sfxGain = ac.createGain(); sfxGain.gain.value = 1; sfxGain.connect(master);
  musicTone = ac.createBiquadFilter(); musicTone.type = 'highshelf'; musicTone.frequency.value = 1800; musicTone.gain.value = -2.5;
  duckGain = ac.createGain(); musicGain = ac.createGain(); musicGain.gain.value = settings.music * MUSIC_LEVEL;
  musicTone.connect(duckGain); duckGain.connect(musicGain); musicGain.connect(master);
  ambGain = ac.createGain(); ambGain.gain.value = 0; ambGain.connect(master);
  return true;
}

// ---- loading

const get = (f, kind) => fetch(new URL(f, DIR)).then((r) => { if (!r.ok) throw new Error(f + ' ' + r.status); return r[kind](); });
const decode = (buf) => new Promise((ok, no) => { const p = ac.decodeAudioData(buf, ok, no); if (p && p.catch) p.catch(no); });
let bank = null, table = null, info = null, loading = null;

// Fetches and unpacks the effects; the game may start before this is done.
export function preload() {
  if (loading || !ensure()) return loading;
  loading = Promise.all([get('sfx.mp3', 'arrayBuffer').then(decode), get('sfx.json', 'json'), get('music.json', 'json')]).then(([b, t, m]) => {
    // the file starts with a click at a known time: where it ended up tells how much this browser's decoder shifts sound
    const d = b.getChannelData(0), n = Math.floor(b.sampleRate * 0.3); let at = 0;
    for (let i = 1; i < n; i++) if (Math.abs(d[i]) > Math.abs(d[at])) at = i;
    const shift = at / b.sampleRate - t.click;
    for (const k in t.sounds) for (const v of t.sounds[k]) v[0] += shift;
    bank = b; table = t.sounds; info = m;
    if (started) { startAmbience(); playScene(); }
  }).catch((e) => { console.warn('sound could not be loaded:', e.message); });
  return loading;
}

// Browsers only allow sound after a click or key press.
export function unlock() {
  if (!ensure()) return;
  if (ac.state === 'suspended') ac.resume();
  preload();
  if (!started) { started = true; if (bank) { startAmbience(); playScene(); } }
}

export function setVolume(v) { settings.volume = v; if (master) master.gain.value = v; }
export function setMusic(v) { settings.music = v; if (musicGain && musicOn) musicGain.gain.value = v * MUSIC_LEVEL; }
export function toggleMusic() { musicOn = !musicOn; if (musicGain) musicGain.gain.setTargetAtTime(musicOn ? settings.music * MUSIC_LEVEL : 0, ac.currentTime, 0.1); return musicOn; }

// ---- effects

const lastAt = {}, lastVar = {}, voices = [];
export const played = {};                              // how often each sound was played, for tests
const MAX_VOICES = 36;

// pan -1..1, gain 0..1 (distance), rate = pitch, gap = shortest time between two of the same (s)
function play(name, pan = 0, gain = 1, { rate = 1, vary = 0.05, gap = 0.03, vol = 1 } = {}) {
  if (!bank || !started || ac.state !== 'running') return;
  const list = table[name], now = ac.currentTime;
  if (!list || gain * vol < 0.02 || now - (lastAt[name] ?? -9) < gap) return;
  while (voices.length && voices[0].end < now) voices.shift();
  if (voices.length >= MAX_VOICES && gain < 0.6) return;
  lastAt[name] = now; played[name] = (played[name] || 0) + 1;
  let v = Math.floor(Math.random() * list.length);
  if (list.length > 1 && v === lastVar[name]) v = (v + 1) % list.length;
  lastVar[name] = v;
  const [at, dur] = list[v], s = ac.createBufferSource(), g = ac.createGain();
  s.buffer = bank; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
  g.gain.value = Math.min(1.6, gain * vol);
  let node = s;
  if (gain < 0.55) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400 + 14000 * gain; node.connect(f); node = f; } // far away sounds are duller
  node.connect(g);
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-0.85, Math.min(0.85, pan)); g.connect(p); p.connect(sfxGain); } else g.connect(sfxGain);
  s.start(now, at, dur);
  voices.push({ end: now + dur / s.playbackRate.value });
}

// lower the music for a moment so a big sound has room
function duck(to, hold) {
  if (!ac) return;
  const p = duckGain.gain, t = ac.currentTime;
  p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(to, t + 0.05); p.setValueAtTime(to, t + hold); p.linearRampToValueAtTime(1, t + hold + 0.9);
}

// which recording an ability uses when it leaves the hand; [name, volume]
const CAST = {
  skipper: ['skipper'], boulder: ['boulder'], icicle: ['icicle'], freeze: ['icethrow'], jingle: ['jinglethrow'], bomb: ['throwbig', 1.3], hook: ['hook'],
  flurry: ['flurry'], drift: ['throwbig', 1.2], sap: ['throwbig', 1.2], curve: ['spin'], splash: ['throwbig', 1.2],
  slide: ['slide'], blink: ['blink'], reflect: ['shield'], gale: ['gale'], campfire: ['fire'], hop: ['whoosh'],
};

// the sound of a hero's entrance on the select screen: [name, seconds into it, volume]
const INTROS = {
  pip: ['whoosh', 1.2, 0.6], bruno: ['slam', 1.5, 0.4], fenna: ['spin', 0.5, 0.7], knut: ['jingle', 1.7, 0.7], greta: ['jingle', 1.05, 0.8], hoot: ['whoosh', 0.2, 0.7],
  bertha: ['reflect', 0.2, 0.5], hazel: ['whoosh', 0.75, 0.6], mika: ['howl', 0.3, 0.5], bucky: ['build', 0.25, 0.7], lumi: ['whoosh', 1.1, 0.7], sunny: ['pop', 0.9, 0.7],
};

export const sfx = {
  intro(id) { const c = INTROS[id]; return c ? setTimeout(() => play(c[0], 0, 1, { vol: c[2] * 0.7 }), c[1] * 1000) : 0; },
  throw(pan = 0, gain = 1, packed = 0) { if (packed > 0.5) play('throwbig', pan, gain, { vol: 0.7 + packed * 0.3 }); else play('throw', pan, gain); },
  cast(id, pan = 0, gain = 1) { const c = CAST[id]; if (c) play(c[0], pan, gain, { vol: c[1] || 1, vary: 0.03 }); },
  shot(pan = 0, gain = 1) { play('cannon', pan, gain); },
  hit(pan = 0, gain = 1, big = false, kind = '') { play(kind === 'icicle' ? 'hitice' : big ? 'hitbig' : 'hit', pan, gain); },
  puff(pan = 0, gain = 1) { play('puff', pan, gain, { vary: 0.1 }); },
  hurt(big = false) { play('hurt', 0, 1, { rate: big ? 0.88 : 1, vol: big ? 1.15 : 0.9 }); },
  mark(big) { play(big ? 'markbig' : 'mark', 0, 1, { vary: 0.02 }); },
  step(pan, gain, ice, weight = 1) { play(ice ? 'stepice' : 'step', pan, gain, { rate: 1.15 - 0.2 * weight, vary: 0.1, vol: 0.7 + 0.5 * weight, gap: 0.02 }); },
  pack(k) { play('pack', 0, 1, { rate: 0.85 + k * 0.45, vol: 0.8 + k * 0.5 }); },
  packed() { play('packed'); },
  freeze(pan = 0, gain = 1) { play('freeze', pan, gain); },
  thaw(pan = 0, gain = 1) { play('thaw', pan, gain); },
  ball(pan = 0, gain = 1, p = 1) { play('ball', pan, gain, { rate: 1.12 - Math.min(5, p) * 0.06, vol: Math.min(1.25, 0.5 + p * 0.18), gap: 0.06 }); },
  bounce(pan = 0, gain = 1) { play('bounce', pan, gain, { gap: 0.12 }); },
  crush(pan = 0, gain = 1) { play('crush', pan, gain); },
  smash(pan = 0, gain = 1) { play('smash', pan, gain); },
  rolled(pan = 0, gain = 1) { play('rolled', pan, gain); },
  popout(pan = 0, gain = 1) { play('popout', pan, gain); },
  slam(pan = 0, gain = 1) { play('slam', pan, gain); if (gain > 0.5) duck(0.6, 0.35); },
  boom(pan = 0, gain = 1) { play('boom', pan, gain); },
  land(pan = 0, gain = 1) { play('land', pan, gain); },
  wall(pan = 0, gain = 1) { play('wall', pan, gain); },
  build(pan = 0, gain = 1) { play('build', pan, gain); },
  drift(pan = 0, gain = 1) { play('drift', pan, gain); },
  dive(pan = 0, gain = 1) { play('dive', pan, gain); },
  reflect(pan = 0, gain = 1) { play('reflect', pan, gain); },
  ricochet(pan = 0, gain = 1) { play('ricochet', pan, gain); },
  hooked(pan = 0, gain = 1) { play('hook', pan, gain, { rate: 0.8 }); },
  howl(pan = 0, gain = 1) { play('howl', pan, gain, { vary: 0.02 }); },
  bubble(pan = 0, gain = 1) { play('bubble', pan, gain); },
  pop(pan = 0, gain = 1) { play('pop', pan, gain); },
  splash(pan = 0, gain = 1) { play('splash', pan, gain); },
  squelch(pan = 0, gain = 1) { play('sap', pan, gain); },
  heal(pan = 0, gain = 1) { play('heal', pan, gain, { gap: 0.5 }); },
  jingle(pan = 0, gain = 1) { play('jingle', pan, gain); },
  gift(pan = 0, gain = 1) { play('gift', pan, gain); },
  cocoa() { play('cocoa'); },
  warn() { play('warn', 0, 1, { gap: 6, vary: 0 }); },
  kill(mine, pan = 0, gain = 1) { if (mine) { play('kill'); duck(0.55, 0.5); } else play('killfar', pan, gain); },
  death() { play('death'); duck(0.35, 1.2); },
  respawn() { play('respawn'); },
  goal(mine) { play(mine ? 'goal' : 'goalbad', 0, 1, { vary: 0 }); duck(0.2, mine ? 2.6 : 1.8); },
  cheer(pan = 0, gain = 1) { play('cheer', pan, gain, { gap: 4 }); },
  horn() { play('horn', 0, 1, { vary: 0 }); duck(0.4, 1.5); },
  tick() { play('tick', 0, 1, { vary: 0 }); },
  go() { play('go', 0, 1, { vary: 0 }); duck(0.5, 0.8); },
  ui() { play('ui', 0, 1, { vary: 0.02 }); },
  hover() { play('hover', 0, 1, { vary: 0.04, gap: 0.05 }); },
  pick() { play('pick', 0, 1, { vary: 0.02 }); },
  ready() { play('ready', 0, 1, { vary: 0, gap: 0.4 }); },
};

// ---- the big snowball's rolling sound: one loop whose loudness and pitch follow its speed

let roll = null;
export function rolling(speed, pan, gain) {
  if (!bank || !started) return;
  if (!roll) {
    const [at, dur] = table.roll[0], s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner ? ac.createStereoPanner() : null;
    s.buffer = bank; s.loop = true; s.loopStart = at; s.loopEnd = at + dur; g.gain.value = 0;
    s.connect(g); if (p) { g.connect(p); p.connect(sfxGain); } else g.connect(sfxGain);
    s.start(0, at); roll = { s, g, p };
  }
  const t = ac.currentTime, k = Math.min(1, speed / 7);
  roll.g.gain.setTargetAtTime(speed < 0.15 ? 0 : Math.pow(k, 0.7) * gain, t, 0.08);
  roll.s.playbackRate.setTargetAtTime(0.7 + k * 0.6, t, 0.1);
  if (roll.p) roll.p.pan.setTargetAtTime(pan * 0.8, t, 0.08);
}

// ---- ambience: wind and the murmur of the crowd

function startAmbience() {
  if (startAmbience.on) return; startAmbience.on = true;
  get('ambience.mp3', 'arrayBuffer').then(decode).then((b) => {
    const s = ac.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = info.ambience.loop; s.loopEnd = info.ambience.loop + info.ambience.len;
    s.connect(ambGain); s.start(0, s.loopStart);
  }).catch(() => { startAmbience.on = false; });
}

// ---- music
// Scenes: menu, battle, finale (last minute, overtime), win, lose. A battle alternates between
// two pieces; pieces that end on a final chord are followed by the next one, the others loop.

const NEXT = { menu: ['menu'], battle1: ['battle2'], battle2: ['battle1'], win: ['menu'], lose: ['menu'] };
const PASSES = { battle1: 2 }, LEVEL = { menu: 0.8, battle1: 0.68, battle2: 0.85, finale: 0.8, win: 1, lose: 0.9 };
const buffers = new Map();
let scene = 'menu', current = null, wanted = 0, tense = 0, firstBattle = Math.random() < 0.5 ? 'battle1' : 'battle2';
function track(name) {
  if (!buffers.has(name)) { const p = get(name + '.mp3', 'arrayBuffer').then(decode); p.catch(() => buffers.delete(name)); buffers.set(name, p); }
  return buffers.get(name);
}
// decoded music is large: keep only what plays now or comes next
function tidy(keep) { for (const k of [...buffers.keys()]) if (!keep.includes(k)) buffers.delete(k); }

function startTrack(name, at = 0, fade = 0.9) {
  const id = ++wanted;
  track(name).then((b) => {
    if (id !== wanted) return;                         // something else was asked for meanwhile
    const m = info[name], t = Math.max(ac.currentTime + 0.03, at), s = ac.createBufferSource(), g = ac.createGain(), start = m.loop || 0, passes = PASSES[name] || (name === 'finale' ? Infinity : 1);
    s.buffer = b; s.connect(g); g.connect(musicTone);
    if (passes > 1) { s.loop = true; s.loopStart = start; s.loopEnd = start + m.len; }
    const lv = LEVEL[name] ?? 1;
    g.gain.setValueAtTime(fade > 0.2 ? 0.0001 : lv, t); if (fade > 0.2) g.gain.linearRampToValueAtTime(lv, t + fade * 0.5);
    s.start(t, start);
    if (current) stopTrack(current, t, fade);
    current = { name, s, g, end: t + m.len * passes };
    tidy([name, (NEXT[name] || [name])[0]]);
  }).catch(() => { /* no music is better than a broken game */ });
}
function stopTrack(c, t, fade) {
  const v = LEVEL[c.name] ?? 1;
  c.g.gain.cancelScheduledValues(t); c.g.gain.setValueAtTime(v, t); c.g.gain.linearRampToValueAtTime(0.0001, t + fade); c.s.stop(t + fade + 0.05);
}
function playScene(fade) {
  if (!started || !info) return;
  if (scene === 'battle') { startTrack(firstBattle, 0, fade); firstBattle = NEXT[firstBattle][0]; } else startTrack(scene, 0, fade);
}
export function setScene(name) {
  if (name === scene) return;
  scene = name; if (ac) ambGain.gain.setTargetAtTime(name === 'menu' ? 0.35 : 1, ac.currentTime, 0.8);
  playScene(name === 'finale' ? 1.6 : 0.9);
}
export const getScene = () => scene;
export const nowPlaying = () => current && current.name;
// 0 calm .. 1 the ball is close to a fort: the music opens up and gets louder
export function setIntensity(v) {
  if (v === tense || !ac) { tense = v; return; }
  tense = v; const t = ac.currentTime;
  musicTone.gain.setTargetAtTime(v > 0.5 ? 2 : -2.5, t, 0.6);
}
setInterval(() => {
  if (!current || !ac || current.queued || current.end - ac.currentTime > 6) return;
  current.queued = true;
  if (current.end === Infinity) return;
  const loopsOn = current.name === 'battle1';
  startTrack(NEXT[current.name][0], current.end - (loopsOn ? 0.4 : 1.1), loopsOn ? 1 : 1.1);
}, 500);

// Loudness of what is playing right now, for tests: {peak, rms}
export function meter() {
  if (!ac) return null;
  if (!meter.node) { meter.node = ac.createAnalyser(); meter.node.fftSize = 8192; limiter.connect(meter.node); }
  const d = new Float32Array(8192); meter.node.getFloatTimeDomainData(d);
  let peak = 0, sum = 0; for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  return { peak, rms: Math.sqrt(sum / d.length), state: ac.state };
}
