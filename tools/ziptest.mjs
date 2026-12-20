// Plays the packed zip the way itch.io serves it: from a subfolder, inside a sandboxed frame,
// once with and once without access to localStorage.
//   node tools/build.mjs && node tools/play.mjs tools/ziptest.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
export default async ({ page, sleep }) => {
  fs.rmSync('.shots/site', { recursive: true, force: true }); fs.mkdirSync('.shots/site/game', { recursive: true });
  execFileSync('tar', ['-xf', 'dist/pack-and-roll.zip', '-C', '.shots/site/game']);
  for (const [name, sandbox] of [['normal', 'allow-scripts allow-same-origin allow-pointer-lock'], ['nostorage', 'allow-scripts']]) {
    fs.writeFileSync(`.shots/site/${name}.html`, `<body style="margin:0;background:#222"><script>window.log=[];addEventListener('message',(e)=>log.push(e.data))</script><iframe sandbox="${sandbox}" src="game/index.html" width="960" height="540" style="border:0"></iframe>`);
    await page.size(960, 560);
    await page.send('Page.navigate', { url: `http://localhost:8080/.shots/site/${name}.html` });
    await sleep(2500);
    await page.click(480, 190); await sleep(700);        // Play against bots
    await page.shot('zip_' + name + '_select');
    await page.click(872, 500); await sleep(5200);       // Start match
    await page.key('down', 'KeyD'); await sleep(500); await page.key('up', 'KeyD');
    await page.shot('zip_' + name + '_match');
  }
};
