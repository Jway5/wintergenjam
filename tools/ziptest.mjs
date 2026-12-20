// Plays the packed zip the way itch.io serves it: from a subfolder, inside a sandboxed frame,
// once normally and once with localStorage blocked, as some privacy settings do.
//   node tools/build.mjs && node tools/play.mjs tools/ziptest.mjs
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
export default async ({ page, sleep }) => {
  fs.rmSync('.shots/site', { recursive: true, force: true }); fs.mkdirSync('.shots/site/game', { recursive: true });
  execFileSync('tar', ['-xf', 'dist/pack-and-roll.zip', '-C', '.shots/site/game']);
  const ok = (name, v) => { console.log((v ? 'ok   ' : 'FAIL ') + name); if (!v) process.exitCode = 1; };
  const sandbox = 'allow-scripts allow-same-origin allow-pointer-lock', app = `document.querySelector('iframe').contentWindow.__app`;
  for (const name of ['normal', 'nostorage']) {
    if (name === 'nostorage') await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('denied', 'SecurityError'); } })` });
    fs.writeFileSync(`.shots/site/${name}.html`, `<body style="margin:0;background:#222"><script>window.log=[];addEventListener('message',(e)=>log.push(e.data))</script><iframe sandbox="${sandbox}" src="game/index.html" width="960" height="540" style="border:0"></iframe>`);
    await page.size(960, 560);
    await page.send('Page.navigate', { url: `http://localhost:8080/.shots/site/${name}.html` });
    await page.until(`!!(document.querySelector('iframe') && ${app})`, 10000); await sleep(500);
    await page.click(480, 190);                          // Play against bots
    ok(name + ': hero select', await page.until(app + `.state === 'select'`, 3000));
    await sleep(300); await page.click(872, 500);        // Start match
    ok(name + ': match runs', await page.until(app + `.state === 'play' && ${app}.match.world.phase === 'play'`, 9000));
    const x = `${app}.match.world.byId.get(${app}.match.meId).x`, x0 = await page.eval(x);
    await page.key('down', 'KeyD'); await sleep(500); await page.key('up', 'KeyD');
    ok(name + ': keys arrive', (await page.eval(x)) > x0 + 1);
    await page.shot('zip_' + name + '_match');
  }
};
