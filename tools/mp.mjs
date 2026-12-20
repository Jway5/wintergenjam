// Multiplayer check with two real browser pages: host and guest over WebRTC.
//   node tools/play.mjs tools/mp.mjs      (needs tools/serve.mjs and internet for the PeerJS broker)
export default async ({ page: host, open, sleep }) => {
  const ok = (name, v) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) process.exitCode = 1; };
  const guest = await open();
  await host.goto('?');
  await host.clickText('Host a game');
  ok('room opens', await host.until('__app.lobby && __app.lobby.code', 15000));
  const code = await host.eval('__app.lobby.code');
  await guest.goto('?hero=lumi');
  await guest.clickText('Join a game'); await sleep(150);
  await guest.eval(`(() => { const i = document.querySelector('input.code'); i.value = '${code.toLowerCase()}'; i.dispatchEvent(new Event('input')); })()`);
  await guest.clickText('Join');
  ok('guest is in the lobby', await guest.until(`__app.state === 'select' && __app.lobby.players.length === 2`, 15000));
  await guest.clickText('Play for Aurora').catch(() => {});
  await sleep(300);
  await host.shot('mp_lobby');
  await host.clickText('Start match');
  ok('both are playing', (await host.until(`__app.state === 'play'`)) && (await guest.until(`__app.state === 'play' && __app.match.world.tick > 0`)));
  const skies = [await host.eval('__app.renderer.light.name'), await guest.eval('__app.renderer.light.name')];
  ok('same sky: ' + skies, skies[0] === skies[1]);
  await guest.until(`__app.match.world.phase === 'play'`, 8000);
  const me = '(() => { const m = __app.match; return m.world.byId.get(m.meId); })()';
  const id = await guest.eval(me + '.id');
  const onHost = `__app.match.world.byId.get(${id})`;
  const x0 = await host.eval(onHost + '.x');
  const dir = (await guest.eval(me + '.team')) === 0 ? 'KeyD' : 'KeyA';
  await guest.key('down', dir); await sleep(900); await guest.key('up', dir);
  const x1 = await host.eval(onHost + '.x');
  ok(`guest moves on the host (${x0.toFixed(1)} -> ${x1.toFixed(1)})`, Math.abs(x1 - x0) > 2);
  await guest.move(900, 300); await guest.press('Space');
  ok('guest hides: both sides agree', (await host.until(onHost + '.stealthT > 0', 1500)) && (await guest.until(me + '.stealthT > 0', 1500)));
  ok('host does not draw a hidden enemy', await host.until(`${onHost}._hidden === (${onHost}.team !== ${me}.team)`, 800));
  await guest.click(900, 300, 'right');
  ok('guest special fires', await host.until(onHost + '.cd.special > 0', 1500));
  await host.eval(`__app.match.world.gift.t = 2`);
  ok('present appears for the guest', await guest.until('__app.match.world.gift.t <= 0', 1500));
  await host.eval(`{ const w = __app.match.world, p = ${onHost}; p.x = w.gift.x; p.y = w.gift.y; }`);
  ok('guest gets the power-up', await guest.until(me + '.gift', 1500));
  await guest.shot('mp_guest');
  // finish the match quickly
  await host.eval(`{ const w = __app.match.world; w.score[0] = 2; w.phase = 'play'; const b = w.ball; b.active = true; b.x = 29; b.y = 0; b.vx = 9; b.vy = 0; b.lockT = 0; b.frozenT = 0; }`);
  ok('both see the result', (await host.until(`__app.state === 'results'`, 12000)) && (await guest.until(`__app.state === 'results'`, 4000)));
  await host.clickText('Play again');
  ok('back in the lobby', (await host.until(`__app.state === 'select'`)) && (await guest.until(`__app.state === 'select'`)));
  await guest.clickText('← Back');
  ok('host sees the guest leave', await host.until('__app.lobby.players.length === 1', 6000));
  if (guest.errors.length) { console.log('GUEST ERRORS', guest.errors.slice(0, 5)); process.exitCode = 1; }
};
