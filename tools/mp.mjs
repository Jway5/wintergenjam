// Multiplayer check with two real browser pages: host and guest over WebRTC.
//   node tools/play.mjs tools/mp.mjs      (needs tools/serve.mjs and internet for the PeerJS broker)
export default async ({ page: host, open, sleep }) => {
  const ok = (name, v) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) process.exitCode = 1; };
  const guest = await open();
  await host.goto('?');
  await host.clickText('Host a game');
  ok('room opens', await host.until('__app.lobby && __app.lobby.code', 15000));
  const code = await host.eval('__app.lobby.code');
  const lag = +(process.env.LAG || 0);
  await guest.goto('?hero=lumi' + (lag ? '&lag=' + lag : ''));
  await guest.clickText('Join a game'); await sleep(150);
  await guest.eval(`(() => { const i = document.querySelector('input.code'); i.value = '${code.toLowerCase()}'; i.dispatchEvent(new Event('input')); })()`);
  await guest.clickText('Join');
  ok('guest is in the lobby', await guest.until(`__app.state === 'select' && __app.lobby.players.length === 2`, 15000));
  await host.shot('mp_lobby');
  await host.clickText('Start match');
  ok('both are playing', (await host.until(`__app.state === 'play'`)) && (await guest.until(`__app.state === 'play' && __app.match.world.tick > 0`)));
  const skies = [await host.eval('__app.renderer.light.name'), await guest.eval('__app.renderer.light.name')];
  ok('same sky: ' + skies, skies[0] === skies[1]);
  await guest.until(`__app.match.world.phase === 'play'`, 8000);
  await guest.send('Page.bringToFront'); await sleep(400);
  const me = '(() => { const m = __app.match; return m.world.byId.get(m.meId); })()';
  const id = await guest.eval(me + '.id');
  const onHost = `__app.match.world.byId.get(${id})`;
  const x0 = await host.eval(onHost + '.x');
  const dir = (await guest.eval(me + '.team')) === 0 ? 'KeyD' : 'KeyA';
  // how long until the guest's own hero visibly moves, and how far prediction and host disagree
  await guest.eval(`{ window.__t = []; const m = __app.match, f = () => { const p = ${me}; window.__t.push([performance.now(), p._rx, p.x, p._ry]); if (window.__t.length < 400) requestAnimationFrame(f); }; f(); }`);
  const g0 = await guest.eval(me + '._rx');
  await guest.eval(`__app.input.keys.add('${dir}'); window.__k = performance.now();`);
  await sleep(1200);
  await guest.eval(`__app.input.keys.delete('${dir}')`);
  await sleep(700);
  if (process.env.DEBUG_MP) console.log(await guest.eval(`JSON.stringify({ n: window.__t.length, first: window.__t[0], last: window.__t[window.__t.length - 1], k: window.__k, g0: ${g0}, en: __app.input.enabled, tick: __app.match.n, ghost: !!__app.match.ghost, hist: __app.match.hist.length, phase: __app.match.world.phase, pred: ${me}._pred, vis: document.visibilityState, p: [${me}.x, ${me}.bot, ${me}.stunT, ${me}.dash] })`));
  const r = await guest.eval(`(() => { const t = window.__t, k = t.find((a) => a[0] >= window.__k && Math.abs(a[1] - ${g0}) > 0.15); let back = 0; for (let i = 1; i < t.length; i++) { const d = (t[i][1] - t[i - 1][1]) * ${dir === 'KeyD' ? 1 : -1}; if (d < -0.02) back++; } return { delay: Math.round(k[0] - window.__k), end: Math.abs(t[t.length - 1][1] - t[t.length - 1][2]).toFixed(2), back }; })()`);
  console.log('     lag ' + lag + ' ms each way: first visible move after ' + r.delay + ' ms, final disagreement ' + r.end + ', backward frames ' + r.back);
  ok('own hero reacts at once', r.delay < 90);
  ok('prediction ends where the host says', r.end < 0.4);
  const x1 = await host.eval(onHost + '.x');
  ok(`guest moves on the host (${x0.toFixed(1)} -> ${x1.toFixed(1)})`, Math.abs(x1 - x0) > 2);
  await guest.move(900, 300); await guest.press('Space');
  ok('guest hides: both sides agree', (await host.until(onHost + '.stealthT > 0', 1500)) && (await guest.until(me + '.stealthT > 0', 1500)));
  await host.send('Page.bringToFront');
  ok('host does not draw a hidden enemy', await host.until(`${onHost}._hidden === (${onHost}.team !== ${me}.team)`, 800));
  await guest.send('Page.bringToFront');
  await guest.click(900, 300, 'right');
  ok('guest special fires', await host.until(onHost + '.cd.special > 0', 1500));
  await host.eval(`__app.match.world.gift.t = 2`);
  ok('present appears for the guest', await guest.until('__app.match.world.gift.t <= 0', 1500));
  await host.eval(`{ const w = __app.match.world, p = ${onHost}; p.x = w.gift.x; p.y = w.gift.y; }`);
  ok('guest gets the power-up', await guest.until(me + '.gift', 1500));
  await guest.shot('mp_guest');
  // the big ball rolls the guest up on both screens
  await host.eval(`{ const w = __app.match.world, p = ${onHost}, b = w.ball; w.phase = 'play'; b.active = true; b.lockT = b.frozenT = 0; p.shieldT = 0; p.invulnT = 0; p.crushCd = 0; p.hp = p.hero.hp; for (const q of w.players) if (q !== p) { q.x = -20; q.y = 8; } p.x = 6; p.y = 5; b.x = 3.4; b.y = 5; b.vx = 10; b.vy = 0; }`);
  ok('guest is rolled up', (await host.until(onHost + '.stuck', 2500)) && (await guest.until(me + '.stuck', 1500)));
  await guest.shot('mp_rolled');
  ok('and thrown out again', await guest.until('!' + me + '.stuck', 4000));
  // finish the match quickly
  await host.eval(`{ const w = __app.match.world; w.score[0] = 2; w.phase = 'play'; const b = w.ball; b.active = true; b.x = 29; b.y = 0; b.vx = 9; b.vy = 0; b.lockT = 0; b.frozenT = 0; }`);
  ok('both see the result', (await host.until(`__app.state === 'results'`, 12000)) && (await guest.until(`__app.state === 'results'`, 4000)));
  await host.clickText('Play again');
  ok('back in the lobby', (await host.until(`__app.state === 'select'`)) && (await guest.until(`__app.state === 'select'`)));
  await guest.clickText('← Back');
  ok('host sees the guest leave', await host.until('__app.lobby.players.length === 1', 6000));
  if (guest.errors.length) { console.log('GUEST ERRORS', guest.errors.slice(0, 5)); process.exitCode = 1; }
};
