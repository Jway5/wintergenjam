// Frame cost of the renderer per sky and resolution. Run it on an otherwise idle machine.
//   node tools/play.mjs tools/perf.mjs
export default async ({ page }) => {
  for (const [w, h] of [[1920, 1080], [2560, 1440]]) for (const sky of ['day', 'dusk', 'night']) {
    await page.size(w, h);
    await page.goto(`?solo&bot&hero=pip&sky=${sky}&seed=5&skip=20`);
    await page.sleep(1500);
    const r = await page.eval(`(async () => {
      const R = __app.renderer, m = __app.match, t = []; let last = performance.now();
      await new Promise((res) => { let n = 0; const f = (now) => { t.push(now - last); last = now; ++n < 180 ? requestAnimationFrame(f) : res(); }; requestAnimationFrame(f); });
      t.shift(); t.sort((a, b) => a - b);
      const gl = R.gl.getContext(), px = new Uint8Array(4); const flush = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); flush();
      const s = performance.now(); for (let i = 0; i < 40; i++) { R.draw(m.world, m.meId, 1, 0.016, null); } flush();
      return { avg: t.reduce((a, b) => a + b, 0) / t.length, p95: t[(t.length * 0.95) | 0], draw: (performance.now() - s) / 40, q: R.quality };
    })()`);
    console.log(`${w}x${h} ${sky.padEnd(5)} frame avg ${r.avg.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms; draw incl. GPU ${r.draw.toFixed(1)} ms; quality ${r.q}`);
  }
};
