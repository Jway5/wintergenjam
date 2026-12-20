// Layout at the sizes itch.io embeds games in: nothing may stick out of the window.
//   node tools/play.mjs tools/small.mjs
export default async ({ page, sleep }) => {
  const outside = `(() => { const bad = []; for (const e of document.querySelectorAll('#screens .btn, #screens .card, #screens .seg, #screens input, #screens h2, .mebar, .scorebox, .minimap')) { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue; const r = e.getBoundingClientRect(); if (!r.width) continue; let sc = false; for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll/.test(getComputedStyle(p).overflowY)) sc = true; if (!sc && (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)) bad.push((e.textContent || e.className).trim().slice(0, 24)); } return bad; })()`;
  for (const [w, h] of [[960, 540], [1280, 720], [800, 600], [1920, 900]]) {
    await page.size(w, h);
    for (const [name, q] of [['menu', '?'], ['select', '?select&hero=bertha'], ['help', '?help'], ['game', '?solo&bot&skip=8'], ['results', '?solo&bot&results&seed=2']]) {
      await page.goto(q); await sleep(350);
      const bad = await page.eval(outside);
      console.log(`${bad.length ? 'FAIL' : 'ok  '} ${w}x${h} ${name} ${bad.join(' | ')}`);
      if (bad.length) process.exitCode = 1;
      if (w === 960) await page.shot('small_' + name);
    }
  }
};
