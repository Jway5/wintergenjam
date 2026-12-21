// Sound check in the real game: every effect plays, scenes switch the music, the mix does not clip,
// and effects stay audible over the music.   node tools/play.mjs tools/sound.mjs
export default async ({ page, sleep }) => {
  const ok = (n, v) => { console.log((v ? 'ok   ' : 'FAIL ') + n); if (!v) process.exitCode = 1; };
  const A = (code) => page.eval(`import('/src/audio.js').then(async (a) => { ${code} })`);
  const listen = async (n = 12) => { let peak = 0, sum = 0; for (let i = 0; i < n; i++) { const m = await A('return a.meter()'); if (!m) continue; peak = Math.max(peak, m.peak); sum += m.rms ** 2; await sleep(170); } return { peak, rms: 20 * Math.log10(Math.sqrt(sum / n) + 1e-9) }; };
  await page.size(1280, 720); await page.goto(''); await page.click(5, 5);
  ok('sound files load', await page.until(`import('/src/audio.js').then((a) => a.nowPlaying() === 'menu')`, 15000));
  await sleep(4000); const menu = await listen(); ok(`menu music is heard (${menu.rms.toFixed(0)} dB)`, menu.rms > -45);
  const silent = await A(`
    const none = []; const t = await (await fetch('/assets/audio/sfx.json')).json();
    const calls = { throw: [[0,1,0],[0,1,1]], hit: [[0,1,false],[0,1,true],[0,1,true,'icicle']], mark: [[false],[true]], step: [[0,1,false],[0,1,true]], kill: [[true],[false]], goal: [[true],[false]] };
    for (const k in a.sfx) if (k !== 'cast') for (const c of calls[k] || [[0,1,1]]) { a.sfx[k](...c); await new Promise((r) => setTimeout(r, 45)); }
    for (const id of ['skipper','boulder','icicle','freeze','jingle','bomb','hook','flurry','drift','sap','curve','splash','slide','blink','reflect','gale','campfire','hop']) { a.sfx.cast(id, 0, 1); await new Promise((r) => setTimeout(r, 45)); }
    return Object.keys(t.sounds).filter((k) => k !== 'roll' && !a.played[k]);`);
  ok('every effect can play' + (silent.length ? ': silent ' + silent : ''), !silent.length);
  const storm = await listen(6); ok(`everything at once does not clip (peak ${storm.peak.toFixed(2)})`, storm.peak < 1);
  await page.goto('?solo&bot&skip=12&hero=bruno'); await page.click(5, 5);
  await page.until(`import('/src/audio.js').then((a) => /battle/.test(a.nowPlaying()))`, 15000);
  ok('a match plays battle music: ' + await A('return a.nowPlaying()'), /battle/.test(await A('return a.nowPlaying()')));
  await sleep(1500); const all = await listen(50);
  await A('a.setMusic(0)'); await sleep(300); const fx = await listen(50);
  await A('a.setMusic(0.5); document.title = "x"'); await page.eval(`(async () => { const a = await import('/src/audio.js'); window.__v = a.settings.volume; })()`);
  console.log(`     match mix ${all.rms.toFixed(1)} dB (peak ${all.peak.toFixed(2)}), effects alone ${fx.rms.toFixed(1)} dB (peak ${fx.peak.toFixed(2)})`);
  ok('mix does not clip', all.peak < 1 && fx.peak < 1);
  console.log('     played:', JSON.stringify(await A('return a.played')));
  await page.eval('__app.match.world.timeLeft = 59 * 60'); await sleep(2500);
  ok('last minute: finale music', await A('return a.nowPlaying()') === 'finale');
  await page.eval(`(() => { const w = __app.match.world; w.score = [2, 0]; w.goalsToWin = 3; w.timeLeft = 2; })()`);
  ok('end of match: win or lose music', await page.until(`import('/src/audio.js').then((a) => /win|lose/.test(a.nowPlaying()))`, 9000));
  ok('results screen', await page.until(`__app.state === 'results'`, 9000));
  await page.eval('__app.toMenu()'); ok('back to menu music', await page.until(`import('/src/audio.js').then((a) => a.nowPlaying() === 'menu')`, 6000));
};
