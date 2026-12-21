// The entrances of the hero select screen as strips of pictures, one row per hero.
//   HEROES=pip,bruno [N=12] [NAME=intros] node tools/play.mjs tools/intros.mjs   -> .shots/<NAME>.png
export default async ({ page, sleep }) => {
  const list = (process.env.HEROES || 'pip').split(','), n = +(process.env.N || 12), S = +(process.env.S || 160);
  await page.size(n * S, list.length * S);
  await page.goto('?'); await sleep(1200);
  await page.eval(`(async () => {
    const { INTRO } = await import('/src/r3/intros.js'), R = __app.renderer, list = ${JSON.stringify(list)}, n = ${n}, S = ${S};
    const cv = document.createElement('canvas'); cv.width = n * S; cv.height = list.length * S; cv.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;background:#5a6f8c';
    const c = cv.getContext('2d'); c.fillStyle = '#5a6f8c'; c.fillRect(0, 0, cv.width, cv.height); c.font = '12px sans-serif';
    list.forEach((id, y) => { const len = INTRO[id][0] + 0.3, intro = {}; let k = 0; for (let f = 0; f <= len * 60 && k < n; f++) { const pic = f >= k * len * 60 / (n - 1) - 0.5, im = R.showcase(id, 0, 1000 + f / 60, intro, 520); if (pic) { c.drawImage(im, k * S, y * S, S, S); c.fillStyle = '#fff'; c.fillText((f / 60).toFixed(2), k * S + 4, y * S + 12); k++; } } });
    document.body.append(cv); return true; })()`);
  await sleep(200); await page.shot(process.env.NAME || 'intros');
};
