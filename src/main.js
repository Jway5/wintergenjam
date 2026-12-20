// Application shell: screens, the demo match behind the menu, single player and multiplayer flow.

import { Renderer } from './render/renderer.js';
import { Input } from './input.js';
import { Match, botRoster, pickSky } from './game.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';
import { HEROES, HERO_IDS } from './sim/heroes.js';
import { unlock, setVolume, setMusic, toggleMusic, setIntensity, sfx } from './audio.js';
import { Net } from './net/net.js';

const canvas = document.getElementById('game');
const R = new Renderer(canvas);
const input = new Input(canvas);
const hud = new Hud(document.getElementById('hud'));
hud.hide();

const DEFAULTS = { name: 'Player', teamSize: 5, level: 1, goals: 3, hero: 'pip', team: 0, sky: 'any', tips: {}, record: {}, volume: 0.7, music: 0.5 };
function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('packroll') || '{}') }; } catch { return { ...DEFAULTS }; }
}

const app = {
  settings: load(),
  state: 'menu',      // menu | select | play | results
  mode: 'solo',       // solo | host | client
  match: null, demo: null, paused: false, lobby: null, net: null,

  save() { try { localStorage.setItem('packroll', JSON.stringify(this.settings)); } catch { /* private mode */ } },

  // ---- menu and lobby

  toMenu() {
    this.leaveNet();
    this.state = 'menu'; this.match = null; this.paused = false;
    hud.hide(); input.enabled = false; canvas.classList.add('menu');
    if (!this.demo) this.startDemo();
    screens.menu();
  },

  startDemo() {
    const roster = botRoster(5, 1, []);
    this.demo = new Match({ roster, renderer: R, demo: true, matchTicks: 4 * 3600, sky: this.settings.sky === 'any' ? 'night' : this.settings.sky });
    // skip the opening so the menu shows a fight from the first moment
    const m = this.demo;
    for (let i = 0; i < 60 * 13; i++) { for (const b of m.bots) b.update(); m.world.step(); m.world.events.length = 0; }
    for (const g of m.world.players) { g._px = g.x; g._py = g.y; }
  },

  previewSky() { if (this.demo) { const k = this.settings.sky; R.light.set(k === 'any' ? 'night' : k); } },

  soloLobby() {
    const s = this.settings;
    return { mode: 'solo', code: null, teamSize: s.teamSize, level: s.level, players: [{ id: 1, name: s.name, team: s.team, hero: s.hero, me: true }] };
  },

  openSelect(mode) {
    this.mode = mode;
    this.state = 'select';
    if (mode === 'solo') { this.lobby = this.soloLobby(); screens.select(this.lobby); return; }
    if (mode === 'host') {
      this.net = new Net(this);
      this.lobby = this.net.hostLobby();
      screens.select(this.lobby);
      this.net.host();
    }
  },

  joinRoom(code) {
    this.mode = 'client';
    this.net = new Net(this);
    this.net.join(code);
  },

  leaveNet() { if (this.net) { this.net.close(); this.net = null; } },

  leaveSelect() { this.leaveNet(); this.toMenu(); },

  pickHero(id) {
    this.settings.hero = id; this.save();
    if (this.net) this.net.pick(id, this.settings.team);
    else { this.lobby = this.soloLobby(); }
    screens.showHero(id, false);
    screens.updateLobby(this.lobby);
  },

  pickTeam(t) {
    this.settings.team = t; this.save();
    if (this.net) this.net.pick(this.settings.hero, t);
    else this.lobby = this.soloLobby();
    screens.select(this.lobby);
  },

  startFromSelect() {
    if (this.mode === 'solo') this.startSolo();
    else if (this.mode === 'host' && this.net) this.net.startMatch();
  },

  // ---- matches

  startSolo() {
    const s = this.settings;
    const roster = botRoster(s.teamSize, s.level, [{ name: s.name, team: s.team, hero: s.hero, local: true }]);
    this.beginMatch(new Match({ roster, renderer: R, hud, input, goalsToWin: s.goals, sky: pickSky(s.sky), onEnd: (w) => this.showResults(w) }));
  },

  // `match` is anything with frame(dt), world and meId (a local Match or a network client)
  beginMatch(match) {
    this.demo = null;
    this.match = match;
    this.state = 'play'; this.paused = false;
    screens.clear();
    input.enabled = true; canvas.classList.remove('menu');
    setIntensity(0);
  },

  showResults(w) {
    this.state = 'results';
    input.enabled = false; canvas.classList.add('menu');
    hud.hide();
    const meId = this.match ? this.match.meId : 0;
    const mine = w.byId.get(meId);
    if (mine) {
      const rec = this.settings.record[mine.hero.id] || (this.settings.record[mine.hero.id] = [0, 0]);
      rec[mine.team === w.winner ? 0 : 1]++;
      this.save();
    }
    if (this.mode === 'solo') {
      screens.results(w, meId, { again: () => this.startSolo(), change: () => { this.toMenu(); this.openSelect('solo'); }, menu: () => this.toMenu() });
    } else if (this.mode === 'host') {
      screens.results(w, meId, { again: () => this.net.backToLobby(), menu: () => this.toMenu() });
    } else {
      screens.results(w, meId, { note: 'Waiting for the host…', menu: () => this.toMenu() });
    }
  },

  resume() { this.paused = false; screens.clear(); input.enabled = true; canvas.classList.remove('menu'); },

  togglePause() {
    if (this.state !== 'play') return;
    if (screens.current === 'pause' || screens.current === 'help') { this.resume(); return; }
    this.paused = this.mode === 'solo';
    input.enabled = false; canvas.classList.add('menu');
    screens.pause(this.mode !== 'solo');
  },

  leaveMatch() { this.toMenu(); },

  // called by the network layer
  netLobby(lobby) {
    this.lobby = lobby;
    if (this.state === 'play' && this.match) return;
    if (this.state !== 'select' || screens.current !== 'select') {
      this.state = 'select'; this.match = null; this.paused = false;
      hud.hide(); input.enabled = false; canvas.classList.add('menu');
      if (!this.demo) this.startDemo();
      screens.select(lobby);
    } else screens.updateLobby(lobby);
  },
  netError(text) {
    this.leaveNet();
    this.state = 'menu'; this.match = null; hud.hide(); input.enabled = false; canvas.classList.add('menu');
    if (!this.demo) this.startDemo();
    screens.message('Connection', text, () => this.toMenu());
  },
};

const screens = new Screens(document.getElementById('screens'), app);
app.renderer = R; app.hud = hud; app.input = input; app.screens = screens;
hud.cam = R.cam; hud.app = app;

setVolume(app.settings.volume); setMusic(app.settings.music);
if (!HEROES[app.settings.hero]) app.settings.hero = HERO_IDS[0];

window.addEventListener('resize', () => R.resize());
window.addEventListener('pointerdown', unlock, { passive: true });
window.addEventListener('keydown', unlock);

input.onKey = (code) => {
  if (code === 'Escape') app.togglePause();
  else if (code === 'Tab') hud.toggleBoard(true);
  else if (/^Digit[1-4]$/.test(code) && app.state === 'play' && input.enabled && app.match.emote) app.match.emote(+code[5] - 1);
  else if (code === 'KeyM') toggleMusic();
  else if (code === 'F3') R.debug = !R.debug;
};
window.addEventListener('keydown', (e) => { if (e.code === 'Tab' || e.code === 'F3') e.preventDefault(); });
window.addEventListener('keyup', (e) => { if (e.code === 'Tab') hud.toggleBoard(false); });

window.addEventListener('blur', () => { hud.toggleBoard(false); if (app.state === 'play' && app.mode === 'solo' && !app.paused && !navigator.webdriver) app.togglePause(); });

let last = performance.now(), time = 0;
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now; time += dt;
  if (app.match) {
    if (app.paused) { const m = app.match; R.draw(m.world, m.meId, 1, 0, null); }
    else { app.match.frame(dt); R.adapt(dt); }
  } else if (app.demo) {
    app.demo.frame(dt);
    if (app.demo.world.phase === 'over' && app.demo.ended) app.startDemo();
  }
  screens.tick(time);
  requestAnimationFrame(loop);
}

document.getElementById('boot').remove();
app.toMenu();

// development shortcuts: ?solo (straight into a match) &hero=bruno &skip=20 &bot (let a bot play) &select
const q = new URLSearchParams(location.search);
if (q.get('hero') && HEROES[q.get('hero')]) app.settings.hero = q.get('hero');
if (q.has('team')) app.settings.team = +q.get('team') ? 1 : 0;
if (q.has('size')) app.settings.teamSize = +q.get('size');
if (q.has('select')) app.openSelect('solo');
if (q.has('help')) screens.help(() => app.toMenu());
if (q.has('solo')) {
  const s = app.settings;
  const roster = botRoster(s.teamSize, 2, [{ name: s.name, team: s.team, hero: s.hero, local: true, bot: q.has('bot'), level: 2 }]);
  app.mode = 'solo';
  app.beginMatch(new Match({ roster, seed: +(q.get('seed') || 7), renderer: R, hud, input, goalsToWin: s.goals, sky: pickSky(q.get('sky') || 'day'), onEnd: (w) => app.showResults(w) }));
  for (let i = 0; i < +(q.get('skip') || 0) * 60; i++) { app.match.update(1 / 60); if (i % 30 === 0) R.fx.clear(); }
  if (q.has('skip')) { hud.annQ.length = 0; hud.feed.innerHTML = ''; }
}
if (q.has('debug')) R.debug = true;
// multiplayer test hooks: ?mphost=CODE&autostart=2 and ?mpjoin=CODE
if (q.get('mphost')) {
  app.openSelect('host'); app.net.forceCode = q.get('mphost').toUpperCase();
  const need = +(q.get('autostart') || 0);
  if (need) { const iv = setInterval(() => { if (app.state === 'select' && app.lobby && app.lobby.code && app.lobby.players.length >= need) { clearInterval(iv); app.startFromSelect(); } }, 500); }
}
if (q.get('mpjoin')) app.joinRoom(q.get('mpjoin'));
if (q.has('results')) { const m = app.match || app.demo; for (let i = 0; i < 60 * 60 * 8 && m.world.phase !== 'over'; i++) m.update(1 / 60); R.fx.clear(); app.match = m; app.showResults(m.world); }
// development: ?gallery draws every hero in a set of poses
if (q.has('gallery')) {
  const { drawHero } = await import('./render/puppet.js');
  app.match = null; app.demo = null; screens.clear();
  const g = document.createElement('canvas'); g.width = 2560; g.height = 1500; g.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99;background:#e9f2fb';
  document.body.append(g);
  const c = g.getContext('2d');
  const poses = [
    { face: 1.2 }, { face: 0 }, { face: -1.4 }, { face: 2.6, speed: 5 }, { face: 0.6, charging: true, charge: 1 }, { face: 0.4, windup: 0.8 }, { face: 0.5, throwAge: 2 }, { face: 1.3, frozen: true }, { face: 1.2, flash: 1, hitAge: 1 }, { face: 0.2, slide: true, speed: 9 }, { face: 1.4, reflect: true }, { face: 1.5, z: 1.4 },
  ];
  HERO_IDS.forEach((id, row) => poses.forEach((pose, col) => {
    const half = HERO_IDS.length / 2, cx = (row >= half ? 1290 : 10) + 50 + col * 105, cy = 190 + (row % half) * 245;
    const cam = { scale: 72, X: (x) => cx + x * 72, Y: (y, z = 0) => cy + y * 72 * 0.62 - z * 72 * 0.9 };
    drawHero(c, cam, { id: row + 1, team: row % 2, hero: HEROES[id] }, { x: 0, y: 0, z: pose.z || 0, face: pose.face, speed: pose.speed || 0, walk: 1.1, me: col === 0, flash: pose.flash || 0, hitAge: pose.hitAge ?? 99, throwAge: pose.throwAge ?? 99, frozen: !!pose.frozen, slide: !!pose.slide, charging: !!pose.charging, charge: pose.charge || 0, windup: pose.windup ?? -1, castBall: true, both: false, reflect: !!pose.reflect, invuln: false, haste: col === 3, slow: false, alpha: 1 }, 1.3);
  }));
}
window.__app = app; window.__heroes = HEROES;
void sfx;
requestAnimationFrame(loop);
