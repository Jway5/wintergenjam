// All sound is synthesised with Web Audio: no audio files. Effects are short noise bursts
// and tones; the music is a small arranged loop that reacts to the match.

let ac = null, master = null, limiter = null, sfxGain = null, musicGain = null, noiseBuf = null;
let musicOn = true, started = false, musicTimer = null;
export const settings = { volume: 0.7, music: 0.5 };

function ensure() {
  if (ac) return true;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ac = new AC();
  master = ac.createGain(); master.gain.value = settings.volume;
  // keeps a busy ten-player brawl from clipping
  limiter = ac.createDynamicsCompressor(); limiter.threshold.value = -12; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.18;
  master.connect(limiter); limiter.connect(ac.destination);
  sfxGain = ac.createGain(); sfxGain.gain.value = 0.9; sfxGain.connect(master);
  musicGain = ac.createGain(); musicGain.gain.value = settings.music * 1.2; musicGain.connect(master);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}

// Browsers only allow sound after a click or key press.
export function unlock() {
  if (!ensure()) return;
  if (ac.state === 'suspended') ac.resume();
  if (!started) { started = true; startWind(); if (musicOn) startMusic(); }
}

export function setVolume(v) { settings.volume = v; if (master) master.gain.value = v; }
export function setMusic(v) { settings.music = v; if (musicGain) musicGain.gain.value = v * 1.2; }

function noise(dur, freq, q, vol, type = 'bandpass', slideTo = 0, pan = 0) {
  if (!ac) return;
  const t = ac.currentTime;
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f); f.connect(g); out(g, pan);
  src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
}

function tone(freq, dur, vol, type = 'sine', slideTo = 0, delay = 0, pan = 0) {
  if (!ac) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); out(g, pan);
  o.start(t); o.stop(t + dur + 0.03);
}

function out(node, pan) {
  if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(sfxGain); }
  else node.connect(sfxGain);
}

const last = {};
function limited(key, ms) { const n = performance.now(); if (last[key] && n - last[key] < ms) return true; last[key] = n; return false; }

// `pan` is -1..1 (left..right), `gain` 0..1 for distance.
export const sfx = {
  throw(pan = 0, gain = 1, c = 0) { if (limited('throw' + (pan > 0), 35)) return; noise(0.13 + c * 0.08, 1800 - c * 700, 0.8, 0.16 * gain, 'bandpass', 500, pan); },
  hit(pan = 0, gain = 1, big = false) { if (limited('hit' + (pan > 0), 30)) return; noise(big ? 0.2 : 0.11, big ? 520 : 900, 0.7, (big ? 0.5 : 0.32) * gain, 'lowpass', 160, pan); if (big) tone(150, 0.14, 0.25 * gain, 'sine', 60, 0, pan); },
  puff(pan = 0, gain = 1) { if (limited('puff', 50)) return; noise(0.07, 1300, 0.6, 0.09 * gain, 'bandpass', 600, pan); },
  hurt() { tone(220, 0.16, 0.22, 'triangle', 110); noise(0.12, 700, 0.8, 0.3, 'lowpass', 200); },
  freeze(pan = 0, gain = 1) { for (let i = 0; i < 4; i++) tone(1800 + i * 420, 0.25, 0.09 * gain, 'triangle', 0, i * 0.035, pan); noise(0.25, 5200, 2, 0.14 * gain, 'highpass', 0, pan); },
  thaw(pan = 0, gain = 1) { noise(0.2, 3800, 1.2, 0.16 * gain, 'bandpass', 1500, pan); },
  ball(pan = 0, gain = 1, p = 1) { if (limited('ball', 45)) return; tone(95 + p * 12, 0.16, Math.min(0.5, 0.2 + p * 0.07) * gain, 'sine', 48, 0, pan); noise(0.1, 420, 0.7, 0.2 * gain, 'lowpass', 150, pan); },
  bounce(pan = 0, gain = 1) { tone(70, 0.25, 0.45 * gain, 'sine', 38, 0, pan); noise(0.18, 300, 0.7, 0.3 * gain, 'lowpass', 100, pan); },
  crush(pan = 0, gain = 1) { tone(60, 0.3, 0.5 * gain, 'sine', 30, 0, pan); noise(0.25, 260, 0.7, 0.45 * gain, 'lowpass', 90, pan); },
  rolled(pan = 0, gain = 1) { for (let i = 0; i < 5; i++) tone(880 - i * 90, 0.2, 0.15 * gain, 'triangle', 420 - i * 40, i * 0.17, pan); noise(0.5, 380, 0.7, 0.35 * gain, 'lowpass', 120, pan); },
  slam(pan = 0, gain = 1) { tone(80, 0.4, 0.6 * gain, 'sine', 30, 0, pan); noise(0.4, 380, 0.6, 0.5 * gain, 'lowpass', 80, pan); },
  boom(pan = 0, gain = 1) { tone(110, 0.3, 0.4 * gain, 'sine', 40, 0, pan); noise(0.35, 700, 0.5, 0.45 * gain, 'lowpass', 120, pan); },
  whoosh(pan = 0, gain = 1) { noise(0.28, 500, 1.4, 0.3 * gain, 'bandpass', 2600, pan); },
  blink(pan = 0, gain = 1) { tone(900, 0.16, 0.14 * gain, 'sine', 2200, 0, pan); noise(0.16, 3000, 1.5, 0.12 * gain, 'bandpass', 6000, pan); },
  wall(pan = 0, gain = 1) { noise(0.3, 300, 0.8, 0.4 * gain, 'lowpass', 900, pan); },
  reflect(pan = 0, gain = 1) { tone(1250, 0.12, 0.2 * gain, 'square', 1900, 0, pan); },
  howl(pan = 0, gain = 1) { tone(330, 0.75, 0.22 * gain, 'sawtooth', 520, 0, pan); tone(415, 0.8, 0.12 * gain, 'triangle', 640, 0.08, pan); },
  bubble(pan = 0, gain = 1) { tone(420, 0.2, 0.2 * gain, 'sine', 1250, 0, pan); tone(620, 0.2, 0.1 * gain, 'sine', 1600, 0.05, pan); },
  pop(pan = 0, gain = 1) { tone(1400, 0.07, 0.22 * gain, 'sine', 380, 0, pan); noise(0.06, 2600, 1, 0.14 * gain, 'bandpass', 900, pan); },
  splash(pan = 0, gain = 1) { noise(0.28, 1500, 0.6, 0.32 * gain, 'bandpass', 420, pan); tone(240, 0.16, 0.16 * gain, 'sine', 90, 0, pan); },
  squelch(pan = 0, gain = 1) { tone(170, 0.2, 0.28 * gain, 'sawtooth', 70, 0, pan); noise(0.16, 620, 2.5, 0.22 * gain, 'bandpass', 240, pan); },
  heal(pan = 0, gain = 1) { tone(660, 0.18, 0.13 * gain, 'sine', 0, 0, pan); tone(990, 0.24, 0.11 * gain, 'sine', 0, 0.07, pan); },
  jingle(pan = 0, gain = 1) { for (let i = 0; i < 5; i++) tone([1568, 2093, 1760, 2349, 2637][i], 0.16, 0.09 * gain, 'triangle', 0, i * 0.07, pan); },
  gift(pan = 0, gain = 1) { [659, 880, 1109, 1319, 1760].forEach((f, i) => tone(f, 0.22, 0.15 * gain, 'triangle', 0, i * 0.055, pan)); noise(0.25, 3500, 0.8, 0.1 * gain, 'bandpass', 7000, pan); },
  warn() { if (limited('warn', 4000)) return; tone(622, 0.16, 0.14, 'square'); tone(466, 0.22, 0.14, 'square', 0, 0.17); },
  cocoa() { tone(520, 0.12, 0.16, 'sine'); tone(780, 0.14, 0.14, 'sine', 0, 0.07); tone(1040, 0.2, 0.12, 'sine', 0, 0.14); },
  kill(mine) { tone(mine ? 520 : 260, 0.12, 0.2, 'triangle', 0); tone(mine ? 780 : 195, 0.2, 0.2, 'triangle', 0, 0.09); noise(0.3, 900, 0.6, 0.3, 'lowpass', 200); },
  death() { tone(330, 0.5, 0.3, 'sawtooth', 70); noise(0.5, 1200, 0.5, 0.35, 'lowpass', 150); },
  respawn() { tone(440, 0.12, 0.15, 'sine'); tone(660, 0.12, 0.15, 'sine', 0, 0.09); tone(880, 0.22, 0.15, 'sine', 0, 0.18); },
  goal(mine) {
    const notes = mine ? [523, 659, 784, 1047] : [392, 349, 311, 262];
    notes.forEach((f, i) => { tone(f, 0.32, 0.22, 'triangle', 0, i * 0.11); tone(f * 2, 0.3, 0.08, 'sine', 0, i * 0.11); });
    noise(0.9, 2500, 0.5, 0.22, 'highpass');
  },
  horn() { tone(220, 0.5, 0.25, 'sawtooth'); tone(277, 0.5, 0.2, 'sawtooth'); },
  tick() { tone(880, 0.07, 0.16, 'square'); },
  go() { tone(1320, 0.3, 0.22, 'square'); tone(1760, 0.3, 0.12, 'sine'); },
  mark(big) { if (limited('mark', 40)) return; tone(big ? 1500 : 1900, 0.05, 0.1, 'square', big ? 900 : 1500); },
  ui() { tone(700, 0.05, 0.1, 'sine', 950); },
  pick() { tone(520, 0.07, 0.14, 'sine', 780); tone(1040, 0.1, 0.08, 'sine', 0, 0.05); },
  ready() { if (limited('ready', 400)) return; tone(880, 0.09, 0.09, 'sine', 1320); },
  win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.5, 0.22, 'triangle', 0, i * 0.13)); },
  lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, 0.22, 'triangle', 0, i * 0.18)); },
};

// ---- ambience: wind

function startWind() {
  const src = ac.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6;
  const g = ac.createGain(); g.gain.value = 0.035;
  const lfo = ac.createOscillator(); lfo.frequency.value = 0.13;
  const lg = ac.createGain(); lg.gain.value = 180;
  lfo.connect(lg); lg.connect(f.frequency);
  const lfo2 = ac.createOscillator(); lfo2.frequency.value = 0.07;
  const lg2 = ac.createGain(); lg2.gain.value = 0.02;
  lfo2.connect(lg2); lg2.connect(g.gain);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(); lfo.start(); lfo2.start();
}

// ---- music: sixteen bars in D major, arranged as A A B A. Bells carry the tune over a soft
// pad and bass; sleigh bells always, drums and a high line join when the match gets tense.

const EIGHTH = 0.235;
const hz = (n) => 440 * Math.pow(2, (n - 69) / 12); // MIDI note number to frequency
const CH = { D: [50, 62, 66, 69], A: [45, 61, 64, 69], Bm: [47, 62, 66, 71], G: [43, 62, 67, 71], Em: [52, 64, 67, 71], Fs: [54, 61, 66, 69] };
const PART_A = {
  chords: ['D', 'A', 'Bm', 'G'],
  tune: [78, 0, 74, 0, 81, 0, 78, 76, 73, 0, 76, 0, 81, 0, 0, 0, 78, 0, 74, 78, 83, 0, 81, 78, 79, 0, 78, 76, 74, 0, 0, 0],
};
const PART_B = {
  chords: ['Em', 'G', 'Fs', 'A'],
  tune: [79, 0, 83, 0, 86, 0, 83, 79, 78, 79, 83, 0, 81, 0, 79, 0, 78, 0, 81, 0, 85, 0, 81, 78, 76, 78, 79, 81, 85, 0, 88, 0],
};
const SONG = [PART_A, PART_A, PART_B, PART_A];
let step = 0, nextAt = 0, intensity = 0;
export function setIntensity(v) { intensity = v; }

function voice(type, freq, t, dur, vol, attack = 0.01, slideTo = 0) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + dur + 0.05);
}
function bell(n, t, vol) { const f0 = hz(n); voice('sine', f0, t, 1.5, vol, 0.006); voice('sine', f0 * 2.76, t, 0.5, vol * 0.22, 0.003); voice('triangle', f0 * 2, t, 0.35, vol * 0.18, 0.003); }
function shaker(t, vol, freq) {
  const s = ac.createBufferSource(), f0 = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noiseBuf; f0.type = 'bandpass'; f0.frequency.value = freq; f0.Q.value = 3;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + 0.09);
  s.connect(f0); f0.connect(g); g.connect(musicGain); s.start(t, (step * 0.037) % 0.8); s.stop(t + 0.1);
}

function playStep(t) {
  const part = SONG[Math.floor(step / 32) % SONG.length], i = step % 32, beat = i % 8;
  const chord = CH[part.chords[Math.floor(i / 8)]];
  const hot = intensity > 0.5;
  if (beat === 0) {
    voice('triangle', hz(chord[0] - 12), t, 1.7, 0.24, 0.03);
    for (const n of chord.slice(1)) voice('sine', hz(n), t, 2.0, 0.035, 0.35);
  }
  if (beat === 4) voice('triangle', hz(chord[0] - 5), t, 0.8, 0.13, 0.02);
  const n = part.tune[i];
  if (n) bell(n, t, beat % 4 === 0 ? 0.13 : 0.095);
  else if (i % 2 === 0) bell(chord[1 + (i / 2) % 3] + 12, t, 0.03); // quiet arpeggio in the gaps
  shaker(t, beat % 2 ? 0.035 : 0.06, 7200);
  if (hot) {
    if (beat === 0 || beat === 4 || i === 31) voice('sine', 120, t, 0.2, 0.42, 0.003, 42);
    if (beat === 2 || beat === 6) shaker(t, 0.2, 2100);
    voice('triangle', hz(chord[0] + (beat % 2 ? 12 : 0)), t, 0.16, 0.1, 0.005);
    if (n && beat % 4 === 0) bell(n + 12, t, 0.03);
  }
  step++;
}

function musicTick() {
  if (!ac || !musicOn) return;
  const now = ac.currentTime;
  if (nextAt < now - 0.3) nextAt = now + 0.06; // tab was asleep: do not catch up
  while (nextAt < now + 0.35) { playStep(Math.max(nextAt, now)); nextAt += intensity > 0.5 ? EIGHTH * 0.93 : EIGHTH; }
}

function startMusic() { if (musicTimer) return; nextAt = 0; musicTimer = setInterval(musicTick, 90); }
export function toggleMusic() { musicOn = !musicOn; if (musicOn && started) startMusic(); else if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } return musicOn; }

// Loudness of what is playing right now, for tests: {peak, rms}
export function meter() {
  if (!ac) return null;
  if (!meter.node) { meter.node = ac.createAnalyser(); meter.node.fftSize = 8192; limiter.connect(meter.node); }
  const d = new Float32Array(8192); meter.node.getFloatTimeDomainData(d);
  let peak = 0, sum = 0; for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  return { peak, rms: Math.sqrt(sum / d.length), state: ac.state };
}
