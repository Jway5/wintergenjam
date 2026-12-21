// Cover image (630x500, rendered at double size) and screenshots for the itch.io page -> promo/
//   node tools/play.mjs tools/promo.mjs
import fs from 'node:fs';
export default async ({ page, sleep }) => {
  fs.mkdirSync('promo', { recursive: true });
  const save = (from, to) => fs.copyFileSync(`.shots/${from}.png`, `promo/${to}.png`);
  const clean = `document.querySelectorAll('.announce,.hint,.keys').forEach((e) => e.style.visibility = 'hidden')`;

  // cover: the menu logo over a staged fight
  await page.size(1260, 1000);
  await page.goto('?sky=' + (process.env.COVERSKY || 'day')); await sleep(300);
  await page.eval(`{
    const s = document.querySelector('#screens'); s.style.background = 'linear-gradient(rgba(10,18,44,.55), rgba(10,18,44,0) 42%, rgba(10,18,44,0) 78%, rgba(10,18,44,.6))'; s.style.placeItems = 'start center';
    const m = document.querySelector('#screens .menu'); [...m.children].forEach((e) => { if (!e.matches('.logo,.tag')) e.remove(); }); m.style.paddingTop = '40px'; m.style.fontSize = '25px'; m.style.gap = '10px';
    document.querySelector('.tag').textContent = '5v5 snowball arena';
    const d = __app.demo, w = d.world; d.bots.length = 0; w.projectiles.length = 0; w.zones.length = 0; w.phase = 'play';
    const at = { x: 0, y: 1 }; const put = (p, x, y, fx) => { p.x = x; p.y = y; p.vx = p.vy = p.kx = p.ky = 0; p.hp = p.hero.hp; p.alive = true; p.invulnT = 0; p.slowT = p.stunT = p.rootT = p.shieldT = p.shieldHp = p.reflectT = p.stealthT = p.hasteT = 0; p.gift = null; p.frozen = false; p.stuck = null; w.setInput(p.id, { mx: 0, my: 0, ax: x + fx, ay: y, basic: true }); };
    const a = w.players.filter((p) => p.team === 0), b = w.players.filter((p) => p.team === 1);
    const H = __heroes; ['bruno', 'pip', 'fenna', 'greta', 'sunny'].forEach((h, i) => { a[i].hero = H[h]; }); ['bertha', 'hoot', 'mika', 'hazel', 'knut'].forEach((h, i) => { b[i].hero = H[h]; });
    put(a[0], -5.4, 3.4, 5); put(a[1], -7.6, 5.6, 5); put(a[2], -8.2, 0.6, 5); put(a[3], -4.2, 7.0, 5); put(a[4], 0, 2.6, 5); a[4].stuck = { t: 999, phi: -0.75, dx: 1, dy: 0 };
    put(b[0], 5.8, 5.2, -5); put(b[1], 8.0, 1.6, -5); put(b[2], 4.4, 7.4, -5); put(b[3], 7.8, 6.6, -5); put(b[4], 0, 2.6, -5); b[4].stuck = { t: 999, phi: 0.85, dx: 1, dy: 0 }; w.updateStuck = () => {};
    const g = w.ball; g.x = 0; g.y = 2.6; g.vx = 0.6; g.vy = 0; g.r = 2.0; g.active = true; g.lockT = g.frozenT = 0; g.lastTeam = 0; w.gift.t = 999;
    const R = __app.renderer; R.light.set(${JSON.stringify(process.env.COVERSKY || 'day')}); R.lock = { x: 0, y: 3.1 }; R.cam.setZoom(1.55); R.overlay.bars = () => {}; R.overlay.label = () => {}; R.fx.texts.length = 0;
  }`);
  await sleep(620);
  await page.eval(`{ const w = __app.demo.world; for (const p of w.players) w.setInput(p.id, { mx: 0, my: 0, ax: p.team ? p.x - 5 : p.x + 5, ay: p.y, basic: p.id % 3 !== 0 }); }`);
  await sleep(230);
  await page.shot('cover'); save('cover', 'cover');
  if (process.env.ONLY === 'cover') return;

  await page.size(1600, 900);
  const scene = async (name, q, tick) => { await page.goto(q); await page.until(`__app.match.world.tick > ${tick} && __app.match.world.byId.get(__app.match.meId).alive`, 60000); await page.eval(clean); await sleep(120); await page.shot(name); save(name, name); };
  await scene('1_northern_lights', '?solo&bot&hero=greta&sky=night&seed=31&skip=24', 1500);
  await scene('2_sunset', '?solo&bot&hero=bruno&sky=dusk&seed=13&skip=9', 620);
  await scene('3_day', '?solo&bot&hero=pip&sky=day&seed=47&skip=20', 1260);
  await page.goto('?solo&bot&hero=mika&sky=day&seed=14&skip=12');
  await page.eval(`{ const m = __app.match, b = m.world.ball, p = m.world.byId.get(m.meId); m.world.phase = 'play'; b.x = 25; b.y = 0; b.vx = 10; b.vy = 0; b.lockT = 0; b.lastPusher = m.meId; p.x = 21; p.y = -6; p.alive = true; p.hp = 100; }`);
  await page.until(`__app.match.world.phase === 'goal'`, 3000); await sleep(650); await page.eval(clean.replace('.announce,', '')); await page.shot('4_goal'); save('4_goal', '4_goal');
  await page.goto('?select&hero=lumi'); await sleep(900); await page.shot('5_heroes'); save('5_heroes', '5_heroes');
};
