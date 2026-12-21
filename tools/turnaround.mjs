// Big front / three-quarter / back views of heroes next to their concept picture, to judge shape and symmetry.
//   HEROES=bucky,fenna NAME=turn [DIR=assets/heroes] [CONCEPT=0] node tools/play.mjs tools/turnaround.mjs
import path from 'node:path';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { PICK } from './assets/models.mjs';
export default async ({ page }) => {
  const S = 420, dir = process.env.DIR || 'assets/heroes', rows = [];
  await page.size(S, S);
  for (const h of (process.env.HEROES || 'bucky').split(',')) {
    const row = [];
    const c = path.join('.assets/concept/heroes', `${h}_${(PICK.heroes[h.split('_')[0]] || [1])[0]}.png`); if (process.env.CONCEPT !== '0') row.push(fs.existsSync(c) ? c : '');
    for (const [pose, view] of [['rest', 'front'], ['idle', 'front'], ['idle', 'side'], ['idle', 'back']]) {
      await page.load(`tools/viewer.html?m=${dir}/${h}.glb&view=${view}&h=2&gap=0.1&pose=${pose}`); await page.sleep(120);
      const n = `turn_${h}_${pose}_${view}`; await page.shot(n); row.push(`.shots/${n}.png`);
    }
    rows.push(row);
  }
  const code = `import sys,json\nfrom PIL import Image\nR=json.loads(sys.argv[2]);S=${S}\ns=Image.new('RGB',(S*max(map(len,R)),S*len(R)))\nfor y,r in enumerate(R):\n for x,f in enumerate(r):\n  if f:s.paste(Image.open(f).convert('RGB').resize((S,S)),(x*S,y*S))\ns.save(sys.argv[1],quality=90)`;
  const out = `.shots/${process.env.NAME || 'turn'}.jpg`, r = spawnSync('F:/Programme/ComfyUI_windows_portable/python_embeded/python.exe', ['-I', '-c', code, out, JSON.stringify(rows)], { encoding: 'utf8' });
  console.log(r.status === 0 ? 'sheet ' + out : r.stderr);
};
