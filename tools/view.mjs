// Screenshots of a model in the pose viewer.
//   M=.assets/game/mika.glb VIEWS=front,side,game [Q="&bones=1"] node tools/play.mjs tools/view.mjs
import path from 'node:path';

export default async ({ page }) => {
  const m = process.env.M;
  const name = path.basename(m, '.glb');
  await page.size(+(process.env.W || 1800), +(process.env.H || 520));
  for (const view of (process.env.VIEWS || 'front').split(',')) {
    await page.load(`tools/viewer.html?m=${m}&view=${view}${process.env.Q || ''}`);
    await page.sleep(150);
    await page.shot(`view_${name}_${view}`);
  }
};
