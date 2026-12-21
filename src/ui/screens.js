// Menu, hero select / lobby, help, pause and results screens (plain DOM).

import { HEROES, HERO_IDS, BASIC } from '../sim/heroes.js';
import { TEAM_CSS as TEAM } from '../r3/mat.js';
import { DIFFICULTY } from '../ai/bot.js';
import { iconCanvas, portrait } from './icons.js';
import { boardHtml, score } from './hud.js';
import { sfx, setVolume, setMusic, settings as audioSettings } from '../audio.js';

const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class Screens {
  constructor(root, app) {
    this.root = root; this.app = app;
    this.anim = [];   // canvases with .draw(time) that should animate
    this.current = null;
  }

  clear() { this.root.innerHTML = ''; this.anim.length = 0; this.current = null; this.root.className = ''; }

  tick(time) { for (const a of this.anim) a(time); }

  btn(label, cls, fn) {
    const b = el('button', 'btn ' + (cls || ''), label);
    b.addEventListener('click', () => { sfx.ui(); fn(); });
    b.addEventListener('mouseenter', () => sfx.hover());
    return b;
  }

  // ------------------------------------------------------------------ main menu

  menu() {
    this.clear(); this.current = 'menu'; this.root.className = 'on';
    const app = this.app, s = app.settings;
    const wrap = el('div', 'menu');
    wrap.append(el('div', 'logo', '<span class="l1">PACK</span><span class="amp">&amp;</span><span class="l2">ROLL</span>'));
    wrap.append(el('div', 'tag', 'Five against five. One giant snowball. Roll it into their fort.'));
    const col = el('div', 'menucol');
    col.append(this.btn('Play against bots', 'primary big', () => app.openSelect('solo')));
    const row = el('div', 'row');
    row.append(this.btn('Host a game', '', () => app.openSelect('host')), this.btn('Join a game', '', () => this.join()));
    col.append(row);
    col.append(this.btn('How to play', 'ghost', () => this.help(() => this.menu())));
    wrap.append(col);

    const opts = el('div', 'opts');
    opts.append(this.choice('Team size', [[1, '1v1'], [2, '2v2'], [3, '3v3'], [5, '5v5']], s.teamSize, (v) => { s.teamSize = v; app.save(); }));
    opts.append(this.choice('Bots', DIFFICULTY.map((d, i) => [i, d.name]), s.level, (v) => { s.level = v; app.save(); }));
    opts.append(this.choice('Match', [[2, 'Short'], [3, 'Normal'], [5, 'Long']], s.goals, (v) => { s.goals = v; app.save(); }));
    const name = el('label', 'field', '<span>Your name</span>');
    const inp = el('input'); inp.maxLength = 14; inp.value = s.name; inp.spellcheck = false;
    inp.addEventListener('input', () => { s.name = inp.value.trim().slice(0, 14) || 'Player'; app.save(); });
    name.append(inp);
    opts.append(this.choice('Sky', [['any', 'Surprise me'], ['day', 'Day'], ['dusk', 'Sunset'], ['night', 'Night']], s.sky, (v) => { s.sky = v; app.save(); app.previewSky(); }));
    opts.append(name);
    opts.append(this.choice('Graphics', [['auto', 'Auto'], ['high', 'High'], ['low', 'Low']], s.gfx || 'auto', (v) => { s.gfx = v; app.save(); app.renderer.setGraphics(v); }));
    opts.append(this.slider('Sound', audioSettings.volume, (v) => { setVolume(v); s.volume = v; app.save(); }));
    opts.append(this.slider('Music', audioSettings.music, (v) => { setMusic(v); s.music = v; app.save(); }));
    wrap.append(opts);
    wrap.append(el('div', 'foot', 'Made for Winter GenJam 2026 · theme: snowball · every commit recorded with pylon<br>Music: Tarush Singhal, 3xBlast, G_P, MintoDog, ChristmasSongs, GloriaTheAnimator (CC0 via OpenGameArt)'));
    this.root.append(wrap);
  }

  choice(label, options, value, on) {
    const f = el('div', 'field', `<span>${label}</span>`);
    const g = el('div', 'seg');
    for (const [v, text] of options) {
      const b = el('button', v === value ? 'on' : '', text);
      b.addEventListener('click', () => { sfx.ui(); for (const c of g.children) c.classList.remove('on'); b.classList.add('on'); on(v); });
      g.append(b);
    }
    f.append(g);
    return f;
  }

  slider(label, value, on) {
    const f = el('label', 'field', `<span>${label}</span>`);
    const r = el('input'); r.type = 'range'; r.min = 0; r.max = 1; r.step = 0.05; r.value = value;
    r.addEventListener('input', () => on(+r.value));
    f.append(r);
    return f;
  }

  // ------------------------------------------------------------------ join dialog

  join(error) {
    this.clear(); this.current = 'join'; this.root.className = 'on';
    const box = el('div', 'dialog');
    box.append(el('h2', '', 'Join a game'));
    box.append(el('p', '', 'Ask the host for the room code shown in their lobby.'));
    const inp = el('input', 'code'); inp.placeholder = 'ROOM CODE'; inp.maxLength = 6; inp.spellcheck = false; inp.autocomplete = 'off';
    inp.addEventListener('input', () => { inp.value = inp.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    const msg = el('p', 'msg', error ? esc(error) : '');
    const go = () => { if (inp.value.length < 4) { msg.textContent = 'The code has 5 characters.'; return; } msg.textContent = 'Connecting…'; this.app.joinRoom(inp.value); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
    const row = el('div', 'row');
    row.append(this.btn('Back', 'ghost', () => { this.app.leaveNet(); this.menu(); }), this.btn('Join', 'primary', go));
    box.append(inp, msg, row);
    this.root.append(box);
    this.joinMsg = msg;
    setTimeout(() => inp.focus(), 30);
  }

  // ------------------------------------------------------------------ hero select / lobby

  // lobby: { mode: 'solo'|'host'|'client', code, players: [{id,name,team,hero,ready,host,me}], teamSize, canStart }
  select(lobby) {
    this.clear(); this.current = 'select'; this.root.className = 'on';
    const app = this.app, s = app.settings;
    const wrap = el('div', 'select');
    const head = el('div', 'shead');
    head.append(this.btn('← Back', 'ghost small', () => app.leaveSelect()));
    head.append(el('h2', '', lobby.mode === 'solo' ? 'Choose your hero' : 'Lobby'));
    this.codeBox = el('div', 'roomcode');
    head.append(this.codeBox);
    wrap.append(head);

    const body = el('div', 'sbody');
    // hero grid
    const grid = el('div', 'grid');
    this.cards = new Map();
    for (const id of HERO_IDS) {
      const h = HEROES[id];
      const c = el('button', 'card');
      const pc = portrait(id, s.team, 110, { zoom: 1.98, base: 0.95 });
      c.append(pc, el('b', '', h.name), el('span', '', h.role));
      const rec = s.record[id];
      if (rec && rec[0]) c.append(el('div', 'wins', '★ ' + rec[0]));
      c.addEventListener('click', () => { sfx.pick(); app.pickHero(id); });
      c.addEventListener('mouseenter', () => this.showHero(id, true, true));
      c.addEventListener('mouseleave', () => this.showHero(app.settings.hero, false));
      grid.append(c);
      this.cards.set(id, { c, pc });
    }
    body.append(grid);

    // detail
    this.detail = el('div', 'detail');
    body.append(this.detail);

    // teams
    this.teams = el('div', 'teams');
    body.append(this.teams);
    wrap.append(body);

    const foot = el('div', 'sfoot');
    this.startBtn = this.btn('Start match', 'primary big', () => app.startFromSelect());
    this.footMsg = el('span', 'footmsg', '');
    foot.append(this.footMsg, this.startBtn);
    wrap.append(foot);
    this.root.append(wrap);

    this.anim.push((time) => {
      if (this.big) this.big.draw(time, this.bigPose(time));
    });
    this.bigId = null;
    this.showHero(s.hero, false, true);
    this.updateLobby(lobby);
  }

  bigPose(time) {
    // a little loop: stand, pack, throw
    const t = time % 3.2;
    if (t < 1.2) return { face: Math.PI / 2 - 0.4 + Math.sin(time * 1.5) * 0.15 };
    if (t < 2.2) return { face: 0.5, charging: true, charge: Math.min(1, (t - 1.2) / 0.9) };
    return { face: 0.5, throwAge: (t - 2.2) * 60 };
  }

  // intro: the hero makes an entrance; showing the same hero again does not interrupt it
  showHero(id, hover, intro) {
    if (!this.detail) return;
    if (intro || id !== this.bigId) { this.intro = intro ? {} : null; clearTimeout(this.introTimer); if (intro && hover) this.introTimer = sfx.intro(id); }
    this.bigId = id;
    const h = HEROES[id], s = this.app.settings;
    this.detail.innerHTML = '';
    this.big = portrait(id, s.team, 250, { zoom: 2.1, base: 0.93, intro: this.intro });
    const top = el('div', 'dtop');
    const info = el('div', 'dinfo', `<h3>${esc(h.name)} <span>${esc(h.title)}</span></h3><div class="role">${esc(h.role)}</div>${s.record[id] ? `<span class="rec">${s.record[id][0]} won · ${s.record[id][1]} lost</span>` : ''}<p>${esc(h.blurb)}</p>`);
    const stats = el('div', 'stats');
    const bar = (label, v, max, txt) => `<div class="st"><span>${label}</span><i><b style="width:${Math.round(v / max * 100)}%"></b></i><em>${txt}</em></div>`;
    stats.innerHTML = bar('Warmth', h.hp, 160, h.hp) + bar('Speed', h.speed - 4, 1.8, h.speed.toFixed(1)) + bar('Reach', h.range, 11, h.range);
    info.append(stats);
    top.append(this.big, info);
    this.detail.append(top);
    const abs = el('div', 'dabs');
    const row = (key, def, kind) => {
      const r = el('div', 'ab');
      r.append(iconCanvas(def.id, 50));
      const cd = def === BASIC ? '' : ` · ${(def.cd / 60).toFixed(def.cd % 60 ? 1 : 0)} s`;
      r.append(el('div', '', `<b>${esc(def.name)}</b> <kbd>${key}</kbd> <small>${kind}${cd}</small><p>${esc(def.desc)}</p>`));
      return r;
    };
    abs.append(row('LMB', BASIC, 'basic snowball'), row('RMB', h.special, 'special snowball'), row('SPACE', h.extra, 'extra ability'));
    this.detail.append(abs);
    this.detail.classList.toggle('hover', !!hover && id !== s.hero);
  }

  updateLobby(lobby) {
    if (this.current !== 'select') return;
    this.lobby = lobby;
    const s = this.app.settings;
    for (const [id, o] of this.cards) {
      o.c.classList.toggle('on', id === s.hero);
      const mates = lobby.players.filter((p) => p.team === s.team && !p.me && p.hero === id);
      o.c.classList.toggle('taken', mates.length > 0);
    }
    if (lobby.mode === 'solo') this.codeBox.innerHTML = '';
    else this.codeBox.innerHTML = lobby.code ? `Room code <b>${esc(lobby.code)}</b><small>share it with your friends</small>` : '<small>opening room…</small>';
    this.teams.innerHTML = '';
    for (const t of [0, 1]) {
      const box = el('div', 'team t' + t);
      const side = t === 0 ? 'left side' : 'right side';
      box.append(el('h4', '', `${TEAM[t].name} <small>${side}</small>`));
      const mine = lobby.players.filter((p) => p.team === t);
      for (let i = 0; i < lobby.teamSize; i++) {
        const p = mine[i];
        const row = el('div', 'tp' + (p && p.me ? ' me' : '') + (p ? '' : ' bot'));
        if (p) {
          row.append(portrait(p.hero, t, 38, { zoom: 2.3, base: 0.98 }));
          row.append(el('span', '', `${esc(p.name)}${p.host ? ' <i>host</i>' : ''}<small>${esc(HEROES[p.hero].name)}</small>`));
        } else row.append(el('span', '', `Bot<small>${DIFFICULTY[lobby.level ?? s.level].name}</small>`));
        box.append(row);
      }
      if (s.team !== t) {
        const full = mine.length >= lobby.teamSize;
        const b = this.btn(full ? 'Team is full' : `Play for ${TEAM[t].name}`, 'small', () => this.app.pickTeam(t));
        b.disabled = full;
        box.append(b);
      } else box.append(el('div', 'yours', 'Your team'));
      this.teams.append(box);
    }
    const host = lobby.mode !== 'client';
    this.startBtn.classList.toggle('hidden', !host);
    this.startBtn.disabled = lobby.mode === 'host' && !lobby.code;
    this.footMsg.textContent = lobby.mode === 'client' ? 'Waiting for the host to start the match…' : lobby.mode === 'host' ? 'Empty places are filled with bots.' : `${lobby.teamSize}v${lobby.teamSize} · ${DIFFICULTY[s.level].name} bots · first to ${s.goals}`;
  }

  // ------------------------------------------------------------------ help

  help(back) {
    this.clear(); this.current = 'help'; this.root.className = 'on';
    const box = el('div', 'dialog wide');
    box.append(el('h2', '', 'How to play'));
    box.append(el('div', 'helpgrid', `
      <div><h4>The goal</h4><p>Roll the <b>big snowball</b> into the other team's fort. First to the goal count wins; when time runs out the team ahead wins, a tie goes to overtime: next goal wins.</p>
        <p>The big ball <b>grows</b> as it rolls, <b>crushes</b> anyone in front of it, and at full speed it <b>rolls them up</b> and carries them along. It also blocks snowballs, so it is cover.</p></div>
      <div><h4>Controls</h4><p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <b>mouse</b> aim</p>
        <p><kbd>LMB</kbd> snowball: tap for a quick one, <b>hold to pack</b> a bigger one</p>
        <p><kbd>RMB</kbd> or <kbd>E</kbd> your special snowball</p><p><kbd>SPACE</kbd> or <kbd>Shift</kbd> your extra ability</p>
        <p><kbd>1</kbd>–<kbd>4</kbd> emotes · <kbd>Tab</kbd> scores · <kbd>Esc</kbd> menu · <kbd>M</kbd> music · <kbd>F3</kbd> hitboxes · <kbd>Mouse wheel</kbd> zoom</p>
        <p>A <b>gamepad</b> works too: sticks to move and aim, triggers to throw, <kbd>RB</kbd> for the extra ability.</p></div>
      <div><h4>Good to know</h4><p>Every snowball pushes the big ball away from you. Stand <b>behind</b> it to roll it forward.</p>
        <p>Knocked out? You are a snowman for 8 seconds, then back at your fort.</p>
        <p><b>Hot cocoa</b> at the marked spots warms you up. <b>Presents</b> drop on the centre line and hold a strong, short power-up.</p>
        <p>The longer a match runs, the harder every push gets.</p></div>`));
    box.append(this.btn('Got it', 'primary', back));
    this.root.append(box);
  }

  // ------------------------------------------------------------------ pause

  pause(net) {
    this.clear(); this.current = 'pause'; this.root.className = 'on dim';
    const box = el('div', 'dialog');
    box.append(el('h2', '', net ? 'Menu' : 'Paused'));
    if (net) box.append(el('p', '', 'The match keeps running.'));
    box.append(this.btn('Back to the match', 'primary', () => this.app.resume()));
    box.append(this.btn('How to play', '', () => this.help(() => this.pause(net))));
    box.append(this.slider('Sound', audioSettings.volume, (v) => { setVolume(v); this.app.settings.volume = v; this.app.save(); }));
    box.append(this.slider('Music', audioSettings.music, (v) => { setMusic(v); this.app.settings.music = v; this.app.save(); }));
    box.append(this.btn('Leave the match', 'ghost', () => this.app.leaveMatch()));
    this.root.append(box);
  }

  // ------------------------------------------------------------------ results

  results(w, meId, opts) {
    this.clear(); this.current = 'results'; this.root.className = 'on dim';
    const me = w.byId.get(meId);
    const won = me ? me.team === w.winner : true;
    const box = el('div', 'dialog results');
    box.append(el('div', 'verdict ' + (won ? 'win' : 'loss'), me ? (won ? 'Victory' : 'Defeat') : `${TEAM[w.winner].name} wins`));
    box.append(el('div', 'final', `<b class="t0">${TEAM[0].name} ${w.score[0]}</b> : <b class="t1">${w.score[1]} ${TEAM[1].name}</b>`));
    const mvp = w.players.slice().sort((a, b) => score(b) - score(a))[0];
    const pushy = w.players.slice().sort((a, b) => b.stats.push - a.stats.push)[0];
    const awards = el('div', 'awards');
    const award = (title, p, text) => { const a = el('div', 'award t' + p.team); a.append(portrait(p.hero.id, p.team, 60, { zoom: 2.3, base: 0.98 })); a.append(el('div', '', `<small>${title}</small><b>${esc(p.name)}</b><span>${text}</span>`)); return a; };
    awards.append(award('Most valuable', mvp, `${mvp.stats.k} knockouts, ${Math.round(mvp.stats.dmg)} damage`));
    awards.append(award('Snow plough', pushy, `${Math.round(pushy.stats.push)} push on the big ball`));
    const healer = w.players.slice().sort((a, b) => b.stats.heal - a.stats.heal)[0];
    if (healer.stats.heal > 60) awards.append(award('Warm heart', healer, `${Math.round(healer.stats.heal)} warmth restored`));
    box.append(awards);
    box.append(el('div', 'boards', boardHtml(w, meId)));
    const row = el('div', 'row');
    if (opts.again) row.append(this.btn('Play again', 'primary', opts.again));
    if (opts.change) row.append(this.btn('Change hero', '', opts.change));
    if (opts.note) row.append(el('span', 'footmsg', opts.note));
    row.append(this.btn('Main menu', 'ghost', opts.menu));
    box.append(row);
    this.root.append(box);
  }

  message(title, text, back) {
    this.clear(); this.current = 'msg'; this.root.className = 'on dim';
    const box = el('div', 'dialog');
    box.append(el('h2', '', title), el('p', '', esc(text)), this.btn('OK', 'primary', back));
    this.root.append(box);
  }
}
