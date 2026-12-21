// Screenshot of the running game for a look at the picture.
//   Q="?solo&hero=mika&skip=10&sky=day" NAME=look [WAIT=1500] [W=1600 H=900] node tools/play.mjs tools/look.mjs
export default async ({ page }) => {
  await page.size(+(process.env.W || 1600), +(process.env.H || 900));
  await page.goto(process.env.Q || '?solo&skip=10');
  if (process.env.LOCK) { const [x, y] = process.env.LOCK.split(',').map(Number); await page.eval(`window.__app.renderer.lock = { x: ${x}, y: ${y} }`); }
  await page.sleep(+(process.env.WAIT || 1500));
  if (process.env.EVAL) console.log('eval:', JSON.stringify(await page.eval(process.env.EVAL)));
  await page.shot(process.env.NAME || 'look');
};
