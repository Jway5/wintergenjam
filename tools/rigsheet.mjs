// One picture with a row of poses for each of several heroes, to check rigs.
//   HEROES=pip,bruno,fenna NAME=rigs1 [VIEW=front] node tools/play.mjs tools/rigsheet.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

export default async ({ page }) => {
  const heroes = (process.env.HEROES || 'mika').split(',');
  const view = process.env.VIEW || 'front';
  const W = 1500, H = 330;
  await page.size(W, H);
  const files = [];
  for (const h of heroes) {
    await page.load(`tools/viewer.html?m=assets/heroes/${h}.glb&view=${view}&bones=1&h=2&gap=2.6${['pip', 'hoot', 'sunny', 'bruno', 'bertha'].includes(h) ? '&heavy=1' : ''}&pose=${encodeURIComponent(process.env.POSES || 'rest,idle,run a,run b,charge,throw,slam up,cheer')}`);
    await page.sleep(120);
    await page.shot('rig_' + h);
    files.push(path.resolve('.shots', 'rig_' + h + '.png'));
  }
  const py = 'F:/Programme/ComfyUI_windows_portable/python_embeded/python.exe';
  const out = path.resolve('.shots', (process.env.NAME || 'rigs') + '.jpg');
  const code = `import sys\nfrom PIL import Image\nfs=sys.argv[2:]\ns=Image.new('RGB',(${W},${H}*len(fs)))\nfor i,f in enumerate(fs): s.paste(Image.open(f).convert('RGB'),(0,i*${H}))\ns.save(sys.argv[1],quality=90)`;
  const r = spawnSync(py, ['-I', '-c', code, out, ...files], { encoding: 'utf8' });
  console.log(r.status === 0 ? 'sheet ' + out : r.stderr);
  void fs;
};
