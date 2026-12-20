// End-to-end check with real input: menu -> hero select -> match; moving, packing, every
// ability of every hero, pause, scoreboard, results.
//   node tools/play.mjs tools/e2e.mjs       (needs tools/serve.mjs running)
export default async ({ page, sleep }) => {
  const ok = (name, v) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) process.exitCode = 1; };
  await page.goto('?');
  await sleep(600);
  await page.clickText('Play against bots');
  ok('hero select opens', await page.until(`__app.state === 'select'`));
  await page.clickText('Start match');
  ok('match starts', await page.until(`__app.state === 'play'`));
  ok('countdown ends', await page.until(`__app.match.world.phase === 'play'`, 8000));
  const me = '(() => { const m = __app.match; return m.world.byId.get(m.meId); })()';
  const x0 = await page.eval(me + '.x');
  await page.key('down', 'KeyD'); await sleep(700); await page.key('up', 'KeyD');
  const x1 = await page.eval(me + '.x');
  ok(`D moves right (${x0.toFixed(1)} -> ${x1.toFixed(1)})`, x1 > x0 + 1.5);
  await page.move(1200, 450);
  await page.mouse('mousePressed', 1200, 450, 'left'); await sleep(500);
  ok('holding LMB packs', await page.eval(me + '.charging'));
  await page.shot('e2e_pack');
  await sleep(600); await page.mouse('mouseReleased', 1200, 450, 'left');
  ok('release throws', await page.until(`__app.match.world.projectiles.some((q) => q.owner === ${me}.id) || ${me}.cast`, 1000));
  await page.key('down', 'Tab'); await sleep(150);
  ok('Tab shows scores', await page.eval(`!document.querySelector('.scoreboard').classList.contains('hidden')`));
  await page.key('up', 'Tab');
  await page.press('Escape'); await sleep(200);
  ok('Esc pauses', await page.eval('__app.paused'));
  const t0 = await page.eval('__app.match.world.tick'); await sleep(300);
  ok('world stands still in pause', t0 === await page.eval('__app.match.world.tick'));
  await page.clickText('Back to the match'); await sleep(200);
  ok('resume', await page.eval(`!__app.paused && __app.state === 'play'`));

  const heroes = await page.eval(`import('/src/sim/heroes.js').then((m) => m.HERO_IDS)`);
  for (const h of heroes) {
    await page.goto(`?solo&hero=${h}&seed=3&skip=5`);
    await page.eval(`{ const p = ${me}; p.x = -6; p.y = 8; p.invulnT = 9999; }`);
    await page.move(1050, 420); await sleep(120);
    await page.click(1050, 420, 'right', 60);
    const s = await page.until(`${me}.cd.special > 0`, 1500);
    await sleep(250); await page.shot('kit_' + h + '_special');
    await page.press('Space');
    const e = await page.until(`${me}.cd.extra > 0`, 1500);
    await sleep(200); await page.shot('kit_' + h + '_extra');
    ok(`${h}: special ${s}, extra ${e}`, s && e);
  }
};
