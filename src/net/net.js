// Multiplayer over WebRTC (PeerJS). One browser hosts: it runs the authoritative simulation
// and sends snapshots 20 times a second; the others send their inputs. Rooms are found by a
// short code, so the game works from a static page without its own server.

import { HEROES, GIFT_IDS } from '../sim/heroes.js';
import { MAP } from '../sim/map.js';
import { clamp, len } from '../sim/geom.js';
import { World, DT } from '../sim/world.js';
import { Match, botRoster, presentEvent, pickSky } from '../game.js';
import { Bot } from '../ai/bot.js';

const PROTO = 5;
// ?lag=80 delays every message by 80 ms in each direction, to test how the game feels far away
const LAG = +(new URLSearchParams(location.search).get('lag') || 0);
const late = (fn) => (LAG ? (m) => setTimeout(() => fn(m), LAG) : fn);
const PREFIX = 'packroll-v' + PROTO + '-';
const SNAP_EVERY = 3;
const PHASES = ['countdown', 'play', 'goal', 'over'];
const KINDS = ['snow', 'pellet', 'skipper', 'boulder', 'icicle', 'freeze', 'jingle', 'bomb', 'hook', 'drift', 'sap', 'curve', 'splash', 'cannon'];
const ZONES = ['wall', 'fire', 'drift', 'cannon'];
const ABS = ['basic', 'special', 'extra'];
const r2 = (v) => Math.round(v * 100) / 100;

let libPromise = null;
function loadLib() {
  if (window.Peer) return Promise.resolve();
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = 'vendor/peerjs.min.js';
      s.onload = () => resolve();
      s.onerror = () => { libPromise = null; reject(new Error('The network library could not be loaded.')); };
      document.head.append(s);
    });
  }
  return libPromise;
}

function randomCode() {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += A[(Math.random() * A.length) | 0];
  return s;
}

function friendly(err) {
  switch (err && err.type) {
    case 'peer-unavailable': return 'No game with that code was found. Check the code, and make sure the host still has the lobby open.';
    case 'network': case 'server-error': case 'socket-error': case 'socket-closed': return 'The matchmaking server could not be reached. Check your internet connection and try again.';
    case 'browser-incompatible': return 'This browser does not support WebRTC, which multiplayer needs.';
    case 'webrtc': return 'A direct connection could not be made (a firewall may be in the way).';
    default: return 'Connection problem: ' + (err && (err.type || err.message) || 'unknown');
  }
}

// A timer that keeps ticking when the tab is in the background (worker timers are not
// throttled like page timers), so a host who switches tabs does not freeze the match.
function makeMetronome(fn) {
  try {
    const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = fn;
    return () => { w.terminate(); URL.revokeObjectURL(url); };
  } catch { const id = setInterval(fn, 16); return () => clearInterval(id); }
}

export class Net {
  constructor(app) {
    this.app = app; this.role = null; this.peer = null; this.closed = false;
    this.players = [];        // host: [{id, name, team, hero, conn|null}]
    this.code = null; this.nextId = 1; this.match = null; this.evBuf = [];
    this.conn = null; this.client = null; this.myId = 0;
    this.stopMetro = null; this.lastTick = 0;
  }

  // ------------------------------------------------------------------ host

  hostLobby() {
    const s = this.app.settings;
    if (!this.players.length) this.players.push({ id: this.nextId++, name: s.name, team: s.team, hero: s.hero, conn: null });
    return this.lobbyFor(this.players[0].id);
  }

  lobbyFor(id) {
    const s = this.app.settings;
    return {
      mode: this.players[0].id === id ? 'host' : 'client', code: this.code, teamSize: s.teamSize, level: s.level, goals: s.goals,
      players: this.players.map((p) => ({ id: p.id, name: p.name, team: p.team, hero: p.hero, host: p.conn === null, me: p.id === id })),
    };
  }

  async host() {
    this.role = 'host';
    try { await loadLib(); } catch (e) { this.app.netError(e.message); return; }
    if (this.closed) return;
    this.openRoom(0);
  }

  openRoom(attempt) {
    const code = this.forceCode || randomCode();
    const peer = new window.Peer(PREFIX + code, { debug: 1 });
    this.peer = peer;
    peer.on('open', () => { this.code = code; this.pushLobby(); });
    peer.on('connection', (conn) => this.onConn(conn));
    peer.on('disconnected', () => { if (!this.closed && !peer.destroyed) { try { peer.reconnect(); } catch { /* ignore */ } } });
    peer.on('error', (err) => {
      if (this.closed) return;
      if (err.type === 'unavailable-id' && attempt < 4) { peer.destroy(); this.openRoom(attempt + 1); return; }
      if (err.type === 'peer-unavailable') return;
      if (!this.code) this.app.netError(friendly(err));
    });
  }

  onConn(conn) {
    conn.on('data', late((m) => { try { this.hostMsg(conn, m); } catch (e) { console.warn('bad message', e); } }));
    conn.on('close', () => this.dropConn(conn));
    conn.on('error', () => this.dropConn(conn));
  }

  hostMsg(conn, m) {
    if (!m || typeof m !== 'object') return;
    const s = this.app.settings;
    let pl = this.players.find((p) => p.conn === conn);
    if (m.t === 'hello') {
      if (pl) return;
      if (m.v !== PROTO) { conn.send({ t: 'bye', reason: 'The host runs a different version of the game. Reload the page on both sides.' }); return; }
      if (this.match) { conn.send({ t: 'bye', reason: 'That match has already started. Ask the host to invite you to the next one.' }); return; }
      if (this.players.length >= s.teamSize * 2) { conn.send({ t: 'bye', reason: 'That lobby is full.' }); return; }
      const n0 = this.players.filter((p) => p.team === 0).length, n1 = this.players.length - n0;
      const team = n0 <= n1 ? 0 : 1;
      pl = { id: this.nextId++, name: String(m.name || 'Player').slice(0, 14), team, hero: HEROES[m.hero] ? m.hero : 'pip', conn };
      this.players.push(pl);
      this.pushLobby();
    } else if (!pl) return;
    else if (m.t === 'pick') {
      if (HEROES[m.hero]) pl.hero = m.hero;
      if ((m.team === 0 || m.team === 1) && m.team !== pl.team && this.players.filter((p) => p.team === m.team).length < s.teamSize) pl.team = m.team;
      if (!this.match) this.pushLobby();
    } else if (m.t === 'em' && this.match) this.match.world.emote(pl.id, m.k);
    else if (m.t === 'in' && this.match && Array.isArray(m.i)) {
      const i = m.i, b = i[4] | 0;
      pl.ack = i[5] | 0;
      this.match.setRemoteInput(pl.id, { mx: clamp(+i[0] || 0, -1, 1), my: clamp(+i[1] || 0, -1, 1), ax: +i[2] || 0, ay: +i[3] || 0, basic: !!(b & 1), special: !!(b & 2), extra: !!(b & 4) });
    }
  }

  dropConn(conn) {
    const i = this.players.findIndex((p) => p.conn === conn);
    if (i < 0) return;
    const pl = this.players[i];
    this.players.splice(i, 1);
    if (this.match) {
      // a bot takes over for the rest of the match
      const p = this.match.world.byId.get(pl.id);
      this.match.remoteInputs.delete(pl.id);
      if (p) { p.bot = true; this.match.bots.push(new Bot(this.match.world, p, this.app.settings.level)); }
      if (this.app.hud) this.app.hud.feedLine(`<b class="t${pl.team}">${pl.name.replace(/[<&]/g, '')}</b> <span>left, a bot takes over</span>`);
    } else this.pushLobby();
  }

  // the host's own choice
  pick(hero, team) {
    if (this.role === 'client') { if (this.conn && this.conn.open) this.conn.send({ t: 'pick', hero, team }); return; }
    const me = this.players[0];
    if (!me) return;
    me.hero = hero;
    if (team !== me.team && this.players.filter((p) => p.team === team).length < this.app.settings.teamSize) me.team = team;
    this.app.settings.team = me.team;
    this.pushLobby();
  }

  pushLobby() {
    if (this.role !== 'host' || this.closed) return;
    for (const p of this.players) if (p.conn && p.conn.open) p.conn.send({ t: 'lobby', ...this.lobbyFor(p.id), you: p.id });
    this.app.netLobby(this.lobbyFor(this.players[0].id));
  }

  startMatch() {
    if (this.role !== 'host' || !this.code) return;
    const app = this.app, s = app.settings;
    // too many humans for the chosen size can happen when the size was changed: keep the first ones
    const picks = this.players.map((p, i) => ({ id: p.id, name: p.name, team: p.team, hero: p.hero, local: i === 0 }));
    const roster = botRoster(s.teamSize, s.level, picks);
    this.evBuf = [];
    const match = new Match({
      roster, renderer: app.renderer, hud: app.hud, input: app.input, goalsToWin: s.goals, sky: pickSky(s.sky),
      onEvents: (evs) => { for (const e of evs) if (e.e !== 'cast' && e.e !== 'warm') this.evBuf.push(e); },
      onEnd: (w) => { this.broadcast(this.snapshot(w, true)); this.broadcast({ t: 'end' }); app.showResults(w); },
    });
    match.onTick = (w) => { if (w.tick % SNAP_EVERY === 0) this.broadcast(this.snapshot(w, w.tick % 30 === 0)); };
    this.match = match;
    const start = { t: 'start', goals: s.goals, sky: match.sky, roster: roster.map((r) => ({ id: r.id, name: r.name, team: r.team, hero: r.hero, bot: !!r.bot })) };
    for (const p of this.players) if (p.conn && p.conn.open) p.conn.send({ ...start, you: p.id });
    app.beginMatch(match);
    // keep simulating while this tab is hidden
    this.lastTick = performance.now();
    if (!this.stopMetro) this.stopMetro = makeMetronome(() => {
      const now = performance.now();
      if (document.hidden && this.match && app.match === this.match) { this.match.update(Math.min(0.1, (now - this.lastTick) / 1000)); }
      this.lastTick = now;
    });
  }

  backToLobby() {
    this.match = null;
    this.app.match = null;
    this.pushLobby();
  }

  broadcast(msg) { for (const p of this.players) if (p.conn && p.conn.open) { try { p.conn.send(msg); } catch { /* dropped */ } } }

  snapshot(w, withStats) {
    const b = w.ball;
    const acks = new Map(this.players.map((p) => [p.id, p.ack]));
    const m = {
      t: 'snap', k: w.tick,
      g: [w.score[0], w.score[1], w.timeLeft, PHASES.indexOf(w.phase), w.phaseT, w.overtime ? 1 : 0, w.winner, w.lastGoalTeam ?? -1],
      b: [r2(b.x), r2(b.y), r2(b.vx), r2(b.vy), r2(b.r), b.frozenT, b.lockT, b.active ? 1 : 0, b.lastTeam],
      p: w.players.map((p) => [
        p.id, r2(p.x), r2(p.y), r2(p.z), r2(p.face), r2(p.vx), r2(p.vy), Math.round(p.hp * 10) / 10,
        (p.alive ? 1 : 0) | (p.charging ? 2 : 0) | (p.frozen ? 4 : 0) | (p.dash ? 8 : 0) | (p.reflectT > 0 ? 16 : 0) | (p.invulnT > 0 ? 32 : 0) | (p.hasteT > 0 ? 64 : 0) | (p.slowT > 0 ? 128 : 0) | (p.stealthT > 0 ? 256 : 0) | (p.shieldT > 0 ? 512 : 0) | (p.rootT > 0 ? 1024 : 0) | (p.pull ? 2048 : 0),
        p.respawnT, p.charge, p.cast ? [ABS.indexOf(p.cast.ab), p.cast.t, p.cast.T] : 0,
        p.cd.basic, p.cd.special, p.cd.extra, Math.min(99, w.tick - p.lastThrow), Math.min(99, w.tick - p.hitTick), p.stunT,
        p.leap ? [r2(p.leap.x1), r2(p.leap.y1)] : 0,
        p.gift ? [GIFT_IDS.indexOf(p.gift), p.giftT] : 0,
        p.stuck ? [r2(p.stuck.phi), r2(p.stuck.dx), r2(p.stuck.dy)] : 0,
        // what a guest needs to predict their own hero: last input seen, knockback, speed factors
        p.bot ? 0 : [acks.get(p.id) || 0, r2(p.kx), r2(p.ky), r2(p.slowMult), r2(p.hasteMult)],
      ]),
      q: w.projectiles.map((q) => [q.id, KINDS.indexOf(q.kind), q.owner, q.team, r2(q.x), r2(q.y), r2(q.z), r2(q.vx), r2(q.vy), r2(q.r), r2(q.c), r2(q.dist), q.lob ? [r2(q.lob.x1), r2(q.lob.y1), q.lob.t, q.lob.T] : 0]),
      z: w.zones.map((z) => [z.id, ZONES.indexOf(z.kind), r2(z.x), r2(z.y), r2(z.ang || 0), z.hw || 0, z.hh || 0, z.r || 0, z.team, z.life, z.maxLife, z.hp || 0, z.next || 0]),
      u: w.pickups.map((k) => k.t),
      i: [w.gift.i, w.gift.t],
      e: this.evBuf,
    };
    if (withStats) m.s = w.players.map((p) => [p.id, p.stats.k, p.stats.d, p.stats.a, Math.round(p.stats.dmg), Math.round(p.stats.heal), Math.round(p.stats.push), p.stats.goals]);
    this.evBuf = [];
    return m;
  }

  // ------------------------------------------------------------------ client

  async join(code) {
    this.role = 'client';
    const app = this.app, s = app.settings;
    try { await loadLib(); } catch (e) { app.netError(e.message); return; }
    if (this.closed) return;
    const peer = new window.Peer({ debug: 1 });
    this.peer = peer;
    let got = false;
    const timer = setTimeout(() => { if (!got && !this.closed) app.netError('The host did not answer. Check the room code.'); }, 15000);
    peer.on('open', () => {
      const conn = peer.connect(PREFIX + code.toUpperCase(), { reliable: true, serialization: 'json' });
      this.conn = conn;
      conn.on('open', () => conn.send({ t: 'hello', v: PROTO, name: s.name, hero: s.hero }));
      conn.on('data', late((m) => { if (this.closed) return; got = true; clearTimeout(timer); try { this.clientMsg(m); } catch (e) { console.warn('bad message', e); } }));
      conn.on('close', () => { clearTimeout(timer); if (!this.closed) app.netError('The connection to the host was lost.'); });
    });
    peer.on('error', (err) => {
      // losing the matchmaking server does not matter once the direct connection stands
      if (this.closed || (this.conn && this.conn.open)) return;
      clearTimeout(timer); app.netError(friendly(err));
    });
  }

  clientMsg(m) {
    const app = this.app;
    if (!m || typeof m !== 'object') return;
    switch (m.t) {
      case 'lobby': {
        this.myId = m.you;
        const me = m.players.find((p) => p.id === m.you);
        if (me) { app.settings.team = me.team; }
        this.client = null;
        if (app.state === 'play') { app.match = null; }
        app.netLobby({ mode: 'client', code: m.code, teamSize: m.teamSize, level: m.level, players: m.players.map((p) => ({ ...p, me: p.id === m.you })) });
        break;
      }
      case 'start':
        this.client = new NetClient(app, m, this);
        app.beginMatch(this.client);
        break;
      case 'snap': if (this.client) this.client.onSnap(m); break;
      case 'end': if (this.client) { this.client.ended = true; app.showResults(this.client.world); } break;
      case 'bye': app.netError(m.reason || 'The host closed the game.'); break;
    }
  }

  close() {
    this.closed = true;
    if (this.stopMetro) { this.stopMetro(); this.stopMetro = null; }
    if (this.role === 'host') this.broadcast({ t: 'bye', reason: 'The host closed the game.' });
    const peer = this.peer;
    this.peer = null;
    if (peer) setTimeout(() => { try { peer.destroy(); } catch { /* ignore */ } }, 150);
  }
}

// ---------------------------------------------------------------------- client-side match

// Rebuilds a world-like object from snapshots so renderer and HUD work unchanged.
class NetClient {
  constructor(app, start, net) {
    this.app = app; this.net = net; this.R = app.renderer; this.hud = app.hud; this.input = app.input;
    this.meId = start.you;
    const w = this.world = {
      tick: 0, players: [], byId: new Map(), projectiles: [], zones: [],
      pickups: MAP.pickups.map((p, i) => ({ id: i, x: p.x, y: p.y, t: 999 })),
      gift: { i: 0, x: MAP.gifts[0].x, y: MAP.gifts[0].y, t: 999 },
      ball: { x: 0, y: 0, vx: 0, vy: 0, r: 1.3, frozenT: 0, lockT: 0, active: true, lastTeam: -1 },
      score: [0, 0], goalsToWin: start.goals, timeLeft: 0, phase: 'countdown', phaseT: 180, overtime: false, winner: -1, lastGoalTeam: -1, events: [],
    };
    for (const r of start.roster) {
      const hero = HEROES[r.hero] || HEROES.pip;
      const sp = MAP.spawns[r.team][0];
      const p = {
        id: r.id, name: r.name, team: r.team, hero, bot: r.bot, x: sp.x, y: sp.y, z: 0, face: r.team ? Math.PI : 0, vx: 0, vy: 0,
        spawn: sp, hp: hero.hp, alive: true, respawnT: 0, charging: false, charge: 0, cast: null, cd: { basic: 0, special: 0, extra: 0 },
        lastThrow: -999, hitTick: -999, throwC: 0, frozen: false, stunT: 0, slowT: 0, hasteT: 0, invulnT: 0, reflectT: 0, stealthT: 0, shieldT: 0, rootT: 0, gift: null, giftT: 0, dash: null, leap: null,
        stats: { k: 0, d: 0, a: 0, dmg: 0, heal: 0, push: 0, goals: 0 }, fresh: true,
      };
      w.players.push(p); w.byId.set(p.id, p);
    }
    this.projs = new Map();
    this.snapAt = performance.now(); this.snapDt = SNAP_EVERY / 60; this.ended = false;
    // prediction of the local hero: a private copy that walks ahead of the host
    this.walker = Object.create(World.prototype, { zones: { get: () => w.zones }, ball: { get: () => w.ball } });
    this.acc = 0; this.n = 0; this.hist = []; this.btn = 0; this.ghost = null; this.off = { x: 0, y: 0 };
    this.input.me = w.byId.get(this.meId);
    this.R.reset(start.sky);
    this.hud.begin(w, this.meId);
  }

  onSnap(m) {
    const w = this.world, now = performance.now();
    const gap = clamp((now - this.snapAt) / 1000, 0.02, 0.15);
    this.snapDt += (gap - this.snapDt) * 0.2;
    this.snapAt = now;
    w.tick = m.k;
    const g = m.g;
    w.score[0] = g[0]; w.score[1] = g[1]; w.timeLeft = g[2]; w.phase = PHASES[g[3]] || 'play'; w.phaseT = g[4]; w.overtime = !!g[5]; w.winner = g[6]; w.lastGoalTeam = g[7];
    const from = (o, x, y) => { if (o._rx === undefined || o.fresh) { o._px = undefined; o.fresh = false; } else { o._px = o._rx; o._py = o._ry; } o.x = x; o.y = y; };
    const b = w.ball, bs = m.b;
    if (!b.active && bs[7]) b.fresh = true;
    from(b, bs[0], bs[1]); b.vx = bs[2]; b.vy = bs[3]; b.r = bs[4]; b.frozenT = bs[5]; b.lockT = bs[6]; b.active = !!bs[7]; b.lastTeam = bs[8];
    for (const a of m.p) {
      const p = w.byId.get(a[0]);
      if (!p) continue;
      const f = a[8], wasAlive = p.alive;
      p.alive = !!(f & 1);
      if (p.alive && !wasAlive) p.fresh = true;
      from(p, a[1], a[2]);
      p.z = a[3]; p.face = a[4]; p.vx = a[5]; p.vy = a[6]; p.hp = a[7];
      p.charging = !!(f & 2); p.frozen = !!(f & 4); p.dash = f & 8 ? { dx: Math.cos(p.face), dy: Math.sin(p.face) } : null;
      p.reflectT = f & 16 ? 1 : 0; p.invulnT = f & 32 ? 1 : 0; p.hasteT = f & 64 ? 1 : 0; p.slowT = f & 128 ? 1 : 0;
      p.stealthT = f & 256 ? 1 : 0; p.shieldT = f & 512 ? 1 : 0; p.rootT = f & 1024 ? 1 : 0;
      p.respawnT = a[9]; p.charge = a[10];
      const c = a[11];
      p.cast = c ? { ab: ABS[c[0]], id: c[0] === 0 ? 'snow' : p.hero[ABS[c[0]]].id, t: c[1], T: c[2] } : null;
      if (p.cast) p.cast.move = (c[0] === 0 ? null : p.hero[ABS[c[0]]].moveMult) ?? 0.6;
      p.cd.basic = a[12]; p.cd.special = a[13]; p.cd.extra = a[14];
      p.lastThrow = m.k - a[15]; p.hitTick = m.k - a[16]; p.stunT = a[17];
      p.stuck = a[20] ? { phi: a[20][0], dx: a[20][1], dy: a[20][2] } : null;
      p.gift = a[19] ? GIFT_IDS[a[19][0]] : null; p.giftT = a[19] ? a[19][1] : 0;
      p.leap = a[18] ? { x1: a[18][0], y1: a[18][1] } : null;
      if (a[21] && p.id === this.meId) this.reconcile(p, a[21], !!(f & 2048) || !!p.stuck);
    }
    const seen = new Set();
    for (const a of m.q) {
      let q = this.projs.get(a[0]);
      if (!q) { q = { id: a[0], kind: KINDS[a[1]] || 'snow', owner: a[2], team: a[3], fresh: true }; this.projs.set(q.id, q); }
      seen.add(q.id);
      q.team = a[3]; q.owner = a[2];
      from(q, a[4], a[5]); q.z = a[6]; q.vx = a[7]; q.vy = a[8]; q.r = a[9]; q.c = a[10]; q.dist = a[11];
      q.lob = a[12] ? { x1: a[12][0], y1: a[12][1], t: a[12][2], T: a[12][3] } : null;
    }
    for (const id of this.projs.keys()) if (!seen.has(id)) this.projs.delete(id);
    w.projectiles = [...this.projs.values()];
    w.zones = m.z.map((a) => ({ id: a[0], kind: ZONES[a[1]] || 'wall', x: a[2], y: a[3], ang: a[4], hw: a[5], hh: a[6], r: a[7], team: a[8], life: a[9], maxLife: a[10], hp: a[11], next: a[12], rate: 42 }));
    w.gift.i = m.i[0]; w.gift.t = m.i[1]; w.gift.x = MAP.gifts[m.i[0]].x; w.gift.y = MAP.gifts[m.i[0]].y;
    m.u.forEach((t, i) => { if (w.pickups[i]) w.pickups[i].t = t; });
    if (m.s) for (const a of m.s) { const p = w.byId.get(a[0]); if (p) { const s = p.stats; s.k = a[1]; s.d = a[2]; s.a = a[3]; s.dmg = a[4]; s.heal = a[5]; s.push = a[6]; s.goals = a[7]; } }
    if (m.e) for (const e of m.e) presentEvent(e, w, this.R, this.hud, this.meId, false);
  }

  emote(k) { const c = this.net.conn; if (c && c.open) c.send({ t: 'em', k }); }

  // The host's word on where we are, plus every input it has not seen yet.
  reconcile(p, s, pulled) {
    while (this.hist.length && this.hist[0].n <= s[0]) this.hist.shift();
    p.slowMult = s[3]; p.hasteMult = s[4];
    const free = p.alive && !p.dash && !p.leap && !p.frozen && p.stunT <= 0 && !pulled && this.world.phase !== 'countdown' && this.world.phase !== 'over';
    const old = p._pred ? { x: p._pred.x, y: p._pred.y } : p._rx !== undefined ? { x: p._rx, y: p._ry } : null;
    if (!free) { this.ghost = null; p._pred = null; this.off.x = this.off.y = 0; return; }
    const g = this.ghost = { ...p, kx: s[1], ky: s[2], _pred: null };
    for (const h of this.hist) this.walker.walk(g, h.mx, h.my, false);
    this.off.x = old ? old.x - g.x : 0; this.off.y = old ? old.y - g.y : 0;
    if (len(this.off.x, this.off.y) > 3) this.off.x = this.off.y = 0; // too far off: jump
    p._pred = { x: g.x + this.off.x, y: g.y + this.off.y };
  }

  tick() {
    const i = this.input.sample(), me = this.world.byId.get(this.meId);
    this.n++;
    this.btn |= (i.basic ? 1 : 0) | (i.special ? 2 : 0) | (i.extra ? 4 : 0);
    this.hist.push({ n: this.n, mx: i.mx, my: i.my });
    if (this.hist.length > 90) this.hist.shift();
    if (this.ghost) {
      const g = this.ghost;
      g.charging = me.charging; g.cast = me.cast;
      this.walker.walk(g, i.mx, i.my, false);
      const k = Math.exp(-10 * DT);
      this.off.x *= k; this.off.y *= k;
      me._pred = { x: g.x + this.off.x, y: g.y + this.off.y };
      me.vx = g.vx; me.vy = g.vy;
    }
    if (me.alive && me.stunT <= 0) me.face = Math.atan2(i.ay - (me._pred ? me._pred.y : me.y), i.ax - (me._pred ? me._pred.x : me.x));
    if (this.n % 2 === 0) {
      const conn = this.net.conn;
      if (conn && conn.open) conn.send({ t: 'in', i: [r2(i.mx), r2(i.my), r2(i.ax), r2(i.ay), this.btn, this.n] });
      this.btn = 0;
    }
  }

  frame(dt) {
    const now = performance.now();
    const alpha = Math.min(1.2, (now - this.snapAt) / 1000 / this.snapDt);
    const mouse = this.input.aim(this.R.cam);
    this.acc = Math.min(0.1, this.acc + dt);
    while (this.acc >= DT) { this.acc -= DT; if (!this.ended) this.tick(); }
    this.R.draw(this.world, this.meId, alpha, dt, mouse);
    this.hud.update(this.world, this.meId, dt);
  }
}
