// Turns simulation events into particles, rings, decals, floating numbers and camera shake.

import { TEAM_CSS as TEAM } from './mat.js';

export function applyEvent(R, world, e, meId) {
  const fx = R.fx, cam = R.cam;
  const me = world.byId.get(meId);
  const near = (x, y) => { const dx = x - cam.x, dy = y - cam.y; return dx * dx + dy * dy < 30 * 30; };
  switch (e.e) {
    case 'hit': {
      const big = (e.c || 0) > 0.5 || e.k === 'icicle' || e.k === 'boulder';
      fx.burst(e.x, e.y, 0.9, big ? 12 : 7, big ? 5 : 3.5, big ? 0.2 : 0.14);
      if (e.k === 'icicle' || e.k === 'freeze') fx.burst(e.x, e.y, 0.9, 6, 5, 0.1, { kind: 'shard', color: '#bfeaff', life: 0.6 });
      if (e.k === 'jingle') fx.burst(e.x, e.y, 0.9, 6, 4, 0.09, { kind: 'spark', color: '#ffe58a' });
      if (big) fx.ring(e.x, e.y, 0.2, 1.3, 0.25);
      if (e.id === meId) cam.addShake(big ? 0.5 : 0.25);
      break;
    }
    case 'dmg': {
      const mine = e.src === meId, toMe = e.id === meId;
      const col = toMe ? '#ff6b5e' : mine ? '#ffe27a' : '#dfe9f7';
      if (mine || toMe || near(e.x, e.y)) fx.text(e.x, e.y, 1.9, String(Math.round(e.a)), col, mine || toMe ? (e.a >= 20 ? 1.35 : 1.05) : 0.75);
      break;
    }
    case 'puff': fx.burst(e.x, e.y, 0.5, 4, 2, Math.max(0.1, e.r * 0.45)); break;
    case 'kill': {
      fx.burst(e.x, e.y, 0.8, 22, 6, 0.24, { life: 0.8 });
      fx.burst(e.x, e.y, 0.8, 10, 7, 0.1, { kind: 'shard', color: '#d6efff', life: 0.9 });
      fx.ring(e.x, e.y, 0.3, 2.6, 0.45);
      R.decals.crater(e.x, e.y, 1.1);
      { const k = world.byId.get(e.by); if (k) R.cheer[k.team] = Math.max(R.cheer[k.team], 0.45); }
      if (e.id === meId) cam.addShake(1.0); else if (e.by === meId) cam.addShake(0.4);
      break;
    }
    case 'freeze': fx.burst(e.x, e.y, 0.9, 10, 4, 0.1, { kind: 'shard', color: '#bfeaff', life: 0.6 }); fx.ring(e.x, e.y, 0.2, 1.5, 0.3, 'rgba(160,225,255,'); break;
    case 'thaw': fx.burst(e.x, e.y, 0.9, 12, 5, 0.11, { kind: 'shard', color: '#d6f2ff', life: 0.7 }); break;
    case 'slam': {
      fx.ring(e.x, e.y, 0.5, e.r, 0.35, 'rgba(255,255,255,', 0.3);
      for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283; fx.add('puff', e.x + Math.cos(a) * e.r * 0.5, e.y + Math.sin(a) * e.r * 0.5, 0.1, Math.cos(a) * 7, Math.sin(a) * 7, 2.5, 0.6, 0.26, '#ffffff', 4); }
      R.decals.crater(e.x, e.y, e.r * 0.9, 0.2);
      cam.addShake(near(e.x, e.y) ? 0.7 : 0);
      break;
    }
    case 'boom': {
      fx.ring(e.x, e.y, 0.3, e.r, 0.3, TEAM[e.team].glow, 0.25);
      fx.burst(e.x, e.y, 0.3, 20, 6, 0.24, { up: 4 });
      R.decals.crater(e.x, e.y, e.r * 0.8, 0.18);
      if (near(e.x, e.y)) cam.addShake(0.4);
      break;
    }
    case 'blink': {
      fx.burst(e.x0, e.y0, 0.6, 12, 3, 0.2); fx.burst(e.x, e.y, 0.6, 12, 3, 0.2);
      for (let i = 0; i <= 8; i++) fx.add('spark', e.x0 + (e.x - e.x0) * i / 8, e.y0 + (e.y - e.y0) * i / 8, 0.8, 0, 0, 0.4, 0.3 + i * 0.03, 0.09, '#e8f6ff', 0);
      break;
    }
    case 'wall': fx.burst(e.x, e.y, 0.2, 14, 4, 0.2); break;
    case 'zoneend': if (e.k === 'cannon') { fx.burst(e.x, e.y, 0.5, 16, 4, 0.2); if (e.broken) { fx.burst(e.x, e.y, 0.7, 8, 6, 0.09, { kind: 'dot', color: '#8a5c3c', up: 6 }); } } if (e.k === 'wall') { fx.burst(e.x, e.y, 0.5, 16, 4, 0.2); if (e.broken) fx.burst(e.x, e.y, 0.6, 8, 6, 0.12, { kind: 'shard', color: '#eaf4ff' }); } break;
    case 'smash': fx.burst(e.x, e.y, 0.6, 20, 7, 0.22); cam.addShake(0.5); break;
    case 'campfire': fx.burst(e.x, e.y, 0.3, 10, 3, 0.08, { kind: 'spark', color: '#ffcf6b', up: 4 }); break;
    case 'gale': {
      for (let i = 0; i < 22; i++) { const a = e.ang + (Math.random() - 0.5) * e.half * 2, s = 9 + Math.random() * 9; fx.add('puff', e.x + Math.cos(a) * 0.6, e.y + Math.sin(a) * 0.6, 0.4 + Math.random() * 0.8, Math.cos(a) * s, Math.sin(a) * s, 0.3, 0.4, 0.15, '#ffffff', 0); }
      break;
    }
    case 'reflect': fx.burst(e.x, e.y, 0.9, 6, 4, 0.1, { kind: 'spark', color: '#d9f3ff' }); fx.ring(e.x, e.y, 0.2, 1.0, 0.2, 'rgba(180,230,255,'); break;
    case 'land': fx.ring(e.x, e.y, 0.3, e.r, 0.3); fx.burst(e.x, e.y, 0.1, 12, 5, 0.18, { up: 1.5 }); R.decals.crater(e.x, e.y, 0.9, 0.16); break;
    case 'bonk': fx.burst(e.x, e.y, 0.8, 5, 3, 0.1, { kind: 'spark', color: '#fff2a8' }); break;
    case 'bounce': fx.burst(e.x, e.y, 0.8, 3, 3, 0.07, { kind: 'spark', color: '#d6f4ff' }); break;
    case 'ballhit': fx.burst(e.x, e.y, 1.0, 5 + Math.round((e.p || 1) * 3), 4, 0.17); break;
    case 'ballbounce': fx.burst(e.x, e.y, 0.6, 10, 4, 0.2); if (near(e.x, e.y)) cam.addShake(Math.min(0.5, e.p * 0.05)); break;
    case 'crush': fx.burst(e.x, e.y, 0.8, 8, 5, 0.12, { kind: 'spark', color: '#fff2a8' }); fx.burst(e.x, e.y, 0.5, 12, 5, 0.2); if (e.id === meId) cam.addShake(0.9); break;
    case 'rolled': fx.burst(e.x, e.y, 1.2, 26, 7, 0.24, { up: 4 }); fx.text(e.x, e.y, 3, 'Rolled up!', '#ffd95e', 1.2, 1.2); if (e.id === meId) cam.addShake(1.2); break;
    case 'popout': fx.burst(e.x, e.y, 0.6, 18, 6, 0.22, { up: 5 }); fx.ring(e.x, e.y, 0.3, 1.6, 0.3); break;
    case 'ballfreeze': fx.burst(e.x, e.y, 1.2, 16, 5, 0.12, { kind: 'shard', color: '#bfeaff', life: 0.7 }); fx.ring(e.x, e.y, e.r, e.r + 1.5, 0.35, 'rgba(160,225,255,', 0.2); break;
    case 'ballthaw': fx.burst(e.x, e.y, 1.2, 14, 5, 0.12, { kind: 'shard', color: '#d6f2ff', life: 0.7 }); break;
    case 'ballspawn': fx.ring(e.x, e.y, 3.5, 1.3, 0.5, 'rgba(255,255,255,', 0.2); fx.burst(e.x, e.y, 0.5, 18, 4, 0.2); break;
    case 'ballstuck': fx.burst(e.x, e.y, 1, 30, 7, 0.26); break;
    case 'goal': {
      const t = TEAM[e.team];
      fx.burst(e.x, e.y, 1.2, 46, 10, 0.34, { life: 1.1, up: 7 });
      for (let i = 0; i < 70; i++) { const a = Math.random() * 6.283, s = 3 + Math.random() * 9; fx.add('dot', e.x, e.y, 1 + Math.random(), Math.cos(a) * s, Math.sin(a) * s, 5 + Math.random() * 7, 1.4 + Math.random(), 0.09, [t.main, t.light, '#ffffff', '#ffd95e'][i % 4], 12); }
      fx.ring(e.x, e.y, 1, 9, 0.7, t.glow, 0.5);
      // fireworks over the goal
      for (let k = 0; k < 5; k++) { const ox = (Math.random() - 0.5) * 9, oy = (Math.random() - 0.5) * 8; for (let i = 0; i < 16; i++) { const a = Math.random() * 6.283, s = 2 + Math.random() * 5; fx.add('spark', e.x + ox, e.y + oy, 4 + Math.random() * 2.5, Math.cos(a) * s, Math.sin(a) * s, 1 + Math.random() * 4, 0.7 + Math.random() * 0.7 + k * 0.12, 0.13, [t.main, t.light, '#ffd95e'][i % 3], 5); } }
      cam.addShake(1.4);
      R.cheer[e.team] = 1.25;
      break;
    }
    case 'heal': if (e.a > 0.5) { fx.text(e.x, e.y, 1.9, '+' + Math.round(e.a), '#7dff9b', 1); fx.burst(e.x, e.y, 0.9, 6, 2.5, 0.08, { kind: 'spark', color: '#a8ffbc', up: 3 }); } break;
    case 'warm': fx.add('spark', e.x + (Math.random() - 0.5) * 0.5, e.y, 1.0, 0, 0, 1.6, 0.6, 0.09, '#a8ffbc', -0.5); break;
    case 'cocoa': fx.text(e.x, e.y, 1.6, '+' + Math.round(e.a), '#7dff9b', 1.1); fx.burst(e.x, e.y, 0.7, 8, 3, 0.1, { kind: 'spark', color: '#ffcf9a', up: 3 }); break;
    case 'emote': R.emotes.set(e.id, { k: e.k, t: 2.2 }); break;
    case 'giftspawn': fx.ring(e.x, e.y, 0.3, 2.2, 0.4, 'rgba(255,120,140,'); fx.burst(e.x, e.y, 0.2, 12, 4, 0.2); break;
    case 'gift': fx.ring(e.x, e.y, 0.3, 2.4, 0.45, 'rgba(255,217,94,', 0.2); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283, s = 1.5 + Math.random() * 4; fx.add('dot', e.x, e.y, 0.8, Math.cos(a) * s, Math.sin(a) * s, 4 + Math.random() * 4, 1, 0.08, ['#e8364f', '#ffd95e', '#7dff9b', '#5ec8ff'][i % 4], 12); } break;
    case 'pickupspawn': fx.ring(e.x, e.y, 1.6, 0.6, 0.4, 'rgba(255,200,140,'); break;
    case 'drift': fx.burst(e.x, e.y, 0.3, 22, 5, 0.26, { up: 3 }); fx.ring(e.x, e.y, 0.4, e.r, 0.3); break;
    case 'splash': fx.burst(e.x, e.y, 0.6, 22, 6, 0.08, { kind: 'dot', color: '#a8e6fa', up: 5, life: 0.6 }); fx.burst(e.x, e.y, 0.4, 8, 5, 0.18); fx.ring(e.x, e.y, 0.3, e.r, 0.28, 'rgba(150,225,250,', 0.25); break;
    case 'root': fx.burst(e.x, e.y, 0.4, 12, 3.5, 0.07, { kind: 'dot', color: '#eaa63a', up: 4, life: 0.6 }); fx.ring(e.x, e.y, 0.9, 0.4, 0.3, 'rgba(234,166,58,'); break;
    case 'howl': for (let i = 0; i < 3; i++) fx.ring(e.x, e.y, 0.4 + i * 0.7, e.r, 0.45 + i * 0.12, TEAM[e.team].glow, 0.16); break;
    case 'build': fx.burst(e.x, e.y, 0.3, 14, 4, 0.2); fx.burst(e.x, e.y, 0.6, 5, 4, 0.08, { kind: 'dot', color: '#8a5c3c', up: 5 }); break;
    case 'shot': fx.spray(e.x, e.y, 0.9, e.ang, 0.7, 4, 5, 0.13); break;
    case 'dive': fx.burst(e.x, e.y, 0.3, 20, 4, 0.22, { up: 3.5 }); fx.ring(e.x, e.y, 1.2, 0.3, 0.3); R.decals.crater(e.x, e.y, 0.7, 0.2); break;
    case 'emerge': fx.burst(e.x, e.y, 0.3, 16, 5, 0.2, { up: 4 }); fx.ring(e.x, e.y, 0.3, 1.3, 0.25); break;
    case 'bubble': fx.ring(e.x, e.y, 0.3, 1.4, 0.35, 'rgba(200,255,240,', 0.16); fx.burst(e.x, e.y, 0.9, 8, 2.5, 0.09, { kind: 'spark', color: '#d9fff4', up: 2 }); break;
    case 'unshield': if (e.broken) { fx.burst(e.x, e.y, 0.9, 14, 5, 0.08, { kind: 'dot', color: '#d9fff4', up: 4, life: 0.5 }); fx.ring(e.x, e.y, 0.9, 1.5, 0.2, 'rgba(225,255,245,'); } break;
    case 'soak': fx.text(e.x, e.y, 1.9, String(Math.round(e.a)), '#c9fff0', 0.75); break;
    case 'caught': fx.ring(e.x, e.y, 0.9, 0.4, 0.2); break;
    case 'respawn': fx.ring(e.x, e.y, 2.2, 0.6, 0.45); fx.burst(e.x, e.y, 0.5, 10, 3, 0.09, { kind: 'spark', color: '#ffffff', up: 4 }); break;
    case 'fire': if (e.ab === 'basic' && near(e.x, e.y)) fx.add('puff', e.x + Math.cos(e.ang) * 0.5, e.y + Math.sin(e.ang) * 0.5, 0.9, Math.cos(e.ang) * 2, Math.sin(e.ang) * 2, 0.5, 0.2, 0.1, '#ffffff', 0); break;
  }
  void me;
}
