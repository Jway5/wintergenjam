// In-match HUD: score, clock, rosters, kill feed, announcer, ability bar, minimap, scoreboard.

import { TEAM_CSS as TEAM } from '../r3/mat.js';
import { FLOOR } from '../r3/ground.js';
import { MAP, HALF_W, HALF_H, GOAL_DEPTH } from '../sim/map.js';
import { BASIC, GIFTS } from '../sim/heroes.js';
import { iconCanvas, portrait } from './icons.js';
import { sfx, setIntensity } from '../audio.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = '';
    this.top = el('div', 'hud-top');
    this.rosters = [el('div', 'roster t0'), el('div', 'roster t1')];
    this.scorebox = el('div', 'scorebox', `
      <div class="side t0"><span class="tname">${TEAM[0].name}</span><span class="pips"></span><b class="num">0</b></div>
      <div class="clock"><span class="time">6:00</span><span class="sub"></span></div>
      <div class="side t1"><b class="num">0</b><span class="pips"></span><span class="tname">${TEAM[1].name}</span></div>`);
    // where the big snowball is between the two forts
    this.lane = el('div', 'lane', '<i class="a"></i><i class="b"></i><span></span>');
    this.mid = el('div', 'mid'); this.mid.append(this.scorebox, this.lane);
    this.top.append(this.rosters[0], this.mid, this.rosters[1]);
    this.feed = el('div', 'feed');
    this.ann = el('div', 'announce', '<div class="big"></div><div class="small"></div>');
    this.bottom = el('div', 'hud-bottom');
    this.mini = el('canvas', 'minimap'); this.mini.width = 300; this.mini.height = 170;
    this.hint = el('div', 'hint hidden');
    this.respawn = el('div', 'respawn hidden');
    this.board = el('div', 'scoreboard hidden');
    this.arrow = el('div', 'ballarrow hidden', '<span></span>');
    this.buff = el('div', 'buff hidden'); this.buffKind = null;
    this.alert = el('div', 'alert hidden', '');
    this.keys = el('div', 'keys', '<b>1–4</b> emotes &nbsp; <b>Tab</b> scores &nbsp; <b>Esc</b> menu &nbsp; <b>M</b> music &nbsp; <b>F3</b> hitboxes &nbsp; <b>Wheel</b> zoom');
    this.stack = el('div', 'stack'); this.stack.append(this.hint, this.buff, this.bottom);
    root.append(this.top, this.feed, this.ann, this.stack, this.alert, this.mini, this.respawn, this.board, this.arrow, this.keys);
    this.annQ = []; this.annT = 0;
    this.slots = [];
    this.lastSec = -1;
    this.boardOpen = false;
    this.hintT = 0;
  }

  begin(world, meId) {
    this.world = world;
    const me = world.byId.get(meId);
    // rosters
    this.portraits = new Map();
    for (const t of [0, 1]) {
      this.rosters[t].innerHTML = '';
      for (const p of world.players.filter((q) => q.team === t)) {
        const d = el('div', 'rp' + (p.id === meId ? ' me' : ''));
        const pc = portrait(p.hero.id, p.team, 48, { zoom: 1.95, base: 0.97 });
        d.append(pc, el('i', 'hp'), el('b', 'dead'));
        d.title = `${p.name} — ${p.hero.name}`;
        this.rosters[t].append(d);
        this.portraits.set(p.id, d);
      }
    }
    // ability bar
    this.bottom.innerHTML = '';
    this.slots = [];
    if (me) {
      const h = me.hero;
      const bar = el('div', 'mebar');
      const who = el('div', 'who');
      who.append(portrait(h.id, me.team, 72, { zoom: 1.95, base: 0.96 }));
      const hpw = el('div', 'hpwrap', `<div class="hname">${esc(h.name)} <span>${esc(h.title)}</span></div><div class="hpbar"><div class="fill"></div><div class="txt"></div></div>`);
      who.append(hpw);
      const abs = el('div', 'abilities');
      const defs = [['basic', BASIC, 'LMB', 'hold to pack'], ['special', h.special, 'RMB', ''], ['extra', h.extra, 'SPACE', '']];
      for (const [key, def, label] of defs) {
        const s = el('div', 'slot');
        s.append(iconCanvas(def.id, 52), el('div', 'cd'), el('div', 'cdnum'), el('div', 'key', label), el('div', 'aname', esc(def.name)));
        s.title = def.desc;
        abs.append(s);
        this.slots.push({ key, def, root: s, cd: s.children[1], num: s.children[2], ready: true });
      }
      bar.append(who, abs);
      this.bottom.append(bar);
      this.hpFill = hpw.querySelector('.fill'); this.hpTxt = hpw.querySelector('.txt');
      const dir = me.team === 0 ? 'right' : 'left';
      this.hint.innerHTML = `Roll the <b>big snowball</b> into the <b class="t${1 - me.team}">${TEAM[1 - me.team].name}</b> fort on the <b>${dir}</b> ${dir === 'right' ? '→' : '←'}<br><span>Snowballs push it. Hold the mouse button to pack a bigger one.</span>`;
      this.hintT = 11;
      this.tip = null; this.tipQueue = this.buildTips(me);
      this.hint.classList.remove('hidden');
    } else { this.hint.classList.add('hidden'); this.tipQueue = []; }
    this.buff.classList.add('hidden'); this.buffKind = null; this.alert.classList.add('hidden'); this.alertTxt = '';
    this.feed.innerHTML = '';
    this.annQ.length = 0; this.annT = 0; this.ann.classList.remove('show');
    this.respawn.classList.add('hidden');
    this.setScore(world);
    this.lastSec = -1;
    this.root.classList.remove('hidden');
    this.announce('Get ready', TEAM[me ? me.team : 0].name + ' vs ' + TEAM[me ? 1 - me.team : 1].name, 2.6);
  }

  hide() { this.root.classList.add('hidden'); }

  // Short tips for the first matches. Each one waits for its moment and is ticked off for
  // good once the player has done it.
  buildTips(me) {
    const done = (this.app && this.app.settings.tips) || {};
    const h = me.hero;
    const all = [
      { id: 'pack', text: 'Hold <kbd>LMB</kbd> until the ring turns gold: a <b>packed snowball</b> hits harder and pushes more.', when: () => true, did: (p) => p.throwC >= 0.95 || p.charge >= BASIC.chargeMax },
      { id: 'sp_' + h.id, text: `<kbd>RMB</kbd> throws your special, <b>${esc(h.special.name)}</b>. ${esc(h.special.desc)}`, when: (p) => p.cd.special === 0, did: (p) => p.cd.special > 0 },
      { id: 'ex_' + h.id, text: `<kbd>SPACE</kbd> is <b>${esc(h.extra.name)}</b>. ${esc(h.extra.desc)}`, when: (p) => p.cd.extra === 0, did: (p) => p.cd.extra > 0 },
      { id: 'gift', text: 'A <b>present</b> has landed on the centre line. Walk over it for a power-up.', when: (p, w) => w.gift && w.gift.t <= 0, did: (p) => !!p.gift, until: (w) => w.gift.t > 0 },
      { id: 'cocoa', text: 'You are getting cold. Grab a mug of <b>hot cocoa</b> (red dots on the map).', when: (p) => p.hp < p.hero.hp * 0.45, did: (p) => p.hp > p.hero.hp * 0.7 },
    ];
    return all.filter((t) => !done[t.id]);
  }

  updateTips(w, me, dt) {
    if (this.hintT > 0 || !this.tipQueue) return;
    if (this.tip) {
      const t = this.tip;
      this.tipT -= dt;
      const did = me.alive && t.did(me, w);
      if (did || this.tipT <= 0 || (t.until && t.until(w))) {
        if (did && this.app) { this.app.settings.tips[t.id] = 1; this.app.save(); }
        this.tipQueue = this.tipQueue.filter((x) => x !== t);
        this.tip = null; this.tipPause = did ? 2 : 5; this.hint.classList.add('hidden');
      }
      return;
    }
    if ((this.tipPause = (this.tipPause || 0) - dt) > 0 || !me.alive || w.phase !== 'play') return;
    const t = this.tipQueue.find((x) => x.when(me, w));
    if (!t) return;
    if (t.did(me, w)) { this.tipQueue = this.tipQueue.filter((x) => x !== t); return; }
    this.tip = t; this.tipT = 13;
    this.hint.innerHTML = '<div class="tip">' + t.text + '</div>';
    this.hint.classList.remove('hidden');
  }

  setScore(world) {
    for (const t of [0, 1]) {
      const side = this.scorebox.querySelector('.side.t' + t);
      side.querySelector('.num').textContent = world.score[t];
      let pips = '';
      for (let i = 0; i < world.goalsToWin; i++) pips += `<i class="${i < world.score[t] ? 'on' : ''}"></i>`;
      side.querySelector('.pips').innerHTML = pips;
    }
  }

  announce(big, small = '', dur = 2, cls = '') { this.annQ.push({ big, small, dur, cls }); }

  feedLine(html) {
    const d = el('div', 'fl', html);
    this.feed.prepend(d);
    while (this.feed.children.length > 5) this.feed.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 5200);
    setTimeout(() => d.remove(), 5800);
  }

  nameTag(p) { return p ? `<b class="t${p.team}">${esc(p.name)}</b>` : '<b>the snowball</b>'; }

  event(e, w, meId) {
    switch (e.e) {
      case 'go': this.announce('GO!', '', 0.9, 'go'); break;
      case 'kill': {
        const v = w.byId.get(e.id), k = w.byId.get(e.by);
        const how = e.k === 'crush' ? 'flattened' : 'knocked out';
        this.feedLine(k ? `${this.nameTag(k)} <span>${how}</span> ${this.nameTag(v)}` : `${this.nameTag(v)} <span>was ${how} by the big snowball</span>`);
        if (e.id === meId) this.announce('Knocked out!', k ? `by ${k.name}` : 'by the big snowball', 1.8, 'bad');
        else if (e.by === meId) {
          const names = ['', 'Knockout!', 'Double knockout!', 'Triple knockout!', 'Avalanche!', 'UNSTOPPABLE!'];
          this.announce(names[Math.min(5, e.multi || 1)], v ? v.name : '', 1.3, 'good');
        }
        break;
      }
      case 'goal': {
        const s = w.byId.get(e.by);
        this.setScore(w);
        const me = w.byId.get(meId);
        const mine = me ? me.team === e.team : true;
        this.announce('GOAL!', `${TEAM[e.team].name} scores${s ? ' — ' + s.name : ''}`, 2.6, 'goal t' + e.team + (mine ? '' : ' against'));
        this.feedLine(`<b class="t${e.team}">${TEAM[e.team].name}</b> <span>scored${s ? ' (' + esc(s.name) + ')' : ''}</span>`);
        break;
      }
      case 'rolled': {
        const v = w.byId.get(e.id);
        this.feedLine(`${this.nameTag(v)} <span>was rolled up by the big snowball</span>`);
        if (e.id === meId) this.announce('Rolled up!', 'Hold on tight…', 1.2, 'bad');
        break;
      }
      case 'gift': {
        const p = w.byId.get(e.id), def = GIFTS[e.kind];
        if (e.id === meId) this.announce(def.name + '!', def.desc, 1.8, 'good');
        this.feedLine(`${this.nameTag(p)} <span>opened</span> <b class="gold">${def.name}</b>`);
        break;
      }
      case 'overtime': this.announce('OVERTIME', 'Next goal wins. After two minutes: whoever has the ball in the other half.', 4, 'go'); break;
      case 'ballstuck': this.announce('Ball reset', 'It was stuck.', 1.6); break;
      case 'ballspawn': if (w.tick > 300) this.announce('', 'The big snowball is back in the middle', 1.6); break;
      case 'over': {
        const me = w.byId.get(meId);
        const won = me ? me.team === e.team : true;
        this.announce(me ? (won ? 'VICTORY' : 'DEFEAT') : TEAM[e.team].name + ' wins', `${w.score[0]} : ${w.score[1]}${w.score[0] === w.score[1] ? ' — the ball decides' : ''}`, 4, won ? 'good' : 'bad');
        break;
      }
    }
  }

  update(w, meId, dt) {
    const me = w.byId.get(meId);
    // clock
    const secs = Math.max(0, Math.ceil(w.timeLeft / 60));
    if (secs !== this.lastSec || w.overtime !== this.wasOT) {
      this.lastSec = secs; this.wasOT = w.overtime;
      const t = this.scorebox.querySelector('.time');
      t.textContent = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      t.classList.toggle('low', w.overtime || secs <= 30);
      this.scorebox.querySelector('.sub').textContent = w.overtime ? 'overtime' : `first to ${w.goalsToWin}`;
      if (secs <= 10 && secs > 0 && w.phase === 'play') sfx.tick();
    }
    if (w.phase === 'countdown') {
      const n = Math.ceil(w.phaseT / 60);
      if (n !== this.cdN) { this.cdN = n; if (n <= 3 && n > 0) { this.annQ.length = 0; this.annT = 0; this.announce(String(n), '', 0.8, 'count'); sfx.tick(); } }
    } else this.cdN = -1;

    // announcer queue
    if (this.annT > 0) { this.annT -= dt; if (this.annT <= 0) this.ann.classList.remove('show'); }
    else if (this.annQ.length) {
      const a = this.annQ.shift();
      this.ann.className = 'announce show ' + a.cls;
      this.ann.children[0].textContent = a.big; this.ann.children[1].textContent = a.small;
      // restart the pop animation
      this.ann.children[0].style.animation = 'none'; void this.ann.children[0].offsetWidth; this.ann.children[0].style.animation = '';
      this.annT = a.dur;
    }

    // rosters
    for (const p of w.players) {
      const d = this.portraits.get(p.id);
      if (!d) continue;
      d.classList.toggle('down', !p.alive);
      d.children[1].style.width = Math.max(0, p.hp / p.hero.hp * 100) + '%';
      d.children[2].textContent = p.alive ? '' : Math.ceil(p.respawnT / 60);
    }

    if (me) {
      const f = Math.max(0, me.hp / me.hero.hp);
      this.hpFill.style.width = f * 100 + '%';
      this.hpFill.classList.toggle('low', f < 0.3);
      this.hpTxt.textContent = `${Math.ceil(me.hp)} / ${me.hero.hp}`;
      for (const s of this.slots) {
        const cd = me.cd[s.key], total = s.def.cd;
        const ready = cd <= 0 && me.alive;
        if (s.key !== 'basic') {
          s.cd.style.height = (cd > 0 ? cd / total * 100 : 0) + '%';
          s.num.textContent = cd > 0 ? (cd > 60 ? Math.ceil(cd / 60) : (cd / 60).toFixed(1)) : '';
          if (ready && !s.ready && me.alive) { s.root.classList.remove('flash'); void s.root.offsetWidth; s.root.classList.add('flash'); sfx.ready(); }
        } else {
          const c = me.charging ? Math.min(1, me.charge / BASIC.chargeMax) : 0;
          s.cd.style.height = '0%';
          s.root.style.setProperty('--charge', c);
          s.root.classList.toggle('charging', me.charging);
          s.root.classList.toggle('full', c >= 1);
        }
        s.ready = ready;
        s.root.classList.toggle('off', !me.alive || me.stunT > 0);
      }
      if (!me.alive) { this.respawn.classList.remove('hidden'); this.respawn.innerHTML = `You are a snowman. Back in <b>${Math.ceil(me.respawnT / 60)}</b>`; }
      else this.respawn.classList.add('hidden');
      if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) this.hint.classList.add('hidden'); }
    }
    // arrow at the screen edge when the big snowball is out of view
    const cam = this.cam, b = w.ball;
    let show = false;
    if (cam && b.active && me) {
      const k = cam.w / window.innerWidth, pt = cam.toScreen(b._rx ?? b.x, b._ry ?? b.y, b.r, this.pt || (this.pt = {}));
      const sx = pt.x / k, sy = pt.y / k, W = window.innerWidth, H = window.innerHeight;
      if (sx < -10 || sx > W + 10 || sy < -10 || sy > H + 10) {
        show = true;
        const m = 54, ang = Math.atan2(sy - H / 2, sx - W / 2);
        const px = Math.max(m, Math.min(W - m, sx)), py = Math.max(m + 40, Math.min(H - m - 90, sy));
        this.arrow.style.transform = `translate(${px}px, ${py}px) translate(-50%, -50%)`;
        this.arrow.firstChild.style.transform = `rotate(${ang}rad)`;
        this.arrow.className = 'ballarrow' + (b.lastTeam >= 0 ? ' t' + b.lastTeam : '');
      }
    }
    if (!show) this.arrow.className = 'ballarrow hidden';
    // lane tracker, defence warning, music tension
    if (b.active) this.lane.lastChild.style.left = Math.max(0, Math.min(100, (b.x + HALF_W) / (2 * HALF_W) * 100)) + '%';
    this.lane.classList.toggle('off', !b.active);
    this.lane.lastChild.className = b.lastTeam >= 0 ? 't' + b.lastTeam : '';
    const near = b.active && w.phase === 'play' ? Math.abs(b.x) / HALF_W : 0;
    if (w.phase === 'play') setIntensity(near > 0.55 || w.overtime || w.timeLeft < 1800 ? 1 : 0);
    if (me) {
      const own = me.team === 0 ? -1 : 1;
      const danger = near > 0.6 && b.x * own > 0, chance = near > 0.6 && b.x * own < 0;
      const txt = danger ? 'Defend the fort!' : chance ? 'Push it in!' : '';
      if (txt !== this.alertTxt) { this.alertTxt = txt; this.alert.textContent = txt; this.alert.className = 'alert ' + (danger ? 'bad' : chance ? 'good' : 'hidden'); if (danger) sfx.warn(); }
      if (me.gift !== this.buffKind) {
        this.buffKind = me.gift;
        this.buff.classList.toggle('hidden', !me.gift);
        if (me.gift) { this.buff.innerHTML = ''; this.buff.append(iconCanvas(me.gift, 40), el('div', '', `<b>${GIFTS[me.gift].name}</b><i><u></u></i>`)); }
      }
      if (me.gift) this.buff.querySelector('u').style.width = me.giftT / GIFTS[me.gift].time * 100 + '%';
      this.updateTips(w, me, dt);
    }
    this.drawMini(w, me);
    if (this.boardOpen) this.fillBoard(w, meId);
  }

  drawMini(w, me) {
    const c = this.mini.getContext('2d'), W = this.mini.width, H = this.mini.height;
    const sx = W / ((HALF_W + GOAL_DEPTH + 1) * 2), sy = H / ((HALF_H + 1) * 2);
    const X = (x) => W / 2 + x * sx, Y = (y) => H / 2 + y * sy;
    c.clearRect(0, 0, W, H);
    c.beginPath(); FLOOR.forEach(([x, y], i) => (i ? c.lineTo(X(x), Y(y)) : c.moveTo(X(x), Y(y)))); c.closePath();
    c.fillStyle = 'rgba(232,242,252,0.92)'; c.fill(); c.strokeStyle = 'rgba(16,28,56,0.9)'; c.lineWidth = 2; c.stroke();
    for (const t of [0, 1]) { c.fillStyle = TEAM[t].main; const s = t === 0 ? -1 : 1; c.globalAlpha = 0.55; c.fillRect(Math.min(X(s * HALF_W), X(s * (HALF_W + GOAL_DEPTH))), Y(-4.6), GOAL_DEPTH * sx, 9.2 * sy); c.globalAlpha = 1; }
    c.fillStyle = 'rgba(134,194,230,0.9)'; c.beginPath(); c.ellipse(X(0), Y(0), MAP.pond.rx * sx, MAP.pond.ry * sy, 0, 0, 7); c.fill();
    c.fillStyle = 'rgba(90,110,140,0.7)';
    for (const o of MAP.circles) if (o.kind === 'rock') { c.beginPath(); c.arc(X(o.x), Y(o.y), o.r * sx, 0, 7); c.fill(); }
    for (const k of w.pickups) if (k.t <= 0) { c.fillStyle = '#ff5a4d'; c.fillRect(X(k.x) - 3, Y(k.y) - 3, 6, 6); }
    const g = w.gift;
    if (g) { const s = g.t <= 0 ? 6 + Math.sin(performance.now() / 160) * 1.5 : 3.5; c.globalAlpha = g.t <= 0 ? 1 : 0.4; c.fillStyle = '#e8364f'; c.fillRect(X(g.x) - s, Y(g.y) - s, s * 2, s * 2); c.fillStyle = '#ffd95e'; c.fillRect(X(g.x) - s * 0.25, Y(g.y) - s, s * 0.5, s * 2); c.globalAlpha = 1; }
    const b = w.ball;
    if (b.active) { c.fillStyle = '#ffffff'; c.strokeStyle = '#101c38'; c.lineWidth = 2; c.beginPath(); c.arc(X(b.x), Y(b.y), Math.max(5, b.r * sx * 1.3), 0, 7); c.fill(); c.stroke(); }
    for (const p of w.players) {
      if (!p.alive || (p.stealthT > 0 && me && p.team !== me.team)) continue;
      c.fillStyle = TEAM[p.team].main; c.strokeStyle = me && p.id === me.id ? '#ffffff' : '#101c38'; c.lineWidth = me && p.id === me.id ? 2.5 : 1.5;
      c.beginPath(); c.arc(X(p.x), Y(p.y), me && p.id === me.id ? 5.5 : 4.2, 0, 7); c.fill(); c.stroke();
    }
  }

  toggleBoard(on) { this.boardOpen = on; this.board.classList.toggle('hidden', !on); if (on && this.world) this.fillBoard(this.world, this.meIdCache); }

  fillBoard(w, meId) { this.meIdCache = meId; this.board.innerHTML = boardHtml(w, meId); }
}

// Score table used by the Tab overlay and the results screen.
export function boardHtml(w, meId) {
  let html = '';
  for (const t of [0, 1]) {
    const ps = w.players.filter((p) => p.team === t).sort((a, b) => score(b) - score(a));
    html += `<table class="sb t${t}"><thead><tr><th class="l">${TEAM[t].name} <em>${w.score[t]}</em></th><th>K</th><th>D</th><th>A</th><th>Damage</th><th>Healing</th><th>Push</th><th>Goals</th></tr></thead><tbody>`;
    for (const p of ps) {
      const s = p.stats;
      html += `<tr class="${p.id === meId ? 'me' : ''}"><td class="l"><span class="hn">${esc(p.hero.name)}</span> ${esc(p.name)}${p.bot ? ' <i>bot</i>' : ''}</td><td>${s.k}</td><td>${s.d}</td><td>${s.a}</td><td>${Math.round(s.dmg)}</td><td>${Math.round(s.heal)}</td><td>${Math.round(s.push)}</td><td>${s.goals}</td></tr>`;
    }
    html += '</tbody></table>';
  }
  return html;
}

export function score(p) { const s = p.stats; return s.k * 3 + s.a * 1.5 + s.dmg / 60 + s.heal / 60 + s.push / 25 + s.goals * 6 - s.d; }
