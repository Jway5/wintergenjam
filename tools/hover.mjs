// Points at hero cards with the real mouse and checks that the big picture plays the entrance.
//   node tools/play.mjs tools/hover.mjs   -> .shots/hover_<hero>.png
export default async ({ page, sleep }) => {
  await page.size(1600, 900); await page.goto('');
  await page.clickText('Play against bots'); await page.until(`__app.state === 'select'`); await sleep(600);
  let bad = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
  const show = () => page.eval(`({ key: __app.renderer.show.key, intro: !!__app.renderer.show.intro, ball: !!__app.renderer.show.model.ball, y: __app.renderer.show.model.tilt.position.y, pick: __app.settings.hero })`);
  const spot = (n) => page.eval(`(() => { const c = [...document.querySelectorAll('.card')].find((e) => e.querySelector('b').textContent === '${n}').getBoundingClientRect(); return { x: c.x + c.width / 2, y: c.y + c.height / 2 }; })()`);
  const first = (await show()).pick;
  for (const n of ['Fenna', 'Bucky', 'Hoot', 'Lumi', 'Sunny']) {
    const p = await spot(n); await page.move(p.x, p.y); await sleep(n === 'Fenna' ? 1700 : 900);
    const s = await show(); ok(s.key === n.toLowerCase() + '0' || s.key === n.toLowerCase() + '1', `pointing at ${n} shows ${s.key}`); ok(s.intro, 'with its entrance'); await page.shot('hover_' + n.toLowerCase());
  }
  for (let i = 0; i < 3; i++) for (const n of ['Pip', 'Bruno', 'Knut', 'Greta']) { const p = await spot(n); await page.move(p.x, p.y); await sleep(30); }
  await page.move(5, 450); await sleep(300); let s = await show(); ok(s.key.startsWith(first) && s.pick === first, 'leaving the cards brings the chosen hero back');
  const p = await spot('Bucky'); await page.move(p.x, p.y); await sleep(500); await page.click(p.x, p.y); await sleep(200); s = await show();
  ok(s.pick === 'bucky' && s.intro, 'choosing a hero does not cut its entrance off');
  console.log(bad ? bad + ' FAILED' : 'all ok');
};
