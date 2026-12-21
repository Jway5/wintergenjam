// A strip of consecutive frames around the player's hero, to look at movement.
//   [HERO=mika] [N=10] [MS=70] [ZOOM=2] node tools/play.mjs tools/motion.mjs   -> .shots/motion.jpg
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export default async ({ page, sleep }) => {
  const n = +(process.env.N || 10), ms = +(process.env.MS || 70), hero = process.env.HERO || 'mika';
  await page.size(1400, 800);
  await page.goto(`?solo&bot&hero=${hero}&sky=${process.env.SKY || 'day'}&seed=${process.env.SEED || 47}&skip=${process.env.SKIP || 14}`);
  await page.eval(`{ __app.renderer.cam.setZoom(${+(process.env.ZOOM || 2)}); document.querySelector('#hud').style.display = 'none'; }`);
  await sleep(+(process.env.WAIT || 1200));
  const files = [];
  for (let i = 0; i < n; i++) { await page.shot('motion_' + i); files.push(path.resolve('.shots', `motion_${i}.png`)); await sleep(ms); }
  const py = 'F:/Programme/ComfyUI_windows_portable/python_embeded/python.exe';
  const r = spawnSync(py, ['-I', path.resolve('tools/assets/crops.py'), path.resolve('.shots/motion.jpg'), String(Math.ceil(n / 2)), process.env.CROP || '640,0,1120,480', '0.8', ...files], { encoding: 'utf8' });
  console.log(r.status === 0 ? r.stdout.trim() : r.stderr);
};
